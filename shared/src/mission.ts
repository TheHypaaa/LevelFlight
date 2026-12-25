/**
 * Runs one mission of the campaign inside a match. The match itself knows nothing about stories: it hands every tick to
 * `Mission`, which puts aircraft into the air, checks the objectives, counts the stars and decides how it ends.
 *
 * What happens in each mission is in `campaign.ts`. Nothing here belongs to one player or one browser: every person in the
 * match works on the same objectives and shares the spare jets, so that a server could run a mission for several people.
 */
import { newBotMind } from './bots.ts';
import { MISSIONS, type MissionId, type MissionSpec } from './campaign.ts';
import { type CourseId, courseOn, locate } from './courses.ts';
import { footing } from './deck.ts';
import { DT, MODE } from './flight.ts';
import type { JetId } from './jets.ts';
import { type PresetId, preset } from './loadouts.ts';
import { CARRIERS } from './map.ts';
import { type Vec3, add, clamp, dist, forward, norm, scale, v3 } from './math.ts';
import { ACES, type AceId, type Difficulty } from './pilots.ts';
import { BATTERY_ID, RACE } from './race.ts';
import { STORY, type StoryId } from './story.ts';
import { type GameEvent, type Jet, NO_TARGET, type World } from './world.ts';

/** Jets for everyone together. The mission is over with the last one. */
export const missionJets = (d: Difficulty = 'normal'): number => (d === 'easy' ? 5 : 3);
/** Seconds from the last objective, or from failing, to the end. */
const LINGER = { won: 7, lost: 4.5 };
/** What the chosen difficulty adds to the skill of every enemy. */
const LEVELS: Record<Difficulty, number> = { easy: -0.25, normal: 0, hard: 0.2, elite: 0.4 };
/** Seconds that a wreck stays in the match. */
const WRECK = 9;
/** Missions stay this far inside the map, in metres from the middle. */
const EDGE = 6700;

/** One objective. They come one after the other. */
export interface Stage {
  /** What to do, in a few words, and how. */
  goal: string; hint?: string;
  /** Name of the group of enemies that this is about, for the marker. */
  group?: string;
  enter?(m: Mission): void;
  tick?(m: Mission): void;
  done(m: Mission): boolean;
  /** How much of it is done, and how much there is. */
  count?(m: Mission): [number, number];
  /** Where to go. Without it, the nearest of `group` that is far away. */
  marker?(m: Mission): Vec3 | null;
  /** A ring to fly through. */
  ring?(m: Mission): { at: Vec3; dir: Vec3; size: number } | null;
}
/** A goal that earns a star. One to `keep` holds from the start until something breaks it, any other has to be reached. */
export interface Bonus { text: string; keep?: boolean; met(m: Mission): boolean }

/** How to put aircraft into a mission. */
export interface Arrival {
  jet: JetId; at: Vec3; /** What it flies toward. Without it, the nearest person. */ to?: Vec3;
  /** 0 to 1, before the difficulty. */
  skill?: number; loadout?: PresetId; name?: string;
  /** Goes for ships and ground targets, or only for jets. Without it, the usual choice. */
  role?: 'strike' | 'hunt';
  ace?: AceId; /** How many times the usual health it has. */ tough?: number;
  /** 0 for a friend. */
  team?: 0 | 1;
}
export type BonusState = 'open' | 'done' | 'gone';
/** What everybody sees of the mission. */
export interface MissionSnap {
  id: MissionId; stage: number; stages: number; goal: string; hint: string; count: [number, number] | null;
  /** Seconds since the start, and jets left, the one being flown included. */
  time: number; jets: number;
  marker: Vec3 | null; ring: { at: Vec3; dir: Vec3; size: number } | null;
  /** The ace being fought, and something to protect. Health is 0 to 1. */
  boss: { id: number; name: string; health: number } | null; ward: { name: string; health: number } | null;
  /** A course to stay inside, and how close its launchers are to firing, 0 to 1. */
  course: CourseId | null; alarm: number;
  state: 'flying' | 'won' | 'lost'; /** Why it failed. */ why: string; bonus: BonusState[];
}

export class Mission {
  readonly id: MissionId; readonly spec: MissionSpec; readonly world: World; readonly random: () => number;
  state: MissionSnap['state'] = 'flying'; why = ''; time = 0;
  /** What has happened so far, for objectives and stars. */
  readonly tally = { losses: 0, kills: 0, wingmenLost: 0, razed: 0, sunk: 0, alarms: 0, /** Most taken from a tanker in one go. */ fuel: 0, /** Stopped on the carrier's deck. */ deck: false, /** Weapon that finished each ace, if a person did it. */ aces: {} as Partial<Record<AceId, string>> };
  /** 0 to 1: how close the launchers of a course are to firing. */
  alarm = 0; course: CourseId | null = null;
  /** The ace being fought, and what has to be protected. */
  boss: { id: number; name: string } | null = null; ward: { name: string; health(): number } | null = null;
  private readonly stages: Stage[]; private at = 0; private since = 0; private begun = false; private over = 0;
  private groups = new Map<string, number[]>(); private lines: { id: StoryId; at: number }[] = []; private told = new Set<string>(); private wrecks = new Map<number, number>();
  private next: { pos: Vec3; heading: number; speed: number } | null = null; private fell = new Map<number, Vec3>(); private along = 0;

  constructor(world: World, id: MissionId, random: () => number) { this.world = world; this.id = id; this.spec = MISSIONS[id]; this.random = random; this.stages = this.spec.stages(); }

  // --- For the missions -------------------------------------------------------
  /** Jets to begin with. */
  get jets(): number { return missionJets(this.world.rules.difficulty); }
  /** Everybody who plays. */
  get people(): Jet[] { return [...this.world.jets.values()].filter((j) => !j.bot || j.away); }
  /** One of them, in the air if possible. Things happen around this pilot. */
  get lead(): Jet { const all = this.people; return all.find((j) => j.alive) ?? all[0]; }
  get stage(): Stage { return this.stages[this.at]; }
  /** Seconds since the current objective began. */
  get stageTime(): number { return this.time - this.since; }
  /** Those of a group that are still flying. */
  living(group: string): Jet[] { return (this.groups.get(group) ?? []).flatMap((id) => { const j = this.world.jets.get(id); return j?.alive ? [j] : []; }); }
  size(group: string): number { return this.groups.get(group)?.length ?? 0; }
  /** Whether a person is within `r` metres of a place. */
  near(at: Vec3, r: number): boolean { return this.people.some((j) => j.alive && dist(j.flight.pos, at) < r); }
  /** Says a line on the radio after `wait` seconds. Every line comes only once. */
  say(id: StoryId, wait = 0): void { if (this.told.has(id)) return; this.told.add(id); this.lines.push({ id, at: this.time + wait }); }
  /** Do something once. */
  once(key: string, act: () => void): void { if (!this.told.has(`#${key}`)) { this.told.add(`#${key}`); act(); } }
  /** A place `away` metres from the pilot, `turn` radians to the right of where they are going, clear of hills and inside the map. */
  around(away: number, turn: number, above = 200): Vec3 {
    const s = this.lead.flight, f = forward(s.rot), way = Math.atan2(f.x, f.z); let best = v3(), cost = Infinity;
    for (const k of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
      const x = s.pos.x + Math.sin(way + turn + k) * away, z = s.pos.z + Math.cos(way + turn + k) * away, out = Math.max(0, Math.abs(x) - EDGE) + Math.max(0, Math.abs(z) - EDGE), c = out * 10 + Math.abs(k) * 300;
      if (c < cost) { cost = c; best = v3(clamp(x, -EDGE, EDGE), 0, clamp(z, -EDGE, EDGE)); }
    }
    return this.above(best, Math.max(400, s.pos.y + above));
  }
  /** The same place at this height, or higher where the ground asks for it. */
  above(p: Vec3, height: number): Vec3 { return v3(p.x, Math.max(height, this.world.terrain.cover(p.x, p.z) + 320), p.z); }
  /** Bring an aircraft in, already flying. */
  bring(group: string, a: Arrival): Jet {
    const w = this.world, mind = newBotMind(this.random), foe = a.team !== 0, ace = a.ace && ACES[a.ace], to = a.to ?? this.lead.flight.pos;
    mind.cast = { skill: foe ? clamp((a.skill ?? 0.4) + LEVELS[w.rules.difficulty ?? 'normal'], 0, 1) : a.skill ?? 0.7, ...(a.role ? { role: a.role } : {}) };
    if (a.ace) { mind.ace = a.ace; mind.style = ace!.style; }
    if (!foe) { mind.lead = this.lead.id; }
    this.next = { pos: a.at, heading: Math.atan2(to.x - a.at.x, to.z - a.at.z), speed: 235 };
    const j = w.addJet(a.name ?? ace?.name ?? NAMES[Math.floor(this.random() * NAMES.length)], a.jet, foe ? 1 : 0, mind, preset(a.jet, a.loadout ?? 'air'), { paint: a.ace ? COLOURS[a.ace] : '', upgrades: {} });
    if (a.tough) { j.spec = { ...j.spec, health: Math.round(j.spec.health * a.tough), flares: j.spec.flares + 3 }; j.health = j.spec.health; j.flares = j.spec.flares; }
    this.join(group, j); return j;
  }
  /** Several of the same kind, side by side. */
  wave(group: string, jets: JetId[], a: Omit<Arrival, 'jet'>): Jet[] {
    const to = a.to ?? this.lead.flight.pos, way = norm(v3(to.x - a.at.x, 0, to.z - a.at.z));
    return jets.map((jet, i) => { const side = (i - (jets.length - 1) / 2) * 260; return this.bring(group, { ...a, jet, at: this.above(v3(a.at.x + way.z * side, 0, a.at.z - way.x * side), a.at.y + i * 40) }); });
  }
  /** Count something that is in the match already as one of a group. */
  join(group: string, j: Jet): void { this.groups.set(group, [...(this.groups.get(group) ?? []), j.id]); }
  /** Mako and Juno. */
  wingmen(loadout: PresetId = 'air'): void {
    const s = this.lead.flight, f = forward(s.rot), up = s.mode === MODE.air ? 30 : 500;
    for (const [i, name] of ['Mako', 'Juno'].entries()) { const k = i ? 1 : -1; this.bring('wing', { jet: i ? 'eagle' : 'falcon', name, team: 0, loadout, at: v3(s.pos.x + f.z * k * 130 - f.x * 140, s.pos.y + up, s.pos.z - f.x * k * 130 - f.z * 140), to: add(s.pos, scale(f, 4000)) }); }
    this.world.rosterDirty = true;
  }
  /** Fight an ace, who takes several times the usual damage and does not go home for repairs. */
  duel(ace: AceId, at: Vec3, a: { tough: number; skill?: number }): Jet { const j = this.bring(ace, { jet: ACES[ace].jet, ace, at, tough: a.tough, skill: a.skill ?? 0.72 }); this.boss = { id: j.id, name: j.name }; return j; }
  /** Health of the ace being fought, 0 to 1. */
  get bossHealth(): number { const j = this.boss && this.world.jets.get(this.boss.id); return j?.alive ? j.health / j.spec.health : 0; }

  // --- For the match ----------------------------------------------------------
  /** Puts a jet where it starts. People begin where the mission does, and later come back not far from where they fell. */
  place(j: Jet): void {
    const w = this.world; let at = this.next; this.next = null;
    if (!at) {
      const start = this.spec.start, lost = this.fell.get(j.id);
      if (lost) { // A little back toward home, high enough to look around
        const c = CARRIERS[0], back = norm(v3(c.x - lost.x, 0, c.z - lost.z)), p = this.above(v3(clamp(lost.x + back.x * 2600, -EDGE, EDGE), 0, clamp(lost.z + back.z * 2600, -EDGE, EDGE)), 950), goal = this.marker() ?? lost;
        at = { pos: p, heading: Math.atan2(goal.x - p.x, goal.z - p.z), speed: 240 };
        if (this.course) { const c2 = courseOn(w.terrain, this.course), q = c2.points[Math.floor((this.along / c2.length) * c2.points.length) % c2.points.length]; at = { pos: v3(q.x, q.low + 80, q.z), heading: Math.atan2(q.tx, q.tz), speed: 230 }; }
      } else if (start === 'catapult') { w.stage(j, 'catapult'); w.events.push({ t: 'spawn', id: j.id, from: 'carrier' }); return; }
      else at = { pos: v3(start.x + (j.id % 5) * 60, start.y, start.z), heading: start.heading, speed: 235 };
      w.events.push({ t: 'spawn', id: j.id, from: 'gate' });
    }
    const fuel = j.flight.fuel; w.airborne(j, at.pos, at.heading, at.speed); j.flight.engine = 0.8; j.flight.fuel = fuel < 0 ? fuel : this.begun ? 0.7 : this.spec.fuel ?? 1; j.flown = true;
    if (j.bot) j.protectUntil = 0;
  }

  /** Once per tick. `news` is what has happened since the last one. */
  step(news: GameEvent[]): void {
    const w = this.world; if (!this.people.length || w.phase !== 'live') return;
    if (!this.begun) { this.begun = true; this.spec.begin?.(this); this.stage.enter?.(this); }
    this.time += DT; for (const e of news) this.note(e);
    for (const [id, at] of this.wrecks) if (this.time - at > WRECK) { if (w.jets.get(id)?.alive === false) w.removeJet(id); this.wrecks.delete(id); }
    this.lines = this.lines.filter((l) => { if (l.at > this.time) return true; if (!this.silenced(l.id)) w.events.push({ t: 'story', line: l.id }); return false; });
    if (this.state !== 'flying') { this.finish(); return; }
    this.herd(); this.lift(); if (this.course) this.watch(this.course);
    const s = this.stage; s.tick?.(this); this.spec.tick?.(this);
    const why = this.tally.losses >= this.jets ? 'You are out of jets' : this.spec.lose?.(this) ?? '';
    if (why) { this.why = why; this.end('lost'); } else if (s.done(this)) this.advance();
  }
  /** Wingmen who have been shot down say nothing more. */
  private silenced(line: StoryId): boolean { const i = ['mako', 'juno'].indexOf(STORY[line][0]), id = this.groups.get('wing')?.[i]; return id !== undefined && !this.world.jets.get(id)?.alive; }
  private advance(): void {
    this.at++; this.since = this.time; if (this.at < this.stages.length) { this.world.events.push({ t: 'stage', n: this.at }); this.stage.enter?.(this); return; }
    this.at--; this.spec.end?.(this); this.end('won');
  }
  private end(state: 'won' | 'lost'): void {
    this.state = state; this.over = 0; if (state === 'lost') this.lines = []; this.world.events.push({ t: 'mission', won: state === 'won' });
  }
  private finish(): void {
    const w = this.world; for (const j of this.people) j.protectUntil = Infinity;
    // Wait for the last words, but not for ever.
    if ((this.over += DT) < LINGER[this.state as 'won' | 'lost'] || (this.lines.length && this.over < 15)) return;
    w.phase = 'ended'; w.events.push({ t: 'match', phase: 'ended' });
  }
  private note(e: GameEvent): void {
    const w = this.world, t = this.tally, person = (id: number) => { const j = w.jets.get(id); return !!j && (!j.bot || j.away); };
    if (e.t === 'kill') {
      const v = w.jets.get(e.victim); if (!v) return;
      if (person(v.id)) { if (this.state === 'flying') t.losses++; this.fell.set(v.id, { ...v.flight.pos }); return; }
      if (!v.bot?.cast) return; this.wrecks.set(v.id, this.time); if (v.team === 0) { if (this.groups.get('wing')?.includes(v.id)) t.wingmenLost++; return; }
      if (person(e.killer)) { t.kills++; if (v.bot.ace) t.aces[v.bot.ace] = e.weapon; }
    } else if (e.t === 'razed') { if (person(e.by)) t.razed++; } else if (e.t === 'sunk') { if (w.ships.find((s) => s.id === e.id)?.team === 1) t.sunk++; }
    else if (e.t === 'refuelled' && person(e.id)) t.fuel = Math.max(t.fuel, e.amount);
  }
  /** Enemies who have found nobody come looking for the pilot, so that nobody has to search the whole map for the last one. */
  private herd(): void {
    const w = this.world, all = this.people.filter((j) => j.alive); if (!all.length) return;
    for (const j of w.jets.values()) {
      const m = j.bot; if (!m?.cast || m.drone || !j.alive || m.target !== NO_TARGET) continue; const s = j.flight.pos, to = all.reduce((a, b) => (dist(b.flight.pos, s) < dist(a.flight.pos, s) ? b : a)).flight, a = j.id * 2.4;
      const p = add(to.pos, v3(Math.sin(a) * 500, j.team === 0 ? 350 : 150, Math.cos(a) * 500)); m.wander = this.above(p, Math.max(500, p.y));
    }
  }
  /** An ace never flies into a hill, which would be a poor end to a duel. Close to the ground the air carries it up. */
  private lift(): void {
    const w = this.world, j = this.boss && w.jets.get(this.boss.id); if (!j?.alive) return; const s = j.flight, ahead = (t: number) => Math.max(0, w.terrain.cover(s.pos.x + s.vel.x * t, s.pos.z + s.vel.z * t)) - s.pos.y - s.vel.y * t;
    const need = Math.max(ahead(0.1) + 45, ahead(0.8) + 70, ahead(1.6) + 60); if (need <= 0) return; const up = Math.min(90, need); s.vel.y += up * 2.2 * DT; s.pos.y = Math.max(s.pos.y + up * 0.5 * DT, w.terrain.cover(s.pos.x, s.pos.z) + 8);
  }
  /** Launchers along a course fire at a pilot who shows above it for too long. */
  private watch(id: CourseId): void {
    const w = this.world, j = this.lead; if (!j?.alive) { this.alarm = 0; return; }
    const c = courseOn(w.terrain, id), at = locate(c, j.flight.pos, this.along, 900); this.along = Math.max(this.along, Math.min(at.s, this.along + 40));
    if (w.time < j.protectUntil) { this.alarm = 0; return; } const out = at.high > 0 || at.wide > 60; this.alarm = clamp(this.alarm + (out ? DT / 3 : -DT / 1.5), 0, 1);
    if (this.alarm > 0.45) this.say('canyon2'); if (this.alarm < 1) return;
    this.alarm = 0.4; this.tally.alarms++; this.say('canyon3');
    const p = j.flight.pos, from = c.batteries.map((b) => v3(b.pos.x, b.pos.y + 6, b.pos.z)).filter((b) => dist(b, p) > 300).sort((a, b) => dist(a, p) - dist(b, p))[0];
    w.launchFromGround({ id: BATTERY_ID, team: 1 }, from, j, RACE.missile);
  }
  /** Metres that the pilot has come along the course. */
  get gone(): number { return this.along; }
  /** Begin to watch a course, from `from` metres after its start line. */
  enterCourse(id: CourseId, from: number): void { this.course = id; this.along = from; this.alarm = 0; }
  leaveCourse(): void { this.course = null; this.alarm = 0; }
  /** Whether a person has stopped on the ground, and where. */
  parked(): 'deck' | 'runway' | null { for (const j of this.people) if (j.alive && this.world.service(j) === 'landed') { const kind = footing(j.flight.pos)?.kind; if (kind) return kind === 'deck' ? 'deck' : 'runway'; } return null; }

  // --- Output -----------------------------------------------------------------
  /** Places reported now and then, for an ace who is hard to see. */
  private glimpse: { at: number; pos: Vec3 } | null = null;
  glimpses(id: number, every: number): Vec3 | null {
    const j = this.world.jets.get(id); if (!j?.alive) return null; if (!this.glimpse || this.time - this.glimpse.at > every) this.glimpse = { at: this.time, pos: { ...j.flight.pos } }; return this.glimpse.pos;
  }
  private marker(): Vec3 | null {
    const s = this.stage; if (this.state !== 'flying') return null; if (s.marker) return s.marker(this); const me = this.lead?.flight.pos; if (!s.group || !me) return null;
    const near = this.living(s.group).map((j) => j.flight.pos).sort((a, b) => dist(a, me) - dist(b, me))[0]; return near && dist(near, me) > 3200 ? { ...near } : null;
  }
  bonuses(): BonusState[] { return this.spec.bonus.map((b) => { const met = b.met(this); return this.state !== 'flying' ? (met && this.state === 'won' ? 'done' : 'gone') : b.keep ? (met ? 'open' : 'gone') : met ? 'done' : 'open'; }); }
  /** One star for getting through, and one for each goal on top. */
  get stars(): number { return this.state === 'won' ? 1 + this.bonuses().filter((b) => b === 'done').length : 0; }
  snapshot(): MissionSnap {
    const s = this.stage, boss = this.boss && this.bossHealth > 0 ? { ...this.boss, health: this.bossHealth } : null;
    return {
      id: this.id, stage: this.at, stages: this.stages.length, goal: s.goal, hint: s.hint ?? '', count: s.count?.(this) ?? null, time: this.time, jets: Math.max(0, this.jets - this.tally.losses),
      marker: this.begun ? this.marker() : null, ring: this.begun && this.state === 'flying' ? s.ring?.(this) ?? null : null, boss, ward: this.ward ? { name: this.ward.name, health: clamp(this.ward.health(), 0, 1) } : null,
      course: this.course, alarm: this.alarm, state: this.state, why: this.why, bonus: this.bonuses(),
    };
  }
}
const NAMES = ['Boris', 'Dagger', 'Hornet', 'Kite', 'Magpie', 'Needle', 'Otter', 'Raven', 'Sickle', 'Thorn', 'Vulture', 'Zephyr'];
/** The paint each ace is known for. */
const COLOURS: Record<AceId, string> = { reaper: 'midnight', cobra: 'tiger', comet: 'racer', wraith: 'chrome' };
