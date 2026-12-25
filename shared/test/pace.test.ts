import { describe, expect, it } from 'vitest';
import { DT, GRAVITY, addScaled, angleBetween, JETS, JET_IDS, type FlightState, airDensity, approachSpeed, baseSpeed, bestTurnSpeed, holdSpeed, len, lookRotation, neutralInput, newFlightState, scale, steerToward, stepFlight, turnShare, v3 } from '../src/index.ts';

const level = (speed: number, y = 1000): FlightState => ({ ...newFlightState(), pos: v3(0, y, 0), vel: v3(0, 0, speed) });
function fly(s: FlightState, id: (typeof JET_IDS)[number], seconds: number, order: number, landing = false) {
  const spec = JETS[id]; for (let i = 0; i < seconds / DT; i++) stepFlight(s, { ...neutralInput(), ...steerToward(s, v3(0, landing ? -0.05 : s.aoa - s.vel.y / 200, 1)), gear: landing, ...holdSpeed(s, spec, baseSpeed(spec, landing), order, landing) }, spec, DT);
  return len(s.vel);
}

describe.each(JET_IDS)('speed of the %s', (id) => {
  const spec = JETS[id], base = baseSpeed(spec);
  it('returns to the base speed from above and below, low and high', () => {
    for (const y of [300, 3500]) for (const v of [120, 380]) expect(Math.abs(fly(level(v, y), id, 25, 0) - base)).toBeLessThan(4);
  });
  it('speeds up and slows down for as long as it is asked to, without stalling', () => {
    const s = level(base); expect(fly(s, id, 12, 1)).toBeGreaterThan(base + 90); fly(s, id, 25, 0); expect(Math.abs(len(s.vel) - base)).toBeLessThan(4);
    const slow = fly(s, id, 15, -1); expect(slow).toBeLessThan(bestTurnSpeed(spec) * 0.7); expect(slow).toBeGreaterThan(spec.stallSpeed * 1.25); expect(Math.abs(s.pos.y - 1000)).toBeLessThan(150);
    expect(fly(s, id, 25, 0.3)).toBeGreaterThan(base + 10);
  });
  it('holds the landing speed down the glide path', () => { const s = level(approachSpeed(spec) * 1.4); s.gear = 1; expect(Math.abs(fly(s, id, 15, 0, true) - approachSpeed(spec))).toBeLessThan(3); });
  it('really turns quickest at the speed the meter shows', () => {
    for (const y of [500, 3500]) {
      const rate = (v: number) => { // On its side, stick fully back: the quickest the path bends within the first second and a half, at a held speed
        const s = level(v, y); s.rot = lookRotation(v3(0, 0, 1), v3(1, 0, 0)); let most = 0;
        for (let i = 0; i < 1.5 / DT; i++) {
          const was = { ...s.vel }; stepFlight(s, { ...neutralInput(), pitch: 1, throttle: 1 }, spec, DT); const now = addScaled({ ...s.vel }, v3(0, 1, 0), GRAVITY * DT); s.vel = scale(s.vel, v / len(s.vel));
          // With turning nozzles the engines bend the path as well, so there the path itself is measured.
          if (i > 0.9 / DT) most = Math.max(most, spec.vectoring ? angleBetween(was, now) / DT / Math.max(1, s.g / spec.maxG) : (Math.min(s.g, spec.maxG) * GRAVITY) / v);
        } return most;
      };
      const best = bestTurnSpeed(spec, airDensity(y)), top = rate(best); expect(rate(best * 0.75)).toBeLessThan(top * 0.85); expect(rate(best * 1.3)).toBeLessThan(top * 0.85);
      for (const k of [0.75, 1.3]) expect(Math.abs(rate(best * k) / top - turnShare(spec, best * k, airDensity(y)))).toBeLessThan(0.08);
    }
  });
});
