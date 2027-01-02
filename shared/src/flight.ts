/**
 * The flight model. One pure step function, run by the server for every jet and by the
 * browser to predict the player's own jet, so it must depend only on its arguments.
 *
 * Forces are expressed as accelerations: gravity, thrust, lift, side force and drag. On top
 * sits a fly-by-wire layer that turns stick input into angle of attack and roll rate, and
 * limits both, so the jet can be flown to its edge without departing.
 */
import { type Footing, type Rough, RUNOUT, WIRES, WIRE_LIMIT, ANGLE, DECK_ANGLE, footing, nearestCatapult, roughGround, standsAt, strokeLeft, toAngle, toShip } from './deck.ts';
import { turnGain } from './agility.ts';
import { BOOST, FUEL, NO_LIMIT, SLIPSTREAM, fuelUse } from './fuel.ts';
import { type JetSpec, isLarge } from './jets.ts';
import {
  type Quat, type Vec3, DEG, addScaled, clamp, dot, forward, len, norm, qAxis, qMul, qNorm, right, scale, smoothstep,
  unrotate, up, v3,
} from './math.ts';
import { SEA, gust } from './sea.ts';
import { stepRotor } from './rotorcraft.ts';
import { HELD_LIFT, extraAoa, nozzleGrip } from './vectoring.ts';
import { climbOrder, convert, poweredLift } from './vtol.ts';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const GRAVITY = 9.81;
/** Acceleration of a catapult stroke, engines included. */
export const CATAPULT_ACCEL = 50;
/** Seconds the landing gear takes to travel. */
export const GEAR_TIME = 3;
/** Fastest the nose rises after a launch, until the gear is up, rad/s. */
const LAUNCH_PITCH_RATE = 0.22;
/** Fastest descent the gear survives, m/s, on a flight deck, on a runway, and into the slope of open country. */
export const MAX_SINK = { deck: 9, runway: 7, grass: 15 };
/** Rise per metre that is a wall to a rolling jet, the speed at which hitting one wrecks it, and how sharply the ground must fall away for the wheels to leave it, m/s². */
const STEEP = 0.65, STEEP_SPEED = 18, HOP = 45;
/** What the jet is doing. `grid` is the run-up to a race, straight ahead at a steady speed. Anything but these two means it is standing on something. */
export const MODE = { air: 0, roll: 1, catapult: 2, stroke: 3, trap: 4, tow: 5, grid: 6 } as const;
export type Mode = (typeof MODE)[keyof typeof MODE];
/** Why a touchdown wrecked the jet. */
export type Mishap = 'gear' | 'sink' | 'attitude';
export const CEILING = 6000;

export interface FlightInput {
  /** -1..1. Positive pitch pulls the nose up, positive roll is right wing down, positive yaw is nose right. */
  pitch: number; roll: number; yaw: number;
  /** 0..1 is dry thrust. `burner` adds the afterburner. */
  throttle: number;
  burner: boolean;
  brake: boolean;
  /** Where the gear and hook levers are, true for down. The gear cannot come up while standing on it. */
  gear: boolean; hook: boolean;
  /** Fires the catapult. Stopped on a flight deck, asks the crew for a tow to the nearest one. */
  launch: boolean;
  /** Vertical flight, for jets that can hover. It changes what the sticks do, see vtol.ts. */
  hover: boolean;
  /** While hovering, how far to tip the nose up (1) or down (-1) without moving, to aim the gun. */
  tilt: number;
}
export const neutralInput = (): FlightInput => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0.8, burner: false, brake: false, gear: false, hook: false, launch: false, hover: false, tilt: 0 });

export interface FlightState {
  pos: Vec3; vel: Vec3; rot: Quat;
  /** Body rates in rad/s: x nose-up, y nose-right, z roll-right. */
  rates: Vec3;
  /** Spooled engine output, 0..1 dry and up to 2 with afterburner. */
  engine: number;
  mode: Mode;
  /** Landing gear, 0 up to 1 down and locked. */
  gear: number;
  hook: boolean;
  /** Doors and nozzle for vertical flight, 0 closed and straight back to 1 open and pointing down. */
  vtol: number;
  /** Arresting wire caught, 1 to 4 from the stern, or 0. */
  wire: number;
  /** 0 empty to 1 full, or NO_LIMIT where fuel does not count. */
  fuel: number;
  /** Afterburner reserve, 0 to 1, or NO_LIMIT where it never runs out. */
  boost: number;
  /** How deep in another jet's slipstream it is, 0 to 1. Only races have one, and the match works it out. */
  draft: number;
  /** Load factor and angle of attack from the last step, for the HUD and effects. */
  g: number; aoa: number;
}
export const newFlightState = (): FlightState => ({
  pos: v3(), vel: v3(0, 0, 200), rot: { x: 0, y: 0, z: 0, w: 1 }, rates: v3(), engine: 0.8, mode: MODE.air, gear: 0, hook: false, vtol: 0, wire: 0, fuel: NO_LIMIT, boost: NO_LIMIT, draft: 0, g: 1, aoa: 0,
});
export function copyFlight(o: FlightState, a: FlightState): FlightState {
  o.pos = { ...a.pos }; o.vel = { ...a.vel }; o.rot = { ...a.rot }; o.rates = { ...a.rates };
  o.engine = a.engine; o.mode = a.mode; o.gear = a.gear; o.hook = a.hook; o.vtol = a.vtol; o.wire = a.wire; o.fuel = a.fuel; o.boost = a.boost; o.draft = a.draft; o.g = a.g; o.aoa = a.aoa;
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

/** Highest G the wing can make at this airspeed. The flaps come down with the gear and add lift. */
export const availableG = (spec: JetSpec, speed: number, density: number, gear = 0): number =>
  density * (speed / spec.stallSpeed) ** 2 * (1 + 0.25 * gear);
/** Speeds to fly near the ground, m/s: raise the nose for takeoff, and hold on the way in to land. */
export const rotateSpeed = (spec: JetSpec): number => spec.stallSpeed;
export const approachSpeed = (spec: JetSpec): number => spec.stallSpeed * 1.15;

/** Forward push of the engine, m/s². `engine` is as in FlightState. */
export const thrustOf = (spec: JetSpec, engine: number, density: number): number =>
  (engine <= 1 ? spec.dryThrust * engine : spec.dryThrust + (spec.burnerThrust - spec.dryThrust) * (engine - 1)) * (0.35 + 0.65 * density);
/** Drag in m/s² with the air brake shut. `v2` is speed squared times density, `lift` the wings' pull in m/s². */
export const dragOf = (spec: JetSpec, v2: number, gear: number, lift: number): number => parasiticDrag(spec, v2, gear) + inducedDrag(spec, v2, lift);
const parasiticDrag = (spec: JetSpec, v2: number, gear: number): number => (spec.burnerThrust / (spec.topSpeed * spec.topSpeed)) * v2 * (1 + 1.8 * gear);
const inducedDrag = (spec: JetSpec, v2: number, lift: number): number => (spec.inducedDrag * lift * lift) / Math.max(2500, v2);
const headingOf = (q: Quat): number => { const f = forward(q); return Math.atan2(f.x, f.z); };
const pitchOf = (q: Quat): number => Math.asin(clamp(forward(q).y, -1, 1));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Orientation from heading, nose-up pitch and right-wing-up roll. */
const attitude = (heading: number, pitch: number, roll: number): Quat =>
  qNorm(qMul(qMul(qAxis(v3(0, 1, 0), heading), qAxis(v3(1, 0, 0), -pitch)), qAxis(v3(0, 0, 1), roll)));
const rollOf = (q: Quat): number => Math.asin(clamp(right(q).y / Math.max(0.2, Math.cos(pitchOf(q))), -1, 1));

/** Angle of attack that a stick position asks for, in radians. `holdG` is the lift that keeps the present path, `maxLiftG` the most the wings can make. */
export function askedAoa(spec: JetSpec, pitch: number, holdG: number, maxLiftG: number, grip: number): number {
  const wantG = pitch >= 0 ? holdG + (spec.maxG - holdG) * clamp(pitch, 0, 1) : holdG + (-3 - holdG) * clamp(-pitch, 0, 1);
  const ratio = clamp(wantG / Math.max(0.05, maxLiftG), -0.6, 1);
  // Inverse of the lift curve on its attached side, and what turning nozzles add.
  return spec.aoaMax * DEG * (Math.abs(ratio) <= 0.9 ? ratio / 1.125 : Math.sign(ratio) * (0.8 + (Math.abs(ratio) - 0.9) * 2)) + extraAoa(spec, grip, pitch);
}

/** Advance one tick. Returns why the jet was wrecked if this tick was a touchdown it could not survive. */
export function stepFlight(s: FlightState, input: FlightInput, spec: JetSpec, dt: number): Mishap | null {
  if (spec.helicopter) return stepRotor(s, input, spec, dt);
  const throttle = clamp(input.throttle, 0, 1);
  if (s.mode === MODE.grid) { s.engine += clamp((input.burner ? 2 : throttle) - s.engine, -1.6 * dt, 1.3 * dt); s.rates = v3(); s.gear = s.vtol = 0; s.g = 1; s.aoa = 0; addScaled(s.pos, s.vel, dt); return null; }
  const lifted = spec.hovers ? convert(s, input, spec, len(s.vel), dt) : 0, powered = lifted > 0 && s.mode === MODE.air ? poweredLift(s, input, spec, airDensity(s.pos.y)) : null;
  let engineTarget = s.mode === MODE.tow ? 0 : input.burner ? (isLarge(spec) ? 1 : 2) : throttle;
  if (s.fuel >= 0 && s.mode === MODE.air) { if (s.fuel === 0) engineTarget = Math.min(engineTarget, FUEL.reserve); s.fuel = Math.max(0, s.fuel - fuelUse(s.engine) * dt); }
  if (s.boost >= 0 && s.mode === MODE.air) {
    if (engineTarget > 1 && s.boost < (s.engine > 1 ? 1e-6 : BOOST.relight)) engineTarget = 1;
    s.boost = clamp(s.boost + (s.engine > 1 ? -(s.engine - 1) / (spec.boost?.burn ?? BOOST.burn) : 1 / (spec.boost?.refill ?? BOOST.refill)) * dt, 0, 1);
  }
  if (powered) engineTarget += (powered.engine - engineTarget) * lifted;
  else if (lifted > 0) engineTarget = liftingOff(s, input) ? 1 : 0.3; // Standing with the doors open, the throttle's lower half is idle
  s.engine += clamp(engineTarget - s.engine, -1.6 * dt, 1.3 * dt);

  s.hook = input.hook && !spec.hovers && !isLarge(spec);
  if (s.mode !== MODE.air) { s.gear = 1; stepGround(s, input, spec, dt); return null; }
  s.gear = clamp(s.gear + (input.gear ? dt : -dt) / GEAR_TIME, 0, 1);

  const speed = Math.max(1, len(s.vel));
  const density = airDensity(s.pos.y);
  const f = forward(s.rot), u = up(s.rot), r = right(s.rot);
  const vb = unrotate(s.rot, s.vel);
  const aoa = Math.atan2(-vb.y, Math.max(1, vb.z));
  const slip = Math.atan2(vb.x, Math.max(1, vb.z));
  const vHat = scale(s.vel, 1 / speed);

  // --- Aerodynamic forces -------------------------------------------------
  const aoaMax = spec.aoaMax * DEG;
  const maxLiftG = availableG(spec, speed, density, s.gear);
  const grip = nozzleGrip(spec, speed, density, s.engine, s.gear);
  const lifting = aoa > aoaMax ? Math.max(liftCurve(aoa, aoaMax), Math.min(1, HELD_LIFT * grip)) : liftCurve(aoa, aoaMax);
  const liftG = clamp(maxLiftG * lifting, -4, spec.maxG * 1.1);
  const liftDir = norm(addScaled({ ...u }, vHat, -dot(u, vHat)));
  const sideDir = norm(addScaled({ ...r }, vHat, -dot(r, vHat)));
  const v2 = speed * speed * density;
  const parasitic = parasiticDrag(spec, v2, s.gear) * (input.brake ? 3.4 : 1) * (1 - SLIPSTREAM * s.draft);
  const liftAcc = liftG * GRAVITY;
  const induced = inducedDrag(spec, v2, liftAcc);
  // Past the stall the whole airframe becomes an air brake.
  const separated = Math.max(0, Math.abs(aoa) / aoaMax - 1) * 0.0009 * v2;
  const sideAcc = clamp(-slip * 0.0016 * v2, -35, 35);

  const thrust = thrustOf(spec, s.engine, density);

  // The lift that holds the current flight path. Pulling beyond it bends the path more than the wings alone would, see agility.ts.
  const holdG = clamp(dot(liftDir, v3(0, 1, 0)) - (thrust * dot(f, liftDir)) / GRAVITY, -1, 1);
  const pathG = liftG + Math.max(0, liftG - holdG) * (turnGain(spec, speed, density, s.gear) - 1) * (1 - s.vtol);

  const acc = v3(0, -GRAVITY, 0);
  addScaled(acc, f, thrust);
  addScaled(acc, liftDir, pathG * GRAVITY);
  addScaled(acc, sideDir, sideAcc);
  addScaled(acc, vHat, -(parasitic + induced + separated));
  if (powered) addScaled(addScaled(acc, acc, -lifted), powered.acc, lifted);
  // Gusts shake a jet that is coming in to land. Clean and fast, it cuts through them.
  if (SEA.wind > 0 && s.gear > 0) addScaled(acc, gust(s.pos), s.gear * smoothstep(700, 350, s.pos.y) * (1 - 0.5 * lifted));
  addScaled(s.vel, acc, dt);
  addScaled(s.pos, s.vel, dt);

  // --- Fly-by-wire --------------------------------------------------------
  // Neutral stick asks for that same holding lift.
  const wantAoa = askedAoa(spec, input.pitch, holdG, maxLiftG, grip);
  const pathRate = ((pathG - holdG) * GRAVITY) / speed;
  // Turning nozzles steer the jet even when the air is too slow to.
  const authority = Math.max(clamp(speed / (spec.stallSpeed * 1.4), 0.25, 1), grip * 0.9);

  // Sideways only round nozzles help. Flat ones leave yaw to the rudders.
  const sideGrip = spec.yawNozzles ? grip : 0, sideAuthority = Math.max(clamp(speed / (spec.stallSpeed * 1.4), 0.25, 1), sideGrip * 0.9);

  let pitchRate = clamp((wantAoa - aoa) * 5.5 + pathRate, -1.4, 2 + 0.6 * grip) * authority;
  // Off a catapult the nose comes up gently instead of being thrown back. Slower than that is an approach, which needs quick corrections.
  if (s.gear > 0) pitchRate = Math.min(pitchRate, LAUNCH_PITCH_RATE + 2.4 * Math.max(1 - s.gear, 1 - smoothstep(1.17, 1.27, speed / approachSpeed(spec))));
  let rollRate = clamp(input.roll, -1, 1) * spec.rollRate * DEG * clamp(speed / 170, 0.35 + 0.3 * grip, 1);
  // Nose high, a roll goes around the flight path rather than the fuselage, or the jet would fly sideways.
  const high = spec.vectoring ? smoothstep(aoaMax * 0.8, aoaMax * 1.4, aoa) : 0, cone = rollRate * 0.55 * Math.sin(aoa) * high;
  rollRate += (rollRate * 0.55 * Math.cos(aoa) - rollRate) * high;
  const wantSlip = -clamp(input.yaw, -1, 1) * (7 + 11 * sideGrip) * DEG;
  // Gravity slides a banked jet sideways; follow the path so turns stay coordinated.
  const pathYaw = (dot(acc, sideDir)) / speed;
  let yawRate = clamp((slip - wantSlip) * 4 + pathYaw, -0.8 - 0.6 * sideGrip, 0.8 + 0.6 * sideGrip) * sideAuthority + cone;
  if (powered) { pitchRate += (powered.rates.x - pitchRate) * lifted; rollRate += (powered.rates.z - rollRate) * lifted; yawRate += (powered.rates.y - yawRate) * lifted; }

  const kp = 1 - Math.exp(-dt * 9), kr = 1 - Math.exp(-dt * 8), ky = 1 - Math.exp(-dt * 6);
  s.rates.x += (pitchRate - s.rates.x) * kp;
  s.rates.z += (rollRate - s.rates.z) * kr;
  s.rates.y += (yawRate - s.rates.y) * ky;

  // Nose-up is negative about +X and roll-right is negative about +Z in these axes.
  const h = dt / 2;
  s.rot = qNorm(qMul(s.rot, { x: -s.rates.x * h, y: s.rates.y * h, z: -s.rates.z * h, w: 1 }));

  if (s.pos.y > CEILING) { s.pos.y = CEILING; if (s.vel.y > 0) s.vel.y *= 0.9; }
  s.g = powered ? liftG + (1 + powered.acc.y / GRAVITY - liftG) * lifted : liftG; s.aoa = powered ? aoa * (1 - lifted) : aoa;
  return s.gear > 0 && s.pos.y < 80 ? touchdown(s, standsAt(spec)) : null;
}

/** Keep an aircraft that nobody sits in where it stands, up and down with the deck. */
export function moor(s: FlightState, spec: JetSpec): void {
  const on = footing(s.pos); if (!on) return; s.pos.y = on.height + standsAt(spec); s.vel = v3();
  if (SEA.rough > 0) { const heading = headingOf(s.rot), lie = slopes(on, heading); s.rot = attitude(heading, (spec.stance?.pitch ?? 0) * DEG + lie.pitch, lie.roll); }
}
/** Whether a jet standing with its doors open is being told to rise. */
const liftingOff = (s: FlightState, input: FlightInput): boolean => s.vtol >= 1 && input.hover && climbOrder(input.throttle) > 0 && (s.mode === MODE.roll || s.mode === MODE.catapult);

/** Put the wheels down if they have reached a runway, a deck or open country. */
function touchdown(s: FlightState, stands: number): Mishap | null {
  const on = footing(s.pos); if (!on) return touchGrass(s, stands);
  const deck = on.kind === 'deck', wheels = s.pos.y - stands - on.height;
  // A hanging hook reaches the wires a little before the wheels reach the deck.
  if (deck && wheels < 0.9 && wheels > -1.5 && s.vel.y <= on.rise && s.gear >= 1 && catchWire(s, on, s.vel)) { /* arrested below */ }
  else if (wheels > 0 || wheels < -1.5 || s.vel.y > on.rise) return null;
  if (s.gear < 1) return 'gear';
  if (on.rise - s.vel.y > (deck ? MAX_SINK.deck : MAX_SINK.runway)) return 'sink';
  if (Math.abs(rollOf(s.rot)) > 16 * DEG || up(s.rot).y < 0.5 || pitchOf(s.rot) < -6 * DEG) return 'attitude';
  if (s.mode === MODE.air) s.mode = MODE.roll;
  s.pos.y = on.height + stands; s.vel.y = 0;
  return null;
}

/** Put the wheels down in open country. Too steep, or without the wheels out, it is a crash like any other. */
function touchGrass(s: FlightState, stands: number): Mishap | null {
  const g = roughGround(s.pos); if (!g || s.gear < 1 || Math.hypot(g.dx, g.dz) > STEEP) return null;
  const wheels = s.pos.y - stands - g.height, sink = s.vel.x * g.dx + s.vel.z * g.dz - s.vel.y;
  // Ground that falls away faster than the jet lets the wheels hang, unless they are already in it.
  if (wheels > 0 || wheels < -2.5 || (sink < 0 && wheels > -0.2)) return null;
  if (sink > MAX_SINK.grass) return 'sink';
  const lie = slopes(g, headingOf(s.rot));
  if (Math.abs(rollOf(s.rot) - lie.roll) > 25 * DEG || up(s.rot).y < 0.5 || pitchOf(s.rot) - lie.pitch < -20 * DEG) return 'attitude';
  s.mode = MODE.roll; s.pos.y = g.height + stands; s.vel.y += sink;
  return null;
}
const LEVEL = { pitch: 0, roll: 0 };
/** How a jet facing `heading` lies on sloping ground. */
function slopes(g: Pick<Rough, 'dx' | 'dz'>, heading: number): { pitch: number; roll: number } {
  const sin = Math.sin(heading), cos = Math.cos(heading), pitch = Math.atan(g.dx * sin + g.dz * cos);
  return { pitch, roll: Math.atan((g.dx * cos - g.dz * sin) * Math.cos(pitch)) };
}

/** Catch an arresting wire if the lowered hook crosses one during this tick. */
function catchWire(s: FlightState, on: Footing, vel: Vec3): boolean {
  const speed = len(vel); if (!s.hook || !on.carrier || speed < 20 || speed > WIRE_LIMIT) return false;
  const p = toAngle(toShip(on.carrier, s.pos)), step = DT * unrotate(qAxis(v3(0, 1, 0), on.carrier.heading + DECK_ANGLE), vel).z;
  // The hook trails about 8 m behind the middle of the jet.
  const hook = p.z - 8; if (step <= 0 || Math.abs(p.x) > ANGLE.halfWidth) return false;
  const i = WIRES.findIndex((w) => hook >= w && hook - step < w); if (i < 0) return false;
  s.wire = i + 1; s.mode = MODE.trap; return true;
}

/** Wheels on something solid: rolling, waiting on or riding a catapult, stopping on a wire, or being towed. */
function stepGround(s: FlightState, input: FlightInput, spec: JetSpec, dt: number): void {
  const on = footing(s.pos), grass = on ? null : roughGround(s.pos), stands = standsAt(spec); s.rates = v3(); s.aoa = 0; s.g = 1;
  // Over an edge, into the water, or at speed into a hillside.
  if (!on && (!grass || s.pos.y - stands - grass.height > 1.5 || (Math.hypot(grass.dx, grass.dz) > STEEP && s.vel.x * grass.dx + s.vel.z * grass.dz > STEEP * STEEP_SPEED))) { s.mode = MODE.air; s.wire = 0; return; }
  const c = on?.carrier ?? null; let heading = headingOf(s.rot), pitch = pitchOf(s.rot), roll = rollOf(s.rot);
  if (grass) {
    const along = s.vel.x * grass.dx + s.vel.z * grass.dz;
    if (s.vel.y - along > HOP * dt) { s.mode = MODE.air; s.wire = 0; addScaled(s.pos, s.vel, dt); return; }
  }
  s.pos.y = (on ?? grass!).height + stands;
  // A deck in a rough sea tilts whatever stands on it.
  const lie = grass ? slopes(grass, heading) : on!.dx || on!.dz ? slopes(on!, heading) : LEVEL;

  if (liftingOff(s, input) && s.engine >= 0.9 && len(s.vel) < 3) { s.mode = MODE.air; s.wire = 0; s.vel.y = Math.max(0, on?.rise ?? 0) + 0.4; addScaled(s.pos, s.vel, dt); return; }
  if (s.mode === MODE.catapult) {
    s.vel = v3(); if (c && SEA.rough > 0) s.rot = attitude(heading, lie.pitch, lie.roll); if (input.launch && s.engine >= 0.95 && !s.vtol && !isLarge(spec)) s.mode = MODE.stroke;
    return;
  }
  if (s.mode === MODE.stroke && c) {
    const f = forward(qAxis(v3(0, 1, 0), heading)); if (SEA.rough > 0) s.rot = attitude(heading, lie.pitch, lie.roll); s.vel = scale(f, dot(s.vel, f) + CATAPULT_ACCEL * dt); addScaled(s.pos, s.vel, dt); s.g = 1;
    if (strokeLeft(c, s.pos) <= 0) { s.mode = MODE.air; s.vel.y = 7; } // A hop off the bow, so the jet clears the deck edge.
    return;
  }
  if (s.mode === MODE.tow && c) {
    const { pos: to, heading: face } = nearestCatapult(c, s.pos), d = v3(to.x - s.pos.x, 0, to.z - s.pos.z), far = len(d), turn = wrap(face - heading), left = Math.max(far / 8, Math.abs(turn) / 0.9);
    if (left <= dt) { s.pos = { ...to, y: s.pos.y }; s.rot = attitude(face, 0, 0); s.vel = v3(); s.mode = MODE.catapult; return; }
    s.vel = scale(d, 1 / left); addScaled(s.pos, s.vel, dt); s.rot = attitude(heading + (turn * dt) / left, lie.pitch, lie.roll); return;
  }

  // --- Rolling ------------------------------------------------------------
  const flat = qAxis(v3(0, 1, 0), heading), f = forward(flat), r = right(flat), density = airDensity(s.pos.y);
  let v = dot(s.vel, f), slide = dot(s.vel, r); const speed = Math.max(1, Math.abs(v));
  if (s.mode === MODE.roll && on?.kind === 'deck' && catchWire(s, on, s.vel)) v = Math.max(v, 1);
  const settle = 1 - Math.exp(-dt * 3);
  roll += (lie.roll - roll) * (1 - Math.exp(-dt * 7)); pitch -= lie.pitch; // From here on the nose is measured from the ground.

  if (s.mode === MODE.trap && c) {
    const p = toAngle(toShip(c, s.pos)), room = Math.max(1, RUNOUT - (p.z - 8 - WIRES[s.wire - 1]));
    v = Math.max(0, v - Math.min(60, (v * v) / (2 * room) + 1) * dt); slide *= Math.exp(-dt * 6);
    // The wire pulls the jet back toward the middle and straightens it.
    heading += wrap(c.heading + DECK_ANGLE - heading) * settle * 0.6; pitch -= pitch * settle;
    s.rot = attitude(heading, pitch + lie.pitch, roll); s.vel = addScaled(scale(f, v), r, slide); addScaled(s.pos, s.vel, dt);
    if (v < 0.5) {
      s.vel = v3(); if (input.launch) { s.mode = MODE.tow; s.wire = 0; }
      else if (s.engine < 0.15) { s.mode = MODE.roll; s.wire = 0; } // Held by the wire until the throttle is back.
    }
    return;
  }
  if (c && input.launch && speed < 3 && !isLarge(spec)) { s.mode = MODE.tow; return; }

  // Lift takes weight off the wheels as speed builds.
  const aoa = Math.max(0, pitch), liftG = Math.min(spec.maxG, availableG(spec, speed, density, 1) * liftCurve(aoa, spec.aoaMax * DEG));
  const opening = !!spec.hovers && (input.hover || s.vtol > 0), thrust = opening ? 0 : thrustOf(spec, s.engine, density), rise = liftG * GRAVITY * Math.cos(pitch) + thrust * Math.sin(pitch) - GRAVITY, weight = clamp(-rise / GRAVITY, 0, 1);
  const v2 = speed * speed * density, drag = (spec.burnerThrust / spec.topSpeed ** 2) * v2 * 2.8 * (input.brake ? 2.2 : 1) + liftG * GRAVITY * Math.tan(aoa);
  const soft = on?.kind === 'field' || !!grass, grip = (grass ? 3 : soft ? 2.2 : 0.25) + (input.brake || opening ? (soft ? 4 : 8.5) : 0), push = thrust * Math.cos(pitch), hold = grip * weight * dt;
  v += (push - drag * Math.sign(v) - GRAVITY * Math.sin(lie.pitch)) * dt; v = Math.abs(v) <= hold ? 0 : v - Math.sign(v) * hold;
  slide *= Math.exp(-dt * 6 * Math.max(0.3, weight));

  // Nose wheel at walking pace, rudder at speed. Limited so the jet cannot tip over.
  const steer = clamp(input.yaw + input.roll, -1, 1), turnRate = steer * Math.min(0.7, Math.abs(v) / 7, 6 / speed) * Math.sign(v);
  heading += turnRate * dt;
  const lift = smoothstep(0.75, 0.92, speed / rotateSpeed(spec)), rest = (spec.stance?.pitch ?? 0) * DEG, want = rest + Math.max(0, input.pitch) * (15 * DEG - rest) * lift;
  // Uneven ground tips the jet much faster than its pilot can.
  pitch += clamp(want - pitch, (grass ? -1.5 : -0.22) * dt, (grass && pitch < 0 ? 1.5 : 0.3) * dt);
  s.rot = attitude(heading, pitch + lie.pitch, roll); s.vel = addScaled(scale(f, v), r, slide); s.rates.y = turnRate;
  if (grass) s.vel.y = s.vel.x * grass.dx + s.vel.z * grass.dz;
  if (rise > 0 && lift > 0) { s.mode = MODE.air; s.vel.y += rise * dt; s.g = liftG; s.aoa = aoa; }
  addScaled(s.pos, s.vel, dt);
}

/**
 * Stick and lever positions that take a jet from its launch point into a climb with the gear up.
 * Flown by the bots, and by players who choose automatic takeoff.
 */
export function takeoffInput(s: FlightState, spec: JetSpec): FlightInput {
  const f = forward(s.rot), speed = len(s.vel), i = { ...neutralInput(), throttle: 1, burner: true, gear: true, launch: s.mode === MODE.catapult };
  if (s.mode === MODE.roll) i.pitch = speed > rotateSpeed(spec) ? 0.8 : 0;
  if (s.mode === MODE.air) { Object.assign(i, steerToward({ ...s, gear: 0 }, v3(f.x, 0.2 * Math.hypot(f.x, f.z), f.z))); i.gear = s.vel.y < 2; }
  return i;
}
/** Whether a takeoff is over and normal flying can begin. */
export const climbingAway = (s: FlightState, spec?: JetSpec): boolean => s.mode === MODE.air && s.gear === 0 && len(s.vel) > Math.min(130, (spec?.topSpeed ?? Infinity) * 0.6);

/**
 * Autopilot used by mouse aiming and by the bots: stick input that brings the nose onto `dir`.
 * Rolls to put the target above the canopy, then pulls; levels the wings when nearly there.
 */
export function steerToward(s: FlightState, dir: Vec3, aggression = 1): { pitch: number; roll: number; yaw: number } {
  const d = unrotate(s.rot, norm(dir));
  // On the ground there is only the nose wheel and raising the nose.
  if (s.mode !== MODE.air) return { pitch: clamp(Math.asin(clamp(norm(dir).y, -1, 1)) * 5, 0, 1), roll: 0, yaw: clamp(Math.atan2(d.x, d.z) * 3, -1, 1) };
  const off = Math.acos(clamp(d.z, -1, 1));
  const worldUp = unrotate(s.rot, v3(0, 1, 0));
  const levelRoll = Math.atan2(worldUp.x, worldUp.y);
  if (s.gear > 0.5) {
    // Gear down means landing: gentle banks, and steer where the jet is going rather than where its raised nose points.
    const want = norm(dir), path = norm(s.vel), turn = wrap(Math.atan2(want.x, want.z) - Math.atan2(path.x, path.z));
    const climb = Math.asin(clamp(want.y, -1, 1)) - Math.asin(clamp(path.y, -1, 1)), bank = clamp(turn * 2.6, -0.7, 0.7);
    return {
      pitch: clamp(climb * 2.4 + (1 / Math.max(0.6, worldUp.y) - worldUp.y) * 0.1, -0.5, 0.6),
      roll: clamp((levelRoll + bank) * 1.5 - s.rates.z * 0.16, -1, 1), yaw: clamp(turn * 1.5, -0.4, 0.4),
    };
  }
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
