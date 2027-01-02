/**
 * Rough sea: how ships heave, pitch and roll, and the gusts that throw a jet about on its way in to land.
 * Everything follows from the clock of the match and how rough it is, so the match and every browser agree on where a deck is.
 */
import { DEG, type Vec3, v3 } from './math.ts';

/** A ship moved by the waves: metres up, and how far the bow and the starboard side are raised, in radians. */
export interface Sway { heave: number; pitch: number; roll: number }
const STILL: Sway = { heave: 0, pitch: 0, roll: 0 };
/** Swings of a carrier in the worst sea, as size, seconds from crest to crest, and where in the swing it starts. Two of each never repeat quite alike. */
const CARRIER = {
  heave: [[0.95, 11.3, 0], [0.55, 7.9, 1]], pitch: [[0.5 * DEG, 9.7, 2.1], [0.26 * DEG, 6.7, 0.4]], roll: [[0.34 * DEG, 13.1, 0.7], [0.16 * DEG, 8.3, 3]],
} as const;
/** No deck is ever further from its usual height than this, in metres. */
export const MOST_SWAY = 4.2;
const swing = (waves: readonly (readonly [number, number, number])[], time: number): number => waves.reduce((n, [size, period, from]) => n + size * Math.sin((time / period) * 2 * Math.PI + from), 0);

/** What a ship does at a time. `n` tells the destroyers of a team apart; 0 is the carrier. Ships of both teams move alike, so neither has the easier deck. */
export function swayOf(n: number, time: number, rough: number): Sway {
  if (rough <= 0) return STILL; const t = time + n * 4.3, k = rough * (n ? 1.15 : 1), lean = rough * (n ? 3.6 : 1);
  return { heave: swing(CARRIER.heave, t) * k, pitch: swing(CARRIER.pitch, t) * lean, roll: swing(CARRIER.roll, t) * lean * (n ? 2 : 1) };
}

/** The sea and wind that the flight model feels right now. There is one of these, like the map in use, and whoever steps or draws a match sets it first. */
export const SEA = { time: 0, rough: 0, wind: 0, /** The carriers now, and one tick ago. */ deck: STILL, before: STILL };
const TICK = 1 / 60;
export function useSea(time: number, rough = 0, wind = 0): void {
  SEA.time = time; SEA.rough = rough; SEA.wind = wind; SEA.deck = swayOf(0, time, rough); SEA.before = rough > 0 ? swayOf(0, time - TICK, rough) : STILL;
}
/** How far a spot on a flight deck is above its usual height, and how fast it rises. x and z are in deck axes. */
export function deckLift(x: number, z: number): { lift: number; rise: number } {
  if (SEA.rough <= 0) return { lift: 0, rise: 0 };
  const at = (s: Sway) => s.heave + Math.sin(s.pitch) * z + Math.sin(s.roll) * x, lift = at(SEA.deck); return { lift, rise: (lift - at(SEA.before)) / TICK };
}

/** Strongest push of a gust sideways and up or down, m/s². */
const GUST = { side: 2.1, lift: 2.3 };
/** The push of the wind at a place, where it blows. It comes and goes over a few seconds, so a pilot can answer it. */
export function gust(p: Vec3): Vec3 {
  if (SEA.wind <= 0) return v3(); const t = SEA.time, a = p.x / 900, b = p.z / 900, k = SEA.wind;
  const wave = (w: number, from: number) => Math.sin(t * w + from) * 0.62 + Math.sin(t * w * 2.3 + from * 1.7) * 0.38;
  return v3(wave(0.83, a) * GUST.side * k, wave(1.07, b + 2) * GUST.lift * k, wave(0.71, b - a + 4) * GUST.side * k);
}
