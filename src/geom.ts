import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';

/**
 * Three spaces are used everywhere:
 *  - screen: NDC, x/y in [-1, 1], y up
 *  - base:   screen space at zoom 1 with no recoil; the view centre `cx, cy` lives here
 *  - uv:     camera frame, 0..1, y down (what the detector reports)
 */

/** Field of view across the long side of a phone's main camera in video mode. */
const LONG_SIDE_FOV = (63 * Math.PI) / 180;
/** Slightly enlarge the picture so recoil can shift it without showing an edge. */
const OVERSCAN = 1.08;

export interface Pt { x: number; y: number }

export class View {
  videoW = 1280;
  videoH = 720;
  screenW = 1280;
  screenH = 720;
  zoom = 1;
  cx = 0;
  cy = 0;
  /** Half-extent of the camera frame at depth 1. */
  tanH = 0.6;
  tanV = 0.34;
  /** Part of the camera frame visible at zoom 1. */
  visW = 1;
  visH = 1;

  resize(videoW: number, videoH: number, screenW: number, screenH: number) {
    this.videoW = videoW;
    this.videoH = videoH;
    this.screenW = screenW;
    this.screenH = screenH;
    const long = Math.max(videoW, videoH);
    const focal = long / 2 / Math.tan(LONG_SIDE_FOV / 2);
    this.tanH = videoW / 2 / focal;
    this.tanV = videoH / 2 / focal;
    const va = videoW / videoH;
    const sa = screenW / screenH;
    this.visW = (sa > va ? 1 : sa / va) / OVERSCAN;
    this.visH = (sa > va ? va / sa : 1) / OVERSCAN;
  }

  /** Keep the view centre where the camera frame still fills the screen. */
  setCentre(x: number, y: number) {
    const lx = Math.max(0, 1 / this.visW - 1 / this.zoom);
    const ly = Math.max(0, 1 / this.visH - 1 / this.zoom);
    this.cx = Math.min(lx, Math.max(-lx, x));
    this.cy = Math.min(ly, Math.max(-ly, y));
  }

  screenToUv(x: number, y: number): Pt {
    const bx = this.cx + x / this.zoom;
    const by = this.cy + y / this.zoom;
    return { x: 0.5 + (bx * this.visW) / 2, y: 0.5 - (by * this.visH) / 2 };
  }

  uvToScreen(u: number, v: number): Pt {
    const bx = ((u - 0.5) * 2) / this.visW;
    const by = ((0.5 - v) * 2) / this.visH;
    return { x: (bx - this.cx) * this.zoom, y: (by - this.cy) * this.zoom };
  }

  /** Camera-space ray (not normalised, z = -1) for a point in the camera frame. */
  uvToRay(u: number, v: number, out = new Vector3()) {
    return out.set((u - 0.5) * 2 * this.tanH, (0.5 - v) * 2 * this.tanV, -1);
  }

  /** Inverse of uvToRay; null when the direction is behind the camera. */
  rayToUv(d: Vector3): Pt | null {
    if (d.z > -0.05) return null;
    return { x: 0.5 + d.x / -d.z / (2 * this.tanH), y: 0.5 - d.y / -d.z / (2 * this.tanV) };
  }

  /** Make a 3D camera line up exactly with the zoomed, recoil-shifted video. */
  applyTo(cam: PerspectiveCamera) {
    const near = 0.05;
    const far = 80;
    const right = near * this.tanH * this.visW;
    const top = near * this.tanV * this.visH;
    const p = cam.projectionMatrix.makePerspective(-right, right, top, -top, near, far);
    const e = p.elements;
    e[0] *= this.zoom;
    e[5] *= this.zoom;
    e[8] = this.zoom * this.cx;
    e[9] = this.zoom * this.cy;
    cam.projectionMatrixInverse.copy(new Matrix4().copy(p).invert());
  }
}

const Z = new Vector3(0, 0, 1);
const TILT = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
const RAD = Math.PI / 180;

/** Orientation of the back camera in a y-up world, from a deviceorientation reading. */
export function cameraQuaternion(alpha: number, beta: number, gamma: number, screenAngle: number, out = new Quaternion()) {
  // Intrinsic Y-X-Z rotation, written out to avoid allocating an Euler per sensor event.
  const x = (beta * RAD) / 2, y = (alpha * RAD) / 2, z = (-gamma * RAD) / 2;
  const c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z);
  const s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
  out.set(
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3,
  );
  return out.multiply(TILT).multiply(new Quaternion().setFromAxisAngle(Z, -screenAngle * RAD));
}

/** Heading in radians, 0 = -z, clockwise positive. */
export const headingOf = (d: Vector3) => Math.atan2(d.x, -d.z);

export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (2 * Math.PI);
  return a < 0 ? a + Math.PI : a - Math.PI;
};

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent smoothing factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
