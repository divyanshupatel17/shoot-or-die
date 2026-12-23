import {
  ACESFilmicToneMapping, CanvasTexture, DirectionalLight, Euler, HemisphereLight, Mesh, MeshBasicMaterial, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, Texture, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sound } from './audio';
import { clamp, damp, lerp, rand, View, wrapAngle, type Pt } from './geom';
import { buzz } from './haptics';
import { buildBot, type Body } from './render/bots';
import { Fx, GROUND } from './render/fx';
import { Look, SLOTS, type Pano, type World } from './render/look';
import { ViewModel } from './render/viewmodel';
import type { Orientation } from './orientation';
import { store, type Play } from './store';
import type { PersonDetector } from './vision/detector';
import type { Track } from './vision/tracker';
import { WEAPONS } from './weapons';

const ease = (t: number) => t * t * (3 - 2 * t);

export interface Enemy {
  id: number;
  body: Body;
  world: World;
  hp: number;
  pos: Vector3;
  goal: Vector3;
  speed: number;
  stride: number;
  /** 0..1 while lining up a shot. */
  aim: number;
  wait: number;
  hurt: number;
  /** Seconds since going down, or -1. */
  dead: number;
  /** Seconds since appearing. */
  age: number;
}

/** A real person in view. Green while up, red once shot. */
export interface Person {
  id: number;
  name: string;
  hp: number;
  hurt: number;
  /** Seconds until they count again after being shot; 0 while up. */
  down: number;
  seen: number;
  aim: number;
  distance: number;
  /** Screen box in NDC. */
  box: { x0: number; y0: number; x1: number; y1: number };
}

/** What the world is painted from: the phone camera, or a street photo standing in for it. */
export interface Source {
  picture: Texture;
  size: () => [number, number];
  video?: HTMLVideoElement;
  gyro?: Orientation;
  people?: PersonDetector;
  pano?: Pano;
  /** Open ground for walking enemies in the photo; anywhere when missing. */
  lane?: { yaw: number; half: number; near: number; far: number };
}

export interface Round { play: Play; world: World; gun: number; daily: boolean; seconds: number }

export interface Result extends Round {
  score: number; kills: number; heads: number; shots: number; hits: number; combo: number; deaths: number; reloads: number;
  lasted: number; reason: 'time' | 'down' | 'quit';
  /** Ten slices of the round: 0 nothing, 1 hits, 2 a kill. */
  grid: number[];
}

export type GameEvent =
  | { type: 'hit'; damage: number; head: boolean }
  | { type: 'kill'; head: boolean; combo: number; points: number; bonus: number }
  | { type: 'hurt'; angle: number | null }
  | { type: 'down' }
  | { type: 'alone' }
  | { type: 'rivalHit'; damage: number; head: boolean }
  | { type: 'over'; result: Result };

/** Seconds a kill stays warm enough to chain the next one. */
const COMBO = 3.6;
const REVIVE = 8;

/** One match: world, enemies, player and rendering. The HUD reads its public fields every frame. */
export class Engine {
  readonly view = new View();
  readonly sound = new Sound();
  readonly q = new Quaternion();
  readonly camera = new PerspectiveCamera();
  world: World = 0;
  gun = 0;
  sight = 0;
  aiming = false;
  firing = false;
  ammo = WEAPONS.map((w) => w.mag);
  reserve = WEAPONS.map((w) => w.reserve);
  hp = 100;
  kits = 3;
  kills = 0;
  score = 0;
  spread = 0;
  reloading = 0;
  healing = 0;
  enemies: Enemy[] = [];
  live = false;
  paused = false;
  /** The menu backdrop: enemies wander, nobody fires, no gun. */
  attract = true;
  round: Round = { play: 'solo', world: 0, gun: 0, daily: false, seconds: 45 };
  left = 0;
  combo = 0;
  comboFor = 0;
  people: Person[] = [];
  /** The other player in a friend match, as their phone last reported. */
  rival: { name: string; hp: number; down: boolean; kills: number } | null = null;
  /** Friend's place from shared location, relative to north. */
  rivalAt: { bearing: number; metres: number } | null = null;
  /** Seconds until you are back in a friend match. */
  respawn = 0;
  fps = 60;
  onEvent: (e: GameEvent) => void = () => {};

  private renderer: WebGLRenderer;
  private back = new Scene();
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new Scene();
  private look: Look;
  private vm: ViewModel;
  private fx = new Fx();
  private sun = new DirectionalLight(0xfff4e0, 1.6);
  private sky = new HemisphereLight(0xe4eeff, 0x776a58, 1.3);
  private shadow: MeshBasicMaterial;
  private shadows = new Map<number, Mesh>();
  private yaw = 0;
  private pitch = 0;
  private turnV = { x: 0, y: 0 };
  private lastDir = new Vector3(0, 0, -1);
  private recoil = { x: 0, y: 0 };
  private trauma = 0;
  private freeze = 0;
  private ending = 0;
  private reason: Result['reason'] = 'time';
  private stats = { shots: 0, hits: 0, heads: 0, best: 0, deaths: 0, reloads: 0, lasted: 0, grid: [] as number[] };
  private known = new Map<number, Person>();
  private slots: (number | null)[] = Array.from({ length: SLOTS }, () => null);
  private npc = 0;
  private alone = 0;
  private src!: Source;
  private cool = 0;
  private marks: number[] = [];
  private time = 0;
  private last = 0;
  private spawnIn = 1;
  private nextId = 1;
  private hurt = 0;
  private flash = 0;
  private ratio = 1;
  private applied = 0;
  private slow = 0;
  private raf = 0;

  constructor(readonly canvas: HTMLCanvasElement, source: Source) {
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.autoClear = false;
    r.toneMapping = ACESFilmicToneMapping;
    const env = new PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture;
    this.look = new Look();
    this.back.add(this.look.mesh);
    this.vm = new ViewModel(env);
    this.stage.environment = env;
    this.sun.position.set(2, 5, 3);
    this.stage.add(this.sun, this.sky, this.fx.group);
    this.setSource(source);
    this.setQuality();
    const el = document.createElement('canvas');
    el.width = el.height = 64;
    const c = el.getContext('2d')!, g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,.6)');
    g.addColorStop(0.5, 'rgba(0,0,0,.26)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    this.shadow = new MeshBasicMaterial({ map: new CanvasTexture(el), transparent: true, depthWrite: false, toneMapped: false });
  }

  setSource(s: Source) {
    this.src = s;
    this.look.source(s.picture, s.pano);
    this.yaw = s.lane?.yaw ?? 0;
    this.pitch = 0;
    this.known.clear();
    this.people = [];
    this.clearEnemies();
  }

  setQuality() {
    const d = devicePixelRatio || 1;
    this.ratio = store.quality === 'saver' ? Math.min(1, d) : Math.min(store.quality === 'max' ? 2.5 : 1.75, d);
  }

  get deaths() { return this.stats.deaths; }
  get weapon() { return WEAPONS[this.gun]; }
  get scoped() { return this.weapon.sights[this.sight].scope && this.vm.aim > 0.92; }

  start() {
    const loop = (ms: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = this.last ? (ms - this.last) / 1000 : 1 / 60;
      this.last = ms;
      this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05;
      this.adapt(dt);
      this.update(this.paused ? 0 : Math.min(dt, 0.05));
      this.render();
      this.afterFrame();
    };
    if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(loop); }
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.firing = false;
  }

  afterFrame: () => void = () => {};

  /** Drop resolution on phones that cannot keep up, instead of dropping frames. */
  private adapt(dt: number) {
    if (dt > 0.25 || store.quality === 'max') return;
    this.slow = clamp(this.slow + (dt > 0.024 ? dt : -dt * 0.6), 0, 1.6);
    if (this.slow > 1.5 && this.ratio > 0.8) { this.ratio *= 0.82; this.slow = 0; }
  }

  // ---- player actions ----

  turnBy(dx: number, dy: number) {
    const k = store.look / this.view.zoom;
    this.yaw -= dx * k;
    this.pitch -= dy * k;
  }

  setWorld(w: World) {
    if (w === this.world) return;
    if (this.round.daily && this.live) return;
    this.look.u.lookA.value = this.world;
    this.look.u.lookB.value = w;
    this.look.u.turn.value = 0;
    this.world = w;
    for (const e of this.enemies) if (e.dead < 0) { e.dead = 0.55; this.fx.burst(this.centre(e), e.world); }
    this.fx.clear();
    this.spawnIn = 0.7;
    this.reloading = 0;
    this.vm.swap(this.gun, w);
    this.sky.intensity = [1.3, 0.35, 1.9, 0.9, 2][w];
    this.sun.intensity = [1.6, 0.4, 1.9, 2.2, 2.2][w];
    this.sun.color.set([0xfff4e0, 0xaef0ff, 0xffffff, 0xff8a3a, 0xffffff][w]);
    this.stage.environmentIntensity = [0.7, 0.25, 0.4, 0.35, 0.3][w];
    this.sound.warp();
    buzz('world');
  }

  setGun(i: number) {
    if (i === this.gun) return;
    this.gun = i;
    this.sight = 0;
    this.aiming = false;
    this.reloading = 0;
    this.vm.swap(i, this.world);
    this.sound.click(1700, 0.3);
    this.sound.click(2500, 0.3, 0.2);
    buzz('bolt');
  }

  toggleAim() {
    this.aiming = !this.aiming;
    this.sound.click(3400, 0.14);
    buzz('tap');
  }

  setSight(i: number) {
    this.sight = i;
    buzz('tap');
  }

  reload() {
    const w = this.weapon, n = Math.min(w.mag - this.ammo[this.gun], this.reserve[this.gun]);
    if (this.reloading > 0 || n <= 0 || this.hp <= 0) return;
    this.reloading = w.reload;
    this.stats.reloads++;
    this.healing = 0;
    this.vm.reload(w.reload);
    // Each part of the animation has its own sound and vibration.
    this.marks = [0.26, 0.68, 0.79];
  }

  heal() {
    if (this.healing > 0 || this.kits <= 0 || this.hp >= 100 || this.hp <= 0) return;
    this.healing = 2;
    buzz('tap');
  }

  begin(o: Round) {
    this.round = o;
    this.attract = false;
    this.setWorld(o.world);
    if (this.gun !== o.gun) this.setGun(o.gun);
    this.vm.swap(o.gun, o.world);
    this.hp = 100;
    this.kits = 3;
    this.kills = this.score = this.combo = this.comboFor = this.ending = this.respawn = this.alone = this.trauma = 0;
    this.stats = { shots: 0, hits: 0, heads: 0, best: 0, deaths: 0, reloads: 0, lasted: 0, grid: Array.from({ length: 10 }, () => 0) };
    this.ammo = WEAPONS.map((w) => w.mag);
    this.reserve = WEAPONS.map((w) => w.reserve);
    this.reloading = this.healing = 0;
    this.aiming = this.firing = false;
    this.left = o.seconds;
    this.known.clear();
    this.npc = 0;
    this.clearEnemies();
    this.spawnIn = 0.5;
    this.paused = false;
    this.live = true;
  }

  /** Back to the menu backdrop. */
  idle() {
    this.live = this.paused = this.firing = this.aiming = false;
    this.attract = true;
    this.hp = 100;
    this.ending = this.respawn = 0;
    this.round = { ...this.round, daily: false };
    this.rival = this.rivalAt = null;
    this.clearEnemies();
  }

  /** `now` skips the slow-motion finish. */
  finish(reason: Result['reason'], now = false) {
    if (!this.live) return;
    this.live = this.firing = this.aiming = false;
    this.reason = reason;
    if (now) this.report(); else this.ending = 1;
  }

  private report() {
    const t = this.stats;
    this.ending = 0;
    this.onEvent({ type: 'over', result: { ...this.round, world: this.world, gun: this.gun, score: this.score, kills: this.kills, heads: t.heads, shots: t.shots, hits: t.hits, combo: t.best, deaths: t.deaths, reloads: t.reloads, lasted: t.lasted, reason: this.reason, grid: t.grid } });
  }

  private clearEnemies() {
    for (const e of this.enemies) this.remove(e);
    this.enemies = [];
    this.fx.clear();
  }

  private mark(v: number) {
    const i = Math.floor(this.stats.lasted / 6) % 10;
    this.stats.grid[i] = Math.max(this.stats.grid[i] ?? 0, v);
  }

  // ---- geometry ----

  private ray(x: number, y: number) {
    const v = this.view;
    return new Vector3((v.cx + x / v.zoom) * v.tanH * v.visW, (v.cy + y / v.zoom) * v.tanV * v.visH, -1).normalize().applyQuaternion(this.q);
  }

  private centre(e: Enemy) { return e.pos.clone().setY(e.pos.y + e.body.height * 0.55); }

  /** Heading of the view in radians. */
  get heading() { return Math.atan2(this.lastDir.x, -this.lastDir.z); }
  /** Heading from true north when the phone knows it. */
  get bearing() { return this.heading + (this.src.gyro?.north ?? 0); }

  /** Screen box for an enemy, in NDC, or null when out of view. */
  box(e: Enemy) {
    const top = new Vector3(e.pos.x, e.pos.y + e.body.height + 0.06, e.pos.z).project(this.camera);
    const bottom = new Vector3(e.pos.x, e.pos.y, e.pos.z).project(this.camera);
    if (top.z > 1 || Math.abs(top.x) > 1.2) return null;
    const half = ((top.y - bottom.y) / e.body.height) * (e.body.width / 2) * (this.view.screenH / this.view.screenW) * 1.1;
    return { x0: top.x - half, x1: top.x + half, y0: bottom.y, y1: top.y };
  }

  // ---- simulation ----

  private update(real: number) {
    // A few frames of near-stop on big hits, and slow motion at the end, sell the impact.
    this.freeze = Math.max(0, this.freeze - real);
    if (this.ending > 0 && (this.ending -= real) <= 0) this.report();
    const dt = real * (this.freeze > 0 ? 0.08 : this.ending > 0 ? 0.3 : 1);
    this.time += dt;
    const { src: s, view: v, canvas: c } = this;
    const w = c.clientWidth || 1, h = c.clientHeight || 1;
    if (v.screenW !== w || v.screenH !== h || this.applied !== this.ratio) {
      this.applied = this.ratio;
      this.renderer.setPixelRatio(this.ratio);
      this.renderer.setSize(w, h, false);
    }
    v.resize(...s.size(), w, h);

    // Where the camera points.
    if (s.gyro?.active && store.gyro) {
      s.gyro.update(real);
      this.q.copy(s.gyro.q);
    } else {
      if (s.pano) {
        if (this.attract) {
          // Behind the menu: keep the street in the part of the screen the menu leaves free.
          const tall = h > w;
          this.yaw = lerp(this.yaw, (s.lane?.yaw ?? 0) - (tall ? 0 : 0.2) + Math.sin(this.time * 0.16) * (tall ? 0.1 : 0.14), damp(3, dt));
          this.pitch = lerp(this.pitch, tall ? -0.1 : 0, damp(3, dt));
        }
        const hx = Math.atan(v.tanH * v.visW) + 0.02, hy = Math.atan(v.tanV * v.visH) + 0.02;
        this.yaw = clamp(this.yaw, s.pano.left - s.pano.width + hx, s.pano.left - hx);
        this.pitch = clamp(this.pitch, s.pano.top - s.pano.height + hy, s.pano.top - hy);
      } else this.pitch = clamp(this.pitch, -1.2, 1.2);
      this.q.setFromEuler(new Euler(this.pitch, this.yaw, 0, 'YXZ'));
    }
    if (s.people && s.video && this.round.play !== 'solo' && !this.attract) void s.people.tick(s.video, this.q);
    const dir = new Vector3(0, 0, -1).applyQuaternion(this.q);
    if (dt > 0) {
      const dx = wrapAngle(Math.atan2(dir.x, -dir.z) - Math.atan2(this.lastDir.x, -this.lastDir.z)) / dt;
      const dy = (Math.asin(clamp(dir.y, -1, 1)) - Math.asin(clamp(this.lastDir.y, -1, 1))) / dt;
      this.turnV.x = lerp(this.turnV.x, clamp(dx, -4, 4), damp(18, dt));
      this.turnV.y = lerp(this.turnV.y, clamp(dy, -4, 4), damp(18, dt));
    }
    this.lastDir.copy(dir);

    this.vm.update(dt, this.time, { aiming: this.aiming, sight: this.sight, aspect: w / h, turnX: this.turnV.x, turnY: this.turnV.y, moving: 0 });
    const sight = this.weapon.sights[this.sight], a = ease(this.vm.aim);
    v.zoom = sight.scope ? (this.scoped ? sight.zoom : lerp(1, 1.35, a)) : lerp(1, sight.zoom, a);
    this.recoil.x *= 1 - damp(6, dt);
    this.recoil.y *= 1 - damp(this.firing ? 2.4 : 7, dt);
    this.trauma = Math.max(0, this.trauma - real * 1.7);
    const jolt = store.shake ? this.trauma ** 2 * 0.055 : 0, T = this.time * 34;
    v.setCentre((this.recoil.x + Math.sin(T) * jolt) / Math.sqrt(v.zoom), (this.recoil.y + Math.cos(T * 1.3) * jolt) / Math.sqrt(v.zoom));
    this.camera.quaternion.copy(this.q);
    this.camera.updateMatrixWorld();
    v.applyTo(this.camera);

    if (this.live) this.clock(dt);
    this.weaponStep(dt);
    this.enemyStep(dt);
    this.peopleStep(dt);
    this.fx.update(dt);

    this.hurt *= 1 - damp(2.6, dt);
    this.flash *= 1 - damp(26, dt);
    const u = this.look.u;
    u.turn.value = Math.min(1, u.turn.value + dt / 1.05);
    u.hurt.value = this.hurt;
    u.flash.value = this.flash;
    u.low.value = clamp((35 - this.hp) / 45, 0, 0.7);
    this.look.update(v, this.q, this.time);
  }

  private clock(dt: number) {
    this.stats.lasted += dt;
    const before = this.left;
    this.left = Math.max(0, this.left - dt);
    if (this.left < 6 && Math.ceil(before) !== Math.ceil(this.left)) this.sound.click(1800, 0.3);
    if ((this.comboFor = Math.max(0, this.comboFor - dt)) <= 0) this.combo = 0;
    if (this.respawn > 0 && (this.respawn -= dt) <= 0) {
      this.respawn = 0;
      this.hp = 100;
      this.ammo = WEAPONS.map((w) => w.mag);
      buzz('heal');
    }
    if (this.left <= 0) this.finish('time');
  }

  private weaponStep(dt: number) {
    const w = this.weapon;
    this.cool -= dt;
    this.spread += (lerp(w.spreadHip, w.spreadAim, this.vm.aim) - this.spread) * damp(9, dt);
    if (this.reloading > 0) {
      const before = 1 - this.reloading / w.reload;
      this.reloading -= dt;
      const now = 1 - this.reloading / w.reload;
      for (const m of this.marks) {
        if (before < m && now >= m) {
          const i = this.marks.indexOf(m);
          this.sound.click([1500, 2100, 2900][i], [0.4, 0.55, 0.42][i]);
          buzz((['magOut', 'magIn', 'bolt'] as const)[i]);
        }
      }
      if (this.reloading <= 0) {
        const n = Math.min(w.mag - this.ammo[this.gun], this.reserve[this.gun]);
        this.ammo[this.gun] += n;
        this.reserve[this.gun] -= n;
      }
    }
    if (this.healing > 0) {
      if (this.firing) this.healing = 0;
      else if ((this.healing -= dt) <= 0) {
        this.hp = 100;
        this.kits--;
        this.sound.heal();
        buzz('heal');
      }
    }
    if (this.firing && this.live && this.hp > 0 && this.cool <= 0 && this.reloading <= 0 && !this.vm.busy) {
      if (this.ammo[this.gun] > 0) this.shoot();
      else {
        this.cool = 0.25;
        this.sound.click(3000, 0.2);
        buzz('empty');
        this.reload();
      }
    }
  }

  private shoot() {
    const w = this.weapon;
    this.cool = w.interval;
    this.ammo[this.gun]--;
    const a = rand(0, 6.283), r = Math.sqrt(Math.random()) * this.spread;
    const at = { x: (Math.cos(a) * r * this.view.screenH) / this.view.screenW, y: Math.sin(a) * r };
    const d = this.ray(at.x, at.y);
    this.vm.fire(w.kick[0]);
    this.recoil.y = Math.min(0.2, this.recoil.y + w.kick[0]);
    this.recoil.x = clamp(this.recoil.x + rand(-1, 1) * w.kick[1], -0.1, 0.1);
    this.spread = Math.min(0.16, this.spread + w.kick[0] * 0.45);
    this.flash = 1;
    this.trauma = Math.min(1, this.trauma + (w.boltAction ? 0.5 : 0.13));
    this.stats.shots++;
    this.sound.shot(this.gun, this.world);
    buzz(w.boltAction ? 'sniper' : 'fire');
    if (w.boltAction) { this.sound.click(1900, 0.3, 0.32); this.sound.click(2600, 0.35, 0.6); }

    let best: { e: Enemy; t: number; head: boolean } | null = null;
    for (const e of this.enemies) {
      if (e.dead >= 0) continue;
      const b = e.body;
      const sphere = (y: number, rad: number) => {
        const p = new Vector3(e.pos.x, e.pos.y + y, e.pos.z), t = p.dot(d);
        return t > 0 && p.addScaledVector(d, -t).length() < rad ? t : 0;
      };
      const slack = (store.assist ? 0.022 : 0.006) * e.pos.length() * (this.vm.aim > 0.5 ? 0.5 : 1);
      const head = sphere(b.head.y, b.head.r + slack);
      let t = head;
      for (let y = 0.2; !t && y < b.head.y - 0.15; y += 0.2) t = sphere(y, b.width * 0.42 + slack);
      if (t && (!best || t < best.t)) best = { e, t, head: head > 0 };
    }
    const m = this.vm.muzzleNdc(), from = this.camera.position.clone().add(new Vector3(m.x, m.y, 0.6).unproject(this.camera).normalize().multiplyScalar(0.9));
    const real = this.aimed(at);
    if (real && (!best || real.p.distance < best.t)) {
      const p = d.clone().multiplyScalar(real.p.distance);
      this.fx.trace(from, p, this.world);
      this.fx.hit(p, this.world, real.head);
      this.shootPerson(real.p, Math.round(w.damage * rand(0.9, 1.1) * (real.head ? w.headshot : 1)), real.head, p);
    } else if (best) {
      const p = d.clone().multiplyScalar(best.t - 0.15);
      this.fx.trace(from, p, this.world);
      this.fx.hit(p, this.world, best.head);
      this.damage(best.e, Math.round(w.damage * rand(0.9, 1.1) * (best.head ? w.headshot : 1)), best.head);
    } else {
      const ground = d.y < -0.02 ? GROUND / d.y : 99, p = d.clone().multiplyScalar(Math.min(ground, 13));
      this.fx.trace(from, p, this.world);
      this.fx.impact(p, this.world);
    }
    const used = this.gun;
    if (!this.ammo[used]) setTimeout(() => { if (this.gun === used) this.reload(); }, 260);
  }

  private pan(p: Vector3) { return clamp(p.clone().applyQuaternion(this.q.clone().invert()).x / Math.max(2, p.length()) * 1.4, -1, 1); }

  private landed(n: number, head: boolean) {
    this.stats.hits++;
    if (head) this.stats.heads++;
    this.mark(1);
    this.sound.hit(head);
    this.onEvent({ type: 'hit', damage: n, head });
  }

  private scored(head: boolean) {
    this.kills++;
    this.combo = this.comboFor > 0 ? this.combo + 1 : 1;
    this.comboFor = COMBO;
    this.stats.best = Math.max(this.stats.best, this.combo);
    this.mark(2);
    const points = (head ? 150 : 100) * Math.min(8, this.combo);
    this.score += points;
    // Kills buy time, a little less each time, so every round ends but always feels one kill longer.
    const bonus = this.round.play === 'friend' ? 0 : Math.max(0.7, (head ? 3.4 : 2.4) - this.kills * 0.045);
    this.left = Math.min(75, this.left + bonus);
    this.reserve[this.gun] += this.weapon.mag;
    if (this.kills % 5 === 0) this.kits = Math.min(5, this.kits + 1);
    this.freeze = head ? 0.09 : 0.06;
    this.trauma = Math.min(1, this.trauma + 0.3);
    this.sound.kill();
    buzz('kill');
    const call = this.combo === 2 ? 'double' : this.combo === 3 ? 'triple' : this.combo === 4 ? 'rampage' : this.combo === 5 ? 'letsgo' : this.combo >= 6 ? 'god' : head ? 'headshot' : null;
    if (call) this.sound.say(call, { delay: 0.12 });
    this.onEvent({ type: 'kill', head, combo: this.combo, points, bonus });
  }

  private damage(e: Enemy, n: number, head: boolean) {
    e.hp -= n;
    e.hurt = 1;
    e.aim = Math.max(0, e.aim - 0.35);
    this.landed(n, head);
    const pan = this.pan(e.pos);
    if (e.hp > 0) { buzz(head ? 'headshot' : 'hit'); this.sound.ow(e.world, pan); return; }
    e.dead = 0;
    this.fx.burst(this.centre(e), e.world);
    this.sound.scream(e.world, pan);
    this.scored(head);
  }

  // ---- real people ----

  private get tracker() { return this.src.people?.tracker; }

  /** The person whose outline is under a screen point. */
  private aimed(at: Pt) {
    const T = this.tracker;
    if (!T || this.round.play === 'solo') return null;
    const now = performance.now() / 1000, uv = this.view.screenToUv(at.x, at.y);
    let best: { p: Person; head: boolean } | null = null;
    for (const p of this.people) {
      if (p.down > 0) continue;
      const t = T.tracks.find((x) => x.id === p.id), zone = t && T.hit(t, uv, this.q, now, store.assist ? 0.1 : 0.03);
      if (zone && (!best || p.distance < best.p.distance)) best = { p, head: zone === 'head' };
    }
    return best;
  }

  private shootPerson(p: Person, n: number, head: boolean, at: Vector3) {
    p.hurt = 1;
    p.aim = 0;
    this.landed(n, head);
    const pan = this.pan(at);
    if (this.round.play === 'friend') {
      // Their phone owns their health; this one only reports the hit.
      this.sound.ow(this.world, pan);
      buzz(head ? 'headshot' : 'hit');
      this.onEvent({ type: 'rivalHit', damage: n, head });
      return;
    }
    p.hp -= n;
    if (p.hp > 0) { buzz(head ? 'headshot' : 'hit'); this.sound.ow(this.world, pan); return; }
    p.down = REVIVE;
    this.fx.burst(at, this.world);
    this.sound.scream(this.world, pan);
    this.scored(head);
  }

  /** The friend's phone says our last hits put them down. */
  rivalDown() {
    const p = this.people[0];
    this.sound.scream(this.world, 0);
    if (p) this.fx.burst(this.ray((p.box.x0 + p.box.x1) / 2, (p.box.y0 + p.box.y1) / 2).multiplyScalar(p.distance), this.world);
    this.scored(false);
  }

  private peopleStep(dt: number) {
    const T = this.tracker, now = performance.now() / 1000;
    const on = T && this.round.play !== 'solo' && !this.attract;
    const seen: { t: Track; p: Person }[] = [];
    if (on) {
      for (const t of T.tracks) {
        if (!T.isVisible(t, now)) continue;
        const b = T.boxAt(t, this.q, now);
        if (!b || Math.abs(b.x + b.w / 2 - 0.5) > 0.5) continue;
        let p = this.known.get(t.id);
        if (!p) this.known.set(t.id, (p = { id: t.id, name: `NPC ${++this.npc}`, hp: 100, hurt: 0, down: 0, seen: 0, aim: 0, distance: 5, box: { x0: 0, y0: 0, x1: 0, y1: 0 } }));
        const a = this.view.uvToScreen(b.x, b.y + b.h), c = this.view.uvToScreen(b.x + b.w, b.y);
        p.box = { x0: a.x, y0: a.y, x1: c.x, y1: c.y };
        p.distance = t.distance;
        p.seen += dt;
        seen.push({ t, p });
      }
      for (const id of this.known.keys()) if (!T.tracks.some((t) => t.id === id)) this.known.delete(id);
    }
    const friend = this.round.play === 'friend';
    for (const p of this.known.values()) {
      p.hurt *= 1 - damp(7, dt);
      if (friend && this.rival) { p.name = this.rival.name; p.hp = this.rival.hp; p.down = this.rival.down ? 1 : 0; }
      else if (p.down > 0 && (p.down -= dt) <= 0) { p.down = 0; p.hp = 100; p.aim = 0; }
    }
    this.people = seen.map((s) => s.p);
    this.alone = seen.length ? 0 : this.alone + dt;
    if (this.live && this.round.play === 'street') {
      if (this.alone > 5 && this.alone - dt <= 5) this.onEvent({ type: 'alone' });
      // They have no game, so the phone plays their return fire while they are in clear view.
      for (const { t, p } of seen) {
        if (p.down > 0 || p.seen < 1.6 || this.hp <= 0) continue;
        if ((p.aim += dt / Math.max(1.5, 2.8 - this.kills * 0.05)) < 1) continue;
        p.aim = 0;
        const from = t.dir.clone().multiplyScalar(t.distance);
        this.sound.enemyShot(this.pan(from), this.world);
        const lands = Math.random() < 0.55;
        this.fx.incoming(from, this.world, () => { if (lands) this.takeHit(Math.round(rand(7, 12)), from); });
      }
    }
    // Hand the outlines to the painter, keeping each person in the same slot.
    const ids = seen.map((s) => s.t.id);
    this.slots.forEach((id, i) => { if (id !== null && !ids.includes(id)) this.slots[i] = null; });
    for (const id of ids) if (!this.slots.includes(id)) { const i = this.slots.indexOf(null); if (i >= 0) this.slots[i] = id; }
    this.slots.forEach((id, i) => {
      const s = seen.find((x) => x.t.id === id), m = s?.t.mask, b = s && T!.boxAt(s.t, this.q, now);
      if (!s || !m || !b) return this.look.person(i, '', null, null);
      const at = { x: b.x + m.at.x * b.w, y: b.y + m.at.y * b.h, w: m.at.w * b.w, h: m.at.h * b.h };
      const red = s.p.down > 0 ? 1 : s.p.hurt;
      this.look.person(i, `${id}:${m.version}`, m.data, at, lerp(0.2, 1, red), lerp(1, 0.13, red), lerp(0.42, 0.08, red), lerp(0.42, 0.8, red));
    });
  }

  /** Something hit the player. `from` is where it came from, when known. */
  takeHit(n: number, from: Vector3 | null) {
    if (this.hp <= 0 || !this.live) return;
    this.hp = Math.max(0, this.hp - n);
    this.hurt = 1;
    this.trauma = Math.min(1, this.trauma + 0.55);
    this.sound.hurt();
    const b = from?.clone().applyQuaternion(this.q.clone().invert());
    this.onEvent({ type: 'hurt', angle: b ? Math.atan2(b.x, -b.z) : null });
    if (this.hp > 0) { this.sound.myPain(this.hp < 35); buzz('hurt'); return; }
    buzz('down');
    this.sound.say('mydeath', { vol: 0.9 });
    this.aiming = this.firing = false;
    this.stats.deaths++;
    this.combo = this.comboFor = 0;
    this.onEvent({ type: 'down' });
    if (this.round.play === 'friend') this.respawn = 4; else this.finish('down');
  }

  private spot(world: World, fresh: boolean) {
    const lane = this.src.lane;
    if (world === 1) {
      const y = (lane ? lane.yaw : -this.heading) + rand(-0.62, 0.62), d = rand(fresh ? 6 : 4, 9);
      return new Vector3(-Math.sin(y) * d, GROUND + rand(0, 0.75), -Math.cos(y) * d);
    }
    if (lane) {
      const d = fresh ? lane.far + rand(-2, 2) : rand(lane.near, lane.near + 5), side = rand(-lane.half, lane.half);
      return new Vector3(-Math.sin(lane.yaw) * d + Math.cos(lane.yaw) * side, GROUND, -Math.cos(lane.yaw) * d - Math.sin(lane.yaw) * side);
    }
    const y = -this.heading + rand(-0.9, 0.9), d = fresh ? rand(12, 16) : rand(4.5, 9);
    return new Vector3(-Math.sin(y) * d, GROUND, -Math.cos(y) * d);
  }

  /** A spot that is not in line with another enemy, so they do not stand inside each other. */
  private freeSpot(world: World, me?: Enemy) {
    let p = this.spot(world, false);
    const clash = () => this.enemies.some((o) => o !== me && o.dead < 0 && Math.abs(wrapAngle(Math.atan2(o.goal.x, -o.goal.z) - Math.atan2(p.x, -p.z))) < 0.13);
    for (let i = 0; i < 8 && clash(); i++) p = this.spot(world, false);
    return p;
  }

  private spawn() {
    const body = buildBot(this.world), pos = this.spot(this.world, true);
    const e: Enemy = { id: this.nextId++, body, world: this.world, hp: 100, pos, goal: this.freeSpot(this.world), speed: 0, stride: rand(0, 6), aim: 0, wait: 0, hurt: 0, dead: -1, age: 0 };
    this.stage.add(body.root);
    if (this.world !== 1) {
      const m = new Mesh(new PlaneGeometry(1.5, 1.1), this.shadow);
      m.rotation.x = -Math.PI / 2;
      this.stage.add(m);
      this.shadows.set(e.id, m);
    }
    this.enemies.push(e);
  }

  private remove(e: Enemy) {
    this.stage.remove(e.body.root);
    const m = this.shadows.get(e.id);
    if (m) { this.stage.remove(m); m.geometry.dispose(); this.shadows.delete(e.id); }
  }

  private enemyStep(dt: number) {
    const alive = this.enemies.filter((e) => e.dead < 0).length;
    this.spawnIn -= dt;
    const { play } = this.round;
    const want = this.attract ? 3 : play === 'friend' ? 0 : play === 'street' ? (this.alone > 5 ? 1 + Math.floor(this.kills / 8) : 0) : Math.min(this.world === 3 ? 7 : 5, 2 + Math.floor(this.kills / 5) + (this.world === 3 ? 1 : 0));
    if (alive < want && this.spawnIn <= 0 && this.hp > 0) { this.spawn(); this.spawnIn = rand(0.5, 1.6) * Math.max(0.45, 1 - this.kills * 0.015); }

    this.enemies = this.enemies.filter((e) => {
      e.age += dt;
      e.hurt *= 1 - damp(9, dt);
      const { root } = e.body;
      root.position.copy(e.pos);
      root.lookAt(0, e.pos.y, 0);
      root.rotateY(Math.PI);
      const m = this.shadows.get(e.id);
      if (m) { m.position.set(e.pos.x, GROUND + 0.012, e.pos.z); m.visible = e.dead < 0.6; }
      if (e.dead >= 0) {
        e.dead += dt;
        e.body.animate(this.time, e.stride, 0, 0, 0);
        e.body.die(Math.min(1, e.dead / 1.1));
        if (e.dead < 1.1) return true;
        this.remove(e);
        return false;
      }
      const haste = 1 + Math.min(0.9, this.kills * 0.025);
      if (e.world === 3) { this.lurch(e, dt, haste); return true; }
      const to = e.goal.clone().sub(e.pos), far = to.length();
      const top = (e.world === 1 ? 1.5 : 2.7) * haste;
      e.speed = lerp(e.speed, far > 0.25 && e.wait <= 0 ? top : 0, damp(7, dt));
      if (far > 0.02) e.pos.addScaledVector(to.normalize(), Math.min(far, e.speed * dt));
      e.stride += e.speed * dt;
      if (far <= 0.3 || e.wait > 0) {
        // In place: raise the weapon, fire, then move somewhere else.
        e.wait = Math.max(e.wait, 0.01);
        if (this.live && this.hp > 0) e.aim += (dt / 1.45) * haste;
        else if (this.attract && (e.wait += dt) > 2.5) { e.wait = 0; e.goal = this.freeSpot(e.world, e); }
        else e.aim = Math.min(0.9, e.aim + dt / 1.35);
        if (e.aim >= 1) {
          this.enemyFire(e);
          e.aim = 0;
          e.wait = 0;
          e.goal = this.freeSpot(e.world, e);
        }
      }
      e.body.animate(this.time, e.stride, e.speed, clamp(e.aim * 2.2, 0, 1), e.hurt);
      if (e.world === 1) e.body.die(Math.max(0, 1 - e.age / 0.9) * 0.85);
      return true;
    });
  }

  /** Zombies walk straight at you and bite when they arrive. */
  private lurch(e: Enemy, dt: number, haste: number) {
    const near = this.attract ? 5 + (e.id % 3) * 2 : 1.7, d = Math.hypot(e.pos.x, e.pos.z), y = Math.atan2(-e.pos.x, -e.pos.z);
    e.speed = lerp(e.speed, d > near ? (0.95 + (e.id % 4) * 0.22) * haste * (1 - e.hurt * 0.8) : 0, damp(5, dt));
    const nd = Math.max(near, d - e.speed * dt), ny = y + Math.sin(this.time * 0.7 + e.id) * 0.0012;
    e.pos.set(-Math.sin(ny) * nd, GROUND, -Math.cos(ny) * nd);
    e.stride += e.speed * dt;
    if (d <= near + 0.1 && this.live && this.hp > 0) {
      if ((e.aim += dt / 1.1) >= 1) {
        e.aim = 0;
        this.sound.growl(this.pan(e.pos));
        this.takeHit(Math.round(rand(11, 17)), e.pos);
      }
    } else e.aim = Math.max(0, e.aim - dt);
    if (this.live && Math.random() < dt * 0.12) this.sound.growl(this.pan(e.pos));
    e.body.animate(this.time, e.stride, e.speed, e.aim, e.hurt);
  }

  private enemyFire(e: Enemy) {
    const from = e.body.muzzle.getWorldPosition(new Vector3());
    this.sound.enemyShot(this.pan(from), e.world);
    const lands = Math.random() < 0.7;
    this.fx.incoming(from, e.world, () => { if (lands) this.takeHit(Math.round(rand(8, 13) + Math.min(6, this.kills * 0.2)), from); });
  }

  private render() {
    const r = this.renderer;
    r.clear();
    r.render(this.back, this.flat);
    r.clearDepth();
    r.render(this.stage, this.camera);
    if (!this.scoped && !this.attract) {
      r.clearDepth();
      r.render(this.vm.scene, this.vm.camera);
    }
  }
}
