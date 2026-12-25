/** Where missiles chasing the player come from, and how that is told on the HUD. */
import { dist, type Vec3 } from '@levelflight/shared';

/** Closer than this, flares work and the warning turns red. Closer than `near`, there is hardly any time left. */
export const CLOSE = { flares: 1700, near: 800 };
/** Missiles closer together than this, seen from the jet, share one arrow. */
const APART = 0.35;
/** An angle above or below the jet that is worth saying, as height over ground distance. */
const STEEP = 0.6;

export interface Warning {
  /** Clockwise from where the camera looks, seen from above: 0 is ahead, a quarter turn is right, a half turn is behind. */
  bearing: number;
  /** Distance to the nearest missile, and how many come from there. */
  d: number; count: number;
  height: '' | 'above' | 'below';
}

/** Which way the camera looks on the map. `up` keeps it steady when looking straight up or down. */
export const headingOf = (ahead: Vec3, up: Vec3): number => Math.atan2(ahead.x - up.x * ahead.y, ahead.z - up.z * ahead.y);

const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** One warning for each direction missiles come from, nearest first. */
export function warnings(from: Vec3, heading: number, missiles: readonly Vec3[]): Warning[] {
  const out: Warning[] = [];
  for (const { p, d } of missiles.map((p) => ({ p, d: dist(p, from) })).sort((a, b) => a.d - b.d)) {
    const bearing = turn(Math.atan2(p.x - from.x, p.z - from.z) - heading), same = out.find((w) => Math.abs(turn(w.bearing - bearing)) < APART); if (same) { same.count++; continue; }
    const steep = (p.y - from.y) / Math.max(1, Math.hypot(p.x - from.x, p.z - from.z)); out.push({ bearing, d, count: 1, height: steep > STEEP ? 'above' : steep < -STEEP ? 'below' : '' });
  }
  return out;
}

/** A missile closes in by hundreds of metres a second, so finer steps than these could not be read. */
export const roughly = (d: number): string => (d >= 950 ? `${(d / 1000).toFixed(1)} km` : `${Math.max(100, Math.round(d / 100) * 100)} m`);
/** How many chevrons an arrow has: more, the closer the missile. */
export const urgency = (d: number): 1 | 2 | 3 => (d < CLOSE.near ? 3 : d < CLOSE.flares ? 2 : 1);
