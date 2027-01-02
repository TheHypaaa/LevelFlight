/** Compact binary messages between browser and server. */
import { type MissileType, WEAPONS } from './combat.ts';
import { COURSE_IDS } from './courses.ts';
import type { EscortState, RoundState } from './escort.ts';
import type { Team } from './map.ts';
import type { Order } from './drones.ts';
import { clamp } from './math.ts';
import { SITE_PLACES, TROOPER, type MissileSiteSnap } from './sites.ts';
import type { Support } from './streak.ts';
import { type JetSnap, type MissileSnap, type PlayerInput, type SelfState, type Snapshot } from './world.ts';
import { type Mode, newFlightState } from './flight.ts';

export const MSG = { input: 'i', snapshot: 's', events: 'e', roster: 'r', type: 't', ping: 'p', welcome: 'w' } as const;
/** Snapshots go out every this many ticks (60 / 2 = 30 per second). */
export const SNAPSHOT_EVERY = 2;
export const ROOM = 'match';

class Writer {
  private view: DataView; private o = 0;
  constructor(size: number) { this.view = new DataView(new ArrayBuffer(size)); }
  u8(v: number) { this.view.setUint8(this.o, v); this.o += 1; }
  u16(v: number) { this.view.setUint16(this.o, v); this.o += 2; }
  i16(v: number) { this.view.setInt16(this.o, clamp(Math.round(v), -32767, 32767)); this.o += 2; }
  u32(v: number) { this.view.setUint32(this.o, v); this.o += 4; }
  f32(v: number) { this.view.setFloat32(this.o, v); this.o += 4; }
  unit(v: number) { this.u8(Math.round(clamp(v, 0, 1) * 255)); }
  done(): Uint8Array { return new Uint8Array(this.view.buffer, 0, this.o); }
}
class Reader {
  private view: DataView; private o = 0;
  constructor(b: Uint8Array) { this.view = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.view.getUint8(this.o++); }
  u16() { const v = this.view.getUint16(this.o); this.o += 2; return v; }
  i16() { const v = this.view.getInt16(this.o); this.o += 2; return v; }
  u32() { const v = this.view.getUint32(this.o); this.o += 4; return v; }
  f32() { const v = this.view.getFloat32(this.o); this.o += 4; return v; }
  unit() { return this.u8() / 255; }
  get left() { return this.view.byteLength - this.o; }
}

// Positions stay as floats because 0.3 m steps would show; everything else is packed.
const STATES: RoundState[] = ['flying', 'struck', 'lost'];
/** Support that waits to be called, two bits each with the newest in the lowest. */
const CALLS: Support[] = ['swarm', 'strike'];
const readCalls = (n: number): Support[] => { const out: Support[] = []; for (; n; n >>= 2) out.unshift(CALLS[(n & 3) - 1]); return out; };
const TURN = Math.PI * 2;
const VEL = 40, QUAT = 32767, DIR = 32767;

export function encodeSnapshot(s: Snapshot, self: SelfState | null): Uint8Array {
  const w = new Writer(256 + (s.ships?.length ?? 0) * 6 + (s.subs?.length ?? 0) * 32 + (s.ground?.length ?? 0) + (s.sites ?? []).reduce((n, o) => n + 6 + o.soldiers.length * 10, 1) + (s.race?.racers.length ?? 0) * 23 + s.jets.length * 43 + s.missiles.length * 28);
  w.u32(s.tick); w.f32(s.timeLeft); w.u8(s.phase === 'live' ? 0 : 1); w.u16(s.score[0]); w.u16(s.score[1]);
  const e = s.escort; w.u8(e ? 1 | (e.team << 1) | (e.round << 2) | (STATES.indexOf(e.state) << 3) | (e.route << 5) : 0); if (e) { w.u8(e.bomber); w.u16(e.progress * 65535); }
  w.u8(s.ships?.length ?? 0); for (const h of s.ships ?? []) { w.u16(Math.ceil(clamp(h.health, 0, 1) * 65535)); w.f32(h.sunkFor); }
  w.u8(s.subs?.length ?? 0);
  for (const b of s.subs ?? []) { w.f32(b.pos.x); w.f32(b.pos.y); w.f32(b.pos.z); w.i16(Math.atan2(Math.sin(b.heading), Math.cos(b.heading)) * 10000); w.i16(b.pitch * 10000); w.u8(Math.ceil(clamp(b.health, 0, 1) * 255)); w.u8((b.found ? 1 : 0) | (b.datum ? 2 : 0)); w.f32(b.sunkFor); if (b.datum) { w.i16(b.datum.x); w.i16(b.datum.z); w.u16(b.datum.r); } }
  w.u8(s.ground?.length ?? 0); for (const h of s.ground ?? []) w.u8(Math.ceil(clamp(h, 0, 1) * 255));
  // A soldier's place is packed as centimetres from the middle of the site.
  w.u8(s.sites?.length ?? 0); (s.sites ?? []).forEach((o, i) => {
    const at = SITE_PLACES[i].pos; w.u8((o.owner === null ? 0 : o.owner + 1) | ((o.by === null ? 0 : o.by + 1) << 2)); w.unit(o.progress); w.u8(Math.ceil(clamp(o.reload, 0, 120) * 2)); w.u8(o.soldiers.length);
    for (const p of o.soldiers) { w.u8(p.id); w.u8(p.team | (p.firing ? 2 : 0) | (p.down >= 0 ? 4 : 0) | (p.speed > 0 ? 8 : 0) | (Math.round(p.crouch * 15) << 4)); w.i16((p.pos.x - at.x) * 100); w.i16((p.pos.z - at.z) * 100); w.u8(Math.round(((p.heading % TURN + TURN) % TURN) / TURN * 255)); w.u8(p.down >= 0 ? Math.round(clamp(p.down, 0, 25) * 10) : Math.round(p.pitch * 60) + 128); }
  });
  const q = s.race; w.u8(q ? 1 | (q.held ? 2 : 0) | (q.trial ? 4 : 0) | (COURSE_IDS.indexOf(q.course) << 3) : 0);
  if (q) { w.f32(q.clock); w.u8(q.racers.length); for (const r of q.racers) { w.u8(r.id); w.u16((r.passed << 1) | (r.clean ? 1 : 0)); w.f32(r.s); w.u8(Math.min(255, Math.ceil(r.out * 16))); w.f32(r.lapFrom); w.f32(r.best); w.f32(r.finish); } }
  w.u8(s.jets.length);
  for (const j of s.jets) {
    w.u8(j.id);
    w.u8((j.alive ? 1 : 0) | (j.firing ? 2 : 0) | (j.hook ? 4 : 0) | (j.protected ? 8 : 0) | (j.turret ? 16 : 0) | (j.fuelling ? 32 : 0) | (j.dipping ? 64 : 0));
    w.f32(j.pos.x); w.f32(j.pos.y); w.f32(j.pos.z);
    w.i16(j.vel.x * VEL); w.i16(j.vel.y * VEL); w.i16(j.vel.z * VEL);
    w.i16(j.rot.x * QUAT); w.i16(j.rot.y * QUAT); w.i16(j.rot.z * QUAT); w.i16(j.rot.w * QUAT);
    w.unit(j.engine / 2); w.i16(j.g * 100); w.unit(j.health); w.u8(j.mode | (j.wire << 4)); w.unit(j.gear); w.unit(j.vtol); w.unit(j.stealth);
    if (j.turret) { w.u8(Math.round((j.turret.yaw / Math.PI) * 127) + 128); w.u8(Math.round((j.turret.pitch / Math.PI) * 254) + 128); }
  }
  w.u8(Math.min(255, s.missiles.length));
  for (const m of s.missiles.slice(0, 255)) {
    w.u16(m.id); w.u8(m.type); w.u8(m.owner); w.u8(m.target);
    w.f32(m.pos.x); w.f32(m.pos.y); w.f32(m.pos.z); w.i16(m.dir.x * DIR); w.i16(m.dir.y * DIR); w.i16(m.dir.z * DIR);
  }
  if (self) {
    const f = self.flight;
    w.u8(self.id); w.u32(self.ack);
    w.u8((self.alive ? 1 : 0) | (self.jammed ? 2 : 0) | (self.repairing ? 4 : 0) | (f.hook ? 8 : 0) | (self.hunted ? 16 : 0)); w.u8(f.mode | (f.wire << 4));
    for (const v of [f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.vel.z, f.rot.x, f.rot.y, f.rot.z, f.rot.w, f.rates.x, f.rates.y, f.rates.z, f.engine, f.gear, f.vtol, f.g, f.aoa, f.fuel, f.boost, f.draft]) w.f32(v);
    for (const k of WEAPONS) { w.u8(self.ammo[k]); w.unit(self.reload[k]); }
    w.u8(self.flares); w.unit(self.flareReload); w.unit(self.gunHeat); w.u8(self.lockTarget); w.unit(self.lock);
    w.f32(self.respawnIn); w.f32(self.outFor); w.unit(self.boom); w.u16(self.streak); w.u8(self.calls.reduce((n, c) => n * 4 + 1 + CALLS.indexOf(c), 0)); w.u8(self.troops);
  }
  return w.done();
}

export function decodeSnapshot(b: Uint8Array): { snap: Snapshot; self: SelfState | null } {
  const r = new Reader(b);
  const snap: Snapshot = { tick: r.u32(), timeLeft: r.f32(), phase: r.u8() ? 'ended' : 'live', score: [r.u16(), r.u16()], jets: [], missiles: [] };
  const e = r.u8(); if (e) snap.escort = { team: ((e >> 1) & 1) as Team, round: (e >> 2) & 1, state: STATES[(e >> 3) & 3], route: e >> 5, bomber: r.u8(), progress: r.u16() / 65535 } satisfies EscortState;
  const n = r.u8(); if (n) snap.ships = Array.from({ length: n }, () => ({ health: r.u16() / 65535, sunkFor: r.f32() }));
  const u = r.u8(); if (u) snap.subs = Array.from({ length: u }, () => { const pos = { x: r.f32(), y: r.f32(), z: r.f32() }, heading = r.i16() / 10000, pitch = r.i16() / 10000, health = r.unit(), fl = r.u8(), sunkFor = r.f32(); return { pos, heading, pitch, health, found: !!(fl & 1), sunkFor, datum: fl & 2 ? { x: r.i16(), z: r.i16(), r: r.u16() } : null }; });
  const g = r.u8(); if (g) snap.ground = Array.from({ length: g }, () => r.unit());
  const sites = r.u8(); if (sites) snap.sites = Array.from({ length: sites }, (_, i): MissileSiteSnap => {
    const at = SITE_PLACES[i].pos, f = r.u8(), side = (n: number) => (n ? ((n - 1) as Team) : null), o: MissileSiteSnap = { owner: side(f & 3), by: side(f >> 2), progress: r.unit(), reload: r.u8() / 2, soldiers: [] };
    for (let n = r.u8(); n > 0; n--) { const id = r.u8(), b = r.u8(), x = r.i16() / 100, z = r.i16() / 100, heading = (r.u8() / 255) * TURN, last = r.u8(); o.soldiers.push({ id, team: (b & 1) as Team, firing: !!(b & 2), pos: { x: at.x + x, y: at.y, z: at.z + z }, heading, speed: b & 8 ? TROOPER.run : 0, crouch: (b >> 4) / 15, pitch: b & 4 ? 0 : (last - 128) / 60, down: b & 4 ? last / 10 : -1 }); }
    return o;
  });
  const q = r.u8(); if (q) { snap.race = { course: COURSE_IDS[q >> 3], held: !!(q & 2), ...(q & 4 ? { trial: true } : {}), clock: r.f32(), racers: [] }; for (let n = r.u8(); n > 0; n--) { const id = r.u8(), p = r.u16(); snap.race.racers.push({ id, passed: p >> 1, clean: !!(p & 1), s: r.f32(), out: r.u8() / 16, lapFrom: r.f32(), best: r.f32(), finish: r.f32() }); } }
  for (let n = r.u8(); n > 0; n--) {
    const id = r.u8(), fl = r.u8();
    const j: JetSnap = {
      id, alive: !!(fl & 1), firing: !!(fl & 2), hook: !!(fl & 4), protected: !!(fl & 8),
      pos: { x: r.f32(), y: r.f32(), z: r.f32() }, vel: { x: r.i16() / VEL, y: r.i16() / VEL, z: r.i16() / VEL },
      rot: { x: r.i16() / QUAT, y: r.i16() / QUAT, z: r.i16() / QUAT, w: r.i16() / QUAT },
      engine: r.unit() * 2, g: r.i16() / 100, health: r.unit(), mode: 0, wire: 0, gear: 0, vtol: 0, stealth: 0,
    };
    const m = r.u8(); j.mode = (m & 15) as Mode; j.wire = m >> 4; j.gear = r.unit(); j.vtol = r.unit(); j.stealth = r.unit();
    if (fl & 16) j.turret = { yaw: ((r.u8() - 128) / 127) * Math.PI, pitch: ((r.u8() - 128) / 254) * Math.PI };
    if (fl & 32) j.fuelling = true; if (fl & 64) j.dipping = true;
    snap.jets.push(j);
  }
  for (let n = r.u8(); n > 0; n--) {
    const m: MissileSnap = {
      id: r.u16(), type: r.u8() as MissileType, owner: r.u8(), target: r.u8(),
      pos: { x: r.f32(), y: r.f32(), z: r.f32() }, dir: { x: r.i16() / DIR, y: r.i16() / DIR, z: r.i16() / DIR },
    };
    snap.missiles.push(m);
  }
  if (r.left < 10) return { snap, self: null };
  const id = r.u8(), ack = r.u32(), fl = r.u8(), m = r.u8(), f = newFlightState();
  f.hook = !!(fl & 8); f.mode = (m & 15) as Mode; f.wire = m >> 4;
  f.pos = { x: r.f32(), y: r.f32(), z: r.f32() }; f.vel = { x: r.f32(), y: r.f32(), z: r.f32() };
  f.rot = { x: r.f32(), y: r.f32(), z: r.f32(), w: r.f32() }; f.rates = { x: r.f32(), y: r.f32(), z: r.f32() };
  f.engine = r.f32(); f.gear = r.f32(); f.vtol = r.f32(); f.g = r.f32(); f.aoa = r.f32(); f.fuel = r.f32(); f.boost = r.f32(); f.draft = r.f32();
  const arms = { ammo: [] as number[], reload: [] as number[] }; for (const k of WEAPONS) { arms.ammo[k] = r.u8(); arms.reload[k] = r.unit(); }
  const self: SelfState = {
    id, ack, flight: f, alive: !!(fl & 1), jammed: !!(fl & 2), repairing: !!(fl & 4), hunted: !!(fl & 16),
    ...arms, flares: r.u8(), flareReload: r.unit(), gunHeat: r.unit(),
    lockTarget: r.u8(), lock: r.unit(), respawnIn: r.f32(), outFor: r.f32(), boom: r.unit(), streak: r.u16(), calls: readCalls(r.u8()), troops: r.u8(),
  };
  return { snap, self };
}

/** A run of consecutive inputs, oldest first. `seq` belongs to the first one. */
export function encodeInputs(seq: number, viewDelay: number, inputs: PlayerInput[]): Uint8Array {
  const w = new Writer(8 + inputs.length * 15);
  w.u32(seq); w.u8(clamp(Math.round(viewDelay), 0, 255)); w.u8(inputs.length);
  for (const i of inputs) {
    w.i16(i.pitch * 32767); w.i16(i.roll * 32767); w.i16(i.yaw * 32767); w.unit(i.throttle); w.i16(i.tilt * 32767);
    w.u16((i.burner ? 1 : 0) | (i.brake ? 2 : 0) | (i.gun ? 4 : 0) | (i.missile ? 8 : 0) | (i.flare ? 16 : 0) | (i.weapon << 10) | (i.gear ? 64 : 0) | (i.hook ? 128 : 0) | (i.launch ? 256 : 0) | (i.hover ? 512 : 0) | (i.order << 13) | (i.call ? 32768 : 0));
    w.u8(i.target); w.u8(i.orderTarget);
  }
  return w.done();
}
export function decodeInputs(b: Uint8Array): { seq: number; viewDelay: number; inputs: PlayerInput[] } {
  const r = new Reader(b), seq = r.u32(), viewDelay = r.u8(), inputs: PlayerInput[] = [];
  for (let n = r.u8(); n > 0; n--) {
    const pitch = r.i16() / 32767, roll = r.i16() / 32767, yaw = r.i16() / 32767, throttle = r.unit(), tilt = r.i16() / 32767, f = r.u16(), target = r.u8(), orderTarget = r.u8();
    inputs.push({ pitch, roll, yaw, throttle, tilt, burner: !!(f & 1), brake: !!(f & 2), gun: !!(f & 4), missile: !!(f & 8), flare: !!(f & 16), weapon: Math.min(WEAPONS.length - 1, (f >> 10) & 7) as MissileType, gear: !!(f & 64), hook: !!(f & 128), launch: !!(f & 256), hover: !!(f & 512), call: !!(f & 32768), target, order: ((f >> 13) & 3) as Order, orderTarget });
  }
  return { seq, viewDelay, inputs };
}
/** The same rounding the wire applies, so the browser predicts with exactly what the server receives. */
export const quantizeInput = (i: PlayerInput): PlayerInput => decodeInputs(encodeInputs(0, 0, [i])).inputs[0];
