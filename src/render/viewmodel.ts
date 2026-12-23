import {
  AdditiveBlending, CanvasTexture, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, PointLight, Scene, Texture, Vector3,
} from 'three';
import { clamp, damp, lerp, rand } from '../geom';
import { WEAPONS } from '../weapons';
import { buildBlockGun } from './blockGun';
import { comicify } from './comic';
import { buildGun, type GunModel } from './guns';
import type { World } from './look';
import { materials } from './parts';

const ease = (t: number) => t * t * (3 - 2 * t);
const seg = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a), 0, 1));

type Pose = { p: [number, number, number]; r: [number, number, number]; fov: number };
const HIP: Pose = { p: [0.112, -0.142, -0.3], r: [0.06, 0.09, -0.05], fov: 50 };
const HIP_TALL: Pose = { p: [0.062, -0.17, -0.36], r: [0.1, 0.07, -0.05], fov: 78 };
const RELOAD: Pose = { p: [0, -0.075, -0.42], r: [0.38, 0.12, -0.5], fov: 50 };

function flashTexture() {
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const c = el.getContext('2d')!;
  c.translate(64, 64);
  for (let i = 0; i < 9; i++) {
    c.rotate(rand(0.5, 0.9));
    const len = rand(34, 62), g = c.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255,236,170,.95)');
    g.addColorStop(1, 'rgba(255,140,20,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, -7);
    c.lineTo(len, 0);
    c.lineTo(0, 7);
    c.fill();
  }
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 30);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.4, 'rgba(255,214,120,.9)');
  g.addColorStop(1, 'rgba(255,140,20,0)');
  c.fillStyle = g;
  c.fillRect(-32, -32, 64, 64);
  return new CanvasTexture(el);
}

/** The gun and hands in front of the camera, with every animation driven from here. */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.01, 10);
  /** 0 = held at the hip, 1 = at the eye. */
  aim = 0;
  private guns = new Map<string, GunModel>();
  private gun!: GunModel;
  private index = 0;
  private world: World = 0;
  private rig = new Group();
  private flash: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private light = new PointLight(0xffc877, 0, 1.6, 1.6);
  private sun = new DirectionalLight(0xfff2dc, 2.2);
  private sky = new HemisphereLight(0xdfeaff, 0x6b5b45, 0.9);
  private kick = { z: 0, vz: 0, r: 0, vr: 0, roll: 0 };
  private lag = { x: 0, y: 0 };
  private flashFor = 0;
  private reloadT = -1;
  private reloadLen = 1;
  private boltT = -1;
  private raise = 0;
  private next: { index: number; world: World } | null = null;
  private shells: { m: Mesh; v: Vector3; life: number; spin: number }[] = [];
  private shell = 0;

  constructor(env: Texture) {
    this.scene.environment = env;
    this.sun.position.set(-1.5, 3, 1.5);
    this.flash = new Mesh(new PlaneGeometry(0.2, 0.2), new MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flash.visible = false;
    this.scene.add(this.rig, this.sun, this.sky, this.light);
    for (let i = 0; i < 12; i++) {
      const m = new Mesh(new CylinderGeometry(0.0034, 0.0034, 0.017, 8), materials().brass);
      m.visible = false;
      this.scene.add(m);
      this.shells.push({ m, v: new Vector3(), life: 0, spin: 0 });
    }
    this.mount(0, 0);
  }

  private mount(index: number, world: World) {
    if (this.gun) this.rig.remove(this.gun.root);
    this.index = index;
    this.world = world;
    const style = world === 2 ? 'blocks' : world === 4 ? 'comic' : 'normal', key = `${index}:${style}`;
    if (!this.guns.has(key)) {
      const g = style === 'blocks' ? buildBlockGun(WEAPONS[index].id) : buildGun(WEAPONS[index].id);
      if (style === 'comic') comicify(g.root, 0.0014);
      this.guns.set(key, g);
    }
    this.gun = this.guns.get(key)!;
    this.rig.add(this.gun.root);
    this.gun.muzzle.add(this.flash);
    this.sun.intensity = [2.2, 0.5, 2.6, 1.7, 3][world];
    this.sun.color.set([0xfff2dc, 0x9fe8ff, 0xffffff, 0xff9a4a, 0xffffff][world]);
    this.sky.intensity = [0.9, 0.35, 1.5, 0.6, 1.6][world];
    this.scene.environmentIntensity = [1, 0.28, 0.6, 0.5, 0.4][world];
  }

  /** Lowers the current gun, then raises the new one. */
  swap(index: number, world: World) {
    this.reloadT = this.boltT = -1;
    this.next = { index, world };
  }

  get busy() { return this.next !== null || this.raise > 0.35; }

  fire(kick: number) {
    this.kick.vz += 1.5 + kick * 26;
    this.kick.vr += 1.6 + kick * 44;
    this.kick.roll = rand(-1, 1) * 0.022;
    this.flashFor = 0.045;
    this.flash.rotation.z = rand(0, 6.28);
    this.flash.scale.setScalar(rand(0.8, 1.25) * (kick > 0.1 ? 1.7 : 1) * (1 - this.aim * 0.35));
    const s = this.shells[(this.shell = (this.shell + 1) % this.shells.length)];
    this.gun.eject.getWorldPosition(s.m.position);
    s.v.set(rand(0.7, 1.15), rand(0.7, 1.2), rand(0.05, 0.4));
    s.spin = rand(15, 30);
    s.life = 0.7;
    if (WEAPONS[this.index].boltAction) this.boltT = 0;
  }

  reload(seconds: number) { this.reloadT = 0; this.reloadLen = seconds; }
  cancel() { this.reloadT = -1; }

  update(dt: number, time: number, o: { aiming: boolean; sight: number; aspect: number; turnX: number; turnY: number; moving: number }) {
    const g = this.gun, W = WEAPONS[this.index];
    this.aim = clamp(this.aim + (o.aiming && this.reloadT < 0 && !this.next ? dt : -dt) / 0.17, 0, 1);
    const a = ease(this.aim), tall = o.aspect < 1, hip = tall ? HIP_TALL : HIP;
    g.sights.forEach((s, i) => (s.group.visible = i === o.sight || g.sights[0].group === s.group));
    const eye = g.sights[Math.min(o.sight, g.sights.length - 1)].eye;

    // Spring back from each shot.
    const k = this.kick;
    k.vz += (-420 * k.z - 26 * k.vz) * dt;
    k.z += k.vz * dt;
    k.vr += (-380 * k.r - 24 * k.vr) * dt;
    k.r += k.vr * dt;
    k.roll *= 1 - damp(14, dt);
    // The gun trails slightly behind when you turn.
    this.lag.x = lerp(this.lag.x, clamp(-o.turnX * 0.028, -0.05, 0.05), damp(9, dt));
    this.lag.y = lerp(this.lag.y, clamp(-o.turnY * 0.028, -0.04, 0.04), damp(9, dt));

    const p = [0, 1, 2].map((i) => lerp(hip.p[i], [-eye.x, -eye.y, -0.2][i], a));
    const r = [0, 1, 2].map((i) => lerp(hip.r[i], 0, a));
    let fov = lerp(hip.fov, tall ? 66 : 40, a);
    const loose = 1 - a * 0.85;
    p[0] += (Math.sin(time * 1.1) * 0.0022 + Math.sin(time * 7.4) * 0.004 * o.moving + this.lag.x) * loose;
    p[1] += (Math.sin(time * 1.7) * 0.0028 + Math.abs(Math.cos(time * 7.4)) * 0.004 * o.moving + this.lag.y) * loose;
    r[1] += this.lag.x * 1.3 * loose;
    r[0] += -this.lag.y * 1.1 * loose;

    g.mag.position.set(0, 0, 0);
    g.handL.position.copy(g.handLRest);
    g.handL.rotation.set(0, 0, 0);
    g.bolt.position.set(0, 0, k.z * 0.9);
    g.bolt.rotation.z = 0;
    if (this.reloadT >= 0) {
      const t = (this.reloadT += dt / this.reloadLen);
      const w = seg(t, 0, 0.16) * (1 - seg(t, 0.84, 1));
      for (let i = 0; i < 3; i++) { p[i] = lerp(p[i], RELOAD.p[i] + (tall ? [-0.02, -0.03, -0.06][i] : 0), w); r[i] = lerp(r[i], RELOAD.r[i], w); }
      const away = seg(t, 0.24, 0.42) - seg(t, 0.5, 0.67);
      g.mag.position.set(-0.07 * away, -0.34 * away, 0.13 * away);
      const h = seg(t, 0.08, 0.23) * (1 - seg(t, 0.73, 0.88));
      const [hx, hy, hz] = W.magHand;
      g.handL.position.lerp(new Vector3(hx + g.mag.position.x, hy + g.mag.position.y, hz + g.mag.position.z), h);
      g.handL.rotation.x = (this.world === 2 ? 0.5 : 1.35) * h;
      const slam = Math.max(0, 1 - Math.abs(t - 0.68) / 0.05);
      p[1] += slam * 0.014;
      r[0] += slam * 0.05;
      const pull = Math.max(0, 1 - Math.abs(t - 0.79) / 0.055);
      g.bolt.position.z += 0.045 * ease(pull);
      r[2] -= pull * 0.05;
      if (t >= 1) this.reloadT = -1;
    }
    if (this.boltT >= 0) {
      const t = (this.boltT += dt / 0.85);
      const up = seg(t, 0.25, 0.4) * (1 - seg(t, 0.8, 0.95)), back = seg(t, 0.4, 0.55) * (1 - seg(t, 0.62, 0.78));
      g.bolt.rotation.z = up * 0.9;
      g.bolt.position.z += back * 0.07;
      r[2] -= up * 0.1 * loose;
      p[1] -= up * 0.012 * loose;
      if (t >= 1) this.boltT = -1;
    }
    if (this.next) {
      this.raise += dt / 0.16;
      if (this.raise >= 1) { this.raise = 1; this.mount(this.next.index, this.next.world); this.next = null; }
    } else this.raise = Math.max(0, this.raise - dt / 0.24);
    const low = ease(this.raise);
    p[1] -= low * 0.26;
    r[0] -= low * 0.75;

    // Not `g`: the gun may have been changed a few lines up, and a new one starts right on top of the camera.
    const { root } = this.gun;
    root.position.set(p[0], p[1] + k.r * 0.004, p[2] + k.z * 0.55);
    root.rotation.set(r[0] + k.r * 0.028 * (1 - a * 0.6), r[1], r[2] + k.roll);

    this.flashFor -= dt;
    this.flash.visible = this.flashFor > 0;
    this.flash.material.color.set([0xffffff, 0x9dffd2, 0xffe38a, 0xffd9a0, 0xffee55][this.world]);
    this.light.intensity = this.flashFor > 0 ? 1.7 : 0;
    this.light.color.copy(this.flash.material.color);
    g.muzzle.getWorldPosition(this.light.position).add(new Vector3(0, 0.05, 0.12));

    for (const s of this.shells) {
      s.life -= dt;
      s.m.visible = s.life > 0;
      if (!s.m.visible) continue;
      s.v.y -= 5.5 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.spin * dt;
      s.m.rotation.z += s.spin * 0.6 * dt;
    }
    if (this.camera.fov !== fov || this.camera.aspect !== o.aspect) {
      this.camera.fov = fov;
      this.camera.aspect = o.aspect;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Where the barrel ends on screen, so tracers start there. */
  muzzleNdc(out = new Vector3()) {
    return this.gun.muzzle.getWorldPosition(out).project(this.camera);
  }
}
