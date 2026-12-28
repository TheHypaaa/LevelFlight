import { describe, expect, it } from 'vitest';
import { DEG, DT, JETS, JET_IDS, airDensity, angleBetween, approachSpeed, availableG, bestTurnSpeed, forward, len, lookRotation, neutralInput, newFlightState, norm, nozzleGrip, stepFlight, unrotate, v3 } from '../src/index.ts';

const VECTORING = ['flanker', 'raptor', 'felon', 'shenyang'] as const;
/** On its side with the stick back at a given speed. */
const banked = (speed: number) => ({ ...newFlightState(), pos: v3(0, 2000, 0), vel: v3(0, 0, speed), rot: lookRotation(v3(0, 0, 1), v3(1, 0, 0)), engine: 1 });
/** Seconds until the nose has swung this far. */
function swing(id: (typeof JET_IDS)[number], speed: number, degrees: number, vectoring = JETS[id].vectoring): { time: number; left: number } {
  const s = banked(speed), spec = { ...JETS[id], vectoring }, from = forward(s.rot); let t = 0;
  while (angleBetween(from, forward(s.rot)) < degrees * DEG && t < 10) { stepFlight(s, { ...neutralInput(), pitch: 1, throttle: 1, burner: true }, spec, DT); t += DT; }
  return { time: t, left: len(s.vel) };
}

describe('thrust vectoring', () => {
  it('belongs to the F-22, the Su-35, the Su-57 and the J-50 only', () => { expect(JET_IDS.filter((id) => JETS[id].vectoring)).toEqual([...VECTORING]); });

  it.each(VECTORING)('%s: swings its nose round much sooner than without it, and than any other jet', (id) => {
    for (const v of [110, 160, 200]) {
      const with_ = swing(id, v, 90).time; expect(with_).toBeLessThan(swing(id, v, 90, 0).time * 0.65);
      for (const other of JET_IDS) if (!JETS[other].vectoring) expect(with_).toBeLessThan(swing(other, v, 90).time * 0.75);
    }
  });
  it.each(VECTORING)('%s: pays for it with speed, and gains nothing when fast', (id) => {
    expect(swing(id, 200, 180).left).toBeLessThan(swing(id, 200, 180, 0).left - 25);
    const fast = bestTurnSpeed(JETS[id], airDensity(2000)) * 1.75; expect(swing(id, fast, 25).time).toBeCloseTo(swing(id, fast, 25, 0).time, 5); // Short, so that it stays fast
  });
  it.each(VECTORING)('%s: points far off its path, then recovers as soon as the stick is let go', (id) => {
    const s = banked(140); let most = 0; for (let i = 0; i < 3 / DT; i++) { stepFlight(s, { ...neutralInput(), pitch: 1, throttle: 1, burner: true }, JETS[id], DT); most = Math.max(most, s.aoa); }
    expect(most).toBeGreaterThan((JETS[id].aoaMax + JETS[id].vectoring! * 0.8) * DEG);
    for (let i = 0; i < 1.2 / DT; i++) stepFlight(s, { ...neutralInput(), throttle: 1 }, JETS[id], DT); expect(s.aoa).toBeLessThan(JETS[id].aoaMax * DEG);
  });
  it.each(VECTORING)('%s: rolls around its path with the nose held high, instead of sliding sideways', (id) => {
    const s = banked(150); let slip = 0;
    for (let i = 0; i < 4 / DT; i++) { stepFlight(s, { ...neutralInput(), pitch: 1, roll: i * DT > 1 ? 1 : 0, throttle: 1, burner: true }, JETS[id], DT); const b = unrotate(s.rot, norm(s.vel)); slip = Math.max(slip, Math.abs(Math.asin(b.x))); }
    expect(slip / DEG).toBeLessThan(12);
  });
  it('swings the nose sideways only with round nozzles', () => {
    const slide = (id: (typeof JET_IDS)[number], vectoring = JETS[id].vectoring) => {
      const s = { ...newFlightState(), pos: v3(0, 2000, 0), vel: v3(0, 0, 130), engine: 1 }; let most = 0;
      for (let i = 0; i < 1.5 / DT; i++) { stepFlight(s, { ...neutralInput(), yaw: 1, throttle: 1 }, { ...JETS[id], vectoring }, DT); const b = unrotate(s.rot, norm(s.vel)); most = Math.max(most, Math.abs(Math.asin(b.x)) / DEG); }
      return most;
    };
    for (const id of ['flanker', 'felon'] as const) { expect(slide(id), id).toBeGreaterThan(16); expect(slide(id, 0), id).toBeLessThan(9); }
    for (const id of JET_IDS) if (!JETS[id].yawNozzles) expect(slide(id), id).toBeLessThan(9);
  });
  it('leaves landing alone, and needs the engines', () => {
    const spec = JETS.raptor; expect(nozzleGrip(spec, approachSpeed(spec), 1, 1, 1)).toBe(0); expect(nozzleGrip(spec, 120, 1, 0, 0)).toBeLessThan(nozzleGrip(spec, 120, 1, 1, 0) * 0.5);
    expect(availableG(spec, 120, 1)).toBeCloseTo((120 / spec.stallSpeed) ** 2, 5);
  });
});
