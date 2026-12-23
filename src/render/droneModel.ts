import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Object3D, SphereGeometry, Vector3 } from 'three';
import { Builder, v3 } from './parts';

export interface DroneModel {
  root: Group;
  rotors: Group[];
  eye: Mesh<SphereGeometry, MeshBasicMaterial>;
  muzzle: Object3D;
}

/** Quadcopter about 0.9 m across, painted like an auto-rickshaw, facing -z. */
export function buildDrone(): DroneModel {
  const b = new Builder();
  b.blob('paint', v3(0, 0.03, 0.02), v3(0.17, 0.085, 0.24));
  b.blob('accent', v3(0, -0.012, 0.01), v3(0.18, 0.082, 0.25)); // bright belly: drones are mostly seen from below
  b.blob('polymer', v3(0, 0.012, -0.17), v3(0.105, 0.07, 0.09));
  b.slab('polymer', [[-0.26, 0.05], [-0.14, 0.095], [0.08, 0.1], [0.05, 0.12], [-0.17, 0.125], [-0.29, 0.085]], 0.05, { bevel: 0.006 });
  const tips: Vector3[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tip = v3(sx * 0.4, 0.055, sz * 0.34);
    tips.push(tip);
    b.cone('accent', v3(sx * 0.11, 0.03, sz * 0.12), tip, 0.032, 0.02);
    b.cone('steel', tip.clone().add(v3(0, -0.035, 0)), tip.clone().add(v3(0, 0.035, 0)), 0.03, 0.026);
    b.ring('accent', tip.clone().add(v3(0, 0.03, 0)), v3(0, 1, 0), 0.215, 0.015);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.4;
      b.cone('polymer', tip, tip.clone().add(v3(Math.cos(a) * 0.212, 0.028, Math.sin(a) * 0.212)), 0.006, 0.005, 6);
    }
  }
  b.tube('steel', 0.02, 0.36, -0.085, 0.017);
  b.tube('polymer', 0.3, 0.38, -0.085, 0.026);
  b.slab('polymer', [[-0.04, -0.05], [0.1, -0.05], [0.08, -0.1], [-0.02, -0.1]], 0.06, { bevel: 0.006 });
  for (const s of [-1, 1]) {
    b.cone('polymer', v3(s * 0.1, -0.05, 0.02), v3(s * 0.17, -0.17, 0.03), 0.01, 0.008, 8);
    b.cone('polymer', v3(s * 0.17, -0.17, -0.12), v3(s * 0.17, -0.17, 0.17), 0.009, 0.009, 8);
  }
  const root = b.build('drone');
  const rotors = tips.map((t) => {
    const g = new Group();
    g.position.copy(t).add(v3(0, 0.048, 0));
    const disc = new Mesh(new CircleGeometry(0.2, 28), new MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0.22, side: DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    const blade = new Builder().box('rubber', [0.39, 0.004, 0.026], [0, 0, 0], [0.25, 0, 0]).build();
    g.add(disc, blade);
    root.add(g);
    return g;
  });
  const eye = new Mesh(new SphereGeometry(0.036, 18, 14), new MeshBasicMaterial({ color: 0xff3b1f, toneMapped: false }));
  eye.position.set(0, 0.018, -0.235);
  const muzzle = new Object3D();
  muzzle.position.set(0, -0.085, -0.4);
  root.add(eye, muzzle);
  return { root, rotors, eye, muzzle };
}
