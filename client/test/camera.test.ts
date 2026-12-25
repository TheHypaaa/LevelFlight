import { describe, expect, it } from 'vitest';
import { JETS, type JetSnap, MODE, type Vec3, angleBetween, lookRotation, newFlightState, norm, v3 } from '@levelflight/shared';
import { Controls, type Settings } from '../src/controls.ts';
import { barAt, fuelAt } from '../src/gauges.ts';

const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', () => {}); set('document', { addEventListener() {}, pointerLockElement: null }); set('navigator', { getGamepads: () => [] }); set('innerWidth', 1280); set('innerHeight', 720);

describe('the view behind the jet', () => {
  /** What the camera follows is private, but it is what this is about. */
  type Inside = { look: Vec3; aim: Vec3; trail(dt: number, me: JetSnap): void };
  const rig = () => {
    const c = new Controls({ addEventListener() {} } as unknown as HTMLCanvasElement, { method: 'mouse' } as Settings); c.spec = JETS.raptor;
    const flight = newFlightState(); flight.pos = v3(0, 1000, 0); flight.rot = lookRotation(v3(0, 0, 1)); c.reset(flight);
    return { inside: c as unknown as Inside, me: { ...flight, mode: MODE.air } as unknown as JetSnap };
  };
  const off = (i: Inside) => angleBetween(i.look, i.aim);
  it('lets the aim circle move first and then catches up', () => {
    const { inside, me } = rig(); inside.aim = norm(v3(0.3, 0, 1)); const from = off(inside); inside.trail(1 / 60, me);
    expect(off(inside)).toBeGreaterThan(from * 0.85); for (let i = 0; i < 120; i++) inside.trail(1 / 60, me); expect(off(inside)).toBeLessThan(0.01);
  });
  it('never lets the circle leave the screen', () => {
    const { inside, me } = rig(); inside.aim = v3(1, 0, 0); inside.trail(1 / 60, me); expect(off(inside)).toBeLessThan(0.41);
  });
});

describe('the bars beside the jet', () => {
  it('stand the same way out on a wide screen, and clear of the buttons on a phone', () => {
    expect(fuelAt(1280, 0.8, false)).toBe(1280 - barAt(1280, 0.8)); for (const w of [667, 740, 844, 932]) { expect(fuelAt(w, 0.72, true)).toBeLessThanOrEqual(w - 253 + (w < 740 ? 30 : 0)); expect(fuelAt(w, 0.72, true)).toBeGreaterThan(w / 2 + 100); }
  });
});
