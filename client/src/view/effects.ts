/** Smoke, fire, tracers, vapour and explosions, all built from puffs. */
import type { Scene } from '@babylonjs/core/scene';
import { type JetSnap, type MissileSnap, type Vec3, GEAR_HEIGHT, GUN, MODE, add, addScaled, forward, len, right, rotate, scale, up, v3 } from '@levelflight/shared';
import { PuffSystem } from './puffs.ts';

const rnd = (s: number) => (Math.random() - 0.5) * 2 * s;
/** Metres from the nozzle flaps' hinge to where the exhaust leaves. */
const NOZZLE_LENGTH = 1.35;

interface Flare { pos: Vec3; vel: Vec3; life: number; drip: number }
interface Tracer { pos: Vec3; vel: Vec3; age: number }

export class Effects {
  private smoke: PuffSystem; private fire: PuffSystem;
  private flares: Flare[] = []; private tracers: Tracer[] = [];
  private lastMissile = new Map<number, Vec3>();
  private lastTip = new Map<string, Vec3>();
  private gunTick = new Map<number, number>();
  /** Camera shake requested this frame, 0..1. */
  shake = 0;

  constructor(scene: Scene) { this.smoke = new PuffSystem('smoke', scene, 4200, false, 20); this.fire = new PuffSystem('fire', scene, 2600, true, 30); }

  update(dt: number, eye: Vec3): void {
    for (const f of this.flares) {
      f.life -= dt; f.vel.y -= 9 * dt; const k = Math.exp(-dt * 0.9); f.vel = scale(f.vel, k); addScaled(f.pos, f.vel, dt); f.drip -= dt;
      this.fire.add({ ...f.pos, size: 4.5 + rnd(1), life: 0.05, age: 0.012, r: 5, g: 3.6, b: 2 });
      this.fire.add({ ...f.pos, size: 13, life: 0.05, age: 0.012, r: 0.9, g: 0.45, b: 0.15 });
      if (f.drip <= 0) { f.drip = 0.035; this.smoke.add({ ...f.pos, vx: rnd(1), vy: 1, vz: rnd(1), size: 1.4, grow: 2.4, life: 2.6, r: 0.95, g: 0.93, b: 0.9, a: 0.4, ragged: 0.6, lit: 0.6 }); }
    }
    this.flares = this.flares.filter((f) => f.life > 0 && f.pos.y > 0);
    for (const t of this.tracers) {
      t.age += dt; addScaled(t.pos, t.vel, dt); const l = len(t.vel), s = scale(t.vel, 7 / l);
      this.fire.add({ ...t.pos, size: 0.42, sx: s.x, sy: s.y, sz: s.z, life: 0.04, age: 0.01, r: 7, g: 4.2, b: 1.4 });
    }
    this.tracers = this.tracers.filter((t) => t.age < GUN.life && t.pos.y > 0);
    this.smoke.update(dt, eye); this.fire.update(dt, eye); this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  /** Per-frame effects for one flying jet. `thrustAngle` is how far the nozzles push the exhaust down, in radians. */
  jet(j: JetSnap, engines: { x: number; y: number; z: number; r: number }[], span: number, dt: number, time: number, thrustAngle = 0): void {
    const f = forward(j.rot), burn = Math.max(0, j.engine - 1), sin = Math.sin(thrustAngle), cos = Math.cos(thrustAngle), thrust = rotate(j.rot, v3(0, sin, cos));
    for (const e of engines) {
      // The flaps turn about a hinge ahead of the exhaust, so its exit moves as well.
      const at = add(j.pos, rotate(j.rot, v3(e.x, e.y - sin * NOZZLE_LENGTH, e.z + (1 - cos) * NOZZLE_LENGTH)));
      if (j.engine > 0.4) this.fire.add({ ...at, size: e.r * 1.25, life: 0.03, age: 0.01, r: 0.9 * j.engine, g: 0.34 * j.engine, b: 0.12 });
      if (burn > 0.02) {
        // Core, then a flickering tail with shock diamonds.
        const L = (3.6 + Math.sin(time * 71 + e.x * 9) * 0.35 + rnd(0.3)) * burn, mid = add(at, scale(thrust, -L)), s = scale(thrust, -L);
        this.fire.add({ ...mid, size: e.r * 0.95, sx: s.x, sy: s.y, sz: s.z, life: 0.03, age: 0.01, r: 2.6 * burn, g: 1.15 * burn, b: 0.9 * burn });
        this.fire.add({ ...mid, size: e.r * 1.5, sx: s.x * 1.25, sy: s.y * 1.25, sz: s.z * 1.25, life: 0.03, age: 0.01, r: 1.3 * burn, g: 0.42 * burn, b: 0.14 * burn });
        for (let k = 1; k <= 3; k++) this.fire.add({ ...add(at, scale(thrust, -k * 1.15 * burn)), size: e.r * (0.62 - k * 0.1), life: 0.03, age: 0.01, r: 2.6, g: 1.9, b: 1.5 });
      }
    }
    // Wingtip vapour in hard turns.
    for (const k of [1, -1]) {
      const key = `${j.id}${k}`, tip = add(j.pos, rotate(j.rot, v3(span * k, 0.1, -3.2)));
      if (j.g > 5.2 && j.mode === MODE.air) {
        const last = this.lastTip.get(key);
        if (last) this.streak(last, tip, 0.35, 1.5, { r: 0.95, g: 0.97, b: 1, a: Math.min(0.5, (j.g - 5) * 0.16) }, 0.5);
        this.lastTip.set(key, tip);
      } else this.lastTip.delete(key);
    }
    if (j.g > 7 && Math.random() < dt * 60) {
      const p = add(j.pos, add(scale(up(j.rot), 0.9), rotate(j.rot, v3(rnd(span * 0.6), 0, -1 + rnd(1.5)))));
      this.smoke.add({ ...p, vx: j.vel.x * 0.82, vy: j.vel.y * 0.82, vz: j.vel.z * 0.82, size: 1.6, grow: 3, life: 0.22, r: 1, g: 1, b: 1, a: 0.22, ragged: 0.8 });
    }
    if (j.health < 0.45 && Math.random() < dt * 34) {
      const hot = j.health < 0.22, p = add(j.pos, scale(f, -6));
      this.smoke.add({ ...p, vx: rnd(3) + j.vel.x * 0.2, vy: rnd(3) + j.vel.y * 0.2, vz: rnd(3) + j.vel.z * 0.2, drag: 1.5, size: 1.4, grow: 4, life: 2.4, r: 0.1, g: 0.1, b: 0.1, a: 0.55, r2: 0.35, g2: 0.35, b2: 0.36, ragged: 0.8, lit: 0.5 });
      if (hot) this.fire.add({ ...p, vx: j.vel.x * 0.9, vy: j.vel.y * 0.9, vz: j.vel.z * 0.9, size: 1.3, life: 0.25, r: 3, g: 1.2, b: 0.3 });
    }
    // Guns
    if (j.firing) {
      const n = (this.gunTick.get(j.id) ?? 0) + dt * 20; let left = n;
      while (left >= 1) {
        left--; const muzzle = add(j.pos, add(scale(f, 6), scale(right(j.rot), 0.9))), v = add(scale(f, GUN.speed), j.vel);
        v.x += rnd(4); v.y += rnd(4); v.z += rnd(4); this.tracers.push({ pos: addScaled(muzzle, v, Math.random() * 0.02), vel: v, age: 0 });
        this.fire.add({ ...muzzle, vx: j.vel.x, vy: j.vel.y, vz: j.vel.z, size: 1.1 + rnd(0.3), life: 0.05, r: 5, g: 3, b: 1.2 });
      }
      this.gunTick.set(j.id, left);
    }
  }

  private streak(a: Vec3, b: Vec3, size: number, life: number, c: { r: number; g: number; b: number; a: number }, grow = 0, extra = {}): void {
    const h = scale(v3(b.x - a.x, b.y - a.y, b.z - a.z), 0.5), l = len(h); if (l < 0.01 || l > 150) return;
    this.smoke.add({ x: a.x + h.x, y: a.y + h.y, z: a.z + h.z, sx: h.x, sy: h.y, sz: h.z, size, grow, life, ...c, ...extra });
  }

  missiles(list: MissileSnap[]): void {
    const seen = new Set<number>();
    for (const m of list) {
      seen.add(m.id); const tail = addScaled({ ...m.pos }, m.dir, -1.6), last = this.lastMissile.get(m.id);
      const s = scale(m.dir, -2.4); this.fire.add({ ...addScaled({ ...tail }, m.dir, -2), size: 0.6, sx: s.x, sy: s.y, sz: s.z, life: 0.03, age: 0.01, r: 6, g: 3.4, b: 1.5 });
      this.fire.add({ ...tail, size: 4.2, life: 0.03, age: 0.01, r: 0.9, g: 0.42, b: 0.16 });
      if (!last) { this.lastMissile.set(m.id, tail); continue; }
      const d = len(v3(tail.x - last.x, tail.y - last.y, tail.z - last.z));
      if (d > 9) {
        const n = Math.min(4, Math.ceil(d / 13));
        for (let k = 0; k < n; k++) { const t = (k + Math.random()) / n, h = scale(m.dir, d / n); this.smoke.add({ x: last.x + (tail.x - last.x) * t, y: last.y + (tail.y - last.y) * t, z: last.z + (tail.z - last.z) * t, sx: h.x, sy: h.y, sz: h.z, vx: rnd(0.8), vy: rnd(0.8), vz: rnd(0.8), size: 1.1, grow: 1.5, life: 4.2 + rnd(0.6), r: 0.96, g: 0.95, b: 0.93, r2: 0.8, g2: 0.83, b2: 0.88, a: 0.5, ragged: 0.45, lit: 0.6 }); }
        this.lastMissile.set(m.id, tail);
      }
    }
    for (const id of this.lastMissile.keys()) if (!seen.has(id)) this.lastMissile.delete(id);
  }

  /** Catapult steam drifting off the track. */
  steam(p: Vec3, strength: number, v: Vec3): void {
    if (Math.random() > strength) return;
    this.smoke.add({ ...p, vx: v.x + rnd(1.5), vy: 1.5 + Math.random() * 2, vz: v.z + rnd(1.5), drag: 0.8, size: 0.7, grow: 2.6, life: 1.4 + Math.random(), r: 0.95, g: 0.97, b: 1, a: 0.3, ragged: 0.8, lit: 0.5 });
  }
  /** Tyre smoke. */
  touchdown(j: JetSnap): void {
    for (const x of [-1.6, 1.6]) for (let i = 0; i < 7; i++) { const p = add(j.pos, rotate(j.rot, v3(x + rnd(0.3), 0.3 - GEAR_HEIGHT, -1.4 - i * 0.7))); this.smoke.add({ ...p, vx: j.vel.x * 0.25 + rnd(2), vy: 1 + Math.random() * 1.5, vz: j.vel.z * 0.25 + rnd(2), drag: 1.5, size: 0.7, grow: 3, life: 1.1 + Math.random() * 0.6, r: 0.75, g: 0.76, b: 0.78, a: 0.45, ragged: 0.8, lit: 0.5 }); }
  }

  flare(j: JetSnap): void {
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1, v = add(scale(j.vel, 0.75), rotate(j.rot, v3(side * (18 + Math.random() * 26), -26 - i * 5 - Math.random() * 8, -10 - Math.random() * 20)));
      this.flares.push({ pos: add(j.pos, rotate(j.rot, v3(side, -1, -5))), vel: v, life: 2.1 + Math.random() * 1.1, drip: 0 });
    }
  }

  boom(kind: 'missile' | 'jet' | 'splash' | 'bullet', p: Vec3, eye: Vec3): void {
    const near = len(v3(p.x - eye.x, p.y - eye.y, p.z - eye.z));
    if (kind === 'bullet') {
      for (let i = 0; i < 4; i++) this.fire.add({ x: p.x + rnd(2.5), y: p.y + rnd(1.2), z: p.z + rnd(2.5), vx: rnd(20), vy: rnd(20), vz: rnd(20), size: 0.9, life: 0.16, r: 5, g: 3.2, b: 1.4 });
      this.smoke.add({ ...p, size: 1.6, grow: 6, life: 0.6, r: 0.4, g: 0.4, b: 0.4, a: 0.4, ragged: 0.8 }); return;
    }
    const k = kind === 'jet' ? 1.7 : 1; this.shake = Math.max(this.shake, Math.min(1, (220 * k) / Math.max(60, near)));
    if (kind === 'splash') {
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * 16; this.smoke.add({ x: p.x + Math.cos(a) * r * 0.3, y: 1, z: p.z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r, vy: 20 + Math.random() * 42 - r, vz: Math.sin(a) * r, drag: 0.9, size: 4, grow: 7, life: 2.4, r: 0.92, g: 0.96, b: 1, a: 0.6, ragged: 0.8, lit: 0.5 }); }
      return;
    }
    this.fire.add({ ...p, size: 34 * k, life: 0.12, r: 6, g: 4.2, b: 2.6 });
    for (let i = 0; i < 16 * k; i++) this.fire.add({ x: p.x + rnd(3 * k), y: p.y + rnd(3 * k), z: p.z + rnd(3 * k), vx: rnd(34 * k), vy: rnd(34 * k), vz: rnd(34 * k), drag: 3, size: 3.5 * k, grow: 13 * k, life: 0.5 + Math.random() * 0.5, r: 4, g: 1.7, b: 0.45, r2: 0.9, g2: 0.12, b2: 0.02, ragged: 0.9 });
    for (let i = 0; i < 16 * k; i++) this.smoke.add({ x: p.x + rnd(5 * k), y: p.y + rnd(5 * k), z: p.z + rnd(5 * k), vx: rnd(20 * k), vy: rnd(18 * k) + 4, vz: rnd(20 * k), drag: 1.6, size: 4 * k, grow: 6.5 * k, life: 2.6 + Math.random() * 2, r: 0.11, g: 0.1, b: 0.095, r2: 0.36, g2: 0.36, b2: 0.38, a: 0.72, ragged: 0.95, spin: rnd(0.5), lit: 0.8 });
    for (let i = 0; i < 18 * k; i++) { const v = v3(rnd(1), rnd(1), rnd(1)), s = (60 + Math.random() * 90) / Math.max(0.2, len(v)); this.fire.add({ ...p, vx: v.x * s, vy: v.y * s, vz: v.z * s, drag: 1.4, sx: v.x * 2.5, sy: v.y * 2.5, sz: v.z * 2.5, size: 0.35, life: 0.5 + Math.random() * 0.7, r: 6, g: 3, b: 1 }); }
  }
  clear(): void { this.smoke.clear(); this.fire.clear(); this.flares = []; this.tracers = []; this.lastMissile.clear(); this.lastTip.clear(); }
}
