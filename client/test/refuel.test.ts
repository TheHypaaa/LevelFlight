import { describe, expect, it } from 'vitest';
import { DT, JETS, type JetId, NO_TARGET, type TankerTrack, TANKER_ID, Terrain, World, add, addTanker, contactPoint, forward, homeTrack, len, lookRotation, offContact, scale, tankerPose, v3 } from '@levelflight/shared';
import type { Method } from '../src/bindings.ts';
import { Controls, type Settings } from '../src/controls.ts';
import { refuelAdvice } from '../src/refuel.ts';

// Just enough of a browser to press keys and move a mouse, a thumb or a stick.
const listeners = new Map<string, ((e: unknown) => void)[]>(), on = (t: string, f: (e: unknown) => void) => { listeners.set(t, [...(listeners.get(t) ?? []), f]); };
const emit = (t: string, e: object) => { for (const f of listeners.get(t) ?? []) f({ preventDefault() {}, ...e }); };
const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', on); set('document', { addEventListener: on, pointerLockElement: null }); set('navigator', { getGamepads: () => [] }); set('innerWidth', 1280); set('innerHeight', 720);
const terrain = new Terrain();

/** Starts behind and to the side of a tanker, `before` metres ahead of its next turn, and does what the screen says five times a second. */
function meet(method: Method, jet: JetId, before: number, aimHelp = true, seconds = 90) {
  listeners.clear(); const settings: Settings = { sensitivity: 1, invert: false, volume: 0, quality: 'low', name: '', jet, server: '', mode: 'carriers', map: 'isles', method, autoLevel: true, aimHelp, trained: true, takeoff: 'manual' };
  const c = new Controls({ addEventListener: on } as unknown as HTMLCanvasElement, settings), w = new World(terrain, 0, 5, true), me = w.addPlayer('Me', jet, 0), track: TankerTrack = homeTrack(terrain, 0);
  const t = addTanker(w, 0, track, track.leg - before), p = tankerPose(track, track.leg - before), s = me.flight;
  Object.assign(s, { pos: add(contactPoint(p), add(scale(p.dir, -600), v3(p.dir.z * 50, -35, -p.dir.x * 50))), rot: lookRotation(p.dir), vel: scale(p.dir, 200), rates: v3(), engine: 0.6, gear: 0, vtol: 0, fuel: 0.2 });
  c.teamOf = (id) => (id === TANKER_ID || id === me.id ? 0 : 1); c.jet = jet; c.spec = JETS[jet]; c.active = true; c.reset(s); c.target = NO_TARGET;
  const held = new Set<string>(), hold = (code: string, down: boolean) => { if (down === held.has(code)) return; if (down) held.add(code); else held.delete(code); emit(down ? 'keydown' : 'keyup', { code, repeat: false }); };
  let time = 0, first = 0, last = offContact(t.flight, s.pos); const filled = () => s.fuel >= 0.95;
  for (let n = 0; time < seconds && !filled(); time += DT, n++) {
    const off = c.formation.off ?? offContact(t.flight, s.pos);
    if (n % 12 === 0) {
      const tip = refuelAdvice(off), v = scale(add(off, scale(last, -1)), 5), near = off.z > -60; last = off;
      const order = near ? (off.z + v.z * 1.5 < -3 ? 1 : off.z + v.z * 1.5 > 3 ? -1 : 0) : 0; if (method === 'touch') c.touch.throttle = 0.5 + order * 0.25; else { hold('KeyW', order > 0); hold('KeyS', order < 0); }
      const x = off.x + v.x * 2.5, y = off.y + v.y * 2.5, room = tip === 'hold' ? 5 : 3, push = (e: number) => (Math.abs(e) > room ? -Math.sign(e) : 0);
      if (method === 'touch') { c.touch.x = push(x) * 0.4; c.touch.y = push(y) * 0.4; } else if (method === 'keyboard') { hold('ArrowRight', push(x) > 0); hold('ArrowLeft', push(x) < 0); hold('ArrowDown', push(y) > 0); hold('ArrowUp', push(y) < 0); }
      else if (!near || tip !== 'hold') { const f = 1 / Math.max(400, -off.z * 2); (document as unknown as { pointerLockElement: unknown }).pointerLockElement = null; c.aim = add(c.aim, add(scale(v3(forward(s.rot).z, 0, -forward(s.rot).x), -x * f * 0.2), v3(0, -y * f * 0.2, 0))); }
    }
    c.fuel = s.fuel; c.boom = me.boom; c.frame(DT, w.snapshot().jets.find((j) => j.id === me.id), w.snapshot(), 0); c.pressed.clear(); me.input = c.tick(s, me.alive); w.step(); if (me.boom >= 1 && !first) first = time;
  }
  return { fuel: s.fuel, time, first, off: offContact(t.flight, s.pos), alive: me.alive, speed: len(s.vel) };
}

describe('flying behind the tanker', () => {
  for (const method of ['mouse', 'touch', 'keyboard'] as Method[]) for (const jet of ['falcon', 'raptor', 'lightning'] as JetId[]) it(`${method}: the ${jet} can fill its tank on a straight and through a turn`, () => {
    for (const before of [6000, 900]) { const r = meet(method, jet, before); expect(r.alive).toBe(true); expect(r.fuel).toBeGreaterThan(0.9); }
  });
  it('mouse: works without aim help', () => { const r = meet('mouse', 'falcon', 6000, false, 120); expect(r.fuel).toBeGreaterThan(0.5); });
});
