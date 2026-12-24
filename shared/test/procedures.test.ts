import { describe, expect, it } from 'vitest';
import {
  APPROACHES, type Approach, DECK_HEIGHT, DT, GEAR_HEIGHT, type GameEvent, JETS, JET_IDS, type Jet, LAUNCH_POINTS, MATCH, MODE, Terrain, World, approachSpeed, clamp, climbingAway, footing,
  forward, glidePoint, guide, len, neutralPlayerInput, norm, qAxis, scale, steerToward, sub, takeoffInput, v3,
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
