import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import { rand } from '../geom';

export const GROUND = -1.55;

interface Bit { p: Vector3; v: Vector3; q: Quaternion; spin: Vector3; size: number; life: number; max: number; long: number; drag: number }

class Bits {
  readonly mesh: InstancedMesh;
  private bits: (Bit | null)[];
  private at = 0;
  private m = new Matrix4();
  private s = new Vector3();
  private dq = new Quaternion();

  constructor(private count: number, private glow: boolean) {
    const mat = glow
      ? new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false })
      : new MeshLambertMaterial();
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), mat, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.bits = Array.from({ length: count }, () => null);
    for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, new Color(1, 1, 1)); }
  }

  add(p: Vector3, v: Vector3, size: number, life: number, color: Color, long = 1, drag = 0) {
    const i = (this.at = (this.at + 1) % this.count);
    this.bits[i] = { p: p.clone(), v, q: new Quaternion().random(), spin: new Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)), size, life, max: life, long, drag };
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      const b = this.bits[i];
      if (!b) continue;
      b.life -= dt;
      if (b.life <= 0) { this.bits[i] = null; this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); continue; }
      b.v.y -= (this.glow ? 5 : 9.8) * dt * (b.drag ? 0.1 : 1);
      b.v.multiplyScalar(1 - Math.min(0.9, b.drag * dt));
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < GROUND + b.size / 2) {
        b.p.y = GROUND + b.size / 2;
        b.v.y = Math.abs(b.v.y) * 0.38;
        b.v.x *= 0.7;
        b.v.z *= 0.7;
        b.spin.multiplyScalar(0.6);
      }
      const k = b.life / b.max;
      if (b.long > 1) {
        b.q.setFromUnitVectors(new Vector3(0, 0, 1), this.s.copy(b.v).normalize());
        this.s.set(b.size * k, b.size * k, b.size * b.long);
      } else {
        b.q.multiply(this.dq.set(b.spin.x * dt * 0.5, b.spin.y * dt * 0.5, b.spin.z * dt * 0.5, 1).normalize());
        this.s.setScalar(b.size * (this.glow ? k : Math.min(1, k * 4)));
      }
      this.mesh.setMatrixAt(i, this.m.compose(b.p, b.q, this.s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function holeTexture() {
  const el = document.createElement('canvas');
  el.width = el.height = 64;
  const c = el.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(8,8,8,1)');
  g.addColorStop(0.24, 'rgba(18,16,14,.95)');
  g.addColorStop(0.34, 'rgba(190,184,172,.7)');
  g.addColorStop(0.6, 'rgba(120,114,104,.28)');
  g.addColorStop(1, 'rgba(90,84,76,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  c.strokeStyle = 'rgba(20,18,16,.6)';
  for (let i = 0; i < 7; i++) {
    const a = rand(0, 6.28), r = rand(16, 27);
    c.beginPath();
    c.moveTo(32 + Math.cos(a) * 8, 32 + Math.sin(a) * 8);
    c.lineTo(32 + Math.cos(a + 0.2) * r, 32 + Math.sin(a + 0.2) * r);
    c.stroke();
  }
  return new CanvasTexture(el);
}

let glow: CanvasTexture | undefined;
/** Soft round light for ghost fire. */
export function glowTexture() {
  if (glow) return glow;
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const c = el.getContext('2d')!, g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.16, 'rgba(214,255,238,.95)');
  g.addColorStop(0.32, 'rgba(90,255,190,.5)');
  g.addColorStop(0.62, 'rgba(30,190,130,.14)');
  g.addColorStop(1, 'rgba(0,120,80,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return (glow = new CanvasTexture(el));
}

export interface Shot { m: Mesh; from: Vector3; to: Vector3; t: number; time: number; done?: () => void }

const rnd = (s: number) => new Vector3(rand(-s, s), rand(-s, s), rand(-s, s));

/** Sparks, debris, tracers, bullet holes and enemy projectiles, all reused from fixed pools. */
export class Fx {
  readonly group = new Group();
  private sparks = new Bits(170, true);
  private chunks = new Bits(150, false);
  private tracers: { m: Mesh; t: number; time: number; a: Vector3; b: Vector3 }[] = [];
  private holes: { m: Mesh<PlaneGeometry, MeshBasicMaterial>; life: number }[] = [];
  private shots: Shot[] = [];
  private hole = 0;
  private tracer = 0;

  constructor() {
    this.group.add(this.sparks.mesh, this.chunks.mesh);
    for (let i = 0; i < 10; i++) {
      const m = new Mesh(new BoxGeometry(0.014, 0.014, 1), new MeshBasicMaterial({ color: 0xffdf8a, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false;
      this.group.add(m);
      this.tracers.push({ m, t: 1, time: 1, a: new Vector3(), b: new Vector3() });
    }
    const tex = holeTexture();
    for (let i = 0; i < 26; i++) {
      const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      m.visible = false;
      this.group.add(m);
      this.holes.push({ m, life: 0 });
    }
  }

  trace(a: Vector3, b: Vector3, world: number) {
    const t = this.tracers[(this.tracer = (this.tracer + 1) % this.tracers.length)];
    t.a.copy(a);
    t.b.copy(b);
    t.t = 0;
    t.time = Math.max(0.05, a.distanceTo(b) / 190);
    (t.m.material as MeshBasicMaterial).color.set([0xffdf8a, 0x8dffcf, 0xffe05a, 0xffc070, 0xffe600][world]);
    t.m.lookAt(b);
  }

  /** A shot that hit the real scene. */
  impact(p: Vector3, world: number) {
    const onGround = Math.abs(p.y - GROUND) < 0.02, n = onGround ? new Vector3(0, 1, 0) : p.clone().normalize().negate();
    const dust = new Color([0xcfc6b6, 0x64ffc0, 0x9aa0a8, 0x8a7352, 0xfff3c4][world]);
    for (let i = 0; i < 7; i++) {
      const v = n.clone().multiplyScalar(rand(0.8, 2.6)).add(rnd(1.1));
      if (world === 1) this.sparks.add(p, v, rand(0.03, 0.06), 0.5, dust, 1, 2);
      else this.chunks.add(p, v, rand(0.03, world === 2 ? 0.1 : 0.05), rand(0.4, 0.8), dust);
    }
    for (let i = 0; i < 4; i++) this.sparks.add(p, n.clone().multiplyScalar(rand(2, 5)).add(rnd(2)), 0.016, 0.22, new Color(0xffc45a), 7);
    const h = this.holes[(this.hole = (this.hole + 1) % this.holes.length)];
    h.life = 9;
    h.m.position.copy(p).addScaledVector(n, 0.01);
    if (onGround) h.m.rotation.set(-Math.PI / 2, 0, rand(0, 6)); else h.m.lookAt(0, 0, 0);
    h.m.scale.setScalar(p.length() * 0.016 + 0.05);
    h.m.visible = true;
  }

  hit(p: Vector3, world: number, head: boolean) {
    const c = new Color([0xffb52e, 0x1f9c74, 0xf0ad12, 0x9bd12e, 0xffe600][world]);
    for (let i = 0; i < (head ? 18 : 9); i++) {
      const v = p.clone().normalize().negate().multiplyScalar(rand(0.4, 2.2)).add(rnd(2.6));
      if (world === 2) this.chunks.add(p, v, rand(0.05, 0.1), rand(0.4, 0.7), c);
      else this.sparks.add(p, v, world === 1 ? rand(0.015, 0.04) : 0.018, rand(0.2, 0.42), c, world === 1 ? 1 : 6, world === 1 ? 3 : 0);
    }
  }

  burst(p: Vector3, world: number) {
    const pal = [[0xe9e6dc, 0x24262a, 0xf6b40e], [0x1f9c74, 0x3a8f7c], [0xf0ad12, 0xd98a4e, 0x2f3440, 0x1c1a17], [0x8a9a6c, 0x8c4a34, 0x9bd12e], [0xffffff, 0xf6b40e, 0xff3b1f, 0x12b5ff]][world].map((c) => new Color(c));
    for (let i = 0; i < 44; i++) {
      const at = p.clone().add(new Vector3(rand(-0.25, 0.25), rand(-0.75, 0.75), rand(-0.2, 0.2))), c = pal[i % pal.length];
      const v = rnd(2.4).add(new Vector3(0, rand(0.6, 3), 0));
      if (world === 1) this.sparks.add(at, v.multiplyScalar(0.5), rand(0.02, 0.055), rand(0.7, 1.5), c, 1, 1.4);
      else this.chunks.add(at, v, world === 2 ? rand(0.09, 0.17) : rand(0.03, 0.09), rand(0.9, 1.7), c);
      if (world === 0 && i % 2) this.sparks.add(at, rnd(5), 0.02, rand(0.25, 0.5), new Color(0xffb52e), 7);
    }
  }

  /** Something visible flying at the player; `done` runs when it arrives. */
  incoming(from: Vector3, world: number, done: () => void) {
    const m = new Mesh(
      world === 2 ? new BoxGeometry(0.13, 0.13, 0.13) : world === 1 ? new PlaneGeometry(0.75, 0.75) : new BoxGeometry(0.035, 0.035, 0.7),
      new MeshBasicMaterial({ map: world === 1 ? glowTexture() : null, side: DoubleSide, color: [0xff5a2a, 0xffffff, 0xe8321e, 0x9bd12e, 0xff3b1f][world], transparent: world !== 2, blending: world === 2 ? 1 : AdditiveBlending, depthWrite: world === 2, toneMapped: false }),
    );
    m.position.copy(from);
    this.group.add(m);
    const to = new Vector3(rand(-0.25, 0.25), rand(-0.3, 0), rand(-0.2, 0.2));
    this.shots.push({ m, from: from.clone(), to, t: 0, time: from.length() / [19, 8, 12, 12, 16][world], done });
  }

  clear() {
    for (const s of this.shots) this.drop(s);
    this.shots = [];
    for (const h of this.holes) { h.life = 0; h.m.visible = false; }
  }

  private drop(s: Shot) {
    this.group.remove(s.m);
    s.m.geometry.dispose();
    (s.m.material as MeshBasicMaterial).dispose();
  }

  update(dt: number) {
    this.sparks.update(dt);
    this.chunks.update(dt);
    for (const t of this.tracers) {
      t.t += dt / t.time;
      t.m.visible = t.t < 1;
      if (!t.m.visible) continue;
      const len = Math.min(3.2, t.a.distanceTo(t.b) * 0.5);
      t.m.position.lerpVectors(t.a, t.b, t.t);
      t.m.scale.z = len;
    }
    for (const h of this.holes) {
      if (h.life <= 0) continue;
      h.life -= dt;
      h.m.material.opacity = Math.min(1, h.life / 2);
      h.m.visible = h.life > 0;
    }
    this.shots = this.shots.filter((s) => {
      s.t += dt / s.time;
      s.m.position.lerpVectors(s.from, s.to, s.t);
      s.m.lookAt(s.to);
      s.m.rotateZ(s.t * 9);
      s.m.scale.setScalar(Math.min(1, Math.max(0.2, s.m.position.length() / 2.6)));
      if (s.t < 0.96) return true;
      this.drop(s);
      s.done?.();
      return false;
    });
  }
}
