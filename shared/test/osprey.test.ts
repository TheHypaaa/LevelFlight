import { describe, expect, it } from 'vitest';
import {
  APPROACHES, AGM, BOMB, barrel, CARRIERS, DECK_HEIGHT, DT, FLYABLE, GAME_MODES, GEAR_HEIGHT, HEAT, HELI_KIT, JETS, JET_IDS, type Jet, MODE, type PlayerInput, Terrain, World, canFly, convertSpeed, decodeSnapshot, dot, encodeSnapshot,
  forward, fromBay, fromShip, hoverToward, isFighter, len, neutralPlayerInput, norm, preset, qAxis, rotorTilt, scale, sub, up, v3,
} from '../src/index.ts';

const terrain = new Terrain(), spec = JETS.osprey;
const start = (mode: 'dogfight' | 'ground' | 'carriers' = 'dogfight') => { const w = new World(terrain, 0, 3, false, mode), j = w.addPlayer('Me', 'osprey', 0); j.input = neutralPlayerInput(); w.takeEvents(); return { w, j, s: j.flight }; };
function fly(w: World, j: Jet, seconds: number, input: Partial<PlayerInput> | (() => Partial<PlayerInput>), each?: () => void) {
  const events = w.takeEvents().slice(0, 0);
  for (let i = 0; i < seconds / DT && j.alive; i++) { j.input = { ...neutralPlayerInput(), throttle: 0.5, hover: true, gear: true, ...(typeof input === 'function' ? input() : input) }; w.step(); events.push(...w.takeEvents()); each?.(); }
  return events;
}
/** Level flight on its wings over open sea. */
function cruise(j: Jet, speed: number, height = 300): void { const at = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!; Object.assign(j.flight, { pos: v3(at.aim.x - Math.sin(at.heading) * 1500, height, at.aim.z - Math.cos(at.heading) * 1500), rot: qAxis(v3(0, 1, 0), at.heading), vel: scale(v3(Math.sin(at.heading), 0, Math.cos(at.heading)), speed), mode: MODE.air, gear: 0, vtol: 0, engine: 0.6 }); }

describe('the V-22 Osprey', () => {
  it('can be picked like the big planes, and the computer never takes one', () => {
    expect(FLYABLE).toContain('osprey'); expect(JET_IDS).not.toContain('osprey'); expect(isFighter('osprey')).toBe(false);
    for (const mode of GAME_MODES) expect(canFly('osprey', mode)).toBe(['dogfight', 'carriers', 'ground'].includes(mode));
    expect(new World(terrain, 0, 1, true).addPlayer('Me', 'osprey').type).not.toBe('osprey');
  });
  it.each(['dogfight', 'carriers', 'ground'] as const)('starts on its wheels with the rotors up in %s, and rises straight up', (mode) => {
    const { w, j, s } = start(mode), at = { ...s.pos }; if (s.mode === MODE.air) { expect(mode).toBe('dogfight'); return; }
    expect(s.mode).toBe(MODE.roll); expect(s.vtol).toBe(1); fly(w, j, 3, {}); expect(s.mode).toBe(MODE.roll); expect(Math.hypot(s.pos.x - at.x, s.pos.z - at.z)).toBeLessThan(0.5);
    fly(w, j, 7, { throttle: 1 }); expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.air); expect(s.pos.y - at.y).toBeGreaterThan(20); expect(Math.hypot(s.pos.x - at.x, s.pos.z - at.z)).toBeLessThan(4);
    fly(w, j, 3, {}); const y = s.pos.y; fly(w, j, 12, {}); expect(Math.abs(s.pos.y - y)).toBeLessThan(1); expect(len(s.vel)).toBeLessThan(0.3); expect(up(s.rot).y).toBeGreaterThan(0.99);
  });
  it('tilts its rotors forward and flies away on its wings without sinking into the ground', () => {
    const { w, j, s } = start(); const at = CARRIERS[0]; s.pos = fromShip(at, v3(0, DECK_HEIGHT + 30, -20)); Object.assign(s, { mode: MODE.air, vtol: 1, gear: 1, vel: v3(), engine: 0.8 }); const from = s.pos.y; let low = Infinity;
    fly(w, j, 25, () => ({ hover: false, gear: false, throttle: 1, ...hoverToward(s, { ...forward(s.rot), y: 0.05 }, true) }), () => { low = Math.min(low, s.pos.y); });
    expect(j.alive).toBe(true); expect(s.vtol).toBe(0); expect(from - low).toBeLessThan(20); expect(len(s.vel)).toBeGreaterThan(90);
  });
  it('slows from its wings to a hover, and is a slow plane: no afterburner, no faster than its top speed', () => {
    const { w, j, s } = start(); cruise(j, 120); const y = s.pos.y; let low = y; fly(w, j, 40, {}, () => { low = Math.min(low, s.pos.y); }); expect(j.alive).toBe(true); expect(s.vtol).toBe(1); expect(len(s.vel)).toBeLessThan(0.5); expect(y - low).toBeLessThan(45);
    cruise(j, 120); fly(w, j, 40, { hover: false, gear: false, throttle: 1, burner: true }); expect(len(s.vel)).toBeLessThan(spec.topSpeed * 1.15); expect(len(s.vel)).toBeGreaterThan(110); expect(s.engine).toBeLessThanOrEqual(1.01);
  });
  it('keeps the rotors forward above the speed at which they may tilt', () => { const { w, j, s } = start(); cruise(j, convertSpeed(spec) + 40); fly(w, j, 0.5, { throttle: 1, gear: false }); expect(s.vtol).toBe(0); });
  it('sets down on the deck, is repaired there, and never needs the catapult', () => {
    const { w, j, s } = start(); cruise(j, 1); s.pos = fromShip(CARRIERS[0], v3(-10, 50, -60)); s.vtol = 1; s.gear = 1; j.health = 40; fly(w, j, 45, { throttle: 0 });
    expect(j.alive).toBe(true); expect(s.mode).toBe(MODE.roll); expect(s.pos.y).toBeCloseTo(DECK_HEIGHT + GEAR_HEIGHT, 2); expect(j.health).toBe(spec.health);
    fly(w, j, 2, { launch: true }); expect(s.mode).toBe(MODE.roll); fly(w, j, 6, { throttle: 1 }); expect(s.mode).toBe(MODE.air);
  });
  it('keeps the blades clear of the ground while the wheels are down', () => { expect(rotorTilt(0, 1)).toBeGreaterThan(0.5); expect(rotorTilt(0, 0)).toBe(0); expect(rotorTilt(1, 0)).toBe(1); expect(rotorTilt(1, 1)).toBe(1); });
});

describe('what it fights with', () => {
  it('turns the gun under its belly toward a target below, and hits it', () => {
    const { w, j, s } = start(), foe = w.addPlayer('Foe', 'eagle', 1); cruise(j, 1, 500); s.vtol = 1; const hold = () => { Object.assign(foe.flight, { pos: { x: s.pos.x + 250, y: s.pos.y - 140, z: s.pos.z + 120 }, vel: v3(), mode: MODE.air }); foe.health = 1e6; foe.shield = 0; };
    hold(); fly(w, j, 3, { target: foe.id, aim: foe.id }, hold); const to = norm(sub(foe.flight.pos, s.pos)), gun = w.snapshot().jets.find((x) => x.id === j.id)!.turret; expect(gun).toBeTruthy();
    const before = 1e6; foe.health = before; for (let i = 0; i < 2 / DT; i++) { Object.assign(foe.flight, { pos: { x: s.pos.x + 250, y: s.pos.y - 140, z: s.pos.z + 120 }, vel: v3(), mode: MODE.air }); j.input = { ...neutralPlayerInput(), throttle: 0.5, hover: true, gun: true, target: foe.id }; w.step(); }
    expect(dot(norm(barrel(s, gun)), to)).toBeGreaterThan(0.97); expect(foe.health).toBeLessThan(before); expect(HELI_KIT.osprey.down).toBeGreaterThan(1);
  });
  it('sends the gun and the rotors over the network', () => {
    const { w, j } = start(); fly(w, j, 1, {}); const back = decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap.jets.find((x) => x.id === j.id)!; expect(back.vtol).toBeCloseTo(j.flight.vtol, 1); expect(back.turret).toBeTruthy();
  });
  it('drops from the ramp what it carries in the cabin, and keeps missiles beside the hull', () => {
    const l = preset('osprey', 'ground'); expect(fromBay('osprey', l, BOMB)).toBe(true); expect(fromBay('osprey', l, AGM)).toBe(false); expect(fromBay('osprey', preset('osprey', 'air'), HEAT)).toBe(false);
  });
});
