import { store } from './store';

/** One vibration pattern per action, in milliseconds: buzz, pause, buzz... */
export const PATTERNS = {
  tap: [8],
  fire: [16],
  sniper: [48],
  hit: [9, 26, 9],
  headshot: [12, 22, 34],
  kill: [20, 40, 20, 40, 55],
  magOut: [14],
  magIn: [26],
  bolt: [9, 34, 18],
  empty: [5],
  hurt: [65, 30, 40],
  down: [140, 70, 260],
  heal: [10, 70, 10, 70, 30],
  world: [10, 20, 14, 20, 20, 20, 30],
} satisfies Record<string, number[]>;

export type Haptic = keyof typeof PATTERNS;

export const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;

/** iPhones have no vibration for web pages; sound and screen movement carry the same cues there. */
export function buzz(name: Haptic) {
  if (canVibrate && store.vibrate) navigator.vibrate(PATTERNS[name]);
}
