import { describe, expect, it, vi } from 'vitest';
import { APPROACHES, MODE, baseSpeed, approachSpeed, climbingAway, glidePoint, guide, norm, clamp, JETS, DT, type JetId, NO_TARGET, Terrain, World, angleBetween, forward, len, sub, up, right, neutralInput, newFlightState, stepFlight } from '@levelflight/shared';
import { Controls, type Settings } from '../src/controls.ts';
import { sightsOf } from '../src/view/cockpit.ts';
import { chase } from '../src/steer.ts';
import type { Method } from '../src/bindings.ts';
import { Tutorial } from '../src/tutorial.ts';

// Just enough of a browser to press keys, thumbs and gamepad buttons.
const listeners = new Map<string, ((e: unknown) => void)[]>(), on = (t: string, f: (e: unknown) => void) => { listeners.set(t, [...(listeners.get(t) ?? []), f]); };
const canvas = { addEventListener: on } as unknown as HTMLCanvasElement; let pads: unknown[] = [];
const emit = (t: string, e: object) => { for (const f of listeners.get(t) ?? []) f({ preventDefault() {}, ...e }); };
const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set('addEventListener', on); set('document', { addEventListener: on, pointerLockElement: null }); set('navigator', { getGamepads: () => pads }); set('innerWidth', 1280); set('innerHeight', 720);

const terrain = new Terrain();
function rig(method: Method, autoLevel = true, jet: JetId = 'raptor') {
  listeners.clear(); pads = []; const settings: Settings = { sensitivity: 1, invert: false, volume: 0, quality: 'low', name: '', jet: 'raptor', server: '', mode: 'dogfight', map: 'isles', method, autoLevel, aimHelp: true, trained: false, takeoff: 'manual' };
  const c = new Controls(canvas, settings), w = new World(terrain, 0, 5, true), me = w.addPlayer('Me', jet, 0); c.jet = jet; c.spec = JETS[jet]; c.active = true; c.reset(me.flight); c.target = NO_TARGET;
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < seconds / DT; i++) { each?.(); c.frame(DT, w.snapshot().jets.find((j) => j.id === me.id), w.snapshot(), 0); c.pressed.clear(); me.input = c.tick(me.flight, me.alive); w.step(); } };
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
  it('thermal view: I in the cockpit of a jet with a helmet display, and nowhere else', () => {
    const tap = (r: ReturnType<typeof rig>) => { r.hold('KeyI', true); r.run(0.05); r.hold('KeyI', false); }, r = rig('mouse'); r.c.cockpit = true; r.c.view = 'chase'; tap(r); expect(r.c.thermal).toBe(false);
    r.c.view = 'cockpit'; expect(r.c.helmet).toBe(true); tap(r); expect(r.c.thermal).toBe(true); tap(r); expect(r.c.thermal).toBe(false);
    const old = rig('mouse', true, 'falcon'); old.c.cockpit = true; old.c.view = 'cockpit'; expect(old.c.helmet).toBe(false); tap(old); expect(old.c.thermal).toBe(false);
  });
  it('the B-21\'s helmet goes from see-through to night vision to thermal and off, and other jets keep thermal alone', () => {
    const r = rig('mouse', true, 'b21'), tap = () => { r.hold('KeyI', true); r.run(0.05); r.hold('KeyI', false); return r.c.sight; }; r.c.cockpit = true; r.c.view = 'cockpit';
    expect([tap(), tap(), tap(), tap(), tap()]).toEqual(['clear', 'night', 'thermal', null, 'clear']); expect(sightsOf('lightning')).toEqual(['thermal']); expect(sightsOf('falcon')).toEqual([]);
  });
  it('gamepad: the camera button switches the thermal view while looking back is held, and the camera without it', () => {
    const r = rig('gamepad'), buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), press = (i: number, on: boolean) => { buttons[i] = { pressed: on, value: on ? 1 : 0 }; r.run(0.05); };
    pads = [{ connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons }]; r.c.cockpit = true; r.c.view = 'cockpit'; press(4, true); press(11, true); expect(r.c.thermal).toBe(true); expect(r.c.view).toBe('cockpit');
    press(11, false); press(4, false); press(11, true); expect(r.c.view).not.toBe('cockpit');
  });
  it('gamepad: takes over when touched, and pauses the game when unplugged', () => {
    const r = rig('mouse'); let paused = 0; r.c.onEscape = () => { paused++; }; const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons };
    pads = [pad]; r.run(0.1); expect(r.c.method).toBe('mouse'); buttons[5] = { pressed: true, value: 1 }; r.run(0.1); expect(r.c.method).toBe('gamepad'); expect(r.me.input.gun).toBe(true);
    pads = []; r.run(0.1); expect(paused).toBe(1); expect(r.c.method).toBe('mouse');
  });
  it('mouse: a click fires the gun and Space the missile', () => {
    const r = rig('mouse'); emit('mousedown', { button: 0 }); r.run(0.05); expect(r.me.input.gun).toBe(true); emit('mouseup', { button: 0 }); r.hold('Space', true); r.run(0.05); expect(r.me.input.gun).toBe(false); expect(r.me.input.missile).toBe(true);
  });
});

describe('aim help', () => {
  /** Seconds out of six that the gun points close enough to hit a target drifting across the nose. */
  function onTarget(method: Method, aimHelp: boolean, thumb: number) {
    const r = rig(method); r.settings.aimHelp = aimHelp; const s = r.me.flight, d = r.w.addDrone({ x: s.pos.x + 25, y: s.pos.y + 12, z: s.pos.z + 500 }, { x: s.pos.x + 700, y: s.pos.y + 200, z: s.pos.z + 9000 }, len(s.vel), 1e6);
    r.c.teamOf = (id) => (id === d.id ? 1 : 0); r.c.target = d.id; r.c.throttle = r.c.touch.throttle = 0.7; r.c.touch.held.add('gun'); r.c.touch.x = thumb; if (method === 'keyboard') r.hold('Space', true);
    let on = 0; r.run(6, () => { if (r.c.lead && angleBetween(forward(s.rot), r.c.lead) < 0.016) on += DT; }); return { on, f: forward(s.rot) };
  }
  it.each(['touch', 'keyboard'] as Method[])('%s: holds the gun on a target it is nearly lined up with', (m) => {
    const help = onTarget(m, true, 0).on; expect(help).toBeGreaterThan(2.5); expect(help).toBeGreaterThan(onTarget(m, false, 0).on + 2);
  });
  it('lets go when the thumb pushes away', () => { const a = onTarget('touch', true, -1).f, b = onTarget('touch', false, -1).f; expect(angleBetween(a, b)).toBeLessThan(0.05); });
});

const carrier = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!, field = APPROACHES.filter((a) => a.kind === 'airfield' && a.team === 0)[1];
describe('takeoff and landing', () => {
  it.each(['mouse', 'keyboard'] as Method[])('%s: off the catapult and gear up', (method) => {
    const r = rig(method); r.w.stage(r.me, 'catapult'); r.c.reset(r.me.flight); r.hold('KeyW', true); r.run(1.5); expect(r.me.flight.mode).toBe(MODE.catapult); r.hold('KeyL', true); r.run(0.2); r.hold('KeyL', false); expect(r.me.flight.mode).toBe(MODE.stroke);
    r.run(4); expect(r.me.flight.mode).toBe(MODE.air); r.hold('KeyG', true); r.run(0.1); r.hold('KeyG', false); r.run(6); expect(r.me.alive).toBe(true); expect(climbingAway(r.me.flight)).toBe(true); expect(r.me.flight.pos.y).toBeGreaterThan(40);
  });
  it('automatic takeoff fires the catapult', () => {
    const { c, me, settings } = rig('mouse'); settings.takeoff = 'automatic'; me.flight.mode = MODE.catapult; c.reset(me.flight); expect(c.tick(me.flight, true).launch).toBe(true);
  });
  it('keyboard: off the runway', () => {
    const r = rig('keyboard'); r.w.stage(r.me, 'runway'); r.c.reset(r.me.flight); r.hold('KeyW', true); r.run(25, () => { r.hold('ArrowDown', r.me.flight.mode === MODE.roll && len(r.me.flight.vel) > 70); }); expect(r.me.alive).toBe(true); expect(r.me.flight.mode).toBe(MODE.air); expect(r.me.flight.pos.y).toBeGreaterThan(60);
  });
  it.each([['keyboard', carrier], ['keyboard', field], ['gamepad', carrier]] as [Method, typeof carrier][])('%s: lands by nudging the path with a stick', (method, a) => {
    const r = rig(method); r.w.stage(r.me, a, 2200); const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes = [0, 0, 0, 0]; if (method === 'gamepad') pads = [{ connected: true, id: 'Pad', axes, buttons }];
    r.c.reset(r.me.flight); r.c.throttle = 0.4; r.c.gear = r.c.hook = true; let n = 0; const want = approachSpeed(JETS.raptor), s = r.me.flight, wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
    r.run(60, () => {
      if (n++ % 12 || !r.me.alive) return; const down = s.mode !== MODE.air, g = guide(a, s.pos), to = norm(sub(glidePoint(a, Math.max(-50, g.left - 400)), s.pos)), v = len(s.vel), slow = want - v;
      const across = down ? 0 : wrap(Math.atan2(to.x, to.z) - Math.atan2(r.c.aim.x, r.c.aim.z)), up = down ? 0 : to.y - r.c.aim.y, sign = (x: number, e: number) => (x > e ? 1 : x < -e ? -1 : 0), x = sign(across, 0.02), y = sign(up, 0.012);
      if (method === 'gamepad') { axes[0] = x * 0.5; axes[1] = y * 0.5; const t = down ? -1 : clamp(slow * 0.06, -0.6, 0.5); buttons[7] = { pressed: t > 0, value: Math.max(0, t) }; buttons[6] = { pressed: t < 0, value: Math.max(0, -t) }; return; }
      r.hold('ArrowRight', x > 0); r.hold('ArrowLeft', x < 0); r.hold('ArrowDown', y > 0); r.hold('ArrowUp', y < 0); const wantThrottle = down ? 0 : clamp(0.3 + slow * 0.06, 0, 0.9); r.hold('KeyW', wantThrottle > r.c.throttle + 0.08); r.hold('KeyS', down || wantThrottle < r.c.throttle - 0.08);
    });
    expect(r.me.deaths).toBe(0); expect(len(s.vel)).toBeLessThan(0.5); expect(s.mode).not.toBe(MODE.air); if (a === carrier) expect(r.w.takeEvents().some((e) => e.t === 'trap')).toBe(true);
  });
});

describe('speed', () => {
  const pad = () => { const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); pads = [{ connected: true, id: 'Pad', axes: [0, 0, 0, 0], buttons }]; return (n: number, v: number) => { buttons[n] = { pressed: v > 0, value: v }; }; };
  it.each(['mouse', 'keyboard', 'touch', 'gamepad'] as Method[])('%s: faster and slower than the base speed, and back to it when let go', (method) => {
    const r = rig(method), press = method === 'gamepad' ? pad() : null, base = baseSpeed(JETS.raptor), v = () => len(r.me.flight.vel);
    const ask = (x: number) => { r.me.flight.pos.z = -6000; // Stays on the map
      if (press) { press(7, Math.max(0, x)); press(6, Math.max(0, -x)); press(5, 0); } else if (method === 'touch') r.c.touch.throttle = 0.5 + x / 2; else { r.hold('KeyW', x > 0); r.hold('KeyS', x < 0); } };
    if (press) { press(5, 1); r.run(0.1); expect(r.c.method).toBe('gamepad'); }
    const keys = method === 'mouse' || method === 'keyboard';
    ask(0); r.run(20); expect(Math.abs(v() - base)).toBeLessThan(5); if (keys) { ask(1); r.run(12); expect(v()).toBeGreaterThan(base + 20); expect(r.me.input.burner).toBe(false); const dry = v(); r.hold('ShiftLeft', true); r.run(6); expect(v()).toBeGreaterThan(dry + 30); expect(r.me.input.burner).toBe(true); r.hold('KeyW', false); r.run(0.1); expect(r.me.input.burner).toBe(true); r.hold('ShiftLeft', false); }
    else { ask(1); r.run(6); expect(v()).toBeGreaterThan(base + 60); expect(r.me.input.burner).toBe(true); }
    ask(0); r.run(0.1); expect(r.me.input.burner).toBe(false); r.run(20); expect(Math.abs(v() - base)).toBeLessThan(5); ask(-1); r.run(0.5); expect(r.me.input.brake).toBe(true); r.run(8); expect(v()).toBeLessThan(150); ask(0); r.run(20); expect(Math.abs(v() - base)).toBeLessThan(5); expect(r.me.deaths).toBe(0);
  });
  it('settles on the landing speed with the gear down, and on the base speed with it up again', () => {
    const r = rig('keyboard'); r.run(5); r.hold('KeyG', true); r.run(0.1); r.hold('KeyG', false); r.run(25); expect(Math.abs(len(r.me.flight.vel) - approachSpeed(JETS.raptor))).toBeLessThan(6); r.hold('KeyG', true); r.run(0.1); r.hold('KeyG', false); r.run(25); expect(Math.abs(len(r.me.flight.vel) - baseSpeed(JETS.raptor))).toBeLessThan(6);
  });
  it.each(['catapult', 'runway'] as const)('from the %s, keeps speeding up after W is let go, with the wheels still down', (from) => {
    const r = rig('keyboard'); r.w.stage(r.me, from); r.c.reset(r.me.flight); r.hold('KeyW', true); r.run(1.5); r.hold('KeyW', false); r.run(25, () => { r.hold('KeyL', r.me.flight.mode === MODE.catapult); r.hold('ArrowDown', r.me.flight.mode === MODE.roll && len(r.me.flight.vel) > 70); });
    expect(r.me.deaths).toBe(0); expect(r.me.flight.mode).toBe(MODE.air); expect(r.me.flight.gear).toBe(1); expect(len(r.me.flight.vel)).toBeGreaterThan(150);
  });
  it.each([carrier, field])('needs no speed keys on the way in to land', (a) => {
    const r = rig('mouse'); r.w.stage(r.me, a, 2200); r.c.reset(r.me.flight); r.c.gear = r.c.hook = true; let slowest = Infinity;
    r.run(60, () => { const s = r.me.flight, down = s.mode !== MODE.air, g = guide(a, s.pos); if (!down) { slowest = Math.min(slowest, len(s.vel)); r.c.aim = norm(sub(glidePoint(a, Math.max(-50, g.left - 350)), s.pos)); } r.hold('KeyS', down); });
    expect(r.me.deaths).toBe(0); expect(slowest).toBeGreaterThan(JETS.raptor.stallSpeed * 1.05); expect(len(r.me.flight.vel)).toBeLessThan(0.5); expect(r.me.flight.mode).not.toBe(MODE.air);
  });
  it('touch: the slider goes to the bottom on touchdown and to the middle after takeoff', () => {
    const r = rig('touch'); r.w.stage(r.me, 'catapult'); r.c.reset(r.me.flight); expect(r.c.touch.throttle).toBe(0); r.c.touch.throttle = 1; r.run(1.5); r.c.touch.held.add('launch'); r.run(5); r.c.touch.held.clear(); expect(r.me.flight.mode).toBe(MODE.air); expect(r.c.touch.throttle).toBe(0.5);
    r.w.stage(r.me, carrier, 1200); r.c.reset(r.me.flight); r.c.gear = r.c.hook = true; r.run(30, () => { const s = r.me.flight; if (s.mode === MODE.air) r.c.aim = norm(sub(glidePoint(carrier, Math.max(-50, guide(carrier, s.pos).left - 350)), s.pos)); }); expect(r.me.deaths).toBe(0); expect(r.me.flight.mode).not.toBe(MODE.air); expect(r.c.touch.throttle).toBe(0);
  });
  it('F-35B: flies off to the base speed after a hover, also with the wheels down', () => {
    const r = rig('mouse', true, 'lightning'), press = (k: string) => { r.hold(k, true); r.run(0.1); r.hold(k, false); }; press('KeyB'); r.run(25); expect(len(r.me.flight.vel)).toBeLessThan(5); press('KeyG'); r.run(4); press('KeyB'); r.run(25); expect(r.me.deaths).toBe(0); expect(r.me.flight.vtol).toBe(0); expect(len(r.me.flight.vel)).toBeGreaterThan(150);
  });
});

describe('mouse', () => {
  const doc = document as unknown as { pointerLockElement: unknown; exitPointerLock: () => void }, lockable = canvas as unknown as { requestPointerLock?: () => Promise<void> };
  const lock = (on: boolean) => { doc.pointerLockElement = on ? canvas : null; emit('pointerlockchange', {}); }; doc.exitPointerLock = () => lock(false);
  it('keeps asking for the mouse when the browser refuses just after Escape', async () => {
    vi.useFakeTimers(); const r = rig('mouse'); let asked = 0, paused = 0, refused = 0; r.c.onEscape = () => { paused++; }; r.c.onRefused = () => { refused++; };
    lockable.requestPointerLock = () => { if (++asked < 4) return Promise.reject(new Error('too soon')); lock(true); return Promise.resolve(); };
    r.c.capture(); await vi.advanceTimersByTimeAsync(2000); expect(asked).toBe(4); expect(r.c.locked).toBe(true); expect([paused, refused]).toEqual([0, 0]);
    lock(false); expect(paused).toBe(1); vi.useRealTimers();
  });
  it('fires for a click that is over before the next frame', () => {
    const r = rig('mouse'); r.run(0.05); emit('mousedown', { button: 0 }); emit('mouseup', { button: 0 }); r.run(0.1); expect(r.w.bullets.length).toBeGreaterThan(0); r.run(0.1); expect(r.me.input.gun).toBe(false); lock(false);
  });
  it('says so when it is refused for good, asks again at a click, and lets go when granted too late', async () => {
    vi.useFakeTimers(); const r = rig('mouse'); let asked = 0, refused = 0; r.c.onRefused = () => { refused++; }; lockable.requestPointerLock = () => { asked++; return Promise.reject(new Error('no')); };
    r.c.capture(); await vi.advanceTimersByTimeAsync(9000); expect(refused).toBe(1); const before = asked; emit('mousedown', { button: 0 }); expect(asked).toBe(before + 1); await vi.advanceTimersByTimeAsync(9000);
    lockable.requestPointerLock = () => Promise.resolve(); r.c.capture(); r.c.release(); lock(true); expect(r.c.locked).toBe(false); vi.useRealTimers();
  });
  it('steers the same with and without capture, and keeps turning at the edge of the window', () => {
    const turned = (captured: boolean) => { const r = rig('mouse'); r.run(0.1); const a = { ...r.c.aim }; doc.pointerLockElement = captured ? canvas : null; emit('mousemove', { movementX: 90, movementY: 0, clientX: 700, clientY: 360 }); r.run(0.1); doc.pointerLockElement = null; return angleBetween(a, r.c.aim); };
    expect(turned(true)).toBeGreaterThan(0.15); expect(turned(false)).toBeCloseTo(turned(true), 5);
    const r = rig('mouse'), a = { ...r.c.aim }; emit('mousemove', { movementX: 0, movementY: 0, clientX: 1279, clientY: 360 }); r.run(0.5); expect(angleBetween(a, r.c.aim)).toBeGreaterThan(0.7);
  });
  it.each(['falcon', 'raptor', 'flanker', 'eagle', 'felon', 'lightning', 'widow', 'shenyang', 'hornet', 'harrier', 'typhoon', 'rafale', 'rafalec', 'gripen'] as JetId[])('%s: gets onto a small correction within a second and a half, without rocking', (jet) => {
    for (const speed of [140, 240, 330]) for (const turn of [0.05, 0.17]) {
      const s = newFlightState(); s.pos.y = 2000; s.vel.z = speed; const aim = norm({ x: Math.sin(turn), y: 0, z: Math.cos(turn) }); let late = 0, swings = 0, side = 0;
      for (let t = 0; t < 5; t += DT) { stepFlight(s, { ...neutralInput(), throttle: 0.7, ...chase(s, aim, JETS[jet]) }, JETS[jet], DT); if (angleBetween(forward(s.rot), aim) > turn * 0.15) late = t; const now = Math.abs(s.rates.z) > 0.15 ? Math.sign(s.rates.z) : 0; if (now && now !== side) { swings++; side = now; } }
      expect(late).toBeLessThan(1.5); expect(swings).toBeLessThan(4);
    }
  });
});

describe('free look', () => {
  const facing = (r: ReturnType<typeof rig>) => { const s = r.w.snapshot().jets.find((j) => j.id === r.me.id)!; return forward(r.c.camera(s, len(s.vel)).rot); }, nose = (r: ReturnType<typeof rig>) => forward(r.me.flight.rot);
  it.each(['chase', 'cockpit', 'nose'] as const)('mouse, %s view: the right button turns the view and not the jet, and letting go looks ahead again', (view) => {
    const r = rig('mouse'); r.c.view = view; r.c.cockpit = true; r.c.jet = 'raptor'; r.run(1); const ahead = nose(r), before = facing(r), aim = { ...r.c.aim };
    (document as unknown as { pointerLockElement: unknown }).pointerLockElement = canvas; emit('mousedown', { button: 2 }); for (let i = 0; i < 30; i++) { emit('mousemove', { movementX: 14, movementY: 0 }); r.run(DT); } r.run(1);
    expect(angleBetween(facing(r), before)).toBeGreaterThan(1.1); expect(angleBetween(r.c.aim, aim)).toBeLessThan(0.01); expect(angleBetween(nose(r), ahead)).toBeLessThan(0.05); expect(r.me.input.missile || r.me.input.gun).toBe(false);
    emit('mouseup', { button: 2 }); r.run(1.2); expect(angleBetween(facing(r), before)).toBeLessThan(0.08); emit('mousemove', { movementX: 60, movementY: 0 }); expect(angleBetween(r.c.aim, aim)).toBeGreaterThan(0.08);
    (document as unknown as { pointerLockElement: unknown }).pointerLockElement = null;
  });
  it('keyboard, gamepad and touch can look around too, without steering', () => {
    const k = rig('keyboard'); k.run(1); const a = nose(k); k.hold('AltLeft', true); k.hold('ArrowRight', true); k.run(0.7); expect(angleBetween(facing(k), a)).toBeGreaterThan(1); expect(angleBetween(nose(k), a)).toBeLessThan(0.06); expect(up(k.me.flight.rot).y).toBeGreaterThan(0.99);
    const g = rig('gamepad'), buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes = [0, 0, 0, 0]; pads = [{ connected: true, id: 'Pad', axes, buttons }]; buttons[10] = { pressed: true, value: 1 }; g.run(1); const b = nose(g); axes[2] = 1; g.run(0.6); expect(angleBetween(facing(g), b)).toBeGreaterThan(1); expect(g.me.input.yaw).toBe(0); expect(angleBetween(nose(g), b)).toBeLessThan(0.06);
    const t = rig('touch'); t.run(1); const c = nose(t); t.c.touch.held.add('look'); t.c.turnGaze(1.4, 0); t.run(0.5); expect(angleBetween(facing(t), c)).toBeGreaterThan(1.2); expect(angleBetween(nose(t), c)).toBeLessThan(0.06); t.c.touch.held.delete('look'); t.run(1); expect(angleBetween(facing(t), c)).toBeLessThan(0.1);
  });
});

describe('hovering in the F-35B', () => {
  /** The same wishes on every method: up or down, forward, and turning. */
  function pilot(method: Method) {
    const r = rig(method, true, 'lightning'), buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes = [0, 0, 0, 0], pad = { connected: true, id: 'Pad', axes, buttons }; if (method === 'gamepad') { pads = [pad]; buttons[4] = { pressed: true, value: 1 }; }
    const press = (n: number, v: number) => { buttons[n] = { pressed: v > 0, value: v }; };
    const toggle = () => { if (method === 'gamepad') { press(14, 1); r.run(0.05); press(14, 0); } else if (method === 'touch') r.c.pressed.add('vtol'); else { r.hold('KeyB', true); r.hold('KeyB', false); } r.run(0.05); };
    const lift = (v: number) => { if (method === 'gamepad') { press(7, Math.max(0, v)); press(6, Math.max(0, -v)); } else if (method === 'touch') { r.c.touch.sliding = v !== 0; if (v) r.c.touch.throttle = 0.5 + v / 2; } else { r.hold(method === 'mouse' ? 'KeyE' : 'KeyW', v > 0); r.hold(method === 'mouse' ? 'KeyQ' : 'KeyS', v < 0); } };
    const move = (ahead: number) => { if (method === 'gamepad') axes[1] = -ahead; else if (method === 'touch') r.c.touch.y = -ahead; else if (method === 'keyboard') r.hold('ArrowUp', ahead > 0); else r.hold('KeyW', ahead > 0); };
    const turn = (v: number) => { if (method === 'gamepad') axes[2] = v; else if (method === 'touch') r.c.touch.x = v; else if (method === 'keyboard') r.hold('KeyD', v > 0); else if (v) { const f = forward(r.me.flight.rot); r.c.aim = norm({ x: f.x + f.z * v, y: 0, z: f.z - f.x * v }); } };
    return { ...r, toggle, lift, move, turn };
  }
  const head = (q: Parameters<typeof forward>[0]) => { const f = forward(q); return Math.atan2(f.x, f.z); };

  it.each(['mouse', 'keyboard', 'gamepad', 'touch'] as Method[])('%s: straight up off the deck, along, round, and straight down again', (method) => {
    const r = pilot(method); r.w.stage(r.me, 'catapult'); r.c.reset(r.me.flight); const f = () => r.me.flight, start = { ...f().pos };
    r.toggle(); r.run(4); expect(f().mode).toBe(MODE.catapult); expect(f().vtol).toBe(1);
    r.lift(1); r.run(5); r.lift(0); r.run(3); const high = f().pos.y; expect(f().mode).toBe(MODE.air); expect(high).toBeGreaterThan(start.y + 15); r.run(4); expect(Math.abs(f().pos.y - high)).toBeLessThan(1); expect(Math.hypot(f().pos.x - start.x, f().pos.z - start.z)).toBeLessThan(3);
    r.move(0.6); r.run(2); r.move(0); r.run(5); expect(Math.hypot(f().pos.x - start.x, f().pos.z - start.z)).toBeGreaterThan(4); expect(len(f().vel)).toBeLessThan(1);
    const before = head(f().rot); r.turn(1); r.run(0.8); r.turn(0); r.run(1); expect(Math.sin(head(f().rot) - before)).toBeGreaterThan(0.2);
    // Back over the start and down.
    r.me.flight.pos.x = start.x; r.me.flight.pos.z = start.z; r.lift(-1); r.run(20); r.lift(0); expect(r.me.deaths).toBe(0); expect(f().mode).not.toBe(MODE.air); expect(Math.abs(f().pos.y - start.y)).toBeLessThan(0.5);
  });
  it.each(['mouse', 'keyboard', 'gamepad', 'touch'] as Method[])('%s: slows from speed to a stop in the air, then flies off again', (method) => {
    const r = pilot(method), f = () => r.me.flight; r.run(0.5); r.me.flight.pos = { x: -7000, y: 700, z: -5000 }; if (method === 'gamepad') r.run(0.1);
    r.toggle(); expect(f().vtol).toBe(0); r.run(45); expect(f().vtol).toBe(1); expect(len(f().vel)).toBeLessThan(3); const high = f().pos.y; expect(high).toBeGreaterThan(400);
    r.toggle(); expect(r.c.hover).toBe(false); r.run(14); expect(f().vtol).toBe(0); expect(len(f().vel)).toBeGreaterThan(110); expect(f().pos.y).toBeGreaterThan(high - 60); expect(r.me.deaths).toBe(0);
  });
  it.each(['mouse', 'keyboard', 'gamepad', 'touch'] as Method[])('%s: the picture never jumps while going into the hover, holding it and leaving', (method) => {
    const r = pilot(method), shot = () => { const s = r.w.snapshot().jets.find((j) => j.id === r.me.id)!, v = r.c.camera(s, len(s.vel)); return { look: forward(v.rot), at: sub(v.pos, s.pos), level: up(v.rot).y }; }; r.run(0.5); r.me.flight.pos = { x: -7000, y: 700, z: -5000 }; r.run(0.1);
    let last = shot(), turn = 0, move = 0, low = 1; const watch = () => { const now = shot(); turn = Math.max(turn, angleBetween(now.look, last.look)); move = Math.max(move, len(sub(now.at, last.at))); low = Math.min(low, now.look.y); last = now; };
    r.toggle(); r.run(30, watch); expect(r.me.flight.vtol).toBe(1); expect(low).toBeGreaterThan(-0.3); r.toggle(); r.run(8, watch); expect(turn).toBeLessThan(0.03); expect(move).toBeLessThan(0.9);
  });
  it('mouse: the nose follows the circle up and down while the jet stays put, and it moves fast when asked to', () => {
    const r = pilot('mouse'), f = () => r.me.flight; r.run(0.5); Object.assign(r.me.flight, { pos: { x: -7000, y: 700, z: -5000 }, vel: { x: 0, y: 0, z: 0 }, vtol: 1, engine: 0.7 }); r.toggle(); r.run(4);
    const at = { ...f().pos }, h = forward(f().rot); r.c.aim = norm({ x: h.x, y: -0.4, z: h.z }); r.run(2); expect(angleBetween(forward(f().rot), r.c.aim)).toBeLessThan(0.04); expect(len(sub(f().pos, at))).toBeLessThan(6);
    r.move(1); r.run(5); expect(len(f().vel)).toBeGreaterThan(50); r.move(0); r.run(9); expect(len(f().vel)).toBeLessThan(2);
    r.hold('KeyD', true); r.run(4); r.hold('KeyD', false); expect(len(f().vel)).toBeGreaterThan(30);
  });
  it('does nothing in a jet that cannot hover, and the F-35B has no hook', () => {
    const a = rig('keyboard'); a.hold('KeyB', true); a.run(0.1); expect(a.c.hover).toBe(false); const b = rig('keyboard', true, 'lightning'); b.hold('KeyH', true); b.run(0.1); expect(b.c.hook).toBe(false);
  });
});
