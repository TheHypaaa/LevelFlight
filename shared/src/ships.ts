/** The ships as things that can be aimed at, hit and sunk. Carrier battle is the only mode that hurts them. */
import { CARRIERS, type Team } from './map.ts';
import { type Quat, type Vec3, clamp, dist, lerp3, qAxis, rotate, unrotate, v3 } from './math.ts';
import { perMap } from './terrain.ts';
import type { ShipSnap, Snapshot } from './world.ts';

export type ShipKind = 'carrier' | 'destroyer';
/** A box in ship axes: x to starboard, y up from the waterline, z to the bow. x, y, z is the middle of its base. */
export interface ShipBox { x: number; y: number; z: number; w: number; h: number; l: number }

/** Where the destroyers sit, relative to their carrier: one ahead to starboard, one astern to port, clear of the landing pattern. */
export const ESCORT_OFFSETS: { x: number; z: number; turn: number }[] = [{ x: 700, z: 380, turn: 0 }, { x: -620, z: -300, turn: 0 }];
/** Taken from the models. The hull comes first. */
export const SHIP_BOXES: Record<ShipKind, ShipBox[]> = {
  carrier: [
    { x: 0, y: 0, z: 0, w: 41, h: 14, l: 318 },
    { x: -2, y: 14, z: -40, w: 74, h: 6, l: 248 }, { x: -1, y: 14, z: 125, w: 32, h: 6, l: 82 },
    { x: 23.5, y: 20, z: -90.5, w: 15, h: 24, l: 27 }, { x: 23.5, y: 44, z: -90.5, w: 7, h: 18, l: 7 },
  ],
  destroyer: [{ x: 0, y: 0, z: 0, w: 22, h: 9, l: 184 }, { x: 0, y: 9, z: -15, w: 16, h: 7, l: 80 }, { x: 0, y: 16, z: -9, w: 12, h: 15, l: 48 }],
};

/** Jets and ships share one range of target ids. Ships start here. */
export const SHIP_ID = 200;
export interface ShipSite { id: number; kind: ShipKind; team: Team; name: string; x: number; z: number; heading: number }
export interface ShipState extends ShipSite {
  health: number; max: number;
  /** Match time at which it was sunk, or null while it floats. */
  sunkAt: number | null;
}
/** Every ship on the map. The carriers come first in each team's group. */
export let SHIPS: ShipSite[];
perMap(() => CARRIERS.flatMap((c, t): ShipSite[] => {
  const first = SHIP_ID + t * (1 + ESCORT_OFFSETS.length), base = { team: c.team, heading: c.heading };
  return [
    { ...base, id: first, kind: 'carrier', name: c.name, x: c.x, z: c.z },
    ...ESCORT_OFFSETS.map((o, i): ShipSite => { const p = rotate(turn(c.heading), v3(o.x, 0, o.z)); return { ...base, id: first + 1 + i, kind: 'destroyer', name: 'Destroyer', x: c.x + p.x, z: c.z + p.z, heading: c.heading + o.turn }; }),
  ];
}), (v) => { SHIPS = v; });

export const CARRIER_BATTLE = {
  /** Seconds in a match. When they run out, the carrier in better shape wins. */
  length: 480,
  health: { carrier: 5200, destroyer: 600 } satisfies Record<ShipKind, number>,
  /** Seconds from the sinking to the final scores. */
  linger: 9,
};
export const newShips = (): ShipState[] => SHIPS.map((s) => ({ ...s, health: CARRIER_BATTLE.health[s.kind], max: CARRIER_BATTLE.health[s.kind], sunkAt: null }));

function turn(heading: number): Quat { return qAxis(v3(0, 1, 0), heading); }
const local = (s: ShipSite, p: Vec3): Vec3 => unrotate(turn(s.heading), v3(p.x - s.x, p.y, p.z - s.z));
/** A point in ship axes, out in the world. */
export function onShip(s: ShipSite, p: Vec3): Vec3 { const r = rotate(turn(s.heading), p); return v3(r.x + s.x, r.y, r.z + s.z); }

/** The spot on a ship that a weapon coming from `from` goes for: the nearest part of the hull, away from the ends. */
export function aimPoint(s: ShipSite, from: Vec3): Vec3 {
  const hull = SHIP_BOXES[s.kind][0], reach = hull.l * 0.36;
  return onShip(s, v3(0, hull.h * 0.6, clamp(local(s, from).z, -reach, reach)));
}
/** Where a straight move from `a` to `b` first meets the ship, or null. `pad` grows the ship by that many metres. */
export function shipHit(s: ShipSite, a: Vec3, b: Vec3, pad = 0): Vec3 | null {
  const reach = SHIP_BOXES[s.kind][0].l / 2 + 40 + pad + dist(a, b); if (Math.abs(a.x - s.x) > reach || Math.abs(a.z - s.z) > reach) return null;
  const p = local(s, a), q = local(s, b); let first = Infinity;
  for (const k of SHIP_BOXES[s.kind]) first = Math.min(first, boxEntry(p, q, k, pad) ?? Infinity);
  return first <= 1 ? lerp3(a, b, first) : null;
}
/** How far along the way from `p` to `q`, 0 to 1, a box grown by `pad` is entered, or null. All in the axes of the box. */
export function boxEntry(p: Vec3, q: Vec3, k: ShipBox, pad: number): number | null {
  let t0 = 0, t1 = 1;
  for (const [from, to, lo, hi] of [[p.x, q.x, k.x - k.w / 2, k.x + k.w / 2], [p.y, q.y, k.y, k.y + k.h], [p.z, q.z, k.z - k.l / 2, k.z + k.l / 2]]) {
    const d = to - from, low = lo - pad, high = hi + pad;
    if (Math.abs(d) < 1e-9) { if (from < low || from > high) return null; continue; }
    t0 = Math.max(t0, Math.min((low - from) / d, (high - from) / d)); t1 = Math.min(t1, Math.max((low - from) / d, (high - from) / d));
  }
  return t0 <= t1 ? t0 : null;
}
/** The ships of a carrier battle as a snapshot shows them. Empty in other modes. */
export const shipsIn = (snap: Snapshot): (ShipSite & ShipSnap)[] => (snap.ships ? SHIPS.map((s, i) => ({ ...s, ...snap.ships![i] })) : []);
