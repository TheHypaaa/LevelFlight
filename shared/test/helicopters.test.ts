import { describe, expect, it } from 'vitest';
import { DT, type GameEvent, type GameMode, HELI, HELI_GUN, HELI_ID, HELI_KIT, type Jet, MODE, Terrain, World, angleBetween, barrel, dist, fly, forward, isCrewed, len, muzzle, newFlightState, scale, sub, up, v3 } from '../src/index.ts';

const terrain = new Terrain(), reef = new Terrain('reef');
const match = (mode: GameMode, land = terrain, seed = 5) => new World(land, 5, seed, false, mode, 'day', { aces: 0, skill: 0.6 });
const helis = (w: World): Jet[] => [...w.jets.values()].filter((j) => j.rotor);
const run = (w: World, seconds: number, each?: () => void): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds * 60; i++) { w.step(); each?.(); all.push(...w.takeEvents()); } return all; };
/** A match with nobody but the helicopters. */
const alone = (w: World): World => { for (const j of [...w.jets.values()]) if (!j.rotor) w.removeJet(j.id); w.shipsFire = false; return w; };

describe('helicopters in a match', () => {
  it('fly beside the pilots, the same number for each team, without taking a seat', () => {
    for (const [mode, each] of [['dogfight', 1], ['carriers', 2], ['ground', 2], ['escort', 0], ['race', 0]] as [GameMode, number][]) {
      const w = match(mode), h = helis(w); expect([0, 1].map((t) => h.filter((j) => j.team === t).length)).toEqual([each, each]); expect([w.team(0).length, w.team(1).length]).toEqual([5, 5]);
      for (const j of h) { expect(j.id).toBeGreaterThanOrEqual(HELI_ID); expect(isCrewed(j.type)).toBe(false); expect(j.type).toBe(j.team ? 'alligator' : 'apache'); expect(j.ammo.reduce((a, b) => a + b, 0)).toBeGreaterThan(0); }
    }
    expect(helis(new World(terrain, 5, 1, true)).length).toBe(0); expect(helis(new World(terrain, 5, 1, false, 'dogfight', 'day', { noHelicopters: true })).length).toBe(0);
  });
  it('come back later than a jet does', () => {
    const w = match('dogfight'), j = helis(w)[0]; j.protectUntil = 0; w.damage(j, 999, 0, 'gun'); expect(j.alive).toBe(false); run(w, 20); expect(j.alive).toBe(false); run(w, 6); expect(j.alive).toBe(true);
  });
  it('stay low and off the ground, on every map', () => {
    for (const land of [terrain, reef, new Terrain('city'), new Terrain('fjords')]) for (const mode of ['dogfight', 'ground', 'carriers'] as GameMode[]) {
      const w = alone(match(mode, land)); let sum = 0, n = 0, low = Infinity, fast = 0;
      const events = run(w, 150, () => { for (const j of helis(w)) if (j.alive && !w.sites.some((s) => dist(s.place.pos, j.flight.pos) < 500)) { const p = j.flight.pos, h = p.y - land.surface(p.x, p.z); sum += h; n++; low = Math.min(low, h); fast = Math.max(fast, len(j.flight.vel)); } });
      expect(events.filter((e) => e.t === 'kill' && e.weapon === 'ground')).toEqual([]); expect(low).toBeGreaterThan(4); expect(sum / n).toBeLessThan(200); expect(fast).toBeGreaterThan(50); expect(fast).toBeLessThan(100);
    }
  });
  it('attack bases, sink destroyers and shoot at each other', () => {
    const hits = (w: World) => run(alone(w), 300).filter((e) => e.t === 'hit'), unopposed = (w: World) => { for (const j of helis(w)) if (j.team) w.removeJet(j.id); return w; }; let ground = 0, ships = 0, air = 0;
    for (const e of hits(unopposed(match('ground')))) if (e.t === 'hit' && e.victim >= 210) ground += e.damage; for (const e of hits(unopposed(match('carriers', reef)))) if (e.t === 'hit' && e.victim >= 200) ships += e.damage; for (const e of hits(match('dogfight', reef))) if (e.t === 'hit' && e.victim < 200) air += e.damage;
    expect(ground).toBeGreaterThan(200); expect(ships).toBeGreaterThan(100); expect(air).toBeGreaterThan(50);
  });
  it('repair at home when badly hit', () => {
    const w = alone(match('ground')), j = helis(w)[0]; run(w, 40); j.health = 30; run(w, 2); expect(j.rotor!.repairing).toBe(true);
  });
});

describe('the airframe', () => {
  const hover = () => { const s = newFlightState(); s.pos = v3(0, 100, 0); s.vel = v3(); return s; };
  it('leans forward to speed up, back to stop, and hovers level', () => {
    const s = hover(); for (let i = 0; i < 60; i++) fly(s, v3(0, 0, 80), 0, 0, 1); expect(forward(s.rot).y).toBeLessThan(-0.2); expect(s.vel.z).toBeGreaterThan(0.5);
    for (let i = 0; i < 60 * 30; i++) fly(s, v3(0, 0, 80), 0, 0, 1); expect(s.vel.z).toBeGreaterThan(70); for (let i = 0; i < 60; i++) fly(s, v3(), 0, 0, 1); expect(forward(s.rot).y).toBeGreaterThan(0.2);
    for (let i = 0; i < 60 * 40; i++) fly(s, v3(), 0, 0, 1); expect(len(s.vel)).toBeLessThan(0.5); expect(up(s.rot).y).toBeGreaterThan(0.999); expect(s.pos.y).toBeCloseTo(100, 0); expect(s.mode).toBe(MODE.air);
  });
  it('slides sideways and climbs straight up while the nose stays put', () => {
    const s = hover(); for (let i = 0; i < 60 * 8; i++) fly(s, v3(20, 0, 0), 10, 0, 1); expect(s.vel.x).toBeGreaterThan(15); expect(s.vel.y).toBeCloseTo(10, 0); const f = forward(s.rot); expect(Math.abs(Math.atan2(f.x, f.z))).toBeLessThan(0.1); expect(angleBetween(up(s.rot), v3(0, 1, 0))).toBeLessThan(HELI.tilt + 0.01);
  });
  it('turns on the spot no faster than its rotor allows', () => {
    const s = hover(); fly(s, v3(), 0, 3, 1); let most = 0; for (let i = 0; i < 60 * 6; i++) { const a = forward(s.rot); fly(s, v3(), 0, 3, 1); most = Math.max(most, angleBetween(a, forward(s.rot)) / DT); } expect(most).toBeLessThan(1.05); expect(Math.atan2(forward(s.rot).x, forward(s.rot).z)).toBeCloseTo(3, 1); expect(dist(s.pos, v3(0, 100, 0))).toBeLessThan(0.5);
  });
});

it('the gun aims away from the nose, within its limits, and rounds leave along the barrel', () => {
  const w = alone(match('dogfight', reef)); let away = 0, shots = 0;
  run(w, 300, () => { for (const j of helis(w)) { const t = j.rotor!.turret, k = HELI_KIT[j.type as 'apache']; expect(Math.abs(t.yaw)).toBeLessThanOrEqual(k.yaw + 1e-9); expect(t.pitch).toBeLessThanOrEqual(k.up + 1e-9); expect(t.pitch).toBeGreaterThanOrEqual(-k.down - 1e-9); if (j.firing && Math.abs(t.yaw) > 0.1) away++; }
    for (const b of w.bullets) if (b.age === 0 || b.age <= DT * 1.01) { const j = w.jets.get(b.owner)!; if (!j.alive) continue; shots++; expect(angleBetween(sub(b.vel, j.flight.vel), barrel(j.flight, j.rotor!.turret))).toBeLessThan(0.1); expect(dist(muzzle(j.type, j.flight, j.rotor!.turret), sub(b.pos, scale(b.vel, b.age)))).toBeLessThan(4); } });
  expect(shots).toBeGreaterThan(20); expect(away).toBeGreaterThan(20); expect(HELI_GUN.range).toBeLessThan(1500);
});
