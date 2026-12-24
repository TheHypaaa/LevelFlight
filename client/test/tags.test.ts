import { describe, expect, it } from 'vitest';
import { type Box, placeTag } from '../src/tags.ts';

const box = (x: number, y: number, w: number, h: number): Box => ({ x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 });
const apart = (a: Box, b: Box) => a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1;

describe('names over targets', () => {
  it('stay where they are when there is room', () => { expect(placeTag([box(300, 100, 80, 14)], 100, 100, 80, 14, 90)).toEqual({ x: 100, y: 100 }); });
  it('move clear of each other and of a readout, and never down', () => {
    const taken = [box(420, 100, 12, 200)];
    for (const x of [380, 396, 402, 440]) { const at = placeTag(taken, x, 100, 120, 14, 150)!; expect(at).not.toBeNull(); expect(at.y).toBeLessThanOrEqual(100); const b = box(at.x, at.y, 120, 14); for (const t of taken) expect(apart(b, t)).toBe(true); taken.push(b); }
  });
  it('are left out when nothing near is free', () => { expect(placeTag([box(100, 100, 900, 900)], 100, 100, 80, 14, 90)).toBeNull(); });
});
