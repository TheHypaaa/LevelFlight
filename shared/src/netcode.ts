/** Browser-side netcode: predicts your own jet, and smooths everyone else's. */
import type { BoardingSnap } from './boarding.ts';
import { DT, copyFlight, newFlightState, stepFlight } from './flight.ts';
import { TORPEDO } from './combat.ts';
import { JETS, type JetSpec } from './jets.ts';
import { type Vec3, clamp, dist, lerp, lerp3, norm, slerp, v3 } from './math.ts';
import { SNAPSHOT_EVERY, quantizeInput } from './protocol.ts';
import type { MissileSnap, PlayerInput, SelfState, Snapshot } from './world.ts';

export class Predictor {
  readonly state = newFlightState();
  private pending: { seq: number; input: PlayerInput }[] = [];
  private seq = 0;
  private alive = false;
  /** The jet as it was loaded for this flight. */
  spec: JetSpec = JETS.falcon;
  /** Leftover difference after a correction. Faded out instead of snapping. */
  offset: Vec3 = v3();
  /** The tick of the match that `state` has reached, and what has to be set up before the jet is flown through one, such as the sea. */
  tick = 0; before: (tick: number) => void = () => {};
  /** Size of the last correction in metres, for the network readout. */
  lastError = 0;

  /** Run one tick locally. Returns the sequence number and input to send. */
  predict(input: PlayerInput): { seq: number; input: PlayerInput } {
    const p = { seq: ++this.seq, input: quantizeInput(input) };
    this.pending.push(p); if (this.pending.length > 240) this.pending.shift();
    this.fly(p.input);
    const k = Math.exp(-DT * 9);
    this.offset = v3(this.offset.x * k, this.offset.y * k, this.offset.z * k);
    return p;
  }
  private fly(input: PlayerInput): void { this.before(++this.tick); if (this.alive) stepFlight(this.state, input, this.spec, DT); }
  /** Take the server's word, as of a tick of the match, then replay every input it has not seen yet. */
  reconcile(self: SelfState, tick = 0): void {
    const before = { ...this.state.pos }, was = this.alive;
    this.pending = this.pending.filter((p) => p.seq > self.ack);
    copyFlight(this.state, self.flight); this.alive = self.alive;
    this.tick = tick; if (!self.alive) { this.tick += this.pending.length; this.offset = v3(); return; }
    for (const p of this.pending) this.fly(p.input);
    this.lastError = dist(before, this.state.pos);
    // Respawns and big jumps snap; small ones are hidden.
    if (!was || this.lastError > 60) this.offset = v3();
    else {
      const a = this.state.pos;
      this.offset = v3(this.offset.x + before.x - a.x, this.offset.y + before.y - a.y, this.offset.z + before.z - a.z);
    }
  }
  get waiting(): number { return this.pending.length; }
}

/** Holds recent snapshots and samples the world slightly in the past, so motion stays smooth. */
export class Interpolator {
  private buf: Snapshot[] = [];
  private clock = -1;
  /** Ticks behind the newest snapshot that the view aims for. Grows on jittery connections. */
  delay = SNAPSHOT_EVERY * 2.5;
  private jitter = 0; private lastArrival = -1;

  push(s: Snapshot, nowMs: number): void {
    const last = this.buf.at(-1);
    if (last && s.tick <= last.tick) return;
    if (last && this.lastArrival >= 0) {
      const late = Math.abs(((nowMs - this.lastArrival) / 1000) * 60 - (s.tick - last.tick));
      this.jitter = lerp(this.jitter, Math.min(late, 20), 0.08);
      this.delay = clamp(SNAPSHOT_EVERY * 2 + this.jitter * 2.2, 4, 16);
    }
    this.lastArrival = nowMs;
    this.buf.push(s); if (this.buf.length > 40) this.buf.shift();
    if (this.clock < 0) this.clock = s.tick - this.delay;
  }
  /** Advance the view clock by real time and return the blended world. */
  sample(dtSeconds: number): Snapshot | null {
    const newest = this.buf.at(-1); if (!newest) return null;
    this.clock += dtSeconds * 60;
    const want = newest.tick - this.delay, err = want - this.clock;
    if (Math.abs(err) > 30) this.clock = want; else this.clock += err * Math.min(1, dtSeconds * 1.5);
    let i = this.buf.length - 1;
    while (i > 0 && this.buf[i].tick > this.clock) i--;
    const a = this.buf[i], b = this.buf[i + 1];
    if (!b) return extrapolate(a, clamp((this.clock - a.tick) / 60, 0, 0.25));
    return blend(a, b, clamp((this.clock - a.tick) / (b.tick - a.tick), 0, 1));
  }
  get latest(): Snapshot | undefined { return this.buf.at(-1); }
  get viewTick(): number { return this.clock; }
}

export function blend(a: Snapshot, b: Snapshot, t: number): Snapshot {
  const q = a.race, r = b.race;
  return {
    ...b, at: lerp(a.at ?? a.tick, b.at ?? b.tick, t),
    ...(q && r && r.clock > q.clock ? { race: { ...r, clock: lerp(q.clock, r.clock, t) } } : {}), // Keeps the clock in step with where the jets are drawn
    ...(a.boarding && b.boarding ? { boarding: between(a.boarding, b.boarding, t) } : {}),
    jets: b.jets.map((j) => {
      const p = a.jets.find((o) => o.id === j.id);
      if (!p || !p.alive || !j.alive || dist(p.pos, j.pos) > 200) return t < 1 && p && p.alive !== j.alive ? p : j;
      return { ...j, pos: lerp3(p.pos, j.pos, t), vel: lerp3(p.vel, j.vel, t), rot: slerp(p.rot, j.rot, t), engine: lerp(p.engine, j.engine, t), g: lerp(p.g, j.g, t), gear: lerp(p.gear, j.gear, t), vtol: lerp(p.vtol, j.vtol, t), ...(j.turret && p.turret ? { turret: { yaw: lerp(p.turret.yaw, j.turret.yaw, t), pitch: lerp(p.turret.pitch, j.turret.pitch, t) } } : {}) };
    }),
    ...(a.sites && b.sites ? { sites: b.sites.map((s, i) => ({ ...s, soldiers: s.soldiers.map((o) => { const p = a.sites![i]?.soldiers.find((q) => q.id === o.id); return p && p.team === o.team ? { ...o, pos: lerp3(p.pos, o.pos, t) } : o; }) })) } : {}),
    ...(a.subs && b.subs ? { subs: b.subs.map((s, i) => { const p = a.subs![i]; return !p || dist(p.pos, s.pos) > 60 ? s : { ...s, pos: lerp3(p.pos, s.pos, t), pitch: lerp(p.pitch, s.pitch, t) }; }) } : {}),
    missiles: b.missiles.map((m) => {
      const p = a.missiles.find((o) => o.id === m.id);
      return p ? { ...m, pos: lerp3(p.pos, m.pos, t), dir: norm(lerp3(p.dir, m.dir, t)) } : m;
    }),
  };
}
function between(a: BoardingSnap, b: BoardingSnap, t: number): BoardingSnap {
  const turn = (p: number, q: number) => p + Math.atan2(Math.sin(q - p), Math.cos(q - p)) * t, p = a.foot, f = b.foot;
  return { ...b, soldiers: b.soldiers.map((s) => { const o = a.soldiers.find((x) => x.id === s.id); return o ? { ...s, pos: lerp3(o.pos, s.pos, t), heading: turn(o.heading, s.heading), pitch: lerp(o.pitch, s.pitch, t), crouch: lerp(o.crouch, s.crouch, t) } : s; }), foot: p && f ? { ...f, eye: lerp3(p.eye, f.eye, t), aim: lerp(p.aim, f.aim, t) } : f };
}
function extrapolate(a: Snapshot, s: number): Snapshot {
  if (s <= 0) return a;
  const move = (p: Vec3, v: Vec3, k: number) => v3(p.x + v.x * k, p.y + v.y * k, p.z + v.z * k);
  return {
    ...a, at: a.tick + s * 60, jets: a.jets.map((j) => ({ ...j, pos: move(j.pos, j.vel, s) })),
    missiles: a.missiles.map((m: MissileSnap) => ({ ...m, pos: move(m.pos, m.dir, (m.type === TORPEDO ? 40 : 750) * s) })),
  };
}
