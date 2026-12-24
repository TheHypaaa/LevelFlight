import { describe, expect, it } from 'vitest';
import { DT, type Jet, type JetId, MISSILES, SENSE, Terrain, World, decodeSnapshot, encodeSnapshot, newFlightState, radarReach, senses, v3 } from '../src/index.ts';

const terrain = new Terrain();
function pair(type: JetId, gap: number): { w: World; me: Jet; foe: Jet } {
  const w = new World(terrain, 0, 3), me = w.addPlayer('Me', 'falcon', 0), foe = w.addPlayer('Foe', type, 1);
  for (const [j, z] of [[me, 0], [foe, gap]] as [Jet, number][]) { j.flight = newFlightState(); j.flight.pos = v3(0, 3000, z); j.flight.vel = v3(0, 0, 230); j.protectUntil = 0; j.input.throttle = 0.8; }
  me.input.target = foe.id; me.input.weapon = 1; return { w, me, foe };
}
const steps = (w: World, s: number) => { for (let i = 0; i < s / DT; i++) w.step(); };

describe('stealth', () => {
  it('hides a jet from radar at a distance and not up close', () => {
    const far = pair('raptor', 4000); expect(far.w.seen(far.me, far.foe)).toBe(false); expect(far.w.seen(far.foe, far.me)).toBe(true);
    steps(far.w, 4); expect(far.me.lock).toBe(0);
    const near = pair('raptor', 1500); expect(near.w.seen(near.me, near.foe)).toBe(true); steps(near.w, 4); expect(near.me.lock).toBe(1);
    const plain = pair('eagle', 4000); steps(plain.w, 4); expect(plain.me.lock).toBe(1);
  });
  it('is mostly lost for a moment after firing', () => {
    const { w, me, foe } = pair('raptor', 3200); expect(w.seen(me, foe)).toBe(false);
    foe.input.gun = true; steps(w, 0.2); foe.input.gun = false; expect(w.seen(me, foe)).toBe(true);
    steps(w, SENSE.loudFor + 0.2); expect(w.seen(me, foe)).toBe(false);
  });
  it('does not help against eyes, which cloud stops', () => {
    const a = v3(), b = v3(0, 0, 1500); expect(senses(a, b, 0.95)).toBe(true); expect(senses(a, b, 0.95, 1, () => 0)).toBe(false); expect(senses(a, b, 0, 1, () => 0)).toBe(true);
  });
  it('leaves every jet visible before it can be locked, and reaches the browser', () => {
    expect(radarReach(0) * SENSE.lock).toBeGreaterThanOrEqual(MISSILES[1].lockRange);
    const { w } = pair('raptor', 3000), back = decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap; expect(back.jets.map((j) => Math.round(j.stealth * 100))).toEqual([0, 70]);
  });
});
