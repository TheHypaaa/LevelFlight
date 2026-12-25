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
