import type { GunId } from './render/guns';

export interface Sight { label: string; zoom: number; scope: boolean }

export interface Weapon {
  id: GunId;
  name: string;
  mag: number;
  reserve: number;
  /** Seconds between shots. */
  interval: number;
  damage: number;
  headshot: number;
  reload: number;
  /** Upward and sideways kick per shot, in screen half-heights. */
  kick: [number, number];
  spreadHip: number;
  spreadAim: number;
  sights: Sight[];
  /** Left hand relative to the magazine while reloading. */
  magHand: [number, number, number];
  boltAction?: boolean;
}

export const WEAPONS: Weapon[] = [
  { id: 'shutter', name: 'Shutter', mag: 30, reserve: 120, interval: 0.1, damage: 27, headshot: 2.4, reload: 1.9, kick: [0.026, 0.012], spreadHip: 0.055, spreadAim: 0.006, sights: [{ label: '1.5x', zoom: 1.5, scope: false }, { label: '4x', zoom: 4, scope: true }], magHand: [0, -0.115, -0.08] },
  { id: 'burst', name: 'Burst', mag: 40, reserve: 160, interval: 0.066, damage: 17, headshot: 2, reload: 1.6, kick: [0.016, 0.014], spreadHip: 0.07, spreadAim: 0.012, sights: [{ label: '1.5x', zoom: 1.5, scope: false }], magHand: [0, -0.115, -0.08] },
  { id: 'zoom', name: 'Zoom', mag: 5, reserve: 20, interval: 1.15, damage: 105, headshot: 2.5, reload: 2.3, kick: [0.12, 0.02], spreadHip: 0.1, spreadAim: 0, sights: [{ label: '6x', zoom: 6, scope: true }], magHand: [0, -0.085, -0.07], boltAction: true },
];
