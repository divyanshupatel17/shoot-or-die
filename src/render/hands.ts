import { Matrix4, Quaternion, Vector3 } from 'three';
import { Builder, v3 } from './parts';

/** Point on a circle around the grip, degrees; 0 = right, 90 = toward the player. */
const around = (deg: number, r: number, y: number) => {
  const a = (deg * Math.PI) / 180;
  return v3(Math.cos(a) * r, y, Math.sin(a) * r);
};

function finger(b: Builder, joints: Vector3[], r: number) {
  for (let i = 0; i < joints.length - 1; i++) {
    b.capsule(i === joints.length - 2 ? 'gloveDark' : 'glove', joints[i], joints[i + 1], r * (1 - i * 0.07));
  }
}

function forearm(b: Builder, wrist: Vector3, elbow: Vector3) {
  const dir = new Vector3().subVectors(elbow, wrist);
  const at = (t: number) => wrist.clone().addScaledVector(dir, t);
  b.cone('gloveDark', at(-0.04), at(0.12), 0.029, 0.034);
  b.ring('gloveTrim', at(0.115), dir, 0.0335, 0.0032);
  b.cone('sleeve', at(0.1), at(0.45), 0.038, 0.047);
  b.cone('sleeve', at(0.45), at(1), 0.047, 0.06);
  for (const [t, tilt] of [[0.105, 0], [0.19, 0.09], [0.33, -0.07]]) b.ring('sleeve', at(t), dir.clone().add(v3(tilt, tilt * 0.6, 0)), 0.0375 + t * 0.022, 0.0036);
}

function palm(b: Builder, centre: Vector3, along: Vector3, normal: Vector3, size: Vector3) {
  const y = along.clone().normalize();
  const z = normal.clone().addScaledVector(y, -normal.dot(y)).normalize();
  const x = new Vector3().crossVectors(y, z);
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  b.blob('glove', centre, size, q);
  return q;
}

/** Right hand closed around a pistol grip whose top is at the origin. */
export function rightHand() {
  const b = new Builder();
  const lean = (p: Vector3) => p.add(v3(0, 0, -p.y * 0.3)); // the grip slopes back as it goes down
  const knuckles: Vector3[] = [];
  for (let i = 0; i < 3; i++) {
    const y = -0.04 - i * 0.0205;
    const k = lean(around(38, 0.043, y + 0.003));
    knuckles.push(k);
    finger(b, [k, lean(around(-32, 0.04, y)), lean(around(-104, 0.034, y - 0.001)), lean(around(-172, 0.03, y - 0.002))], 0.0112 - i * 0.0006);
  }
  // Trigger finger rests forward along the receiver.
  const k0 = lean(around(34, 0.043, -0.014));
  knuckles.unshift(k0);
  finger(b, [k0, v3(0.036, -0.011, -0.012), v3(0.026, -0.014, -0.044), v3(0.012, -0.018, -0.06)], 0.0108);
  const q = palm(b, lean(v3(0.024, -0.047, 0.047)), v3(0.05, 1, -0.3), v3(0.8, 0, 0.62), v3(0.037, 0.047, 0.021));
  // Hard shell over the knuckles.
  b.blob('gloveDark', lean(v3(0.04, -0.041, 0.037)), v3(0.017, 0.038, 0.013), q);
  for (const k of knuckles) b.blob('gloveDark', k.clone().add(v3(0.004, 0.001, 0.002)), v3(0.0115, 0.0098, 0.0115));
  // Thumb crosses over the back of the grip to the left side.
  finger(b, [v3(0.012, -0.03, 0.055), v3(-0.02, -0.014, 0.036), v3(-0.029, -0.012, 0.004), v3(-0.026, -0.015, -0.02)], 0.0125);
  b.blob('glove', v3(0.008, -0.05, 0.055), v3(0.024, 0.036, 0.024));
  forearm(b, v3(0.028, -0.078, 0.092), v3(0.13, -0.24, 0.37));
  return b.build('handR');
}

/** Left hand under a handguard centred on the origin; `r` is the handguard's half size. */
export function leftHand(r = 0.026) {
  const b = new Builder();
  // Angles go around the barrel: 180 = left side, 270 = underneath, 360 = right side.
  const on = (deg: number, rad: number, z: number) => {
    const a = (deg * Math.PI) / 180;
    return v3(Math.cos(a) * rad, Math.sin(a) * rad, z);
  };
  for (let i = 0; i < 4; i++) {
    const z = -0.034 + i * 0.0208;
    const f = [0.0112, 0.0118, 0.0112, 0.0098][i];
    finger(b, [on(222, r + 0.026, z + 0.004), on(278, r + 0.017, z), on(330, r + 0.0145, z - 0.002), on(374, r + 0.0115, z - 0.003)], f);
    b.blob('gloveDark', on(224, r + 0.03, z + 0.004), v3(0.0115, 0.0115, 0.0098));
  }
  const q = palm(b, v3(-r - 0.017, -r * 0.62, 0.022), v3(0.12, 0.16, -1), v3(-0.82, -0.56, 0), v3(0.036, 0.05, 0.0205));
  b.blob('gloveDark', v3(-r - 0.027, -r * 0.9, 0.006), v3(0.022, 0.034, 0.012), q);
  finger(b, [v3(-r - 0.012, 0, 0.044), v3(-r - 0.013, r * 0.6, 0.012), v3(-r - 0.007, r * 0.95, -0.02), v3(-r + 0.002, r * 1.12, -0.042)], 0.0122);
  b.blob('glove', v3(-r - 0.016, -0.012, 0.05), v3(0.023, 0.026, 0.032));
  forearm(b, v3(-r - 0.03, -0.036, 0.088), v3(-0.19, -0.23, 0.34));
  return b.build('handL');
}
