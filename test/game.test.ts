import { createServer } from 'node:http';
import { Quaternion } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { View } from '../src/geom';
import en, { roasts as enRoasts } from '../src/lang/en';
import { between } from '../src/net';
import { verdict } from '../src/roast';
import { daily, dareLink, readDare, record, store, streak } from '../src/store';
import { Tracker } from '../src/vision/tracker';
import { MASK } from '../src/vision/types';
import { relay } from '../server/relay.mjs';

describe('daily shot and records', () => {
  it('is the same for everyone and changes over time', () => {
    expect(daily(20900)).toEqual(daily(20900));
    const seen = new Set(Array.from({ length: 40 }, (_, i) => { const d = daily(20900 + i); return `${d.world}${d.gun}`; }));
    expect(seen.size).toBeGreaterThan(8);
    for (let i = 0; i < 400; i++) { const d = daily(20000 + i); expect(d.world).toBeLessThan(5); expect(d.gun).toBeLessThan(3); }
  });
  it('counts streaks by day', () => {
    record(10, 0, false, 100); record(10, 0, false, 100);
    expect(streak(100)).toBe(1);
    record(10, 0, false, 101);
    expect(streak(101)).toBe(2);
    expect(streak(102)).toBe(2);
    expect(streak(103)).toBe(0);
    record(10, 0, false, 105);
    expect(streak(105)).toBe(1);
  });
  it('knows a new best', () => {
    store.best = [0, 0, 0, 0, 0];
    expect(record(500, 2, false, 200)).toBe(true);
    expect(record(400, 2, false, 200)).toBe(false);
    expect(record(0, 1, false, 200)).toBe(false);
  });
});

describe('challenge links', () => {
  it('survive a round trip', () => {
    const d = { name: 'Zoë ~& 李', score: 2340, world: 1, daily: true };
    expect(readDare(new URL(dareLink(d, 'https://x.test/')).hash)).toEqual(d);
  });
  it('ignore junk', () => {
    for (const h of ['', '#beat=', '#beat=a~b~1~0', '#beat=a~1~9~0', '#beat=%E0%A4%A~1~1~0', '#beat=a~99999999999~1~0']) expect(readDare(h)).toBeNull();
  });
});

describe('tracker', () => {
  const view = new View();
  view.resize(1280, 720, 844, 390);
  const q = new Quaternion(), whole = { x: 0, y: 0, w: 1, h: 1 }, man = { x: 0.4, y: 0.3, w: 0.1, h: 0.5, score: 0.9 };
  it('keeps one identity for a walking person', () => {
    const t = new Tracker(view);
    for (let i = 0; i < 20; i++) t.update([{ ...man, x: 0.3 + i * 0.01 }], whole, q, i * 0.06);
    expect(t.tracks).toHaveLength(1);
    expect(t.isVisible(t.tracks[0], 19 * 0.06)).toBe(true);
    expect(t.boxAt(t.tracks[0], q, 19 * 0.06)!.x).toBeCloseTo(0.49, 1);
  });
  it('does not drop someone outside the searched part, but does once their spot is empty', () => {
    const t = new Tracker(view);
    t.update([man], whole, q, 0); t.update([man], whole, q, 0.05);
    for (let i = 0; i < 5; i++) t.update([], { x: 0.7, y: 0, w: 0.3, h: 1 }, q, 0.1 + i * 0.05);
    expect(t.isVisible(t.tracks[0], 0.35)).toBe(true);
    for (let i = 0; i < 3; i++) t.update([], whole, q, 0.4 + i * 0.05);
    expect(t.isVisible(t.tracks[0], 0.5)).toBe(false);
  });
  it('lets go of someone who walks out of the picture', () => {
    const t = new Tracker(view), edge = { ...man, x: 0.9, w: 0.1 };
    t.update([{ ...edge, x: 0.88 }], whole, q, 0); t.update([edge], whole, q, 0.05);
    for (let i = 1; i < 4; i++) t.update([], { x: 0.44, y: 0, w: 0.56, h: 1 }, q, 0.05 + i * 0.05);
    expect(t.isVisible(t.tracks[0], 0.2)).toBe(false);
  });
  it('does not invent people from boxes cut by the edge of a crop', () => {
    const t = new Tracker(view);
    t.update([{ x: 0.5, y: 0.3, w: 0.06, h: 0.5, score: 0.9 }], { x: 0.5, y: 0, w: 0.5, h: 1 }, q, 0);
    expect(t.tracks).toHaveLength(0);
  });
  it('hits the outline, not the box', () => {
    const t = new Tracker(view);
    t.update([man], whole, q, 0); t.update([man], whole, q, 0.05);
    const mask = new Uint8Array(MASK * MASK);
    for (let y = 0; y < MASK; y++) for (let x = 100; x < 156; x++) mask[y * MASK + x] = 255;
    t.setMask(t.tracks[0].id, mask, man, q, 0.05);
    const at = (x: number, y: number) => t.hit(t.tracks[0], { x, y }, q, 0.05, 0.02);
    expect(at(0.45, 0.55)).toBe('body');
    expect(at(0.45, 0.33)).toBe('head');
    expect(at(0.41, 0.55)).toBeNull();
    expect(at(0.7, 0.55)).toBeNull();
  });
});

describe('words', () => {
  const packs = import.meta.glob<{ default: typeof en; roasts: typeof enRoasts }>('../src/lang/*.ts', { eager: true });
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  it('keep every placeholder in every language', () => {
    expect(Object.keys(packs)).toHaveLength(10);
    for (const [file, p] of Object.entries(packs)) for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(p.default[k]?.length, `${file} ${k}`).toBeGreaterThan(0);
      expect(holes(p.default[k]), `${file} ${k}`).toBe(holes(en[k]));
    }
  });
  it('only use known values in roasts', () => {
    for (const p of Object.values(packs)) for (const a of Object.values(p.roasts)) for (const s of a) for (const m of s.matchAll(/\{(\w+)\}/g)) expect(['acc', 'shots', 's', 'n', 'k', 'c', 'name']).toContain(m[1]);
  });
});

it('judges rounds sensibly', () => {
  const r = { play: 'solo', world: 0, gun: 0, daily: false, seconds: 45, score: 0, kills: 0, heads: 0, shots: 0, hits: 0, combo: 0, deaths: 0, reloads: 0, lasted: 45, reason: 'time', grid: [] } as const;
  expect(verdict({ ...r, grid: [] })).toBe('none');
  expect(verdict({ ...r, grid: [], kills: 2, shots: 90, hits: 9 })).toBe('miss');
  expect(verdict({ ...r, grid: [], kills: 3, lasted: 9, reason: 'down' })).toBe('quick');
  expect(verdict({ ...r, grid: [], kills: 30 })).toBe('great');
  expect(verdict({ ...r, grid: [], play: 'friend', kills: 1 }, 3)).toBe('lost');
});

it('measures distance and bearing between two phones', () => {
  const a = { lat: 51.5, lng: -0.12 };
  expect(between(a, { lat: 51.5001, lng: -0.12 }).metres).toBeCloseTo(11.1, 0);
  expect(between(a, { lat: 51.5, lng: -0.1195 }).bearing).toBeCloseTo(Math.PI / 2, 2);
});

describe('nearby relay', () => {
  let stop = () => {};
  afterEach(() => stop());
  it('introduces two phones, passes messages, and refuses strangers', async () => {
    const mw = relay(), srv = createServer((q, s) => mw(q as never, s, () => { s.statusCode = 404; s.end(); }));
    await new Promise<void>((r) => srv.listen(0, r));
    const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}/relay`, ctl = new AbortController();
    stop = () => { ctl.abort(); srv.closeAllConnections(); srv.close(); };
    const join = async (id: string, name: string, ip?: string) => {
      const res = await fetch(`${base}?id=${id}&name=${name}`, { signal: ctl.signal, headers: ip ? { 'x-forwarded-for': ip } : {} });
      const log: string[] = [], rd = res.body!.getReader();
      void (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; log.push(new TextDecoder().decode(value)); } } catch { /* closed */ } })();
      return () => log.join('');
    };
    const send = (from: string, to: string, data: unknown) => fetch(base, { method: 'POST', body: JSON.stringify({ from, to, data }) }).then((r) => r.status);
    const A = 'a'.repeat(20), B = 'b'.repeat(20), C = 'c'.repeat(20);
    const a = await join(A, 'Ann'), b = await join(B, 'Bo'), c = await join(C, 'Cy', '8.8.8.8');
    await new Promise((r) => setTimeout(r, 80));
    expect(a()).toContain('"name":"Bo"');
    expect(a()).not.toContain('Cy');
    expect(await send(A, B, { t: 'hit', n: 28 })).toBe(204);
    expect(await send(A, C, { t: 'hit', n: 28 })).toBe(404);
    expect(await send('nobody', B, {})).toBe(404);
    expect((await fetch(`${base}?id=../x`)).status).toBe(400);
    await new Promise((r) => setTimeout(r, 50));
    expect(b()).toContain('"n":28');
    expect(c()).not.toContain('"n":28');
  });
});
