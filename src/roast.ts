import type { Clip } from './audio';
import type { Result } from './engine';
import type { Roasts } from './lang/en';

export const accuracy = (r: { shots: number; hits: number }) => (r.shots ? Math.round((r.hits / r.shots) * 100) : 0);

/** Picks which kind of comment a round has earned. */
export function verdict(r: Result, rivalKills = 0): keyof Roasts {
  if (r.play === 'friend') return r.kills > rivalKills ? 'won' : r.kills < rivalKills ? 'lost' : 'mid';
  if (r.kills === 0) return 'none';
  if (r.reason === 'down' && r.lasted < 20) return 'quick';
  if (r.kills >= 22 || r.combo >= 8) return 'great';
  if (r.kills >= 11) return 'good';
  if (r.shots > 25 && accuracy(r) < 26) return 'miss';
  if (r.reloads >= 7 && r.reloads >= r.kills) return 'reload';
  return 'mid';
}

export const VOICED: Partial<Record<keyof Roasts, Clip[]>> = {
  none: ['r_grandma', 'r_purpose'], miss: ['r_tree', 'r_grandma'], quick: ['r_purpose', 'r_wifi'], mid: ['r_fine', 'r_wifi'], good: ['r_cold'], great: ['r_cold'], won: ['win'], lost: ['lose'],
};
