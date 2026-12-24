/**
 * Powered lift, for jets that can stop in the air. The jet opens its doors and turns its nozzle down, and from
 * then on the sticks ask for speeds instead of G: pitch for forward and back, roll for sideways, yaw to turn, and
 * the throttle for up and down, where the middle holds height. The flight model blends this in with the wings.
 */
import { DECK_HEIGHT, CARRIERS } from './map.ts';
import { GEAR_HEIGHT, footing } from './deck.ts';
import { GRAVITY, MODE, availableG, type FlightInput, type FlightState } from './flight.ts';
import type { JetSpec } from './jets.ts';
import { DEG, type Quat, type Vec3, clamp, forward, lerp, norm, qAxis, qInv, qMul, smoothstep, v3 } from './math.ts';

/** The doors only open below this airspeed, m/s. */
export const CONVERT_SPEED = 130;
/** Seconds from wing to jet lift. */
export const CONVERT_TIME = 3.2;
/** Leaving the hover, the nozzle follows the wings: straight down below the first speed, straight back above the second. */
const WING_TAKES_OVER = [38, 92] as const;
/** Fastest the sticks can ask for, m/s. */
export const HOVER = { forward: 70, back: 12, side: 14, climb: 9, sink: 6.5 };
/** Thrust with everything pointing down, compared with the jet's weight. */
const LIFT = 1.28;
/** Throttle settings this close to the middle hold height. */
const HOLD = 0.06;

export interface Room { /** Metres below the wheels. */ below: number; /** Lowest the jet lets itself sink, in the same metres. */ stop: number; /** Whether that is something to land on. */ solid: boolean }
/** What is under a hovering jet. Hills are not known here, only runways, decks and the sea. */
export function roomBelow(s: Pick<FlightState, 'pos' | 'gear'>): Room {
  const on = footing(s.pos), wheels = s.pos.y - GEAR_HEIGHT;
  if (on) return { below: wheels - on.height, stop: s.gear < 1 ? 6 : 0, solid: true };
  // Next to a ship stay above its deck, so that sliding sideways cannot end in the hull.
  const ship = CARRIERS.some((c) => Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < 260);
  return { below: wheels, stop: ship ? DECK_HEIGHT + 5 : 10, solid: false };
}

/** Climb the throttle asks for, -1..1. */
export const climbOrder = (throttle: number): number => { const t = (throttle - 0.5) * 2; return Math.abs(t) < HOLD * 2 ? 0 : Math.sign(t) * (Math.abs(t) - HOLD * 2) / (1 - HOLD * 2); };

/** Move the doors and nozzle. Returns the share of the jet's control that has passed to powered lift. */
export function convert(s: FlightState, input: FlightInput, speed: number, dt: number): number {
  const air = s.mode === MODE.air, limit = CONVERT_SPEED * (s.vtol > 0 ? 1.12 : 1), most = dt / CONVERT_TIME;
  const want = input.hover ? (speed < limit ? 1 : 0) : Math.min(s.vtol, air ? 1 - clamp((speed - WING_TAKES_OVER[0]) / (WING_TAKES_OVER[1] - WING_TAKES_OVER[0]), 0, 1) : 0);
  s.vtol = clamp(s.vtol + clamp(want - s.vtol, -most, most), 0, 1);
  return smoothstep(0, 1, s.vtol);
}

export interface Powered { acc: Vec3; /** Wanted body rates, as in FlightState. */ rates: Vec3; /** Wanted engine output. */ engine: number }
/** Acceleration and turning of a jet standing on its thrust. */
export function poweredLift(s: FlightState, input: FlightInput, spec: JetSpec, density: number): Powered {
  const f = forward(s.rot), head = Math.hypot(f.x, f.z) > 0.2 ? Math.atan2(f.x, f.z) : Math.atan2(s.vel.x, s.vel.z), sin = Math.sin(head), cos = Math.cos(head);
  const ahead = s.vel.x * sin + s.vel.z * cos, side = s.vel.x * cos - s.vel.z * sin, leaving = !input.hover;
  const wing = clamp(availableG(spec, Math.max(0, ahead), density, s.gear) * 0.6, 0, 1), fast = smoothstep(18, 40, ahead);

  // Forward and back. Leaving, everything goes into speed.
  const push = -clamp(input.pitch, -1, 1), wantAhead = leaving ? 200 : push > 0 ? push ** 1.6 * HOVER.forward : -((-push) ** 1.4) * HOVER.back;
  const brake = lerp(4.5, 8, smoothstep(30, 70, ahead)), pull = leaving ? 11 * (0.4 + 0.6 * clamp(input.throttle, 0, 1)) : 6;
  const accAhead = clamp((wantAhead - ahead) * 0.9, -brake, pull);

  // Sideways: slide when slow, bank and turn when fast.
  const roll = clamp(input.roll, -1, 1), bank = roll * 28 * DEG, slide = clamp((roll * HOVER.side - side) * 1.1, -3.2, 3.2);
  const turn = clamp(input.yaw, -1, 1) * lerp(0.9, 0.35, fast) + fast * ((GRAVITY * Math.tan(bank)) / Math.max(20, ahead));
  const accSide = (1 - fast) * slide + fast * (ahead * turn - side * 1.2);

  // Up and down. It slows for the ground by itself, and will not settle on water or on its belly.
  const order = leaving ? clamp(input.pitch, -0.4, 1) : climbOrder(input.throttle), room = roomBelow(s), left = room.below - room.stop;
  let climb = order > 0 ? order * HOVER.climb : order * HOVER.sink;
  climb = left < 0 ? Math.max(climb, Math.min(4, -left * 0.6)) : Math.max(climb, -((room.solid && !room.stop ? 0.9 : 0) + left * 0.35));
  const wanted = clamp((climb - s.vel.y) * 1.6, -5, 5), up = Math.min(wanted, (s.engine * LIFT - 1 + wing) * GRAVITY);

  // Attitude: nearly flat, leaning into what it is doing, and lifting the nose for the wings as speed builds.
  const trim = Math.min(12 * DEG, (spec.aoaMax * DEG) / (1.125 * Math.max(0.5, availableG(spec, Math.max(30, ahead), density, s.gear))));
  const nose = lerp(3.5 * DEG - clamp(accAhead * 0.9, -5, 5) * DEG, trim + Math.atan2(s.vel.y, Math.max(20, ahead)), smoothstep(30, 90, ahead));
  const lean = (1 - fast) * Math.atan(accSide / GRAVITY) * 0.8 + fast * bank;
  const goal: Quat = qMul(qMul(qAxis(v3(0, 1, 0), head), qAxis(v3(1, 0, 0), -nose)), qAxis(v3(0, 0, 1), -lean));
  const d = qMul(qInv(s.rot), goal), k = d.w < 0 ? -5 : 5;
  return {
    acc: v3(sin * accAhead + cos * accSide, up, cos * accAhead - sin * accSide),
    rates: v3(clamp(-d.x * k, -1.2, 1.2), clamp(d.y * k, -0.8, 0.8) + turn, clamp(-d.z * k, -2, 2)),
    engine: leaving ? 1 : clamp((1 - wing + wanted / GRAVITY) / LIFT, 0.3, 1),
  };
}

/** Stick positions that take a hovering jet toward `dir`: turn to face it, and move forward while it is below the horizon. */
export function hoverToward(s: FlightState, dir: Vec3, leaving = false): { pitch: number; roll: number; yaw: number } {
  const want = norm(dir), f = forward(s.rot), turn = Math.atan2(Math.sin(Math.atan2(want.x, want.z) - Math.atan2(f.x, f.z)), Math.cos(Math.atan2(want.x, want.z) - Math.atan2(f.x, f.z)));
  const flat = Math.hypot(want.x, want.z), high = Math.asin(clamp(want.y, -1, 1)), ahead = s.vel.x * f.x + s.vel.z * f.z, fast = smoothstep(18, 40, ahead);
  if (flat < 0.1) return { pitch: 0, roll: 0, yaw: 0 };
  const beyond = Math.sign(high) * Math.max(0, Math.abs(high) - 3 * DEG);
  return { pitch: leaving ? clamp((high - Math.atan2(s.vel.y, Math.max(20, ahead))) * 3, -1, 1) : clamp(beyond / (25 * DEG), -1, 1), roll: clamp(turn * 2, -1, 1) * fast, yaw: clamp(turn * 2.2, -1, 1) };
}
