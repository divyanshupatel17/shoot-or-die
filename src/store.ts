/** Everything remembered between visits. It never leaves the phone. */
export type Play = 'solo' | 'street' | 'friend';
export interface Spot { x: number; y: number; s: number }
export type Layout = Record<string, Spot>;

const KEY = 'shoot-or-die';
const defaults = {
  name: '', lang: '', world: 0, play: 'solo' as Play,
  look: 1, gyro: true, assist: true,
  finder: 'fast' as 'fast' | 'sharp',
  quality: 'auto' as 'auto' | 'saver' | 'max',
  sfx: 0.8, voice: 1, swear: 'bleep' as 'bleep' | 'full' | 'off',
  /** Go full screen on Play. Off once the player leaves it with the button. */
  full: true,
  vibrate: true, shake: true, roast: true, location: false,
  /** Moved or resized buttons, kept apart for sideways and upright play. */
  layouts: { wide: {} as Layout, tall: {} as Layout },
  best: [0, 0, 0, 0, 0], rounds: 0, streak: 0, lastDay: 0, dailyBest: 0, dailyDay: 0,
};
export type Store = typeof defaults;

function load(): Store {
  try {
    return { ...structuredClone(defaults), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch { return structuredClone(defaults); }
}

export const store: Store = load();
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private mode */ } };

/** Local calendar day as a number. */
export const dayOf = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
export const DAY_ONE = 20810;

/** The same world and gun for everyone on a given day. */
export function daily(day = dayOf()) {
  const h = (n: number) => { const x = Math.sin(day * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
  return { day, number: Math.max(1, day - DAY_ONE + 1), world: Math.floor(h(1) * 5), gun: Math.floor(h(2) * 3) };
}

/** Counts a finished round and returns whether it beat the record. */
export function record(score: number, world: number, isDaily: boolean, day = dayOf()) {
  if (store.lastDay !== day) store.streak = store.lastDay === day - 1 ? store.streak + 1 : 1;
  store.lastDay = day;
  store.rounds++;
  const best = score > 0 && score > store.best[world];
  if (best) store.best[world] = score;
  if (isDaily) {
    if (store.dailyDay !== day) store.dailyBest = 0;
    store.dailyDay = day;
    store.dailyBest = Math.max(store.dailyBest, score);
  }
  save();
  return best;
}

/** A streak is only alive if yesterday or today was played. */
export const streak = (day = dayOf()) => (store.lastDay >= day - 1 ? store.streak : 0);

export interface Dare { name: string; score: number; world: number; daily: boolean }

export const dareLink = (d: Dare, base = location.href.split('#')[0]) =>
  `${base}#beat=${encodeURIComponent(d.name.slice(0, 14) || 'Someone')}~${d.score}~${d.world}~${d.daily ? 1 : 0}`;

export function readDare(hash: string): Dare | null {
  const m = /[#&]beat=([^&]{1,200})~(\d{1,7})~([0-4])~([01])/.exec(hash);
  if (!m) return null;
  try { return { name: decodeURIComponent(m[1]).slice(0, 14), score: Number(m[2]), world: Number(m[3]), daily: m[4] === '1' }; } catch { return null; }
}
