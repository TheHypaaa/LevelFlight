import { describe, expect, it } from 'vitest';
import { AIRFIELDS, DECK_HEIGHT, CARRIERS, DT, GEAR_TIME, type GameMode, HANDLING, HELI_IDS, HELI_KIT, JETS, MODE, NO_LIMIT, Predictor, ROCKETS, HEAT, Terrain, World, angleBetween, bankOf, canFly, dist, forward, fromShip, len, neutralInput, neutralPlayerInput, newFlightState, noseOf, qAxis, steadyRotor, stepFlight, takesSeat, up, useMap, v3, decodeSnapshot, encodeSnapshot, type FlightInput, type Jet } from '../src/index.ts';

const terrain = new Terrain();
const hover = (y = 600) => { const s = newFlightState(); s.pos = v3(0, y, 0); s.vel = v3(); return s; };
const run = (s: ReturnType<typeof hover>, seconds: number, input: Partial<FlightInput>, id = HELI_IDS[0]) => { let end = null; for (let i = 0; i < seconds * 60 && !end; i++) end = stepFlight(s, { ...neutralInput(), throttle: 0.5, ...input }, JETS[id], DT); return end; };

describe.each(HELI_IDS)('the %s in a pilot\'s hands', (id) => {
  it('hovers hands off, climbs with the lever up and sinks with it down', () => {
    const s = hover(); run(s, 10, {}, id); expect(dist(s.pos, v3(0, 600, 0))).toBeLessThan(0.5);
    run(s, 6, { throttle: 1 }, id); expect(s.vel.y).toBeGreaterThan(14); run(s, 8, { throttle: 0 }, id); expect(s.vel.y).toBeLessThan(-12);
  });
  it('goes forward by dipping its nose, stays dipped, and loses height until lift is added', () => {
    const s = hover(1000); run(s, 0.5, { pitch: -1 }, id); const nose = noseOf(s); expect(nose).toBeLessThan(-0.35); run(s, 5, {}, id); expect(Math.abs(noseOf(s) - nose)).toBeLessThan(0.2); expect(s.vel.z).toBeGreaterThan(18); expect(s.vel.y).toBeLessThan(-1);
    run(s, 12, { throttle: 1 }, id); expect(s.vel.y).toBeGreaterThan(2); expect(s.vel.z).toBeGreaterThan(45); expect(s.vel.z).toBeLessThan(100);
  });
  it('turns on the spot with the pedals, and by banking at speed', () => {
    const s = hover(); run(s, 1, { yaw: 1 }, id); const f = forward(s.rot); expect(Math.atan2(f.x, f.z)).toBeGreaterThan(0.8); expect(len(s.vel)).toBeLessThan(1);
    const t = hover(1000); t.vel = v3(0, 0, 60); run(t, 0.4, { roll: 1, throttle: 0.8 }, id); expect(bankOf(t)).toBeGreaterThan(0.35); run(t, 4, { throttle: 0.8 }, id); const g = forward(t.rot); expect(Math.atan2(g.x, g.z)).toBeGreaterThan(0.3); expect(t.vel.x).toBeGreaterThan(10);
  });
  it('comes to a hover when its pilot has help and lets go', () => {
    const s = hover(1000); s.vel = v3(12, -5, 60); for (let i = 0; i < 60 * 20; i++) stepFlight(s, { ...neutralInput(), ...steadyRotor(s, id, { pitch: 0, roll: 0 }) }, JETS[id], DT); expect(len(s.vel)).toBeLessThan(2.5); expect(up(s.rot).y).toBeGreaterThan(0.98); expect(Math.abs(s.pos.y - 1000)).toBeLessThan(60);
  });
  it('lands on a runway and on a deck, stands still, and lifts off again', () => {
    useMap('isles'); const a = AIRFIELDS[0], stand = HANDLING[id].stand;
    for (const [x, z, ground] of [[a.x, a.z, a.elevation + 0.35], (() => { const p = fromShip(CARRIERS[0], v3(0, 0, 0)); return [p.x, p.z, DECK_HEIGHT]; })()]) {
      const s = hover(ground + 40); s.pos.x = x; s.pos.z = z; s.gear = 1; expect(run(s, 25, { throttle: 0, gear: true }, id)).toBe(null); expect(s.mode).toBe(MODE.roll); expect(s.pos.y).toBeCloseTo(ground + stand, 1); expect(len(s.vel)).toBe(0);
      run(s, 3, { throttle: 1, gear: true }, id); expect(s.mode).toBe(MODE.air); expect(s.pos.y).toBeGreaterThan(ground + 10);
    }
  });
  it('lands on wheels that fold only once they are all the way down', () => {
    useMap('isles'); const a = AIRFIELDS[0], at = (gear: number) => { const s = hover(a.elevation + 12); s.pos.x = a.x; s.pos.z = a.z; s.gear = gear; return s; }, folds = !!HANDLING[id].retracts;
    expect(run(at(0), 20, { throttle: 0.2 }, id)).toBe(folds ? 'gear' : null);
    const s = at(0); expect(run(s, GEAR_TIME / 2, { gear: true }, id)).toBe(null); if (folds) { expect(s.gear).toBeGreaterThan(0.4); expect(s.gear).toBeLessThan(0.6); } run(s, GEAR_TIME, { gear: true }, id); expect(s.gear).toBe(folds ? 1 : 0);
    expect(run(s, 20, { throttle: 0.2, gear: true }, id)).toBe(null); expect(s.mode).toBe(MODE.roll);
    run(s, 2, { throttle: 0.2 }, id); expect(s.gear).toBe(folds ? 1 : 0); // Folding them on the ground does nothing
    run(s, 3, { throttle: 1 }, id); run(s, GEAR_TIME + 0.5, {}, id); expect(s.mode).toBe(MODE.air); expect(s.gear).toBe(0);
  });
  it('does not survive a fast or crooked landing', () => {
    useMap('isles'); const a = AIRFIELDS[0], at = (s: ReturnType<typeof hover>) => { s.pos = v3(a.x, a.elevation + 6, a.z); s.gear = 1; return s; };
    const fast = at(hover()); fast.vel = v3(0, -8, 40); expect(run(fast, 5, { throttle: 0, gear: true }, id)).toBe('sink'); const crooked = at(hover()); crooked.rot = qAxis(v3(0, 0, 1), 0.7); expect(run(crooked, 5, { throttle: 0.3, roll: -0.1, gear: true }, id)).toBe('attitude');
  });
});

describe('a pilot\'s helicopter in a match', () => {
  const match = (mode: GameMode, id = HELI_IDS[0], land = terrain) => { const w = new World(land, 5, 5, false, mode, 'day', { aces: 0, skill: 0.6 }), me = w.addPlayer('Me', id, 0); return { w, me }; };
  const idle = (me: Jet) => { me.input = { ...neutralPlayerInput(), throttle: 0.5 }; };
  it('takes a seat, in the modes that have helicopters only', () => {
    for (const mode of ['dogfight', 'carriers', 'ground', 'escort', 'race'] as GameMode[]) for (const id of HELI_IDS) { const { w, me } = match(mode, id); expect(w.team(0).length).toBe(5); expect(w.team(0)).toContain(me); expect(takesSeat(me)).toBe(true); expect(me.type).toBe(canFly(id, mode) ? id : 'raptor'); expect(!!me.rotor).toBe(canFly(id, mode)); }
    expect(new World(terrain, 0, 1, true).addPlayer('Me', 'apache').type).toBe('raptor');
  });
  it('starts in a safe hover on every map', () => {
    for (const land of [terrain, new Terrain('reef'), new Terrain('city'), new Terrain('fjords')]) for (const mode of ['dogfight', 'carriers', 'ground'] as GameMode[]) { const { w, me } = match(mode, HELI_IDS[1], land); expect(me.flight.fuel).toBe(NO_LIMIT); for (let i = 0; i < 180; i++) { idle(me); w.step(); } expect(me.deaths, `${land.map} ${mode}`).toBe(0); expect(me.flight.pos.y - land.surface(me.flight.pos.x, me.flight.pos.z)).toBeGreaterThan(8); }
  });
  it('is back as soon as a jet would be, and can change to a jet and back', () => {
    const { w, me } = match('dogfight'); me.protectUntil = 0; w.damage(me, 999, 6, 'gun'); expect(me.alive).toBe(false); w.setJet(me.id, 'falcon'); for (let i = 0; i < 60 * 4.2; i++) w.step(); expect(me.alive).toBe(true); expect(me.rotor).toBeUndefined(); expect(me.flight.mode).not.toBe(MODE.air);
    w.setJet(me.id, 'alligator'); expect(me.rotor).toBeDefined(); expect(me.flight.mode).toBe(MODE.air); expect(me.flight.gear).toBe(0); idle(me); w.step(); expect(me.alive).toBe(true);
  });
  it('fires rockets where the nose points, and its gunner keeps the gun on the target', () => {
    const { w, me } = match('dogfight'); for (const j of [...w.jets.values()]) if (j !== me) w.removeJet(j.id); const foe = w.addDrone(v3(me.flight.pos.x + 300, me.flight.pos.y + 20, me.flight.pos.z + 300), v3(9000, 900, 9000), 0.1, 999);
    for (let i = 0; i < 90; i++) { foe.flight.pos = v3(me.flight.pos.x + 300, me.flight.pos.y + 20, me.flight.pos.z + 300); foe.flight.vel = v3(); me.flight.rot = qAxis(v3(0, 1, 0), 0); me.input = { ...neutralPlayerInput(), throttle: 0.5, target: foe.id, weapon: ROCKETS, missile: i === 80, gun: i > 60 }; w.step(); }
    expect(me.rotor!.turret.yaw).toBeGreaterThan(0.6); expect(me.rotor!.turret.yaw).toBeLessThan(1); expect(me.ammo[ROCKETS]).toBe(2); const m = w.missiles.find((o) => o.owner === me.id)!; expect(angleBetween(m.dir, forward(me.flight.rot))).toBeLessThan(0.08); expect(me.ammo[HEAT]).toBe(2); expect(w.takeEvents().some((e) => e.t === 'hit' && e.victim === foe.id)).toBe(true);
  });
  it('folds the Comanche\'s gun into its fairing when idle, and swings it out before the first round', () => {
    const { w, me } = match('dogfight', 'comanche'), t = me.rotor!.turret; for (const j of [...w.jets.values()]) if (j !== me) w.removeJet(j.id); const step = (gun: boolean) => { me.input = { ...neutralPlayerInput(), throttle: 0.5, gun }; w.step(); };
    for (let i = 0; i < 60 * 3; i++) step(false); expect(Math.abs(t.yaw)).toBeLessThan(0.01); for (let i = 0; i < 60 * 4; i++) { step(false); if (t.yaw < -HELI_KIT.comanche.yaw - 0.05) expect(Math.abs(t.pitch)).toBeLessThan(0.05); } expect(t.yaw).toBeCloseTo(-Math.PI, 3);
    let ticks = 0; while (!me.firing && ticks < 300) { step(true); ticks++; expect(w.bullets.length === 0 || me.firing).toBe(true); } expect(ticks).toBeLessThan(75); expect(Math.abs(t.yaw)).toBeLessThan(0.2); let rounds = 0; for (let i = 0; i < 30; i++) { const heat = me.gunHeat; step(true); expect(me.firing).toBe(true); if (me.gunHeat > heat) rounds++; } expect(rounds).toBe(5);
    const k = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 0))); expect(k.snap.jets.find((o) => o.id === me.id)!.turret!.yaw).toBeCloseTo(t.yaw, 1);
  });
  it('calls in CCAs that fly with it, and its wingmen stay in the air above it', () => {
    const { w, me } = match('dogfight'); w.callCcas(me, 2); const wing = [...w.jets.values()].filter((j) => j.bot?.lead === me.id); expect(wing.length).toBeGreaterThan(2); let crashed = 0;
    for (const j of [...w.jets.values()]) if (j.team === 1) w.removeJet(j.id); for (let i = 0; i < 60 * 60; i++) { idle(me); w.step(); crashed += w.takeEvents().filter((e) => e.t === 'kill' && e.weapon === 'ground').length; if (i > 60 * 5 && w.team(1).length === 0) continue; } expect(crashed).toBe(0); expect(wing.filter((j) => j.alive).length).toBe(wing.length);
  });
  it('is repaired and rearmed quickly once it has landed at its base', () => {
    const { w, me } = match('dogfight'), a = AIRFIELDS.find((o) => o.team === 0)!; me.flight.pos = v3(a.x, a.elevation + 12, a.z); me.health = 30; me.ammo[ROCKETS] = 0; for (let i = 0; i < 60 * 14; i++) { me.input = { ...neutralPlayerInput(), throttle: 0.2 }; w.step(); } expect(me.deaths).toBe(0); expect(me.flight.mode).toBe(MODE.roll); expect(w.service(me)).toBe('landed'); expect(me.health).toBe(me.spec.health); expect(me.ammo[ROCKETS]).toBe(3);
  });
  it('a bot takes over while its pilot is away', () => {
    const { w, me } = match('ground'); w.setAway(me.id, true); for (let i = 0; i < 60 * 20; i++) w.step(); expect(me.type).toBe('apache'); expect(me.deaths).toBe(0); w.setAway(me.id, false); idle(me); w.step(); expect(me.alive).toBe(true);
  });
  it('is predicted in the browser exactly as the match flies it', () => {
    const { w, me } = match('dogfight', HELI_IDS[1]), p = new Predictor(); p.spec = me.spec; const see = () => p.reconcile(decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 0))).self!); see();
    let seq = 0; for (let i = 0; i < 240; i++) { const sent = p.predict({ ...neutralPlayerInput(), throttle: 0.8, pitch: Math.sin(i / 20) * 0.5, roll: Math.cos(i / 30) * 0.4, yaw: 0.2 }); seq = sent.seq; me.input = sent.input; w.step(); } expect(seq).toBe(240); expect(dist(p.state.pos, me.flight.pos)).toBeLessThan(0.05);
  });
});
