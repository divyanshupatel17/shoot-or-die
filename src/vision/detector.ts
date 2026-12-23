import { Quaternion } from 'three';
import { clamp, type View } from '../geom';
import { Tracker, type Track } from './tracker';
import { MASK, type Box, type FromWorker, type ToWorker } from './types';

/**
 * Searches the camera picture for people in a worker, one square at a time.
 * The model wants a square: squashing the wide picture into it hides people, so the search moves a
 * square window over the frame instead, returning to the person nearest the crosshair every other look.
 */
export class PersonDetector {
  readonly tracker: Tracker;
  delegate = '';
  /** Smoothed time between results, in seconds. */
  interval = 0.1;
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private busy = false;
  private step = 0;
  private sent = { q: new Quaternion(), t: 0 };
  private last = 0;
  private size: number;
  private done!: { res: () => void; rej: (e: Error) => void };
  readonly ready = new Promise<void>((res, rej) => { this.done = { res, rej }; });

  constructor(private view: View, readonly model: 'fast' | 'sharp', onProgress: (fraction: number) => void) {
    this.size = model === 'fast' ? 320 : 448;
    this.tracker = new Tracker(view);
    this.ready.catch(() => {}); // reported where it is awaited
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'progress') onProgress(m.loaded / m.total);
      else if (m.type === 'ready') { this.delegate = m.delegate; this.done.res(); }
      else if (m.type === 'error') {
        this.busy = false;
        console.error('Detector:', m.message);
        this.done.rej(new Error(m.message));
      } else {
        this.busy = false;
        const now = performance.now() / 1000, { q, t } = this.sent;
        if (this.last) this.interval += (clamp(now - this.last, 0, 1) - this.interval) * 0.1;
        this.last = now;
        if (m.outline) this.tracker.setMask(m.outline.id, m.outline.mask, m.outline.box, q, t);
        this.tracker.update(m.people, m.crop, q, t);
      }
    };
    this.worker.onerror = (e) => this.done.rej(new Error(e.message || 'The person finder could not start'));
    const base = new URL(import.meta.env.BASE_URL, document.baseURI).href;
    this.post({ type: 'init', wasm: `${base}wasm`, detector: `${base}models/efficientdet_lite${model === 'fast' ? 0 : 2}.tflite`, outline: `${base}models/selfie_segmenter.tflite` });
  }

  private post(m: ToWorker, move: Transferable[] = []) { this.worker.postMessage(m, move); }
  close() { this.worker.terminate(); }

  /** A square in pixels becomes a rectangle in uv. `side` is a fraction of the short edge. */
  private square(cx: number, cy: number, side: number): Box {
    const a = this.view.videoW / this.view.videoH, w = a > 1 ? side / a : side, h = a > 1 ? side : side * a;
    return { x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w, h };
  }

  private crop(target: { t: Track; b: Box } | null): Box {
    const v = this.view, n = this.step++, c = v.screenToUv(0, 0);
    if (v.zoom >= 1.8) return this.square(c.x, c.y, clamp((Math.max(v.visW * v.tanH, v.visH * v.tanV) / Math.min(v.tanH, v.tanV) / v.zoom) * 1.4, 0.2, 1));
    if (target && n % 2 === 0) {
      const { b } = target, a = v.videoW / v.videoH, tall = a > 1 ? Math.max(b.h, b.w * a) : Math.max(b.h / a, b.w);
      return this.square(b.x + b.w / 2, b.y + b.h / 2, clamp(tall * 1.5, 0.3, 1));
    }
    const wide = v.videoW > v.videoH, k = (target ? n >> 1 : n) % 6;
    if (k === 1 || k === 4) return this.square(0.5, 0.5, 0.5); // the middle, closer: finds people further away
    const at = k === 2 ? 0 : k === 5 ? 1 : 0.5;
    return this.square(wide ? at : 0.5, wide ? 0.5 : at, 1);
  }

  private async grab(video: HTMLVideoElement, b: Box, size: number) {
    const W = video.videoWidth, H = video.videoHeight;
    const r = [Math.round(b.x * W), Math.round(b.y * H), Math.max(2, Math.round(b.w * W)), Math.max(2, Math.round(b.h * H))] as const;
    try {
      return await createImageBitmap(video, ...r, { resizeWidth: size, resizeHeight: size });
    } catch {
      const c = new OffscreenCanvas(size, size);
      c.getContext('2d')!.drawImage(video, ...r, 0, 0, size, size);
      return c.transferToImageBitmap();
    }
  }

  async tick(video: HTMLVideoElement, q: Quaternion) {
    if (this.busy || !this.delegate || video.readyState < 2) return;
    this.busy = true;
    this.sent.q.copy(q);
    const now = (this.sent.t = performance.now() / 1000), c = this.view.screenToUv(0, 0);
    const seen = this.tracker.tracks.filter((t) => this.tracker.isVisible(t, now)).map((t) => ({ t, b: this.tracker.boxAt(t, q, now)! })).filter((x) => x.b)
      .sort((a, b) => Math.abs(a.b.x + a.b.w / 2 - c.x) - Math.abs(b.b.x + b.b.w / 2 - c.x));
    try {
      const crop = this.crop(seen[0] ?? null), jobs = [this.grab(video, crop, this.size)];
      // One outline per look: whoever has waited longest, with a head start for the one being aimed at.
      const wait = (x: (typeof seen)[number], i: number) => now - (x.t.mask?.time ?? now - 3) + (i ? 0 : this.interval);
      const o = seen.slice(0, 4).map((x, i) => ({ ...x, s: wait(x, i) })).sort((a, b) => b.s - a.s)[0] ?? null;
      let box: Box | null = null;
      if (o) {
        const x = Math.max(0, o.b.x - o.b.w * 0.14), y = Math.max(0, o.b.y - o.b.h * 0.05);
        box = { x, y, w: Math.min(1, o.b.x + o.b.w * 1.14) - x, h: Math.min(1, o.b.y + o.b.h * 1.05) - y };
        if (box.w > 0.01 && box.h > 0.02) jobs.push(this.grab(video, box, MASK)); else box = null;
      }
      const [bitmap, body] = await Promise.all(jobs);
      this.post({ type: 'frame', bitmap, crop, outline: o && box ? { id: o.t.id, box, bitmap: body } : undefined }, body ? [bitmap, body] : [bitmap]);
    } catch (e) {
      this.busy = false;
      console.warn('Skipped a frame', e);
    }
  }
}
