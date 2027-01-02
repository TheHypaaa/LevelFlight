import { describe, expect, it } from 'vitest';
import { AGM, DT, HEAT, HELI_IDS, type HeliId, MODE, NO_TARGET, ROCKETS, Terrain, World, bankOf, forward, len, noseOf, v3 } from '@levelflight/shared';
import { type Action, AFOOT, BINDINGS, type Method, flying, keysOf, label, rotorRows } from '../src/bindings.ts';
import { Controls, type Settings } from '../src/controls.ts';

// Just enough of a browser to press keys, thumbs and gamepad buttons.
const listeners = new Map<string, ((e: unknown) => void)[]>(), on = (t: string, f: (e: unknown) => void) => { listeners.set(t, [...(listeners.get(t) ?? []), f]); };
const canvas = { addEventListener: on } as unknown as HTMLCanvasElement; let pads: unknown[] = [];
const emit = (t: string, e: object) => { for (const f of listeners.get(t) ?? []) f({ preventDefault() {}, ...e }); };
const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', on); set('document', { addEventListener: on, pointerLockElement: canvas }); set('navigator', { getGamepads: () => pads }); set('innerWidth', 1280); set('innerHeight', 720);

const terrain = new Terrain();
function rig(method: Method, over: Partial<Settings> = {}, jet: HeliId = 'apache') {
  listeners.clear(); pads = []; const settings = { sensitivity: 1, invert: false, method, autoLevel: true, aimHelp: true, takeoff: 'manual', ...over } as Settings;
  const c = new Controls(canvas, settings), w = new World(terrain, 0, 5), me = w.addPlayer('Me', jet, 0); me.flight.pos.y = 900; c.fit('dogfight', jet, []); c.active = true; c.reset({ mode: me.flight.mode, rot: me.flight.rot }); c.target = NO_TARGET;
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < seconds / DT; i++) { each?.(); c.frame(DT, w.snapshot().jets.find((j) => j.id === me.id), w.snapshot(), 0); c.pressed.clear(); me.input = c.tick(me.flight, me.alive); w.step(); } };
  const hold = (code: string, down: boolean) => emit(down ? 'keydown' : 'keyup', { code, repeat: false }), mouse = (x: number, y: number) => emit('mousemove', { movementX: x, movementY: y, clientX: 600, clientY: 300 });
  const ahead = () => { const f = forward(me.flight.rot), v = me.flight.vel; return (v.x * f.x + v.z * f.z) / Math.hypot(f.x, f.z); };
  return { c, w, me, run, hold, mouse, ahead, settings, s: me.flight };
}
const pad = () => ({ connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });

describe('a helicopter by mouse, as in Battlefield 4', () => {
  it('stays the way the mouse leaves it, and does not brake by itself', () => {
    const r = rig('mouse'); r.run(1); expect(len(r.s.vel)).toBeLessThan(0.5); r.mouse(0, -140); r.run(1); const nose = noseOf(r.s); expect(nose).toBeLessThan(-0.25); r.run(3); expect(Math.abs(noseOf(r.s) - nose)).toBeLessThan(0.15); expect(r.ahead()).toBeGreaterThan(10);
  });
  it('turns the view the other way with "Flip up and down"', () => { const r = rig('mouse', { invert: true }); r.mouse(0, -140); r.run(1); expect(noseOf(r.s)).toBeGreaterThan(0.25); });
  it('banks with the mouse, and A and D turn on the spot', () => {
    const r = rig('mouse'); r.mouse(150, 0); r.run(0.6); expect(bankOf(r.s)).toBeGreaterThan(0.25); const t = rig('mouse'); t.hold('KeyD', true); const f = forward(t.s.rot), h = Math.atan2(f.x, f.z); t.run(1); const g = forward(t.s.rot); expect(Math.sin(Math.atan2(g.x, g.z) - h)).toBeGreaterThan(0.6); expect(Math.abs(bankOf(t.s))).toBeLessThan(0.1);
  });
  it('climbs with W and sinks with S, and stops when they are let go', () => {
    const r = rig('mouse'); r.hold('KeyW', true); r.run(3); expect(r.s.vel.y).toBeGreaterThan(9); r.hold('KeyW', false); r.run(8); expect(Math.abs(r.s.vel.y)).toBeLessThan(1); r.hold('KeyS', true); r.run(3); expect(r.s.vel.y).toBeLessThan(-8);
  });
  it('fires rockets with a click and the gun with Space, and picks weapons with F and the numbers', () => {
    const r = rig('mouse'); expect(r.c.carried).toEqual([ROCKETS, HEAT]); expect(r.c.weapon).toBe(ROCKETS); emit('mousedown', { button: 0 }); r.run(0.05); expect(r.me.input.missile).toBe(true); expect(r.me.input.gun).toBe(false); expect(r.me.input.weapon).toBe(ROCKETS); emit('mouseup', { button: 0 });
    r.hold('Space', true); r.run(0.05); expect(r.me.input.gun).toBe(true); r.hold('Space', false); r.hold('KeyF', true); r.run(0.05); expect(r.c.weapon).toBe(HEAT); expect(r.me.input.flare).toBe(false); r.hold('Digit1', true); r.run(0.05); expect(r.c.weapon).toBe(ROCKETS); r.hold('KeyX', true); r.run(0.02); expect(r.me.input.flare).toBe(true);
    r.c.fit('ground', 'apache', []); expect(r.c.carried).toEqual([ROCKETS, HEAT, AGM]);
  });
  it('looks around with the right mouse button without tilting', () => { const r = rig('mouse'); emit('mousedown', { button: 2 }); r.mouse(200, 80); r.run(0.5); expect(r.c.looking).toBe(true); expect(Math.abs(bankOf(r.s)) + Math.abs(noseOf(r.s))).toBeLessThan(0.02); });
  it('comes to a hover while the game waits for its pilot', () => { const r = rig('mouse'); r.s.vel = v3(0, -6, 50); r.mouse(0, -200); r.run(1); r.c.active = false; r.run(20); expect(len(r.s.vel)).toBeLessThan(3); expect(r.me.deaths).toBe(0); });
});

describe('a helicopter by other means', () => {
  it.each(HELI_IDS)('keyboard: arrows lean the %s, it keeps its height, and brakes when they are let go', (id) => {
    const r = rig('keyboard', {}, id), y = r.s.pos.y; r.hold('ArrowUp', true); r.run(8); expect(r.ahead()).toBeGreaterThan(30); expect(noseOf(r.s)).toBeGreaterThan(-0.8); expect(Math.abs(r.s.pos.y - y)).toBeLessThan(60); r.hold('ArrowUp', false); r.run(18); expect(Math.hypot(r.s.vel.x, r.s.vel.z)).toBeLessThan(3); expect(r.me.deaths).toBe(0);
  });
  it('keyboard: without the help it stays tilted', () => { const r = rig('keyboard', { autoLevel: false }); r.hold('ArrowUp', true); r.run(0.6); r.hold('ArrowUp', false); r.run(0.5); const nose = noseOf(r.s); r.run(2); expect(nose).toBeLessThan(-0.3); expect(Math.abs(noseOf(r.s) - nose)).toBeLessThan(0.15); });
  it('gamepad: triggers lift, the left stick tilts, the right stick turns', () => {
    const r = rig('gamepad'), p = pad(); pads = [p]; p.buttons[7] = { pressed: true, value: 1 }; r.run(2); expect(r.c.method).toBe('gamepad'); expect(r.s.vel.y).toBeGreaterThan(7); p.buttons[7] = { pressed: false, value: 0 }; p.axes[1] = -1; r.run(0.5); expect(noseOf(r.s)).toBeLessThan(-0.25); p.axes[1] = 0; p.axes[2] = 1; const h = r.s.rates.y; r.run(0.6); expect(r.s.rates.y - h).toBeGreaterThan(0.5);
  });
  it('touch: a thumb forward flies forward, sideways turns, and the slider lifts', () => {
    const r = rig('touch'); r.c.touch.y = -1; r.run(6); expect(r.ahead()).toBeGreaterThan(22); r.c.touch.x = 0.8; const f = forward(r.s.rot), h = Math.atan2(f.x, f.z); r.run(3); const g = forward(r.s.rot); expect(Math.sin(Math.atan2(g.x, g.z) - h)).toBeGreaterThan(0.35);
    r.c.touch.x = r.c.touch.y = 0; r.c.touch.sliding = true; r.c.touch.throttle = 1; r.run(4); expect(r.s.vel.y).toBeGreaterThan(8); r.c.touch.sliding = false; r.run(12); expect(Math.abs(r.s.vel.y)).toBeLessThan(1.5); expect(r.c.touch.throttle).toBeCloseTo(0.5, 1);
  });
  it('lands on the base by itself upright, and lifts off again', () => {
    const r = rig('keyboard'); const land = terrain.surface(r.s.pos.x, r.s.pos.z); r.s.pos.y = land + 60; r.hold('KeyS', true); r.run(20); expect(r.me.deaths).toBe(0); if (land > 1) expect(r.s.mode).toBe(MODE.roll); r.hold('KeyS', false); r.hold('KeyW', true); r.run(4); expect(r.s.mode).toBe(MODE.air); expect(r.s.vel.y).toBeGreaterThan(5);
  });
});

describe('the key table for helicopters', () => {
  it('has no key with two meanings, and leaves the jets alone', () => {
    const shared: Action[] = ['again', 'vtol', 'order', 'regroup', 'launch', 'skip', 'hook'];
    for (const m of ['mouse', 'keyboard'] as const) { const all = (Object.keys(BINDINGS) as Action[]).filter((a) => !shared.includes(a) && !AFOOT.includes(a)).flatMap((a) => keysOf(a, m, true)); expect(new Set(all).size, m).toBe(all.length); }
    expect(keysOf('missile', 'mouse', false)).toEqual(['Space']); expect(keysOf('missile', 'mouse', true)).toEqual(['Mouse0']);
    flying.rotor = true; expect(label('missile', 'mouse')).toBe('Left click'); expect(label('gun', 'mouse')).toBe('Space'); flying.rotor = false; expect(label('missile', 'mouse')).toBe('Space');
    for (const m of ['mouse', 'keyboard', 'touch', 'gamepad'] as Method[]) for (const [k, v] of rotorRows(m)) { expect(k, `${m}: ${v}`).toBeTruthy(); expect(v).toBeTruthy(); }
  });
});
