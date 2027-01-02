/**
 * Powered lift, for jets that can stop in the air. The jet opens its doors and turns its nozzle down, and from
 * then on the sticks ask for speeds instead of G: pitch for forward and back, roll for sideways, yaw to turn, tilt
 * to aim the nose, and the throttle for up and down, where the middle holds height. The flight model blends this in with the wings.
 */
import { DECK_HEIGHT, CARRIERS } from './map.ts';
import { GEAR_HEIGHT, footing, roughGround } from './deck.ts';
import { GRAVITY, MODE, availableG, type FlightInput, type FlightState } from './flight.ts';
import type { JetSpec } from './jets.ts';
import { DEG, type Quat, type Vec3, clamp, forward, lerp, norm, qAxis, qInv, qMul, smoothstep, v3 } from './math.ts';

/** The doors only open below this airspeed, m/s. */
export const CONVERT_SPEED = 165;
/** Seconds from wing to jet lift. */
export const CONVERT_TIME = 2.2;
/** The same for a tiltrotor, whose rotors take longer to swing up. On its wheels they stay tilted at least this far, or the blades would hit the ground. */
export const TILT = { speed: 118, time: 3.6, ground: 0.58 };
export const convertSpeed = (spec: Pick<JetSpec, 'tiltrotor'>): number => (spec.tiltrotor ? TILT.speed : CONVERT_SPEED);
/** How far the rotors of a tiltrotor are tilted up, 0 flat ahead to 1 straight up. */
export const rotorTilt = (vtol: number, gear: number): number => Math.max(vtol, gear * TILT.ground);
/** Leaving the hover, the nozzle follows the wings: straight down below the first speed, straight back above the second. */
const WING_TAKES_OVER = [34, 84] as const;
/** Fastest the sticks can ask for, m/s. */
export const HOVER = { forward: 110, back: 35, side: 40, climb: 20, sink: 14 };
/** The same for a tiltrotor. */
const ROTORS: typeof HOVER = { forward: 78, back: 26, side: 32, climb: 17, sink: 12 };
/** Thrust with everything pointing down, compared with the jet's weight. */
const LIFT = 1.7;
/** Hardest sideways pull in a turn, m/s², and quickest turn on the spot, rad/s. */
const CARVE = 24, SPIN = 1.5;
/** How far the pilot can tip the nose, in radians. */
export const TIP = 30 * DEG;
/** Throttle settings this close to the middle hold height. */
const HOLD = 0.06;

export interface Room { /** Metres below the wheels. */ below: number; /** Lowest the jet lets itself sink, in the same metres. */ stop: number; /** Whether that is something to land on. */ solid: boolean }
/** Open country up to this steep, as rise over run, is somewhere to set down. Steeper hills are not known here. */
const LEVEL = 0.12;
/** What is under a hovering jet: a runway, a deck, fairly level ground or the sea. */
export function roomBelow(s: Pick<FlightState, 'pos' | 'gear'>): Room {
  const on = footing(s.pos), wheels = s.pos.y - GEAR_HEIGHT;
  if (on) return { below: wheels - on.height, stop: s.gear < 1 ? 6 : 0, solid: true };
  const g = roughGround(s.pos); if (g && g.height > 1.5 && Math.hypot(g.dx, g.dz) < LEVEL) return { below: wheels - g.height, stop: s.gear < 1 ? 6 : 0, solid: true };
  // Next to a ship stay above its deck, so that sliding sideways cannot end in the hull.
  const ship = CARRIERS.some((c) => Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < 260);
  return { below: wheels, stop: ship ? DECK_HEIGHT + 5 : 10, solid: false };
}

/** Climb the throttle asks for, -1..1. */
export const climbOrder = (throttle: number): number => { const t = (throttle - 0.5) * 2; return Math.abs(t) < HOLD * 2 ? 0 : Math.sign(t) * (Math.abs(t) - HOLD * 2) / (1 - HOLD * 2); };

/** Move the doors and nozzle. Returns the share of the jet's control that has passed to powered lift. */
export function convert(s: FlightState, input: FlightInput, spec: JetSpec, speed: number, dt: number): number {
  const air = s.mode === MODE.air, limit = convertSpeed(spec) * (s.vtol > 0 ? 1.12 : 1), most = dt / (spec.tiltrotor ? TILT.time : CONVERT_TIME);
  const want = input.hover ? (speed < limit ? 1 : 0) : Math.min(s.vtol, air ? 1 - clamp((speed - WING_TAKES_OVER[0]) / (WING_TAKES_OVER[1] - WING_TAKES_OVER[0]), 0, 1) : 0);
  s.vtol = clamp(s.vtol + clamp(want - s.vtol, -most, most), 0, 1);
  return smoothstep(0, 1, s.vtol);
}

export interface Powered { acc: Vec3; /** Wanted body rates, as in FlightState. */ rates: Vec3; /** Wanted engine output. */ engine: number }
/** Acceleration and turning of a jet standing on its thrust. */
export function poweredLift(s: FlightState, input: FlightInput, spec: JetSpec, density: number): Powered {
  const f = forward(s.rot), head = Math.hypot(f.x, f.z) > 0.2 ? Math.atan2(f.x, f.z) : Math.atan2(s.vel.x, s.vel.z), sin = Math.sin(head), cos = Math.cos(head), best = spec.tiltrotor ? ROTORS : HOVER;
  const ahead = s.vel.x * sin + s.vel.z * cos, side = s.vel.x * cos - s.vel.z * sin, leaving = !input.hover;
  const wing = clamp(availableG(spec, Math.max(0, ahead), density, s.gear) * 0.6, 0, 1), fast = smoothstep(25, 60, ahead), room = roomBelow(s), left = room.below - room.stop;

  // Forward and back. Letting go, it glides to a stop instead of clamping down. Leaving, everything goes into speed.
  const push = -clamp(input.pitch, -1, 1), wantAhead = leaving ? 200 : push > 0 ? push ** 1.4 * best.forward : -((-push) ** 1.2) * best.back;
  const firm = Math.abs(push), brake = lerp(lerp(8, 11, firm), 14, smoothstep(30, 90, ahead)), pull = leaving ? (spec.tiltrotor ? 11 : 18) * (0.4 + 0.6 * clamp(input.throttle, 0, 1)) : lerp(7, 14, firm);
  const accAhead = clamp((wantAhead - ahead) * 1.2, -brake, pull);

  // Sideways: slide when slow, bank and turn when fast.
  const roll = clamp(input.roll, -1, 1), across = lerp(6, 12, Math.abs(roll)), slide = clamp((roll * best.side - side) * 1.2, -across, across);
  const turn = clamp(input.yaw + roll * fast, -1, 1) * Math.min(SPIN, CARVE / Math.max(1, ahead));
  const accSide = (1 - fast) * slide + fast * (ahead * turn - side * 1.5);

  // Up and down. It slows for the ground by itself, and will not settle on water or on its belly.
  const order = leaving ? clamp(input.pitch, -0.4, 1) : climbOrder(input.throttle);
  let climb = order > 0 ? order * best.climb : order * best.sink;
  climb = left < 0 ? Math.max(climb, Math.min(4, -left * 0.6)) : Math.max(climb, -((room.solid && !room.stop ? 0.9 : 0) + left * 0.35));
  const wanted = clamp((climb - s.vel.y) * 2, -12, 12), up = Math.min(wanted, (s.engine * LIFT - 1 + wing) * GRAVITY);

  // Attitude: leaning into what it is doing, flat near the ground, and lifting the nose for the wings as speed builds.
  const free = clamp((room.below - 1) / 8, 0, 1);
  const trim = Math.min(12 * DEG, (spec.aoaMax * DEG) / (1.125 * Math.max(0.5, availableG(spec, Math.max(30, ahead), density, s.gear))));
  const nose = lerp(3.5 * DEG - free * clamp(accAhead * 1.3, -14, 16) * DEG, trim + Math.atan2(s.vel.y, Math.max(20, ahead)), smoothstep(40, 110, ahead)) + (leaving ? 0 : clamp(input.tilt, -1, 1) * TIP * free);
  const lean = clamp(Math.atan(accSide / GRAVITY), -1.05, 1.05) * Math.max(free, fast) * 0.9;
  const goal: Quat = qMul(qMul(qAxis(v3(0, 1, 0), head), qAxis(v3(1, 0, 0), -nose)), qAxis(v3(0, 0, 1), -lean));
  const d = qMul(qInv(s.rot), goal), k = d.w < 0 ? -5 : 5;
  return {
    acc: v3(sin * accAhead + cos * accSide, up, cos * accAhead - sin * accSide),
    rates: v3(clamp(-d.x * k, -1.8, 1.8), clamp(d.y * k, -0.8, 0.8) + turn, clamp(-d.z * k, -3, 3)),
    engine: leaving ? 1 : clamp((1 - wing + wanted / GRAVITY) / LIFT, 0.3, 1),
  };
}

/** Tilt that points the nose of a hovering jet along `dir`. */
const tiltToward = (dir: Vec3): number => clamp((Math.asin(clamp(norm(dir).y, -1, 1)) - 3.5 * DEG) / TIP, -1, 1);
/** Stick positions that point a hovering jet along `dir` without moving it off its spot. Leaving, they climb and turn that way instead. */
export function hoverToward(s: FlightState, dir: Vec3, leaving = false): { pitch: number; roll: number; yaw: number; tilt: number } {
  const want = norm(dir), f = forward(s.rot), off = Math.atan2(want.x, want.z) - Math.atan2(f.x, f.z), turn = Math.atan2(Math.sin(off), Math.cos(off));
  const high = Math.asin(clamp(want.y, -1, 1)), ahead = s.vel.x * f.x + s.vel.z * f.z, level = Math.hypot(want.x, want.z) > 0.1 && Math.hypot(f.x, f.z) > 0.1;
  return { pitch: leaving ? clamp((high - Math.atan2(s.vel.y, Math.max(20, ahead))) * 3, -1, 1) : 0, roll: 0, yaw: level ? clamp(turn * 2.2, -1, 1) : 0, tilt: leaving ? 0 : tiltToward(want) };
}
