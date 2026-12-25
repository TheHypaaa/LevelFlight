/** How a player's jet chases the aim circle. Bots keep the calmer `steerToward`, so that they are no harder to fight. */
import {
  turnGain, type FlightState, GRAVITY, type JetSpec, MODE, type Vec3, add, airDensity, askedAoa, availableG, clamp, dot, forward, len, nozzleGrip, norm, right, scale, smoothstep, steerToward, sub, thrustOf, unrotate, up, v3,
} from '@levelflight/shared';

/** How fast the nose closes on the circle: turn rate asked for, per radian still to go. */
const CLOSING = 3;
/** Radians off the circle between which the bank goes from following the flight path to following the nose. */
const NEAR = 0.03, FAR = 0.2;
/** Mostly downward corrections under this many g are pushed, not rolled over and pulled. */
const PUSH = 3;

/**
 * Stick input that brings the nose onto `dir`. It works out which way and how hard the wings have to pull to turn the
 * flight path that fast, gravity included, and rolls the lift that way. So a small correction gets a real, short bank.
 */
export function chase(s: FlightState, dir: Vec3, spec: JetSpec): { pitch: number; roll: number; yaw: number } {
  if (s.mode !== MODE.air || s.gear > 0.5 || s.vtol > 0) return steerToward(s, dir);
  const aim = norm(dir), nose = forward(s.rot), u = up(s.rot), r = right(s.rot), d = unrotate(s.rot, aim), off = Math.acos(clamp(d.z, -1, 1)), speed = Math.max(60, len(s.vel)), density = airDensity(s.pos.y), gain = turnGain(spec, speed, density, s.gear);
  const across = sub(aim, scale(nose, d.z)), side = len(across), most = Math.min(spec.maxG, availableG(spec, speed, density)) * GRAVITY * gain;
  const reach = Math.min(off * CLOSING * speed, most * 3);
  const turn = side > 1e-5 ? scale(across, reach / side) : v3(), pull = add(turn, v3(0, GRAVITY, 0)), y = dot(pull, u);
  // The rudder swings the nose over before the path has turned. Banking by the nose alone would rock the wings, so close in it is the path that counts.
  const near = 1 - clamp((off - NEAR) / (FAR - NEAR), 0, 1), path = dot(sub(aim, norm(s.vel)), r) * CLOSING * speed, x = GRAVITY * r.y + dot(turn, r) * (1 - near) + path * near;
  let bank = Math.atan2(x, y); const weight = clamp(Math.hypot(x, y) / (GRAVITY * 0.4), 0, 1); // Straight up or down there is no level to roll to
  if (y < 0 && y > -PUSH * GRAVITY && Math.abs(x) < -y * 1.2) bank = Math.atan2(-x, -y);
  const roll = clamp((bank - s.rates.z * 0.25) * weight, -1, 1);
  // Turn the pull into stick: the flight computer adds stick to the lift that holds the present path.
  const hold = clamp(u.y - (thrustOf(spec, s.engine, density) * Math.max(0, Math.sin(s.aoa))) / GRAVITY, -1, 1), asked = y / GRAVITY, want = asked > hold ? hold + (asked - hold) / gain : asked;
  let pitch = want >= hold ? (want - hold) / (spec.maxG - hold) : (want - hold) / (hold + 3);
  // Turning nozzles can point the nose where the path does not go yet, so pull as hard as it takes to keep it on the circle.
  const grip = nozzleGrip(spec, speed, density, s.engine, s.gear);
  if (grip > 0 && d.z > 0 && y > 0) {
    const need = s.aoa + Math.atan2(d.y, d.z), able = availableG(spec, speed, density); let low = 0, high = 1;
    for (let i = 0; i < 8; i++) { const mid = (low + high) / 2; if (askedAoa(spec, mid, hold, able, grip) < need) low = mid; else high = mid; }
    pitch += Math.max(0, high - pitch) * smoothstep(0.1, 0.45, high) * Math.min(1, grip * 2) * clamp(1.25 - Math.abs(bank) / 1.1, 0, 1);
  }
  const yaw = clamp(Math.atan2(d.x, Math.max(0.05, d.z)) * 12 - s.rates.y * 0.8, -1, 1) * (off < 0.35 ? 1 : 0.2);
  return { pitch: clamp(pitch, -1, 1), roll, yaw };
}

/** How fast the flight path closes on the circle in formation, per second. */
const SETTLE = 1.6;
/**
 * Stick input for flying close behind a tanker: the circle says where the jet goes, not where its nose points, and the
 * banks stay gentle. `rate` is how fast the tanker itself turns to the right, in rad/s, which the jet follows by itself.
 */
export function formate(s: FlightState, dir: Vec3, spec: JetSpec, rate = 0): { pitch: number; roll: number; yaw: number } {
  const want = norm(dir), path = norm(s.vel), speed = Math.max(60, len(s.vel)), level = unrotate(s.rot, v3(0, 1, 0)), over = Math.atan2(want.x, want.z) - Math.atan2(path.x, path.z), turn = Math.atan2(Math.sin(over), Math.cos(over));
  const side = (turn * SETTLE + rate) * speed, bank = clamp(Math.atan2(side, GRAVITY), -1.05, 1.05), climb = clamp((Math.asin(clamp(want.y, -1, 1)) - Math.asin(clamp(path.y, -1, 1))) * SETTLE * speed, -7, 9);
  const hold = clamp(up(s.rot).y - (thrustOf(spec, s.engine, airDensity(s.pos.y)) * Math.max(0, Math.sin(s.aoa))) / GRAVITY, -1, 1), pull = (GRAVITY + climb) / GRAVITY / Math.max(0.6, level.y);
  return { pitch: clamp(pull >= hold ? (pull - hold) / (spec.maxG - hold) : (pull - hold) / (hold + 3), -0.5, 0.6), roll: clamp((Math.atan2(level.x, level.y) + bank) * 2.2 - s.rates.z * 0.25, -1, 1), yaw: 0 };
}
