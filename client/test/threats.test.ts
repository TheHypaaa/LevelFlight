import { describe, expect, it } from 'vitest';
import { headingOf, roughly, urgency, warnings } from '../src/threats.ts';

const v = (x: number, y: number, z: number) => ({ x, y, z }), me = v(0, 1000, 0), north = headingOf(v(0, 0, 1), v(0, 1, 0));

describe('missile warnings', () => {
  it('tell ahead, right, behind and left', () => {
    const at = (x: number, z: number) => warnings(me, north, [v(x, 1000, z)])[0].bearing;
    expect(at(0, 900)).toBeCloseTo(0); expect(at(900, 0)).toBeCloseTo(Math.PI / 2); expect(Math.abs(at(0, -900))).toBeCloseTo(Math.PI); expect(at(-900, 0)).toBeCloseTo(-Math.PI / 2);
  });
  it('turn with the view', () => { expect(warnings(me, headingOf(v(1, 0, 0), v(0, 1, 0)), [v(0, 1000, 900)])[0].bearing).toBeCloseTo(-Math.PI / 2); });
  it('keep their heading in a bank, and through the top of a loop\'s climb', () => {
    expect(headingOf(v(0, 0, 1), v(1, 0, 0))).toBeCloseTo(0);
    for (const deg of [-90, -60, 0, 60, 90]) { const a = (deg * Math.PI) / 180; expect(headingOf(v(0, Math.sin(a), Math.cos(a)), v(0, Math.cos(a), -Math.sin(a)))).toBeCloseTo(0); }
  });
  it('share an arrow when they come from the same side, also across dead astern', () => {
    const w = warnings(me, north, [v(100, 1000, -2000), v(-60, 1000, -1200), v(1500, 1000, 0)]);
    expect(w.map((o) => o.count)).toEqual([2, 1]); expect(w[0].d).toBeCloseTo(1201.5, 0);
  });
  it('say when a missile is well above or below', () => { expect([v(0, 2000, -900), v(0, 100, -900), v(0, 1200, -900)].map((p) => warnings(me, north, [p])[0].height)).toEqual(['above', 'below', '']); });
  it('round the distance and count up chevrons', () => {
    expect([2340, 960, 940, 460, 20].map(roughly)).toEqual(['2.3 km', '1.0 km', '900 m', '500 m', '100 m']);
    expect([2500, 1500, 500].map(urgency)).toEqual([1, 2, 3]);
  });
});
