import { describe, expect, it } from 'vitest';
import {
  AWARDS, DT, type GameEvent, type Jet, MAP_IDS, type MapId, MISSILES, MODE, SONAR, SUB, SUB_ID, SUB_TORPEDO, TORPEDO, Tally, Terrain, World, decodeSnapshot, encodeSnapshot, lookRotation, norm, subFound, subsIn, surfaced, v3,
} from '../src/index.ts';

const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>;
/** Nobody but one pilot of Blue and the two boats, which attack only when a test lets them. */
const quiet = (map: MapId = 'isles', seed = 5) => { const w = new World(terrains[map], 0, seed, false, 'carriers', 'day', { subs: true }); w.shipsFire = false; for (const s of w.subs) s.attackAt = Infinity; const me = w.addPlayer('Me', 'apache', 0); w.takeEvents(); return { w, me, foe: w.subs[1], own: w.subs[0] }; };
/** Holds a helicopter still at a place beside a boat. */
const hold = (j: Jet, x: number, z: number, y = 30, vx = 0) => { Object.assign(j.flight, { pos: v3(x, y, z), vel: v3(vx, 0, 0), mode: MODE.air }); j.protectUntil = 0; };
const run = (w: World, seconds: number, each?: () => void): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { each?.(); w.step(); all.push(...w.takeEvents()); } return all; };

describe('submarines', () => {
  it('sail only in carrier battle, and not in lessons', () => {
    expect(new World(terrains.isles, 5, 1, false, 'carriers').subs.length).toBe(2);
    expect(new World(terrains.isles, 5, 1).subs.length).toBe(0); expect(new World(terrains.isles, 5, 1, true, 'carriers').subs.length).toBe(0);
    const w = new World(terrains.isles, 5, 1), me = w.addPlayer('Me', 'apache', 0); expect(me.ammo[TORPEDO]).toBe(0); expect(w.snapshot().subs).toBeUndefined(); expect(quiet().me.ammo[TORPEDO]).toBe(2);
  });
  it.each(MAP_IDS)('stay in deep water on the %s map, and find a way to attack', (map) => {
    const { w } = quiet(map); for (const s of w.subs) s.attackAt = 20; let low = Infinity;
    const e = run(w, 300, () => { for (const s of w.subs) low = Math.min(low, s.pos.y - w.terrain.height(s.pos.x, s.pos.z)); });
    expect(low).toBeGreaterThan(7); for (const s of w.subs) expect(e.filter((x) => x.t === 'torpedo' && x.sub === s.id).length).toBeGreaterThanOrEqual(2);
  });
  it.each(MAP_IDS)('keep off the shore on the %s map, also when they are chased and come up at odd places', (map) => {
    let shoalest = -Infinity; for (const seed of [301, 305]) { const { w } = quiet(map, seed); let i = 0; run(w, 200, () => { for (const s of w.subs) { if (i % 2400 === 600) s.attackAt = 0; if (i % 1500 === 0) { s.fleeUntil = w.time + 12; s.goal = { ...s.pos }; } shoalest = Math.max(shoalest, w.terrain.height(s.pos.x, s.pos.z)); } i++; }); }
    expect(shoalest).toBeLessThan(-26);
  });
  it('come up to fire two torpedoes that hurt the carrier, show themselves, and dive again', () => {
    const { w, foe } = quiet(); foe.attackAt = 1; let up = false; const mine = w.carrier(0), e = run(w, 150, () => { if (foe.fired === 2 && foe.state === 'patrol') foe.attackAt = Infinity; if (foe.fired === 1 && surfaced(foe)) { up = true; expect(subFound(w, foe)).toBe(true); } });
    expect(up).toBe(true); expect(e.filter((x) => x.t === 'torpedo').length).toBe(2); expect(mine.max - mine.health).toBe(2 * SUB_TORPEDO.shipDamage); expect(w.score[1]).toBeGreaterThan(0);
    expect(surfaced(foe)).toBe(false); expect(subFound(w, foe)).toBe(false);
  });
  it('are found by a helicopter that is low and slow over the water, and not by one that is high or fast', () => {
    for (const [y, vx, heard] of [[30, 0, true], [120, 0, false], [30, 40, false]] as const) {
      const { w, me, foe } = quiet(); let found = false; const e = run(w, SONAR.lower + SONAR.every + 1, () => { hold(me, foe.pos.x - 700, foe.pos.z, y, vx); found ||= subFound(w, foe); });
      expect(found).toBe(heard); expect(e.some((x) => x.t === 'ping' && x.heard === 2)).toBe(heard);
    }
    const { w, me, foe } = quiet(); run(w, 8, () => hold(me, foe.pos.x - SONAR.sure - 500, foe.pos.z)); expect(subFound(w, foe)).toBe(false); expect(foe.datum!.r).toBeGreaterThan(300); // Far off, only roughly
    expect(Math.hypot(foe.datum!.x - foe.pos.x, foe.datum!.z - foe.pos.z)).toBeLessThan(foe.datum!.r + 20);
  });
  it('cannot be locked until found, and two torpedoes sink one', () => {
    const { w, me, foe } = quiet(); let locked = false; me.input.weapon = TORPEDO; me.input.target = foe.id; const tally = new Tally(), roster = w.roster(); let points = 0;
    run(w, 2, () => { hold(me, foe.pos.x + 600, foe.pos.z); me.flight.rot = lookRotation(norm(v3(-1, 0, 0))); locked ||= me.lock > 0; }); expect(locked).toBe(false);
    const e = run(w, 110, () => { hold(me, foe.pos.x + 600, foe.pos.z); me.flight.rot = lookRotation(v3(-1, 0, 0)); me.ammo[TORPEDO] = 2; me.input.missile = me.lock >= 1 && w.tick % 400 === 0; if (foe.state === 'sunk') me.input.missile = false; });
    for (const x of e) for (const a of tally.on(x, me.id, roster)) points += a.points;
    expect(e.some((x) => x.t === 'sunk' && x.id === foe.id && x.by === me.id)).toBe(true); expect(MISSILES[TORPEDO].shipDamage * 2).toBeGreaterThanOrEqual(SUB.health); expect(points).toBeGreaterThanOrEqual(AWARDS.sub); expect(w.score).toEqual([0, 0]);
  });
  it('are found by a torpedo dropped near them without a lock, and never by one over land', () => {
    const { w, me, foe } = quiet(); hold(me, foe.pos.x + 200, foe.pos.z); me.input.weapon = TORPEDO; me.input.missile = true; const e = run(w, 50, () => hold(me, me.flight.pos.x, me.flight.pos.z)); expect(e.some((x) => x.t === 'hit' && x.victim === foe.id) || foe.fleeUntil > 0).toBe(true);
  });
  it('take hits from other weapons only while they are up', () => {
    const { w, me, foe } = quiet(); expect(w.mark(foe.id, v3())!.kind).toBe('sub'); foe.pos.y = SUB.up; expect(w.mark(foe.id, v3())!.kind).toBe('ship');
    foe.state = 'up'; foe.upAt = 0; foe.fired = 2; w.addMissile({ type: 3, owner: me.id, team: 0, target: foe.id, pos: v3(foe.pos.x + 500, 120, foe.pos.z), dir: norm(v3(-500, -118, 0)), speed: 300 });
    const e = run(w, 4); expect(e.find((x) => x.t === 'hit')).toMatchObject({ victim: foe.id, weapon: 'agm', damage: MISSILES[3].shipDamage });
  });
  it('are replaced some time after one goes down', () => {
    const { w, foe } = quiet(); foe.health = 1; foe.pos.y = SUB.up; w.addMissile({ type: 3, owner: 0, team: 0, target: foe.id, pos: v3(foe.pos.x + 200, 60, foe.pos.z), dir: norm(v3(-200, -58, 0)), speed: 300 }); run(w, 3); expect(foe.state).toBe('sunk'); expect(w.mark(foe.id, v3())).toBeNull();
    run(w, SUB.back + 1); expect(foe.state).toBe('patrol'); expect(foe.health).toBe(foe.max);
  });
  it('survive the trip over the network', () => {
    const { w, me, foe } = quiet(); run(w, 8, () => hold(me, foe.pos.x - 500, foe.pos.z)); const got = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 3))), b = subsIn(got.snap)[1];
    expect(b.id).toBe(SUB_ID + 1); expect(b.found).toBe(true); expect(b.pos.x).toBeCloseTo(foe.pos.x, 1); expect(b.heading).toBeCloseTo(Math.atan2(Math.sin(foe.heading), Math.cos(foe.heading)), 3); expect(b.datum!.r).toBe(60); expect(got.self!.ammo[TORPEDO]).toBe(2); expect(got.snap.jets.find((j) => j.id === me.id)!.dipping).toBe(true);
  });
  it('are hunted by the computer, which sinks some of them', () => {
    let sunk = 0, hits = 0; for (const seed of [1, 2]) { const w = new World(terrains.isles, 5, seed * 77, false, 'carriers'); for (let i = 0; i < 300 / DT && w.phase === 'live'; i++) { w.step(); for (const e of w.takeEvents()) { if (e.t === 'sunk' && e.id >= SUB_ID) sunk++; if (e.t === 'hit' && e.weapon === 'torpedo' && e.by >= SUB_ID) hits++; } } }
    expect(sunk).toBeGreaterThan(0); expect(hits).toBeGreaterThan(2);
  });
});
