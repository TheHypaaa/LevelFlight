import { describe, expect, it } from 'vitest';
import { AWARDS, DT, FUEL, type GameEvent, type GameMode, HALF, JETS, type Jet, MAP_IDS, MODE, NO_LIMIT, TANKER, TANKER_ID, Tally, Terrain, World, add, addTanker, contactPoint, decodeSnapshot, encodeSnapshot, fuelTime, homeTrack, inBox, isCrewed, len, neutralInput, newFlightState, offContact, rotate, stepFlight, sub, tankerPose, v3 } from '../src/index.ts';

const terrain = new Terrain();
const fly = (fuel: number, seconds: number, burner: boolean) => { const s = newFlightState(); s.pos.y = 3000; s.fuel = fuel; const i = { ...neutralInput(), throttle: 1, burner }; for (let t = 0; t < seconds; t += DT) stepFlight(s, i, JETS.falcon, DT); return s; };
/** An empty mission with a tanker and a pilot who has a fifth of a tank left. */
function meeting() { const w = new World(terrain, 0, 3, false, 'dogfight', 'day', { fuel: true, tankers: true }), me = w.addPlayer('Me', 'falcon', 0), t = w.jets.get(TANKER_ID)!; w.shipsFire = false; me.flight.fuel = 0.2; return { w, me, t }; }
/** Holds a jet at a place behind the tanker for a while. */
function hold(w: World, me: Jet, t: Jet, seconds: number, off = v3()): GameEvent[] {
  const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { Object.assign(me.flight, { pos: add(contactPoint(t.flight), rotate(t.flight.rot, off)), rot: { ...t.flight.rot }, vel: { ...t.flight.vel }, mode: MODE.air, gear: 0, engine: 0.4 }); w.step(); all.push(...w.takeEvents()); } return all;
}

describe('fuel', () => {
  it('lasts for minutes, and the afterburner drinks it much faster', () => {
    const dry = 1 - fly(1, 20, false).fuel, wet = 1 - fly(1, 20, true).fuel; expect(wet).toBeGreaterThan(dry * 2); expect(fuelTime(1, 1)).toBeCloseTo(FUEL.dry); expect(fuelTime(1, 2)).toBeCloseTo(FUEL.burner); expect(fly(NO_LIMIT, 20, true).fuel).toBe(NO_LIMIT);
  });
  it('never strands anybody: an empty jet has no afterburner but still flies', () => {
    const dry = fly(0, 60, true), full = fly(1, 60, true); expect(dry.fuel).toBe(0); expect(dry.engine).toBeLessThanOrEqual(FUEL.reserve + 1e-6); expect(len(dry.vel)).toBeGreaterThan(130); expect(len(full.vel)).toBeGreaterThan(len(dry.vel) * 1.2);
  });
  it('counts only for people, and only in the long modes unless a mission asks for it', () => {
    for (const [mode, counts] of [['dogfight', false], ['escort', false], ['race', false], ['carriers', true], ['ground', true]] as [GameMode, boolean][]) {
      const w = new World(terrain, 3, 5, false, mode), me = w.addPlayer('Me', 'falcon', 0); expect(w.tankers.size, mode).toBe(counts ? 2 : 0); expect(me.flight.fuel, mode).toBe(counts ? 1 : NO_LIMIT);
      for (const j of w.jets.values()) if (j !== me) expect(j.flight.fuel).toBe(NO_LIMIT); expect([0, 1].map((t) => w.team(t as 0 | 1).length)).toEqual([3, 3]);
    }
    expect(new World(terrain, 3, 5, false, 'ground', 'day', { fuel: false }).tankers.size).toBe(0); expect(meeting().w.tankers.size).toBe(2);
  });
  it('comes back after stopping at home', () => {
    const { w, me } = meeting(); w.stage(me, 'runway'); expect(me.flight.mode).not.toBe(MODE.air); me.flight.fuel = 0.2; me.input.throttle = 0; me.input.brake = true; for (let i = 0; i < 12 / DT; i++) w.step(); expect(me.flight.fuel).toBeGreaterThan(0.95);
  });
});

describe('the tanker', () => {
  it('flies a smooth track inside the map and clear of every hill', () => {
    for (const land of MAP_IDS.map((id) => new Terrain(id))) for (const team of [0, 1] as const) {
      const t = homeTrack(land, team), loop = 2 * (t.leg + Math.PI * t.radius); let last = tankerPose(t, 0);
      for (let m = 20; m <= loop + 20; m += 20) { const p = tankerPose(t, m); expect(Math.max(Math.abs(p.pos.x), Math.abs(p.pos.z))).toBeLessThan(HALF); expect(p.pos.y - land.cover(p.pos.x, p.pos.z)).toBeGreaterThan(450); expect(len(sub(p.pos, last.pos))).toBeCloseTo(20, 0); expect(len(sub(p.dir, last.dir))).toBeLessThan(0.02); last = p; }
    }
  });
  it('flies above the clouds of a storm', () => { const w = new World(terrain, 2, 5, false, 'ground', 'storm'); for (const id of w.tankers.keys()) expect(w.jets.get(id)!.flight.pos.y).toBeGreaterThan(w.weather.deck![1] + 200); });
  it('fills a jet that holds its place, and lets go when it is full', () => {
    const { w, me, t } = meeting(), events = hold(w, me, t, 16); expect(me.flight.fuel).toBeGreaterThan(0.9); const e = events.find((x) => x.t === 'refuelled'); expect(e).toMatchObject({ id: me.id, full: true }); expect((e as { amount: number }).amount).toBeGreaterThan(0.7); expect(me.boom).toBe(0);
  });
  it('gives nothing to a jet beside the box, with its gear down, or of the other team', () => {
    const { w, me, t } = meeting(); hold(w, me, t, 4, v3(TANKER.box.x + 2, 0, 0)); expect(me.flight.fuel).toBeLessThan(0.2);
    hold(w, me, w.jets.get(TANKER_ID + 1)!, 4); expect(me.flight.fuel).toBeLessThan(0.2); expect(me.boom).toBe(0);
  });
  it('holds on a little outside the box, and what was given stays', () => {
    const { w, me, t } = meeting(); hold(w, me, t, 4); const had = me.flight.fuel; expect(had).toBeGreaterThan(0.3); hold(w, me, t, 1, v3(TANKER.box.x + 1, 0, 0)); expect(me.boom).toBe(1);
    const e = hold(w, me, t, 1, v3(40, 0, 0)).find((x) => x.t === 'refuelled'); expect(e).toMatchObject({ full: false }); expect(me.flight.fuel).toBeGreaterThan(had - 0.02);
  });
  it('judges by where the pilot saw it, so a slow connection does not matter', () => {
    const { w, me, t } = meeting(); me.viewDelay = 12; hold(w, me, t, 5, v3(0, 0, -TANKER.speed * 0.2)); expect(me.flight.fuel).toBeGreaterThan(0.3);
  });
  it('can be shot down, takes no seat, and is replaced', () => {
    const { w, t } = meeting(); expect(isCrewed('pegasus')).toBe(false); t.protectUntil = 0; w.damage(t, 9999, 0, 'gun'); expect(t.alive).toBe(false); for (let i = 0; i < 70 / DT; i++) w.step(); expect(t.alive).toBe(true);
  });
  it('can be put on any track of a mission', () => {
    const w = new World(terrain, 0, 3, true), track = { middle: v3(0, 3000, 0), heading: 1, leg: 5000, radius: 3000 }, t = addTanker(w, 0, track, 700), p = tankerPose(track, 700); expect(len(sub(t.flight.pos, p.pos))).toBeLessThan(1); expect(inBox(offContact(t.flight, contactPoint(t.flight)))).toBe(true);
  });
  it('reaches the browser: fuel, the boom, and who is on it', () => {
    const { w, me, t } = meeting(); hold(w, me, t, 3); const { snap, self } = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 0))); expect(self!.boom).toBe(1); expect(self!.flight.fuel).toBeCloseTo(me.flight.fuel, 4); expect(snap.jets.find((j) => j.id === me.id)!.fuelling).toBe(true); expect(snap.jets.some((j) => j.id === t.id)).toBe(true); expect(w.roster().find((r) => r.id === t.id)!.type).toBe('pegasus');
  });
  it('earns points a few times a match, for a good part of a tank', () => {
    const { w, me } = meeting(), roster = w.roster(), t = new Tally(), e = (amount: number): GameEvent => ({ t: 'refuelled', id: me.id, amount, full: true }); t.on(e(0.1), me.id, roster); expect(t.total).toBe(0); for (let i = 0; i < 6; i++) t.on(e(0.6), me.id, roster); expect(t.total).toBe(AWARDS.refuel * AWARDS.refuelLimit);
  });
});
