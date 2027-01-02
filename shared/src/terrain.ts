/**
 * The map's ground, built from the same arithmetic in the browser and on the server so that
 * what players see is what they crash into.
 */
import { canyonHeight } from './canyon.ts';
import { acrossStrait, buildCity, cityHeight } from './city.ts';
import { acrossFjord, fjordHeight } from './fjords.ts';
import { type Vec3, clamp, rng, smoothstep } from './math.ts';
import { HALF, fbm, noise, ridged } from './noise.ts';
import { type Rock, carve, insideRock, rocksOn } from './shortcuts.ts';
import type { Skyline } from './skyline.ts';

export { HALF, fbm, noise };

export const GRID = 1025;
export const CELL = (HALF * 2) / (GRID - 1);

export type MapId = 'isles' | 'reef' | 'city' | 'fjords' | 'canyon';
/** The maps to fight over. */
export const MAP_IDS: MapId[] = ['isles', 'reef', 'city', 'fjords'];
/** With those that are only raced on. They have ships off the coast, but no air bases. */
export const ALL_MAPS: MapId[] = [...MAP_IDS, 'canyon'];
let current: MapId = 'isles';
const followers: (() => void)[] = [];
/**
 * Make a map the one that `AIRFIELDS`, `CARRIERS`, `STRUCTURES` and the like describe. A server runs matches on
 * different maps side by side, so a match calls this each time it is its turn. Costs nothing when nothing changes.
 */
export function useMap(id: MapId): void { if (id === current) return; current = id; for (const f of followers) f(); }
export const activeMap = (): MapId => current;
/** Keeps an exported value in step with the map: `set` gets what `build` made for it, once per map. */
export function perMap<T>(build: (id: MapId) => T, set: (value: T) => void): void {
  const made = new Map<MapId, T>(), follow = () => { let v = made.get(current); if (v === undefined) made.set(current, (v = build(current))); set(v); };
  followers.push(follow); follow();
}

/** Adds the partner of each place, turned half a circle about the middle of the map. */
export function turned<T extends { x: number; z: number }>(l: T[]): T[] { return [...l, ...l.map((i) => ({ ...i, x: -i.x, z: -i.z }))]; }

interface Island { x: number; z: number; r: number; peak: number }
/** Every map is symmetrical in play: each island has a partner turned 180° about the centre. */
const HALF_ISLANDS: Island[] = [
  { x: -900, z: -2900, r: 2500, peak: 1650 },
  { x: -300, z: -600, r: 1900, peak: 1350 },
  { x: -3300, z: 4700, r: 1300, peak: 720 },
  { x: -2700, z: 1900, r: 800, peak: 420 },
  { x: -6100, z: -1500, r: 620, peak: 300 },
  { x: -2300, z: -6300, r: 1000, peak: 560 },
];
const ISLANDS: Island[] = HALF_ISLANDS.flatMap((i) => [i, { ...i, x: -i.x, z: -i.z }]);

export interface Airfield { x: number; z: number; team: 0 | 1; heading: number; elevation: number }
/** Runways point at the middle of the map. Heading is radians about +Y, 0 = +Z. */
const FIELDS: Record<MapId, Airfield[]> = {
  isles: [{ x: -5900, z: 1500, team: 0, heading: Math.PI / 2, elevation: 28 }, { x: 5900, z: -1500, team: 1, heading: -Math.PI / 2, elevation: 28 }],
  reef: [{ x: -6000, z: 3300, team: 0, heading: Math.PI / 2, elevation: 16 }, { x: 6000, z: -3300, team: 1, heading: -Math.PI / 2, elevation: 16 }],
  city: [{ x: -5900, z: 1500, team: 0, heading: Math.PI / 2, elevation: 14 }, { x: 5900, z: -1500, team: 1, heading: -Math.PI / 2, elevation: 14 }],
  fjords: [{ x: -5900, z: 2300, team: 0, heading: Math.PI / 2, elevation: 24 }, { x: 5900, z: -2300, team: 1, heading: -Math.PI / 2, elevation: 24 }],
  canyon: [],
};
export let AIRFIELDS: Airfield[];
perMap((id) => FIELDS[id], (v) => { AIRFIELDS = v; });
export const RUNWAY_LENGTH = 1500;

/** Flat-topped base islands: distance outside a rounded rectangle around the airfield. */
function airfieldDistance(a: Airfield, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - a.x) - 860), dz = Math.max(0, Math.abs(z - a.z) - 360);
  return Math.sqrt(dx * dx + dz * dz);
}

/** Centre line of the canyon that cuts east-west through the main island. */
const canyonZ = (x: number): number => 620 * Math.sin(x / 1150) + 190 * Math.sin(x / 430);

function islesHeight(x: number, z: number): number {
  const wx = x + (fbm(x / 1300, z / 1300, 3, 5) - 0.5) * 1100, wz = z + (fbm(x / 1300 + 40, z / 1300 - 9, 3, 6) - 0.5) * 1100;
  let mask = 0, peak = 0;
  for (const i of ISLANDS) {
    const d = Math.sqrt((wx - i.x) ** 2 + (wz - i.z) ** 2) / i.r;
    if (d >= 1.15) continue;
    const m = smoothstep(1.15, 0.1, d);
    peak = Math.max(peak, m * i.peak); mask = Math.max(mask, smoothstep(1.15, 0.8, d));
  }
  // Rotate and bend the lattice so ridges never line up with the map axes.
  const bx = (x * 0.8 - z * 0.6) + (fbm(x / 700, z / 700, 3, 71) - 0.5) * 900, bz = (x * 0.6 + z * 0.8) + (fbm(x / 700, z / 700, 3, 72) - 0.5) * 900;
  const rid = ridged(bx / 1700, bz / 1700, 7, 11), roll = fbm(x / 420, z / 420, 5, 23);
  let h = -70 + mask * (82 + roll * 60) + peak * (0.12 + rid * 1.15) * mask;

  // Canyon: water at the bottom, steep walls either side.
  const cd = Math.abs(z - canyonZ(x)) + (roll - 0.5) * 230 + (noise(x / 95, z / 95, 55) - 0.5) * 60;
  if (Math.abs(x) < 3600) {
    const wall = clamp((cd - 105) / 620, 0, 1);
    const cut = -35 + Math.pow(wall, 1.35) * 1750;
    h = Math.min(h, cut);
  }
  // Gullies and buttresses, stronger with height. The canyon floor and the shores stay clear.
  const steep = smoothstep(20, 380, h); if (steep > 0) h += (ridged((x * 0.9 + z * 0.44) / 330, (z * 0.9 - x * 0.44) / 330, 3, 131) - 0.42) * (45 + 120 * steep) * steep * (1 - 0.65 * smoothstep(650, 1150, h));
  return flatten(FIELDS.isles, x, z, h);
}
/** Level ground for the air bases, with an uneven shore around it. */
function flatten(fields: Airfield[], x: number, z: number, h: number): number {
  for (const a of fields) {
    const d = Math.max(0, airfieldDistance(a, x, z) + (fbm(x / 520, z / 520, 4, 91) - 0.62) * 620);
    if (d < 420) {
      const plate = a.elevation - smoothstep(60, 420, d) * 95;
      const t = smoothstep(20, 260, airfieldDistance(a, x, z));
      h = Math.max(plate, h * t + plate * (1 - t));
      if (airfieldDistance(a, x, z) < 25) h = a.elevation;
    }
  }
  return h;
}

/** Level ground for the bases of ground attack. The first half is blue's, and red's are the same turned half a circle. */
export interface Clearing { x: number; z: number; elevation: number }
/** Metres of level ground around the middle of a clearing. */
export const CLEARING_RADIUS = 150;
export const CLEARINGS: Record<MapId, Clearing[]> = {
  isles: turned([{ x: -2700, z: 2000, elevation: 230 }, { x: -1550, z: -6550, elevation: 93 }, { x: -2900, z: 5650, elevation: 108 }]),
  reef: turned([{ x: -1600, z: 900, elevation: 7 }, { x: -1500, z: -3900, elevation: 7 }, { x: -3500, z: 5600, elevation: 7 }]),
  city: turned([{ x: -3900, z: -250, elevation: 22 }, { x: -2100, z: -3500, elevation: 16 }, { x: -3300, z: 5050, elevation: 24 }]),
  fjords: turned([{ x: -3200, z: 1900, elevation: 60 }, { x: -2900, z: -4300, elevation: 60 }, { x: -3300, z: 5200, elevation: 60 }]),
  canyon: [],
};
/** Level ground for the missile sites of carrier battle, halfway between the fleets. Built like the clearings, but smaller. */
export const MISSILE_GROUNDS: Record<MapId, Clearing[]> = {
  isles: turned([{ x: -1700, z: 2000, elevation: 20 }]), reef: turned([{ x: -1200, z: 2000, elevation: 7 }]), city: turned([{ x: -1600, z: 2000, elevation: 17 }]), fjords: turned([{ x: -1300, z: 1800, elevation: 67 }]), canyon: [],
};
/** All ground that has been levelled, and how far around each middle. */
export const LEVELLED = Object.fromEntries((Object.keys(CLEARINGS) as MapId[]).map((m) => [m, [...CLEARINGS[m].map((c) => ({ ...c, radius: CLEARING_RADIUS })), ...MISSILE_GROUNDS[m].map((c) => ({ ...c, radius: 105 }))]])) as Record<MapId, (Clearing & { radius: number })[]>;
const BLEND: Record<MapId, number> = { isles: 330, reef: 150, city: 260, fjords: 330, canyon: 0 };
function clearGround(map: MapId, x: number, z: number, h: number): number {
  for (const c of LEVELLED[map]) {
    const far = Math.hypot(x - c.x, z - c.z); if (far > c.radius + BLEND[map] + 60) continue;
    const d = far - c.radius + (fbm(x / 130, z / 130, 3, 401) - 0.5) * 110 * smoothstep(0, 70, far - c.radius), t = smoothstep(BLEND[map], 0, d); h = h * (1 - t) + c.elevation * t;
  }
  return h;
}

/** Limestone reef: steep-sided rock towers standing in shallow lagoons, with open sea between them. */
interface Tower { x: number; z: number; r: number; h: number; lean: number }
/** Where towers crowd together. `lagoon` leaves the middle open, which makes a ring. */
const HALF_CLUSTERS: { x: number; z: number; r: number; lagoon: number; towers: number; tall: number }[] = [
  { x: -1500, z: 900, r: 1750, lagoon: 900, towers: 30, tall: 430 },
  { x: -1300, z: -3300, r: 1250, lagoon: 0, towers: 17, tall: 340 },
  { x: -3300, z: -5400, r: 900, lagoon: 480, towers: 11, tall: 250 },
  { x: -3700, z: 5300, r: 1150, lagoon: 0, towers: 13, tall: 300 },
  { x: -3900, z: -900, r: 620, lagoon: 0, towers: 6, tall: 210 },
];
const CLUSTERS = turned(HALF_CLUSTERS);
function raiseTowers(): Tower[] {
  const r = rng(2026), out: Tower[] = [];
  for (const c of HALF_CLUSTERS) for (let i = 0, tries = 0; i < c.towers && tries < 900; tries++) {
    const a = r() * Math.PI * 2, d = c.lagoon + (c.r - c.lagoon) * Math.sqrt(r()), size = 105 + r() ** 1.6 * 190;
    const t = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d, r: size, h: c.tall * (0.35 + r() * 0.65) * (0.62 + size / 640), lean: r() * Math.PI * 2 };
    // Room to fly between most of them, and now and then two that have grown together.
    if (out.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < (o.r + t.r) * (r() < 0.18 ? 0.75 : 1.35))) continue;
    out.push(t); i++;
  }
  return turned(out);
}
const BIN = 500;
let bins: Map<number, Tower[]> | null = null;
const binAt = (i: number, j: number) => i * 1000 + j;
function towersNear(x: number, z: number): Tower[] {
  if (!bins) {
    bins = new Map();
    for (const t of raiseTowers()) for (let i = Math.floor((t.x - 620) / BIN); i <= Math.floor((t.x + 620) / BIN); i++) for (let j = Math.floor((t.z - 620) / BIN); j <= Math.floor((t.z + 620) / BIN); j++) {
      const k = binAt(i, j), b = bins.get(k); if (b) b.push(t); else bins.set(k, [t]);
    }
  }
  return bins.get(binAt(Math.floor(x / BIN), Math.floor(z / BIN))) ?? [];
}
function reefHeight(x: number, z: number): number {
  // Shelf: a pale, shallow floor around each cluster, with sandbars where the noise is high.
  const wx = x + (fbm(x / 900, z / 900, 3, 305) - 0.5) * 900, wz = z + (fbm(x / 900 + 40, z / 900 - 9, 3, 306) - 0.5) * 900, roll = fbm(x / 380, z / 380, 4, 323);
  let shelf = 0, rim = 0;
  for (const c of CLUSTERS) {
    const d = Math.sqrt((wx - c.x) ** 2 + (wz - c.z) ** 2) / c.r; if (d > 1.5) continue;
    shelf = Math.max(shelf, smoothstep(1.42, 1.02, d)); rim = Math.max(rim, smoothstep(0.3, 0.1, Math.abs(d - 1.02)));
  }
  let h = -72 + shelf * (60 + roll * 9) + rim * Math.max(0, roll - 0.42) * 62 + (fbm(x / 210, z / 210, 3, 341) - 0.5) * 7;
  // Towers: sheer walls, a rounded crown, and a skirt of fallen rock and beach.
  const bend = (fbm(x / 150, z / 150, 3, 351) - 0.5) * 0.75, crag = ridged(x / 170, z / 170, 3, 361);
  for (const t of towersNear(x, z)) {
    const dx = x - t.x, dz = z - t.z, a = Math.atan2(dz, dx), d = Math.sqrt(dx * dx + dz * dz) / (t.r * (1 + 0.2 * Math.sin(a * 2 + t.lean) + 0.1 * Math.sin(a * 3 - t.lean * 2))) + bend * 0.5;
    if (d > 1.9) continue;
    const wall = smoothstep(1.02, 0.66, d), crown = 1 - 0.3 * clamp(d / 0.7, 0, 1) ** 2, skirt = smoothstep(1.85, 0.95, d);
    h = Math.max(h, h * (1 - skirt) + skirt * 9 + wall * t.h * crown * (0.72 + crag * 0.5));
  }
  return flatten(FIELDS.reef, x, z, h);
}
const HEIGHT: Record<MapId, (x: number, z: number) => number> = { isles: islesHeight, reef: reefHeight, city: (x, z) => flatten(FIELDS.city, x, z, cityHeight(x, z)), fjords: (x, z) => flatten(FIELDS.fjords, x, z, fjordHeight(x, z)), canyon: canyonHeight };

/** Maps whose land is exactly the same for both teams: places on the far side get the height of their partner. */
const FAR_SIDE: Partial<Record<MapId, (x: number, z: number) => boolean>> = { city: acrossStrait, fjords: acrossFjord };

/** The ground of each map that has been built, so that wheels can roll on it. Every machine that flies jets builds its map first. */
const built = new Map<MapId, Terrain>();
/** Height of the natural ground on the map in play, or null before that map is built. */
export function groundHeight(x: number, z: number): number | null { return built.get(current)?.height(x, z) ?? null; }

export class Terrain {
  readonly heights: Float32Array;
  readonly map: MapId;
  /** What people have built, on maps with a city. */
  readonly skyline: Skyline | null;
  /** Rock with room to fly under it, over the shortcuts of race courses. */
  readonly rocks: Rock[]; private before: Map<number, number>;
  constructor(map: MapId = 'isles') {
    this.map = map; const rawHeight = HEIGHT[map], across = FAR_SIDE[map];
    this.heights = new Float32Array(GRID * GRID);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      let x = -HALF + i * CELL, z = -HALF + j * CELL; if (across?.(x, z)) { x = -x; z = -z; }
      // Slope away into deep water near the border, so there is no cliff at the edge of the world.
      const edge = smoothstep(HALF - 700, HALF - 100, Math.max(Math.abs(x), Math.abs(z)));
      this.heights[j * GRID + i] = clearGround(map, x, z, rawHeight(x, z)) * (1 - edge) - 70 * edge;
    }
    this.before = carve(map, this.heights, GRID, CELL, HALF); this.rocks = rocksOn(map, this.natural);
    this.skyline = map === 'city' ? buildCity(this) : null;
    built.set(map, this);
  }
  /** Ground height, bilinear between grid points. Returns the sea bed under water. */
  height(x: number, z: number): number {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 1.001), gz = clamp((z + HALF) / CELL, 0, GRID - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * GRID + i, h = this.heights;
    const a = h[k], b = h[k + 1], c = h[k + GRID], d = h[k + GRID + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  /** Ground height before shortcuts were cut into it, which is where the top of a tunnel is. */
  readonly natural = (x: number, z: number): number => {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 1.001), gz = clamp((z + HALF) / CELL, 0, GRID - 1.001), i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, at = (k: number) => this.before.get(k) ?? this.heights[k], k = j * GRID + i;
    return (at(k) * (1 - fx) + at(k + 1) * fx) * (1 - fz) + (at(k + GRID) * (1 - fx) + at(k + GRID + 1) * fx) * fz;
  };
  /** Whether a place is inside the rock over a shortcut, or closer to it than `margin` metres. */
  inRock(p: Vec3, margin = 0): boolean { return this.rocks.length > 0 && insideRock(this.rocks, this.natural, p, margin); }
  /** Ground, sea or roof, whichever is highest. Bridges do not count, since there is water below them. */
  surface(x: number, z: number): number { const y = Math.max(0, this.height(x, z)); return this.skyline ? Math.max(y, this.skyline.roof(x, z)) : y; }
  /** Top of the arch at a place, or 0. */
  private overRock(x: number, z: number): number { let y = 0; for (const r of this.rocks) if (r.kind === 'arch' && x > r.box.x0 && x < r.box.x1 && z > r.box.z0 && z < r.box.z1) y = 96; return y; }
  /** The height to stay above for a pilot who does not fly between buildings: like `surface`, but a town is one block, bridges included, and shortcuts count as solid. */
  cover(x: number, z: number): number { const y = Math.max(0, this.rocks.length ? this.natural(x, z) : this.height(x, z), this.overRock(x, z)); return this.skyline ? Math.max(y, this.skyline.cover(x, z)) : y; }
  /** Whether a straight line between two points clears the ground and all buildings. */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2), n = Math.ceil(d / 70);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (Math.max(0, this.height(ax + (bx - ax) * t, az + (bz - az) * t)) > ay + (by - ay) * t) return false;
    }
    return !this.skyline || this.skyline.clear(ax, ay, az, bx, by, bz);
  }
}
