import { describe, expect, it } from 'vitest';
import { ACES, isCrewed, ANTISHIP, type Difficulty, type GameEvent, type GameMode, type Jet, type MatchRules, MODE, Terrain, World, dist, lookRotation, newFlightState, norm, preset, scale, sub, v3 } from '../src/index.ts';

const terrain = new Terrain();
const match = (difficulty: Difficulty, mode: GameMode = 'dogfight', rules: MatchRules = {}) => { const w = new World(terrain, 5, 11, false, mode, 'day', { difficulty, ...rules }), me = w.addPlayer('Me', 'falcon', 0); return { w, me }; };
const bots = (w: World, team: number) => w.team(team as 0 | 1).filter((j) => j.bot);
const place = (j: Jet, x: number, y: number, z: number, to = v3(0, 0, 1), speed = 230) => { j.flight = newFlightState(); j.flight.pos = v3(x, y, z); j.flight.rot = lookRotation(to); j.flight.vel = scale(norm(to), speed); j.flown = true; j.protectUntil = 0; };
const run = (w: World, seconds: number, each?: () => void): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds * 60; i++) { each?.(); w.step(); all.push(...w.takeEvents()); } return all; };

describe('difficulty', () => {
  it('makes the enemy better, and leaves your own team as it is', () => {
    const mean = (d: Difficulty, team: number) => { const b = bots(match(d).w, team); return b.reduce((n, j) => n + j.bot!.skill, 0) / b.length; };
    expect(mean('easy', 1)).toBeLessThan(mean('normal', 1)); expect(mean('normal', 1)).toBeLessThan(mean('hard', 1)); expect(mean('hard', 1)).toBeLessThan(mean('elite', 1)); for (const d of ['easy', 'elite'] as Difficulty[]) for (const j of bots(match(d).w, 0)) { expect(j.bot!.skill).toBeGreaterThanOrEqual(0.3); expect(j.bot!.skill).toBeLessThanOrEqual(0.7); }
  });
  it('decides how many aces the enemy has', () => {
    for (const [d, n] of [['easy', 0], ['normal', 1], ['hard', 2], ['elite', 3]] as [Difficulty, number][]) { const { w } = match(d); expect(bots(w, 1).filter((j) => j.bot!.ace).length).toBe(n); expect(bots(w, 0).some((j) => j.bot!.ace)).toBe(false); }
  });
  it('wins more matches for the better side', () => {
    let better = 0; for (let seed = 1; seed <= 3; seed++) { const w = new World(terrain, 5, seed, false, 'dogfight', 'day', { aces: 0 }); while (w.phase === 'live') { for (const j of w.jets.values()) j.bot!.skill = j.team ? 0.95 : 0.05; w.step(); w.takeEvents(); } better += w.score[1] - w.score[0]; }
    expect(better / 3).toBeGreaterThan(4);
  });
});

describe('aces', () => {
  it('keep their name, jet and style through a match, one of each', () => {
    const { w } = match('elite'), seen = new Set<string>(); run(w, 90);
    for (const j of bots(w, 1)) if (j.bot!.ace) { const a = ACES[j.bot!.ace]; expect(j.name).toBe(a.name); expect(j.type).toBe(a.jet); expect(j.bot!.style).toBe(a.style); seen.add(j.name); }
    expect(seen.size).toBe(3); expect(w.roster().filter((r) => r.ace).length).toBe(3);
  });
  it('announce themselves to the person they go for', () => {
    const { w, me } = match('normal'), ace = bots(w, 1).find((j) => j.bot!.ace)!; for (const j of [...w.jets.values()]) if (j !== me && j !== ace) w.jets.delete(j.id);
    place(me, 0, 3000, 0); place(ace, 0, 3000, 3500, v3(0, 0, -1)); expect(run(w, 3).filter((e) => e.t === 'ace')).toEqual([{ t: 'ace', id: ace.id, target: me.id }]);
  });
  it('step down when a person joins their team', () => {
    const w = new World(terrain, 5, 3, false, 'dogfight', 'day', { difficulty: 'elite' }); expect(bots(w, 0).filter((j) => j.bot!.ace).length).toBe(3);
    w.addPlayer('Me', 'falcon', 0); expect(bots(w, 0).some((j) => j.bot!.ace)).toBe(false); expect(w.roster().filter((r) => r.team === 0).every((r) => !Object.values(ACES).some((a) => a.name === r.name))).toBe(true);
  });
});

describe('wingmen', () => {
  it('belong to a person, and leave with them', () => {
    const { w, me } = match('normal'); const wings = (w: World) => w.roster().filter((r) => isCrewed(r.type) && r.wing !== undefined); expect(wings(w).filter((r) => r.wing === me.id).length).toBe(2); w.removePlayer(me.id); expect(wings(w).length).toBe(0);
    expect(wings(match('normal', 'carriers').w).length).toBe(1);
  });
  /** The person, one wingman and at most one enemy, high above everything. */
  const trio = (foe: boolean) => {
    const { w, me } = match('normal'), wing = bots(w, 0).find((j) => j.bot!.lead === me.id)!, enemy = bots(w, 1).find((j) => !j.bot!.ace)!;
    for (const j of [...w.jets.values()]) if (j !== me && j !== wing && !(foe && j === enemy)) w.jets.delete(j.id);
    place(me, 0, 3000, 0); place(wing, 900, 2900, -1200); return { w, me, wing, enemy };
  };
  it('fly beside their leader when there is nobody to fight', () => {
    const { w, me, wing } = trio(false); for (const j of [me, wing]) j.flight.pos.z -= 3000; /* Clear of the edge of the map, where bots turn back */ let far = 0; run(w, 30, () => { me.input.throttle = 0.8; if (w.time > 24) far = Math.max(far, dist(me.flight.pos, wing.flight.pos)); }); expect(far).toBeLessThan(450);
  });
  it('go for whoever is behind their leader, and say so', () => {
    const { w, me, wing, enemy } = trio(true); place(enemy, 0, 3000, -900); enemy.bot!.target = me.id; enemy.input.target = me.id; const e = run(w, 4);
    expect(wing.bot!.target).toBe(enemy.id); expect(e.some((x) => x.t === 'radio' && x.from === wing.id && x.to === me.id && x.line === 'cover')).toBe(true);
  });
});

describe('what bots carry', () => {
  it('suits the mode and the job', () => {
    const w = new World(terrain, 5, 5, false, 'carriers', 'day', { aces: 0 }); for (const t of [0, 1]) expect(bots(w, t).filter((j) => j.caps[ANTISHIP] > 0).length).toBe(3);
    expect(bots(new World(terrain, 5, 5, false, 'dogfight'), 0).every((j) => j.caps[ANTISHIP] === 0)).toBe(true);
  });
  it('stays as it is once somebody chose it', () => {
    const w = new World(terrain, 5, 5), j = bots(w, 0)[0]; w.setJet(j.id, 'eagle', preset('eagle', 'ground')); w.spawn(j); expect(j.type).toBe('eagle'); expect(j.loadout).toEqual(preset('eagle', 'ground')); expect(j.bot!.ace).toBeNull();
  });
  it.each(['carriers', 'ground'] as GameMode[])('gets used in %s', (mode) => {
    const w = new World(terrain, 5, 9, false, mode, 'day', { aces: 0 }), used = new Set<number>(); for (const e of run(w, 150)) if (e.t === 'launch') used.add(e.weapon); expect([...used].filter((k) => k >= ANTISHIP).length).toBeGreaterThan(mode === 'ground' ? 1 : 0);
  });
});

it('a hurt bot goes home for repairs and comes back', () => {
  const w = new World(terrain, 1, 3, false, 'dogfight', 'day', { skill: 0.9, aces: 0 }), [j, foe] = [bots(w, 0)[0], bots(w, 1)[0]]; w.jets.delete(foe.id); const home = w.carrier(0);
  place(j, home.x + 2500, 900, home.z + 2500, sub(v3(home.x), v3(home.x + 2500))); j.health = 20; let was = false; run(w, 75, () => { was ||= j.bot!.homing; }); expect(was).toBe(true); expect(j.health).toBeGreaterThan(j.spec.health * 0.7); expect(j.bot!.homing).toBe(false); expect(j.flight.mode).toBe(MODE.air);
});
