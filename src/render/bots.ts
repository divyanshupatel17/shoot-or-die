import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, DoubleSide, Group, LatheGeometry, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NearestFilter, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import { rand } from '../geom';
import { comicify } from './comic';
import { glowTexture } from './fx';
import type { World } from './look';
import { Builder, v3, type MatName } from './parts';

/** A virtual enemy standing at its own origin, feet at y = 0, facing -z. */
export interface Body {
  root: Group;
  muzzle: Object3D;
  /** Heights in metres used for hit tests and the target frame. */
  height: number;
  head: { y: number; r: number };
  width: number;
  /** `stride` advances with distance walked; `aim` 0..1 raises the weapon. */
  animate(time: number, stride: number, speed: number, aim: number, hurt: number): void;
  /** Falls apart, 0..1. */
  die(p: number): void;
}

const pivot = (parent: Object3D, at: Vector3, ...children: Object3D[]) => {
  const g = new Group();
  g.position.copy(at);
  if (children.length) g.add(...children);
  parent.add(g);
  return g;
};

function walk(o: { hipL: Group; hipR: Group; kneeL?: Group; kneeR?: Group; torso: Group }, stride: number, speed: number) {
  const k = Math.min(1, speed / 2.6), s = stride * 3.1;
  o.hipL.rotation.x = Math.sin(s) * 0.85 * k;
  o.hipR.rotation.x = -Math.sin(s) * 0.85 * k;
  if (o.kneeL && o.kneeR) {
    o.kneeL.rotation.x = -(0.12 + Math.max(0, Math.cos(s)) * 1.15 * k);
    o.kneeR.rotation.x = -(0.12 + Math.max(0, -Math.cos(s)) * 1.15 * k);
  }
  o.torso.rotation.x = -0.14 * k;
  o.torso.rotation.y = Math.sin(s) * 0.12 * k;
  return Math.abs(Math.cos(s)) * 0.05 * k;
}

function robot(): Body {
  const root = new Group(), rig = pivot(root, v3(0, 0, 0));
  const t = new Builder();
  t.blob('paint', v3(0, 0.36, -0.01), v3(0.198, 0.205, 0.14));
  t.blob('polymer', v3(0, 0.12, 0), v3(0.135, 0.16, 0.105));
  t.blob('accent', v3(0, 0.36, -0.115), v3(0.075, 0.055, 0.045));
  t.box('polymer', [0.22, 0.26, 0.1], [0, 0.36, 0.15]);
  t.cone('polymer', v3(0, 0.5, 0), v3(0, 0.6, 0), 0.055, 0.05);
  for (const s of [-1, 1]) t.blob('accent', v3(s * 0.24, 0.46, 0), v3(0.078, 0.078, 0.085));
  t.blob('polymer', v3(0, -0.04, 0), v3(0.155, 0.09, 0.115));
  const torso = pivot(rig, v3(0, 0.98, 0), t.build());

  const h = new Builder();
  h.blob('paint', v3(0, 0.11, 0.01), v3(0.108, 0.135, 0.125));
  h.box('polymer', [0.2, 0.075, 0.07], [0, 0.115, -0.09]);
  for (const s of [-1, 1]) h.pin('accent', 0, 0.11, s * 0.1, s * 0.125, 0.045);
  const visor = new Mesh(new BoxGeometry(0.165, 0.032, 0.02), new MeshBasicMaterial({ color: 0xff3b1f, toneMapped: false }));
  visor.position.set(0, 0.12, -0.125);
  const head = pivot(torso, v3(0, 0.6, 0), h.build(), visor);

  const leg = (s: number) => {
    const shin = new Builder();
    shin.blob('polymer', v3(0, 0, 0), v3(0.062, 0.062, 0.066));
    shin.cone('paint', v3(0, -0.04, 0), v3(0, -0.37, 0.01), 0.062, 0.045);
    shin.box('polymer', [0.1, 0.07, 0.25], [0, -0.425, -0.045]);
    const thigh = new Builder();
    thigh.cone('paint', v3(0, -0.02, 0), v3(0, -0.41, 0), 0.088, 0.062);
    thigh.box('accent', [0.05, 0.13, 0.02], [s * 0.03, -0.2, -0.078]);
    const hip = pivot(rig, v3(s * 0.105, 0.92, 0), thigh.build());
    return { hip, knee: pivot(hip, v3(0, -0.43, 0), shin.build()) };
  };
  const L = leg(-1), R = leg(1);

  // Both arms and the weapon swing up together from one shoulder pivot.
  const a = new Builder();
  a.cone('polymer', v3(0.25, 0, 0), v3(0.21, -0.17, -0.12), 0.05, 0.043);
  a.cone('paint', v3(0.21, -0.17, -0.12), v3(0.06, -0.13, -0.34), 0.052, 0.036);
  a.cone('polymer', v3(-0.25, 0, 0), v3(-0.2, -0.16, -0.22), 0.05, 0.043);
  a.cone('paint', v3(-0.2, -0.16, -0.22), v3(0.02, -0.09, -0.5), 0.052, 0.036);
  a.slab('polymer', [[0.12, -0.12], [0.62, -0.1], [0.62, -0.04], [0.1, -0.02]], 0.055);
  a.slab('accent', [[0.32, -0.12], [0.42, -0.11], [0.45, -0.26], [0.37, -0.27]], 0.04);
  a.tube('steel', 0.6, 0.84, -0.065, 0.014);
  const arms = pivot(torso, v3(0, 0.44, 0), a.build());
  const muzzle = new Object3D();
  muzzle.position.set(0, -0.065, -0.88);
  arms.add(muzzle);

  return {
    root, muzzle, height: 1.8, head: { y: 1.7, r: 0.15 }, width: 0.62,
    animate(time, stride, speed, aim, hurt) {
      rig.position.y = -0.04 + walk({ hipL: L.hip, hipR: R.hip, kneeL: L.knee, kneeR: R.knee, torso }, stride, speed);
      arms.rotation.x = -0.55 * (1 - aim) + Math.sin(time * 2) * 0.015;
      head.rotation.y = Math.sin(time * 1.3) * 0.22 * (1 - aim);
      torso.rotation.x += hurt * 0.35;
      visor.material.color.setRGB(1, 0.23 + hurt * 0.7, 0.12 + hurt * 0.8);
    },
    die(p) {
      rig.rotation.x = Math.min(1, p * 2.2) ** 2 * 1.45;
      rig.position.y = -0.04 + Math.min(1, p * 2.2) * 0.1;
      visor.visible = p < 0.3 && Math.random() > 0.5;
      root.scale.setScalar(p > 0.75 ? Math.max(0.001, 1 - (p - 0.75) * 4) : 1);
    },
  };
}

function pixels(w: number, h: number, base: string, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const c = el.getContext('2d')!;
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.random();
    c.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.22})` : `rgba(0,0,0,${(0.5 - v) * 0.26})`;
    c.fillRect(x, y, 1, 1);
  }
  draw(c);
  const t = new CanvasTexture(el);
  t.magFilter = t.minFilter = NearestFilter;
  t.colorSpace = SRGBColorSpace;
  return t;
}

let blockMats: Record<'skin' | 'face' | 'suit' | 'chest' | 'legs' | 'dark', MeshStandardMaterial> | undefined;
export function blockMaterials() {
  const m = (map: CanvasTexture) => new MeshStandardMaterial({ map, roughness: 1, metalness: 0 });
  return (blockMats ??= {
    skin: m(pixels(8, 8, '#d98a4e', () => {})),
    face: m(pixels(8, 8, '#d98a4e', (c) => {
      c.fillStyle = '#2a1a12'; c.fillRect(0, 0, 8, 2); c.fillRect(0, 2, 1, 2); c.fillRect(7, 2, 1, 2);
      c.fillStyle = '#e8321e'; c.fillRect(1, 3, 2, 2); c.fillRect(5, 3, 2, 2);
      c.fillStyle = '#fff'; c.fillRect(2, 3, 1, 1); c.fillRect(6, 3, 1, 1);
      c.fillStyle = '#5a2d1a'; c.fillRect(2, 6, 4, 1);
    })),
    suit: m(pixels(8, 12, '#f0ad12', () => {})),
    chest: m(pixels(8, 12, '#f0ad12', (c) => {
      for (let i = 0; i < 8; i++) { c.fillStyle = '#1c1a17'; c.fillRect(i, 7 + (i % 4 < 2 ? 0 : 1), 1, 1); }
      c.fillStyle = '#1c1a17'; c.fillRect(3, 0, 2, 7); c.fillRect(0, 10, 8, 2);
    })),
    legs: m(pixels(4, 12, '#2f3440', (c) => { c.fillStyle = '#15161a'; c.fillRect(0, 9, 4, 3); })),
    dark: m(pixels(8, 4, '#33363d', () => {})),
  });
}

function blockman(): Body {
  const M = blockMaterials(), root = new Group(), rig = pivot(root, v3(0, 0, 0));
  const box = (w: number, h: number, d: number, mat: MeshStandardMaterial | MeshStandardMaterial[], y = 0, z = 0, x = 0) => {
    const m = new Mesh(new BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  };
  const torso = pivot(rig, v3(0, 0.72, 0), box(0.48, 0.7, 0.25, [M.suit, M.suit, M.suit, M.suit, M.suit, M.chest], 0.35));
  const head = pivot(torso, v3(0, 0.7, 0), box(0.46, 0.46, 0.46, [M.skin, M.skin, M.dark, M.skin, M.skin, M.face], 0.24));
  const hipL = pivot(rig, v3(-0.12, 0.72, 0), box(0.235, 0.72, 0.24, M.legs, -0.36));
  const hipR = pivot(rig, v3(0.12, 0.72, 0), box(0.235, 0.72, 0.24, M.legs, -0.36));
  const arms = pivot(torso, v3(0, 0.58, 0),
    box(0.2, 0.2, 0.68, M.suit, 0, -0.28, 0.3), box(0.2, 0.2, 0.68, M.suit, 0, -0.28, -0.3),
    box(0.2, 0.2, 0.12, M.skin, 0, -0.68, 0.3), box(0.2, 0.2, 0.12, M.skin, 0, -0.68, -0.3),
    box(0.1, 0.13, 0.62, M.dark, 0.05, -0.75, 0.1));
  const muzzle = new Object3D();
  muzzle.position.set(0.1, 0.05, -1.08);
  arms.add(muzzle);
  return {
    root, muzzle, height: 1.88, head: { y: 1.66, r: 0.27 }, width: 0.78,
    animate(time, stride, speed, aim, hurt) {
      rig.position.y = walk({ hipL, hipR, torso }, stride, speed);
      arms.rotation.x = -1.1 * (1 - aim) + Math.sin(time * 2.2) * 0.03;
      head.rotation.y = Math.sin(time * 1.1) * 0.3 * (1 - aim);
      torso.rotation.x += hurt * 0.3;
    },
    die(p) { root.visible = p < 0.05; },
  };
}

function wraith(): Body {
  const root = new Group(), rig = pivot(root, v3(0, 0, 0));
  const u = { time: { value: 0 }, fade: { value: 1 }, hurt: { value: 0 }, tint: { value: new Color(0x6fffd0) } };
  const cloak = new ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */ `
      uniform float time; varying vec3 n, v, o;
      void main() {
        o = position; vec3 q = position;
        float hem = smoothstep(1.15, .1, q.y);
        q.x += sin(q.y * 5. - time * 3.2 + q.z * 4.) * .09 * hem; q.z += cos(q.y * 4. - time * 2.6 + q.x * 5.) * .11 * hem;
        vec4 m = modelViewMatrix * vec4(q, 1.); n = normalize(normalMatrix * normal); v = -m.xyz; gl_Position = projectionMatrix * m;
      }`,
    fragmentShader: /* glsl */ `
      uniform float time, fade, hurt; uniform vec3 tint; varying vec3 n, v, o;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float a = atan(o.x, o.z);
        float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 2.5);
        float t = ns(vec2(a * 4., o.y * 5. + time * 1.4)) * .6 + ns(vec2(a * 9., o.y * 11. + time * 2.4)) * .4;
        float hem = smoothstep(.05, .75, o.y + (t - .5) * .7);
        float gone = smoothstep(1. - fade - .12, 1. - fade + .12, t * .8 + .1);
        vec3 c = mix(vec3(.008, .035, .045), tint, rim * .8 + t * t * .16) + hurt * vec3(.9);
        gl_FragColor = vec4(c, (.46 + rim * .54) * hem * gone);
        #include <colorspace_fragment>
      }`,
  });
  const prof = [[0.42, 0.05], [0.36, 0.35], [0.29, 0.75], [0.25, 1.05], [0.29, 1.27], [0.25, 1.38], [0.12, 1.46], [0.155, 1.55], [0.175, 1.68], [0.14, 1.82], [0.05, 1.9], [0.001, 1.91]];
  const body = new Mesh(new LatheGeometry(prof.map(([r, y]) => new Vector2(r, y)), 30), cloak);
  body.scale.z = 0.8;
  const bone = new MeshBasicMaterial({ color: 0x8fe8c8, transparent: true, opacity: 0.8 });
  const arm = (s: number) => {
    const m = new Mesh(new LatheGeometry([[0.075, 0], [0.062, 0.16], [0.052, 0.34], [0.07, 0.5], [0.092, 0.6]].map(([r, y]) => new Vector2(r, y)), 14), cloak);
    m.rotation.x = -Math.PI / 2;
    m.scale.x = 0.62;
    const claw = new Mesh(new Builder()
      .capsule('polymer', v3(0, -0.01, -0.5), v3(0, -0.015, -0.62), 0.022)
      .capsule('polymer', v3(-0.02, -0.01, -0.62), v3(-0.045, -0.035, -0.76), 0.008)
      .capsule('polymer', v3(0, 0, -0.63), v3(0, -0.02, -0.8), 0.008)
      .capsule('polymer', v3(0.02, -0.01, -0.62), v3(0.045, -0.035, -0.76), 0.008)
      .geometry('polymer'), bone);
    return pivot(rig, v3(s * 0.2, 1.3, 0), m, claw);
  };
  const aL = arm(-1), aR = arm(1);
  const glow = new MeshBasicMaterial({ color: 0xf4fff2, toneMapped: false, transparent: true });
  const dark = new MeshBasicMaterial({ color: 0x010807, transparent: true, opacity: 0.94 });
  const face = pivot(rig, v3(0, 1.66, -0.125));
  const hood = new Mesh(new SphereGeometry(0.115, 18, 14), dark);
  hood.scale.set(1, 1.25, 0.35);
  face.add(hood);
  for (const s of [-1, 1]) {
    const e = new Mesh(new SphereGeometry(0.026, 12, 10), glow);
    e.position.set(s * 0.045, 0.03, -0.04);
    e.scale.set(1, 0.7, 0.5);
    e.rotation.z = s * 0.45;
    const halo = new Mesh(new SphereGeometry(0.05, 12, 10), new MeshBasicMaterial({ color: 0x3cffb0, transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false }));
    halo.position.copy(e.position);
    face.add(e, halo);
  }
  const mouth = new Mesh(new SphereGeometry(0.03, 12, 10), new MeshBasicMaterial({ color: 0x0c3a30, transparent: true }));
  mouth.position.set(0, -0.055, -0.035);
  mouth.scale.set(0.8, 1.5, 0.4);
  face.add(mouth);
  rig.add(body);
  const orb = new Mesh(new PlaneGeometry(0.55, 0.55), new MeshBasicMaterial({ map: glowTexture(), side: DoubleSide, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
  const muzzle = pivot(rig, v3(0, 1.3, -0.92), orb);
  return {
    root, muzzle, height: 1.95, head: { y: 1.9, r: 0.19 }, width: 0.66,
    animate(time, _stride, speed, aim, hurt) {
      u.time.value = time;
      u.hurt.value = hurt;
      rig.position.y = 0.16 + Math.sin(time * 1.9) * 0.08;
      rig.rotation.x = -0.1 * speed;
      rig.rotation.z = Math.sin(time * 1.2) * 0.06;
      aL.rotation.x = aR.rotation.x = -0.75 * (1 - aim) + Math.sin(time * 2.3) * 0.08;
      aL.rotation.y = -0.16 * aim;
      aR.rotation.y = 0.16 * aim;
      orb.scale.setScalar(0.01 + aim * (1 + Math.sin(time * 22) * 0.16));
      mouth.scale.y = 1.5 + aim * 1.3;
    },
    die(p) {
      u.fade.value = 1 - p * 1.15;
      bone.opacity = Math.max(0, 0.8 - p * 1.6);
      rig.position.y = 0.2 + p * 1.1;
      rig.scale.set(1 - p * 0.35, 1 + p * 0.8, 1 - p * 0.35);
      face.visible = p < 0.35;
      orb.visible = false;
    },
  };
}

let zed: Record<'skin' | 'shirt' | 'jeans' | 'dark', MeshStandardMaterial> | undefined;

function zombie(): Body {
  const skinny = rand(0.88, 1.08), root = new Group(), rig = pivot(root, v3(0, 0, 0));
  const M = (zed ??= (() => {
    const m = (base: string, stain: string, n: number) => {
      const map = pixels(48, 48, base, (c) => { for (let i = 0; i < n; i++) { c.fillStyle = stain; c.globalAlpha = rand(0.2, 0.7); c.beginPath(); c.arc(rand(0, 48), rand(0, 48), rand(1, 5), 0, 7); c.fill(); } });
      map.magFilter = LinearFilter;
      return new MeshStandardMaterial({ map, roughness: 0.95 });
    };
    return { skin: m('#8a9a6c', '#4c5a3a', 26), shirt: m('#8c4a34', '#2b1a12', 30), jeans: m('#46506a', '#20242e', 22), dark: m('#1d1a17', '#000', 4) };
  })());
  // The builder's slots stand in for skin, cloth and hair here.
  const put = (b: Builder, ...slots: [MatName, keyof typeof M][]) => slots.map(([s, k]) => new Mesh(b.geometry(s), M[k]));
  const t = new Builder();
  t.blob('paint', v3(0, 0.34, 0.02), v3(0.2, 0.22, 0.13));
  t.blob('paint', v3(0, 0.12, 0), v3(0.165, 0.17, 0.115));
  t.blob('polymer', v3(0.07, 0.2, -0.1), v3(0.05, 0.07, 0.03));
  t.cone('polymer', v3(0, 0.5, -0.02), v3(0, 0.63, -0.07), 0.06, 0.052);
  const torso = pivot(rig, v3(0, 0.9, 0), ...put(t, ['paint', 'shirt'], ['polymer', 'skin']));
  const h = new Builder();
  h.blob('polymer', v3(0, 0.12, 0), v3(0.093, 0.125, 0.108));
  h.blob('polymer', v3(0, 0.045, -0.035), v3(0.066, 0.06, 0.07));
  h.blob('polymer', v3(0, 0.1, -0.11), v3(0.016, 0.026, 0.018));
  h.blob('accent', v3(0, 0.17, 0.028), v3(0.099, 0.1, 0.104));
  for (const s of [-1, 1]) h.blob('accent', v3(s * 0.037, 0.125, -0.092), v3(0.024, 0.02, 0.016));
  h.blob('accent', v3(0, 0.03, -0.088), v3(0.036, 0.024, 0.018));
  const glow = new MeshBasicMaterial({ color: 0xffd23a, toneMapped: false });
  const eyes = [-1, 1].map((s) => { const e = new Mesh(new SphereGeometry(0.0105, 8, 6), glow); e.position.set(s * 0.037, 0.124, -0.107); return e; });
  const head = pivot(torso, v3(0, 0.62, -0.07), ...put(h, ['polymer', 'skin'], ['accent', 'dark']), ...eyes);
  const leg = (s: number) => {
    const shin = new Builder(), thigh = new Builder();
    shin.cone('paint', v3(0, 0.02, 0), v3(0, s > 0 ? -0.2 : -0.36, 0), 0.066, 0.06);
    shin.cone('polymer', v3(0, -0.18, 0), v3(0, -0.4, 0), 0.044, 0.036);
    shin.box('accent', [0.09, 0.07, 0.24], [0, -0.415, -0.05]);
    thigh.cone('paint', v3(0, 0.02, 0), v3(0, -0.42, 0), 0.09, 0.066);
    const hip = pivot(rig, v3(s * 0.095, 0.88, 0), ...put(thigh, ['paint', 'jeans']));
    return { hip, knee: pivot(hip, v3(0, -0.42, 0), ...put(shin, ['paint', 'jeans'], ['polymer', 'skin'], ['accent', 'dark'])) };
  };
  const L = leg(-1), R = leg(1);
  const arm = (s: number) => {
    const b = new Builder();
    b.cone('paint', v3(0, 0, 0), v3(s * 0.02, -0.01, -0.22), 0.06, 0.056);
    b.cone('polymer', v3(s * 0.02, -0.01, -0.2), v3(-s * 0.02, 0.01, -0.5), 0.042, 0.03);
    b.blob('polymer', v3(-s * 0.02, 0.01, -0.54), v3(0.036, 0.02, 0.048));
    for (let i = -1; i < 3; i++) b.capsule('polymer', v3(-s * 0.02 + i * 0.017 - 0.008, 0.01, -0.57), v3(-s * 0.02 + i * 0.022 - 0.01, -0.03, -0.645), 0.0075);
    return pivot(torso, v3(s * 0.215, 0.43, 0), ...put(b, ['paint', 'shirt'], ['polymer', 'skin']));
  };
  const aL = arm(-1), aR = arm(1), muzzle = new Object3D(), off = rand(0, 6), limp = rand(0.4, 0.9);
  muzzle.position.set(0, 1.3, -0.6);
  rig.add(muzzle);
  root.scale.set(skinny, rand(0.94, 1.05), skinny);
  return {
    root, muzzle, height: 1.76, head: { y: 1.62, r: 0.16 }, width: 0.6,
    animate(time, stride, speed, aim, hurt) {
      const k = Math.min(1, speed / 1.2), s = stride * 4.2;
      rig.position.y = -0.03 + Math.abs(Math.cos(s)) * 0.045 * k;
      L.hip.rotation.x = Math.sin(s) * 0.62 * k + 0.05;
      R.hip.rotation.x = -Math.sin(s) * 0.4 * k * limp;
      L.knee.rotation.x = -0.12 - Math.max(0, Math.cos(s)) * 0.9 * k;
      R.knee.rotation.x = -0.3 - Math.max(0, -Math.cos(s)) * 0.35 * k;
      torso.rotation.set(-0.24 - aim * 0.16 + hurt * 0.6, Math.sin(s) * 0.16 * k, Math.sin(s + 0.6) * 0.13 * k + Math.sin(time * 0.9 + off) * 0.03);
      head.rotation.set(0.12 + Math.sin(time * 1.7 + off) * 0.1, Math.sin(time * 0.8 + off) * 0.2, 0.24 * Math.sin(off) + Math.sin(time * 2.3 + off) * 0.05);
      // Arms claw forward, then swing down on a bite.
      const swipe = aim > 0.7 ? (aim - 0.7) / 0.3 : 0;
      aL.rotation.x = 0.16 + Math.sin(time * 2.1 + off) * 0.12 + swipe * 0.9;
      aR.rotation.x = 0.02 + Math.sin(time * 1.8 + off + 2) * 0.14 + swipe * 0.7;
      aL.rotation.y = -0.1;
      aR.rotation.y = 0.12;
    },
    die(p) {
      const f = Math.min(1, p * 1.9);
      rig.rotation.x = f * f * 1.5;
      rig.position.y = -0.03 + f * 0.1;
      eyes.forEach((e) => (e.visible = p < 0.35));
      root.scale.setScalar(p > 0.8 ? Math.max(0.001, 1 - (p - 0.8) * 5) : skinny);
    },
  };
}

export const buildBot = (world: World): Body => {
  if (world !== 4) return [robot, wraith, blockman, zombie][world]();
  const b = robot();
  comicify(b.root, 0.014);
  return b;
};
