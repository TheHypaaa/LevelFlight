/** Carriers, buildings and launch points. Used for collision on the server and for drawing in the browser. */
import { type Quat, type Vec3, qAxis, rotate, unrotate, v3 } from './math.ts';
import { AIRFIELDS, type MapId, perMap } from './terrain.ts';

export type Team = 0 | 1;
export const TEAM_NAMES = ['Blue', 'Red'] as const;

export interface Carrier { x: number; z: number; heading: number; team: Team; name: string }
const FLEETS: Record<MapId, [x: number, z: number, heading: number]> = {
  isles: [-5600, -4300, Math.PI / 2 - 0.35],
  reef: [-5700, -2300, Math.PI / 2 - 0.2],
  city: [-5700, -4500, Math.PI / 2 - 0.3],
  fjords: [-5900, -4900, Math.PI / 2 - 0.3],
  canyon: [-6750, 1200, 0.25],
};
/** One for each team, on opposite sides of the map. */
export let CARRIERS: Carrier[];
perMap((id) => { const [x, z, heading] = FLEETS[id]; return [{ x, z, heading, team: 0, name: 'Resolute' }, { x: -x, z: -z, heading: heading - Math.PI, team: 1, name: 'Vanguard' }] satisfies Carrier[]; }, (v) => { CARRIERS = v; });
export const MAPS: Record<MapId, { name: string; about: string }> = {
  isles: { name: 'Mountain Isles', about: 'High peaks, a canyon and snow. Hills to hide behind.' },
  reef: { name: 'Limestone Reef', about: 'Rock towers in shallow lagoons, and open sea around the carriers.' },
  city: { name: 'Harbour City', about: 'Two skylines across a strait. Fly between the towers and under the bridges.' },
  fjords: { name: 'Frozen Fjords', about: 'Snowy peaks, with deep, narrow fjords and frozen bays between them.' },
  canyon: { name: 'Red Canyon', about: 'A desert plateau cut by winding rivers. For races only.' },
};
export const DECK_HEIGHT = 20;
export const CARRIER_LENGTH = 333;

export type StructureKind = 'hangar' | 'tower' | 'tank' | 'radar' | 'bunker' | 'hull' | 'island';
/** A box that destroys jets on contact; a hull only does below its deck. Size is the full width, height and length; pos is the base centre. */
export interface Structure { kind: StructureKind; team: Team; pos: Vec3; size: Vec3; heading: number }

const yaw = (h: number): Quat => qAxis(v3(0, 1, 0), h);
function place(origin: Vec3, heading: number, x: number, y: number, z: number): Vec3 {
  const p = rotate(yaw(heading), v3(x, y, z));
  return v3(origin.x + p.x, origin.y + p.y, origin.z + p.z);
}

export let STRUCTURES: Structure[];
perMap(buildStructures, (v) => { STRUCTURES = v; });
function buildStructures(): Structure[] {
  const out: Structure[] = [];
  for (const c of CARRIERS) {
    const o = v3(c.x, 0, c.z);
    out.push({ kind: 'hull', team: c.team, pos: o, size: v3(70, DECK_HEIGHT, CARRIER_LENGTH), heading: c.heading });
    out.push({ kind: 'island', team: c.team, pos: place(o, c.heading, 23.5, DECK_HEIGHT, -90.5), size: v3(15, 30, 27), heading: c.heading });
  }
  for (const a of AIRFIELDS) {
    const o = v3(a.x, a.elevation, a.z);
    // Local axes: +Z runs along the runway toward the middle of the map, +X is to its right.
    const put = (kind: StructureKind, x: number, z: number, w: number, h: number, l: number, turn = 0) =>
      out.push({ kind, team: a.team as Team, pos: place(o, a.heading, x, 0, z), size: v3(w, h, l), heading: a.heading + turn });
    for (let i = 0; i < 5; i++) put('hangar', 235, -420 + i * 95, 62, 24, 56, -Math.PI / 2);
    put('tower', 190, 130, 16, 48, 16);
    put('radar', 250, 230, 20, 30, 20);
    for (let i = 0; i < 6; i++) put('tank', 215 + (i % 2) * 38, 330 + Math.floor(i / 2) * 38, 28, 15, 28);
    for (let i = 0; i < 3; i++) put('bunker', -215, -260 + i * 170, 44, 12, 34, Math.PI / 2);
  }
  return out;
}

/** Tests a point against one structure, grown by `pad` metres. */
export function insideStructure(s: Structure, p: Vec3, pad: number): boolean {
  const l = unrotate(yaw(s.heading), v3(p.x - s.pos.x, p.y - s.pos.y, p.z - s.pos.z));
  return Math.abs(l.x) < s.size.x / 2 + pad && Math.abs(l.z) < s.size.z / 2 + pad && l.y > -5 && l.y < s.size.y + pad * 0.6;
}

/** Flying low past your own carrier or runway patches the jet up and rearms it. */
export const SERVICE_RADIUS = 1100;
export const SERVICE_CEILING = 700;
export function inServiceZone(team: Team, p: Vec3): boolean {
  if (p.y > SERVICE_CEILING) return false;
  const near = (x: number, z: number) => (p.x - x) ** 2 + (p.z - z) ** 2 < SERVICE_RADIUS ** 2;
  return CARRIERS.some((c) => c.team === team && near(c.x, c.z)) || AIRFIELDS.some((a) => a.team === team && near(a.x, a.z));
}

/** Places worth marking on the radar. */
export let WORLD_POINTS: { kind: 'carrier' | 'airfield'; team: Team; x: number; z: number; heading: number }[];
perMap(() => [
  ...CARRIERS.map((c) => ({ kind: 'carrier' as const, team: c.team, x: c.x, z: c.z, heading: c.heading })),
  ...AIRFIELDS.map((a) => ({ kind: 'airfield' as const, team: a.team, x: a.x, z: a.z, heading: a.heading })),
], (v) => { WORLD_POINTS = v; });
