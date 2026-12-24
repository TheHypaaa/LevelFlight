import { describe, expect, it } from 'vitest';
import {
  AGM, AWARDS, CCA_ID, STRIKE, decodeSnapshot, encodeSnapshot, ladder, launchStrike, launchSwarm, DRONE_ID, DT, type GameEvent, type GameMode, HEAT, JETS, type Jet, JET_IDS, MAP_IDS, MODE, NO_TARGET, ORDER, RADAR, SHIP_ID, SWARM, Tally, type Team, Terrain, World, dist, dot, sub, isAttackDrone, isCca, len, lookRotation, newFlightState, norm, v3,
} from '../src/index.ts';

const terrains = { isles: new Terrain('isles'), reef: new Terrain('reef') }, terrain = terrains.isles;
const ccas = (w: World, t?: Team): Jet[] => [...w.jets.values()].filter((j) => isCca(j) && (t === undefined || j.team === t));
const swarm = (w: World): Jet[] => [...w.jets.values()].filter(isAttackDrone);
const place = (j: Jet, x: number, y: number, z: number, dir = v3(0, 0, 1), speed = 230) => { const d = norm(dir); j.flight = { ...newFlightState(), pos: v3(x, y, z), rot: lookRotation(d), vel: v3(d.x * speed, d.y * speed, d.z * speed), mode: MODE.air, gear: 0, engine: 1 }; j.flown = true; j.protectUntil = 0; j.alive = true; j.health = j.spec.health; };
const run = (w: World, seconds: number, each?: () => void): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { each?.(); w.step(); all.push(...w.takeEvents()); } return all; };
/** A pilot who flies level, one of their CCAs, and one enemy that does nothing. Nobody else. */
function trio(mode: GameMode = 'dogfight', foeAt = v3(0, 2500, 3500)) {
  const w = new World(terrain, 5, 6, false, mode, 'day'), me = w.addPlayer('Me', 'raptor', 0), cca = (w.callCcas(me, 1), ccas(w, 0)[0]), foe = w.team(1)[0];
  for (const j of [...w.jets.values()]) if (![me, cca, foe].includes(j)) w.jets.delete(j.id);
  const hold = () => { me.flight.pos.y = 2500; me.flight.vel = v3(0, 0, 230); foe.flight.pos = { ...foeAt }; foe.flight.vel = v3(0, 0, 60); foe.input.target = NO_TARGET; foe.input.missile = foe.input.gun = false; };
  place(me, 0, 2500, -2000); place(cca, 300, 2500, -2200); place(foe, foeAt.x, foeAt.y, foeAt.z); foe.bot!.drone = 60; w.takeEvents(); return { w, me, cca, foe, hold };
}

/** A pilot who flies level, a wingman with a pilot of their own, and one enemy that does nothing. */
function pair(mode: GameMode = 'dogfight', foeAt = v3(0, 2500, 3500)) {
  const w = new World(terrain, 5, 6, false, mode, 'day', { streaks: false, noHelicopters: true }), me = w.addPlayer('Me', 'raptor', 0), wing = w.team(0).find((j) => j.bot?.lead === me.id)!, foe = w.team(1)[0];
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
  it('come in pairs, the kind that goes with the jet of their leader', () => {
    const w = new World(terrain, 5, 3), kinds = (type: 'falcon' | 'flanker') => { const p = w.addPlayer('A', type, 0); w.callCcas(p, 2); const t = ccas(w).filter((c) => c.bot!.lead === p.id).map((c) => c.type); for (const c of ccas(w)) w.removeJet(c.id); w.removePlayer(p.id); return t; };
    expect(ccas(w).length).toBe(0); expect(kinds('falcon')).toEqual(['fury', 'fury']); expect(kinds('flanker')).toEqual(['hunter', 'hunter']);
    for (let i = 0; i < 10; i++) w.callCcas([...w.team(0), ...w.team(1)][i], 2); expect(ccas(w).length).toBe(20); for (const c of ccas(w)) { expect(c.id).toBeGreaterThanOrEqual(CCA_ID); expect(c.id).toBeLessThan(DRONE_ID); expect(w.jets.get(c.bot!.lead)!.team).toBe(c.team); }
    expect(w.team(0).length).toBe(5); expect(JET_IDS).not.toContain('fury');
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
    const w = new World(terrain, 5, 8), me = w.addPlayer('Me', 'falcon', 0), home = w.carrier(0), mine = (w.callCcas(me, 2), ccas(w, 0)); let far = 0;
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
});

describe('the scorestreak', () => {
  /** A pilot in the air, with enemies to shoot at. */
  const start = (mode: GameMode = 'dogfight', rules = {}, training = false) => { const w = new World(terrain, 5, 6, training, mode, 'day', { noHelicopters: true, ...rules }), me = w.addPlayer('Me', 'raptor', 0); place(me, 0, 2500, 0); return { w, me, foes: w.team(1) }; };
  const down = (w: World, by: number, foe: Jet) => { place(foe, 0, 3000, 9000); w.damage(foe, 999, by, 'gun'); w.step(); };
  const mine = (w: World, j: Jet) => ccas(w).filter((c) => c.bot!.lead === j.id);
  it('calls in two CCAs from behind after 300 points, and repairs or replaces them the next time round', () => {
    const { w, me, foes } = start(); down(w, me.id, foes[0]); down(w, me.id, foes[1]); expect(me.streak).toBe(2 * AWARDS.kill); expect(mine(w, me).length).toBe(0); w.takeEvents();
    down(w, me.id, foes[2]); expect(mine(w, me).length).toBe(2); expect(me.streak).toBe(300); expect(w.takeEvents()).toContainEqual({ t: 'ccas', lead: me.id, fresh: 2 });
    const [a, b] = mine(w, me); for (const c of [a, b]) { expect(dist(c.flight.pos, me.flight.pos)).toBeLessThan(1200); expect(dot(sub(c.flight.pos, me.flight.pos), me.flight.vel)).toBeLessThan(0); }
    place(a, 0, 4000, 0); a.health = 5; b.alive = false; b.respawnAt = 1e9; me.streak = 950; me.calls = []; down(w, me.id, foes[3]); expect(me.streak).toBe(50); me.streak = 250; down(w, me.id, foes[4]);
    expect(mine(w, me).filter((c) => c.alive).length).toBe(2); expect(a.health).toBe(a.spec.health); expect(w.takeEvents()).toContainEqual({ t: 'ccas', lead: me.id, fresh: 1 });
  });
  it('starts over when the pilot is lost, but leaves the CCAs', () => {
    const { w, me, foes } = start(); for (const f of foes.slice(0, 4)) down(w, me.id, f); expect(me.streak).toBe(4 * AWARDS.kill); me.calls = ['swarm']; down(w, foes[4].id, me); expect(me.calls).toEqual(['swarm']); expect(me.streak).toBe(0); expect(mine(w, me).filter((c) => c.alive).length).toBe(2);
  });
  it('counts assists, ships and ground targets, but not what CCAs shoot down', () => {
    const { w, me, foes } = start(), mate = w.team(0).find((j) => j !== me)!; place(mate, 500, 2500, 0); place(foes[0], 0, 3000, 9000); w.damage(foes[0], 30, me.id, 'gun'); w.damage(foes[0], 999, mate.id, 'gun'); w.step(); expect(me.streak).toBe(AWARDS.assist); expect(mate.streak).toBe(AWARDS.kill);
    w.callCcas(me, 1); down(w, mine(w, me)[0].id, foes[1]); expect(me.streak).toBe(AWARDS.assist);
    const sea = start('carriers'), ship = sea.w.ships.find((s) => s.team === 1)!; sea.w.damageShip(ship, 200, sea.me.id, 'heat', { ...ship.pos }); sea.w.step(); expect(sea.me.streak).toBeGreaterThan(0);
  });
  it('works for bots too', () => { const { w, foes } = start(), bot = foes[0]; place(bot, 0, 2500, 0); for (const f of w.team(0).slice(0, 3)) down(w, bot.id, f); expect(mine(w, bot).length).toBe(2); });
  it('does not lose or double anything when events are taken late', () => { const { w, me, foes } = start(); down(w, me.id, foes[0]); w.step(); w.step(); expect(me.streak).toBe(AWARDS.kill); w.takeEvents(); w.step(); down(w, me.id, foes[1]); expect(me.streak).toBe(2 * AWARDS.kill); });
  it('hands out drones at 600 and a B-21 at 1000, to call one at a time', () => {
    const { w, me, foes } = start('ground'); me.streak = 550; down(w, me.id, foes[0]); expect(me.calls).toEqual(['swarm']); me.streak = 950; down(w, me.id, foes[1]); expect(me.calls).toEqual(['swarm', 'strike']); expect(w.selfState(me, 0).calls).toEqual(me.calls); w.takeEvents();
    const { self } = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 1))); expect(self!.calls).toEqual(['swarm', 'strike']); expect(self!.streak).toBe(Math.floor(me.streak));
    const at = w.targets.find((s) => s.team === 1 && s.kind === 'fuel')!.id; me.input.target = at; me.input.call = true; w.step(); w.step(); expect(me.calls).toEqual(['swarm']); expect(w.takeEvents()).toContainEqual({ t: 'called', id: me.id, what: 'strike', target: at });
    me.input.call = false; w.step(); me.input.call = true; w.step(); expect(me.calls).toEqual([]); expect(swarm(w).length).toBe(SWARM.size); expect(w.takeEvents()).toContainEqual({ t: 'called', id: me.id, what: 'swarm', target: at });
  });
  it('has no B-21 in bomber escort, which is about one already', () => { expect(ladder('escort').map((r) => r.what)).toEqual(['ccas', 'swarm']); const { w, me, foes } = start('escort'); me.streak = 550; down(w, me.id, foes[0]); expect(me.calls).toEqual(['swarm']); expect(me.streak).toBeLessThan(300); });
  it('is off in lessons, in races and by a rule', () => {
    for (const s of [start('dogfight', {}, true), start('race'), start('dogfight', { streaks: false })]) { const foe = s.w.addJet('Foe', 'eagle', 1, null); s.me.streak = 299; down(s.w, s.me.id, foe); expect(ccas(s.w).length).toBe(0); }
  });
  it('clears the sky for the next match', () => { const { w, me } = start(); w.callCcas(me, 2); me.streak = 200; w.timeLeft = 0; run(w, 15); expect(w.phase).toBe('live'); expect(w.time).toBeGreaterThan(10); expect(me.streak).toBe(0); expect(mine(w, me).length).toBe(0); });
});

describe('kamikaze drones', () => {
  /** A match with one pilot on the deck and nothing that shoots at the drones. */
  const alone = (mode: GameMode, map: 'isles' | 'reef', seed = 4) => { const w = new World(terrains[map], 0, seed, false, mode, 'day'), me = w.addPlayer('Me', 'falcon', 0); w.shipsFire = false; for (const s of w.targets) if (s.kind === 'flak' || s.kind === 'sam') s.health = 0; return { w, me }; };
  const random = () => 0.4;
  it.each(MAP_IDS.flatMap((map) => (['ground', 'carriers'] as const).flatMap((mode) => ([0, 1] as const).map((team) => [mode, map, team] as const))))('get to their targets in %s on %s from side %i when nobody stops them', (mode, map, team) => {
    let hits = 0; for (const k of [0.1, 0.5, 0.9]) {
      const { w } = alone(mode, map), lead = w.addPlayer('Lead', 'falcon', team); launchSwarm(w, lead, SWARM.size, () => k); const ids = new Set(swarm(w).map((j) => j.id)), hit = new Set<number>(); expect(ids.size).toBe(SWARM.size); for (const e of run(w, 150)) if (e.t === 'hit' && ids.has(e.by)) hit.add(e.by); hits += hit.size;
    }
    expect(hits).toBeGreaterThanOrEqual(SWARM.size * 3 * 0.75);
  });
  it('go for the base or the ship that was picked', () => {
    const { w, me } = alone('ground', 'isles'), at = w.targets.find((s) => s.team === 1 && s.kind === 'bunker')!; me.input.target = at.id; expect(launchSwarm(w, me, 4, random)).toBe(at.id); for (const d of swarm(w)) expect(w.targets.find((s) => s.id === d.input.target)!.base).toBe(at.base);
    const sea = alone('carriers', 'reef'), ship = sea.w.ships.find((s) => s.team === 1 && s.kind === 'destroyer')!; sea.me.input.target = ship.id; launchSwarm(sea.w, sea.me, 4, random); expect(swarm(sea.w).every((d) => d.input.target === ship.id)).toBe(true);
  });
  it('chase jets where there is nothing on the ground, and hurt them', () => {
    const w = new World(terrain, 0, 4, false, 'dogfight', 'day'), me = w.addPlayer('Me', 'falcon', 0), foe = w.addJet('Foe', 'eagle', 1, null); const hold = () => { me.flight.pos.y = 2500; foe.flight.pos.y = 2500; me.flight.vel = v3(0, 0, 200); foe.flight.vel = v3(0, 0, 200); }; place(me, 0, 2500, -3000); place(foe, 0, 2500, -1500);
    me.input.target = foe.id; expect(launchSwarm(w, me, 4, random)).toBe(foe.id); const log = run(w, 38, hold); expect(log.some((e) => e.t === 'hit' && e.victim === foe.id && e.weapon === 'drone')).toBe(true); expect(log.some((e) => e.t === 'kill' && e.victim === foe.id)).toBe(true); expect(w.score[0]).toBe(1); run(w, 10); expect(swarm(w).length).toBe(0);
  });
  it('give up in the end when the jet outruns them', () => {
    const w = new World(terrain, 0, 4, false, 'dogfight', 'day'), me = w.addPlayer('Me', 'falcon', 0), foe = w.addJet('Foe', 'eagle', 1, null); place(me, 0, 2500, -7000); place(foe, 0, 2500, -5500); launchSwarm(w, me, 4, random); expect(swarm(w).length).toBe(4); const log = run(w, SWARM.chase.life + 7, () => { me.flight.pos.y = foe.flight.pos.y = 2500; me.flight.vel = v3(0, 0, 150); foe.flight.vel = v3(0, 0, 300); }); expect(swarm(w).length).toBe(0); expect(log.some((e) => e.t === 'hit')).toBe(false);
  });
  it('can be shot down, for no points on the clock', () => {
    const { w, me } = alone('carriers', 'reef'), foe = w.addPlayer('Foe', 'falcon', 1); launchSwarm(w, foe, 4, random); const d = swarm(w)[0]; w.damage(d, 99, me.id, 'gun'); expect(d.alive).toBe(false); expect(me.kills).toBe(0); run(w, 6); expect(w.jets.has(d.id)).toBe(false); expect(w.score[0]).toBe(0);
  });
  it('draw the fire of the defences', () => {
    const { w } = alone('carriers', 'reef'), foe = w.addPlayer('Foe', 'falcon', 1); w.shipsFire = true; launchSwarm(w, foe, 4, random); const log = run(w, 140); expect(log.some((e) => (e.t === 'shipGun' || e.t === 'shipLaunch') && e.target >= DRONE_ID && e.target < SHIP_ID)).toBe(true);
  });
  it('never come by themselves, and are gone in the next match', () => {
    const { w, me } = alone('carriers', 'reef'); run(w, 60); expect(swarm(w).length).toBe(0); launchSwarm(w, me, 4, random); launchStrike(w, me, random); w.timeLeft = 0; run(w, 15); expect(w.phase).toBe('live'); expect(w.jets.size).toBe(1);
  });
  it('never share an id with the one before', () => { const { w, me } = alone('carriers', 'reef'); launchSwarm(w, me, 4, random); const first = new Set(swarm(w).map((j) => j.id)); for (const j of swarm(w)) w.removeJet(j.id); launchSwarm(w, me, 4, random); expect(swarm(w).some((j) => first.has(j.id))).toBe(false); });
});

describe('a B-21 strike', () => {
  const setup = (mode: GameMode, map: 'isles' | 'reef' = 'isles', team: Team = 0) => { const w = new World(terrains[map], 0, 4, false, mode, 'day'), me = w.addPlayer('Me', 'falcon', team); w.shipsFire = false; for (const s of w.targets) if (s.kind === 'flak' || s.kind === 'sam') s.health = 0.6; return { w, me }; };
  const bomber = (w: World) => [...w.jets.values()].find((j) => j.sortie);
  it.each(MAP_IDS.flatMap((m) => [[m, 0], [m, 1]] as const))('bombs what was picked and leaves, on %s from side %i', (map, team) => {
    const { w, me } = setup('ground', map as 'isles' | 'reef', team as Team), at = w.targets.find((s) => s.team !== team && s.kind === 'bunker')!; me.input.target = at.id; expect(launchStrike(w, me, () => 0.5)).toBe(at.id); let least = Infinity;
    const log = run(w, 75, () => { const b = bomber(w); if (b) least = Math.min(least, b.flight.pos.y - w.terrain.surface(b.flight.pos.x, b.flight.pos.z)); }); expect(least).toBeGreaterThan(150); expect(log.filter((e) => e.t === 'bombs').length).toBe(1); expect(at.health).toBeLessThan(at.max * 0.6); expect(w.score[team]).toBeGreaterThan(5); expect(w.score[team]).toBeLessThan(45); expect(bomber(w)).toBeUndefined();
    const t = new Tally(); w.jets.set(140, { ...w.jets.get(me.id)!, id: 140, owner: me.id }); const roster = w.roster(); expect(log.flatMap((e) => t.on(e, me.id, roster)).reduce((n, a) => n + a.points, 0)).toBeGreaterThan(50); expect(me.streak).toBe(0);
  });
  it('hurts a carrier but does not sink it, and goes for it by itself', () => { const { w, me } = setup('carriers', 'reef'); expect(launchStrike(w, me, () => 0.5)).toBe(w.carrier(1).id); run(w, 60); expect(w.score[0]).toBeGreaterThan(12); expect(w.score[0]).toBeLessThan(30); });
  it('is worth points in a dogfight, unless it is shot down', () => {
    const level = (j: Jet) => () => { if (j.flight.pos.y !== 3000 || !j.flown) place(j, 0, 3000, -6000); j.flight.vel = v3(0, 0, 100); j.flight.pos.y = 3000; };
    const a = setup('dogfight'); expect(launchStrike(a.w, a.me, () => 0.5)).toBe(NO_TARGET); const log = run(a.w, 60, level(a.me)); expect(a.w.score).toEqual([STRIKE.points, 0]); expect(log).toContainEqual({ t: 'struck', lead: a.me.id, team: 0, points: STRIKE.points });
    const b = setup('dogfight'), foe = b.w.addPlayer('Foe', 'falcon', 1); launchStrike(b.w, b.me, () => 0.5); const both = () => { level(b.me)(); level(foe)(); }; run(b.w, 5, both); const j = bomber(b.w)!; expect(b.w.seen(foe, j)).toBe(true); b.w.damage(j, 9999, foe.id, 'heat'); expect(j.alive).toBe(false); run(b.w, 60, both); expect(b.w.score).toEqual([0, 1]); expect(bomber(b.w)).toBeUndefined();
  });
});
