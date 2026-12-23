import {
  BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry,
  Material, Matrix4, Mesh, MeshStandardMaterial, Path, Quaternion, RepeatWrapping, Shape, SphereGeometry,
  SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Guns are modelled in metres in "gun space": +x is out of the right side, +y is up and the barrel points to -z.
 * Side profiles are drawn as [forward, up] pairs.
 */
export type P2 = [number, number];
export type P3 = [number, number, number];

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  return el;
}

/** Fine wear, so flat faces catch the light unevenly like used metal. */
function wearTexture() {
  const t = new CanvasTexture(canvas(256, 256, (c) => {
    c.fillStyle = '#b4b4b4';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = 140 + Math.random() * 90;
      c.fillStyle = `rgba(${v},${v},${v},.35)`;
      c.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = `rgba(80,80,80,${Math.random() * 0.4})`;
      c.beginPath();
      const x = Math.random() * 256, y = Math.random() * 256;
      c.moveTo(x, y);
      c.lineTo(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 14);
      c.stroke();
    }
  }));
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(9, 9);
  return t;
}

function weaveTexture() {
  const t = new CanvasTexture(canvas(64, 64, (c) => {
    c.fillStyle = '#c9c9c9';
    c.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4) {
      c.fillStyle = (x + y) % 8 ? 'rgba(0,0,0,.28)' : 'rgba(255,255,255,.35)';
      c.fillRect(x, y, 3, 3);
    }
  }));
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(7, 7);
  return t;
}

export type MatName =
  | 'steel' | 'polymer' | 'rubber' | 'paint' | 'accent' | 'mag' | 'brass' | 'glove' | 'gloveDark' | 'gloveTrim' | 'sleeve';

let shared: Record<MatName, MeshStandardMaterial> | undefined;

export function materials() {
  if (shared) return shared;
  const wear = wearTexture();
  const weave = weaveTexture();
  const m = (color: number, metalness: number, roughness: number, map = wear) =>
    new MeshStandardMaterial({ color, metalness, roughness, roughnessMap: map, bumpMap: map === weave ? weave : null, bumpScale: 0.6 });
  shared = {
    steel: m(0x565a60, 0.85, 0.5),
    polymer: m(0x24262a, 0.15, 0.72),
    rubber: m(0x121315, 0, 0.95),
    paint: m(0xe9e6dc, 0.1, 0.55), // camera-body white
    accent: m(0xf6b40e, 0.2, 0.5), // film-box yellow
    mag: m(0xf6b40e, 0.15, 0.55),
    brass: m(0xd8a548, 0.9, 0.35),
    glove: m(0x4d5148, 0, 0.95, weave),
    gloveDark: m(0x1d1e1f, 0.05, 0.8),
    gloveTrim: m(0xf6b40e, 0, 0.7),
    sleeve: m(0x5b6350, 0, 1, weave),
  };
  return shared;
}

/** Lettering on the side of the gun. */
export function signTexture(text: string) {
  const t = new CanvasTexture(canvas(512, 128, (c) => {
    c.fillStyle = '#e8321e';
    c.fillRect(0, 0, 512, 128);
    c.font = '600 118px Teko, Impact, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    c.fillText(text, 256, 74, 460);
  }));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Collects shapes by material and bakes them into as few meshes as possible. */
export class Builder {
  private geo = new Map<MatName, BufferGeometry[]>();

  add(mat: MatName, g: BufferGeometry, m?: Matrix4) {
    const n = g.index ? g.toNonIndexed() : g;
    if (m) n.applyMatrix4(m);
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    n.clearGroups();
    if (!this.geo.has(mat)) this.geo.set(mat, []);
    this.geo.get(mat)!.push(n);
    return this;
  }

  /** A side profile given real thickness, with bevelled edges that catch light. */
  slab(mat: MatName, pts: P2[], thick: number, o: { bevel?: number; x?: number; holes?: P2[][]; smooth?: boolean } = {}) {
    const bevel = o.bevel ?? 0.003;
    const trace = (s: Path, p: P2[]) => {
      if (o.smooth) {
        s.moveTo(p[0][0], p[0][1]);
        s.splineThru([...p.slice(1), p[0]].map((q) => new Vector2(...q)));
      } else {
        p.forEach((q, i) => (i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1])));
        s.closePath();
      }
    };
    const shape = new Shape();
    trace(shape, pts);
    for (const h of o.holes ?? []) {
      const path = new Path();
      h.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      path.closePath();
      shape.holes.push(path);
    }
    const depth = Math.max(0.0005, thick - bevel * 2);
    const g = new ExtrudeGeometry(shape, {
      depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    g.translate(o.x ?? 0, 0, 0);
    return this.add(mat, g);
  }

  /** Round bar along the barrel from `a0` to `a1`. */
  tube(mat: MatName, a0: number, a1: number, up: number, r0: number, r1 = r0, x = 0, seg = 18) {
    const g = new CylinderGeometry(r1, r0, a1 - a0, seg);
    g.rotateX(-Math.PI / 2);
    g.translate(x, up, -(a0 + a1) / 2);
    return this.add(mat, g);
  }

  /** Turned part along the barrel: profile is [forward, radius]. */
  lathe(mat: MatName, prof: P2[], up: number, x = 0, seg = 28) {
    const g = new LatheGeometry(prof.map(([a, r]) => new Vector2(r, a)), seg);
    g.rotateX(-Math.PI / 2);
    g.translate(x, up, 0);
    return this.add(mat, g);
  }

  box(mat: MatName, size: P3, at: P3, rot: P3 = [0, 0, 0]) {
    const g = new BoxGeometry(...size);
    g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    g.translate(...at);
    return this.add(mat, g);
  }

  /** Cylinder across the gun (pins, knobs). */
  pin(mat: MatName, a: number, up: number, x0: number, x1: number, r: number, seg = 14) {
    const g = new CylinderGeometry(r, r, Math.abs(x1 - x0), seg);
    g.rotateZ(Math.PI / 2);
    g.translate((x0 + x1) / 2, up, -a);
    return this.add(mat, g);
  }

  capsule(mat: MatName, a: Vector3, b: Vector3, r: number) {
    const d = new Vector3().subVectors(b, a);
    const g = new CapsuleGeometry(r, d.length(), 5, 12);
    const m = new Matrix4().compose(
      new Vector3().addVectors(a, b).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()),
      new Vector3(1, 1, 1),
    );
    return this.add(mat, g, m);
  }

  /** Tapered round limb between two points. */
  cone(mat: MatName, a: Vector3, b: Vector3, r0: number, r1: number, seg = 18) {
    const d = new Vector3().subVectors(b, a);
    const g = new CylinderGeometry(r1, r0, d.length(), seg, 1);
    const m = new Matrix4().compose(
      new Vector3().addVectors(a, b).multiplyScalar(0.5),
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()),
      new Vector3(1, 1, 1),
    );
    return this.add(mat, g, m);
  }

  ring(mat: MatName, at: Vector3, axis: Vector3, r: number, t: number) {
    const g = new TorusGeometry(r, t, 8, 22);
    const m = new Matrix4().compose(at, new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis.clone().normalize()), new Vector3(1, 1, 1));
    return this.add(mat, g, m);
  }

  blob(mat: MatName, at: Vector3, scale: Vector3, q = new Quaternion()) {
    return this.add(mat, new SphereGeometry(1, 18, 14), new Matrix4().compose(at, q, scale));
  }

  /** Picatinny rail with teeth. */
  rail(a0: number, a1: number, up: number, width = 0.021) {
    this.box('polymer', [width, 0.005, a1 - a0], [0, up + 0.0025, -(a0 + a1) / 2]);
    for (let a = a0 + 0.004; a < a1 - 0.003; a += 0.0098) this.box('polymer', [width, 0.0045, 0.0052], [0, up + 0.007, -a]);
    return this;
  }

  /** The merged shape for one material, for callers that bring their own material. */
  geometry(mat: MatName) { return mergeGeometries(this.geo.get(mat)!); }

  build(name = '') {
    const g = new Group();
    g.name = name;
    const mats = materials();
    for (const [mat, list] of this.geo) g.add(new Mesh(mergeGeometries(list), mats[mat] as Material));
    return g;
  }
}

export const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);
