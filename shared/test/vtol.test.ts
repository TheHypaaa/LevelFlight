import { describe, expect, it } from 'vitest';
import {
  AIRFIELDS, APPROACHES, CARRIERS, CONVERT_SPEED, DECK_HEIGHT, DT, GEAR_HEIGHT, type GameEvent, type Jet, LAUNCH_POINTS, MODE, type PlayerInput, Predictor, Terrain, World, clamp, decodeSnapshot, dist, encodeSnapshot,
  footing, forward, fromShip, hoverToward, len, neutralPlayerInput, qAxis, right, scale, up, v3,
} from '../src/index.ts';

const terrain = new Terrain(), HOLD = 0.5;
const jet = (type: 'lightning' | 'raptor' = 'lightning') => { const w = new World(terrain, 0, 3), j = w.addPlayer('Me', type, 0); j.input = neutralPlayerInput(); w.takeEvents(); return { w, j }; };
function fly(w: World, j: Jet, seconds: number, input: Partial<PlayerInput> | (() => Partial<PlayerInput>), each?: () => void): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < seconds / DT && j.alive; i++) { j.input = { ...neutralPlayerInput(), throttle: HOLD, hover: true, gear: true, ...(typeof input === 'function' ? input() : input) }; w.step(); events.push(...w.takeEvents()); each?.(); }
  return events;
}
function park(j: Jet, from: 'carrier' | 'airfield'): void { const p = LAUNCH_POINTS[0].find((l) => l.from === from)!; Object.assign(j.flight, { pos: { ...p.pos }, rot: qAxis(v3(0, 1, 0), p.heading), vel: v3(), mode: from === 'carrier' ? MODE.catapult : MODE.roll }); }
/** Level flight over open sea. */
function cruise(j: Jet, speed: number, height = 300): void { const at = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!; Object.assign(j.flight, { pos: v3(at.aim.x - Math.sin(at.heading) * 1500, height, at.aim.z - Math.cos(at.heading) * 1500), rot: qAxis(v3(0, 1, 0), at.heading), vel: scale(forward(qAxis(v3(0, 1, 0), at.heading)), speed), mode: MODE.air, gear: 0, engine: 0.5 }); j.flown = true; }

describe('vertical takeoff', () => {
  it.each(['carrier', 'airfield'] as const)('rises straight up from the %s, and holds height with the throttle in the middle', (from) => {
    const { w, j } = jet(); park(j, from); const s = j.flight, at = { ...s.pos };
    fly(w, j, 2, { throttle: 1 }); expect(s.mode).not.toBe(MODE.air); expect(s.vtol).toBeGreaterThan(0.5); // The doors have to be open first
    fly(w, j, 6, { throttle: 1 }); expect(s.mode).toBe(MODE.air); expect(s.pos.y - at.y).toBeGreaterThan(15); expect(Math.hypot(s.pos.x - at.x, s.pos.z - at.z)).toBeLessThan(3);
    fly(w, j, 3, {}); const y = s.pos.y; fly(w, j, 20, {}); expect(Math.abs(s.pos.y - y)).toBeLessThan(1); expect(len(s.vel)).toBeLessThan(0.3); expect(up(s.rot).y).toBeGreaterThan(0.99); expect(j.alive).toBe(true);
  });
  it('stays put while the throttle is in the middle, and other jets cannot do it', () => {
    const a = jet(); park(a.j, 'airfield'); fly(a.w, a.j, 8, {}); expect(a.j.flight.mode).toBe(MODE.roll); expect(len(a.j.flight.vel)).toBe(0);
    const b = jet('raptor'); park(b.j, 'carrier'); fly(b.w, b.j, 8, { throttle: 1 }); expect(b.j.flight.vtol).toBe(0); expect(b.j.flight.mode).toBe(MODE.catapult);
  });
  it('flies away on its wings from a hover without sinking', () => {
    const { w, j } = jet(); park(j, 'carrier'); fly(w, j, 7, { throttle: 1 }); const s = j.flight; let lowest = Infinity;
    fly(w, j, 16, () => ({ hover: false, gear: false, throttle: 1, ...hoverToward(s, { ...forward(s.rot), y: 0.05 }, true) }), () => { lowest = Math.min(lowest, s.pos.y - DECK_HEIGHT); });
    expect(s.vtol).toBe(0); expect(len(s.vel)).toBeGreaterThan(100); expect(lowest).toBeGreaterThan(8); expect(j.alive).toBe(true);
  });
});

describe('slowing to a hover', () => {
  it.each([[90, 0], [125, 0], [125, 2.6], [110, -1.2]])('stops from %i m/s with %f rad of bank and hardly changes height', (speed, bank) => {
    const { w, j } = jet(); cruise(j, speed); const s = j.flight; s.rot = { ...s.rot }; const q = qAxis(v3(0, 0, 1), bank), h = qAxis(v3(0, 1, 0), Math.atan2(s.vel.x, s.vel.z)); s.rot = { x: h.y * q.z + h.w * q.x, y: h.w * q.y + h.y * q.w, z: h.w * q.z, w: h.w * q.w - h.y * q.y };
    const y = s.pos.y; let low = y, high = y; fly(w, j, 45, {}, () => { low = Math.min(low, s.pos.y); high = Math.max(high, s.pos.y); });
    expect(j.alive).toBe(true); expect(s.vtol).toBe(1); expect(len(s.vel)).toBeLessThan(0.5); expect(up(s.rot).y).toBeGreaterThan(0.99); expect(y - low).toBeLessThan(bank ? 110 : 30); expect(high - y).toBeLessThan(40);
  });
  it('keeps the doors shut when too fast', () => { const { w, j } = jet(); cruise(j, 220); fly(w, j, 2, { throttle: 1, gear: false }); expect(len(j.flight.vel)).toBeGreaterThan(CONVERT_SPEED); expect(j.flight.vtol).toBe(0); });
  it('moves the way the sticks point, and turns on the spot', () => {
    const { w, j } = jet(), s = j.flight; const settle = () => { cruise(j, 1); s.vtol = 1; s.engine = 0.8; s.gear = 1; fly(w, j, 2, {}); };
    const moved = () => { const f = forward(s.rot), r = right(s.rot); return { f: s.vel.x * f.x + s.vel.z * f.z, r: s.vel.x * r.x + s.vel.z * r.z }; };
    settle(); fly(w, j, 5, { pitch: -0.5 }); expect(moved().f).toBeGreaterThan(10); settle(); fly(w, j, 5, { pitch: 1 }); expect(moved().f).toBeLessThan(-8);
    settle(); fly(w, j, 5, { roll: 1 }); expect(moved().r).toBeGreaterThan(8); expect(right(s.rot).y).toBeLessThan(0.02);
    settle(); const before = forward(s.rot); fly(w, j, 1.5, { yaw: 1 }); const after = forward(s.rot); expect(before.z * after.x - before.x * after.z).toBeGreaterThan(0.7); expect(len(s.vel)).toBeLessThan(1);
  });
});

describe('vertical landing', () => {
  it('sets down gently on the deck with the throttle held at the bottom, gets serviced, and can go up again', () => {
    const { w, j } = jet(), s = j.flight; cruise(j, 1); s.pos = fromShip(CARRIERS[0], v3(-10, 60, -60)); s.vtol = 1; s.gear = 1; s.engine = 0.8; j.health = 30; let sink = 0;
    const events = fly(w, j, 40, { throttle: 0 }, () => { if (s.mode === MODE.air) sink = -s.vel.y; });
    expect(j.alive).toBe(true); expect(events.some((e) => e.t === 'touch' && e.deck)).toBe(true); expect(sink).toBeLessThan(1.6); expect(s.pos.y).toBeCloseTo(DECK_HEIGHT + GEAR_HEIGHT, 3); expect(j.health).toBe(j.spec.health);
    fly(w, j, 4, { throttle: 1 }); expect(s.mode).toBe(MODE.air);
  });
  it('waits above the ground until the gear is down, and never settles on the sea', () => {
    const { w, j } = jet(), s = j.flight; const a = AIRFIELDS.find((f) => f.team === 0)!; cruise(j, 1); s.pos = v3(a.x, a.elevation + 60, a.z); s.vtol = 1; s.engine = 0.8;
    fly(w, j, 40, { throttle: 0, gear: false }); expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.air); fly(w, j, 20, { throttle: 0 }); expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.roll);
    cruise(j, 1, 60); s.vtol = 1; s.engine = 0.8; fly(w, j, 40, { throttle: 0 }); expect(j.alive).toBe(true); expect(footing(s.pos)).toBeNull(); expect(s.pos.y).toBeGreaterThan(8);
  });
  it('can be flown from a normal approach to a spot on deck by pointing at it', () => {
    const { w, j } = jet(), s = j.flight; cruise(j, 110, 150); const spot = fromShip(CARRIERS[0], v3(-10, GEAR_HEIGHT, -60));
    fly(w, j, 150, () => {
      const away = v3(spot.x - s.pos.x, 0, spot.z - s.pos.z), far = len(away), over = far < 3, dir = scale(away, 1 / Math.max(1, far)), rush = clamp(far / 1500, 0.08, 0.42);
      return { ...(over ? {} : { ...hoverToward(s, { ...dir, y: -0.2 }), pitch: -rush }), throttle: over ? 0 : clamp(0.5 + (DECK_HEIGHT + 25 - s.pos.y) * 0.02, 0.2, 0.8) };
    });
    expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.roll); expect(dist(s.pos, spot)).toBeLessThan(8);
  });
});

it('sends the doors, nozzle and lever between browser and server', () => {
  const { w, j } = jet(); park(j, 'carrier'); fly(w, j, 2, { throttle: 1 }); const back = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(j, 7)));
  expect(back.snap.jets[0].vtol).toBeCloseTo(j.flight.vtol, 2); expect(back.self!.flight.vtol).toBeCloseTo(j.flight.vtol, 5); expect(back.self!.outFor).toBe(0);
  const p = new Predictor(); p.spec = j.spec; p.reconcile(w.selfState(j, 0)); const input = { ...neutralPlayerInput(), hover: true, gear: true, throttle: 1 };
  for (let i = 0; i < 300; i++) { const sent = p.predict(input).input; expect(sent.hover).toBe(true); j.input = sent; w.step(); } expect(dist(p.state.pos, j.flight.pos)).toBeLessThan(0.01); expect(p.state.mode).toBe(MODE.air);
});
