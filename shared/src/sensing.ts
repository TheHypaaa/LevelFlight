/**
 * Who can see whom. Radar reaches far but slides off stealth jets. Eyes and heat seekers reach less far and are
 * stopped by cloud and darkness, which radar ignores. A stealth jet in a cloud is therefore hidden from both.
 *
 * The server uses this for locks and bots, and the browser for markers and the map, so both agree.
 */
import { type Vec3, clamp, dist } from './math.ts';

export const SENSE = {
  /** Metres at which radar picks up a jet without stealth. */
  radar: 7500,
  /** Metres at which a jet can be made out by eye in clear daylight. */
  eyes: 1700,
  /** After firing a missile or the gun a stealth jet gives itself away for this many seconds. */
  loudFor: 4,
  /** What is left of its stealth during that time, and with the wheels down. */
  loud: 0.4,
  /** Radar missiles need a firmer picture than a mark on the map: this share of the reach. */
  lock: 0.85,
};
/** How clear the view is between two points: 1 in the open, 0 through thick cloud. Does not affect radar. */
export type Clearness = (from: Vec3, to: Vec3) => number;

/** Metres at which radar picks up something with this much stealth, 0 to 1. `power` is the radar's own, 1 for most jets. */
export const radarReach = (stealth: number, power = 1): number => SENSE.radar * power * (1 - clamp(stealth, 0, 1));
/** Metres at which a radar missile can lock something. `range` is the missile's own limit. */
export const radarLockReach = (range: number, stealth: number, power = 1): number => Math.min(range, radarReach(stealth, power) * SENSE.lock);
/** Whether a jet at `from` notices one at `to`, by radar or by eye. `stealth` is what it has right now. */
export function senses(from: Vec3, to: Vec3, stealth: number, power = 1, clear?: Clearness): boolean {
  const d = dist(from, to); if (d < radarReach(stealth, power)) return true;
  return d < SENSE.eyes && d < SENSE.eyes * (clear ? clear(from, to) : 1);
}
