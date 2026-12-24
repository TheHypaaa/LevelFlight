/**
 * Time of day and weather. The clouds are the same for everyone in a match: they follow from the map and the sky
 * alone, and every cloud has a partner turned 180° about the middle of the map, like the islands.
 * Clouds stop eyes and heat seekers, never radar.
 */
import { type Vec3, clamp, rng, smoothstep, v3 } from './math.ts';
import { CARRIERS } from './map.ts';
import { HALF, type Terrain, useMap } from './terrain.ts';

export type SkyId = 'day' | 'sunset' | 'night' | 'storm';
export const SKY_IDS: SkyId[] = ['day', 'sunset', 'night', 'storm'];

export interface SkySpec {
  name: string; about: string;
  /** Pairs of clouds, how high their undersides lie, and how big they are. */
  pairs: number; low: number; high: number; size: number;
  /** A closed layer of cloud between these heights. */
  deck: [base: number, top: number] | null;
  /** How far eyes reach, 0 to 1. Darkness hides a jet from eyes, but not from a heat seeker. */
  light: number;
}
export const SKIES: Record<SkyId, SkySpec> = {
  day: { name: 'Day', about: 'Clear air and scattered clouds. Heat seekers cannot see through a cloud.', pairs: 15, low: 1000, high: 1900, size: 1, deck: null, light: 1 },
  sunset: { name: 'Sunset', about: 'Low golden sun and long shadows, with tall clouds to hide in.', pairs: 17, low: 900, high: 1750, size: 1.12, deck: null, light: 0.85 },
  night: { name: 'Night', about: 'Moonlight and stars. Engines, flares and runway lights show from far away.', pairs: 13, low: 1000, high: 1800, size: 1.05, deck: null, light: 0.45 },
  storm: { name: 'Storm', about: 'Rain, lightning and low cloud everywhere. Climb above 2,600 m and you are in the sun.', pairs: 25, low: 820, high: 1500, size: 1.2, deck: [2150, 2550], light: 0.6 },
};

/** One round part of a cloud. */
export interface Blob { x: number; y: number; z: number; r: number }
export interface Cloud { x: number; y: number; z: number; /** Reaches all of its blobs. */ r: number; blobs: Blob[] }

/** Metres of thick cloud that nothing sees through. */
const OPAQUE = 260;
/** Clouds keep this far from carriers, so that launches and landings stay in the open. */
const HARBOUR = 1500;

function build(terrain: Terrain, sky: SkyId): Cloud[] {
  useMap(terrain.map); const s = SKIES[sky], r = rng(4200 + SKY_IDS.indexOf(sky) * 97 + (terrain.map === 'reef' ? 31 : 0)), out: Cloud[] = [];
  for (let made = 0, tries = 0; made < s.pairs && tries < 1500; tries++) {
    const x = (r() * 2 - 1) * (HALF - 500), z = (r() * 2 - 1) * (HALF - 500), big = s.size * (0.75 + r() * 0.6), y = s.low + r() * (s.high - s.low), a = r() * Math.PI, reach = 620 * big;
    // Clear of its own partner, of other clouds, and of the bases.
    if (Math.hypot(x, z) < reach + 250 || out.some((c) => Math.hypot(c.x - x, c.z - z) < c.r * 0.9 + reach)) continue;
    if (CARRIERS.some((c) => Math.hypot(x - c.x, z - c.z) < HARBOUR + reach)) continue;
    // A long, flat-bottomed heap: wide low parts, with towers on top near the middle.
    const blobs: Blob[] = [], n = 7 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const along = (r() * 2 - 1) * 480 * big, across = (r() * 2 - 1) * 250 * big, mid = 1 - Math.abs(along) / (560 * big), size = (135 + r() * 110) * big * (0.7 + mid * 0.45);
      blobs.push({ x: x + Math.cos(a) * along - Math.sin(a) * across, y: y + size * 0.62 + r() * r() * 330 * big * mid, z: z + Math.sin(a) * along + Math.cos(a) * across, r: size });
    }
    // A hillside would cut a cloud off along a hard line.
    if (blobs.some((b) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => terrain.surface(b.x + i * b.r, b.z + j * b.r) > b.y - b.r * 1.05))) continue;
    for (const k of [1, -1]) {
      const parts = blobs.map((b) => ({ ...b, x: b.x * k, z: b.z * k })), c = v3(); for (const b of parts) { c.x += b.x / n; c.y += b.y / n; c.z += b.z / n; }
      if (k < 0 && parts.some((b) => terrain.surface(b.x, b.z) > b.y - b.r * 1.05)) { out.pop(); made--; break; }
      out.push({ ...c, r: Math.max(...parts.map((b) => Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) + b.r)), blobs: parts });
    }
    made++;
  }
  return out;
}

export class Weather {
  readonly sky: SkyId; readonly clouds: Cloud[]; readonly deck: [base: number, top: number] | null;
  readonly light: number;
  /** Without a terrain the sky is empty. */
  constructor(terrain: Terrain | null, sky: SkyId = 'day') {
    this.sky = sky; this.light = SKIES[sky].light; this.clouds = terrain ? build(terrain, sky) : []; this.deck = terrain ? SKIES[sky].deck : null;
  }
  /** How thick the cloud is here, 0 to 1. */
  density(p: Vec3): number { return this.at(p.x, p.y, p.z, this.clouds); }
  private at(x: number, y: number, z: number, near: Cloud[]): number {
    let most = 0;
    if (this.deck) most = smoothstep(this.deck[0], this.deck[0] + 90, y) * smoothstep(this.deck[1], this.deck[1] - 90, y);
    for (const c of near) {
      if ((x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2 > c.r * c.r) continue;
      for (const b of c.blobs) { const d = Math.sqrt((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) / b.r; if (d < 1) most = Math.max(most, smoothstep(1, 0.62, d)); }
    }
    return most;
  }
  /** How well eyes make something out: cloud and darkness both count. */
  view = (a: Vec3, b: Vec3): number => this.light * this.clear(a, b);
  /** How well light and heat get from one point to another: 1 through open air, 0 through thick cloud. */
  clear(a: Vec3, b: Vec3): number {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d < 1) return 1;
    // The stretch of the line that can meet a cloud at all.
    let from = Infinity, to = -Infinity; const near: Cloud[] = [];
    for (const c of this.clouds) {
      const t = ((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / d, off = (c.x - a.x) ** 2 + (c.y - a.y) ** 2 + (c.z - a.z) ** 2 - t * t, h = c.r * c.r - off;
      if (h <= 0) continue; const w = Math.sqrt(h); if (t + w < 0 || t - w > d) continue; near.push(c); from = Math.min(from, t - w); to = Math.max(to, t + w);
    }
    if (this.deck && Math.max(a.y, b.y) > this.deck[0] && Math.min(a.y, b.y) < this.deck[1]) {
      const at = (y: number) => (Math.abs(dy) < 1 ? null : ((y - a.y) / dy) * d), p = at(this.deck[0]), q = at(this.deck[1]);
      from = Math.min(from, p === null || q === null ? 0 : Math.min(p, q)); to = Math.max(to, p === null || q === null ? d : Math.max(p, q));
    }
    from = Math.max(0, from); to = Math.min(d, to); if (to <= from) return 1;
    const n = clamp(Math.ceil((to - from) / 45), 1, 160), step = (to - from) / n; let thick = 0;
    for (let i = 0; i < n; i++) { const t = (from + (i + 0.5) * step) / d; if ((thick += this.at(a.x + dx * t, a.y + dy * t, a.z + dz * t, near) * step) >= OPAQUE) return 0; }
    return 1 - thick / OPAQUE;
  }
}
/** Below this, eyes and heat seekers have lost their target. */
export const HIDDEN = 0.35;
