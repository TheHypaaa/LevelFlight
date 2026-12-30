import { describe, expect, it } from 'vitest';
import { APPROACHES, type Approach, BOMB, DT, FLYABLE, GAME_MODES, type GameEvent, type GameMode, GEAR_HEIGHT, HEAVY_IDS, JETS, JET_IDS, type Jet, MAP_IDS, MODE, NO_LIMIT, PAINT_IDS, Predictor, Terrain, World, allLoadouts, approachSpeed, canFly, clamp, cleanProfile, climbingAway, decodeSnapshot, encodeSnapshot, footing, forward, glidePoint, guide, len, neutralPlayerInput, pickApproach, preset, standsAt, steerToward, sub, takeoffInput, takesSeat, useMap, v3 } from '../src/index.ts';

const terrain = new Terrain();
const match = (mode: GameMode, land = terrain) => { const w = new World(land, 5, 5, false, mode, 'day', { aces: 0, skill: 0.6 }), me = w.addPlayer('Me', 'b21', 0); return { w, me }; };
const alone = (mode: GameMode, land = terrain) => { const o = match(mode, land); for (const j of [...o.w.jets.values()]) if (j !== o.me) o.w.removeJet(j.id); o.w.shipsFire = false; return o; };
const takeOff = (w: World, me: Jet, limit = 60) => { for (let i = 0; i < limit / DT && !climbingAway(me.flight) && me.alive; i++) { me.input = { ...neutralPlayerInput(), ...takeoffInput(me.flight, me.spec) }; w.step(); } };

describe('the B-21 in a pilot\'s hands', () => {
  it('can be picked where there is something for it to do, and nowhere else', () => {
    expect(HEAVY_IDS).toEqual(['b21']); expect(FLYABLE).toContain('b21'); expect(JET_IDS).not.toContain('b21'); expect(JET_IDS).not.toContain('raider');
    for (const mode of GAME_MODES) { const { w, me } = match(mode); expect(me.type).toBe(['dogfight', 'carriers', 'ground'].includes(mode) ? 'b21' : 'raptor'); expect(canFly('b21', mode)).toBe(me.type === 'b21'); expect(takesSeat(me)).toBe(true); expect(w.team(0).length).toBe(5); }
    expect(new World(terrain, 0, 1, true).addPlayer('Me', 'b21').type).toBe('raptor');
  });
  it('is never what the computer picks', () => { for (let seed = 1; seed < 30; seed++) for (const j of new World(terrain, 5, seed, false, 'ground').jets.values()) expect(j.type).not.toBe('b21'); });
  it('starts in the middle of the runway on every map, never on the carrier, and gets off the ground', () => {
    for (const map of MAP_IDS) {
      const { w, me } = alone('ground', new Terrain(map)); expect(me.flight.mode).toBe(MODE.roll); const on = footing(me.flight.pos)!; expect(on.kind).toBe('runway'); expect(me.flight.pos.y).toBeCloseTo(on.height + standsAt(me.spec), 3);
      const from = { ...me.flight.pos }; for (let i = 0; i < 40 / DT && me.flight.mode !== MODE.air; i++) { me.input = { ...neutralPlayerInput(), ...takeoffInput(me.flight, me.spec) }; w.step(); }
      expect(len(sub(me.flight.pos, from))).toBeLessThan(600); takeOff(w, me); expect(me.alive).toBe(true); expect(climbingAway(me.flight)).toBe(true);
    }
  });
  it('stands on its own wheels, nose a little up, and higher than a fighter', () => {
    const { w, me } = alone('dogfight'); for (let i = 0; i < 60; i++) w.step(); expect(standsAt(me.spec)).toBeGreaterThan(GEAR_HEIGHT); expect(standsAt(JETS.falcon)).toBe(GEAR_HEIGHT); expect((Math.asin(forward(me.flight.rot).y) * 180) / Math.PI).toBeCloseTo(JETS.b21.stance!.pitch, 1);
  });
  it('has no afterburner, no reserve for one, no hook and no gun', () => {
    const { w, me } = alone('dogfight'); takeOff(w, me); expect(me.flight.boost).toBe(NO_LIMIT);
    for (let i = 0; i < 300; i++) { me.input = { ...neutralPlayerInput(), burner: true, throttle: 1, hook: true, gun: true }; w.step(); expect(me.flight.engine).toBeLessThanOrEqual(1); expect(me.flight.hook).toBe(false); expect(me.firing).toBe(false); } expect(w.bullets.length).toBe(0);
  });
  it('is slower and turns wider than every fighter, but takes more hits and hides better', () => {
    for (const id of JET_IDS) { expect(JETS.b21.topSpeed).toBeLessThan(JETS[id].topSpeed); expect(JETS.b21.maxG).toBeLessThan(JETS[id].maxG); expect(JETS.b21.health).toBeGreaterThan(JETS[id].health); expect(JETS.b21.stealth).toBeGreaterThan(JETS[id].stealth); }
    for (const l of allLoadouts('b21')) { const { w, me } = alone('dogfight'); w.setJet(me.id, 'b21', l); expect(me.spec.stealth).toBe(JETS.b21.stealth); }
  });
  it('lets eight bombs go one after another while the button is held, and a fighter only one', () => {
    for (const type of ['b21', 'felon'] as const) {
      const { w, me } = alone('ground'); w.setJet(me.id, type, preset(type, 'ground')); const had = me.ammo[BOMB]; if (type === 'b21') expect(had).toBe(8);
      w.airborne(me, v3(0, 1500, 0), 0, 170); me.flown = true; let n = 0; const at: number[] = [];
      for (let i = 0; i < 4 / DT; i++) { me.input = { ...neutralPlayerInput(), throttle: 0.6, weapon: BOMB, missile: true }; w.step(); for (const e of w.events.splice(0) as GameEvent[]) if (e.t === 'launch') { n++; at.push(i * DT); } }
      expect(n).toBe(type === 'b21' ? 8 : 1); if (type === 'b21') expect(at.at(-1)! - at[0]).toBeLessThan(3);
    }
  });
  it('finds its way back to an airfield, not to the carrier, and lands there', () => {
    useMap('isles'); const a = APPROACHES.find((x): x is Approach => x.kind === 'airfield' && x.team === 0)!, { w, me } = alone('ground'); w.stage(me, a, 1500);
    const deck = APPROACHES.find((x) => x.kind === 'carrier' && x.team === 0)!, by = glidePoint(deck, 1500), way = forward({ x: 0, y: Math.sin(deck.heading / 2), z: 0, w: Math.cos(deck.heading / 2) }); expect(pickApproach(0, by, way)?.approach.kind).toBe('carrier'); expect(pickApproach(0, by, way, true)?.approach.kind).not.toBe('carrier');
    const v = approachSpeed(me.spec); for (let i = 0; i < 60 / DT && me.alive && !(me.flight.mode === MODE.roll && len(me.flight.vel) < 0.1); i++) {
      const f = me.flight, g = guide(a, f.pos), down = f.mode === MODE.roll, to = down ? v3(Math.sin(a.heading), 0, Math.cos(a.heading)) : sub(glidePoint(a, Math.max(-50, g.left - 350)), f.pos);
      me.input = { ...neutralPlayerInput(), gear: true, ...steerToward(f, to), throttle: down ? 0 : clamp(0.27 + (v - len(f.vel)) * 0.08, 0, 1), brake: down }; w.step();
    }
    expect(me.alive).toBe(true); expect(me.flight.mode).toBe(MODE.roll); expect(footing(me.flight.pos)?.kind).toBe('runway'); expect(me.flight.pos.y).toBeCloseTo(footing(me.flight.pos)!.height + standsAt(me.spec), 3);
  });
  it('moves to the runway when it is picked before takeoff, and a fighter picked after it stands right', () => {
    const { w, me } = alone('carriers'); w.setJet(me.id, 'falcon'); expect(me.type).toBe('falcon'); w.step(); expect(me.flight.pos.y).toBeCloseTo(footing(me.flight.pos)!.height + GEAR_HEIGHT, 3); w.setJet(me.id, 'b21'); expect(footing(me.flight.pos)?.kind).toBe('runway'); expect(me.flight.mode).toBe(MODE.roll);
  });
  it('takes off in the browser just as in the match, over the wire', () => {
    const { w, me } = alone('dogfight'), pre = new Predictor(), sent = () => decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, seq))); let seq = 0, worst = 0; w.step();
    const first = sent(); expect(first.snap.jets[0].id).toBe(me.id); expect(first.self!.ammo).toEqual(me.ammo); pre.spec = me.spec; pre.reconcile(first.self!);
    for (let i = 0; i < 30 / DT; i++) { const p = pre.predict({ ...neutralPlayerInput(), ...takeoffInput(me.flight, me.spec) }); me.input = p.input; w.step(); seq = p.seq; if (i % 3 === 2) { const self = sent().self!; pre.reconcile(self); worst = Math.max(worst, pre.lastError); } }
    expect(climbingAway(me.flight)).toBe(true); expect(worst).toBeLessThan(0.1);
  });
  it('keeps its paint and upgrades in a stored profile', () => { const paint = PAINT_IDS.find((id) => id !== 'factory')!, p = cleanProfile({ paints: [paint], worn: { b21: paint, raider: paint }, upgrades: { b21: { engine: 1 } } }); expect(p.worn).toEqual({ b21: paint }); expect(p.upgrades).toEqual({ b21: { engine: 1 } }); });
});
