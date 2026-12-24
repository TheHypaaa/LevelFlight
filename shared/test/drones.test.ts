import { describe, expect, it } from 'vitest';
import {
  AGM, CCA_ID, DRONE_ID, DT, type GameEvent, type GameMode, HEAT, JETS, type Jet, JET_IDS, MAP_IDS, type MapId, MODE, NO_TARGET, ORDER, RADAR, SHIP_ID, SWARM, Tally, type Team, Terrain, World, dist, isAttackDrone, isCca, len, lookRotation, newFlightState, norm, v3,
} from '../src/index.ts';

const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>, terrain = terrains.isles;
const ccas = (w: World, t?: Team): Jet[] => [...w.jets.values()].filter((j) => isCca(j) && (t === undefined || j.team === t));
const swarm = (w: World): Jet[] => [...w.jets.values()].filter(isAttackDrone);
const place = (j: Jet, x: number, y: number, z: number, dir = v3(0, 0, 1), speed = 230) => { const d = norm(dir); j.flight = { ...newFlightState(), pos: v3(x, y, z), rot: lookRotation(d), vel: v3(d.x * speed, d.y * speed, d.z * speed), mode: MODE.air, gear: 0, engine: 1 }; j.flown = true; j.protectUntil = 0; j.alive = true; j.health = j.spec.health; };
const run = (w: World, seconds: number, each?: () => void): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { each?.(); w.step(); all.push(...w.takeEvents()); } return all; };
/** A pilot who flies level, one of their CCAs, and one enemy that does nothing. Nobody else. */
function trio(mode: GameMode = 'dogfight', foeAt = v3(0, 2500, 3500)) {
  const w = new World(terrain, 5, 6, false, mode, 'day', { swarm: false }), me = w.addPlayer('Me', 'raptor', 0), cca = ccas(w, 0).find((j) => j.bot!.lead === me.id)!, foe = w.team(1)[0];
  for (const j of [...w.jets.values()]) if (![me, cca, foe].includes(j)) w.jets.delete(j.id);
  const hold = () => { me.flight.pos.y = 2500; me.flight.vel = v3(0, 0, 230); foe.flight.pos = { ...foeAt }; foe.flight.vel = v3(0, 0, 60); foe.input.target = NO_TARGET; foe.input.missile = foe.input.gun = false; };
  place(me, 0, 2500, -2000); place(cca, 300, 2500, -2200); place(foe, foeAt.x, foeAt.y, foeAt.z); foe.bot!.drone = 60; w.takeEvents(); return { w, me, cca, foe, hold };
}

/** A pilot who flies level, a wingman with a pilot of their own, and one enemy that does nothing. */
function pair(mode: GameMode = 'dogfight', foeAt = v3(0, 2500, 3500)) {
  const w = new World(terrain, 5, 6, false, mode, 'day', { swarm: false, ccas: 0, noHelicopters: true }), me = w.addPlayer('Me', 'raptor', 0), wing = w.team(0).find((j) => j.bot?.lead === me.id)!, foe = w.team(1)[0];
  for (const j of [...w.jets.values()]) if (![me, wing, foe].includes(j)) w.jets.delete(j.id);
  const hold = () => { me.flight.pos.y = 2500; me.flight.vel = v3(0, 0, 230); foe.flight.pos = { ...foeAt }; foe.flight.vel = v3(0, 0, 60); foe.input.target = NO_TARGET; foe.input.missile = foe.input.gun = false; };
  place(me, 0, 2500, -2000); place(wing, 300, 2500, -2200); place(foe, foeAt.x, foeAt.y, foeAt.z); foe.bot!.drone = 60; w.takeEvents(); return { w, me, wing, foe, hold };
}
describe('Wingmen with a pilot', () => {
  it('attack what they are told to, on the ground and at sea too', () => {
    const { w, me, wing, foe, hold } = pair('dogfight', v3(6000, 2500, 0)); wing.spec = { ...wing.spec, radarPower: 3 }; run(w, 2, hold); expect(wing.bot!.target).toBe(NO_TARGET); // Too far from their leader
    me.input.order = ORDER.attack; me.input.orderTarget = foe.id; run(w, 0.1, hold); expect(wing.bot!.target).toBe(foe.id);
    for (const mode of ['ground', 'carriers'] as const) {
      const p = pair(mode); p.w.jets.delete(p.foe.id); const at = mode === 'ground' ? p.w.targets.find((s) => s.team === 1)!.id : p.w.ships.find((s) => s.team === 1)!.id; run(p.w, 2, p.hold); expect(p.wing.bot!.target).toBe(NO_TARGET);
      p.me.input.order = ORDER.attack; p.me.input.orderTarget = at; run(p.w, 0.1, p.hold); expect(p.wing.bot!.target).toBe(at);
    }
  });
  it('come back beside their leader and hold their fire', () => {
    const { w, me, wing, foe, hold } = pair('dogfight', v3(0, 2500, 1200)); wing.spec = { ...wing.spec, radarPower: 3 }; run(w, 2, hold); expect(wing.bot!.target).toBe(foe.id);
    place(me, 0, 2500, -6400); place(wing, 1800, 2500, -5400, v3(1, 0, 0)); me.input.order = ORDER.regroup; const log = run(w, 42, () => { hold(); expect(wing.input.missile || wing.input.gun).toBe(false); });
    expect(wing.bot!.target).toBe(NO_TARGET); expect(dist(wing.flight.pos, me.flight.pos)).toBeLessThan(320); expect(log.some((e) => e.t === 'launch' && e.id === wing.id)).toBe(false);
    me.input.order = ORDER.cover; foe.health = 1; run(w, 0.1, hold); expect(wing.bot!.order).toBe(ORDER.cover);
  });
  it('fight on when a leader who called them back is shot down', () => {
    const { w, me, wing, hold } = pair(); wing.spec = { ...wing.spec, radarPower: 3 }; me.input.order = ORDER.regroup; run(w, 1, hold); expect(wing.bot!.order).toBe(ORDER.regroup); me.alive = false; me.respawnAt = 1e9; run(w, 0.1); expect(wing.bot!.order).toBe(ORDER.cover);
  });
  it('say so when they are too badly hit to follow an order', () => {
    const { w, me, wing, foe, hold } = pair(); wing.health = wing.spec.health * 0.2; run(w, 3, hold); expect(wing.bot!.homing).toBe(true); me.input.order = ORDER.attack; me.input.orderTarget = foe.id; expect(run(w, 0.1, hold)).toContainEqual({ t: 'radio', from: wing.id, to: me.id, line: 'home' });
  });
});

describe('CCAs', () => {
  it('are shared out evenly, to the people first', () => {
    const w = new World(terrain, 5, 3); expect([ccas(w, 0).length, ccas(w, 1).length]).toEqual([2, 2]);
    const a = w.addPlayer('A', 'falcon', 0), led = (j: Jet) => ccas(w).filter((c) => c.bot!.lead === j.id).length; expect(led(a)).toBe(2);
    const b = w.addPlayer('B', 'felon', 0); expect([ccas(w, 0).length, ccas(w, 1).length]).toEqual([4, 4]); expect([led(a), led(b)]).toEqual([2, 2]);
    for (const c of ccas(w)) { expect(c.id).toBeGreaterThanOrEqual(CCA_ID); expect(c.id).toBeLessThan(DRONE_ID); expect(w.jets.get(c.bot!.lead)!.team).toBe(c.team); }
    expect(w.team(0).length).toBe(5); expect(JET_IDS).not.toContain('fury');
  });
  it('are the kind that goes with the jet of their leader', () => {
    const w = new World(terrain, 5, 3), kinds = (type: 'falcon' | 'flanker') => { const p = w.addPlayer('A', type, 0), t = ccas(w).filter((c) => c.bot!.lead === p.id).map((c) => c.type); w.removePlayer(p.id); return t; };
    expect(kinds('falcon')).toEqual(['fury', 'fury']); expect(kinds('flanker')).toEqual(['hunter', 'hunter']);
  });
  it('do not fly in races, lessons or a world without bots', () => {
    for (const w of [new World(terrain, 5, 3, false, 'race'), new World(terrain, 5, 3, true), new World(terrain, 0, 3)]) { w.addPlayer('A', 'falcon'); expect(ccas(w).length).toBe(0); }
  });
  it('thin out by themselves when people leave', () => {
    const w = new World(terrain, 5, 3), p = [w.addPlayer('A', 'falcon', 0), w.addPlayer('B', 'falcon', 0)]; expect(ccas(w).length).toBe(8); w.removePlayer(p[1].id);
    for (const c of ccas(w)) if (!w.jets.has(c.bot!.lead)) { c.alive = false; c.respawnAt = 0; } run(w, 0.1); expect(ccas(w).length).toBe(4);
  });
  it('fly beside their leader and keep up', () => {
    const { w, me, cca, foe, hold } = trio(); w.jets.delete(foe.id); run(w, 25, hold); expect(dist(cca.flight.pos, me.flight.pos)).toBeLessThan(140); expect(cca.alive).toBe(true);
  });
  it('have missiles but no gun, and take weapons for the ground where the mode is about that', () => {
    const air = trio(), land = trio('ground'); expect(air.cca.caps.slice(0, 4)).toEqual([2, 2, 0, 0]); expect(land.cca.caps[AGM]).toBeGreaterThan(0); expect(land.cca.caps[HEAT] + land.cca.caps[RADAR]).toBeGreaterThan(0);
    air.cca.input.gun = true; run(air.w, 5, () => { air.hold(); }); expect(air.w.bullets.length).toBe(0); expect(air.cca.firing).toBe(false);
  });
  it('attack what they are told to, and come back when it is gone', () => {
    const { w, me, cca, foe, hold } = trio('dogfight', v3(4200, 2500, 2500)); me.input.order = ORDER.attack; me.input.orderTarget = foe.id;
    run(w, 1, hold); expect(cca.bot!.target).toBe(foe.id); const log = run(w, 40, () => { if (foe.alive) hold(); }); expect(log.some((e) => e.t === 'kill' && e.victim === foe.id && e.killer === cca.id)).toBe(true); expect(cca.bot!.order).toBe(ORDER.cover);
    expect(w.score[0]).toBe(1); expect(me.kills).toBe(0);
  });
  it('go after ground targets and ships when ordered, not on their own', () => {
    for (const mode of ['ground', 'carriers'] as const) {
      const { w, me, cca, foe, hold } = trio(mode); w.jets.delete(foe.id); const at = mode === 'ground' ? w.targets.find((s) => s.team === 1)!.id : w.ships.find((s) => s.team === 1)!.id; me.input.target = at; run(w, 2, hold); expect(cca.bot!.target).toBe(NO_TARGET);
      me.input.order = ORDER.attack; me.input.orderTarget = at; run(w, 0.1, hold); expect(cca.bot!.target).toBe(at);
    }
  });
  it('leave their leader only when let loose', () => {
    const far = v3(6000, 2500, 0), { w, me, cca, foe, hold } = trio('dogfight', far); cca.spec = { ...cca.spec, radarPower: 3 }; run(w, 3, hold); expect(cca.bot!.target).toBe(NO_TARGET); me.input.order = ORDER.free; run(w, 3, hold); expect(cca.bot!.target).toBe(foe.id);
  });
  it('wait near home while their leader is not flying', () => {
    const w = new World(terrain, 5, 8), me = w.addPlayer('Me', 'falcon', 0), home = w.carrier(0), mine = ccas(w, 0); let far = 0;
    run(w, 40, () => { for (const c of mine) if (c.alive) far = Math.max(far, Math.hypot(c.flight.pos.x - home.x, c.flight.pos.z - home.z)); }); expect(me.flown).toBe(false); expect(far).toBeLessThan(6500); expect(mine.some((c) => c.alive)).toBe(true);
  });
  it('show their leader what they see', () => {
    const { w, me, cca, foe } = trio(); foe.spec = { ...foe.spec, stealth: 0.9 }; place(me, 0, 2500, -4000); place(foe, 0, 2500, 3000); place(cca, 0, 2500, -3900); expect(w.seen(me, foe)).toBe(false); place(cca, 0, 2500, 2400); expect(w.seen(me, foe)).toBe(true); expect(w.seen(foe, me)).toBe(false);
  });
  it('cost their team nothing when they are lost', () => {
    const { w, cca, foe } = trio(); w.damage(cca, 999, foe.id, 'gun'); expect(cca.alive).toBe(false); expect(w.score).toEqual([0, 0]); expect(foe.kills).toBe(0); expect(cca.respawnAt - w.time).toBeCloseTo(JETS.fury.respawn!, 1);
    w.damage(foe, 999, cca.id, 'heat'); expect(w.score).toEqual([1, 0]);
  });
  it('earn their leader something', () => {
    const { w, me, cca, foe } = trio(), t = new Tally(), kill = (killer: number, victim: number) => t.on({ t: 'kill', killer, victim, weapon: 'heat' }, me.id, w.roster()).reduce((n, a) => n + a.points, 0);
    expect(kill(cca.id, foe.id)).toBe(50); const d = w.addJet('Attack drone', 'shahed', 1, null, undefined, undefined, DRONE_ID); expect(kill(me.id, d.id)).toBe(25); expect(kill(me.id, foe.id)).toBe(100); expect(kill(foe.id, cca.id)).toBe(0);
  });
  it('are a matter of a few rules', () => {
    expect(ccas(new World(terrain, 5, 3, false, 'dogfight', 'day', { ccas: 0 })).length).toBe(0); expect(ccas(new World(terrain, 5, 3, false, 'dogfight', 'day', { ccas: 5 })).length).toBe(10);
  });
});

describe('attack drones', () => {
  /** A match with nobody in it but the drones, and nothing that shoots at them. */
  const alone = (mode: GameMode, map: MapId, seed = 4) => { const w = new World(terrains[map], 0, seed, false, mode, 'day', { swarm: true }); w.shipsFire = false; for (const s of w.targets) if (s.kind === 'flak' || s.kind === 'sam') s.health = 0; return w; };
  it.each(MAP_IDS.flatMap((map) => (['ground', 'carriers'] as const).map((mode) => [mode, map] as const)))('get to their targets in %s on %s when nobody stops them', (mode, map) => {
    let sent = 0, hits = 0;
    for (const seed of [4, 5, 6]) {
      const w = alone(mode, map, seed), log = run(w, SWARM.first + 1); expect(swarm(w).length).toBe(SWARM.size * 2); expect(log.filter((e) => e.t === 'swarm').length).toBe(1); sent += swarm(w).length;
      const ids = new Set(swarm(w).map((j) => j.id)), hit = new Set<number>(); for (const e of run(w, SWARM.every * 1.9)) if (e.t === 'hit' && ids.has(e.by)) hit.add(e.by); hits += hit.size;
    }
    expect(hits).toBeGreaterThanOrEqual(sent * 0.8);
  });
  it('stay out of the other modes', () => { for (const mode of ['dogfight', 'escort'] as const) { const w = new World(terrain, 5, 3, false, mode); run(w, SWARM.first + 2); expect(swarm(w).length).toBe(0); } });
  it('fly low and slowly, and are gone after a hit without counting as a kill', () => {
    const w = alone('ground', 'isles'); run(w, SWARM.first + 12); const d = swarm(w)[0], s = d.flight; expect(len(s.vel)).toBeLessThan(120); expect(s.pos.y - terrain.surface(s.pos.x, s.pos.z)).toBeLessThan(500);
    const log = run(w, 170); expect(log.some((e) => e.t === 'kill')).toBe(false); expect(w.jets.has(d.id)).toBe(false);
  });
  it('can be shot down, for no points on the clock', () => {
    const w = alone('carriers', 'reef'); run(w, SWARM.first + 5); const d = swarm(w).find((j) => j.team === 1)!, me = w.addPlayer('Me', 'falcon', 0); w.damage(d, 99, me.id, 'gun'); expect(d.alive).toBe(false); expect(me.kills).toBe(0); run(w, 6); expect(w.jets.has(d.id)).toBe(false); expect(w.score[0]).toBe(0);
  });
  it('draw the fire of the defences', () => {
    const w = new World(terrains.reef, 0, 4, false, 'carriers', 'day', { swarm: true }), log = run(w, SWARM.first + SWARM.every * 1.8); expect(log.some((e) => (e.t === 'shipGun' || e.t === 'shipLaunch') && e.target >= DRONE_ID && e.target < SHIP_ID)).toBe(true); expect(log.some((e) => e.t === 'kill' && e.killer >= SHIP_ID)).toBe(true);
  });
  it('do not carry over into the next match', () => {
    const w = alone('carriers', 'reef'); run(w, SWARM.first + 5); expect(swarm(w).length).toBe(8); w.timeLeft = 0; run(w, 15); expect(w.phase).toBe('live'); expect(swarm(w).length).toBe(0);
  });
  it('never share an id with the one before', () => { const w = alone('carriers', 'reef'); run(w, SWARM.first + 1); const first = new Set(swarm(w).map((j) => j.id)); for (const j of swarm(w)) w.removeJet(j.id); run(w, SWARM.every); expect(swarm(w).length).toBe(8); expect(swarm(w).some((j) => first.has(j.id))).toBe(false); });
});
