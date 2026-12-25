import { describe, expect, it } from 'vitest';
import { BOOST, DEG, DT, JETS, JET_IDS, angleBetween, bestTurnSpeed, forward, len, neutralInput, newFlightState, norm, qAxis, steerToward, stepFlight, turnGain, turnRate, v3 } from '../src/index.ts';

const run = (s: ReturnType<typeof newFlightState>, seconds: number, input: Partial<ReturnType<typeof neutralInput>>, jet: (typeof JET_IDS)[number]) => {
  for (let i = 0; i < seconds / DT; i++) stepFlight(s, { ...neutralInput(), ...input }, JETS[jet], DT);
};

describe.each(JET_IDS)('%s', (id) => {
  it('flies level with hands off the stick', () => {
    const s = newFlightState(); s.pos = v3(0, 800, 0); s.vel = v3(0, 0, 230);
    run(s, 60, { throttle: 0.8 }, id);
    expect(Math.abs(s.pos.y - 800)).toBeLessThan(100); // Under 2 m/s of drift.
    expect(Math.abs(s.pos.x)).toBeLessThan(5);
  });
  it('goes faster on afterburner and slows on the brake', () => {
    const s = newFlightState(); s.pos = v3(0, 100, 0); s.vel = v3(0, 0, 200);
    run(s, 45, { throttle: 1 }, id); const dry = len(s.vel);
    run(s, 45, { throttle: 1, burner: true }, id); const wet = len(s.vel);
    expect(wet).toBeGreaterThan(dry + 40); expect(wet).toBeLessThan(480);
    run(s, 6, { throttle: 0, brake: true }, id); expect(len(s.vel)).toBeLessThan(wet - 100);
  });
  it('turns hard without breaking its g limit', () => {
    const s = newFlightState(); s.pos = v3(0, 1000, 0); s.vel = v3(0, 0, 230); s.rot = qAxis(v3(0, 0, 1), -82 * DEG);
    let g = 0, turned = 0, last = norm(s.vel), t = 0;
    while (turned < Math.PI && t < 20) { stepFlight(s, { ...neutralInput(), pitch: 1, burner: true }, JETS[id], DT); const d = norm(s.vel); turned += angleBetween(last, d); last = d; g = Math.max(g, s.g); t += DT; }
    expect(t).toBeLessThan(13); expect(g).toBeLessThan(JETS[id].maxG * 1.15); expect(g).toBeGreaterThan(5);
  });
  it('brings the nose onto the mouse', () => {
    for (const dir of [v3(0.3, 0, 1), v3(-1, 0.2, 0.2), v3(0, -0.3, 1), v3(0.2, 0, -1)]) {
      const s = newFlightState(), aim = norm(dir); s.pos = v3(0, 2500, 0); s.vel = v3(0, 0, 230);
      for (let i = 0; i < 9 / DT; i++) stepFlight(s, { ...neutralInput(), ...steerToward(s, aim), burner: true }, JETS[id], DT);
      expect(angleBetween(forward(s.rot), aim) / DEG, JSON.stringify(dir)).toBeLessThan(4);
    }
  });
});

describe('turning', () => {
  const spec = JETS.raptor, rate = (kmh: number) => turnRate(spec, kmh / 3.6) / DEG;
  it('peaks near 40 degrees a second and holds up when faster or slower', () => {
    expect(rate(bestTurnSpeed(spec) * 3.6)).toBeGreaterThan(37); expect(rate(bestTurnSpeed(spec) * 3.6)).toBeLessThan(45);
    expect(rate(1350)).toBeGreaterThan(26); expect(rate(1350)).toBeLessThan(32); expect(rate(500)).toBeGreaterThan(30);
  });
  it('is no different from the wings alone with the wheels down', () => { expect(turnGain(spec, 90, 1, 1)).toBe(1); });
});

describe('afterburner reserve', () => {
  const start = (boost: number) => { const s = newFlightState(); s.pos = v3(0, 1500, 0); s.vel = v3(0, 0, 250); s.boost = boost; return s; };
  it('runs out, leaves dry thrust, and refills by itself', () => {
    const s = start(1); run(s, BOOST.burn + 3, { throttle: 1, burner: true }, 'raptor'); expect(s.boost).toBeLessThan(BOOST.relight); expect(s.engine).toBeCloseTo(1, 1);
    run(s, BOOST.refill, { throttle: 1 }, 'raptor'); expect(s.boost).toBeGreaterThan(0.95);
  });
  it('does not light again until there is some to burn', () => {
    const s = start(0.05); s.engine = 1; run(s, 0.5, { throttle: 1, burner: true }, 'raptor'); expect(s.engine).toBeLessThanOrEqual(1);
    const full = start(1); run(full, 0.5, { throttle: 1, burner: true }, 'raptor'); expect(full.engine).toBeGreaterThan(1.3);
  });
  it('is left out where it does not count', () => { const s = start(-1); run(s, 40, { throttle: 1, burner: true }, 'raptor'); expect(s.boost).toBe(-1); expect(s.engine).toBe(2); });
});
