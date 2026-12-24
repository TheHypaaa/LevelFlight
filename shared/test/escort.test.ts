import { describe, expect, it } from 'vitest';
import { DT, ESCORT, GUN, HALF, JETS, ROUTE_COUNT, type GameEvent, type Jet, type Team, Terrain, World, add, bomberPath, decodeSnapshot, dist, encodeSnapshot, forward, rotate, targetPoint, v3 } from '../src/index.ts';

const terrain = new Terrain();
/** A match with nobody but one parked pilot, so the bomber is left alone. */
const quiet = () => { const w = new World(terrain, 0, 3, false, 'escort'); w.addPlayer('Me', 'raptor', 0); return w; };
const bomber = (w: World): Jet => w.jets.get(w.escort!.bomber)!;
const until = (w: World, done: () => boolean, most = 400): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < most / DT && !done(); i++) { w.step(); all.push(...w.takeEvents()); } expect(done()).toBe(true); return all; };

describe('the bomber\'s path', () => {
  it.each(Array.from({ length: ROUTE_COUNT }, (_, r) => r))('route %i stays inside the map, clear of the hills, and passes over the target', (r) => {
    for (const team of [0, 1] as Team[]) {
      const p = bomberPath(r, team), goal = targetPoint(team); let near = Infinity;
      for (let m = 0; m < p.length + ESCORT.pause * ESCORT.speed; m += 30) {
        const { pos, rot, dir } = p.at(m); expect(Math.max(Math.abs(pos.x), Math.abs(pos.z))).toBeLessThan(HALF); expect(pos.y - terrain.surface(pos.x, pos.z)).toBeGreaterThan(200);
        expect(dist(forward(rot), dir)).toBeLessThan(0.02); near = Math.min(near, Math.hypot(pos.x - goal.x, pos.z - goal.z));
      }
      expect(near).toBeLessThan(40);
    }
  });
  it('is the same length for both teams', () => { for (let r = 0; r < ROUTE_COUNT; r++) expect(Math.abs(bomberPath(r, 0).length - bomberPath(r, 1).length)).toBeLessThan(45); });
});

describe('bomber escort', () => {
  it('scores full points for an untouched bomber, drops the bombs on the base and swaps sides', () => {
    const w = quiet(); expect(w.escort).toMatchObject({ round: 0, team: 0, state: 'flying' });
    const e = until(w, () => w.escort!.round === 1); expect(w.score).toEqual([200, 0]);
    expect(e.filter((x) => x.t === 'roundOver')).toMatchObject([{ team: 0, struck: true, points: 200 }]);
    const booms = e.filter((x) => x.t === 'boom' && x.kind === 'bomb'); expect(booms.length).toBe(ESCORT.bombs); for (const b of booms) if (b.t === 'boom') expect(dist(b.pos, targetPoint(0))).toBeLessThan(200);
    expect(w.escort).toMatchObject({ round: 1, team: 1, state: 'flying' }); expect([...w.jets.values()].filter((j) => JETS[j.type].bomber).length).toBe(1);
    until(w, () => w.phase === 'ended'); expect(w.score).toEqual([200, 200]);
    until(w, () => w.phase === 'live'); expect(w.escort).toMatchObject({ round: 0, team: 0 }); expect(w.score).toEqual([0, 0]);
  });
  it('gives points for the distance when the bomber is shot down, and none for kills', () => {
    const w = quiet(), foe = w.addPlayer('Foe', 'eagle', 1); until(w, () => w.escort!.progress > 0.5);
    w.damage(bomber(w), 9999, foe.id, 'gun'); expect(w.score).toEqual([0, 0]); expect(foe.kills).toBe(1);
    w.step(); expect(w.score).toEqual([50, 0]); expect(w.escort!.state).toBe('lost'); expect(w.takeEvents().some((x) => x.t === 'roundOver' && !x.struck)).toBe(true);
    for (let i = 0; i < 5 / DT; i++) w.step(); expect(bomber(w).alive).toBe(false);
  });
  it('cannot be undone once the bombs are away', () => {
    const w = quiet(); until(w, () => w.escort!.state === 'struck'); w.damage(bomber(w), 9999, 0, 'gun'); expect(bomber(w).alive).toBe(true);
  });
  it('does not count the bomber as a pilot', () => {
    const w = new World(terrain, 5, 9, false, 'escort'); expect([w.team(0).length, w.team(1).length]).toEqual([5, 5]);
    const me = w.addPlayer('Me', 'falcon', 0); expect([w.team(0).length, w.team(1).length]).toEqual([5, 5]); expect(bomber(w)).toBeDefined();
    w.removePlayer(me.id); expect(w.team(0).length).toBe(5); expect([...w.jets.values()].filter((j) => !JETS[j.type].uncrewed).length).toBe(11);
  });
  it('can be hit in the wing, not only in the middle', () => {
    const w = quiet(), foe = w.addPlayer('Foe', 'falcon', 1); for (let i = 0; i < 60; i++) w.step(); const b = bomber(w), full = b.health;
    // Alongside its path, level with a wing tip and flying the same way.
    const at = add(b.flight.pos, rotate(b.flight.rot, v3(17, 0, -300))); foe.flight.pos = at; foe.flight.rot = { ...b.flight.rot }; foe.flight.vel = { ...b.flight.vel }; foe.flight.mode = 0; foe.flight.gear = 0;
    foe.input.gun = true; for (let i = 0; i < 30; i++) { foe.flight.rot = { ...b.flight.rot }; w.step(); } expect(full - b.health).toBeGreaterThan(GUN.damage * 2);
  });
  it('survives the trip over the network', () => {
    const w = new World(terrain, 5, 9, false, 'escort'); for (let i = 0; i < 600; i++) w.step(); w.escort!.route = 2;
    const got = decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap.escort!; expect(got).toMatchObject({ ...w.escort, progress: expect.closeTo(w.escort!.progress, 3) });
    expect(decodeSnapshot(encodeSnapshot(new World(terrain, 1).snapshot(), null)).snap.escort).toBeUndefined();
  });
  it('is won by hunters some of the time and by the escort some of the time', () => {
    let struck = 0, rounds = 0; for (let s = 0; s < 6; s++) { const w = new World(terrain, 5, 900 + s, false, 'escort'); for (const e of until(w, () => w.phase === 'ended')) if (e.t === 'roundOver') { rounds++; if (e.struck) struck++; } }
    expect(rounds).toBe(12); expect(struck).toBeGreaterThan(1); expect(struck).toBeLessThan(11);
  });
});
