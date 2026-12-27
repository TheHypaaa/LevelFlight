import { describe, expect, it } from 'vitest';
import { DT, type Jet, type JetId, JETS, MISSILES, SENSE, Terrain, World, decodeSnapshot, encodeSnapshot, newFlightState, radarReach, senses, v3 } from '../src/index.ts';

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
    const near = pair('raptor', 1200); expect(near.w.seen(near.me, near.foe)).toBe(true); steps(near.w, 4); expect(near.me.lock).toBe(1);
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
  it('and a cloud together hide a jet even up close', () => {
    const w = new World(terrain, 0, 3, false, 'dogfight', 'storm'), clear = pair('raptor', 2000), me = w.addPlayer('Me', 'falcon', 0), stealthy = w.addPlayer('A', 'raptor', 1), plain = w.addPlayer('B', 'eagle', 1), [low, high] = w.weather.deck!;
    const put = (y: number) => [me, stealthy, plain].forEach((j, i) => { j.flight = newFlightState(); j.flight.pos = v3(0, y, i ? 2000 : 0); });
    put((low + high) / 2); expect(w.seen(me, stealthy)).toBe(false); expect(w.seen(me, plain)).toBe(true); expect(clear.w.seen(clear.me, clear.foe)).toBe(true);
  });
  it('leaves every jet visible before it can be locked, and reaches the browser', () => {
    expect(radarReach(0) * SENSE.lock).toBeGreaterThanOrEqual(MISSILES[1].lockRange);
    const { w } = pair('raptor', 3000), back = decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap; expect(back.jets.map((j) => Math.round(j.stealth * 100))).toEqual([0, JETS.raptor.stealth * 100]);
  });
  it('is no help against a datalink, which shows what any teammate sees', () => {
    const { w, me, foe } = pair('raptor', 6000), mate = w.addPlayer('Mate', 'eagle', 0), linkedJet = w.addPlayer('J-50', 'shenyang', 0);
    const put = (j: Jet, z: number) => { j.flight = newFlightState(); j.flight.pos = v3(0, 3000, z); j.flight.vel = v3(0, 0, 230); };
    put(linkedJet, 0); put(mate, 0); expect(w.seen(linkedJet, foe)).toBe(false);
    put(mate, 5000); expect(w.seen(mate, foe)).toBe(true); expect(w.seen(linkedJet, foe)).toBe(true); expect(w.seen(me, foe)).toBe(false);
    expect(w.canLock(linkedJet, w.mark(foe.id, linkedJet.flight.pos)!, 1)).toBe(false); // Its own radar still has to reach the target
    mate.alive = false; expect(w.seen(linkedJet, foe)).toBe(false);
  });
});
