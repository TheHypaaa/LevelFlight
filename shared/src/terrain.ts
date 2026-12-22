/**
 * The map's ground, built from the same arithmetic in the browser and on the server so that
 * what players see is what they crash into.
 */
import { clamp, smoothstep } from './math.ts';

/** The map spans -HALF..HALF metres on X and Z. Sea level is Y = 0. */
export const HALF = 8000;
export const GRID = 1025;
export const CELL = (HALF * 2) / (GRID - 1);

function hash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, 0..1. */
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed), c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}
export function fbm(x: number, z: number, octaves: number, seed: number): number {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < octaves; i++) { s += a * noise(x, z, seed + i * 17); t += a; a *= 0.5; const nx = x * 1.6 - z * 1.2; z = x * 1.2 + z * 1.6; x = nx; }
  return s / t;
}
/** Sharp-crested noise for mountains, 0..1. */
function ridged(x: number, z: number, octaves: number, seed: number): number {
  let s = 0, a = 0.5, t = 0, prev = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x, z, seed + i * 31) * 2 - 1), r = n * n;
    s += r * a * prev; t += a; prev = clamp(r * 1.6, 0.25, 1); a *= 0.5;
    const nx = x * 1.6 - z * 1.2; z = x * 1.2 + z * 1.6; x = nx;
  }
  return s / t;
}

interface Island { x: number; z: number; r: number; peak: number }
/** The map is symmetrical in play: every island has a partner turned 180° about the centre. */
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
export const AIRFIELDS: Airfield[] = [
  { x: -5900, z: 1500, team: 0, heading: Math.PI / 2, elevation: 28 },
  { x: 5900, z: -1500, team: 1, heading: -Math.PI / 2, elevation: 28 },
];
export const RUNWAY_LENGTH = 1500;

/** Flat-topped base islands: distance outside a rounded rectangle around the airfield. */
function airfieldDistance(a: Airfield, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - a.x) - 860), dz = Math.max(0, Math.abs(z - a.z) - 360);
  return Math.sqrt(dx * dx + dz * dz);
}

/** Centre line of the canyon that cuts east-west through the main island. */
const canyonZ = (x: number): number => 620 * Math.sin(x / 1150) + 190 * Math.sin(x / 430);

function rawHeight(x: number, z: number): number {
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
  for (const a of AIRFIELDS) {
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

export class Terrain {
  readonly heights: Float32Array;
  constructor() {
    this.heights = new Float32Array(GRID * GRID);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const x = -HALF + i * CELL, z = -HALF + j * CELL;
      // Slope away into deep water near the border, so there is no cliff at the edge of the world.
      const edge = smoothstep(HALF - 700, HALF - 100, Math.max(Math.abs(x), Math.abs(z)));
      this.heights[j * GRID + i] = rawHeight(x, z) * (1 - edge) - 70 * edge;
    }
  }
  /** Ground height, bilinear between grid points. Returns the sea bed under water. */
  height(x: number, z: number): number {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 1.001), gz = clamp((z + HALF) / CELL, 0, GRID - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, k = j * GRID + i, h = this.heights;
    const a = h[k], b = h[k + 1], c = h[k + GRID], d = h[k + GRID + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  /** Ground or sea surface, whichever is higher. */
  surface(x: number, z: number): number { return Math.max(0, this.height(x, z)); }
  /** Whether a straight line between two points clears the ground. */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2), n = Math.ceil(d / 70);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.surface(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t) return false;
    }
    return true;
  }
}
