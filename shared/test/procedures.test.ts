import { describe, expect, it } from 'vitest';
import {
  AIRFIELDS, APPROACHES, type Approach, DECK_HEIGHT, DT, GEAR_HEIGHT, type GameEvent, JETS, JET_IDS, type Jet, LAUNCH_POINTS, MATCH, MODE, type MapId, Predictor, Terrain, World, approachSpeed, clamp, climbingAway, footing,
  forward, glidePoint, guide, len, neutralPlayerInput, norm, qAxis, scale, steerToward, sub, takeoffInput, up, useMap, v3,
} from '../src/index.ts';

const terrain = new Terrain();
const alone = (type: (typeof JET_IDS)[number] = 'raptor') => { const w = new World(terrain, 0, 3), j = w.addPlayer('Me', type, 0); w.takeEvents(); return { w, j }; };
function start(j: Jet, n: number): void { const p = LAUNCH_POINTS[0][n]; j.flight.pos = { ...p.pos }; j.flight.rot = qAxis(v3(0, 1, 0), p.heading); j.flight.mode = p.from === 'carrier' ? MODE.catapult : MODE.roll; }
/** Put the jet on final and fly it down the glide path the way a player with the mouse would. */
function land(w: World, j: Jet, a: Approach, o: { gear?: boolean; hook?: boolean; from?: number; until?: () => boolean } = {}): GameEvent[] {
  const spec = JETS[j.type], v = approachSpeed(spec), f = j.flight, events: GameEvent[] = [], dir = norm(sub(a.aim, glidePoint(a, 1000)));
  f.mode = MODE.air; f.pos = glidePoint(a, o.from ?? 1500); f.vel = scale(norm(v3(dir.x, -0.06, dir.z)), v); f.rot = qAxis(v3(0, 1, 0), a.heading); f.gear = 1; f.engine = 0.3; j.flown = true;
  for (let i = 0; i < 60 * 60 && j.alive && !o.until?.(); i++) {
    const g = guide(a, f.pos), down = f.mode !== MODE.air, aim = glidePoint(a, Math.max(-50, g.left - 350)), inp = (j.input = { ...neutralPlayerInput(), gear: true, hook: !!o.hook });
    Object.assign(inp, steerToward(f, down ? v3(Math.sin(a.heading), 0, Math.cos(a.heading)) : sub(aim, f.pos)));
    inp.throttle = down ? 0 : clamp(0.27 + (v - len(f.vel)) * 0.08, 0, 1); inp.brake = down;
    if (o.gear === false && g.left < 80) f.gear = 0;
    w.step(); events.push(...w.takeEvents());
    if (down && len(f.vel) < 0.1 && f.mode === MODE.roll) break;
  }
  return events;
}
const carrier = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!, runways = APPROACHES.filter((a) => a.kind === 'airfield' && a.team === 0);

describe('takeoff', () => {
  it.each(JET_IDS)('%s gets away from every launch point', (type) => {
    LAUNCH_POINTS[0].forEach((_, n) => {
      const { w, j } = alone(type); start(j, n); let t = 0;
      while (!climbingAway(j.flight) && t < 30) { Object.assign(j.input, takeoffInput(j.flight, JETS[type])); w.step(); t += DT; }
      expect(j.deaths, `point ${n}`).toBe(0); expect(t, `point ${n}`).toBeLessThan(16); expect(j.flight.gear).toBe(0);
    });
  });
  it('waits on the catapult for full throttle and the launch button', () => {
    const { w, j } = alone(); start(j, 0); const at = { ...j.flight.pos }, run = (s: number) => { for (let i = 0; i < s / DT; i++) w.step(); };
    j.input.throttle = 1; run(3); expect(j.flight.mode).toBe(MODE.catapult); expect(j.flight.pos).toEqual(at);
    j.input.throttle = 0.3; run(1); j.input.launch = true; run(2); expect(j.flight.mode).toBe(MODE.catapult);
    j.input.throttle = 1; run(1.5); expect(j.flight.mode).toBe(MODE.stroke); expect(w.takeEvents().filter((e) => e.t === 'catapult').length).toBe(1);
  });
  it('keeps the gear down while the jet stands on it', () => { const { w, j } = alone(); start(j, 5); j.input.gear = false; j.input.throttle = 0; for (let i = 0; i < 300; i++) w.step(); expect(j.flight.gear).toBe(1); expect(len(j.flight.vel)).toBe(0); });
  it('protects a jet until it has taken off', () => { const { w, j } = alone(); start(j, 0); j.input.throttle = 0; for (let i = 0; i < 20 / DT; i++) w.step(); w.damage(j, 999, 255, 'gun'); expect(j.alive).toBe(true); expect(MATCH.protect).toBeLessThan(20); });
});

describe('landing', () => {
  it.each(JET_IDS.filter((id) => !JETS[id].hovers))('%s stops on a wire, is towed to a catapult and flies again', (type) => {
    const { w, j } = alone(type), events = land(w, j, carrier, { hook: true });
    expect(j.alive, JSON.stringify(events)).toBe(true); const trap = events.find((e) => e.t === 'trap'); expect(trap).toBeDefined(); expect(events.some((e) => e.t === 'touch' && e.deck)).toBe(true);
    expect(footing(j.flight.pos)?.kind).toBe('deck'); expect(j.flight.pos.y).toBeCloseTo(DECK_HEIGHT + GEAR_HEIGHT, 3);
    j.input = { ...neutralPlayerInput(), throttle: 0, launch: true }; w.step(); expect(j.flight.mode).toBe(MODE.tow); j.input.launch = false;
    for (let i = 0; i < 20 / DT && j.flight.mode === MODE.tow; i++) w.step(); expect(j.flight.mode).toBe(MODE.catapult);
    for (let i = 0; i < 20 / DT && !climbingAway(j.flight); i++) { Object.assign(j.input, takeoffInput(j.flight, JETS[type])); w.step(); } expect(climbingAway(j.flight)).toBe(true); expect(j.deaths).toBe(0);
  });
  it('without the hook runs off the angled deck with speed to climb away', () => {
    const { w, j } = alone(); let left = false; land(w, j, carrier, { until: () => j.flight.mode === MODE.roll });
    for (let i = 0; i < 12 / DT && j.alive; i++) { j.input = { ...neutralPlayerInput(), ...steerToward(j.flight, v3(Math.sin(carrier.heading), 0.2, Math.cos(carrier.heading))), throttle: 1, burner: true, gear: true }; w.step(); left ||= j.flight.mode === MODE.air; }
    expect(left).toBe(true); expect(j.alive).toBe(true); expect(j.flight.pos.y).toBeGreaterThan(60);
  });
  it.each(JET_IDS)('%s stops on the runway from both ends', (type) => {
    for (const a of runways) { const { w, j } = alone(type), e = land(w, j, a); expect(j.alive, JSON.stringify(e)).toBe(true); expect(footing(j.flight.pos)?.kind).toBe('runway'); expect(len(j.flight.vel)).toBeLessThan(0.2); }
  });
  it('wrecks the jet with the gear up, and says why', () => {
    for (const a of [carrier, runways[0]]) { const { w, j } = alone(), e = land(w, j, a, { gear: false }); expect(j.alive).toBe(false); expect(e.find((x) => x.t === 'kill')).toMatchObject({ weapon: 'ground', why: 'gear' }); }
  });
  it('wrecks the jet when it drops too fast', () => {
    const { w, j } = alone(); const f = j.flight; Object.assign(f, { mode: MODE.air, gear: 1, pos: v3(runways[0].aim.x, 45, runways[0].aim.z), rot: qAxis(v3(0, 1, 0), runways[0].heading) }); f.vel = v3(...(Object.values(scale(forward(f.rot), 75)) as [number, number, number])); f.vel.y = -16; j.input = { ...neutralPlayerInput(), gear: true, throttle: 0.2 };
    let why; for (let i = 0; i < 120 && j.alive; i++) { f.vel.y = -16; w.step(); } why = w.takeEvents().find((e) => e.t === 'kill'); expect(why).toMatchObject({ why: 'sink' });
  });
  it('repairs a parked jet much faster than a passing one', () => {
    const { w, j } = alone(); start(j, 5); j.input.throttle = 0; j.health = 10; j.ammo = j.caps.map(() => 0); for (let i = 0; i < 3 / DT; i++) w.step(); expect(j.health).toBe(JETS.raptor.health); expect(j.ammo).toEqual(j.caps);
  });
});

it('the ground under every airfield is flat where jets can roll', () => {
  for (let x = -8000; x <= 8000; x += 25) for (let z = -2000; z <= 2000; z += 25) { const f = footing(v3(x, 0, z)); if (f && f.kind !== 'deck') expect(terrain.height(x, z)).toBeGreaterThan(27.5); }
});

describe('off the catapult', () => {
  it.each(JET_IDS)('%s raises its nose gently', (type) => {
    const { w, j } = alone(type), s = j.flight; start(j, 1); let aim = forward(s.rot), was = 0, peak = 0, rate = 0, low = Infinity;
    for (let i = 0, air = 0; i < 12 / DT && air < 5; i++) {
      if (s.mode === MODE.stroke && aim.y < 0.1) aim = norm(v3(aim.x, aim.y + 0.12 * DT, aim.z)); // What the mouse aim does during the launch
      j.input = { ...neutralPlayerInput(), throttle: 1, burner: true, launch: s.mode === MODE.catapult, gear: air < 0.8, ...steerToward(s, aim) }; w.step();
      if (s.mode === MODE.air) { air += DT; const nose = Math.asin(forward(s.rot).y); peak = Math.max(peak, nose); rate = Math.max(rate, (nose - was) / DT); was = nose; low = Math.min(low, s.pos.y); }
    }
    expect(j.deaths).toBe(0); expect((peak * 180) / Math.PI).toBeLessThan(18); expect((rate * 180) / Math.PI).toBeLessThan(25); expect(low).toBeGreaterThan(DECK_HEIGHT);
  });
});

describe('open country', () => {
  /** A jet about to roll off the flat part of its base, `turn` twelfths of a circle from the runway. */
  function leave(ground: Terrain, type: (typeof JET_IDS)[number], turn: number, speed: number) {
    const w = new World(ground, 0, 3), j = w.addPlayer('Me', type, 0), a = AIRFIELDS[0], h = a.heading + (turn * Math.PI) / 6, d = v3(Math.sin(h), 0, Math.cos(h)), at = (r: number) => v3(a.x + d.x * r, a.elevation + 0.22 + GEAR_HEIGHT, a.z + d.z * r);
    let r = 0; while (footing(at(r))) r += 2; Object.assign(j.flight, { pos: at(r - 6), rot: qAxis(v3(0, 1, 0), h), vel: scale(d, speed), mode: MODE.roll, gear: 1, engine: 0 }); j.flown = true; w.takeEvents(); return { w, j };
  }
  const braking = { ...neutralPlayerInput(), throttle: 0, gear: true, brake: true };
  it.each(['isles', 'reef', 'city', 'fjords'] as MapId[])('%s: a jet that brakes on the grass comes to rest on its wheels', (map) => {
    const ground = new Terrain(map); useMap(map);
    let wet = 0; for (const type of JET_IDS) for (let turn = 0; turn < 12; turn++) {
      const { w, j } = leave(ground, type, turn, 25), s = j.flight; let far = 0;
      for (let i = 0; i < 12 / DT && j.alive; i++) { j.input = braking; w.step(); far = Math.max(far, Math.abs(s.pos.y - GEAR_HEIGHT - (footing(s.pos)?.height ?? ground.height(s.pos.x, s.pos.z)))); }
      if (!j.alive && ground.height(s.pos.x, s.pos.z) < 0) { wet++; continue; } // One bank on the reef drops straight into the sea.
      expect(j.deaths, `${type} ${turn}`).toBe(0); expect(len(s.vel)).toBeLessThan(0.5); expect(s.mode).toBe(MODE.roll); expect(far, 'wheels on the ground').toBeLessThan(0.5); const e = 9, g = ground, n = norm(v3((g.height(s.pos.x - e, s.pos.z) - g.height(s.pos.x + e, s.pos.z)) / (2 * e), 1, (g.height(s.pos.x, s.pos.z - e) - g.height(s.pos.x, s.pos.z + e)) / (2 * e))), u = up(s.rot); expect(u.x * n.x + u.y * n.y + u.z * n.z, 'level with the ground').toBeGreaterThan(0.999);
    }
    expect(wet).toBeLessThanOrEqual(map === 'reef' ? JET_IDS.length : 0); useMap('isles');
  });
  it('still ends in the sea, and against a hillside', () => {
    const { w, j } = leave(terrain, 'raptor', 0, 60); for (let i = 0; i < 40 / DT && j.alive; i++) { j.input = { ...neutralPlayerInput(), gear: true, throttle: 0.3 }; w.step(); } expect(j.alive).toBe(false); expect(terrain.height(j.flight.pos.x, j.flight.pos.z)).toBeLessThan(0.2);
    // The steepest slope on the map, taken head on.
    let best = 0, x = 0, z = 0, dx = 0, dz = 0; for (let a = -7000; a < 7000; a += 50) for (let b = -7000; b < 7000; b += 50) { const gx = (terrain.height(a + 9, b) - terrain.height(a - 9, b)) / 18, gz = (terrain.height(a, b + 9) - terrain.height(a, b - 9)) / 18, g = Math.hypot(gx, gz); if (g > best && terrain.height(a, b) > 20) { best = g; x = a; z = b; dx = gx / g; dz = gz / g; } }
    expect(best).toBeGreaterThan(0.7); const b = alone(), h = Math.atan2(dx, dz); Object.assign(b.j.flight, { pos: v3(x, terrain.height(x, z) + GEAR_HEIGHT, z), rot: qAxis(v3(0, 1, 0), h), vel: v3(dx * 50, 0, dz * 50), mode: MODE.roll, gear: 1 }); b.j.flown = true;
    for (let i = 0; i < 60 && b.j.alive; i++) { b.j.input = braking; b.w.step(); } expect(b.j.alive).toBe(false);
  });
  it('is predicted by the browser exactly as the server flies it', () => {
    const { w, j } = leave(terrain, 'falcon', 3, 45), p = new Predictor(); p.spec = j.spec; p.reconcile(w.selfState(j, 0)); let off = 0;
    for (let i = 0; i < 4 / DT && j.alive; i++) { j.input = p.predict({ ...braking, yaw: 0.4 }).input; w.step(); off = Math.max(off, len(sub(p.state.pos, j.flight.pos))); }
    expect(off).toBeLessThan(0.01);
  });
});
