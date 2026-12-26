/**
 * Canyon race: ten jets, no weapons, a set number of laps. A pilot who strays from the course is shot at by missile
 * batteries. A time trial is the same course with one jet, no end, and a flying start to every attempt. This file holds the rules, how bots race, and every number that tunes the mode.
 */
import type { MissileSpec } from './combat.ts';
import { type Course, type CourseId, COURSES, COURSE_IDS, type Place, beside, courseAt, courseOn, locate } from './courses.ts';
import type { GameMode } from './escort.ts';
import { DT, GRAVITY, MODE, newFlightState, steerToward } from './flight.ts';
import { type JetId, type JetSpec, type PilotJet, isCrewed } from './jets.ts';
import { type Loadout, defaultLoadout, loadedSpec } from './loadouts.ts';
import { clamp, dot, forward, len, lookRotation, norm, scale, sub, v3 } from './math.ts';
import type { MapId, Terrain } from './terrain.ts';
import { type Upgrades, upgradedSpec } from './upgrades.ts';
import type { Jet, World } from './world.ts';

/** Everything to tune, in one place. */
export const RACE = {
  /** Seconds from the start of the run-up to "Go", and the speed of the run-up in m/s. */
  countdown: 5, rolling: 150,
  /** Rows on the grid: metres from the front row to the start line at "Go", between rows, from the middle, and above the ground. */
  grid: { line: 80, row: 55, side: 30, height: 60 },
  /** Longest wait in seconds for pilots who are still loading. */
  wait: 25,
  /** A friend who joins this many seconds into a race starts it over. Later ones take the place of a bot. */
  rejoin: 40,
  /** Longest race, and how long the others have once somebody has finished, in seconds. */
  limit: 420, chase: 35,
  /** Seconds from a crash to the next flight, how fast it begins in m/s, and seconds nothing can hurt it. */
  respawn: 2.5, relaunch: 210, protect: 3,
  /** Metres outside the limits, to the side and above, where a gate no longer counts. Closer than that, straying is for the batteries to punish. Flying past a gate by `missed` metres puts the jet back. */
  astray: { wide: 450, high: 600 }, missed: 200,
  /** Seconds outside the limits until the first missile, until the next, and until the jet is put back. */
  grace: 2.5, again: 3.5, lost: 20,
  /** Flares, the same for every jet. */
  flares: 4,
  /** Time trial: metres before the start line where an attempt begins, already at `relaunch` speed. */
  runUp: 700,
  /** Share of a jet's health that one missile takes. */
  damage: 0.45,
  missile: { key: 'radar', class: 'missile', targets: ['air'], groundDamage: 0, blast: 0, boom: 'missile', name: 'Battery missile', short: 'SAM', code: 'SAM', lockCone: 180, lockRange: 9000, lockTime: 2.5, maxSpeed: 720, accel: 420, burnTime: 4, life: 8, turnRate: 1.1, damage: 40, fuse: 15, flareChance: 0.5, reload: 3.5, shipDamage: 0, boost: 0.5 } satisfies MissileSpec,
};
/** Owner of every missile that a battery fires. */
export const BATTERY_ID = 252;
/** Where a missile leaves a launcher, above its foot. */
const MUZZLE = 5;

/** Changes to thrust, top speed and turning that make lap times even, worked out with `npm run laps`. Upgrades, weapons and stealth count for nothing in a race. */
const TRIM: Record<PilotJet, { thrust: number; topSpeed: number; maxG: number }> = {
  falcon: { thrust: 0.96, topSpeed: 0.983, maxG: 0.98 }, eagle: { thrust: 0.88, topSpeed: 0.945, maxG: 0.98 }, flanker: { thrust: 1.05, topSpeed: 1.02, maxG: 1.02 },
  raptor: { thrust: 1.02, topSpeed: 0.99, maxG: 0.98 }, felon: { thrust: 1.04, topSpeed: 1.004, maxG: 1 }, lightning: { thrust: 1.06, topSpeed: 1.037, maxG: 1.13 },
  shenyang: { thrust: 1.08, topSpeed: 1.016, maxG: 1.01 },
  widow: { thrust: 0.94, topSpeed: 0.944, maxG: 1 },
};
/** The jet as it flies in a mode. The match and the browser both ask this, so that they agree. */
export function flownSpec(mode: GameMode, type: JetId, loadout: Loadout, upgrades?: Upgrades): JetSpec {
  if (mode !== 'race' || !isCrewed(type)) return loadedSpec(type, loadout, upgradedSpec(type, upgrades));
  const s = loadedSpec(type, defaultLoadout(type, 'race')), t = TRIM[type]; return { ...s, dryThrust: s.dryThrust * t.thrust, burnerThrust: s.burnerThrust * t.thrust, topSpeed: s.topSpeed * t.topSpeed, maxG: s.maxG * t.maxG, flares: RACE.flares };
}

/** The course for a map, unless one is named that belongs there. */
export const courseFor = (map: MapId, id?: CourseId): CourseId => (id && COURSES[id].map === map ? id : COURSE_IDS.find((c) => COURSES[c].map === map)!);

/** What everybody may know about a pilot in a race. Times are in seconds since "Go". */
export interface RacerSnap {
  id: number;
  /** Gates flown through so far, over all laps. The start line is the first. */
  passed: number;
  /** Metres from the start line, counting on from lap to lap. Negative on the grid. */
  s: number;
  /** Seconds outside the limits. */
  out: number;
  /** When this lap began, the fastest lap, and when it finished. 0 for none. */
  lapFrom: number; best: number; finish: number;
  /** Nothing went wrong on this lap so far: inside the limits all the way, and not put back. */
  clean: boolean;
}
export interface RaceSnap {
  course: CourseId;
  /** Waiting for pilots to get ready. */
  held: boolean;
  /** A time trial. It has no last lap, and nobody finishes. */
  trial?: boolean;
  /** Seconds since "Go". Negative before it. */
  clock: number;
  racers: RacerSnap[];
}
interface Racer extends RacerSnap { slot: number; firedAt: number }

/** Gates in a whole race, the finish line included. */
export const gatesIn = (c: Course): number => c.gates.length * c.spec.laps + 1;
/** Gates that are still to come for a racer. */
export const gatesLeft = (c: Course, q: Pick<RaceSnap, 'trial'>, r: Pick<RacerSnap, 'passed'>): number => (q.trial ? Infinity : gatesIn(c) - r.passed);
/** The lap somebody is on, from 1. */
export const lapOf = (c: Course, passed: number): number => clamp(Math.ceil(passed / c.gates.length), 1, c.spec.laps);
/** Metres from the start line to the gate that comes after `passed` others. */
export const gateAt = (c: Course, passed: number): number => (passed * c.length) / c.gates.length;
/** Racers from first to last. */
export const standings = <T extends RacerSnap>(racers: readonly T[]): T[] => [...racers].sort((a, b) => (a.finish || Infinity) - (b.finish || Infinity) || b.passed - a.passed || b.s - a.s || a.id - b.id);

export class Race {
  readonly course: Course; readonly trial: boolean;
  held = true; clock = -RACE.countdown;
  private racers = new Map<number, Racer>(); private heldFor = 0; private random: () => number;
  constructor(terrain: Terrain, id: CourseId | undefined, random: () => number, trial = false) { this.trial = trial; this.course = courseOn(terrain, courseFor(terrain.map, id)); this.random = random; }

  /** Line everybody up again, in a new order. */
  reset(jets: Iterable<Jet>): void {
    this.after.clear();
    this.held = true; this.heldFor = 0; this.clock = -RACE.countdown; this.racers.clear();
    const ids = [...jets].map((j) => j.id); for (let i = ids.length - 1; i > 0; i--) { const k = Math.floor(this.random() * (i + 1)); [ids[i], ids[k]] = [ids[k], ids[i]]; }
    ids.forEach((id, slot) => this.enter(id, slot));
  }
  private enter(id: number, slot: number): Racer { const r: Racer = { id, slot, passed: 0, s: this.slotAt(slot), out: 0, lapFrom: 0, best: 0, finish: 0, firedAt: -99, clean: true }; this.racers.set(id, r); return r; }
  /** A pilot's race so far. Whoever takes over a seat takes over its race. */
  racer(id: number): Racer { const r = this.racers.get(id); if (r) return r; const taken = new Set([...this.racers.values()].map((o) => o.slot)); let slot = 0; while (taken.has(slot)) slot++; return this.enter(id, slot); }
  /** Time trial: back to the run-up for a new attempt, with a fresh jet. */
  again(w: World, j: Jet): void {
    if (!this.trial || !this.started) return; const r = this.racer(j.id); Object.assign(r, { passed: 0, s: -RACE.runUp, out: 0, lapFrom: 0, clean: true, firedAt: -99 }); w.missiles = w.missiles.filter((m) => m.target !== j.id); w.spawn(j);
  }
  private slotAt(slot: number): number { return -(RACE.countdown * RACE.rolling + RACE.grid.line + Math.floor(slot / 2) * RACE.grid.row); }
  get started(): boolean { return this.clock >= 0; }

  /** Where a jet begins: on the grid before "Go", at its last gate afterwards. */
  place(w: World, j: Jet): void {
    const c = this.course, r = this.racer(j.id), f = newFlightState();
    if (this.started || this.trial) {
      const s = r.passed ? gateAt(c, r.passed - 1) + 5 : this.trial ? -RACE.runUp : -RACE.grid.line, p = courseAt(c, s), side = this.trial ? 0 : (this.random() - 0.5) * 60; r.s = s; r.out = 0;
      f.pos = beside(c, s, side, p.low + RACE.grid.height + (this.trial ? 0 : this.random() * 15)); f.rot = lookRotation(v3(p.tx, 0.02, p.tz)); f.vel = scale(forward(f.rot), RACE.relaunch); f.engine = 1.6; j.protectUntil = r.finish ? Infinity : w.time + RACE.protect;
      if (!this.started) { f.vel = v3(); f.mode = MODE.grid; } // Hangs there until the pilot is ready
    } else {
      // In a straight line from the slot to the start line, so that nobody has to steer.
      const side = (r.slot % 2 ? 1 : -1) * RACE.grid.side, s = this.slotAt(r.slot), a = beside(c, s, side, courseAt(c, s).low + RACE.grid.height), b = beside(c, 0, side, courseAt(c, 0).low + RACE.grid.height), way = norm(sub(b, a)); r.s = s;
      f.pos = a; f.rot = lookRotation(way); f.vel = this.held ? v3() : scale(way, RACE.rolling); f.engine = 0.8; f.mode = MODE.grid;
    }
    j.flight = f;
  }
  where(j: Jet): Place { return locate(this.course, j.flight.pos, this.after.get(j.id) ?? this.racer(j.id).s); }
  /** Once the race is over the standings stay as they are, but the jets fly on. */
  private after = new Map<number, number>();
  follow(w: World): void { for (const j of w.jets.values()) if (j.alive) this.after.set(j.id, this.where(j).s); }

  step(w: World): void {
    const c = this.course;
    for (const id of this.racers.keys()) if (!w.jets.has(id)) this.racers.delete(id);
    if (this.held) {
      this.heldFor += DT; const waiting = [...w.jets.values()].some((j) => !j.bot && !j.input.launch);
      if (this.heldFor < 1 || (waiting && this.heldFor < RACE.wait)) return;
      this.held = false; if (this.trial) { this.clock = 0; for (const j of w.jets.values()) this.place(w, j); return; }
      for (const j of w.jets.values()) if (j.flight.mode === MODE.grid) j.flight.vel = scale(forward(j.flight.rot), RACE.rolling);
    }
    const before = this.clock; this.clock += DT;
    if (before < 0 && this.clock >= 0) {
      this.clock = 0; w.events.push({ t: 'go' });
      for (const j of w.jets.values()) {
        // Nobody at the controls: a bot takes them until somebody is.
        if (j.flight.mode === MODE.grid) j.flight.mode = MODE.air; j.protectUntil = w.time + RACE.protect; if (!j.bot && !j.input.launch) w.setAway(j.id, true);
      }
    }
    for (const j of w.jets.values()) {
      const r = this.racer(j.id); if (!j.alive) { r.out = 0; continue; }
      const at = this.where(j), was = r.s; r.s = at.s; if (!this.started || r.finish) { r.out = 0; continue; }
      const next = gateAt(c, r.passed);
      if (was < next && at.s >= next && at.wide < RACE.astray.wide && at.high < RACE.astray.high) this.pass(w, j, r, this.clock - DT * clamp((at.s - next) / Math.max(1e-6, at.s - was), 0, 1));
      else if (at.s > next + RACE.missed) { w.putBack(j, 'missed'); r.clean = false; continue; }
      if (Math.max(at.wide, at.high) > 0) { r.out += DT; r.clean = false; } else r.out = r.out > RACE.grace ? 0 : Math.max(0, r.out - DT * 2);
      if (r.out > RACE.lost) { w.putBack(j, 'strayed'); continue; }
      if (r.out >= RACE.grace && this.clock - r.firedAt >= RACE.again && w.time >= j.protectUntil) { r.firedAt = this.clock; this.fire(w, j); }
    }
  }
  /** `now` is when the jet crossed the gate, which is a little before the end of this step. */
  private pass(w: World, j: Jet, r: Racer, now: number): void {
    const c = this.course; r.passed++; const line = (r.passed - 1) % c.gates.length === 0; if (!line) return;
    if (r.passed === 1) { if (this.trial) { r.lapFrom = now; r.clean = true; } return; }
    const time = now - r.lapFrom; r.lapFrom = now; r.best = r.best ? Math.min(r.best, time) : time;
    w.events.push({ t: 'lap', id: j.id, lap: (r.passed - 1) / c.gates.length, time, clean: r.clean }); r.clean = true;
    if (this.trial || r.passed < gatesIn(c)) return;
    const first = ![...this.racers.values()].some((o) => o.finish); r.finish = now; j.protectUntil = Infinity; w.rosterDirty = true;
    w.events.push({ t: 'finished', id: j.id, place: [...this.racers.values()].filter((o) => o.finish).length, time: r.finish });
    if (first) w.timeLeft = Math.min(w.timeLeft, RACE.chase); if ([...this.racers.values()].every((o) => o.finish)) w.timeLeft = Math.min(w.timeLeft, 3);
  }
  /** The nearest battery with a clear view shoots. */
  private fire(w: World, j: Jet): void {
    const p = j.flight.pos, at = this.course.batteries.map((b) => ({ x: b.pos.x, y: b.pos.y + MUZZLE, z: b.pos.z })).map((b) => ({ b, d: Math.hypot(b.x - p.x, b.z - p.z) + (w.terrain.clear(b.x, b.y + 4, b.z, p.x, p.y, p.z) ? 0 : 3000) })).filter((o) => o.d > 250).sort((a, b) => a.d - b.d)[0];
    if (at) w.launchFromGround({ id: BATTERY_ID, team: j.team === 0 ? 1 : 0 }, at.b, j, RACE.missile);
  }
  /** Leaves the race lap a mark for the points of a clean one. */
  spoil(id: number): void { this.racer(id).clean = false; }
  snapshot(): RaceSnap { return { course: this.course.id, held: this.held, ...(this.trial ? { trial: true } : {}), clock: this.clock, racers: [...this.racers.values()].map(({ id, passed, s, out, lapFrom, best, finish, clean }) => ({ id, passed, s, out, lapFrom, best, finish, clean })) }; }
}

/** Fly the course: aim at a point some way ahead, and slow down in time for the curves. */
export function raceThink(w: World, race: Race, j: Jet): void {
  const m = j.bot!, s = j.flight, inp = j.input, c = race.course, at = race.where(j), speed = Math.max(80, len(s.vel)), time = w.time;
  Object.assign(inp, { missile: false, flare: false, gun: false, brake: false, gear: false, hook: false, hover: false, launch: false, throttle: 1, burner: true });
  // Each pilot keeps to a line of their own, which drifts a little. Weak ones wander more.
  const lane = clamp(((m.talent * 7.3 + j.id * 0.37) % 1) - 0.5, -0.5, 0.5) * 70 + Math.sin(time * 0.4 + j.id * 2) * (22 - 14 * m.skill), ahead = speed * (0.95 - 0.1 * m.skill) + 25, p = courseAt(c, at.s + ahead);
  const high = p.low + 42 + ((j.id * 5) % 9) * 6, aim = beside(c, at.s + ahead, clamp(lane, -p.half * 0.4, p.half * 0.4), high), to = sub(aim, s.pos);
  Object.assign(inp, steerToward(s, norm(v3(to.x, clamp(to.y, -ahead * 0.35, ahead * 0.45), to.z)), 1.1));
  // The fastest that each curve ahead allows, and how soon the brakes must go on for it.
  const pull = j.spec.maxG * (0.52 + 0.39 * m.skill) * GRAVITY, slows = 30 + 14 * m.skill; let most = j.spec.topSpeed * (0.8 + 0.2 * m.skill);
  for (let d = 0; d < 1100; d += 40) { const turn = Math.abs(courseAt(c, at.s + d).turn); if (turn > 1e-5) most = Math.min(most, Math.sqrt(pull / turn + 2 * slows * Math.max(0, d - speed * 0.35))); }
  if (speed > most) { inp.burner = false; inp.throttle = speed > most * 1.03 ? 0 : 0.6; inp.brake = speed > most * 1.05; }
  // Terrain dead ahead comes before everything else.
  const v = s.vel, k = 0.9, y = s.pos.y + v.y * k, floor = w.terrain.surface(s.pos.x + v.x * k, s.pos.z + v.z * k); if (y < floor + 14) Object.assign(inp, steerToward(s, norm(v3(to.x, Math.max(to.y, ahead * 0.5), to.z)), 1.2));
  const chased = w.missiles.find((o) => o.target === j.id && !o.decoy && !o.lost); if (chased && w.time > j.flareUntil && len(sub(chased.pos, s.pos)) < 900 && dot(sub(s.pos, chased.pos), chased.dir) > 0) inp.flare = m.skill > 0.2 || w.tick % 60 === 0;
}
