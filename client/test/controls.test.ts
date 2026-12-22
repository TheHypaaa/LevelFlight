import { describe, expect, it } from 'vitest';
import { DT, NO_TARGET, Terrain, World, angleBetween, forward, len, sub, up, right } from '@levelflight/shared';
import { Controls, type Settings } from '../src/controls.ts';
import type { Method } from '../src/bindings.ts';
import { Tutorial } from '../src/tutorial.ts';

// Just enough of a browser to press keys, thumbs and gamepad buttons.
const listeners = new Map<string, ((e: unknown) => void)[]>(), on = (t: string, f: (e: unknown) => void) => { listeners.set(t, [...(listeners.get(t) ?? []), f]); };
const canvas = { addEventListener: on } as unknown as HTMLCanvasElement; let pads: unknown[] = [];
const emit = (t: string, e: object) => { for (const f of listeners.get(t) ?? []) f({ preventDefault() {}, ...e }); };
const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', on); set('document', { addEventListener: on, pointerLockElement: null }); set('navigator', { getGamepads: () => pads }); set('innerWidth', 1280); set('innerHeight', 720);

const terrain = new Terrain();
function rig(method: Method, autoLevel = true) {
  listeners.clear(); pads = []; const settings: Settings = { sensitivity: 1, invert: false, volume: 0, quality: 'low', name: '', jet: 'raptor', server: '', method, autoLevel, trained: false };
  const c = new Controls(canvas, settings), w = new World(terrain, 0, 5, true), me = w.addPlayer('Me', 'raptor', 0); c.active = true; c.reset(me.flight); c.target = NO_TARGET;
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < seconds / DT; i++) { each?.(); c.frame(DT, w.snapshot().jets.find((j) => j.id === me.id), w.snapshot(), 0); me.input = c.tick(me.flight, me.alive); w.step(); } };
  const held = new Set<string>(), hold = (code: string, down: boolean) => { if (down === held.has(code)) return; if (down) held.add(code); else held.delete(code); emit(down ? 'keydown' : 'keyup', { code, repeat: false }); };
  return { c, w, me, run, hold, settings };
}

describe('keyboard only', () => {
  it('stops at a steep bank instead of rolling over, and levels out when let go', () => {
    const r = rig('keyboard'); r.hold('ArrowRight', true); r.run(3); expect(up(r.me.flight.rot).y).toBeGreaterThan(0.1); expect(up(r.me.flight.rot).y).toBeLessThan(0.6);
    r.hold('ArrowRight', false); r.run(8); expect(up(r.me.flight.rot).y).toBeGreaterThan(0.99); expect(Math.abs(r.me.flight.vel.y)).toBeLessThan(12);
  });
  it('rolls all the way round with the help turned off', () => {
    const r = rig('keyboard', false); let lowest = 1; r.hold('ArrowRight', true); r.run(2, () => { lowest = Math.min(lowest, up(r.me.flight.rot).y); }); expect(lowest).toBeLessThan(-0.9);
  });
  it('recovers from a dive and from upside down when let go', () => {
    const r = rig('keyboard'); r.me.flight.pos.y = 2500; r.me.flight.rot = { x: 0, y: 0, z: 1, w: 0 }; r.run(12); expect(r.me.alive).toBe(true); expect(up(r.me.flight.rot).y).toBeGreaterThan(0.98); expect(Math.abs(r.me.flight.vel.y)).toBeLessThan(15);
  });
  it('can fly the ring lesson with nothing but on and off key presses', () => {
    const r = rig('keyboard'), t = new Tutorial(r.w, r.me.id, r.c, terrain); let time = 0, last = 0;
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    for (; time < 150 && t.lesson()!.title === 'Steer'; time += DT) {
      if (Math.round(time / DT) % 12 === 0 && t.ring) { // Decide five times a second and let go a little early, like a person.
        const s = r.me.flight, to = sub(t.ring.at, s.pos), f = forward(s.rot), head = Math.atan2(f.x, f.z), rate = wrap(head - last) * 5; last = head;
        const side = wrap(Math.atan2(to.x, to.z) - head - rate * 0.5), climb = to.y / len(to) - s.vel.y / len(s.vel), turn = Math.abs(side) > 0.08, bank = -right(s.rot).y;
        r.hold('ArrowRight', turn && side > 0); r.hold('ArrowLeft', turn && side < 0); r.hold('ArrowDown', turn ? bank * side > 0 && Math.abs(bank) > 0.6 && climb > -0.12 : climb > 0.05); r.hold('ArrowUp', !turn && climb < -0.05);
      }
      r.run(DT / 2); t.update(DT);
    }
    expect(t.lesson()!.title).toBe('Afterburner'); expect(r.me.deaths).toBe(0);
  });
});

describe('other methods', () => {
  it('touch: dragging right turns right, and the jet keeps the new heading', () => {
    const r = rig('touch'); r.c.touch.x = 0.8; r.run(1.5); r.c.touch.x = 0; r.run(4); const f = forward(r.me.flight.rot); expect(f.x).toBeGreaterThan(0.4); expect(angleBetween(f, r.c.aim)).toBeLessThan(0.1);
  });
  it('gamepad: takes over when touched, and pauses the game when unplugged', () => {
    const r = rig('mouse'); let paused = 0; r.c.onEscape = () => { paused++; }; const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons };
    pads = [pad]; r.run(0.1); expect(r.c.method).toBe('mouse'); buttons[5] = { pressed: true, value: 1 }; r.run(0.1); expect(r.c.method).toBe('gamepad'); expect(r.me.input.gun).toBe(true);
    pads = []; r.run(0.1); expect(paused).toBe(1); expect(r.c.method).toBe('mouse');
  });
  it('mouse: a click fires the gun and the right button the missile', () => {
    const r = rig('mouse'); emit('mousedown', { button: 0 }); r.run(0.05); expect(r.me.input.gun).toBe(true); emit('mouseup', { button: 0 }); emit('mousedown', { button: 2 }); r.run(0.05); expect(r.me.input.gun).toBe(false); expect(r.me.input.missile).toBe(true);
  });
});
