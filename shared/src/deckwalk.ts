/**
 * Going on foot on a carrier: what stands in the way, walking and jumping, lines of sight, and the way round things.
 *
 * Deck axes, as in `deck.ts`: metres, x to starboard, y up from the deck, z toward the bow.
 */
import { DECK_OUTLINE, overDeck } from './deck.ts';
import { type Vec3, clamp, v3 } from './math.ts';
import { boxEntry } from './ships.ts';

/** Something solid: the middle of its base, its size, and how far it is turned to starboard. */
export interface Solid { x: number; z: number; w: number; l: number; h: number; y?: number; yaw?: number }
/** Jets chained down on deck: x, z and heading. Both carriers have them. */
export const PARKED: [number, number, number][] = [[27.5, -40, -1.45], [27.5, -28, -1.45], [27.5, -16, -1.45], [27, 34, -1.3], [26, 45.5, -1.3], [27.5, -141, -1.35], [27.5, -153, -1.35]];
/** Crates and barriers that are only there to hide behind. */
export const COVER: (Solid & { kind: 'crates' | 'barrier' })[] = [
  ...([[11.5, -98, 0.1], [13.4, -71, 0.3], [18.6, -58, -0.2], [30.6, -57, 0.1], [14.5, -30, 0.2], [16.6, -3, -0.3], [21.5, -126, 0.4]] as const).map(([x, z, yaw]) => ({ kind: 'crates' as const, x, z, yaw, w: 2.4, l: 1.8, h: 1.25 })),
  ...([[9.5, -84, 1.57], [13, -50, 0.25], [20.5, -71.5, -0.1], [14, -16, -0.2], [24.8, -3, 1.2], [24.2, -107, 1.5], [14.6, -121, 0.5]] as const).map(([x, z, yaw]) => ({ kind: 'barrier' as const, x, z, yaw, w: 3.2, l: 0.7, h: 1.1 })),
];
/** The tower. Its ground floor is a guard room with two ways in, and the computer room behind it. */
export const ISLAND = { x: 23.5, z: -90.5, ceiling: 3.1, doors: { port: { x: 17.2, z: -82.5 }, front: { x: 26, z: -78 } } };
const room = (x: number, z: number, w: number, l: number, h = ISLAND.ceiling): Solid => ({ x: ISLAND.x + x, z: ISLAND.z + z, w, l, h });
const TOWER: Solid[] = [
  room(0, -11.1, 12.6, 9.2), room(-6.15, 0.25, 0.3, 13.5), room(-6.15, 10.75, 0.3, 3.5), room(6.15, 3, 0.3, 19), // Aft part, and the side walls
  room(-2.4, 12.35, 7.8, 0.3), room(4.9, 12.35, 2.8, 0.3), room(-3.55, 5, 4.9, 0.24), room(3.55, 5, 4.9, 0.24), // Front wall, and the one between the rooms. A thin wall has to cover the middle of a square below, or paths go through it
  { ...room(0, -2, 15, 29, 21), y: ISLAND.ceiling },
  room(-3.1, 0.3, 3, 0.9, 1.15), room(3.1, 0.3, 3, 0.9, 1.15), room(4.6, 9.2, 0.9, 3, 1.1), room(-5.3, -4.4, 1, 3.4, 2.1), room(5.3, -4.4, 1, 3.4, 2.1), // Desks and cabinets
];
/** What the charges are for. `x`, `z` is the middle, `reach` how close to stand. */
export type SiteId = 'bombs' | 'computers' | 'fuel';
export interface Site { id: SiteId; name: string; x: number; z: number; /** Height of the middle. */ y: number; reach: number }
export const SITES: Site[] = [
  { id: 'bombs', name: 'Bomb stores', x: 28.6, z: -113.4, y: 0.9, reach: 7 },
  { id: 'computers', name: 'Combat computers', x: 23.5, z: -95.5, y: 1.2, reach: 3.2 },
  { id: 'fuel', name: 'Fuel pumps', x: 29.6, z: -4.5, y: 1, reach: 4.6 },
];
const GEAR: Solid[] = [
  { x: 28.6, z: -113.4, w: 3.8, l: 11.4, h: 1.5 }, { x: 23.5, z: -95.6, w: 3.2, l: 1.3, h: 2.2 }, { x: 29.6, z: -4.5, w: 2.6, l: 6, h: 2 }, // The targets themselves
  { x: 20, z: -115.5, w: 3.2, l: 9, h: 4 }, ...([[13.4, -106, 0.3], [16.4, -107.5, 0.1], [13.2, -112, 1.4], [30.6, -73.4, 2.9], [31.4, 30, 1.6], [31, 34, 1.5], [28.5, 47, 0.2]] as const).map(([x, z, yaw]) => ({ x, z, yaw, w: 1.8, l: 3.6, h: 1.35 })),
  ...PARKED.map(([x, z, yaw]) => ({ x, z, yaw, w: 2.4, l: 15, h: 2.6 })),
];
/** Everything that always stands on a flight deck. */
export const DECK_BLOCKS: Solid[] = [...TOWER, ...GEAR, ...COVER];

/** How close to the edge of the deck anyone gets. */
const RAIL = 0.9;
/** One metre squares of deck for finding the way. */
export const SQUARES = { x: -42, z: -165, across: 78, along: 332 };
const { x: X0, z: Z0, across: NX, along: NZ } = SQUARES;

/** What a pair of boots can do here. `extra` is for things that come and go, like the aircraft that brought the soldiers. */
export class Ground {
  private blocks: { b: Solid; sin: number; cos: number; /** Distance from the middle to a corner. */ far: number }[]; private shut: Uint8Array | null = null;
  constructor(extra: Solid[] = []) { this.blocks = [...DECK_BLOCKS, ...extra].map((b) => ({ b, sin: Math.sin(b.yaw ?? 0), cos: Math.cos(b.yaw ?? 0), far: Math.hypot(b.w, b.l) / 2 })); }

  /** Height to stand on at a spot, for someone whose feet are at `y`: the deck, or what they have jumped on. */
  floor(x: number, z: number, y: number): number {
    let top = 0; for (const { b, sin, cos, far } of this.blocks) {
      const dx = x - b.x, dz = z - b.z, high = (b.y ?? 0) + b.h; if (high > y + 0.3 || high <= top || dx * dx + dz * dz > far * far) continue;
      if (Math.abs(dx * cos - dz * sin) < b.w / 2 && Math.abs(dx * sin + dz * cos) < b.l / 2) top = high;
    } return top;
  }
  /** Push somebody `r` metres wide out of whatever they have walked into, and keep them on the deck. */
  clear(p: Vec3, r: number, tall = 1.8): void {
    for (let pass = 0; pass < 2; pass++) for (const { b, sin, cos, far } of this.blocks) {
      const dx = p.x - b.x, dz = p.z - b.z, low = b.y ?? 0; if (p.y > low + b.h - 0.3 || p.y + tall < low || dx * dx + dz * dz > (far + r) ** 2) continue;
      const x = dx * cos - dz * sin, z = dx * sin + dz * cos, w = b.w / 2, l = b.l / 2, nx = clamp(x, -w, w), nz = clamp(z, -l, l); let ox = x - nx, oz = z - nz, d = Math.hypot(ox, oz); if (d >= r) continue;
      if (d < 1e-6) { if (w - Math.abs(x) < l - Math.abs(z)) { ox = (Math.sign(x) || 1) * (w + r - Math.abs(x)); oz = 0; } else { ox = 0; oz = (Math.sign(z) || 1) * (l + r - Math.abs(z)); } d = 0; } else { const k = (r - d) / d; ox *= k; oz *= k; }
      p.x += ox * cos + oz * sin; p.z += -ox * sin + oz * cos;
    }
    if (!overDeck(p, -RAIL)) { const o = DECK_OUTLINE, z = clamp(p.z, o[0][0] + RAIL, o[o.length - 1][0] - RAIL); let i = 0; while (i < o.length - 2 && z > o[i + 1][0]) i++; const [z0, l0, r0] = o[i], [z1, l1, r1] = o[i + 1], t = (z - z0) / (z1 - z0); p.z = z; p.x = clamp(p.x, l0 + (l1 - l0) * t + RAIL, r0 + (r1 - r0) * t - RAIL); }
  }
  /** How far along the way from `a` to `b` something solid is hit, 0 to 1. 1 means the way is clear. */
  hit(a: Vec3, b: Vec3): number {
    let first = 1; if (b.y < 0 && a.y > 0) first = a.y / (a.y - b.y);
    const lx = b.x - a.x, lz = b.z - a.z, ll = Math.max(1e-9, lx * lx + lz * lz);
    for (const { b: k, sin, cos, far } of this.blocks) {
      const dx = k.x - a.x, dz = k.z - a.z, t = clamp((dx * lx + dz * lz) / ll, 0, 1); if ((dx - lx * t) ** 2 + (dz - lz * t) ** 2 > far * far) continue;
      const turn = (p: Vec3): Vec3 => { const x = p.x - k.x, z = p.z - k.z; return v3(x * cos - z * sin, p.y, x * sin + z * cos); };
      const at = boxEntry(turn(a), turn(b), { x: 0, y: k.y ?? 0, z: 0, w: k.w, h: k.h, l: k.l }, 0); if (at !== null && at < first) first = at;
    } return first;
  }
  sees(a: Vec3, b: Vec3): boolean { return this.hit(a, b) >= 1; }

  /** Spots right behind cover, for somebody who wants to be hard to hit. */
  readonly nooks: Vec3[] = [];
  private map(): Uint8Array {
    if (this.shut) return this.shut; const m = (this.shut = new Uint8Array(NX * NZ));
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const p = v3(X0 + i + 0.5, 0, Z0 + k + 0.5), q = { ...p }; this.clear(q, 0.36); if (Math.abs(q.x - p.x) + Math.abs(q.z - p.z) > 1e-6) m[k * NX + i] = 1; }
    for (const { b, sin, cos } of this.blocks) if (b.h >= 1 && !(b.y ?? 0)) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const span = sx ? b.l : b.w, n = Math.max(1, Math.round(span / 2.2)); for (let i = 0; i < n; i++) {
        const along = ((i + 0.5) / n - 0.5) * span, x = sx ? sx * (b.w / 2 + 0.5) : along, z = sz ? sz * (b.l / 2 + 0.5) : along, p = v3(b.x + x * cos + z * sin, 0, b.z - x * sin + z * cos), q = { ...p }; this.clear(q, 0.3); if (Math.hypot(q.x - p.x, q.z - p.z) < 0.15) this.nooks.push(q);
      }
    } return m;
  }
  /** Whether a square of the map can be stood on. */
  open(i: number, k: number): boolean { return i >= 0 && k >= 0 && i < NX && k < NZ && !this.map()[k * NX + i]; }
  /** The nearest square that can be stood on. */
  private square(p: Vec3): number {
    const i = Math.floor(p.x - X0), k = Math.floor(p.z - Z0); let best = -1, near = Infinity;
    for (let r = 0; r < 5 && best < 0; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (this.open(i + a, k + b)) { const d = Math.hypot(X0 + i + a + 0.5 - p.x, Z0 + k + b + 0.5 - p.z); if (d < near) { near = d; best = (k + b) * NX + i + a; } } return best;
  }
  /** Whether somebody can walk straight from one spot to another. */
  straight(a: Vec3, b: Vec3): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.4); for (let i = 1; i < n; i++) { const t = i / n; if (!this.open(Math.floor(a.x + (b.x - a.x) * t - X0), Math.floor(a.z + (b.z - a.z) * t - Z0))) return false; } return true;
  }
  /** Corners to walk through on the way, ending at `to`. Empty when there is no way. */
  path(from: Vec3, to: Vec3): Vec3[] {
    this.map(); if (this.straight(from, to)) return [{ ...to }]; const s = this.square(from), e = this.square(to); if (s < 0 || e < 0) return [];
    const ei = e % NX, ek = (e / NX) | 0, rest = (c: number) => { const a = Math.abs((c % NX) - ei), b = Math.abs(((c / NX) | 0) - ek); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const g = new Map<number, number>([[s, 0]]), by = new Map<number, number>(), heap: [number, number][] = [[rest(s), s]], done = new Set<number>();
    const put = (v: [number, number]) => { let i = heap.push(v) - 1; while (i) { const u = (i - 1) >> 1; if (heap[u][0] <= v[0]) break; heap[i] = heap[u]; i = u; } heap[i] = v; };
    const take = (): number => { const top = heap[0][1], v = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= v[0]) break; heap[i] = heap[c]; i = c; } heap[i] = v; } return top; };
    while (heap.length) {
      const c = take(); if (c === e) break; if (done.has(c)) continue; done.add(c); const i = c % NX, k = (c / NX) | 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; if (!this.open(i + a, k + b) || (a && b && (!this.open(i + a, k) || !this.open(i, k + b)))) continue; const n = (k + b) * NX + i + a, cost = g.get(c)! + (a && b ? 1.414 : 1); if (cost < (g.get(n) ?? Infinity)) { g.set(n, cost); by.set(n, c); put([cost + rest(n), n]); } }
    }
    if (e !== s && !by.has(e)) return []; const all: Vec3[] = [{ ...to }]; for (let c = e; c !== s; c = by.get(c)!) all.push(v3(X0 + (c % NX) + 0.5, 0, Z0 + ((c / NX) | 0) + 0.5)); all.reverse();
    const out: Vec3[] = []; let at = from, i = 0; while (i < all.length) { let j = all.length - 1; while (j > i && !this.straight(at, all[j])) j--; out.push(all[j]); at = all[j]; i = j + 1; } return out; // Cut the corners
  }
}
