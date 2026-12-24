/**
 * The path one aircraft flew, to be watched again: a ghost to race against, or a jet in a replay.
 * It knows nothing about matches, and times are whatever clock the caller uses, in seconds.
 */
import type { Mode } from './flight.ts';
import { dist, lerp, slerp, v3 } from './math.ts';
import type { JetSnap } from './world.ts';

/** How an aircraft looks at one moment: a `JetSnap` that does not say whose it is. */
export type Pose = Omit<JetSnap, 'id'>;
interface Sample extends Pose { t: number }

/** Metres between two samples that mean the aircraft was put somewhere else. */
const JUMP = 200;
const BYTES = 41, VEL = 40, QUAT = 32767, VERSION = 1;

export class Track {
  /** Most samples kept in a second. Between them the path is a curve through both places and speeds, so 10 is plenty for a jet. */
  readonly rate: number; private list: Sample[] = [];
  constructor(rate = 10) { this.rate = rate; }

  get size(): number { return this.list.length; }
  get start(): number { return this.list[0]?.t ?? 0; }
  get end(): number { return this.list.at(-1)?.t ?? 0; }

  /** Call as often as you like, with times that go up. Only what is needed is kept, but always the moments around a death or a jump. `last` keeps this one in any case. */
  add(t: number, p: Pose, last = false): void {
    const l = this.list, was = l.at(-1); if (was && t <= was.t) return;
    if (was && !last && t - was.t < 1 / this.rate - 1e-3 && p.alive === was.alive && dist(p.pos, was.pos) < JUMP) return;
    const { alive, firing, protected: safe, hook, engine, gear, vtol, g, health, stealth, mode, wire, turret } = p;
    l.push({ t, pos: { ...p.pos }, vel: { ...p.vel }, rot: { ...p.rot }, alive, firing, protected: safe, hook, engine, gear, vtol, g, health, stealth, mode, wire, ...(turret ? { turret: { ...turret } } : {}) });
  }
  /** Forget what came before a time, but keep enough to show that very moment. */
  trim(before: number): void { const i = this.before(before); if (i > 0) this.list.splice(0, i); }

  /** A copy of part of it, which shows every moment from `from` to `to` that this one does. */
  slice(from: number, to: number): Track { const k = new Track(this.rate), last = this.before(to); k.list = this.list.slice(Math.max(0, this.before(from)), last + (this.list[last]?.t === to ? 1 : 2)); return k; }

  /** Index of the last sample at or before a time, or -1. */
  private before(t: number): number { let lo = 0, hi = this.list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.list[m].t <= t) lo = m + 1; else hi = m; } return lo - 1; }
  /** The aircraft at a time, or null when that is outside what was recorded. */
  at(t: number): Pose | null {
    const i = this.before(t), a = this.list[i], b = this.list[i + 1]; if (!a || (!b && t > a.t)) return null;
    if (!b || (!a.alive && b.alive) || dist(a.pos, b.pos) > JUMP) return a; // Up to the moment it is shot down it keeps flying
    const turret = a.turret && b.turret && { yaw: a.turret.yaw + (((b.turret.yaw - a.turret.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * ((t - a.t) / (b.t - a.t)), pitch: lerp(a.turret.pitch, b.turret.pitch, (t - a.t) / (b.t - a.t)) };
    const d = b.t - a.t, k = (t - a.t) / d, k2 = k * k, k3 = k2 * k, along = (o: 'x' | 'y' | 'z') => (2 * k3 - 3 * k2 + 1) * a.pos[o] + (k3 - 2 * k2 + k) * d * a.vel[o] + (3 * k2 - 2 * k3) * b.pos[o] + (k3 - k2) * d * b.vel[o];
    const mix = (key: 'engine' | 'gear' | 'vtol' | 'g' | 'health' | 'stealth') => lerp(a[key], b[key], k);
    return { ...a, pos: v3(along('x'), along('y'), along('z')), vel: v3(lerp(a.vel.x, b.vel.x, k), lerp(a.vel.y, b.vel.y, k), lerp(a.vel.z, b.vel.z, k)), rot: slerp(a.rot, b.rot, k), engine: mix('engine'), gear: mix('gear'), vtol: mix('vtol'), g: mix('g'), health: mix('health'), stealth: mix('stealth'), ...(turret ? { turret } : {}) };
  }

  /** For keeping it somewhere. A minute and a half at 10 samples a second is about 37 KB. */
  pack(): Uint8Array {
    const v = new DataView(new ArrayBuffer(2 + this.list.length * BYTES)); let o = 0; const i16 = (x: number) => { v.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(x)))); o += 2; }, f32 = (x: number) => { v.setFloat32(o, x); o += 4; }, u8 = (x: number) => { v.setUint8(o++, Math.max(0, Math.min(255, Math.round(x)))); };
    u8(VERSION); u8(this.rate);
    for (const s of this.list) {
      f32(s.t); f32(s.pos.x); f32(s.pos.y); f32(s.pos.z); i16(s.vel.x * VEL); i16(s.vel.y * VEL); i16(s.vel.z * VEL); i16(s.rot.x * QUAT); i16(s.rot.y * QUAT); i16(s.rot.z * QUAT); i16(s.rot.w * QUAT); u8(s.engine * 127.5); u8(s.gear * 255); u8(s.vtol * 255); u8((s.alive ? 1 : 0) | (s.firing ? 2 : 0) | (s.protected ? 4 : 0) | (s.hook ? 8 : 0) | (s.turret ? 16 : 0));
      i16(s.g * 100); u8(s.health * 255); u8(s.stealth * 255); u8(s.mode | (s.wire << 4)); u8(((s.turret?.yaw ?? 0) / Math.PI) * 127 + 128); u8(((s.turret?.pitch ?? 0) / Math.PI) * 254 + 128);
    }
    return new Uint8Array(v.buffer);
  }
  /** Null if these are not the bytes of a track. */
  static unpack(b: Uint8Array): Track | null {
    if (b.length < 2 || b[0] !== VERSION || !b[1] || (b.length - 2) % BYTES) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), track = new Track(b[1]); let o = 2; const i16 = () => { const x = v.getInt16(o); o += 2; return x; }, f32 = () => { const x = v.getFloat32(o); o += 4; return x; }, u8 = () => v.getUint8(o++), xyz = (f: () => number, k: number) => v3(f() / k, f() / k, f() / k);
    while (o < b.length) {
      const t = f32(), pos = xyz(f32, 1), vel = xyz(i16, VEL), rot = { x: i16() / QUAT, y: i16() / QUAT, z: i16() / QUAT, w: i16() / QUAT }, engine = u8() / 127.5, gear = u8() / 255, vtol = u8() / 255, f = u8(), g = i16() / 100, health = u8() / 255, stealth = u8() / 255, m = u8(), turret = { yaw: ((u8() - 128) / 127) * Math.PI, pitch: ((u8() - 128) / 254) * Math.PI };
      if (![t, pos.x, pos.y, pos.z].every(Number.isFinite) || (track.size && t <= track.end)) return null; track.list.push({ t, pos, vel, rot, alive: !!(f & 1), firing: !!(f & 2), protected: !!(f & 4), hook: !!(f & 8), engine, gear, vtol, g, health, stealth, mode: (m & 15) as Mode, wire: m >> 4, ...(f & 16 ? { turret } : {}) });
    }
    return track;
  }
}
