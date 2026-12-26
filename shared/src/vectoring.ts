/**
 * Thrust vectoring: engine nozzles that turn. Pulling hard at low and middling speeds, such a jet swings its nose far
 * past the angle where a wing stalls, and the engines hold it there. It turns tighter for that and pays with speed.
 * Flat nozzles only turn up and down: together they pitch the jet, against each other they help it roll. Round ones on a
 * ball joint, marked `yawNozzles`, also turn sideways and swing the nose off the path to the left and right.
 */
import type { JetSpec } from './jets.ts';
import { DEG, clamp, smoothstep } from './math.ts';

/** Speeds between which the nozzles lose their grip on the nose, as shares of the speed where the wings turn best. */
const FADE = [1, 1.65] as const;
/** Stick position from which the nozzles add to what the wings do. A gentler pull flies like any other jet, which is how average bots fly. */
const FROM = 0.81;
/** Share of the peak lift that is left past the stall while the engines blow. */
export const HELD_LIFT = 0.9;
/** Furthest the nozzles turn in any direction, in degrees. */
export const NOZZLE_TURN = 20;

/** How much the nozzles can do, 0..1. It takes a running engine, and there is little to gain when fast. */
export function nozzleGrip(spec: JetSpec, speed: number, density: number, engine: number, gear: number): number {
  if (!spec.vectoring) return 0;
  const best = spec.stallSpeed * Math.sqrt(spec.maxG / density);
  return (1 - smoothstep(FADE[0], FADE[1], speed / best)) * clamp(0.4 + 0.6 * engine, 0, 1) * (1 - gear);
}
/** Angle of attack that a pull on the stick adds beyond what the wings ask for, in radians. */
export const extraAoa = (spec: JetSpec, grip: number, pull: number): number => (spec.vectoring ?? 0) * DEG * grip * clamp((pull - FROM) / (1 - FROM), 0, 1);
