import {
  AdditiveBlending, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Vector3,
} from 'three';
import { leftHand, rightHand } from './hands';
import { Builder, signTexture, type P2 } from './parts';

export type GunId = 'shutter' | 'burst' | 'zoom';

export interface GunModel {
  root: Group;
  mag: Group;
  bolt: Group;
  handR: Group;
  handL: Group;
  /** Rest position of the left hand, so reload animations can return to it. */
  handLRest: Vector3;
  magWell: Vector3;
  boltHandle: Vector3;
  muzzle: Object3D;
  eject: Object3D;
  /** One per entry in the weapon's sight list; `eye` is what gets centred when aiming. */
  sights: { group: Group; eye: Vector3 }[];
}

let dotTex: CanvasTexture | undefined;
function dotTexture() {
  if (dotTex) return dotTex;
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const c = el.getContext('2d')!;
  c.strokeStyle = 'rgba(255,64,40,.95)';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(64, 64, 44, 0, 7);
  c.stroke();
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(64, 64);
    c.rotate((i * Math.PI) / 2);
    c.clearRect(38, -7, 14, 14);
    c.fillStyle = 'rgba(255,64,40,.95)';
    c.fillRect(40, -2, 14, 4);
    c.restore();
  }
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 9);
  g.addColorStop(0, '#ffd9cf');
  g.addColorStop(0.45, '#ff3a22');
  g.addColorStop(1, 'rgba(255,40,20,0)');
  c.fillStyle = g;
  c.fillRect(52, 52, 24, 24);
  return (dotTex = new CanvasTexture(el));
}

/** Open holographic sight: you look through its window at the dot. */
function holoSight(a: number, rail: number) {
  const b = new Builder();
  const w = 0.021, h0 = rail + 0.012, h1 = rail + 0.056;
  b.slab('polymer', [[a - 0.032, rail + 0.002], [a + 0.034, rail + 0.002], [a + 0.034, rail + 0.013], [a + 0.026, rail + 0.019], [a - 0.03, rail + 0.016]], 0.036);
  // Window frame, extruded along the barrel.
  for (const s of [-1, 1]) {
    b.slab('polymer', [[a - 0.008, h0], [a + 0.026, h0], [a + 0.024, h1], [a + 0.002, h1]], 0.0042, { x: s * (w + 0.0012), bevel: 0.0012 });
  }
  b.slab('polymer', [[a + 0.002, h1 - 0.001], [a + 0.024, h1 - 0.001], [a + 0.022, h1 + 0.004], [a + 0.004, h1 + 0.004]], w * 2 + 0.006, { bevel: 0.0015 });
  b.pin('steel', a - 0.018, rail + 0.009, 0.018, 0.0235, 0.006);
  b.pin('steel', a + 0.012, rail + 0.008, 0.018, 0.022, 0.004);
  const group = b.build('holo');
  const eye = new Vector3(0, (h0 + h1) / 2 + 0.003, -a);
  const glass = new Mesh(new PlaneGeometry(w * 2, h1 - h0), new MeshBasicMaterial({ color: 0x9fd6e8, transparent: true, opacity: 0.09, side: DoubleSide, depthWrite: false }));
  glass.position.set(0, (h0 + h1) / 2, -(a + 0.013));
  const dot = new Mesh(new PlaneGeometry(0.026, 0.026), new MeshBasicMaterial({ map: dotTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
  dot.position.set(0, eye.y, -(a + 0.0125));
  dot.name = 'dot';
  group.add(glass, dot);
  return { group, eye };
}

function scopeSight(a: number, rail: number, length: number, bell: number) {
  const b = new Builder();
  const up = rail + 0.016 + bell * 0.95;
  const r = bell * 0.62, h = length / 2;
  b.lathe('polymer', [
    [a - h, bell * 0.72], [a - h, bell * 0.86], [a - h + 0.03, bell * 0.86], [a - h + 0.042, r], [a + h - 0.06, r],
    [a + h - 0.03, bell], [a + h, bell], [a + h, bell * 0.86], [a + h - 0.012, bell * 0.84],
  ], up);
  b.tube('polymer', a - 0.014, a + 0.014, up, r + 0.0035);
  b.pin('steel', a, up, r, r + 0.016, 0.0085);
  b.cone('steel', new Vector3(0, up + r, -a), new Vector3(0, up + r + 0.015, -a), 0.0092, 0.0085);
  b.ring('accent', new Vector3(0, up, -(a + h - 0.004)), new Vector3(0, 0, 1), bell * 0.985, 0.0013);
  for (const m of [a - h * 0.42, a + h * 0.3]) {
    b.tube('steel', m - 0.006, m + 0.006, up, r + 0.003);
    b.slab('steel', [[m - 0.008, rail + 0.001], [m + 0.008, rail + 0.001], [m + 0.006, up - r + 0.002], [m - 0.006, up - r + 0.002]], 0.024);
  }
  const group = b.build('scope');
  for (const [pos, rad, color] of [[a - h + 0.002, bell * 0.74, 0x0b0f16], [a + h - 0.003, bell * 0.86, 0x34507a]] as const) {
    const lens = new Mesh(new PlaneGeometry(rad * 2, rad * 2, 1, 1), new MeshStandardMaterial({ color, metalness: 0.9, roughness: 0.12, side: DoubleSide, alphaTest: 0.5, alphaMap: discTexture() }));
    lens.position.set(0, up, -pos);
    group.add(lens);
  }
  return { group, eye: new Vector3(0, up, -(a - h)) };
}

let disc: CanvasTexture | undefined;
function discTexture() {
  if (disc) return disc;
  const el = document.createElement('canvas');
  el.width = el.height = 64;
  const c = el.getContext('2d')!;
  c.fillStyle = '#fff';
  c.beginPath();
  c.arc(32, 32, 31, 0, 7);
  c.fill();
  return (disc = new CanvasTexture(el));
}

function sign(root: Group, text: string, a: number, up: number, w: number, h: number, x: number) {
  const mat = new MeshStandardMaterial({ map: signTexture(text), roughness: 0.55, metalness: 0.1 });
  for (const s of [-1, 1]) {
    const m = new Mesh(new PlaneGeometry(w, h), mat);
    m.position.set(s * x, up, -a);
    m.rotation.y = (s * Math.PI) / 2;
    root.add(m);
  }
}

const grip: P2[] = [[-0.03, -0.024], [-0.072, -0.024], [-0.08, -0.04], [-0.113, -0.128], [-0.108, -0.137], [-0.073, -0.141], [-0.067, -0.134], [-0.041, -0.058]];

function triggerGroup(b: Builder, a = 0) {
  const s = (p: P2[]) => p.map(([x, y]) => [x + a, y] as P2);
  b.slab('polymer', s([[-0.034, -0.026], [0.026, -0.026], [0.026, -0.053], [0.018, -0.06], [-0.032, -0.06], [-0.04, -0.05]]), 0.013,
    { bevel: 0.0015, holes: [s([[-0.031, -0.03], [-0.035, -0.049], [-0.03, -0.055], [0.017, -0.055], [0.021, -0.051], [0.021, -0.03]])] });
  b.slab('steel', s([[-0.006, -0.028], [0.002, -0.028], [0.001, -0.04], [0.006, -0.05], [0.001, -0.051], [-0.006, -0.042]]), 0.006, { bevel: 0.001 });
}

function assemble(p: {
  body: Builder; mag: Builder; bolt: Builder; gripAt: Vector3; handAt: Vector3; handR: number;
  magWell: Vector3; boltHandle: Vector3; muzzle: Vector3; eject: Vector3; sights: GunModel['sights'];
}): GunModel {
  const root = p.body.build('gun');
  const mag = p.mag.build('mag');
  const bolt = p.bolt.build('bolt');
  const handR = rightHand();
  handR.position.copy(p.gripAt);
  const handL = leftHand(p.handR);
  handL.position.copy(p.handAt);
  const muzzle = new Object3D();
  muzzle.position.copy(p.muzzle);
  const eject = new Object3D();
  eject.position.copy(p.eject);
  root.add(mag, bolt, handR, handL, muzzle, eject, ...p.sights.map((s) => s.group));
  return {
    root, mag, bolt, handR, handL, muzzle, eject, sights: p.sights,
    handLRest: p.handAt.clone(), magWell: p.magWell, boltHandle: p.boltHandle,
  };
}

/** Assault rifle. */
function shutter(): GunModel {
  const b = new Builder();
  const rail = 0.036;
  b.slab('polymer', [[-0.108, -0.027], [0.03, -0.027], [0.036, -0.034], [0.094, -0.034], [0.1, -0.012], [0.128, -0.008], [0.128, 0.006], [-0.108, 0.006]], 0.036);
  b.slab('paint', [[-0.112, 0.004], [0.13, 0.004], [0.13, 0.03], [0.122, 0.036], [-0.1, 0.036], [-0.112, 0.028]], 0.038);
  b.slab('steel', [[0.028, 0.009], [0.088, 0.009], [0.088, 0.024], [0.028, 0.024]], 0.0395, { bevel: 0.001 });
  b.slab('polymer', grip, 0.028, { bevel: 0.006 });
  triggerGroup(b, -0.002);
  for (const [a, u] of [[-0.092, -0.012], [-0.036, -0.014], [0.108, 0.002]] as P2[]) b.pin('steel', a, u, -0.0195, 0.0195, 0.0036);
  // Handguard with cooling slots, flat-sided so the rail sits on it.
  const slots: P2[][] = [];
  for (let i = 0; i < 5; i++) slots.push([[0.158 + i * 0.041, 0.004], [0.184 + i * 0.041, 0.004], [0.18 + i * 0.041, 0.017], [0.154 + i * 0.041, 0.017]]);
  b.slab('polymer', [[0.13, -0.018], [0.36, -0.016], [0.372, -0.008], [0.372, 0.026], [0.36, 0.034], [0.13, 0.034]], 0.043, { bevel: 0.007, holes: slots });
  b.tube('steel', 0.13, 0.372, 0.01, 0.012);
  b.slab('accent', [[0.334, -0.018], [0.346, -0.018], [0.346, 0.0355], [0.334, 0.0355]], 0.0445, { bevel: 0.006 });
  b.rail(-0.1, 0.366, rail);
  b.tube('steel', 0.37, 0.47, 0.01, 0.0082);
  b.lathe('steel', [[0.462, 0.0085], [0.464, 0.0125], [0.478, 0.0125], [0.48, 0.0105], [0.486, 0.0105], [0.488, 0.0125], [0.496, 0.0125], [0.498, 0.0105], [0.504, 0.0105], [0.506, 0.0125], [0.52, 0.0118], [0.522, 0.006], [0.51, 0.005]], 0.01);
  b.slab('polymer', [[0.352, 0.04], [0.366, 0.04], [0.362, 0.058], [0.356, 0.058]], 0.012, { bevel: 0.0015 });
  // Buffer tube and stock.
  b.tube('steel', -0.19, -0.108, 0.012, 0.0145);
  b.slab('polymer', [[-0.165, 0.034], [-0.29, 0.036], [-0.304, 0.028], [-0.304, -0.082], [-0.294, -0.09], [-0.278, -0.086], [-0.262, -0.052], [-0.19, -0.014], [-0.165, -0.01]], 0.033,
    { bevel: 0.007, holes: [[[-0.206, -0.006], [-0.272, -0.032], [-0.282, -0.052], [-0.284, -0.006]]] });
  b.slab('rubber', [[-0.302, 0.03], [-0.313, 0.026], [-0.313, -0.08], [-0.302, -0.087]], 0.035, { bevel: 0.003 });

  const mag = new Builder();
  mag.slab('mag', [[0.04, -0.026], [0.09, -0.026], [0.095, -0.07], [0.106, -0.112], [0.124, -0.158], [0.077, -0.176], [0.059, -0.13], [0.047, -0.08]], 0.025, { bevel: 0.004 });
  mag.slab('polymer', [[0.127, -0.154], [0.075, -0.174], [0.071, -0.184], [0.122, -0.166]], 0.03, { bevel: 0.003 });
  for (let i = 0; i < 3; i++) mag.slab('polymer', [[0.053 + i * 0.006, -0.076 - i * 0.026], [0.094 + i * 0.007, -0.066 - i * 0.026], [0.095 + i * 0.007, -0.07 - i * 0.026], [0.054 + i * 0.006, -0.08 - i * 0.026]], 0.0262, { bevel: 0.0006 });

  const bolt = new Builder();
  bolt.slab('steel', [[-0.108, 0.027], [-0.092, 0.027], [-0.092, 0.0345], [-0.108, 0.0345]], 0.05, { bevel: 0.0015 });
  bolt.pin('steel', 0.036, 0.0165, 0.018, 0.032, 0.0045);

  const model = assemble({
    body: b, mag, bolt, gripAt: new Vector3(0, -0.022, 0.054), handAt: new Vector3(0, 0.008, -0.262), handR: 0.0235,
    magWell: new Vector3(0, -0.13, -0.085), boltHandle: new Vector3(-0.012, 0.03, 0.1),
    muzzle: new Vector3(0, 0.01, -0.53), eject: new Vector3(0.022, 0.018, -0.055),
    sights: [holoSight(0.0, rail + 0.004), scopeSight(-0.005, rail + 0.004, 0.135, 0.0215)],
  });
  sign(model.root, 'SMILE', -0.036, 0.0195, 0.106, 0.0235, 0.0193);
  return model;
}

/** Submachine gun. */
function burst(): GunModel {
  const b = new Builder();
  const rail = 0.034;
  b.slab('accent', [[-0.1, -0.004], [0.2, -0.004], [0.21, 0.006], [0.206, 0.03], [0.198, 0.034], [-0.094, 0.034], [-0.1, 0.028]], 0.036, { bevel: 0.004 });
  b.slab('polymer', [[-0.1, -0.027], [0.028, -0.027], [0.034, -0.05], [0.088, -0.05], [0.094, -0.02], [0.2, -0.02], [0.206, -0.002], [-0.1, -0.002]], 0.034, { bevel: 0.004 });
  b.slab('steel', [[0.03, 0.008], [0.08, 0.008], [0.08, 0.023], [0.03, 0.023]], 0.0375, { bevel: 0.001 });
  b.slab('polymer', grip, 0.028, { bevel: 0.006 });
  triggerGroup(b, -0.002);
  b.rail(-0.09, 0.2, rail);
  b.tube('steel', 0.2, 0.25, 0.012, 0.0085);
  b.lathe('polymer', [[0.24, 0.0085], [0.242, 0.016], [0.33, 0.016], [0.333, 0.013], [0.333, 0.006], [0.32, 0.005]], 0.012);
  for (const a of [0.262, 0.282, 0.302]) b.ring('steel', new Vector3(0, 0.012, -a), new Vector3(0, 0, 1), 0.016, 0.0012);
  for (const s of [-1, 1]) b.tube('steel', -0.27, -0.098, 0.016, 0.0042, 0.0042, s * 0.011);
  b.slab('rubber', [[-0.268, 0.032], [-0.282, 0.03], [-0.284, -0.07], [-0.27, -0.074]], 0.034, { bevel: 0.004 });

  const mag = new Builder();
  mag.slab('polymer', [[0.041, -0.04], [0.082, -0.04], [0.088, -0.11], [0.1, -0.186], [0.06, -0.192], [0.049, -0.115]], 0.023, { bevel: 0.0035 });
  mag.slab('paint', [[0.1, -0.182], [0.058, -0.189], [0.057, -0.199], [0.102, -0.192]], 0.028, { bevel: 0.003 });

  const bolt = new Builder();
  bolt.pin('steel', 0.1, 0.022, -0.018, -0.036, 0.0052);
  bolt.pin('rubber', 0.1, 0.022, -0.034, -0.046, 0.0066);

  const model = assemble({
    body: b, mag, bolt, gripAt: new Vector3(0, -0.022, 0.054), handAt: new Vector3(0, 0.006, -0.16), handR: 0.0225,
    magWell: new Vector3(0, -0.14, -0.08), boltHandle: new Vector3(-0.045, 0.02, -0.1),
    muzzle: new Vector3(0, 0.012, -0.345), eject: new Vector3(0.02, 0.016, -0.055),
    sights: [holoSight(0.01, rail + 0.004)],
  });
  sign(model.root, 'SAY CHEESE', -0.036, 0.0155, 0.096, 0.023, 0.0183);
  return model;
}

/** Bolt-action sniper rifle. */
function zoom(): GunModel {
  const b = new Builder();
  const rail = 0.03;
  b.slab('paint', [[-0.33, 0.012], [-0.2, 0.016], [-0.11, 0.004], [-0.04, 0.006], [0.27, 0.006], [0.285, -0.004], [0.27, -0.026], [0.1, -0.034], [-0.02, -0.034], [-0.046, -0.044], [-0.082, -0.128], [-0.116, -0.124], [-0.106, -0.062], [-0.13, -0.045], [-0.2, -0.062], [-0.325, -0.1], [-0.338, -0.09]], 0.036,
    { bevel: 0.008, holes: [[[-0.2, -0.01], [-0.29, -0.03], [-0.3, -0.066], [-0.21, -0.04]]] });
  b.slab('rubber', [[-0.334, 0.014], [-0.35, 0.01], [-0.354, -0.09], [-0.336, -0.1]], 0.036, { bevel: 0.004 });
  b.slab('polymer', [[-0.19, 0.012], [-0.3, 0.012], [-0.3, 0.032], [-0.2, 0.034]], 0.028, { bevel: 0.006 });
  b.lathe('steel', [[-0.1, 0], [-0.1, 0.0155], [0.16, 0.0155], [0.17, 0.0125], [0.6, 0.0092], [0.602, 0.0145], [0.655, 0.0145], [0.657, 0.006]], 0.014);
  b.slab('steel', [[0.018, 0.012], [0.086, 0.012], [0.086, 0.025], [0.018, 0.025]], 0.033, { bevel: 0.001 });
  b.rail(-0.08, 0.15, rail);
  triggerGroup(b, -0.004);
  b.slab('accent', [[0.236, -0.029], [0.248, -0.0285], [0.248, 0.007], [0.236, 0.007]], 0.0375, { bevel: 0.007 });
  for (const s of [-1, 1]) b.tube('steel', 0.09, 0.262, -0.034, 0.0045, 0.0045, s * 0.013); // folded bipod

  const mag = new Builder();
  mag.slab('polymer', [[0.026, -0.03], [0.092, -0.03], [0.094, -0.07], [0.03, -0.075]], 0.026, { bevel: 0.003 });
  mag.slab('mag', [[0.095, -0.068], [0.028, -0.073], [0.028, -0.081], [0.095, -0.077]], 0.029, { bevel: 0.002 });

  const bolt = new Builder();
  bolt.tube('steel', -0.13, -0.09, 0.014, 0.011);
  bolt.cone('steel', new Vector3(0.012, 0.014, 0.075), new Vector3(0.05, -0.006, 0.086), 0.0045, 0.004);
  bolt.blob('polymer', new Vector3(0.056, -0.01, 0.088), new Vector3(0.0105, 0.0105, 0.0105));

  const model = assemble({
    body: b, mag, bolt, gripAt: new Vector3(0, -0.022, 0.056), handAt: new Vector3(0, -0.01, -0.225), handR: 0.0225,
    magWell: new Vector3(0, -0.09, -0.06), boltHandle: new Vector3(0.056, -0.01, 0.088),
    muzzle: new Vector3(0, 0.014, -0.665), eject: new Vector3(0.018, 0.022, -0.05),
    sights: [scopeSight(0.03, rail + 0.004, 0.25, 0.0265)],
  });
  sign(model.root, 'HOLD STILL', 0.16, -0.0115, 0.13, 0.021, 0.0184);
  return model;
}

const builders: Record<GunId, () => GunModel> = { shutter, burst, zoom };
export const buildGun = (id: GunId) => builders[id]();
