import { afterEach, describe, expect, it } from 'vitest';
import {
  APPROACHES, CARRIERS, DECK_HEIGHT, DT, FRONT, GEAR_HEIGHT, type Jet, LAUNCH_POINTS, MODE, MOST_SWAY, Predictor, type SkyId, Terrain, Weather, World, approachSpeed, clamp, deckLift, dist, footing, fromShip, glidePoint, guide, gust,
  len, neutralPlayerInput, norm, steerToward, sub, swayOf, up, useSea, v3,
} from '../src/index.ts';

const terrain = new Terrain(), home = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!;
const match = (sky: SkyId, type: Parameters<World['addPlayer']>[1] = 'hornet', seed = 5) => { const w = new World(terrain, 0, seed, false, 'dogfight', sky), j = w.addPlayer('Me', type, 0); j.input = neutralPlayerInput(); w.takeEvents(); return { w, j }; };
afterEach(() => useSea(0));

describe('changing weather', () => {
  const later = (sky: SkyId = 'changing', seed = 9) => new Weather(terrain, sky, seed);
  it('starts fair, brings a storm, and clears up again, the same for everyone', () => {
    const a = later(), b = later(), other = later('changing', 10), from = a.forecast(0)!; expect(from.spell).toBe('fair'); expect(from.left).toBeGreaterThanOrEqual(FRONT.first[0]);
    for (const t of [700, 0, 130, 60, 400]) { a.set(t); b.set(t); expect(a.storm).toBe(b.storm); expect(a.clouds.map((c) => c.here)).toEqual(b.clouds.map((c) => c.here)); } expect(other.forecast(0)!.left).not.toBe(from.left);
    const spells: string[] = []; let was = 0; for (let t = 0; t < 900; t += 0.5) { const f = a.forecast(t)!; if (spells.at(-1) !== f.spell) spells.push(f.spell); a.set(t); expect(Math.abs(a.storm - was)).toBeLessThan(0.03); was = a.storm; if (f.spell === 'fair') expect(a.storm).toBe(0); if (f.spell === 'storm') expect(a.storm).toBe(1); }
    expect(spells.slice(0, 5)).toEqual(['fair', 'building', 'storm', 'passing', 'fair']);
  });
  it('fills the sky with cloud that hides a jet only while it is there', () => {
    const w = later(), low = v3(0, 1900, 0), high = v3(0, 2900, 300); w.become(0); const few = w.clouds.filter((c) => c.here > 0).length; expect(few).toBeGreaterThan(10); expect(w.light).toBe(1); const before = w.clear(low, high);
    w.become(1); expect(w.clouds.every((c) => c.here === 1)).toBe(true); expect(w.clouds.length).toBeGreaterThan(few); expect(w.light).toBeLessThan(0.7); expect(w.clear(low, high)).toBe(0); expect(before).toBeGreaterThan(0);
  });
  it('leaves every other sky as it is', () => {
    for (const sky of ['day', 'sunset', 'night'] as const) { const w = later(sky); for (const t of [0, 200, 400]) { w.set(t); expect(w.storm + w.rough + w.cover).toBe(0); expect(w.forecast(t)).toBeNull(); } }
    const s = later('storm'); s.set(50); expect([s.storm, s.rough, s.cover]).toEqual([1, 1, 1]); const lesson = new Weather(null, 'storm'); lesson.set(50); expect(lesson.rough).toBe(0);
  });
});

describe('a rough sea', () => {
  it('moves ships within limits, smoothly, and not at all when calm', () => {
    let low = 0, high = 0; for (let t = 0; t < 600; t += 0.1) { useSea(t, 1, 1); for (const [x, z] of [[0, -160], [0, 160], [-35, 0]]) { const { lift, rise } = deckLift(x, z); low = Math.min(low, lift); high = Math.max(high, lift); expect(Math.abs(rise)).toBeLessThan(3.5); } }
    expect(high).toBeGreaterThan(2); expect(Math.max(high, -low)).toBeLessThan(MOST_SWAY); expect(swayOf(0, 77, 0)).toEqual({ heave: 0, pitch: 0, roll: 0 }); useSea(77); expect(deckLift(10, 100)).toEqual({ lift: 0, rise: 0 }); expect(len(gust(v3()))).toBe(0);
    useSea(20, 1, 1); const on = footing(fromShip(CARRIERS[0], v3(0, 5, 100)))!; expect(on.height - DECK_HEIGHT).toBeCloseTo(deckLift(0, 100).lift, 5);
  });
  it('carries jets on the catapult up and down with the deck, and lets them launch', () => {
    const { w, j } = match('storm'); w.stage(j, 'catapult'); const s = j.flight, seen: number[] = [];
    for (let i = 0; i < 900; i++) { j.input = neutralPlayerInput(); w.step(); seen.push(s.pos.y); expect(s.pos.y - GEAR_HEIGHT).toBeCloseTo(footing(s.pos)!.height, 1); } expect(j.alive).toBe(true); expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(1.5); expect(up(s.rot).y).toBeGreaterThan(0.999);
    for (let i = 0; i < 600 && s.mode !== MODE.air; i++) { j.input = { ...neutralPlayerInput(), throttle: 1, launch: true }; w.step(); } expect(s.mode).toBe(MODE.air);
    for (let i = 0; i < 240; i++) { j.input = { ...neutralPlayerInput(), throttle: 1, ...steerToward(s, norm(v3(s.vel.x, len(s.vel) * 0.12, s.vel.z))) }; w.step(); } expect(j.alive).toBe(true); expect(s.pos.y).toBeGreaterThan(DECK_HEIGHT + 20);
  });
  it('puts new jets on the deck where it is at that moment', () => {
    const { w, j } = match('storm'); for (let i = 0; i < 400; i++) w.step(); for (let n = 0; n < 5; n++) { for (let i = 0; i < 100; i++) w.step(); w.stage(j, 'catapult'); w.step(); expect(j.alive).toBe(true); expect(j.flight.mode).toBe(MODE.catapult); expect(j.flight.pos.y - GEAR_HEIGHT).toBeCloseTo(footing(j.flight.pos)!.height, 1); }
  });
});

/** Fly the glide path as a careful pilot would, seeing everything a quarter of a second late. */
function approach(w: World, j: Jet, late = 15): number {
  w.stage(j, home, 2200); j.flight.gear = 1; const s = j.flight, seen: { x: number; y: number; z: number }[] = []; let wire = 0;
  for (let i = 0; i < 3600 && j.alive; i++) {
    const ahead = Math.max(guide(home, s.pos).left * 0.75, 0); seen.push(norm(sub(glidePoint(home, Math.min(ahead, guide(home, s.pos).left - 140)), s.pos))); const aim = seen[Math.max(0, i - late)], want = approachSpeed(j.spec), speed = len(s.vel);
    j.input = { ...neutralPlayerInput(), ...steerToward(s, aim), throttle: clamp(0.45 + (want - speed) * 0.08, 0, 1), gear: true, hook: true }; w.step(); for (const e of w.takeEvents()) if (e.t === 'trap') wire = e.wire;
    if (s.mode === MODE.trap && len(s.vel) < 1) break; if (s.mode === MODE.air && guide(home, s.pos).left < -250) break;
  }
  return wire;
}
describe('landing on a carrier in a storm', () => {
  it('can be done by a careful pilot nearly every time', () => {
    let caught = 0; for (let n = 0; n < 12; n++) { const { w, j } = match('storm', (['hornet', 'falcon', 'eagle'] as const)[n % 3], n + 1); w.tick = n * 157; if (approach(w, j)) caught++; } expect(caught).toBeGreaterThanOrEqual(9);
  });
  it('ends on the moving deck, and the crew brings the jet back to the catapult', () => {
    const { w, j } = match('storm'); w.tick = 157; expect(approach(w, j)).toBeGreaterThan(0); const s = j.flight, over = () => s.pos.y - GEAR_HEIGHT - footing(s.pos)!.height;
    for (let i = 0; i < 300; i++) { j.input = { ...neutralPlayerInput(), gear: true }; w.step(); expect(Math.abs(over())).toBeLessThan(0.05); } for (let i = 0; i < 1800 && s.mode !== MODE.catapult; i++) { j.input = { ...neutralPlayerInput(), gear: true, launch: i < 2 }; w.step(); expect(Math.abs(over())).toBeLessThan(0.1); }
    expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.catapult); expect(LAUNCH_POINTS[0].some((p) => Math.hypot(p.pos.x - s.pos.x, p.pos.z - s.pos.z) < 0.5)).toBe(true);
  });
  it('works straight down for jets that hover, and for helicopters', () => {
    for (const type of ['lightning', 'osprey', 'apache'] as const) {
      const { w, j } = match('storm', type), s = j.flight; s.pos = fromShip(CARRIERS[0], v3(-10, 35, -60)); s.vel = v3(); s.mode = MODE.air; s.gear = 1; s.vtol = type === 'apache' ? s.vtol : 1; s.engine = 0.7; j.flown = true;
      for (let i = 0; i < 2400 && s.mode === MODE.air && j.alive; i++) { j.input = { ...neutralPlayerInput(), hover: true, gear: true, throttle: type === 'apache' ? (s.pos.y > DECK_HEIGHT + 12 ? 0.36 : 0.44) : 0 }; w.step(); } expect(j.alive, type).toBe(true); expect(s.mode, type).toBe(MODE.roll);
      for (let i = 0; i < 300; i++) { j.input = { ...neutralPlayerInput(), hover: true, gear: true, throttle: 0 }; w.step(); } expect(j.alive, type).toBe(true); expect(s.mode, type).toBe(MODE.roll); expect(Math.hypot(s.vel.x, s.vel.z), type).toBeLessThan(0.5);
    }
  });
});

it('is the same in the browser as on the server, before messages arrive', () => {
  const { w, j } = match('changing'), weather = new Weather(terrain, 'changing', w.weather.seed), p = new Predictor(), quarter = w.weather.forecast(1)!.left + FRONT.build + FRONT.lag + 20;
  w.tick = Math.round(quarter * 60); w.stage(j, home, 900); j.flight.gear = 1; p.spec = j.spec; p.before = (tick) => weather.stir(tick * DT); p.reconcile(w.selfState(j, 0), w.tick); const sent: ReturnType<Predictor['predict']>[] = [];
  for (let i = 0; i < 400 && j.alive; i++) { // The server is ten ticks behind what the pilot sees
    sent.push(p.predict({ ...neutralPlayerInput(), gear: true, hook: true, throttle: 0.5 })); if (i < 10) continue; const now = sent[i - 10]; j.input = now.input; w.step(); if (i % 3 === 0 && j.alive) { p.reconcile(w.selfState(j, now.seq), w.tick); expect(p.lastError).toBeLessThan(0.01); }
  }
  expect(w.weather.storm).toBe(1); expect(dist(p.state.pos, j.flight.pos)).toBeLessThan(30);
});
