import { describe, expect, it } from 'vitest';
import {
  APPROACHES, DT, GEAR_HEIGHT, type Jet, LAUNCH_POINTS, MODE, type PilotJet, type PlayerInput, Terrain, World, add, baseSpeed, bestTurnSpeed, climbingAway, footing, forward, fromBay, JETS, JET_IDS, len, neutralPlayerInput, preset, qAxis, scale, stationsOf, takeoffInput, v3,
} from '../src/index.ts';

const terrain = new Terrain();
const jet = (type: PilotJet = 'thunder') => { const w = new World(terrain, 0, 3), j = w.addPlayer('Me', type, 0); j.input = neutralPlayerInput(); w.takeEvents(); return { w, j }; };
function fly(w: World, j: Jet, seconds: number, input: () => Partial<PlayerInput>, each?: () => void): void { for (let i = 0; i < seconds / DT && j.alive; i++) { j.input = { ...neutralPlayerInput(), gear: true, ...input() }; w.step(); each?.(); } }
function park(w: World, j: Jet, from: 'carrier' | 'airfield'): void { w.stage(j, from === 'carrier' ? 'catapult' : 'runway'); }

describe('a tiltrotor', () => {
  it.each(['carrier', 'airfield'] as const)('rises from the %s with nothing but throttle, clears the ground first and flies off on its wings', (from) => {
    const { w, j } = jet(); park(w, j, from); const s = j.flight, at = { ...s.pos }; expect(s.vtol).toBe(1);
    fly(w, j, 5, () => ({ throttle: 0 })); expect(s.pos).toEqual(at); expect(s.mode).not.toBe(MODE.air);
    let high = 0, lowest = Infinity; fly(w, j, 20, () => ({ throttle: 1, pitch: 0.15, gear: s.vel.y < 2 }), () => { const run = Math.hypot(s.pos.x - at.x, s.pos.z - at.z); if (run > 12 && !high) high = s.pos.y - at.y; if (high) lowest = Math.min(lowest, s.pos.y - at.y); });
    expect(high).toBeGreaterThan(8); expect(lowest).toBeGreaterThan(8); expect(j.alive).toBe(true); expect(s.vtol).toBe(0); expect(len(s.vel)).toBeGreaterThan(80);
  });
  it('needs no catapult and no tow', () => {
    const { w, j } = jet(); park(w, j, 'carrier'); fly(w, j, 4, () => ({ launch: true, throttle: 0 })); expect(j.flight.mode).toBe(MODE.catapult); expect(len(j.flight.vel)).toBe(0);
  });
  it('takes off by itself for bots and for automatic takeoff', () => {
    for (const from of ['carrier', 'airfield'] as const) { const { w, j } = jet(); park(w, j, from); let t = 0; for (; t < 20 && !climbingAway(j.flight); t += DT) fly(w, j, DT, () => takeoffInput(j.flight, j.spec)); expect(t).toBeLessThan(12); expect(j.alive).toBe(true); }
  });
  it('lands on the deck from a hover and lifts off again', () => {
    const { w, j } = jet(), p = LAUNCH_POINTS[0].find((l) => l.from === 'carrier')!; park(w, j, 'carrier'); const s = j.flight; Object.assign(s, { pos: add(p.pos, v3(0, 25, 0)), mode: MODE.air, vtol: 1, gear: 1 });
    fly(w, j, 25, () => ({ hover: true, throttle: 0 })); expect(s.mode).toBe(MODE.roll); expect(footing(s.pos)?.kind).toBe('deck'); expect(j.alive).toBe(true);
    fly(w, j, 5, () => ({ hover: true, throttle: 1 })); expect(s.mode).toBe(MODE.air); expect(s.pos.y - p.pos.y).toBeGreaterThan(10);
  });
  it('can also roll to a stop on a runway, with the rotors coming up as it does', () => {
    const { w, j } = jet(), s = j.flight, a = APPROACHES.find((o) => o.team === 0 && o.kind !== 'carrier')!, on = footing(a.aim)!, way = forward(qAxis(v3(0, 1, 0), a.heading));
    Object.assign(s, { pos: v3(a.aim.x, on.height + GEAR_HEIGHT + 1, a.aim.z), rot: qAxis(v3(0, 1, 0), a.heading), vel: add(scale(way, 55), v3(0, -2, 0)), mode: MODE.air, vtol: 0, gear: 1, engine: 0.2 }); j.flown = true;
    fly(w, j, 12, () => ({ throttle: 0 })); expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.roll); expect(s.vtol).toBe(1); expect(len(s.vel)).toBeLessThan(1);
  });
  it('is the slowest and makes the smallest turns', () => {
    const others = JET_IDS.filter((t) => !JETS[t].tiltrotor).map((t) => JETS[t]), me = JETS.thunder;
    for (const o of others) { expect(me.topSpeed).toBeLessThan(o.topSpeed); expect(baseSpeed(me)).toBeLessThan(baseSpeed(o)); expect(bestTurnSpeed(me)).toBeLessThan(bestTurnSpeed(o) * 0.75); }
  });
  it('is found by heat seekers only from closer', () => {
    const reach = (type: PilotJet) => { const { w, j } = jet('falcon'), t = w.addPlayer('It', type, 1); let most = 0; for (let d = 500; d < 4000; d += 50) { w.airborne(j, v3(0, 3000, 0), 0, 200); w.airborne(t, v3(0, 3000, d), 0, 200); j.losOk = true; if (w.canLock(j, w.mark(t.id, j.flight.pos)!, 0)) most = d; } return most; };
    expect(reach('thunder')).toBeLessThan(reach('falcon') * 0.8); expect(reach('thunder')).toBeGreaterThan(1000);
  });
  it('carries everything inside, so nothing gives it away', () => {
    expect(stationsOf('thunder').every((s) => s.inside)).toBe(true); expect(fromBay('thunder', preset('thunder', 'ground'), 4)).toBe(true);
  });
});
