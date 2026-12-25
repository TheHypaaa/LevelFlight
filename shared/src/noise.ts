/** What every map is made from: its size, and noise that comes out the same everywhere. */
import { clamp } from './math.ts';

/** The map spans -HALF..HALF metres on X and Z. Sea level is Y = 0. */
export const HALF = 8000;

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
export function ridged(x: number, z: number, octaves: number, seed: number): number {
  let s = 0, a = 0.5, t = 0, prev = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x, z, seed + i * 31) * 2 - 1), r = n * n;
    s += r * a * prev; t += a; prev = clamp(r * 1.6, 0.25, 1); a *= 0.5;
    const nx = x * 1.6 - z * 1.2; z = x * 1.2 + z * 1.6; x = nx;
  }
  return s / t;
}
