/**
 * Everywhere wheels can touch: runways, flight decks, catapults, arresting wires and the glide
 * paths that lead to them. Pure lookups, so the flight model can use them on both sides of the wire.
 */
import { type Quat, type Vec3, DEG, addScaled, clamp, forward, len, qAxis, rotate, unrotate, v3 } from './math.ts';
import { CARRIERS, type Carrier, DECK_HEIGHT, type Team } from './map.ts';
import { AIRFIELDS, RUNWAY_LENGTH, perMap } from './terrain.ts';

/** From the jet's origin down to the bottom of its wheels. */
export const GEAR_HEIGHT = 1.98;
export const RUNWAY_WIDTH = 62;

/** Deck edge at stations along the ship: z, port (left), starboard. */
export const DECK_OUTLINE: [number, number, number][] = [[-163, -24, 24], [-140, -33, 28], [-90, -38, 35], [-20, -38, 38], [30, -37, 38], [55, -30, 37], [95, -24, 27], [140, -19, 20], [166, -13, 13]];
/** Catapult tracks in deck axes. The jet waits at `z` and is let go at `end`. */
export const CATAPULTS = [{ x: -9, z: -20, end: 150 }, { x: 11, z: 20, end: 150 }];
/** Centre line of the angled landing deck, from the stern to where it leaves the port side. */
export const ANGLE = { from: { x: -12.5, z: -158 }, to: { x: -33.5, z: 40 }, halfWidth: 11.5 };
export const DECK_ANGLE = Math.atan2(ANGLE.to.x - ANGLE.from.x, ANGLE.to.z - ANGLE.from.z);
/** Arresting wires: distance along the angled centre line from its stern end. */
export const WIRES = [40, 53, 66, 79];
/** Metres a wire pays out before the jet stops. */
export const RUNOUT = 88;
/** A hook moving faster than this tears past the wires. */
export const WIRE_LIMIT = 112;
export const GLIDE_SLOPE = 3.5 * DEG;

const yaw = (h: number): Quat => qAxis(v3(0, 1, 0), h);
export const toShip = (c: Carrier, p: Vec3): Vec3 => unrotate(yaw(c.heading), v3(p.x - c.x, p.y - DECK_HEIGHT, p.z - c.z));
export const fromShip = (c: Carrier, p: Vec3): Vec3 => { const r = rotate(yaw(c.heading), p); return v3(r.x + c.x, r.y + DECK_HEIGHT, r.z + c.z); };
/** Deck axes to landing-deck axes: x across, z along from the stern end of the angled centre line. */
export const toAngle = (p: Vec3): Vec3 => unrotate(yaw(DECK_ANGLE), v3(p.x - ANGLE.from.x, p.y, p.z - ANGLE.from.z));
export const fromAngle = (p: Vec3): Vec3 => { const r = rotate(yaw(DECK_ANGLE), p); return v3(r.x + ANGLE.from.x, r.y, r.z + ANGLE.from.z); };

/** Whether a point in deck axes is above the flight deck, grown by `pad` metres. */
export function overDeck(l: Vec3, pad = 0): boolean {
  const o = DECK_OUTLINE, last = o.length - 1;
  if (l.z < o[0][0] - pad || l.z > o[last][0] + pad) return false;
  const z = clamp(l.z, o[0][0], o[last][0]); let i = 0; while (i < last - 1 && z > o[i + 1][0]) i++;
  const [z0, l0, r0] = o[i], [z1, l1, r1] = o[i + 1], t = (z - z0) / (z1 - z0);
  return l.x > l0 + (l1 - l0) * t - pad && l.x < r0 + (r1 - r0) * t + pad;
}

export interface Footing { kind: 'deck' | 'runway' | 'field'; height: number; team: Team; carrier: Carrier | null }
/** The landable surface under a point, if there is one. */
export function footing(p: Vec3): Footing | null {
  for (const c of CARRIERS) {
    if (Math.abs(p.x - c.x) > 180 || Math.abs(p.z - c.z) > 180) continue;
    if (overDeck(toShip(c, p))) return { kind: 'deck', height: DECK_HEIGHT, team: c.team, carrier: c };
  }
  for (const a of AIRFIELDS) {
    if (Math.abs(p.x - a.x) > 900 || Math.abs(p.z - a.z) > 900) continue;
    const l = unrotate(yaw(a.heading), v3(p.x - a.x, 0, p.z - a.z)), x = Math.abs(l.x), z = Math.abs(l.z);
    if (x > 345 || z > 845) continue;
    return x < RUNWAY_WIDTH / 2 && z < RUNWAY_LENGTH / 2
      ? { kind: 'runway', height: a.elevation + 0.35, team: a.team, carrier: null } : { kind: 'field', height: a.elevation + 0.22, team: a.team, carrier: null };
  }
  return null;
}

/** The catapult closest to a point on a carrier, as the jet's waiting position. */
export function nearestCatapult(c: Carrier, p: Vec3): Vec3 {
  const l = toShip(c, p), d = (k: { x: number; z: number }) => Math.hypot(k.x - l.x, k.z - l.z), best = CATAPULTS.reduce((a, b) => (d(b) < d(a) ? b : a));
  return fromShip(c, v3(best.x, GEAR_HEIGHT, best.z));
}

/** A way in to land: aim point on the ground and the direction of travel. */
export interface Approach { kind: 'carrier' | 'airfield'; team: Team; aim: Vec3; heading: number }
export let APPROACHES: Approach[];
perMap((): Approach[] => [
  // Wheels down here put the hook, which trails behind, on the second or third wire.
  ...CARRIERS.map((c): Approach => ({ kind: 'carrier', team: c.team, aim: fromShip(c, fromAngle(v3(0, 0, WIRES[2] + 5))), heading: c.heading + DECK_ANGLE })),
  ...AIRFIELDS.flatMap((a) => [0, Math.PI].map((turn): Approach => {
    const heading = a.heading + turn, aim = addScaled(v3(a.x, a.elevation + 0.35, a.z), forward(yaw(heading)), -RUNWAY_LENGTH / 2 + 230);
    return { kind: 'airfield', team: a.team, aim, heading };
  })),
], (v) => { APPROACHES = v; });
export interface Guide {
  /** Metres left to the aim point, negative once past it. */
  left: number;
  /** Metres right of the centre line and above the glide path, measured at the wheels. */
  across: number; high: number;
  /** The same as angles seen from the aim point, in radians. */
  acrossAngle: number; highAngle: number;
}
export function guide(a: Approach, p: Vec3): Guide {
  const l = unrotate(yaw(a.heading), v3(p.x - a.aim.x, p.y - GEAR_HEIGHT - a.aim.y, p.z - a.aim.z)), left = -l.z, d = Math.max(60, left);
  return { left, across: l.x, high: l.y - Math.max(0, left) * Math.tan(GLIDE_SLOPE), acrossAngle: Math.atan2(l.x, d), highAngle: Math.atan2(l.y, d) - GLIDE_SLOPE };
}
/** Centre of the glide path for the jet's origin, `left` metres before the aim point. */
export function glidePoint(a: Approach, left: number): Vec3 {
  const p = addScaled({ ...a.aim }, forward(yaw(a.heading)), -left); p.y += GEAR_HEIGHT + left * Math.tan(GLIDE_SLOPE); return p;
}
/** The approach this jet is best placed to fly, or null when none of its team's is ahead and near. */
export function pickApproach(team: Team, p: Vec3, vel: Vec3): { approach: Approach; guide: Guide } | null {
  let best = Infinity, out: { approach: Approach; guide: Guide } | null = null; const speed = Math.max(1, len(vel));
  for (const approach of APPROACHES) {
    if (approach.team !== team) continue;
    const g = guide(approach, p), f = forward(yaw(approach.heading)), along = (vel.x * f.x + vel.z * f.z) / speed;
    if (along < 0.75 || g.left < -120 || g.left > 6500 || Math.abs(g.across) > 250 + g.left * 0.6 || g.high > 200 + g.left * 0.3) continue;
    const cost = Math.max(0, g.left) + Math.abs(g.across) * 3 + (1 - along) * 3000;
    if (cost < best) { best = cost; out = { approach, guide: g }; }
  }
  return out;
}

/** Where jets start: on a catapult, or lined up on the runway. */
export interface LaunchPoint { pos: Vec3; heading: number; from: 'carrier' | 'airfield' }
export let LAUNCH_POINTS: [LaunchPoint[], LaunchPoint[]];
perMap(() => {
  const out: [LaunchPoint[], LaunchPoint[]] = [[], []];
  for (const c of CARRIERS) for (const k of CATAPULTS) out[c.team].push({ pos: fromShip(c, v3(k.x, GEAR_HEIGHT, k.z)), heading: c.heading, from: 'carrier' });
  for (const a of AIRFIELDS) for (const [x, z] of [[-14, 0], [14, -45], [-14, -90], [14, -135]]) {
    const r = rotate(yaw(a.heading), v3(x, 0, z - RUNWAY_LENGTH / 2 + 200));
    out[a.team].push({ pos: v3(a.x + r.x, a.elevation + 0.35 + GEAR_HEIGHT, a.z + r.z), heading: a.heading, from: 'airfield' });
  }
  return out;
}, (v) => { LAUNCH_POINTS = v; });
