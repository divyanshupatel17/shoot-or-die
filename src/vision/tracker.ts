import { Quaternion, Vector3 } from 'three';
import { clamp, type Pt, type View } from '../geom';
import { MASK, type Box, type Detection } from './types';

const PERSON_HEIGHT = 1.7;
const PERSON_WIDTH = 0.55;
/** Someone who ducks behind a wall keeps their health this long, in seconds. */
const REMEMBER_FOR = 7;

export interface Track {
  id: number;
  /** World direction to the box centre; stays put while the phone turns. */
  dir: Vector3;
  w: number;
  h: number;
  vx: number;
  vy: number;
  seen: number;
  /** Times their spot was searched without finding them. */
  misses: number;
  lastSeen: number;
  distance: number;
  /** Body outline, and where it sits relative to the box. */
  mask: { data: Uint8Array<ArrayBuffer>; at: Box; version: number; time: number } | null;
}

const iou = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w <= 0 || h <= 0 ? 0 : (w * h) / (a.w * a.h + b.w * b.h - w * h);
};

/** Keeps each person's identity, position and outline steady between detections. */
export class Tracker {
  tracks: Track[] = [];
  private nextId = 1;
  private v = new Vector3();
  private inv = new Quaternion();

  constructor(private view: View) {}

  /** `crop` is the part of the frame that was searched, `q` and `now` belong to when it was grabbed. */
  update(found: Detection[], crop: Box, q: Quaternion, now: number) {
    const e = 0.012;
    // Boxes cut off by the edge of the searched part are only half a person; another crop sees them whole.
    const cut = (d: Box) => (d.x < crop.x + e && crop.x > e) || (d.x + d.w > crop.x + crop.w - e && crop.x + crop.w < 1 - e)
      || (d.y < crop.y + e && crop.y > e) || (d.y + d.h > crop.y + crop.h - e && crop.y + crop.h < 1 - e);
    const people = found.map((d) => ({ d, half: cut(d) && d.w < crop.w * 0.7 }));
    const pairs: { t: Track; p: (typeof people)[number]; s: number }[] = [];
    for (const t of this.tracks) {
      const b = this.boxAt(t, q, now);
      if (!b) continue;
      for (const p of people) {
        const dx = p.d.x + p.d.w / 2 - b.x - b.w / 2, dy = p.d.y + p.d.h / 2 - b.y - b.h / 2;
        const gap = Math.hypot(dx / Math.max(p.d.w, b.w), dy / Math.max(p.d.h, b.h));
        const s = iou(b, p.d) + Math.max(0, 1 - gap / (t.misses > 2 ? 1.8 : 0.9)) * 0.5;
        if (s > 0.12) pairs.push({ t, p, s });
      }
    }
    pairs.sort((a, b) => b.s - a.s);
    const done = new Set<Track>(), used = new Set<object>();
    for (const { t, p } of pairs) {
      if (done.has(t) || used.has(p)) continue;
      done.add(t);
      used.add(p);
      if (p.half) { t.misses = 0; t.lastSeen = now; } else this.correct(t, p.d, q, now);
    }
    for (const t of this.tracks) {
      if (done.has(t)) continue;
      const b = this.boxAt(t, q, now);
      if (!b) continue;
      // Only the part inside the picture can be searched, so someone walking out of it is let go at once.
      const x0 = clamp(b.x, 0, 1), x1 = clamp(b.x + b.w, 0, 1);
      if (x0 > crop.x - e && x1 < crop.x + crop.w + e && b.y + b.h / 2 > crop.y && b.y + b.h / 2 < crop.y + crop.h) t.misses++;
    }
    for (const p of people) {
      if (used.has(p) || p.half) continue;
      if ([...done].some((t) => { const b = this.boxAt(t, q, now); return b && iou(b, p.d) > 0.35; })) continue;
      const t: Track = { id: this.nextId++, dir: new Vector3(), w: p.d.w, h: p.d.h, vx: 0, vy: 0, seen: 0, misses: 0, lastSeen: now, distance: 5, mask: null };
      this.correct(t, p.d, q, now);
      this.tracks.push(t);
    }
    this.tracks = this.tracks.filter((t) => now - t.lastSeen < (t.seen > 1 ? REMEMBER_FOR : 0.8));
  }

  private correct(t: Track, d: Detection, q: Quaternion, now: number) {
    const dt = now - t.lastSeen, mx = d.x + d.w / 2, my = d.y + d.h / 2;
    const p = t.seen ? this.view.rayToUv(this.v.copy(t.dir).applyQuaternion(this.inv.copy(q).invert())) : null;
    if (p && dt > 0 && dt < 0.5) {
      const px = p.x + t.vx * dt, py = p.y + t.vy * dt, rx = mx - px, ry = my - py;
      t.vx = clamp(t.vx + (0.35 * rx) / dt, -1.5, 1.5);
      t.vy = clamp(t.vy + (0.2 * ry) / dt, -1, 1);
      this.view.uvToRay(px + 0.7 * rx, py + 0.7 * ry, t.dir);
      t.w += (d.w - t.w) * 0.5;
      t.h += (d.h - t.h) * 0.5;
    } else {
      this.view.uvToRay(mx, my, t.dir);
      t.vx = t.vy = 0;
      t.w = d.w;
      t.h = d.h;
    }
    t.dir.normalize().applyQuaternion(q);
    t.lastSeen = now;
    t.misses = 0;
    t.seen++;
    // Full bodies are measured by height, cropped ones (waist up, sitting) by width.
    const wm = t.w * 2 * this.view.tanH, hm = t.h * 2 * this.view.tanV;
    const dist = hm / wm > 1.9 ? PERSON_HEIGHT / hm : PERSON_WIDTH / wm;
    t.distance += (clamp(dist, 0.8, 60) - t.distance) * (t.seen < 3 ? 1 : 0.25);
  }

  setMask(id: number, data: Uint8Array<ArrayBuffer>, box: Box, q: Quaternion, now: number) {
    const t = this.tracks.find((x) => x.id === id), b = t && this.boxAt(t, q, now);
    if (!t || !b) return;
    t.mask = { data, at: { x: (box.x - b.x) / b.w, y: (box.y - b.y) / b.h, w: box.w / b.w, h: box.h / b.h }, version: (t.mask?.version ?? 0) + 1, time: now };
  }

  /** Where the person is right now for camera orientation q, or null if behind us. */
  boxAt(t: Track, q: Quaternion, now: number): Box | null {
    const p = this.view.rayToUv(this.v.copy(t.dir).applyQuaternion(this.inv.copy(q).invert()));
    if (!p) return null;
    const dt = clamp(now - t.lastSeen, 0, 0.3);
    return { x: p.x + t.vx * dt - t.w / 2, y: p.y + t.vy * dt - t.h / 2, w: t.w, h: t.h };
  }

  isVisible(t: Track, now: number) { return t.seen > 1 && t.misses < 3 && now - t.lastSeen < 1.4; }

  /** Whether a shot at uv point p lands on this person's outline. `slack` widens it, in box widths. */
  hit(t: Track, p: Pt, q: Quaternion, now: number, slack = 0.05): 'head' | 'body' | null {
    const b = this.boxAt(t, q, now);
    if (!b) return null;
    const x = (p.x - b.x) / b.w, y = (p.y - b.y) / b.h;
    if (x < -slack || x > 1 + slack || y < -slack * 0.4 || y > 1.02) return null;
    // Standing people are about seven heads tall; cropped ones show a bigger head.
    const head = y < (b.h * this.view.tanV > b.w * this.view.tanH * 1.9 ? 0.16 : 0.34) ? 'head' : 'body';
    if (!t.mask) return x > 0.12 && x < 0.88 ? head : null;
    const { at, data } = t.mask;
    const on = (dx: number) => {
      const i = Math.floor(((x + dx - at.x) / at.w) * MASK), j = Math.floor(((y - at.y) / at.h) * MASK);
      return i >= 0 && j >= 0 && i < MASK && j < MASK && data[j * MASK + i] > 100;
    };
    return on(0) || on(slack) || on(-slack) ? head : null;
  }
}
