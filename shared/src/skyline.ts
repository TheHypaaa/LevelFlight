/**
 * Everything built that a jet can hit, on maps with a city: towers, which stand on the ground, and bridges, which have air below.
 * The match crashes jets and missiles into exactly these boxes, and the browser draws them.
 */
import { type Vec3, clamp } from './math.ts';
import { HALF } from './noise.ts';

export type BlockKind = 'glass' | 'concrete' | 'stone' | 'shed' | 'crates' | 'deck' | 'pylon';
/** A box turned by `turn` about the vertical. `w` lies along its own x axis and `l` along its z axis. */
export interface Block {
  kind: BlockKind; x: number; z: number; w: number; l: number; turn: number;
  /** Heights above the sea. A tower with steps is several boxes, each beginning on the roof of the one before. */
  base: number; top: number;
  /** 0 to 1, for whoever draws it. */
  seed: number;
}
interface Box extends Block { cos: number; sin: number; /** Air below it. */ open: boolean }

const BIN = 125, BINS = (HALF * 2) / BIN;
/** Boxes are listed in every bin they come this close to, so that a line needs checking only every `STRIDE` metres. */
const MARGIN = 45, STRIDE = 80;
/** Cells of the coarse picture for bots, and how far around itself a building fills it. */
const CELL = 62.5, CELLS = (HALF * 2) / CELL, ROOM = 45;

export class Skyline {
  readonly blocks: readonly Block[];
  /** What each block of the street grid is used for, as `PLOT` in city.ts lists it. */
  readonly plan: Uint8Array;
  private readonly bins: Box[][] = []; private readonly tops = new Float32Array(BINS * BINS); private readonly rough = new Float32Array(CELLS * CELLS); private readonly highest: number;
  constructor(blocks: Block[], plan: Uint8Array) {
    this.blocks = blocks; this.plan = plan; this.highest = blocks.reduce((m, b) => Math.max(m, b.top), 0);
    for (const b of blocks) {
      const box: Box = { ...b, cos: Math.cos(b.turn), sin: Math.sin(b.turn), open: b.kind === 'deck' };
      const cover = (size: number, count: number, room: number, put: (k: number) => void) => {
        const at = (v: number) => clamp(Math.floor((v + HALF) / size), 0, count - 1), r = Math.hypot(b.w, b.l) / 2 + room, near = room + size * 0.71;
        for (let j = at(b.z - r); j <= at(b.z + r); j++) for (let i = at(b.x - r); i <= at(b.x + r); i++) { const x = (i + 0.5) * size - HALF - b.x, z = (j + 0.5) * size - HALF - b.z; if (Math.abs(x * box.cos - z * box.sin) < b.w / 2 + near && Math.abs(x * box.sin + z * box.cos) < b.l / 2 + near) put(j * count + i); }
      };
      cover(BIN, BINS, MARGIN, (k) => { (this.bins[k] ??= []).push(box); this.tops[k] = Math.max(this.tops[k], b.top); });
      cover(CELL, CELLS, ROOM, (k) => { this.rough[k] = Math.max(this.rough[k], b.top); });
    }
  }
  private bin(x: number, z: number): number { const i = Math.floor((x + HALF) / BIN), j = Math.floor((z + HALF) / BIN); return i < 0 || j < 0 || i >= BINS || j >= BINS ? -1 : j * BINS + i; }
  /** Height of the roof over a place, or 0 in the open. Bridges are left out. */
  roof(x: number, z: number): number {
    let y = 0; const l = this.bins[this.bin(x, z)]; if (!l) return 0;
    for (const b of l) if (b.top > y && !b.open) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx * b.cos - dz * b.sin) < b.w / 2 && Math.abs(dx * b.sin + dz * b.cos) < b.l / 2) y = b.top; }
    return y;
  }
  /** The highest thing built around a place, or 0. */
  cover(x: number, z: number): number { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); return i < 0 || j < 0 || i >= CELLS || j >= CELLS ? 0 : this.rough[j * CELLS + i]; }
  /** Whether a point is inside something, grown by `pad` metres. */
  hits(p: Vec3, pad = 0): boolean {
    if (p.y > this.highest + pad) return false; const k = this.bin(p.x, p.z), l = this.bins[k]; if (!l || p.y > this.tops[k] + pad) return false;
    return l.some((b) => { if (p.y > b.top + pad || (b.open && p.y < b.base - pad)) return false; const x = p.x - b.x, z = p.z - b.z; return Math.abs(x * b.cos - z * b.sin) < b.w / 2 + pad && Math.abs(x * b.sin + z * b.cos) < b.l / 2 + pad; });
  }
  /** Whether a straight line between two points passes everything. */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    if (Math.min(ay, by) > this.highest) return true; const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.sqrt(dx * dx + dz * dz), n = Math.max(1, Math.ceil(d / STRIDE)), slack = Math.abs(dy) / n; let last = -1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = this.bin(ax + dx * t, az + dz * t); if (k === last || k < 0) continue; const l = this.bins[k]; if (!l) { last = k; continue; }
      if (ay + dy * t - slack > this.tops[k]) continue; last = k; for (const b of l) if (crosses(b, ax - b.x, ay, az - b.z, dx, dy, dz)) return false;
    }
    return true;
  }
}
/** Whether the line from a point, given from the middle of a box, along `d` meets that box. */
function crosses(b: Box, x: number, y: number, z: number, dx: number, dy: number, dz: number): boolean {
  let from = 0, to = 1; const slab = (p: number, d: number, lo: number, hi: number) => {
    if (Math.abs(d) < 1e-9) return p > lo && p < hi; const a = (lo - p) / d, c = (hi - p) / d; from = Math.max(from, Math.min(a, c)); to = Math.min(to, Math.max(a, c)); return from < to;
  };
  return slab(y, dy, b.open ? b.base : -1e4, b.top) && slab(x * b.cos - z * b.sin, dx * b.cos - dz * b.sin, -b.w / 2, b.w / 2) && slab(x * b.sin + z * b.cos, dx * b.sin + dz * b.cos, -b.l / 2, b.l / 2);
}
