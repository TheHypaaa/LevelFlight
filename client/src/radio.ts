/**
 * The radio: what wingmen, CCAs and the carrier say, and when. One voice at a time, the urgent ones first.
 * The words are recordings made by assets/radio/build.py, and every line is also written on the screen.
 */
import {
  AGM, ANTISHIP, BOMB, type Approach, CARRIERS, type GameEvent, type Guide, HEAT, JETS, type JetSnap, MODE, SHIP_ID, ORDER, type Order, RADAR, type RosterEntry, STORY, type StoryId, VOICES, SHIPS, type Team, type Vec3, angleBetween, dist, senses, approachSpeed, dot, footing, forward, right, sub,
} from '@levelflight/shared';
import type { Sheet } from './audio.ts';
import tale from './campaignClips.json';
import plane from './radarPlaneClips.json';
import clips from './radioClips.json';
import { approachAdvice } from './procedures.ts';
import type { Frame } from './session.ts';

/** Two wingmen with a pilot, aircraft without one, the controller on the carrier or at the airfield, and the crew of the radar plane. */
export type Speaker = 'first' | 'second' | 'cca' | 'base' | 'radar';
type Clip = [start: number, length: number, text: string];
export type Line = keyof typeof clips.first | keyof typeof clips.base | keyof typeof plane.radar | keyof typeof plane.base;
/** The campaign's lines, spoken by assets/radio/campaign.py. */
const TALE = tale as unknown as Partial<Record<StoryId, Clip>>;
const CLIPS = { ...clips, radar: {} } as unknown as Record<Speaker, Partial<Record<Line, Clip[]>>>;
/** The radar plane's lines, and what the carrier says about it. */
const PLANE = plane as unknown as Partial<Record<Speaker, Partial<Record<Line, Clip[]>>>>;
export const CALLSIGN = 'Darkstar';

/** How a kind of line is treated: `rank` decides who goes first, `every` is the least time until it is said again, and after `fresh` seconds of waiting it is old news. */
interface Manner { rank: number; every: number; fresh: number }
const CALL: Manner = { rank: 1, every: 5, fresh: 1.5 };
const MANNER: Partial<Record<Line, Manner>> = {
  waveOff: { rank: 5, every: 8, fresh: 0.8 }, bolter: { rank: 5, every: 4, fresh: 1 },
  missileLeft: { rank: 4, every: 3, fresh: 0.7 }, missileRight: { rank: 4, every: 3, fresh: 0.7 }, missileBehind: { rank: 4, every: 3, fresh: 0.7 }, missileAhead: { rank: 4, every: 3, fresh: 0.7 },
  attack: { rank: 3, every: 0, fresh: 1.5 }, cover: { rank: 3, every: 0, fresh: 1.5 }, free: { rank: 3, every: 0, fresh: 1.5 }, regroup: { rank: 3, every: 0, fresh: 1.5 },
  low: { rank: 3, every: 3, fresh: 0.6 }, high: { rank: 3, every: 3, fresh: 0.6 }, left: { rank: 3, every: 3, fresh: 0.6 }, right: { rank: 3, every: 3, fresh: 0.6 }, fast: { rank: 3, every: 4, fresh: 0.6 }, slow: { rank: 3, every: 4, fresh: 0.6 }, hook: { rank: 3, every: 7, fresh: 1 },
  trap: { rank: 3, every: 5, fresh: 3 }, landed: { rank: 3, every: 5, fresh: 3 }, hard: { rank: 3, every: 5, fresh: 3 }, approach: { rank: 2, every: 40, fresh: 2 }, good: { rank: 1, every: 9, fresh: 0.6 }, launch: { rank: 2, every: 10, fresh: 3 },
  home: { rank: 2, every: 5, fresh: 3 }, down: { rank: 2, every: 0, fresh: 2 }, chasing: { rank: 2, every: 8, fresh: 1.5 }, saved: { rank: 2, every: 0, fresh: 2.5 }, praise: { rank: 2, every: 12, fresh: 2 },
  behind: { rank: 3, every: 16, fresh: 0.6 }, raided: { rank: 3, every: 18, fresh: 3 }, dark: { rank: 2, every: 0, fresh: 5 }, blinded: { rank: 2, every: 0, fresh: 5 }, station: { rank: 1, every: 20, fresh: 6 },
  ace: { rank: 2, every: 20, fresh: 3 }, drones: { rank: 2, every: 20, fresh: 5 }, raid: { rank: 2, every: 45, fresh: 3 },
};
const MISSILE_CALLS: Partial<Record<number, Line>> = { [HEAT]: 'heat', [RADAR]: 'radar', [ANTISHIP]: 'antiship', [AGM]: 'agm', [BOMB]: 'bomb' };
const ORDERS: Record<Order, Line> = { [ORDER.cover]: 'cover', [ORDER.attack]: 'attack', [ORDER.free]: 'free', [ORDER.regroup]: 'regroup' };
/** The campaign's lines wait for each other, and only warnings that save the jet go before them. */
const STORY_MANNER: Manner = { rank: 4, every: 0, fresh: 25 };
/** Seconds of quiet between two lines. */
const PAUSE = 0.3;
/** Seconds a line stays on the screen after it has been said. */
const LINGER = 0.9;

export interface Spoken { who: Speaker | 'story'; name: string; line: Line | StoryId; text: string; /** An enemy on our frequency. */ foe?: boolean }
interface Waiting extends Spoken { clip: Clip; manner: Manner; until: number; sheet?: Sheet }

/** Decides which line is on the air. Knows nothing about the game. */
export class Channel {
  /** What the screen shows. */
  caption: Spoken | null = null;
  private queue: Waiting[] = []; private airing: Waiting | null = null; private freeAt = 0; private captionUntil = 0; private last = new Map<Line, number>(); private turn = new Map<string, number>();
  private play: (start: number, length: number, sheet?: Sheet) => void;
  constructor(/** Starts part of a recording and cuts off the last one. */ play: (start: number, length: number, sheet?: Sheet) => void) { this.play = play; }
  clear(): void { this.queue = []; this.airing = this.caption = null; this.freeAt = 0; this.last.clear(); }
  say(who: Speaker, name: string, line: Line, now: number): boolean {
    const own = PLANE[who]?.[line], takes = own ?? CLIPS[who][line], manner = MANNER[line] ?? CALL; if (!takes || now - (this.last.get(line) ?? -99) < manner.every) return false;
    const key = `${who} ${line}`, n = this.turn.get(key) ?? 0; this.turn.set(key, n + 1); this.last.set(line, now); const clip = takes[n % takes.length];
    if (ANSWERS.has(line)) this.queue = this.queue.filter((w) => !ANSWERS.has(w.line)); // Only the latest order gets an answer
    this.queue.push({ who, name, line, text: clip[2], clip, manner, until: now + manner.fresh, ...(own ? { sheet: 'radarplane' as const } : {}) }); this.update(now); return true;
  }
  /** A line of the campaign. One without a recording of these words is only written on the screen. */
  tell(line: StoryId, now: number): void {
    const [voice, text] = STORY[line], clip = TALE[line], spoken = clip?.[2] === text; this.queue.push({ who: 'story', name: VOICES[voice], foe: FOES.has(voice), line, text, clip: spoken ? clip : [0, 1.2 + text.length / 15, text], manner: STORY_MANNER, until: now + STORY_MANNER.fresh, sheet: spoken ? 'campaign' : undefined }); this.update(now);
  }
  /** Once per frame. */
  update(now: number): void {
    if (this.airing && now >= this.freeAt) this.airing = null; if (this.caption && now >= this.captionUntil) this.caption = null;
    this.queue = this.queue.filter((w) => w.until >= now); if (!this.queue.length) return;
    const next = this.queue.reduce((a, b) => (b.manner.rank > a.manner.rank ? b : a)), cuts = this.airing && ((next.manner.rank >= 4 && next.manner.rank > this.airing.manner.rank) || (ANSWERS.has(next.line) && ANSWERS.has(this.airing.line)));
    if (now < this.freeAt && !cuts) return;
    this.queue.splice(this.queue.indexOf(next), 1); this.airing = next; this.caption = next; this.freeAt = now + next.clip[1] + PAUSE; this.captionUntil = now + next.clip[1] + LINGER; if (next.who !== 'story' || next.sheet) this.play(next.clip[0], next.clip[1], next.sheet); else this.play(0, 0);
  }
}
const ANSWERS = new Set<Line | StoryId>(['attack', 'cover', 'free', 'regroup']);
const FOES = new Set<string>(['reaper', 'cobra', 'comet', 'wraith']);

/** Which way a missile comes from, as seen by the pilot. */
export function missileCall(me: Pick<JetSnap, 'pos' | 'rot'>, from: Vec3): Line {
  const rel = sub(from, me.pos), ahead = angleBetween(forward(me.rot), rel); if (ahead < 0.7) return 'missileAhead'; if (ahead > 2.45) return 'missileBehind';
  // Left and right on the horizon, whichever way the jet is banked.
  const f = forward(me.rot), side = Math.hypot(f.x, f.z) > 0.2 ? f.z * rel.x - f.x * rel.z : dot(right(me.rot), rel); return side > 0 ? 'missileRight' : 'missileLeft';
}

/** How close an enemy behind has to be for the radar plane to speak up, in metres. */
const BEHIND = 1700;
/** The last stretch, where a bad approach is given up, in metres. */
const COMMIT = 480;
/** What the controller says about an approach, or nothing. */
export function landingCall(a: Approach, g: Guide, me: Pick<JetSnap, 'vel' | 'hook' | 'vtol'>, type: RosterEntry['type']): Line | null {
  const spec = JETS[type]; if (g.left <= 0 || g.left > 5200 || me.vtol > 0) return null;
  const { path, pace } = approachAdvice(g, Math.hypot(me.vel.x, me.vel.y, me.vel.z), approachSpeed(spec));
  if (g.left < COMMIT) return a.kind === 'carrier' && g.left > 120 && (g.highAngle < -0.035 || Math.abs(g.acrossAngle) > 0.09) ? 'waveOff' : null; // Too late for small corrections
  if (a.kind === 'carrier' && !spec.hovers && !me.hook && g.left < 2600) return 'hook';
  if (path === 'low') return 'low'; if (pace === 'slow') return 'slow'; if (path !== 'on') return path; if (pace === 'fast') return 'fast'; return 'good';
}

export class Radio {
  readonly channel: Channel;
  private lastCorrection = 0; private wasReady = false; private approached = false; private onDeck = false; private fallen = new Set<number>(); private looked = -99;
  constructor(play: (start: number, length: number, sheet?: Sheet) => void) { this.channel = new Channel(play); }
  clear(): void { this.channel.clear(); this.wasReady = this.approached = this.onDeck = false; this.lastCorrection = 0; this.looked = -99; this.fallen.clear(); }

  /** The pilot's wingmen who are in the air, those with a pilot first. */
  private wing(f: Frame, roster: RosterEntry[], me: number): { id: number; name: string; who: Speaker; pos: Vec3 }[] {
    const mine = roster.filter((r) => r.wing === me).sort((a, b) => a.id - b.id), crewed = mine.filter((r) => !JETS[r.type].uncrewed);
    return [...crewed, ...mine.filter((r) => JETS[r.type].uncrewed)].flatMap((r) => { const j = f.snap.jets.find((o) => o.id === r.id); return j?.alive && j.mode === MODE.air ? [{ id: r.id, name: r.name, who: voiceOf(r, crewed), pos: j.pos }] : []; });
  }
  private base(team: Team, from: 'carrier' | 'airfield'): string { return from === 'carrier' ? SHIPS.find((s) => s.team === team && s.kind === 'carrier')?.name ?? CARRIERS[team].name : 'Tower'; }

  /** The team's radar plane, while it flies. */
  private plane(f: Frame, roster: RosterEntry[], team: Team): JetSnap | undefined { return f.snap.jets.find((j) => { const r = roster.find((o) => o.id === j.id); return !!r && j.alive && r.team === team && JETS[r.type].radarPlane; }); }
  /** Warns of an enemy who is close behind and pointing at the pilot, if the radar plane can see it. */
  private watch(f: Frame, roster: RosterEntry[], me: JetSnap, team: Team, now: number): void {
    if (now - this.looked < 0.25 || me.mode !== MODE.air) return; this.looked = now; const p = this.plane(f, roster, team); if (!p) return;
    const back = f.snap.jets.some((j) => { const r = roster.find((o) => o.id === j.id), d = dist(j.pos, me.pos); return !!r && r.team !== team && j.alive && !JETS[r.type].helicopter && JETS[r.type].uncrewed !== 'drone' && d > 150 && d < BEHIND && angleBetween(forward(me.rot), sub(j.pos, me.pos)) > 2.1 && angleBetween(forward(j.rot), sub(me.pos, j.pos)) < 0.35 && senses(p.pos, j.pos, j.stealth, JETS.sentry.radarPower); });
    if (back) this.channel.say('radar', CALLSIGN, 'behind', now);
  }

  /** A wingman answers the order that has just been given. */
  answer(f: Frame, roster: RosterEntry[], me: number, order: Order, now: number): void {
    const by = this.wing(f, roster, me)[0]; if (by) this.channel.say(by.who, by.name, ORDERS[order], now);
  }

  onEvent(e: GameEvent, f: Frame, roster: RosterEntry[], me: number, now: number): void {
    const team = roster.find((r) => r.id === me)?.team ?? 0, wing = () => this.wing(f, roster, me), of = (id: number) => roster.find((r) => r.id === id && r.wing === me), by = (id: number, line: Line) => {
      const r = of(id); if (r) this.channel.say(voiceOf(r, roster.filter((o) => o.wing === me && !JETS[o.type].uncrewed).sort((a, b) => a.id - b.id)), r.name, line, now);
    };
    const warn = (from: Vec3 | undefined) => { const w = wing()[0]; if (w && from && f.me?.alive && f.me.mode === MODE.air) this.channel.say(w.who, w.name, missileCall(f.me, from), now); };
    switch (e.t) {
      case 'launch': { if (e.target === me) warn(f.snap.jets.find((j) => j.id === e.id)?.pos); const line = MISSILE_CALLS[e.weapon], r = of(e.id); if (line && r && !JETS[r.type].uncrewed) by(e.id, line); break; }
      case 'shipLaunch': if (e.target === me) warn(e.pos); break;
      case 'kill': {
        const v = roster.find((r) => r.id === e.victim); if (!v) break;
        if (JETS[v.type].radarPlane) { if (v.team === team) this.channel.say('base', this.base(team, 'carrier'), 'dark', now); else if (this.plane(f, roster, team)) this.channel.say('radar', CALLSIGN, 'blinded', now); break; }
        if (of(e.victim)) { by(e.victim, 'down'); break; } if (v.team === team) break;
        if (of(e.killer)) by(e.killer, 'kill'); else if (e.killer === me && JETS[v.type].uncrewed !== 'drone') { const w = wing().find((o) => o.who !== 'cca'); if (w) this.channel.say(w.who, w.name, 'praise', now); } break;
      }
      case 'radio': if (e.to === me) by(e.from, ({ cover: 'chasing', saved: 'saved', home: 'home' } as const)[e.line]); break;
      case 'ccas': { const w = e.lead === me && wing().find((o) => o.who === 'cca'); if (w) this.channel.say(w.who, w.name, 'cover', now); break; }
      case 'story': this.channel.tell(e.line, now); break;
      case 'ace': if (e.target === me && !f.snap.mission) this.channel.say('base', this.base(team, 'carrier'), 'ace', now); break;
      case 'called': if (e.what === 'swarm' && e.target >= SHIP_ID && roster.find((r) => r.id === e.id)?.team !== team) this.channel.say('base', this.base(team, 'carrier'), 'drones', now); break;
      case 'spawn': { const r = roster.find((o) => o.id === e.id); if (r && JETS[r.type].radarPlane && r.team === team) this.channel.say('radar', CALLSIGN, 'station', now); break; }
      case 'hit': { const v = roster.find((o) => o.id === e.victim); if (v && JETS[v.type].radarPlane && v.team === team) this.channel.say('radar', CALLSIGN, 'raided', now); const s = SHIPS.find((o) => o.id === e.victim); if (s?.kind === 'carrier' && s.team === team && e.weapon !== 'gun') this.channel.say('base', s.name, 'raid', now); break; }
      case 'trap': if (e.id === me) { this.channel.say('base', this.base(team, 'carrier'), 'trap', now); this.approached = false; } break;
      case 'touch': if (e.id === me && !e.deck && this.approached) { this.channel.say('base', 'Tower', e.sink > HARD ? 'hard' : 'landed', now); this.approached = false; } break;
    }
  }

  /** Once per frame, with the approach that the pilot is flying. */
  update(f: Frame, roster: RosterEntry[], me: number, way: { approach: Approach; guide: Guide } | null, now: number): void {
    const r = roster.find((o) => o.id === me), j = f.me;
    if (r && j?.alive && !f.snap.race) {
      this.watch(f, roster, j, r.team, now);
      const ready = j.mode === MODE.catapult && j.engine >= 0.95; if (ready && !this.wasReady) this.channel.say('base', this.base(r.team, 'carrier'), 'launch', now); this.wasReady = ready;
      if (way && way.guide.left > 0) {
        const name = this.base(r.team, way.approach.kind === 'carrier' ? 'carrier' : 'airfield'), line = landingCall(way.approach, way.guide, j, r.type);
        if (!this.approached && line) { this.approached = true; this.lastCorrection = now; this.channel.say('base', name, 'approach', now); }
        else if (line && (line === 'waveOff' || now - this.lastCorrection > 2.6) && this.channel.say('base', name, line, now)) this.lastCorrection = now;
      } else if (j.mode === MODE.air && j.gear === 0) this.approached = false;
      const pace = Math.hypot(j.vel.x, j.vel.z); if (j.mode !== MODE.air && pace < 5) this.approached = false;
      // Rolled over the deck after an approach, and no wire caught.
      const deck = j.mode === MODE.roll && this.approached && pace > 40 && footing(j.pos)?.kind === 'deck'; if (!deck && this.onDeck && j.mode === MODE.air) this.channel.say('base', this.base(r.team, 'carrier'), 'bolter', now); this.onDeck = deck;
    } else this.wasReady = this.approached = this.onDeck = false;
    this.channel.update(now);
  }
}
/** Sinking faster than this at touchdown is a hard landing, m/s. The marked glide path itself is good for 4.6, and 7 breaks the gear. */
const HARD = 5.5;
const voiceOf = (r: RosterEntry, crewed: RosterEntry[]): Speaker => (JETS[r.type].uncrewed ? 'cca' : crewed.findIndex((o) => o.id === r.id) % 2 ? 'second' : 'first');
