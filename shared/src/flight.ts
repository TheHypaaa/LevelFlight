/**
 * The flight model. One pure step function, run by the server for every jet and by the
 * browser to predict the player's own jet, so it must depend only on its arguments.
 *
 * Forces are expressed as accelerations: gravity, thrust, lift, side force and drag. On top
 * sits a fly-by-wire layer that turns stick input into angle of attack and roll rate, and
 * limits both, so the jet can be flown to its edge without departing.
 */
import type { JetSpec } from './jets.ts';
import {
  type Quat, type Vec3, DEG, addScaled, clamp, dot, forward, len, norm, qMul, qNorm, right, scale,
  unrotate, up, v3,
} from './math.ts';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const GRAVITY = 9.81;
/** Seconds and acceleration of the catapult or runway launch. */
export const LAUNCH_TIME = 2.6;
export const LAUNCH_ACCEL = 46;
export const CEILING = 6000;

export interface FlightInput {
  /** -1..1. Positive pitch pulls the nose up, positive roll is right wing down, positive yaw is nose right. */
  pitch: number; roll: number; yaw: number;
  /** 0..1 is dry thrust. `burner` adds the afterburner. */
  throttle: number;
  burner: boolean;
  brake: boolean;
}
export const neutralInput = (): FlightInput => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0.8, burner: false, brake: false });

export interface FlightState {
  pos: Vec3; vel: Vec3; rot: Quat;
  /** Body rates in rad/s: x nose-up, y nose-right, z roll-right. */
  rates: Vec3;
  /** Spooled engine output, 0..1 dry and up to 2 with afterburner. */
  engine: number;
  /** Seconds of assisted launch remaining. */
  launch: number;
  /** Load factor and angle of attack from the last step, for the HUD and effects. */
  g: number; aoa: number;
}
export const newFlightState = (): FlightState => ({
  pos: v3(), vel: v3(0, 0, 200), rot: { x: 0, y: 0, z: 0, w: 1 }, rates: v3(), engine: 0.8, launch: 0, g: 1, aoa: 0,
});
export function copyFlight(o: FlightState, a: FlightState): FlightState {
  o.pos = { ...a.pos }; o.vel = { ...a.vel }; o.rot = { ...a.rot }; o.rates = { ...a.rates };
  o.engine = a.engine; o.launch = a.launch; o.g = a.g; o.aoa = a.aoa;
  return o;
}

/** Air density relative to sea level. */
export const airDensity = (altitude: number): number => Math.exp(-Math.max(0, altitude) / 9000);

/** Lift coefficient relative to its peak: linear, a soft peak at aoaMax, then a stall. */
export function liftCurve(aoa: number, aoaMax: number): number {
  const s = Math.sign(aoa), x = Math.abs(aoa) / aoaMax;
  if (x <= 0.8) return s * x * 1.125;
  if (x <= 1.2) { const u = (x - 1) / 0.2; return s * (1 - 0.1 * u * u); }
  return s * Math.max(0.25, 0.9 - (x - 1.2) * 0.8);
}

/** Highest G the wing can make at this airspeed. */
export const availableG = (spec: JetSpec, speed: number, density: number): number =>
  density * (speed / spec.stallSpeed) ** 2;

export function stepFlight(s: FlightState, input: FlightInput, spec: JetSpec, dt: number): void {
  const throttle = clamp(input.throttle, 0, 1);
  const engineTarget = input.burner ? 2 : throttle;
  s.engine += clamp(engineTarget - s.engine, -1.6 * dt, 1.3 * dt);

  if (s.launch > 0) {
    // Rails: held straight and level until the catapult lets go.
    const f = forward(s.rot);
    const speed = dot(s.vel, f) + LAUNCH_ACCEL * dt;
    s.vel = scale(f, speed);
    addScaled(s.pos, s.vel, dt);
    s.launch = Math.max(0, s.launch - dt);
    if (s.launch === 0) s.vel.y += 9; // A hop off the bow, so the jet clears the deck edge.
    s.engine = 2; s.g = 1; s.aoa = 0; s.rates = v3();
    return;
  }

  const speed = Math.max(1, len(s.vel));
  const density = airDensity(s.pos.y);
  const f = forward(s.rot), u = up(s.rot), r = right(s.rot);
  const vb = unrotate(s.rot, s.vel);
  const aoa = Math.atan2(-vb.y, Math.max(1, vb.z));
  const slip = Math.atan2(vb.x, Math.max(1, vb.z));
  const vHat = scale(s.vel, 1 / speed);

  // --- Aerodynamic forces -------------------------------------------------
  const aoaMax = spec.aoaMax * DEG;
  const maxLiftG = availableG(spec, speed, density);
  const liftG = clamp(maxLiftG * liftCurve(aoa, aoaMax), -4, spec.maxG * 1.1);
  const liftDir = norm(addScaled({ ...u }, vHat, -dot(u, vHat)));
  const sideDir = norm(addScaled({ ...r }, vHat, -dot(r, vHat)));
  const v2 = speed * speed * density;
  const parasitic = (spec.burnerThrust / (spec.topSpeed * spec.topSpeed)) * v2 * (input.brake ? 3.4 : 1);
  const liftAcc = liftG * GRAVITY;
  const induced = (spec.inducedDrag * liftAcc * liftAcc) / Math.max(2500, v2);
  // Past the stall the whole airframe becomes an air brake.
  const separated = Math.max(0, Math.abs(aoa) / aoaMax - 1) * 0.0009 * v2;
  const sideAcc = clamp(-slip * 0.0016 * v2, -35, 35);

  const e = s.engine;
  const thrust = (e <= 1 ? spec.dryThrust * e : spec.dryThrust + (spec.burnerThrust - spec.dryThrust) * (e - 1))
    * (0.35 + 0.65 * density);

  const acc = v3(0, -GRAVITY, 0);
  addScaled(acc, f, thrust);
  addScaled(acc, liftDir, liftAcc);
  addScaled(acc, sideDir, sideAcc);
  addScaled(acc, vHat, -(parasitic + induced + separated));
  addScaled(s.vel, acc, dt);
  addScaled(s.pos, s.vel, dt);

  // --- Fly-by-wire --------------------------------------------------------
  // Neutral stick asks for the lift that holds the current flight path.
  const holdG = clamp(dot(liftDir, v3(0, 1, 0)) - (thrust * dot(f, liftDir)) / GRAVITY, -1, 1);
  const wantG = input.pitch >= 0
    ? holdG + (spec.maxG - holdG) * clamp(input.pitch, 0, 1)
    : holdG + (-3 - holdG) * clamp(-input.pitch, 0, 1);
  const ratio = clamp(wantG / Math.max(0.05, maxLiftG), -0.6, 1);
  // Inverse of the lift curve on its attached side.
  const wantAoa = aoaMax * (Math.abs(ratio) <= 0.9 ? ratio / 1.125 : Math.sign(ratio) * (0.8 + (Math.abs(ratio) - 0.9) * 2));
  const pathRate = ((liftG - holdG) * GRAVITY) / speed;
  const authority = clamp(speed / (spec.stallSpeed * 1.4), 0.25, 1);

  const pitchRate = clamp((wantAoa - aoa) * 5.5 + pathRate, -1.4, 2.0) * authority;
  const rollRate = clamp(input.roll, -1, 1) * spec.rollRate * DEG * clamp(speed / 170, 0.35, 1);
  const wantSlip = -clamp(input.yaw, -1, 1) * 7 * DEG;
  // Gravity slides a banked jet sideways; follow the path so turns stay coordinated.
  const pathYaw = (dot(acc, sideDir)) / speed;
  const yawRate = clamp((slip - wantSlip) * 4 + pathYaw, -0.8, 0.8) * authority;

  const kp = 1 - Math.exp(-dt * 9), kr = 1 - Math.exp(-dt * 8), ky = 1 - Math.exp(-dt * 6);
  s.rates.x += (pitchRate - s.rates.x) * kp;
  s.rates.z += (rollRate - s.rates.z) * kr;
  s.rates.y += (yawRate - s.rates.y) * ky;

  // Nose-up is negative about +X and roll-right is negative about +Z in these axes.
  const h = dt / 2;
  s.rot = qNorm(qMul(s.rot, { x: -s.rates.x * h, y: s.rates.y * h, z: -s.rates.z * h, w: 1 }));

  if (s.pos.y > CEILING) { s.pos.y = CEILING; if (s.vel.y > 0) s.vel.y *= 0.9; }
  s.g = liftG; s.aoa = aoa;
}

/**
 * Autopilot used by mouse aiming and by the bots: stick input that brings the nose onto `dir`.
 * Rolls to put the target above the canopy, then pulls; levels the wings when nearly there.
 */
export function steerToward(s: FlightState, dir: Vec3, aggression = 1): { pitch: number; roll: number; yaw: number } {
  const d = unrotate(s.rot, norm(dir));
  const off = Math.acos(clamp(d.z, -1, 1));
  const worldUp = unrotate(s.rot, v3(0, 1, 0));
  const levelRoll = Math.atan2(worldUp.x, worldUp.y);
  let bank: number;
  if (off < 0.004) bank = levelRoll;
  else {
    bank = Math.atan2(d.x, d.y);
    // Small corrections: blend from "roll wings level and nudge" to "roll and pull".
    const w = clamp((off - 0.02) / 0.1, 0, 1);
    // A target slightly below the nose is pushed to, not rolled to.
    if (d.y < 0 && off < 0.22 && Math.abs(d.x) < -d.y * 1.2) bank = bank > 0 ? bank - Math.PI : bank + Math.PI;
    bank = bank * w + clamp(levelRoll, -1.2, 1.2) * (1 - w);
  }
  const roll = clamp(bank * 1.5 * aggression - s.rates.z * 0.16, -1, 1);
  const elev = Math.atan2(d.y, Math.max(0.02, Math.abs(d.z)));
  const lined = clamp(1.25 - Math.abs(bank) / 1.1, 0, 1);
  let pitch = clamp(elev * 8 * aggression - s.rates.x * 0.3, -1, 1);
  if (off > 0.2) pitch *= lined;
  if (d.z < 0 && lined > 0.4) pitch = 1;
  const yaw = clamp(Math.atan2(d.x, Math.max(0.05, d.z)) * 12 - s.rates.y * 0.8, -1, 1) * (off < 0.35 ? 1 : 0.2);
  return { pitch, roll, yaw };
}

/** Where to aim so a round fired now meets a target moving in a straight line. */
export function leadPoint(from: Vec3, fromVel: Vec3, target: Vec3, targetVel: Vec3, roundSpeed: number): Vec3 {
  const rel = v3(target.x - from.x, target.y - from.y, target.z - from.z);
  const rv = v3(targetVel.x - fromVel.x, targetVel.y - fromVel.y, targetVel.z - fromVel.z);
  const a = dot(rv, rv) - roundSpeed * roundSpeed, b = 2 * dot(rel, rv), c = dot(rel, rel);
  const disc = b * b - 4 * a * c;
  let t = len(rel) / roundSpeed;
  if (disc >= 0 && Math.abs(a) > 1e-3) {
    const q = Math.sqrt(disc), t1 = (-b - q) / (2 * a), t2 = (-b + q) / (2 * a);
    const best = Math.min(t1 > 0 ? t1 : Infinity, t2 > 0 ? t2 : Infinity);
    if (best < Infinity) t = best;
  }
  return v3(target.x + rv.x * t, target.y + rv.y * t, target.z + rv.z * t);
}
