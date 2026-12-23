import { Quaternion, Vector3 } from 'three';
import { cameraQuaternion, headingOf } from './geom';

type PermissionEvent = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Turns the phone's motion sensor into the direction the back camera points. */
export class Orientation {
  readonly q = new Quaternion();
  /** True once real sensor data arrives; laptops never get there. */
  active = false;
  /** Add to a heading to get degrees from north; null when the phone does not report it. */
  north: number | null = null;
  private target = new Quaternion();
  private listening = false;
  private abs = new Quaternion();

  /** Must be called straight from a tap: iOS shows its permission prompt only then. */
  async start() {
    const E = window.DeviceOrientationEvent as unknown as PermissionEvent | undefined;
    if (!E) return;
    // A refusal only means no data arrives, and dragging still works, so listen either way.
    if (E.requestPermission) await E.requestPermission().catch(() => {});
    if (this.listening) return;
    this.listening = true;
    addEventListener('deviceorientation', (e) => {
      if (e.alpha === null || e.beta === null || e.gamma === null) return;
      cameraQuaternion(e.alpha, e.beta, e.gamma, this.angle(), this.target);
      if (!this.active) { this.q.copy(this.target); this.active = true; }
      const compass = (e as { webkitCompassHeading?: number }).webkitCompassHeading; // iPhone
      if (this.north === null && compass) this.north = (compass * Math.PI) / 180 - headingOf(new Vector3(0, 0, -1).applyQuaternion(this.target));
    });
    addEventListener('deviceorientationabsolute' as 'deviceorientation', (e) => {
      if (this.north !== null || !this.active || e.alpha === null || e.beta === null || e.gamma === null) return;
      cameraQuaternion(e.alpha, e.beta, e.gamma, this.angle(), this.abs);
      const f = (q: Quaternion) => headingOf(new Vector3(0, 0, -1).applyQuaternion(q));
      this.north = f(this.abs) - f(this.target);
    });
  }

  private angle() {
    return screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  }

  update(dt: number) {
    if (this.active) this.q.slerp(this.target, 1 - Math.exp(-38 * dt));
  }
}
