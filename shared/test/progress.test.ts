import { describe, expect, it } from 'vitest';
import { AWARDS, GROUND_ATTACK, GROUND_SITES, type GameEvent, JETS, JET_IDS, NO_TARGET, PAINTS, PAINT_IDS, type RosterEntry, SHIPS, Tally, Terrain, UPGRADE_IDS, UPGRADE_LEVELS, UPGRADE_PRICES, World, allowedLoadout, buyPaint, buyUpgrade, buyWeapon, cleanFit, cleanProfile, defaultLoadout, fitOf, newProfile, tuning, upgradePrice, upgradedSpec, weaponLock } from '../src/index.ts';

const pilot = (id: number, team: 0 | 1, type: RosterEntry['type'] = 'falcon'): RosterEntry => ({ id, name: `P${id}`, team, type, loadout: [], bot: false, kills: 0, deaths: 0 });
const roster = [pilot(0, 0), pilot(1, 0), pilot(5, 1), pilot(6, 1), pilot(7, 1, 'raider')];
const hit = (by: number, victim: number, damage: number): GameEvent => ({ t: 'hit', by, victim, damage, weapon: 'gun' }), kill = (killer: number, victim: number): GameEvent => ({ t: 'kill', killer, victim, weapon: 'gun' });
const tally = (...events: GameEvent[]) => { const t = new Tally(); for (const e of events) t.on(e, 0, roster); return t; };

describe('earning points', () => {
  it('pays for kills, and more for a bomber', () => { expect(tally(kill(0, 5)).total).toBe(AWARDS.kill); expect(tally(kill(0, 7)).total).toBe(AWARDS.bomber); });
  it('pays nothing for other pilots, for your own team or for being shot down', () => { expect(tally(kill(1, 5), kill(0, 1), kill(5, 0), kill(NO_TARGET, 6)).total).toBe(0); });
  it('pays an assist only for real damage in the same life', () => {
    expect(tally(hit(0, 5, 40), kill(1, 5)).total).toBe(AWARDS.assist); expect(tally(hit(0, 5, 10), kill(1, 5)).total).toBe(0);
    expect(tally(hit(0, 5, 40), { t: 'spawn', id: 5, from: 'carrier' }, kill(1, 5)).total).toBe(0);
  });
  it('adds up small ship damage without losing any, and only on enemy ships', () => {
    const foe = SHIPS.find((s) => s.team === 1 && s.kind === 'carrier')!, own = SHIPS.find((s) => s.team === 0)!;
    expect(tally(...Array.from({ length: 200 }, () => hit(0, foe.id, 2))).total).toBe(400 * AWARDS.shipDamage); expect(tally(hit(0, own.id, 500)).total).toBe(0);
    expect(tally({ t: 'sunk', id: foe.id, by: 0 }).total).toBe(AWARDS.carrier); expect(tally({ t: 'sunk', id: foe.id, by: 1 }).total).toBe(0);
  });
  it('pays for enemy ground targets by what they are worth, and never as ship damage', () => {
    const of = (team: 0 | 1, kind: string) => GROUND_SITES.find((s) => s.team === team && s.kind === kind)!, razed = (id: number, by: number): GameEvent => ({ t: 'razed', id, by });
    expect(tally(razed(of(1, 'truck').id, 0)).total).toBe(AWARDS.razed * GROUND_ATTACK.targets.truck.points); expect(tally(razed(of(1, 'bunker').id, 0)).total).toBe(AWARDS.razed * GROUND_ATTACK.targets.bunker.points);
    expect(tally(razed(of(1, 'bunker').id, 1), razed(of(1, 'bunker').id, NO_TARGET), razed(of(0, 'bunker').id, 0)).total).toBe(0);
    const t = tally(...Array.from({ length: 100 }, () => hit(0, of(1, 'fuel').id, 4))); expect([...t.lines.keys()]).toEqual(['Ground damage']); expect(Math.abs(t.total - 400 * AWARDS.groundDamage)).toBeLessThanOrEqual(1);
    expect(tally(hit(0, of(0, 'fuel').id, 400)).total).toBe(0);
  });
  it('pays the team for a bomber that got through, or was stopped', () => {
    const over = (team: 0 | 1, struck: boolean): GameEvent => ({ t: 'roundOver', team, struck, points: 50 });
    expect(tally(over(0, true)).total).toBe(AWARDS.round); expect(tally(over(1, false)).total).toBe(AWARDS.round); expect(tally(over(0, false), over(1, true)).total).toBe(0);
  });
  it('stops paying for landings after a few', () => { expect(tally(...Array.from({ length: 9 }, (): GameEvent => ({ t: 'trap', id: 0, wire: 2 }))).total).toBe(AWARDS.trap * AWARDS.trapLimit); });
  it('pays the end of a match once, by time flown', () => {
    const t = new Tally(); t.time = AWARDS.fullTime * 2; t.finish([25, 10], 0); expect(t.total).toBe(AWARDS.finish + AWARDS.win); t.finish([25, 10], 0); t.on(kill(0, 5), 0, roster); expect(t.total).toBe(AWARDS.finish + AWARDS.win);
    const late = new Tally(); late.time = AWARDS.fullTime / 2; late.finish([1, 9], 0); expect(late.total).toBe(AWARDS.finish / 2);
  });
  it('earns points in a real match', () => {
    const w = new World(new Terrain(), 0, 3), me = w.addPlayer('Me', 'raptor', 0), foe = w.addPlayer('Foe', 'eagle', 1), t = new Tally(); w.takeEvents();
    foe.protectUntil = 0; w.damage(foe, 9999, me.id, 'heat'); for (const e of w.takeEvents()) t.on(e, me.id, w.roster()); expect(t.total).toBe(AWARDS.kill);
  });
});

describe('fighting on foot', () => {
  it('pays for guards and for targets that go up', () => {
    const at = { x: 0, y: 0, z: 0 }, fell = (by: number | null, guard: boolean): GameEvent => ({ t: 'fell', id: 3, name: '', guard, by, head: false, pos: at }), charge = (id: number, gone: boolean): GameEvent => ({ t: 'charge', id, site: 'fuel', pos: at, gone });
    expect(tally(fell(0, true), fell(null, true), fell(0, false), charge(0, false), charge(0, true), charge(5, true)).total).toBe(AWARDS.guard + AWARDS.sabotage);
  });
});
describe('spending points', () => {
  it('sells only what can be paid for, once', () => {
    const p = newProfile(); expect(buyPaint(p, 'desert')).toBe(false); p.points = 1000;
    expect(buyPaint(p, 'desert')).toBe(true); expect(buyPaint(p, 'desert')).toBe(false); expect(p.points).toBe(1000 - PAINTS.desert.price);
  });
  it('sells upgrades for one jet, up to the last level', () => {
    const p = newProfile(); p.points = 1e6; for (let i = 0; i < 5; i++) buyUpgrade(p, 'falcon', 'engine');
    expect(p.upgrades.falcon).toEqual({ engine: UPGRADE_LEVELS }); expect(p.points).toBe(1e6 - UPGRADE_PRICES.reduce((a, b) => a + b)); expect(upgradePrice(p, 'falcon', 'engine')).toBeNull(); expect(fitOf(p, 'eagle').upgrades).toEqual({});
  });
  it('lends a locked weapon to the mode that needs it', () => {
    const p = newProfile(), ship = defaultLoadout('eagle', 'carriers'); expect(weaponLock(p, 'eagle', 'antiship', 'carriers')).toBeNull(); expect(weaponLock(p, 'eagle', 'antiship', 'dogfight')).toContain('points');
    expect(allowedLoadout(p, 'eagle', 'dogfight', ship)).toEqual(defaultLoadout('eagle', 'dogfight')); p.points = 5000; buyWeapon(p, 'antiship'); buyWeapon(p, 'bomb'); expect(allowedLoadout(p, 'eagle', 'dogfight', ship)).toEqual(ship);
  });
  it.each(['dogfight', 'escort', 'carriers', 'ground'])('never locks a default loadout in %s', (mode) => { for (const jet of JET_IDS) expect(allowedLoadout(newProfile(), jet, mode, defaultLoadout(jet, mode))).toEqual(defaultLoadout(jet, mode)); });
  it('has a fair ladder of prices', () => { expect(PAINTS.factory.price).toBe(0); for (const id of PAINT_IDS) expect(PAINTS[id].price % 100).toBe(0); });
});

describe('stored and received data', () => {
  it('survives a round trip', () => { const p = newProfile(); p.points = 5000; buyPaint(p, 'tiger'); p.worn.raptor = 'tiger'; buyUpgrade(p, 'raptor', 'seeker'); buyWeapon(p, 'agm'); expect(cleanProfile(JSON.parse(JSON.stringify(p)))).toEqual({ ...p, earned: Math.max(p.points, p.earned) }); });
  it.each([null, 7, 'x', [], { points: 'NaN', paints: 3, upgrades: { falcon: 4 }, worn: [] }, { points: -5, worn: { falcon: 'gold' }, upgrades: { falcon: { engine: 1e9, hack: 2 } } }])('makes sense of damaged data %#', (v) => {
    const p = cleanProfile(v); expect(p.points).toBe(0); expect(p.paints).toEqual(['factory']); expect(p.worn).toEqual({}); expect(p.upgrades.falcon?.engine ?? 0).toBeLessThanOrEqual(UPGRADE_LEVELS); expect(Object.keys(p.upgrades.falcon ?? {})).not.toContain('hack');
  });
  it('limits what a browser may claim', () => { expect(cleanFit({ paint: '<b>', upgrades: { engine: 99, airframe: -2, seeker: 'x', other: 3 } })).toEqual({ paint: '', upgrades: { engine: UPGRADE_LEVELS } }); expect(cleanFit(null)).toEqual({ paint: '', upgrades: {} }); });
});

describe('upgraded jets', () => {
  const full = Object.fromEntries(UPGRADE_IDS.map((id) => [id, UPGRADE_LEVELS]));
  it('are a little better, and only a little', () => {
    for (const id of JET_IDS) { const s = upgradedSpec(id, full), o = JETS[id]; expect(s.burnerThrust / o.burnerThrust).toBeCloseTo(1.06); expect(s.health / o.health).toBeLessThan(1.13); expect(s.topSpeed).toBe(o.topSpeed); }
    for (const v of Object.values(tuning(full))) { expect(v).toBeGreaterThan(0.7); expect(v).toBeLessThan(1); }
  });
  it('take off with their upgrades, and change on the next flight', () => {
    const w = new World(new Terrain(), 0, 3), j = w.addPlayer('Me', 'falcon', 0, undefined, { paint: 'tiger', upgrades: full }), o = JETS.falcon; expect(j.health).toBe(upgradedSpec('falcon', full).health); expect(w.snapshot().jets[0].health).toBe(1);
    expect(w.roster()[0]).toMatchObject({ paint: 'tiger', upgrades: full }); j.flown = true; w.setJet(j.id, 'falcon', undefined, cleanFit(null)); expect(j.spec.health).toBeGreaterThan(o.health); w.spawn(j); expect(j.spec.health).toBe(o.health); expect(w.roster()[0].paint).toBeUndefined();
  });
  it('lock and reload flares faster', () => {
    const locked = (u: object) => { const w = new World(new Terrain(), 0, 3), a = w.addPlayer('A', 'falcon', 0, undefined, { paint: '', upgrades: u }), b = w.addPlayer('B', 'eagle', 1); for (const [j, z] of [[a, -6200], [b, -4700]] as const) { w['airborne'](j, { x: -5200, y: 900, z }, 0, 210); j.flown = true; } a.input.target = b.id; let n = 0; while (a.lock < 1 && n < 300) { w.step(); n++; } return n; };
    const plain = locked({}), quick = locked(full); expect(plain).toBeLessThan(200); expect(quick).toBeLessThan(plain); expect(quick).toBeGreaterThan(plain * 0.8);
  });
});
