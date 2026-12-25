import { describe, expect, it } from 'vitest';
import {
  DT, type GameEvent, JETS, JET_IDS, type Jet, LOAD, MISSILES, MODE, type MissileType, PRESETS, type PresetId, STORES, Terrain, World, allLoadouts, cleanLoadout, defaultLoadout, dist, fromBay, isLoadout, loadedSpec, loadoutStats, lookRotation,
  neutralPlayerInput, norm, preset, scale, stationsOf, v3,
} from '../src/index.ts';

const reef = new Terrain('reef'), isles = new Terrain('isles');
/** One jet and the ships, which do not shoot back. */
const strike = (loadout = PRESETS.ship.eagle) => { const w = new World(reef, 0, 3, false, 'carriers'); w.shipsFire = false; const me = w.addPlayer('Me', 'eagle', 0, loadout); w.takeEvents(); return { w, me }; };
/** Fly level at `height`, `range` metres short of the enemy carrier on the side facing the middle of the map, and fire once locked. */
function attack(w: World, me: Jet, weapon: MissileType, range: number, height: number, seconds: number): { events: GameEvent[]; lowest: number; launched: boolean } {
  const s = w.carrier(1), away = norm(v3(-s.x, 0, -s.z)), pos = v3(s.x + away.x * range, height, s.z + away.z * range), dir = scale(away, -1), events: GameEvent[] = []; let lowest = Infinity, launched = false;
  Object.assign(me.flight, { pos, mode: MODE.air, gear: 0, engine: 1, vel: scale(dir, 230), rot: lookRotation(dir) }); me.input = { ...neutralPlayerInput(), throttle: 0.8, weapon, target: s.id };
  for (let i = 0; i < seconds / DT; i++) {
    if (!launched) { me.flight.pos.y = height; me.flight.rot = lookRotation(dir); me.flight.vel = scale(dir, 230); } else me.flight.pos = v3(0, 2500, 0);
    me.input.missile = !launched && me.lock >= 1; w.step(); const e = w.takeEvents(); events.push(...e); launched ||= e.some((x) => x.t === 'launch');
    const m = w.missiles[0]; if (m && m.age > 6 && dist(m.pos, v3(s.x, 0, s.z)) > 900) lowest = Math.min(lowest, m.pos.y);
  }
  return { events, lowest, launched };
}

describe('loadouts', () => {
  it.each(JET_IDS)('%s: every preset fits, and the usual one flies exactly as tuned', (id) => {
    for (const p of Object.keys(PRESETS) as PresetId[]) expect(isLoadout(id, preset(id, p)), p).toBe(true);
    expect(loadedSpec(id, preset(id, 'air'))).toEqual(JETS[id]); expect(loadoutStats(id, preset(id, 'air')).caps[0]).toBeGreaterThan(0);
  });
  it.each(JET_IDS)('%s: every loadout stays within the limits', (id) => {
    const all = allLoadouts(id); expect(all.length).toBeGreaterThan(20);
    for (const l of all) { const s = loadoutStats(id, l), spec = loadedSpec(id, l); expect(isLoadout(id, l)).toBe(true); expect(s.cost).toBeLessThanOrEqual(LOAD.most); expect(spec.topSpeed).toBeGreaterThan(JETS[id].topSpeed * 0.8); expect(spec.stealth).toBeLessThanOrEqual(JETS[id].stealth); }
  });
  it('makes a loaded jet slower, and an outside load easier to see', () => {
    const heavy = loadedSpec('raptor', PRESETS.ship.raptor); expect(heavy.maxG).toBeLessThan(JETS.raptor.maxG); expect(heavy.stealth).toBeLessThan(JETS.raptor.stealth);
    expect(loadoutStats('raptor', ['heat', 'bomb', 'empty', 'empty']).stealthKept).toBe(1);
  });
  it('turns away what does not fit', () => {
    for (const bad of [null, 'air', ['heat'], ['bomb', 'radar', 'empty', 'empty'], ['heat', 'radar', 'empty', 'toString'], ['heat', 'radar', 'empty', 7]]) expect(cleanLoadout('raptor', bad, 'carriers')).toEqual(defaultLoadout('raptor', 'carriers'));
    for (const id of JET_IDS) for (const s of stationsOf(id)) for (const k of Object.keys(s.fits)) expect(STORES).toHaveProperty(k);
  });
  it('changes at once on the deck, and in the air only for the next flight', () => {
    const { w, me } = strike(); w.setJet(me.id, 'falcon', PRESETS.ground.falcon); expect(me.type).toBe('falcon'); expect(me.ammo).toEqual(me.caps); expect(me.caps[4]).toBe(2);
    me.flown = true; w.setJet(me.id, 'raptor'); expect(me.type).toBe('falcon'); w.spawn(me); expect(me.type).toBe('raptor'); expect(me.loadout).toEqual(defaultLoadout('raptor', 'carriers')); expect(w.roster().find((r) => r.id === me.id)!.loadout).toEqual(me.loadout);
  });
});

describe('strike weapons', () => {
  it('flies an anti-ship missile over cliffs from any side', () => {
    let through = 0, n = 0; for (const land of [reef, isles]) for (let a = 0; a < 6.28; a += 0.42) {
      const w = new World(land, 0, 3, false, 'carriers'); w.shipsFire = false; const me = w.addPlayer('Me', 'eagle', 0), s = w.carrier(1), pos = v3(s.x + Math.sin(a) * 6000, 0, s.z + Math.cos(a) * 6000);
      if (Math.max(Math.abs(pos.x), Math.abs(pos.z)) > 7900) continue; n++; pos.y = w.terrain.surface(pos.x, pos.z) + 400; const dir = v3(-Math.sin(a), 0, -Math.cos(a));
      Object.assign(me.flight, { pos, mode: MODE.air, gear: 0, engine: 1, vel: scale(dir, 230), rot: lookRotation(dir) }); me.input = { ...neutralPlayerInput(), throttle: 0.8, weapon: 2, target: s.id, missile: true }; me.lockTarget = s.id; me.lockWeapon = 2; me.lock = 1;
      for (let i = 0; i < 40 / DT && s.health === s.max; i++) { w.step(); if (i > 2) me.flight.pos = v3(0, 2900, 0); } if (s.health < s.max) through++;
    }
    expect(n).toBeGreaterThan(12); expect(through / n).toBeGreaterThan(0.9);
  });
  it('sends an anti-ship missile in low from far away', () => {
    const { w, me } = strike(), { events, lowest, launched } = attack(w, me, 2, 6500, 600, 30), s = w.carrier(1); expect(launched).toBe(true); expect(lowest).toBeLessThan(80); expect(lowest).toBeGreaterThan(3);
    expect(events.some((e) => e.t === 'hit' && e.weapon === 'antiship' && e.victim === s.id)).toBe(true); expect(s.max - s.health).toBe(MISSILES[2].shipDamage);
  });
  it('lets a bomb go only from high enough, and it finds the ship', () => {
    const load = PRESETS.ground.eagle, low = strike(load); expect(attack(low.w, low.me, 4, 3600, 300, 4).launched).toBe(false);
    const high = strike(load), r = attack(high.w, high.me, 4, 3600, 1300, 25), s = high.w.carrier(1); expect(r.launched).toBe(true); expect(s.max - s.health).toBe(MISSILES[4].shipDamage);
  });
  it('homes a ground-attack missile on a ship', () => { const { w, me } = strike(PRESETS.ground.eagle); attack(w, me, 3, 4000, 500, 15); const s = w.carrier(1); expect(s.max - s.health).toBe(MISSILES[3].shipDamage); });
  it('does not lock what a weapon is not for', () => {
    const { w, me } = strike(), foe = w.addPlayer('Foe', 'falcon', 1); for (const [j, z] of [[me, 0], [foe, 1500]] as const) Object.assign(j.flight, { pos: v3(0, 3000, z), vel: v3(0, 0, 230), mode: MODE.air, gear: 0, rot: lookRotation(v3(0, 0, 1)) });
    me.input.target = foe.id; me.input.weapon = 2; for (let i = 0; i < 180; i++) w.step(); expect(me.lock).toBe(0); me.input.weapon = 0; for (let i = 0; i < 90; i++) w.step(); expect(me.lock).toBe(1);
  });
  it('fires rockets four at a time, straight at what the nose points at, without a lock', () => {
    const { w, me } = strike(); w.setJet(me.id, 'flanker', PRESETS.ground.flanker); const foe = w.addPlayer('Foe', 'eagle', 1); let most = 0;
    for (const [j, z] of [[me, 0], [foe, 500]] as const) { Object.assign(j.flight, { pos: v3(0, 3000, z), vel: v3(0, 0, 230), mode: MODE.air, gear: 0, rot: lookRotation(v3(0, 0, 1)) }); j.flown = true; j.protectUntil = 0; j.input.throttle = 0.8; }
    me.input.weapon = 5; me.input.missile = true; const had = me.ammo[5]; for (let i = 0; i < 180; i++) { w.step(); most = Math.max(most, w.missiles.length); } expect(me.ammo[5]).toBe(had - 1); expect(most).toBe(MISSILES[5].salvo); expect(foe.health).toBeLessThan(foe.spec.health);
  });
});

describe('weapon bays', () => {
  it('opens for what hangs inside, not for what hangs under the wings', () => {
    expect(fromBay('lightning', ['heat', 'radar', 'antiship', 'empty'], 1)).toBe(true); expect(fromBay('lightning', ['heat', 'radar', 'antiship', 'empty'], 2)).toBe(false);
    expect(fromBay('falcon', preset('falcon', 'air'), 1)).toBe(false);
  });
});
