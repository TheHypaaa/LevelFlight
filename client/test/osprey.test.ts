import { describe, expect, it } from 'vitest';
import { DT, MODE, NO_TARGET, Terrain, World, len, preset } from '@levelflight/shared';
import { Controls, type Settings } from '../src/controls.ts';
import { TILT_PARTS } from '../src/view/swivel.ts';
import type { Motion } from '../src/view/jets.ts';

// Just enough of a browser to press keys.
const listeners = new Map<string, ((e: unknown) => void)[]>(), on = (t: string, f: (e: unknown) => void) => { listeners.set(t, [...(listeners.get(t) ?? []), f]); };
const canvas = { addEventListener: on } as unknown as HTMLCanvasElement, set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', on); set('document', { addEventListener: on, pointerLockElement: canvas }); set('navigator', { getGamepads: () => [] }); set('innerWidth', 1280); set('innerHeight', 720);

const terrain = new Terrain();
function rig(method: 'mouse' | 'keyboard' = 'mouse', takeoff: 'manual' | 'automatic' = 'manual') {
  listeners.clear(); const c = new Controls(canvas, { sensitivity: 1, invert: false, method, autoLevel: true, aimHelp: true, takeoff } as Settings), w = new World(terrain, 0, 5), me = w.addPlayer('Me', 'osprey', 0);
  c.fit('dogfight', 'osprey', preset('osprey', 'air')); c.active = true; c.reset({ mode: me.flight.mode, rot: me.flight.rot }); c.target = NO_TARGET;
  const run = (seconds: number) => { for (let i = 0; i < seconds / DT; i++) { c.frame(DT, w.snapshot().jets.find((j) => j.id === me.id), w.snapshot(), 0); c.pressed.clear(); me.input = c.tick(me.flight, me.alive); w.step(); } };
  const hold = (code: string, down: boolean) => { for (const f of listeners.get(down ? 'keydown' : 'keyup') ?? []) f({ preventDefault() {}, code, repeat: false }); };
  return { c, me, s: me.flight, run, hold };
}

describe('flying the Osprey', () => {
  it.each([['mouse', 'KeyE'], ['keyboard', 'KeyW']] as const)('with the %s: starts with its rotors up and rises with one key', (method, key) => {
    const r = rig(method), y = r.s.pos.y; expect(r.c.hover).toBe(true); r.run(3); expect(r.s.mode).toBe(MODE.roll); expect(r.s.pos.y).toBeCloseTo(y, 2);
    r.hold(key, true); r.run(6); r.hold(key, false); expect(r.s.mode).toBe(MODE.air); expect(r.s.pos.y - y).toBeGreaterThan(20); r.run(3); const h = r.s.pos.y; r.run(5); expect(Math.abs(r.s.pos.y - h)).toBeLessThan(1);
  });
  it('is not taken over by the automatic takeoff, which has no runway to roll down', () => { const r = rig('mouse', 'automatic'); r.run(2); expect(r.c.autopilot).toBe(false); expect(r.s.mode).toBe(MODE.roll); });
  it('tilts its rotors forward with B, and back up with B again', () => {
    const r = rig(); r.hold('KeyE', true); r.run(12); r.hold('KeyE', false); r.hold('KeyG', true); r.run(0.1); r.hold('KeyG', false); r.hold('KeyB', true); r.run(0.1); r.hold('KeyB', false); r.run(18);
    expect(r.me.deaths).toBe(0); expect(r.s.vtol).toBe(0); expect(len(r.s.vel)).toBeGreaterThan(80); r.hold('KeyB', true); r.run(0.1); r.hold('KeyB', false); r.run(35); expect(r.me.deaths).toBe(0); expect(r.s.vtol).toBe(1); expect(len(r.s.vel)).toBeLessThan(2);
  });
  it('leaves aiming the gun to the gunner', () => { const r = rig(); r.run(0.2); expect(r.c.gunner).toBe(true); expect(r.c.rotor).toBe(false); expect(r.c.lead).toBeNull(); });
});

describe('its moving parts', () => {
  const at = (name: string, m: Partial<Motion>) => TILT_PARTS.find(([n]) => n === name)![1]({ pitch: 0, roll: 0, yaw: 0, engine: 1, gear: 0, hook: false, vtol: 0, bay: 0, ...m } as Motion);
  it('stands both nacelles up to hover, and keeps the blades off the ground while the wheels are down', () => {
    for (const n of ['Nacelle_L', 'Nacelle_R']) { expect(at(n, {})).toBeCloseTo(0); expect(at(n, { vtol: 1 })).toBeCloseTo(-90); expect(at(n, { gear: 1 })).toBeLessThan(-50); }
  });
  it('drops the flaps out of the rotors\' way, banks with the outer ones, and opens the ramp', () => {
    expect(at('Flap_L', { vtol: 1 })).toBeCloseTo(65); expect(at('Flap_L', {})).toBeCloseTo(0); expect(at('Flaperon_L', { roll: 1 })).toBeCloseTo(-at('Flaperon_R', { roll: 1 })); expect(at('Flaperon_L', { vtol: 1, roll: 1 })).toBeCloseTo(65); expect(at('WeaponDoor_Ramp', {})).toBeCloseTo(0); expect(at('WeaponDoor_Ramp', { bay: 1 })).toBeLessThan(-20);
  });
});
