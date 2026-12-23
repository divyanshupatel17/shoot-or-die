import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blockMaterials } from './bots';
import type { GunId, GunModel } from './guns';

const V = 0.0165;
const INK: Record<string, number> = { k: 0x1d1f24, g: 0x4a4e57, l: 0x8b919b, w: 0xeae7dd, y: 0xf0ad12, r: 0xe8321e, b: 0x5b3a22, c: 0x7fd6ff };

/** Pixel-art side view, barrel to the right; `m` marks magazine pixels, `|` the grip column. */
const ART: Record<GunId, { rows: string[]; mag: string[]; magAt: [number, number]; grip: number; hand: number }> = {
  shutter: {
    rows: ['.........kcck.........y...', '.........kkkk.........k...', 'k......wwwwwwwwkkkkkkkkk..', 'kk..kkkwrrrrwwwkgkgkgkkkllll', 'kkkkkkkwwwwwwwwkkkkkkkkk..', 'kkk...kkkkkkkkk...........', 'kk.....kk.................', '.......kk.................'],
    mag: ['yyy', 'yky', 'yyy', '.yyy'], magAt: [11, 6], grip: 7.5, hand: 19,
  },
  burst: {
    rows: ['........kcck......', '........kkkk......', '......yyyyyyyyyy..', 'k.....yrrrryyyyykkkkk', 'kggggkkkkkkkkkkk..', 'k.....kkkkkkkk....', '......kk..........', '......kk..........'],
    mag: ['kkk', 'kgk', 'kkk', 'www'], magAt: [10, 6], grip: 6.5, hand: 14,
  },
  zoom: {
    rows: ['.........kkkkkkkkkk..........', '.........ckkkkkkkkc..........', '...........k....k............', '.......ggggggggggggllllllllllkk', 'wwwwwwwwwwwwwwwwwwww.........', 'ww..www.wwwwwwwwwww..........', 'www.....ww...................', '........ww...................'],
    mag: ['kkk', 'yyy'], magAt: [12, 6], grip: 8.5, hand: 18,
  },
};

const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05 });

function voxels(rows: string[], ox: number, oy: number, thick: number) {
  const list: BufferGeometry[] = [];
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (!(ch in INK)) return;
    const wide = ch === 'k' && thick > 2 ? thick - 1 : thick;
    const g = new BoxGeometry(wide * V, V, V);
    g.translate(0, (oy - y) * V, -(x - ox) * V);
    const c = new Color(INK[ch]).multiplyScalar(0.9 + ((x * 7 + y * 13) % 5) * 0.05);
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: 24 }, () => [c.r, c.g, c.b]).flat(), 3));
    list.push(g);
  }));
  return new Mesh(mergeGeometries(list), mat);
}

/** Block-world version of a gun, built from tiny cubes and shaped like the normal one so all animations fit. */
export function buildBlockGun(id: GunId): GunModel {
  const a = ART[id], M = blockMaterials(), root = new Group();
  const ox = a.grip, oy = 3;
  root.add(voxels(a.rows, ox, oy, 3));
  const mag = new Group();
  mag.add(voxels(a.mag, ox - a.magAt[0], oy - a.magAt[1], 2));
  const arm = (len: number, tilt: [number, number, number]) => {
    const g = new Group(), sleeve = new Mesh(new BoxGeometry(0.075, 0.075, len), M.suit), hand = new Mesh(new BoxGeometry(0.0752, 0.0752, 0.06), M.skin);
    sleeve.position.z = len / 2 + 0.03;
    g.add(sleeve, hand);
    g.rotation.set(...tilt);
    const w = new Group();
    w.add(g);
    return w;
  };
  const handR = arm(0.34, [0.55, 0.34, 0]);
  handR.position.set(0.012, -0.075, 0.02);
  const handL = arm(0.36, [0.6, -0.5, 0]);
  const rest = new Vector3(-0.012, -0.055, -(a.hand - ox) * V);
  handL.position.copy(rest);
  const width = Math.max(...a.rows.map((r) => r.length));
  const at = (x: number, y: number, z: number) => { const o = new Object3D(); o.position.set(x, y, z); return o; };
  const muzzle = at(0, 0, -(width - ox + 0.5) * V), eject = at(0.03, 0.01, -0.06), bolt = new Group();
  root.add(mag, handR, handL, muzzle, eject, bolt);
  const eye = new Vector3(0, 4.6 * V, id === 'zoom' ? 0.02 : -0.03);
  // One glowing cube above the sight is the aiming dot.
  const none = new Group(), dot = new Mesh(new BoxGeometry(0.0035, 0.0035, 0.0035), new MeshBasicMaterial({ color: 0xff2a14, toneMapped: false }));
  dot.position.set(0, eye.y, -0.06);
  none.add(dot);
  root.add(none);
  return {
    root, mag, bolt, handR, handL, handLRest: rest, magWell: new Vector3(), boltHandle: new Vector3(), muzzle, eject,
    sights: [{ group: none, eye }, { group: none, eye }],
  };
}
