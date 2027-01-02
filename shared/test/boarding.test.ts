import { describe, expect, it } from 'vitest';
import { BOARDING, CARRIERS, DECK_HEIGHT, DT, Ground, ISLAND, MODE, SITES, SOLDIER, SQUARES, type GameEvent, type Jet, type SkyId, Terrain, World, decodeSnapshot, encodeSnapshot, footing, fromShip, qAxis, standing, standsAt, toShip, useSea, v3 } from '../src/index.ts';

const terrain = new Terrain('isles');
/** A tiltrotor standing on the enemy carrier, with its pilot about to get out. */
function landed(seed = 3, x = 4, z = -60, sky: SkyId = 'day'): { w: World; j: Jet } {
  const w = new World(terrain, 0, seed, false, 'carriers', sky, { noHelicopters: true, tankers: false }); w.boards = true; const j = w.addPlayer('Test', 'osprey', 0), c = CARRIERS.find((k) => k.team === 1)!;
  w.shipsFire = false; Object.assign(j.flight, { pos: fromShip(c, v3(x, 1.98, z)), vel: v3(), rot: qAxis(v3(0, 1, 0), c.heading), mode: MODE.roll, gear: 1, vtol: 1 }); j.flown = true; return { w, j };
}
const run = (w: World, s: number): GameEvent[] => { const out: GameEvent[] = []; for (let i = 0; i < s / DT; i++) { w.step(); out.push(...w.takeEvents()); } return out; };
const out = (w: World, j: Jet): void => { j.input.hover = true; j.input.gear = true; j.input.throttle = 0.2; run(w, 0.1); j.input.walk = { ...standing(), use: true }; run(w, 0.05); j.input.walk = standing(); run(w, 0.05); };

describe('walking on a carrier', () => {
  const g = new Ground();
  it('leads from the deck through both doors to the computers', () => {
    for (const from of [v3(5, 0, -82), v3(25, 0, -60), v3(28, 0, -130)]) { const way = g.path(from, v3(23.5, 0, -93.5)); expect(way.length).toBeGreaterThan(1); let at = from; for (const p of way) { expect(g.straight(at, p)).toBe(true); at = p; } }
  });
  it('can reach every target', () => { for (const s of SITES) expect(g.path(v3(0, 0, -60), v3(s.x - (s.id === 'computers' ? 0 : 3), 0, s.z + (s.id === 'computers' ? 2 : 0))).length).toBeGreaterThan(0); });
  it('has no wall thin enough for a path to slip through', () => {
    for (let k = 0; k < SQUARES.along - 1; k++) for (let i = 0; i < SQUARES.across - 1; i++) if (g.open(i, k)) { const at = (a: number, b: number) => v3(SQUARES.x + a + 0.5, 0.5, SQUARES.z + b + 0.5); for (const [a, b] of [[i + 1, k], [i, k + 1]]) if (g.open(a, b)) expect(g.sees(at(i, k), at(a, b)), `${i} ${k}`).toBe(true); }
  });
  it('keeps people out of walls and on the deck', () => {
    const p = v3(17.3, 0, -90); g.clear(p, 0.32); expect(p.x < 17.2 - 0.3 || p.x > 17.5 + 0.3).toBe(true); const q = v3(60, 0, 0); g.clear(q, 0.32); expect(q.x).toBeLessThan(34);
    expect(g.sees(v3(10, 1.6, -95), v3(23, 1.6, -95))).toBe(false); expect(g.sees(v3(10, 1.6, ISLAND.doors.port.z), v3(20, 1.6, ISLAND.doors.port.z))).toBe(true);
  });
});
describe('boarding', () => {
  it('starts only on the enemy carrier, and only where it is allowed', () => {
    const a = landed(); a.w.boards = false; out(a.w, a.j); expect(a.w.boarding).toBe(null);
    const b = landed(); out(b.w, b.j); expect(b.w.boarding!.pilot).toBe(b.j.id); expect(b.w.boarding!.soldiers.filter((s) => s.team === 0).length).toBe(1 + BOARDING.squad);
    const c = landed(); c.j.flight.pos = fromShip(CARRIERS.find((k) => k.team === 0)!, v3(4, 1.98, -60)); out(c.w, c.j); expect(c.w.boarding).toBe(null);
  });
  it('walks where the player looks, and takes cover with the crouch button', () => {
    const { w, j } = landed(); out(w, j); const b = w.boarding!, me = b.soldiers.find((s) => s.pilot !== null)!; b.soldiers = b.soldiers.filter((s) => s.team === 0); const from = { ...me.pos };
    j.input.walk = { ...standing(CARRIERS.find((k) => k.team === 1)!.heading - Math.PI / 2), z: 1 }; run(w, 2); expect(me.pos.x - from.x).toBeLessThan(-SOLDIER.walk * 1.6); expect(Math.abs(me.pos.z - from.z)).toBeLessThan(0.2);
    j.input.walk = { ...standing(), crouch: true }; run(w, 0.5); expect(me.crouch).toBe(1);
  });
  it('blows up a target with a charge, which costs the carrier health', () => {
    const { w, j } = landed(); out(w, j); const b = w.boarding!, me = b.soldiers.find((s) => s.pilot !== null)!; b.soldiers = b.soldiers.filter((s) => s.team === 0); me.pos = v3(26, 0, -4.5);
    const before = w.carrier(1).health; j.input.walk = { ...standing(), use: true }; const set = run(w, BOARDING.set + 0.2); expect(set.some((e) => e.t === 'charge' && !e.gone)).toBe(true); me.pos = v3(10, 0, -4.5); j.input.walk = standing();
    const gone = run(w, BOARDING.fuse + 0.2); expect(gone.some((e) => e.t === 'charge' && e.gone && e.site === 'fuel')).toBe(true); expect(before - w.carrier(1).health).toBe(BOARDING.damage);
  });
  it('lets the player die on deck and start again in a fresh aircraft', () => {
    const { w, j } = landed(); out(w, j); w.boarding!.soldiers.find((s) => s.pilot !== null)!.health = -99; const e = run(w, 0.1); expect(e.some((x) => x.t === 'kill' && x.victim === j.id && x.weapon === 'rifle')).toBe(true); expect(w.boarding!.pilot).toBe(null);
    run(w, 6); expect(j.alive).toBe(true); expect(j.squad).toBe(BOARDING.squad); expect(toShip(CARRIERS.find((k) => k.team === 0)!, j.flight.pos).y).toBeLessThan(DECK_HEIGHT);
  });
  it('brings the pilot and whoever is left back into the aircraft', () => {
    const { w, j } = landed(); out(w, j); const b = w.boarding!; b.soldiers = b.soldiers.filter((s) => s.team === 0).slice(0, 3); const me = b.soldiers.find((s) => s.pilot !== null)!, at = toShip(b.carrier, j.flight.pos), d = Math.hypot(at.x - me.pos.x, at.z - me.pos.z); run(w, 0.5); expect(b.snapshot(w).foot!.use).toBe(null); me.pos.x += ((at.x - me.pos.x) / d) * 2; me.pos.z += ((at.z - me.pos.z) / d) * 2; j.input.walk = { ...standing(), use: true }; const e = run(w, BOARDING.enter + 0.2);
    expect(e.some((x) => x.t === 'foot' && !x.out)).toBe(true); expect(j.squad).toBe(2); expect(b.pilot).toBe(null); run(w, 0.5); expect(b.pilot).toBe(null); // Holding the button on does not bring them straight out again
  });
  it('goes up and down with the deck in a storm, people, aircraft and all, and shoots where the sights point', () => {
    const { w, j } = landed(3, 4, -60, 'storm'); run(w, 2); expect(j.alive).toBe(true); expect(j.flight.mode).toBe(MODE.roll); out(w, j); const b = w.boarding!, me = b.soldiers.find((s) => s.pilot !== null)!; expect(b.pilot).toBe(j.id);
    const foe = b.soldiers.find((s) => s.team === 1)!; b.soldiers = [me, foe]; foe.mind = null; me.pos = v3(8, 0, 110); foe.pos = v3(8, 0, 50); let low = Infinity, high = -Infinity, hits = 0;
    for (let i = 0; i < 20 / DT; i++) {
      const s = b.snapshot(w), eye = s.foot!.eye, him = s.soldiers.find((o) => !o.mine)!.pos, d = v3(him.x - eye.x, him.y + 1.2 - eye.y, him.z - eye.z), deck = footing(him)!.height; low = Math.min(low, deck); high = Math.max(high, deck);
      expect(him.y).toBeCloseTo(deck, 5); expect(eye.y - footing(eye)!.height).toBeCloseTo(SOLDIER.tall - 0.14, 1); expect(j.flight.pos.y - footing(j.flight.pos)!.height).toBeCloseTo(standsAt(j.spec), 5);
      foe.health = 100; foe.pos.x = 8; foe.pos.z = 50; j.input.walk = { ...standing(Math.atan2(d.x, d.z)), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), aim: true, fire: me.aim === 1 && i % 20 === 0 }; w.step(); hits += w.takeEvents().filter((e) => e.t === 'shot' && e.hit === 'soldier').length;
    }
    expect(high - low).toBeGreaterThan(1.5); expect(hits).toBeGreaterThan(50); useSea(0);
  });
  it('has both sides fight', () => {
    const { w, j } = landed(5, 6, -75); out(w, j); const e = run(w, 40); expect(e.filter((x) => x.t === 'shot').length).toBeGreaterThan(30); expect(e.some((x) => x.t === 'fell')).toBe(true);
  });
  it('is left out of what goes over the network', () => { const { w, j } = landed(); out(w, j); expect(decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(j, 0))).snap.boarding).toBeUndefined(); });
});
