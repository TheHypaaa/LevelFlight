/**
 * Everywhere wheels can touch: runways, flight decks, catapults, arresting wires and the glide
 * paths that lead to them. Pure lookups, so the flight model can use them on both sides of the wire.
 */
import { type Quat, type Vec3, DEG, addScaled, clamp, forward, len, qAxis, rotate, unrotate, v3 } from './math.ts';
import type { JetSpec } from './jets.ts';
import { CARRIERS, type Carrier, DECK_HEIGHT, type Team } from './map.ts';
import { SEA, deckLift } from './sea.ts';
import { AIRFIELDS, RUNWAY_LENGTH, groundHeight, perMap } from './terrain.ts';

/** From the jet's origin down to the bottom of its wheels. */
export const GEAR_HEIGHT = 1.98;
/** The same for one type of jet. */
export const standsAt = (spec: Pick<JetSpec, 'stance'>): number => spec.stance?.height ?? GEAR_HEIGHT;
export const RUNWAY_WIDTH = 62;

/** Deck edge at stations along the ship: z, port (left), starboard. Measured from an overhead photo of USS Gerald R. Ford. */
export const DECK_OUTLINE: [number, number, number][] = [
  [-164, -14.6, 20.5], [-161.2, -17.6, 20.5], [-161, -17.8, 34.5], [-137.2, -18, 34.5], [-136, -32.5, 34.5], [-130, -38.2, 34.5], [-63, -38.6, 34.5], [-56, -35, 34.5], [14, -35, 34.5], [31, -40.2, 34.5],
  [56, -40.2, 34.5], [71, -29, 34.5], [85.4, -18.8, 21.4], [90, -18.6, 17.8], [110, -18, 17.2], [165.6, -12.8, 12],
];
/** Catapult tracks in deck axes: two at the bow, two at the waist. A jet waits at x, z and is let go `length` metres further on, `turn` radians to the right of the ship's heading. */
export interface Catapult { x: number; z: number; turn: number; length: number }
export const CATAPULTS: Catapult[] = [
  { x: 15.6, z: 54, turn: -0.071, length: 100 }, { x: -4.3, z: 54, turn: -0.022, length: 100 },
  { x: -21.2, z: -37.5, turn: -0.063, length: 100 }, { x: -31.4, z: -55, turn: 0, length: 100 },
];
/** Centre line of the angled landing deck, from the stern to where it leaves the port side. */
export const ANGLE = { from: { x: 5.4, z: -163 }, to: { x: -28.7, z: 70.4 }, halfWidth: 11.5 };
export const DECK_ANGLE = Math.atan2(ANGLE.to.x - ANGLE.from.x, ANGLE.to.z - ANGLE.from.z);
/** Arresting wires: distance along the angled centre line from its stern end. */
export const WIRES = [58, 70.5, 83];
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

export interface Footing {
  kind: 'deck' | 'runway' | 'field'; height: number; team: Team; carrier: Carrier | null;
  /** How fast it rises, m/s, and how much it climbs per metre along +X and +Z. Only a deck in a rough sea does either. */
  rise: number; dx: number; dz: number;
}
const LEVEL = { rise: 0, dx: 0, dz: 0 };
/** Height of a flight deck at a spot in deck axes, as the sea has it now. */
export const deckHeight = (l: Vec3): number => DECK_HEIGHT + deckLift(l.x, l.z).lift;
/** Where something on deck is now, with the deck as the sea has it. */
export const fromDeck = (c: Carrier, p: Vec3): Vec3 => { const w = fromShip(c, p); w.y += deckLift(p.x, p.z).lift; return w; };
/** A deck as the sea has it now: height, rise and slope. */
function swaying(c: Carrier, l: Vec3): Pick<Footing, 'height' | 'rise' | 'dx' | 'dz'> {
  const { lift, rise } = deckLift(l.x, l.z); if (SEA.rough <= 0) return { height: DECK_HEIGHT, ...LEVEL };
  const out = rotate(yaw(c.heading), v3(Math.sin(SEA.deck.roll), 0, Math.sin(SEA.deck.pitch))); return { height: DECK_HEIGHT + lift, rise, dx: out.x, dz: out.z };
}
/** The landable surface under a point, if there is one. */
export function footing(p: Vec3): Footing | null {
  for (const c of CARRIERS) {
    if (Math.abs(p.x - c.x) > 180 || Math.abs(p.z - c.z) > 180) continue;
    const l = toShip(c, p); if (overDeck(l)) return { kind: 'deck', ...swaying(c, l), team: c.team, carrier: c };
  }
  for (const a of AIRFIELDS) {
    if (Math.abs(p.x - a.x) > 900 || Math.abs(p.z - a.z) > 900) continue;
    const l = unrotate(yaw(a.heading), v3(p.x - a.x, 0, p.z - a.z)), x = Math.abs(l.x), z = Math.abs(l.z);
    if (x > 345 || z > 845) continue;
    return x < RUNWAY_WIDTH / 2 && z < RUNWAY_LENGTH / 2
      ? { kind: 'runway', height: a.elevation + 0.35, team: a.team, carrier: null, ...LEVEL } : { kind: 'field', height: a.elevation + 0.22, team: a.team, carrier: null, ...LEVEL };
  }
  return null;
}

/** Natural ground under a set of wheels: its height, and how much it rises per metre along +X and +Z. */
export interface Rough { height: number; dx: number; dz: number }
/** Half the length of ground a jet stands on. Bumps shorter than this are taken by the wheels. */
const FOOTPRINT = 9;
/** The open country under a point, or null where that is water. Bases and decks come from `footing`. */
export function roughGround(p: Vec3): Rough | null {
  const height = groundHeight(p.x, p.z); if (height === null || height < 0.2) return null;
  const at = (x: number, z: number) => groundHeight(p.x + x, p.z + z)!, w = FOOTPRINT;
  return { height, dx: (at(w, 0) - at(-w, 0)) / (2 * w), dz: (at(0, w) - at(0, -w)) / (2 * w) };
}

/** The catapult closest to a point on a carrier, as the jet's waiting position and the way it faces there. */
export function nearestCatapult(c: Carrier, p: Vec3): { pos: Vec3; heading: number } {
  const l = toShip(c, p), d = (k: Catapult) => Math.hypot(k.x - l.x, k.z - l.z), best = CATAPULTS.reduce((a, b) => (d(b) < d(a) ? b : a));
  return { pos: fromShip(c, v3(best.x, GEAR_HEIGHT, best.z)), heading: c.heading + best.turn };
}
/** Metres of track left for a jet riding a catapult. */
export function strokeLeft(c: Carrier, p: Vec3): number {
  const l = toShip(c, p); let near = Infinity, left = 0;
  for (const k of CATAPULTS) { const r = unrotate(yaw(k.turn), v3(l.x - k.x, 0, l.z - k.z)); if (Math.abs(r.x) < near && r.z > -5 && r.z < k.length + 5) { near = Math.abs(r.x); left = k.length - r.z; } }
  return left;
}

/** A way in to land: aim point on the ground and the direction of travel. */
export interface Approach { kind: 'carrier' | 'airfield'; team: Team; aim: Vec3; heading: number }
export let APPROACHES: Approach[];
perMap((): Approach[] => [
  // Wheels down here put the hook, which trails behind, on the second wire.
  ...CARRIERS.map((c): Approach => ({ kind: 'carrier', team: c.team, aim: fromShip(c, fromAngle(v3(0, 0, WIRES[1] + 5))), heading: c.heading + DECK_ANGLE })),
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
/** The approach this jet is best placed to fly, or null when none of its team's is ahead and near. A big one leaves the carrier out. */
export function pickApproach(team: Team, p: Vec3, vel: Vec3, big = false): { approach: Approach; guide: Guide } | null {
  let best = Infinity, out: { approach: Approach; guide: Guide } | null = null; const speed = Math.max(1, len(vel));
  for (const approach of APPROACHES) {
    if (approach.team !== team || (big && approach.kind === 'carrier')) continue;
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
  for (const c of CARRIERS) for (const k of CATAPULTS) out[c.team].push({ pos: fromShip(c, v3(k.x, GEAR_HEIGHT, k.z)), heading: c.heading + k.turn, from: 'carrier' });
  for (const a of AIRFIELDS) for (const [x, z] of [[-14, 0], [14, -45], [-14, -90], [14, -135]]) {
    const r = rotate(yaw(a.heading), v3(x, 0, z - RUNWAY_LENGTH / 2 + 200));
    out[a.team].push({ pos: v3(a.x + r.x, a.elevation + 0.35 + GEAR_HEIGHT, a.z + r.z), heading: a.heading, from: 'airfield' });
  }
  return out;
}, (v) => { LAUNCH_POINTS = v; });
/** Where the big ones start: in the middle of the runway, ahead of the fighters. Heights are for a fighter's wheels. */
export let WIDE_POINTS: [LaunchPoint[], LaunchPoint[]];
perMap(() => {
  const out: [LaunchPoint[], LaunchPoint[]] = [[], []];
  for (const a of AIRFIELDS) for (const z of [70, 140, 210, 280]) {
    const r = rotate(yaw(a.heading), v3(0, 0, z - RUNWAY_LENGTH / 2 + 200)); out[a.team].push({ pos: v3(a.x + r.x, a.elevation + 0.35 + GEAR_HEIGHT, a.z + r.z), heading: a.heading, from: 'airfield' });
  }
  return out;
}, (v) => { WIDE_POINTS = v; });
/** Where a tiltrotor starts: aft on the deck, with room for its rotors and clear of the catapults, or alone in the middle of the runway. */
export let TILT_POINTS: [LaunchPoint[], LaunchPoint[]];
perMap(() => {
  const out: [LaunchPoint[], LaunchPoint[]] = [[...WIDE_POINTS[0]], [...WIDE_POINTS[1]]];
  for (const c of CARRIERS) for (const [x, z] of [[-10, -95], [-4, -136]]) out[c.team].push({ pos: fromShip(c, v3(x, GEAR_HEIGHT, z)), heading: c.heading, from: 'carrier' });
  return out;
}, (v) => { TILT_POINTS = v; });
