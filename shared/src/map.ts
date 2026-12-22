/** Carriers, buildings and launch points. Used for collision on the server and for drawing in the browser. */
import { type Quat, type Vec3, qAxis, rotate, unrotate, v3 } from './math.ts';
import { AIRFIELDS, RUNWAY_LENGTH } from './terrain.ts';

export type Team = 0 | 1;
export const TEAM_NAMES = ['Blue', 'Red'] as const;

export interface Carrier { x: number; z: number; heading: number; team: Team; name: string }
export const CARRIERS: Carrier[] = [
  { x: -5600, z: -4300, heading: Math.PI / 2 - 0.35, team: 0, name: 'Resolute' },
  { x: 5600, z: 4300, heading: -Math.PI / 2 - 0.35, team: 1, name: 'Vanguard' },
];
export const DECK_HEIGHT = 20;
export const CARRIER_LENGTH = 332;

export type StructureKind = 'hangar' | 'tower' | 'tank' | 'radar' | 'bunker' | 'hull' | 'island';
/** A box that destroys jets on contact. Size is the full width, height and length; pos is the base centre. */
export interface Structure { kind: StructureKind; team: Team; pos: Vec3; size: Vec3; heading: number }

const yaw = (h: number): Quat => qAxis(v3(0, 1, 0), h);
function place(origin: Vec3, heading: number, x: number, y: number, z: number): Vec3 {
  const p = rotate(yaw(heading), v3(x, y, z));
  return v3(origin.x + p.x, origin.y + p.y, origin.z + p.z);
}

export const STRUCTURES: Structure[] = [];
for (const c of CARRIERS) {
  const o = v3(c.x, 0, c.z);
  STRUCTURES.push({ kind: 'hull', team: c.team, pos: o, size: v3(70, DECK_HEIGHT, CARRIER_LENGTH), heading: c.heading });
  STRUCTURES.push({ kind: 'island', team: c.team, pos: place(o, c.heading, 28, DECK_HEIGHT, -30), size: v3(13, 30, 46), heading: c.heading });
}
for (const a of AIRFIELDS) {
  const o = v3(a.x, a.elevation, a.z);
  // Local axes: +Z runs along the runway toward the middle of the map, +X is to its right.
  const put = (kind: StructureKind, x: number, z: number, w: number, h: number, l: number, turn = 0) =>
    STRUCTURES.push({ kind, team: a.team as Team, pos: place(o, a.heading, x, 0, z), size: v3(w, h, l), heading: a.heading + turn });
  for (let i = 0; i < 5; i++) put('hangar', 235, -420 + i * 95, 62, 24, 56, -Math.PI / 2);
  put('tower', 190, 130, 16, 48, 16);
  put('radar', 250, 230, 20, 30, 20);
  for (let i = 0; i < 6; i++) put('tank', 215 + (i % 2) * 38, 330 + Math.floor(i / 2) * 38, 28, 15, 28);
  for (let i = 0; i < 3; i++) put('bunker', -215, -260 + i * 170, 44, 12, 34, Math.PI / 2);
}

/** Tests a point against one structure, grown by `pad` metres. */
export function insideStructure(s: Structure, p: Vec3, pad: number): boolean {
  const l = unrotate(yaw(s.heading), v3(p.x - s.pos.x, p.y - s.pos.y, p.z - s.pos.z));
  return Math.abs(l.x) < s.size.x / 2 + pad && Math.abs(l.z) < s.size.z / 2 + pad && l.y > -5 && l.y < s.size.y + pad * 0.6;
}

export interface LaunchPoint { pos: Vec3; heading: number; from: 'carrier' | 'airfield' }
export const LAUNCH_POINTS: [LaunchPoint[], LaunchPoint[]] = [[], []];
for (const c of CARRIERS) for (const [x, z] of [[-9, -20], [11, 20]]) {
  LAUNCH_POINTS[c.team].push({ pos: place(v3(c.x, DECK_HEIGHT + 2.4, c.z), c.heading, x, 0, z), heading: c.heading, from: 'carrier' });
}
for (const a of AIRFIELDS) for (const [x, z] of [[-14, 0], [14, -45], [-14, -90], [14, -135]]) {
  LAUNCH_POINTS[a.team].push({
    pos: place(v3(a.x, a.elevation + 2.4, a.z), a.heading, x, 0, z - RUNWAY_LENGTH / 2 + 200), heading: a.heading, from: 'airfield',
  });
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
export const WORLD_POINTS: { kind: 'carrier' | 'airfield'; team: Team; x: number; z: number; heading: number }[] = [
  ...CARRIERS.map((c) => ({ kind: 'carrier' as const, team: c.team, x: c.x, z: c.z, heading: c.heading })),
  ...AIRFIELDS.map((a) => ({ kind: 'airfield' as const, team: a.team, x: a.x, z: a.z, heading: a.heading })),
];
