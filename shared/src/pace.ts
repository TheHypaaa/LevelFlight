/**
 * Speeds a jet is flown at, and an automatic throttle that holds one of them. Every jet has a base speed that it
 * returns to by itself; pilots ask for more or less than that. Only the pilot's side uses this: what reaches the
 * flight model is still a throttle, an afterburner and an air brake.
 */
import { turnGain } from './agility.ts';
import { type FlightState, GRAVITY, airDensity, approachSpeed, availableG, dragOf, thrustOf } from './flight.ts';
import type { JetSpec } from './jets.ts';
import { DEG, clamp, len } from './math.ts';
import { nozzleGrip } from './vectoring.ts';

/** Share of the top speed that a jet flies at when left alone. A little above the speed where it turns best. */
const BASE = 0.58;
/** Orders beyond this light the afterburner, and orders below minus this open the air brake. */
export const FULL = 0.6;

/** Speed where the jet turns quickest, m/s: just fast enough for its wings to reach the G limit. It rises with height. */
export const bestTurnSpeed = (spec: JetSpec, density = 1): number => spec.stallSpeed * Math.sqrt(spec.maxG / density);
/** The quickest a jet can bend its path at this speed, in rad/s. */
export function turnRate(spec: JetSpec, speed: number, density = 1): number {
  // Turning nozzles hold the nose so far off the path that the engines bend it too.
  const pull = (v: number): number => (spec.vectoring ? (thrustOf(spec, 1, density) / GRAVITY) * Math.sin((spec.aoaMax + spec.vectoring) * DEG) * nozzleGrip(spec, v, density, 1, 0) : 0);
  const g = Math.min(spec.maxG, availableG(spec, speed, density)) * turnGain(spec, speed, density) + pull(speed);
  return (Math.sqrt(Math.max(0, g * g - 1)) * GRAVITY) / Math.max(1, speed);
}
/** The same compared with its best, 0..1. */
export const turnShare = (spec: JetSpec, speed: number, density = 1): number => turnRate(spec, speed, density) / turnRate(spec, bestTurnSpeed(spec, density), density);
/** 1 for a jet, and less for something that is slow by design: how much lower the speeds are that count as slow or fast for it. */
export const tempo = (spec: JetSpec): number => (spec.tiltrotor ? spec.topSpeed / 425 : 1);
/** Speeds between which a jet turns nearly as quickly as it can. */
export const bestTurnBand = (spec: JetSpec, density = 1): [number, number] => { const v = bestTurnSpeed(spec, density); return [v * 0.92, v * 1.09]; };

/** Speed the jet returns to by itself: on its way in to land that is the landing speed. */
export const baseSpeed = (spec: JetSpec, landing = false): number => (landing ? approachSpeed(spec) : spec.topSpeed * BASE);
/** Slowest speed a pilot can ask for. It still leaves the wings some lift to spare. */
const slowest = (spec: JetSpec, density: number, landing: boolean): number => (landing ? spec.stallSpeed * 1.03 : (spec.stallSpeed * 1.35) / Math.sqrt(density));
/** Fastest level speed without the afterburner. */
const fastestDry = (spec: JetSpec, density: number): number => spec.topSpeed * Math.sqrt(thrustOf(spec, 1, density) / (spec.burnerThrust * density));

export interface Power { throttle: number; burner: boolean; brake: boolean }
/** Engine and air brake for flying at `base`, or faster (`order` up to 1) or slower (down to -1) than that. */
export function holdSpeed(s: FlightState, spec: JetSpec, base: number, order: number, landing = false): Power {
  if (order > FULL) return { throttle: 1, burner: true, brake: false };
  const speed = Math.max(1, len(s.vel)), density = airDensity(s.pos.y), low = Math.min(base, slowest(spec, density, landing));
  const want = order > 0 ? base + (Math.max(base, fastestDry(spec, density)) - base) * (order / FULL) : base + (base - low) * Math.max(-1, order);
  // What it takes to stay at this speed, climbing or turning as it does now, and a push toward the wanted one.
  const steady = dragOf(spec, speed * speed * density, s.gear, s.g * GRAVITY) + (GRAVITY * s.vel.y) / speed;
  return { throttle: clamp((steady + (want - speed) * 0.8) / thrustOf(spec, 1, density), 0, 1), burner: false, brake: speed > want + 8 && (order < -FULL || landing) };
}
