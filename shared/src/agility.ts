/**
 * How much tighter jets turn than their wings alone would allow. A real fighter manages about 25 degrees a second. Here
 * it is near 40 at its best speed, and it loses less of that when it is faster or slower. Holding height, the G meter, drag
 * and landing all stay as the wings make them: only the pull beyond what the flight path needs counts for more.
 */
import type { JetSpec } from './jets.ts';
import { clamp } from './math.ts';

/** `best` is the gain at the speed of the tightest turn. The others say how quickly it grows away from there, as powers of the speed. */
const GAIN = { best: 1.6, faster: 0.55, slower: 0.35 };

/** 1 with the wheels down, more in clean flight. */
export function turnGain(spec: JetSpec, speed: number, density: number, gear = 0): number {
  const x = speed / (spec.stallSpeed * Math.sqrt(spec.maxG / density));
  return 1 + (GAIN.best * (spec.turning ?? 1) * (x > 1 ? Math.min(x, 2.2) ** GAIN.faster : clamp(x, 0.55, 1) ** -GAIN.slower) - 1) * (1 - gear);
}
