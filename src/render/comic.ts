import { BackSide, DataTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, MeshToonMaterial, NearestFilter, Object3D, RedFormat, type Material } from 'three';

const inks = new Map<number, MeshBasicMaterial>();
const flats = new Map<string, MeshToonMaterial>();
let steps: DataTexture | undefined;

function ink(width: number) {
  if (!inks.has(width)) {
    const m = new MeshBasicMaterial({ color: 0x0b0a10, side: BackSide, toneMapped: false });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(5)};`); };
    m.customProgramCacheKey = () => `ink${width}`;
    inks.set(width, m);
  }
  return inks.get(width)!;
}

/** Repaints a model as a drawn one: flat colours in three steps and a black outline. */
export function comicify<T extends Object3D>(root: T, width: number): T {
  if (!steps) {
    steps = new DataTexture(new Uint8Array([120, 200, 255]), 3, 1, RedFormat);
    steps.minFilter = steps.magFilter = NearestFilter;
    steps.needsUpdate = true;
  }
  const meshes: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
  for (const m of meshes) {
    const old = m.material as Material;
    if (!(old instanceof MeshStandardMaterial) || old.transparent) continue;
    const c = old.color.clone().offsetHSL(0, 0.12, 0.05), key = c.getHexString() + (old.map?.uuid ?? '');
    if (!flats.has(key)) flats.set(key, new MeshToonMaterial({ color: c, map: old.map, gradientMap: steps }));
    m.material = flats.get(key)!;
    const o = new Mesh(m.geometry, ink(width));
    o.raycast = () => {};
    m.add(o);
  }
  return root;
}
