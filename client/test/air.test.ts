import { SKY_IDS } from '@levelflight/shared';
import { describe, expect, it } from 'vitest';
import { AIR, mixAir, setSky } from '../src/view/palette.ts';

describe('haze', () => {
  it.each(SKY_IDS)('is thick inside a cloud and clears again after it: %s', (sky) => {
    setSky(sky); mixAir(0); const clear = AIR.density;
    AIR.veil = 1; for (let i = 0; i < 300; i++) mixAir(0); expect(AIR.density).toBeCloseTo(clear + 0.0052, 8);
    AIR.veil = 0; mixAir(0); expect(AIR.density).toBe(clear);
  });
});

describe('a storm that comes and goes', () => {
  it('turns a fair day into a storm step by step, and leaves nothing behind', () => {
    setSky('changing'); mixAir(0, 0); const day = structuredClone({ ...AIR, dir: 0 }); let sun = AIR.sunPower, sea = AIR.sea; expect(AIR.lamps).toBe(0);
    for (let k = 0.1; k < 1.01; k += 0.1) { mixAir(0, k); expect(AIR.sunPower).toBeLessThan(sun); expect(AIR.sea).toBeGreaterThan(sea); sun = AIR.sunPower; sea = AIR.sea; }
    expect(AIR.lamps).toBeGreaterThan(0.5); mixAir(1, 0); expect({ ...AIR, dir: 0 }).toEqual(day); mixAir(0, 0.2, 1); expect(AIR.sea).toBeCloseTo(sea, 5); mixAir(0, 0); expect({ ...AIR, dir: 0 }).toEqual(day); setSky('day');
  });
});
