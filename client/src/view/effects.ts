/** Smoke, fire, tracers, vapour and explosions, all built from puffs. */
import type { Scene } from '@babylonjs/core/scene';
import { type JetSnap, type MissileSnap, type Vec3, GEAR_HEIGHT, GUN, MISSILES, isSite, MODE, add, addScaled, clamp, cross, forward, len, norm, right, rotate, scale, up, v3 } from '@levelflight/shared';
import type { Exhaust, Turn } from './jets.ts';
import { PuffSystem } from './puffs.ts';

const rnd = (s: number) => (Math.random() - 0.5) * 2 * s;
/** Wingtip vapour: the G load where it starts, seconds it hangs in the air, and metres between two puffs. */
const VAPOUR = { from: 3.4, life: 2.6, step: 9 };
/** Black smoke that thins to grey. */
const SOOT = { r: 0.1, g: 0.095, b: 0.09, r2: 0.24, g2: 0.24, b2: 0.25 };

interface Flare { pos: Vec3; vel: Vec3; life: number; drip: number }
interface Tracer { pos: Vec3; vel: Vec3; age: number }

export class Effects {
  private smoke: PuffSystem; private fire: PuffSystem;
  private flares: Flare[] = []; private tracers: Tracer[] = []; private embers: Flare[] = []; private owed = 0; private blown = 0;
  private lastMissile = new Map<number, Vec3>();
  private lastTip = new Map<string, Vec3>();
  private gunTick = new Map<number, number>();
  /** Burning places on the ground. */
  private fires: { pos: Vec3; left: number; owed: number }[] = [];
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
      t.age += dt; addScaled(t.pos, t.vel, dt); const l = len(t.vel), s = scale(t.vel, 10 / l), far = clamp(len(v3(t.pos.x - eye.x, t.pos.y - eye.y, t.pos.z - eye.z)) / 260, 1, 3.5); // Drawn wider with distance, so the stream stays visible
      this.fire.add({ ...t.pos, size: 0.4 * far, sx: s.x, sy: s.y, sz: s.z, life: 0.04, age: 0.01, r: 8, g: 4.4, b: 1.3 });
      this.fire.add({ ...t.pos, size: 1.3 * far, sx: s.x, sy: s.y, sz: s.z, life: 0.04, age: 0.01, r: 0.9, g: 0.34, b: 0.08 });
    }
    for (const e of this.embers) {
      e.life -= dt; e.vel.y -= 16 * dt; e.vel = scale(e.vel, Math.exp(-dt * 0.5)); addScaled(e.pos, e.vel, dt); e.drip += dt;
      this.fire.add({ ...e.pos, size: 0.8, life: 0.05, age: 0.012, r: 4, g: 1.7, b: 0.45 });
      if (e.drip >= 0.05) { const h = scale(e.vel, e.drip / 2); this.smoke.add({ x: e.pos.x - h.x, y: e.pos.y - h.y, z: e.pos.z - h.z, sx: h.x, sy: h.y, sz: h.z, size: 0.7, grow: 1.2, life: 1.8, ...SOOT, a: 0.5, ragged: 0.4, lit: 0.6, heat: 0.8, burn: 0.3 }); e.drip = 0; }
    }
    this.embers = this.embers.filter((e) => e.life > 0 && e.pos.y > 0);
    for (const f of this.fires) {
      f.left -= dt; f.owed += dt * 7; this.fire.add({ x: f.pos.x + rnd(3), y: f.pos.y + 5, z: f.pos.z + rnd(3), size: 15 + rnd(3), life: 0.07, age: 0.012, r: 1.3, g: 0.5, b: 0.14 });
      while (f.owed >= 1) { f.owed--; this.smoke.add({ x: f.pos.x + rnd(6), y: f.pos.y + 6, z: f.pos.z + rnd(6), vx: 5 + rnd(2), vy: 17 + rnd(4), vz: 2 + rnd(2), drag: 0.08, size: 8, grow: 5.5, life: 7 + Math.random() * 3, ...SOOT, a: 0.75, ragged: 0.95, spin: rnd(0.2), lit: 0.8, heat: 1.1, burn: 0.6 }); }
    }
    this.fires = this.fires.filter((f) => f.left > 0);
    this.tracers = this.tracers.filter((t) => t.age < GUN.life && t.pos.y > 0);
    this.smoke.update(dt, eye); this.fire.update(dt, eye); this.shake = Math.max(0, this.shake - dt * 2.2);
  }

  /** Per-frame effects for one flying jet. `thrustAngle` is how far the left and right nozzles push the exhaust down, in radians, and how far to the right. */
  jet(j: JetSnap, engines: Exhaust[], span: number, dt: number, time: number, thrustAngle?: readonly [Turn, Turn], /** A gun that aims on its own. */ gun?: { at: Vec3; dir: Vec3 }): void {
    const f = forward(j.rot), burn = Math.max(0, j.engine - 1);
    for (const e of engines) {
      if (e.cold) continue;
      const hinge = e.hinge ?? 0, turned = thrustAngle?.[e.x < 0 ? 0 : 1], by = turned ? Math.hypot(turned.down, turned.side) : 0, sin = by && Math.sin(by) / by;
      const own = v3(-sin * (turned?.side ?? 0), sin * (turned?.down ?? 0), Math.cos(by)), thrust = rotate(j.rot, own);
      // The nozzle turns about a hinge ahead of the exhaust, so its exit moves as well.
      const at = add(j.pos, rotate(j.rot, v3(e.x - own.x * hinge, e.y - own.y * hinge, e.z + (1 - own.z) * hinge)));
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
      const key = `${j.id}${k}`, tip = add(j.pos, rotate(j.rot, v3(span * k, 0.1, span > 12 ? -8.3 : -3.2)));
      if (j.g > VAPOUR.from && j.mode === MODE.air) {
        // Long puffs, laid down only every few metres. A short one that lasts a single frame joins the newest to the wing.
        const last = this.lastTip.get(key), c = { r: 0.95, g: 0.97, b: 1, a: clamp((j.g - VAPOUR.from) * 0.3, 0.12, 0.8) }, d = last ? len(v3(tip.x - last.x, tip.y - last.y, tip.z - last.z)) : 0;
        if (last && d < VAPOUR.step) this.streak(last, tip, 0.22, 0.03, c, 0, { age: 0.01 }); else { if (last) this.streak(last, tip, 0.22, VAPOUR.life, c, 0.3); this.lastTip.set(key, tip); }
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
      const n = (this.gunTick.get(j.id) ?? 0) + dt * (gun ? 10 : 20), f = gun?.dir ?? forward(j.rot); let left = n;
      while (left >= 1) {
        left--; const muzzle = gun?.at ?? add(j.pos, add(scale(f, 6), scale(right(j.rot), 0.9))), v = add(scale(f, GUN.speed), j.vel);
        v.x += rnd(4); v.y += rnd(4); v.z += rnd(4); this.tracers.push({ pos: addScaled(muzzle, v, Math.random() * 0.02), vel: v, age: 0 });
        this.fire.add({ ...muzzle, vx: j.vel.x, vy: j.vel.y, vz: j.vel.z, size: 1.6 + rnd(0.5), sx: f.x * 1.2, sy: f.y * 1.2, sz: f.z * 1.2, life: 0.05, r: 6, g: 3.4, b: 1.3 });
        this.smoke.add({ ...muzzle, vx: j.vel.x * 0.9, vy: j.vel.y * 0.9, vz: j.vel.z * 0.9, drag: 1.5, size: 0.4, grow: 2.4, life: 0.4, r: 0.8, g: 0.8, b: 0.8, a: 0.25, ragged: 0.6 });
      }
      this.gunTick.set(j.id, left);
    }
  }

  /** `rotor` says how much of its weight an aircraft's rotors carry, and is left out for jets. Air from a hovering jet or a helicopter hitting the ground: dust on land, spray at sea, running outward in a ring. */
  downwash(j: JetSnap, ground: number, sea: boolean, dt: number, rotor?: number): void {
    const high = j.pos.y - GEAR_HEIGHT - ground, near = clamp(1 - high / (rotor !== undefined ? 48 : 32), 0, 1) * (rotor !== undefined ? rotor * clamp(1.25 - len(j.vel) / 45, 0, 1) : j.vtol) * clamp(j.engine * 1.3, 0, 1); if (near <= 0.02) return;
    this.blown += dt * (sea ? 95 : 55) * near; const c = sea ? { r: 0.92, g: 0.96, b: 1, a: 0.34 } : { r: 0.74, g: 0.71, b: 0.66, a: 0.3 };
    while (this.blown >= 1) {
      this.blown--; const a = Math.random() * Math.PI * 2, x = Math.sin(a), z = Math.cos(a), r = 3 + high * 0.35 + Math.random() * 4, v = (14 + Math.random() * 12) * (0.5 + near);
      this.smoke.add({ x: j.pos.x + x * r, y: ground + 0.5, z: j.pos.z + z * r, vx: x * v + j.vel.x * 0.3, vy: (sea ? 2.4 : 1.2) + Math.random() * 1.6, vz: z * v + j.vel.z * 0.3, drag: 1.5, size: 1.1, grow: 3.6, life: 1 + Math.random() * 0.8, ...c, a: c.a * (0.4 + 0.6 * near), ragged: 0.85, lit: 0.5 });
    }
  }
  private streak(a: Vec3, b: Vec3, size: number, life: number, c: { r: number; g: number; b: number; a: number }, grow = 0, extra = {}): void {
    const h = scale(v3(b.x - a.x, b.y - a.y, b.z - a.z), 0.5), l = len(h); if (l < 0.01 || l > 150) return;
    this.smoke.add({ x: a.x + h.x, y: a.y + h.y, z: a.z + h.z, sx: h.x, sy: h.y, sz: h.z, size, grow, life, ...c, ...extra });
  }

  missiles(list: MissileSnap[]): void {
    const seen = new Set<number>();
    for (const m of list) {
      seen.add(m.id); if (MISSILES[m.type].class === 'torpedo') { this.track(m); continue; } const bomb = MISSILES[m.type].class === 'bomb', thin = bomb ? 0.2 : isSite(m.owner) ? 2.6 : m.type === 2 ? 0.4 : m.type === 5 ? 0.22 : 1, tail = addScaled({ ...m.pos }, m.dir, -1.6), last = this.lastMissile.get(m.id);
      const s = scale(m.dir, -2.4); if (!bomb) this.fire.add({ ...addScaled({ ...tail }, m.dir, -2), size: 0.6, sx: s.x, sy: s.y, sz: s.z, life: 0.03, age: 0.01, r: 6, g: 3.4, b: 1.5 });
      if (!bomb) this.fire.add({ ...tail, size: 4.2, life: 0.03, age: 0.01, r: 0.9, g: 0.42, b: 0.16 });
      if (!last) { this.lastMissile.set(m.id, tail); continue; }
      const d = len(v3(tail.x - last.x, tail.y - last.y, tail.z - last.z));
      if (d > 9) {
        const n = Math.min(4, Math.ceil(d / 13));
        for (let k = 0; k < n; k++) { const t = (k + Math.random()) / n, h = scale(m.dir, d / n); this.smoke.add({ x: last.x + (tail.x - last.x) * t, y: last.y + (tail.y - last.y) * t, z: last.z + (tail.z - last.z) * t, sx: h.x, sy: h.y, sz: h.z, vx: rnd(0.8), vy: rnd(0.8), vz: rnd(0.8), size: 1.1 * thin, grow: 1.5 * thin, life: (4.2 + rnd(0.6)) * thin, r: 0.96, g: 0.95, b: 0.93, r2: 0.8, g2: 0.83, b2: 0.88, a: 0.5, ragged: 0.45, lit: 0.6 }); }
        this.lastMissile.set(m.id, tail);
      }
    }
    for (const id of this.lastMissile.keys()) if (!seen.has(id)) this.lastMissile.delete(id);
  }

  /** The line of bubbles that a torpedo leaves on the water. */
  private track(m: MissileSnap): void {
    const p = v3(m.pos.x, 0.25, m.pos.z), last = this.lastMissile.get(m.id); if (m.pos.y > 0) return; if (!last) { this.lastMissile.set(m.id, p); return; }
    const d = Math.hypot(p.x - last.x, p.z - last.z); if (d < 5) return; const h = scale(v3(p.x - last.x, 0, p.z - last.z), 0.55);
    for (const k of [0, 1]) this.smoke.add({ x: (p.x + last.x) / 2 + rnd(0.9), y: 0.25, z: (p.z + last.z) / 2 + rnd(0.9), sx: h.x, sy: 0, sz: h.z, size: 1 + k * 0.5, grow: 0.28, life: 8 + rnd(1.5), r: 0.86, g: 0.95, b: 0.97, a: 0.5 - k * 0.2, ragged: 0.7, lit: 0.3 });
    this.lastMissile.set(m.id, p);
  }
  /** White water thrown up by something that comes through the surface. */
  froth(p: Vec3, size: number): void { this.smoke.add({ x: p.x, y: 0.3, z: p.z, vx: rnd(1.6), vy: 2.4 + Math.random() * 3.4, vz: rnd(1.6), drag: 1.3, size: 1.3 * size, grow: 2 * size, life: 1.3 + Math.random() * 0.9, r: 0.92, g: 0.97, b: 1, a: 0.5, ragged: 0.85, lit: 0.4 }); }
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

  /** Rounds striking a jet. */
  sparks(j: JetSnap, span: number): void {
    const p = add(j.pos, rotate(j.rot, v3(rnd(span * 0.35), rnd(0.6), rnd(5)))), v = scale(j.vel, 0.96);
    this.fire.add({ ...p, vx: v.x, vy: v.y, vz: v.z, size: 2.6, life: 0.09, r: 6, g: 4, b: 2 });
    for (let i = 0; i < 6; i++) { const d = v3(rnd(1), rnd(1), rnd(1)); this.fire.add({ ...p, vx: v.x + d.x * 34 - j.vel.x * 0.12, vy: v.y + d.y * 34, vz: v.z + d.z * 34 - j.vel.z * 0.12, sx: d.x * 0.8, sy: d.y * 0.8, sz: d.z * 0.8, size: 0.16, life: 0.22 + Math.random() * 0.2, r: 6, g: 3.4, b: 1.2 }); }
    this.smoke.add({ ...p, vx: v.x * 0.8, vy: v.y * 0.8, vz: v.z * 0.8, drag: 1.2, size: 0.8, grow: 3.5, life: 0.7, r: 0.3, g: 0.3, b: 0.31, a: 0.5, ragged: 0.8, lit: 0.5 });
  }
  /** A bolt from the cloud to the ground, with a few side branches. */
  bolt(path: Vec3[]): void {
    const arc = (a: Vec3, b: Vec3, k: number) => { const h = scale(v3(b.x - a.x, b.y - a.y, b.z - a.z), 0.5), at = { x: a.x + h.x, y: a.y + h.y, z: a.z + h.z, sx: h.x, sy: h.y, sz: h.z }; this.fire.add({ ...at, size: 7 * k, life: 0.42, r: 9 * k, g: 11 * k, b: 16 * k }); this.fire.add({ ...at, size: 46 * k, life: 0.3, r: 0.5 * k, g: 0.65 * k, b: 1.1 * k }); };
    path.forEach((p, i) => { if (!i) return; arc(path[i - 1], p, 1); if (i < path.length - 4 && Math.random() < 0.3) { let a = p; const side = v3(rnd(150), -90, rnd(150)); for (let n = 0; n < 4; n++) { const b = v3(a.x + side.x + rnd(40), a.y + side.y, a.z + side.z + rnd(40)); arc(a, b, 0.5 - n * 0.1); a = b; } } });
  }
  /** Gunfire striking a ship's side. */
  impact(p: Vec3): void {
    this.fire.add({ ...p, size: 4.5, life: 0.09, r: 6, g: 4, b: 2 });
    for (let i = 0; i < 6; i++) { const d = v3(rnd(1), Math.random(), rnd(1)); this.fire.add({ ...p, vx: d.x * 30, vy: d.y * 30, vz: d.z * 30, sx: d.x, sy: d.y, sz: d.z, size: 0.22, life: 0.25 + Math.random() * 0.2, r: 6, g: 3.4, b: 1.2 }); }
    this.smoke.add({ ...p, vy: 4, drag: 1.2, size: 1.6, grow: 5, life: 1.1, r: 0.35, g: 0.35, b: 0.36, a: 0.55, ragged: 0.8, lit: 0.5 });
  }
  /** A round from a rifle. Bullets are too quick to see, so it is a streak that is there for a moment, and dust where it ends. */
  round(from: Vec3, to: Vec3, hit: 'none' | 'wall' | 'soldier', own: boolean): void {
    const d = v3(to.x - from.x, to.y - from.y, to.z - from.z), l = Math.max(0.1, len(d)), u = scale(d, 1 / l), flash = own ? 0.2 : 0.38; this.fire.add({ x: from.x + u.x * 0.1, y: from.y + u.y * 0.1, z: from.z + u.z * 0.1, size: flash * (0.8 + Math.random() * 0.5), life: 0.045, r: 5, g: 3, b: 1.2 });
    if (own || Math.random() < 0.5) this.smoke.add({ ...addScaled({ ...from }, u, 0.25), vx: u.x * 2 + rnd(0.2), vy: 0.5, vz: u.z * 2 + rnd(0.2), drag: 3, size: 0.1, grow: 0.5, life: 0.35, r: 0.7, g: 0.7, b: 0.7, a: 0.16, ragged: 0.8 });
    const at = Math.min(l * 0.5, (own ? 22 : 5) + Math.random() * 14), long = Math.min(l * 0.3, own ? 1.5 : 4); /* One's own is seen from behind, where a long one is a blot */ this.fire.add({ ...addScaled({ ...from }, u, at), vx: u.x * 190, vy: u.y * 190, vz: u.z * 190, sx: u.x * long, sy: u.y * long, sz: u.z * long, size: 0.05, life: Math.min(0.09, Math.max(0.02, (l - at) / 190)), r: 5, g: 3, b: 1.1 });
    if (hit === 'wall') { const back = addScaled({ ...to }, u, -0.06); this.fire.add({ ...back, size: 0.22, life: 0.05, r: 5, g: 3.2, b: 1.4 }); for (let i = 0; i < 3; i++) { const q = v3(rnd(1) - u.x * 0.6, Math.random(), rnd(1) - u.z * 0.6); this.fire.add({ ...back, vx: q.x * 6, vy: q.y * 6, vz: q.z * 6, sx: q.x * 0.1, sy: q.y * 0.1, sz: q.z * 0.1, size: 0.025, life: 0.12 + Math.random() * 0.15, r: 6, g: 3.4, b: 1.2 }); } this.smoke.add({ ...back, vx: -u.x * 0.8, vy: 0.6, vz: -u.z * 0.8, drag: 2, size: 0.14, grow: 0.9, life: 0.7, r: 0.5, g: 0.5, b: 0.5, a: 0.4, ragged: 0.8, lit: 0.5 }); }
    else if (hit === 'soldier') for (let i = 0; i < 3; i++) this.smoke.add({ ...to, vx: u.x * 1.4 + rnd(0.5), vy: 0.3 + rnd(0.4), vz: u.z * 1.4 + rnd(0.5), drag: 3, size: 0.1, grow: 0.5, life: 0.4, r: 0.3, g: 0.2, b: 0.18, a: 0.5, ragged: 0.8, lit: 0.5 });
  }
  /** A charge goes off on deck, or in a room, where the smoke must not fill everything. */
  charge(p: Vec3, inside: boolean): void {
    this.shake = Math.max(this.shake, 0.9); const k = inside ? 0.35 : 1; this.fire.add({ ...p, size: 16 * k, life: 0.12, r: 6, g: 4.2, b: 2.4 });
    for (let i = 0; i < 16; i++) { const d = v3(rnd(1), Math.random() * 0.9 + 0.1, rnd(1)); this.fire.add({ ...p, vx: d.x * 12 * k, vy: d.y * 12 * k, vz: d.z * 12 * k, drag: 2.5, size: 2.6 * k, grow: 5 * k, life: 0.35 + Math.random() * 0.35, r: 2.4, g: 1, b: 0.3 }); }
    for (let i = 0; i < 20; i++) { const d = v3(rnd(1), Math.random(), rnd(1)); this.fire.add({ ...p, vx: d.x * 26, vy: d.y * 24, vz: d.z * 26, sx: d.x * 0.3, sy: d.y * 0.3, sz: d.z * 0.3, size: 0.07, life: 0.4 + Math.random() * 0.6, r: 6, g: 3, b: 0.9 }); }
    for (let i = 0; i < (inside ? 5 : 18); i++) { const d = v3(rnd(1), Math.random(), rnd(1)); this.smoke.add({ ...p, vx: d.x * 9 * k, vy: 2 + d.y * 9 * k, vz: d.z * 9 * k, drag: 1.1, size: 2.2 * k, grow: 3.4 * k, life: (inside ? 1.2 : 3) + Math.random() * 2, ...SOOT, a: inside ? 0.45 : 0.8, ragged: 0.95, spin: rnd(0.4), lit: 0.8 }); }
  }
  /** What is left of a target burns: call every frame. `size` is in parts of a fire on a ship. */
  deckFire(p: Vec3, size: number, dt: number): void {
    if (dt <= 0) return; const w = size * 3; this.fire.add({ x: p.x + rnd(w * 0.5), y: p.y + size * 2, z: p.z + rnd(w * 0.5), size: 9 * size + rnd(2 * size), life: 0.07, age: 0.012, r: 1.3, g: 0.5, b: 0.14 });
    if (Math.random() < dt * 4) this.smoke.add({ x: p.x + rnd(w), y: p.y + size * 5, z: p.z + rnd(w), vx: 1.5, vy: size < 0.1 ? 0.5 : 5 + rnd(1), vz: rnd(0.6), drag: 0.1, size: 5 * size, grow: 5 * size, life: size < 0.1 ? 1.4 : 6, ...SOOT, a: size < 0.1 ? 0.3 : 0.7, ragged: 0.95, spin: rnd(0.2), lit: 0.8, heat: 0.6, burn: 0.4 });
  }
  /** A ship on fire: call every frame for each burning spot. `size` 1 is a small deck fire. */
  shipFire(p: Vec3, size: number, dt: number): void {
    if (dt <= 0) return; this.fire.add({ x: p.x + rnd(2), y: p.y + 4 * size, z: p.z + rnd(2), size: 13 * size + rnd(3), life: 0.07, age: 0.012, r: 1.3, g: 0.5, b: 0.14 });
    if (Math.random() < dt * 5) this.smoke.add({ x: p.x + rnd(5), y: p.y + 6, z: p.z + rnd(5), vx: 6 + rnd(2), vy: 15 + rnd(4), vz: 2 + rnd(2), drag: 0.07, size: 7 * size, grow: 6 * size, life: 8 + Math.random() * 3, ...SOOT, a: 0.75, ragged: 0.95, spin: rnd(0.2), lit: 0.8, heat: 1.1, burn: 0.6 });
  }
  /** One round from a ship's gun, with its flash. */
  shipTracer(p: Vec3, v: Vec3): void {
    const vel = v3(v.x + rnd(9), v.y + rnd(9), v.z + rnd(9)); this.tracers.push({ pos: addScaled({ ...p }, vel, Math.random() * 0.02), vel, age: 0 });
    const f = scale(v, 1.4 / len(v)); this.fire.add({ ...p, size: 2 + rnd(0.6), sx: f.x, sy: f.y, sz: f.z, life: 0.05, r: 6, g: 3.4, b: 1.3 });
    if (Math.random() < 0.4) this.smoke.add({ ...p, vx: f.x * 9 + rnd(1), vy: f.y * 9 + 1, vz: f.z * 9 + rnd(1), drag: 1.4, size: 0.7, grow: 3, life: 0.9, r: 0.78, g: 0.78, b: 0.78, a: 0.3, ragged: 0.7 });
  }
  /** Flame and a rolling white cloud as a missile leaves its hatch. */
  shipLaunch(p: Vec3): void {
    this.fire.add({ ...p, y: p.y + 3, size: 11, life: 0.35, r: 5, g: 3, b: 1.3 });
    for (let i = 0; i < 22; i++) { const a = Math.random() * 6.283, out = 4 + Math.random() * 12; this.smoke.add({ x: p.x + rnd(1), y: p.y + 0.5 + Math.random() * 3, z: p.z + rnd(1), vx: Math.cos(a) * out + 3, vy: 1.5 + Math.random() * 5, vz: Math.sin(a) * out + 1, drag: 1.2, size: 2.2, grow: 4.2, life: 2.6 + Math.random() * 2, r: 0.95, g: 0.94, b: 0.92, a: 0.62, ragged: 0.8, spin: rnd(0.4), lit: 0.7, heat: 0.5, burn: 0.2 }); }
  }
  /** Fire and black smoke pouring from a falling wreck. */
  burning(p: Vec3, v: Vec3, dt: number): void {
    this.owed += dt * 42;
    while (this.owed >= 1) {
      this.owed--; const k = Math.random() * dt, at = v3(p.x - v.x * k + rnd(1), p.y - v.y * k + rnd(1), p.z - v.z * k + rnd(1));
      this.smoke.add({ ...at, vx: v.x * 0.25 + rnd(3), vy: v.y * 0.25 + rnd(3), vz: v.z * 0.25 + rnd(3), drag: 1.4, size: 2, grow: 3.4, life: 2.8 + Math.random() * 1.6, ...SOOT, a: 0.9, ragged: 0.9, lit: 0.7, spin: rnd(0.6), heat: 1.1, burn: 0.45 + Math.random() * 0.3 });
    }
    this.fire.add({ ...p, vx: v.x, vy: v.y, vz: v.z, size: 7, life: 0.05, age: 0.012, r: 1.4, g: 0.6, b: 0.2 });
  }
  /** Faint wisps of air rushing past, so speed can be felt away from the ground. */
  rush(eye: Vec3, v: Vec3, speed: number, dt: number): void {
    const n = clamp((speed - 190) / 160, 0, 1); if (!n || Math.random() > dt * 34 * n) return;
    const f = scale(v, 1 / speed), a = Math.random() * 6.283, r = 9 + Math.random() * 26, side = norm(cross(v3(0, 1, 0), f)), top = cross(f, side), o = add(scale(side, Math.cos(a) * r), scale(top, Math.sin(a) * r)), s = scale(f, 5 + 7 * n);
    this.smoke.add({ ...add(add(eye, scale(f, 90 + Math.random() * 90)), o), sx: s.x, sy: s.y, sz: s.z, size: 0.07, life: 0.9, r: 1, g: 1, b: 1, a: 0.34 * n });
  }

  boom(kind: 'missile' | 'jet' | 'splash' | 'ground' | 'bomb' | 'rocket' | 'depth', p: Vec3, eye: Vec3): void {
    if (kind === 'bomb') this.fires.push({ pos: { ...p }, left: 9, owed: 0 });
    const near = len(v3(p.x - eye.x, p.y - eye.y, p.z - eye.z)), k = kind === 'bomb' ? 2.6 : kind === 'jet' ? 1.6 : kind === 'ground' ? 1.35 : kind === 'rocket' ? 0.55 : 1; this.shake = Math.max(this.shake, Math.min(1, (220 * k) / Math.max(60, near)));
    if (kind === 'depth') { // A charge that goes off under water: a tall column, and a dome of spray around it
      for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, r = Math.random() ** 1.5 * 11, up = (34 + Math.random() * 46) * (1 - r / 16); this.smoke.add({ x: p.x + Math.cos(a) * r * 0.5, y: 1, z: p.z + Math.sin(a) * r * 0.5, vx: Math.cos(a) * r * 0.9, vy: up, vz: Math.sin(a) * r * 0.9, drag: 0.75, size: 5, grow: 6.5, life: 2.6 + Math.random() * 1.4, r: 0.93, g: 0.97, b: 1, a: 0.75, ragged: 0.85, lit: 0.55 }); }
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 16 + Math.random() * 14; this.smoke.add({ x: p.x + Math.cos(a) * 5, y: 0.6, z: p.z + Math.sin(a) * 5, vx: Math.cos(a) * v, vy: 2 + Math.random() * 5, vz: Math.sin(a) * v, drag: 1.1, size: 3, grow: 5, life: 2.2, r: 0.9, g: 0.96, b: 1, a: 0.5, ragged: 0.8, lit: 0.5 }); }
      return;
    }
    if (kind === 'splash') {
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * 16; this.smoke.add({ x: p.x + Math.cos(a) * r * 0.3, y: 1, z: p.z + Math.sin(a) * r * 0.3, vx: Math.cos(a) * r, vy: 20 + Math.random() * 42 - r, vz: Math.sin(a) * r, drag: 0.9, size: 4, grow: 7, life: 2.4, r: 0.92, g: 0.96, b: 1, a: 0.6, ragged: 0.8, lit: 0.5 }); }
      return;
    }
    const low = kind === 'ground' || kind === 'bomb';
    // Flash, then a fireball that cools into soot.
    this.fire.add({ ...p, size: 40 * k, life: 0.13, r: 5, g: 3.6, b: 2.2 }); this.fire.add({ ...p, size: 90 * k, life: 0.2, r: 0.45, g: 0.2, b: 0.07 });
    for (let i = 0; i < 17 * k; i++) {
      const v = 32 * k; this.smoke.add({ x: p.x + rnd(3 * k), y: p.y + rnd(3 * k), z: p.z + rnd(3 * k), vx: rnd(v), vy: low ? Math.random() * v * 1.5 : rnd(v) + 3, vz: rnd(v), drag: 2.6, size: 4.2 * k, grow: 6 * k, life: 2.4 + Math.random() * 2.2, ...SOOT, a: 0.82, ragged: 0.95, spin: rnd(0.5), lit: 0.8, heat: 1.15 + Math.random() * 0.5, burn: 0.55 + Math.random() * 0.55 });
    }
    // A plume that keeps marking where a jet went in.
    if (low) for (let i = 0; i < 12; i++) this.smoke.add({ x: p.x + rnd(4), y: p.y + i * 2, z: p.z + rnd(4), vx: 2 + rnd(1), vy: 5 + i * 1.6, vz: 1 + rnd(1), drag: 0.12, size: 5, grow: 2.6, life: 7 + Math.random() * 4, ...SOOT, a: 0.6, ragged: 0.95, spin: rnd(0.2), lit: 0.8 });
    for (let i = 0; i < 18 * k; i++) { const v = v3(rnd(1), low ? Math.random() : rnd(1), rnd(1)), s = (60 + Math.random() * 90) / Math.max(0.2, len(v)); this.fire.add({ ...p, vx: v.x * s, vy: v.y * s, vz: v.z * s, drag: 1.4, sx: v.x * 2.5, sy: v.y * 2.5, sz: v.z * 2.5, size: 0.35, life: 0.5 + Math.random() * 0.7, r: 6, g: 3, b: 1 }); }
    // Burning pieces that arc away on their own smoke.
    for (let i = 0; i < 5 * k; i++) { const v = v3(rnd(1), Math.random() * 1.3 - (low ? 0 : 0.4), rnd(1)), s = (45 + Math.random() * 50) / Math.max(0.4, len(v)); this.embers.push({ pos: { ...p }, vel: scale(v, s), life: 0.9 + Math.random() * 1.1, drip: 0 }); }
  }
  clear(): void { this.smoke.clear(); this.fire.clear(); this.flares = []; this.tracers = []; this.embers = []; this.fires = []; this.lastMissile.clear(); this.lastTip.clear(); }
}
