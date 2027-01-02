/**
 * How a helicopter answers its pilot. The rotor only pushes along its own axis, so the pilot tilts the whole aircraft to
 * go anywhere: nose down for forward, over to a side to turn. The sticks ask for turning rates and nothing brings the nose
 * back by itself, and leaning costs height until the pilot adds lift. Computer crews use `fly` in `helicopters.ts` instead.
 *
 * Like the rest of the flight model it depends only on its arguments, since the browser runs it ahead of the match.
 */
import { footing, roughGround } from './deck.ts';
import { CEILING, type FlightInput, type FlightState, GEAR_TIME, GRAVITY, MODE, type Mishap } from './flight.ts';
import type { HeliId, JetId, JetSpec } from './jets.ts';
import { DEG, type Vec3, addScaled, angleBetween, clamp, cross, dot, forward, len, norm, qAxis, qMul, qNorm, right, scale, smoothstep, turnToward, unrotate, up, v3 } from './math.ts';

export interface Handling {
  /** Quickest pitch, roll and turn on the spot, rad/s. */
  pitch: number; roll: number; yaw: number;
  /** Metres from the middle of the model down to the bottom of its wheels. */
  stand: number;
  /** The wheels fold away. Without them out it cannot land. */
  retracts?: boolean;
}
export const HANDLING: Record<HeliId, Handling> = {
  apache: { pitch: 1.25, roll: 1.95, yaw: 1.25, stand: 1.84 },
  // Two rotors turning against each other need no tail rotor, so it spins on the spot much faster.
  alligator: { pitch: 1.1, roll: 1.7, yaw: 1.85, stand: 1.47 },
  // Its fan sits inside the tail and turns it quicker than an open tail rotor.
  comanche: { pitch: 1.3, roll: 2.1, yaw: 1.5, stand: 1.4, retracts: true },
};
export const handling = (id: JetId): Handling => HANDLING[id as HeliId];

export const ROTOR = {
  /** Lift the lever adds and takes away, compared with the weight. */
  more: 0.7, less: 0.65,
  /** Drag up and down, sideways and forward, each per second, and the part that grows with speed. */
  rise: 0.36, side: 0.2, ahead: 0.035, fast: 0.0013,
  /** The air gets too thin between these heights, in metres. */
  thin: [1500, 2300] as const,
  /** What a landing survives: m/s down, m/s over the ground, and how far it may lean. */
  sink: 7, slide: 14, lean: 22 * DEG,
  /** Steepest ground it can stand on. */
  slope: 28 * DEG,
};

/** What the lift lever asks for, -1..1. Its middle holds the height of a level helicopter. */
export const lever = (throttle: number): number => { const t = clamp(throttle * 2 - 1, -1, 1); return Math.abs(t) < 0.04 ? 0 : t; };
/** Bank to the right and nose up, in radians. */
export const bankOf = (s: Pick<FlightState, 'rot'>): number => Math.atan2(-right(s.rot).y, up(s.rot).y);
export const noseOf = (s: Pick<FlightState, 'rot'>): number => Math.asin(clamp(forward(s.rot).y, -1, 1));

/** What is below that can be stood on: its height and which way is up on it. Null over water. */
function floorAt(p: Vec3): { height: number; normal: Vec3; /** A deck in a rough sea goes up and down. */ rise: number } | null {
  const on = footing(p); if (on) return { height: on.height, normal: on.dx || on.dz ? norm(v3(-on.dx, 1, -on.dz)) : v3(0, 1, 0), rise: on.rise };
  const g = roughGround(p); return g && { height: g.height, normal: norm(v3(-g.dx, 1, -g.dz)), rise: 0 };
}

/** Advance one tick. Returns why it was wrecked if it touched the ground in a way it could not survive. */
export function stepRotor(s: FlightState, input: FlightInput, spec: JetSpec, dt: number): Mishap | null {
  const h = handling(spec.id), lift = lever(input.throttle), floor = floorAt(s.pos), high = floor ? s.pos.y - h.stand - floor.height : Infinity;
  s.hook = false; s.wire = s.vtol = s.aoa = 0; s.gear = h.retracts ? clamp(s.gear + (input.gear || s.mode !== MODE.air ? dt : -dt) / GEAR_TIME, 0, 1) : 0;
  s.engine += clamp((s.mode === MODE.air ? 0.55 + lift * 0.3 : lift > 0 ? 0.6 : 0.35) - s.engine, -0.8 * dt, 0.8 * dt);
  if (s.mode !== MODE.air) return stand(s, lift, floor, h, dt);

  const f = forward(s.rot), u = up(s.rot), flat = Math.hypot(f.x, f.z), sin = flat > 0.05 ? f.x / flat : 0, cos = flat > 0.05 ? f.z / flat : 1;
  const ahead = s.vel.x * sin + s.vel.z * cos, side = s.vel.x * cos - s.vel.z * sin, thin = 1 - 0.6 * smoothstep(ROTOR.thin[0], ROTOR.thin[1], s.pos.y);
  const push = GRAVITY * thin * (1 + lift * (lift > 0 ? ROTOR.more : ROTOR.less)), k = 82 / spec.topSpeed;
  const dragAhead = ahead * (ROTOR.ahead + ROTOR.fast * Math.abs(ahead)) * k, dragSide = side * (ROTOR.side + ROTOR.fast * Math.abs(side));
  const acc = v3(u.x * push - sin * dragAhead - cos * dragSide, u.y * push - GRAVITY - s.vel.y * ROTOR.rise, u.z * push - cos * dragAhead + sin * dragSide);
  // Close to the ground the rotor stands on its own wash, which softens a level landing.
  if (high < 12 && high > -1 && u.y > 0.85 && Math.hypot(s.vel.x, s.vel.z) < 20) { const most = -(1.2 + Math.max(0, high) * 0.7); if (s.vel.y < most) acc.y += Math.min(18, (most - s.vel.y) * 5); }
  addScaled(s.vel, acc, dt); addScaled(s.pos, s.vel, dt); s.g = push / GRAVITY;

  // Turning. At speed the tail swings the nose into the wind, so a bank becomes a turn.
  const roll = clamp(input.roll, -1, 1), bank = bankOf(s), swing = clamp(Math.atan2(side, Math.max(8, ahead)), -0.8, 0.8) * 1.3 * smoothstep(8, 35, ahead), about = unrotate(s.rot, v3(0, 1, 0));
  const want = v3(
    clamp(input.pitch, -1, 1) * h.pitch - swing * about.x,
    clamp(input.yaw, -1, 1) * h.yaw * (1 - 0.45 * smoothstep(20, 70, ahead)) + swing * about.y,
    // Left alone, a small bank slowly comes level. The nose stays where it is put.
    roll * h.roll - swing * about.z - (Math.abs(roll) < 0.05 && Math.abs(bank) < 1.2 ? bank * 0.35 : 0),
  );
  const ease = 1 - Math.exp(-dt * 6); s.rates.x += (want.x - s.rates.x) * ease; s.rates.y += (want.y - s.rates.y) * ease; s.rates.z += (want.z - s.rates.z) * ease;
  const half = dt / 2; s.rot = qNorm(qMul(s.rot, { x: -s.rates.x * half, y: s.rates.y * half, z: -s.rates.z * half, w: 1 }));
  if (s.pos.y > CEILING) { s.pos.y = CEILING; s.vel.y = Math.min(0, s.vel.y); }
  return touch(s, h);
}

/** Put the wheels down if they have reached a runway, a deck or open country. */
function touch(s: FlightState, h: Handling): Mishap | null {
  const on = floorAt(s.pos); if (!on) return null; const high = s.pos.y - h.stand - on.height, n = on.normal, into = on.rise * n.y - dot(s.vel, n);
  if (high > 0 || high < -3 || into < 0) return null;
  if (h.retracts && s.gear < 1) return 'gear';
  if (into > ROTOR.sink || Math.hypot(s.vel.x, s.vel.z) > ROTOR.slide) return 'sink';
  if (angleBetween(up(s.rot), n) > ROTOR.lean || n.y < Math.cos(ROTOR.slope)) return 'attitude';
  s.mode = MODE.roll; s.pos.y = on.height + h.stand; addScaled(s.vel, n, into); s.rates = v3(); return null;
}

/** Standing on its wheels until the pilot asks for lift. */
function stand(s: FlightState, lift: number, on: ReturnType<typeof floorAt>, h: Handling, dt: number): null {
  s.g = 1; s.rates = v3(); if (!on || s.pos.y - h.stand - on.height > 1.5) { s.mode = MODE.air; return null; }
  if (lift > 0.05 && s.engine > 0.5) { s.mode = MODE.air; s.vel.y = Math.max(s.vel.y, on.rise, 0) + 0.5; addScaled(s.pos, s.vel, dt); return null; }
  const slow = Math.exp(-dt * 5); s.vel = Math.hypot(s.vel.x, s.vel.z) < 0.15 ? v3() : v3(s.vel.x * slow, 0, s.vel.z * slow); addScaled(s.pos, s.vel, dt);
  s.pos.y = (floorAt(s.pos) ?? on).height + h.stand;
  const now = up(s.rot), axis = cross(now, on.normal), size = len(axis); if (size > 1e-4) { const a = angleBetween(now, turnToward(now, on.normal, dt * 0.6)); s.rot = qNorm(qMul(qAxis(scale(axis, 1 / size), a), s.rot)); }
  return null;
}

/**
 * Stick and lever for pilots who want help, and for one who has let go: the sticks set how far it leans instead of how fast it
 * turns, and in the middle it brakes to a hover. `lift` is what the pilot asks of the lever, -1..1. Without any it holds its height.
 */
export function steadyRotor(s: FlightState, id: JetId, stick: { pitch: number; roll: number }, lift = 0): { pitch: number; roll: number; throttle: number } {
  const h = handling(id), f = forward(s.rot), flat = Math.max(0.2, Math.hypot(f.x, f.z)), ahead = (s.vel.x * f.x + s.vel.z * f.z) / flat, side = (s.vel.x * f.z - s.vel.z * f.x) / flat;
  const nose = Math.abs(stick.pitch) > 0.04 ? stick.pitch * 0.62 : clamp(ahead * 0.035, -0.3, 0.38), bank = Math.abs(stick.roll) > 0.04 ? stick.roll * 0.75 : clamp(-side * 0.04, -0.35, 0.35);
  const need = 1 / Math.max(0.6, up(s.rot).y) - 1 - s.vel.y * 0.12, level = need / (need > 0 ? ROTOR.more : ROTOR.less);
  return { pitch: clamp(((nose - noseOf(s)) * 3) / h.pitch, -1, 1), roll: clamp(((bank - bankOf(s)) * 3.5) / h.roll, -1, 1), throttle: clamp(0.5 + (Math.abs(lift) > 0.05 ? lift : level) / 2, 0, 1) };
}
