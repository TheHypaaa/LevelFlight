import { describe, expect, it } from 'vitest';
import { type Pose, Track, dist, qAxis, v3 } from '../src/index.ts';

/** A jet in a tight turn: 230 m/s on a circle of 700 m, about 7.7 g. */
const turning = (t: number): Pose => { const r = 700, w = 230 / r, a = w * t; return { pos: v3(r * Math.cos(a), 100, r * Math.sin(a)), vel: v3(-230 * Math.sin(a), 0, 230 * Math.cos(a)), rot: qAxis(v3(0, 1, 0), -a), engine: 1.5, gear: 0, vtol: 0, alive: true, firing: false, protected: false, hook: false, g: 7.7, health: 1, stealth: 0.5, mode: 0, wire: 0 }; };
const flown = (seconds: number, rate = 10) => { const k = new Track(rate); for (let i = 0; i <= seconds * 60; i++) k.add(i / 60, turning(i / 60), i === seconds * 60); return k; };

describe('track', () => {
  it('keeps few samples but follows the path closely', () => { const k = flown(20); expect(k.size).toBeLessThan(205); for (let t = 0; t <= 20; t += 0.013) expect(dist(k.at(t)!.pos, turning(t).pos)).toBeLessThan(0.02); });
  it('has nothing outside the time it covers', () => { const k = flown(2); expect(k.at(-0.1)).toBeNull(); expect(k.at(2.1)).toBeNull(); expect(k.at(2)).not.toBeNull(); expect(new Track().at(0)).toBeNull(); });
  it('does not glide from a crash to the next flight', () => {
    const k = new Track(); k.add(0, turning(0)); k.add(0.02, { ...turning(0.02), alive: false }); k.add(0.04, { ...turning(0.04), pos: v3(5000, 0, 0) }); expect(k.size).toBe(3);
    expect(k.at(0.03)!.alive).toBe(false); expect(k.at(0.03)!.pos.x).toBeLessThan(701); expect(k.at(0.04)!.pos.x).toBe(5000);
  });
  it('comes back the same after being packed', () => {
    const k = flown(90), b = k.pack(), back = Track.unpack(b)!; expect(b.length).toBeLessThan(38_000); expect(back.size).toBe(k.size); expect(back.rate).toBe(10);
    for (const t of [0, 1.234, 45.6, 89.99]) { expect(dist(back.at(t)!.pos, k.at(t)!.pos)).toBeLessThan(0.01); expect(back.at(t)!.engine).toBeCloseTo(1.5, 1); }
  });
  it('keeps everything a jet or a helicopter shows', () => {
    const k = new Track(), odd: Pose = { ...turning(0), alive: false, firing: true, protected: true, hook: true, gear: 1, vtol: 1, g: -2.5, health: 0.4, stealth: 0.2, mode: 3, wire: 2, turret: { yaw: 3, pitch: -0.5 } }; k.add(0, odd); const back = Track.unpack(k.pack())!.at(0)!;
    expect(back).toMatchObject({ alive: false, firing: true, protected: true, hook: true, gear: 1, vtol: 1, g: -2.5, mode: 3, wire: 2 }); expect(back.health).toBeCloseTo(0.4, 2); expect(back.turret!.yaw).toBeCloseTo(3, 1); expect(back.turret!.pitch).toBeCloseTo(-0.5, 1);
  });
  it('turns a turret the short way round', () => { const k = new Track(); k.add(0, { ...turning(0), turret: { yaw: 3, pitch: 0 } }); k.add(0.1, { ...turning(0.1), turret: { yaw: -3, pitch: 0 } }); expect(Math.cos(k.at(0.05)!.turret!.yaw)).toBeLessThan(-0.99); });
  it('gives a piece of itself', () => { const k = flown(10), s = k.slice(3.03, 5.07); expect(s.size).toBeLessThan(24); for (const t of [3.03, 4, 5.07]) expect(s.at(t)).toEqual(k.at(t)); expect(k.slice(8, 99).end).toBe(k.end); expect(k.slice(-5, 1).start).toBe(0); expect(new Track().slice(0, 1).size).toBe(0); });
  it('refuses bytes that are something else', () => { const b = flown(1).pack(); expect(Track.unpack(b.slice(0, -3))).toBeNull(); expect(Track.unpack(new Uint8Array(40))).toBeNull(); const bad = b.slice(); bad.fill(255, 6, 10); expect(Track.unpack(bad)).toBeNull(); });
  it('forgets the past but can still show the moment it was cut at', () => { const k = flown(10), at = k.at(6.05)!.pos; k.trim(6.05); expect(k.size).toBeLessThan(45); expect(dist(k.at(6.05)!.pos, at)).toBeLessThan(1e-6); });
});
