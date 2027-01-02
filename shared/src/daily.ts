/**
 * Daily challenges: three a day, an easy one, a harder one and a hard one. They follow from the date alone, so everybody gets
 * the same ones without a server. They count in every mode, online and in the campaign, but not in the lessons.
 */
import type { GameMode } from './escort.ts';
import { JETS, type JetId } from './jets.ts';
import { dealt } from './ladder.ts';
import { rng } from './math.ts';
import type { Difficulty } from './pilots.ts';
import type { Award } from './progress.ts';
import { SHIPS } from './ships.ts';
import type { MapId } from './terrain.ts';
import type { SkyId } from './weather.ts';
import type { GameEvent, RosterEntry, WeaponName } from './world.ts';

/** Points for each of the three, and for all of them: more for every day in a row, up to a limit. */
export const DAILY = { points: [150, 250, 400], all: 200, more: 100, most: 600, /** Seconds in a match before winning it counts. */ share: 60 };
export type Tier = 0 | 1 | 2;
/** What a match is set up as, as far as a challenge cares. */
export interface Setting { mode: GameMode; map: MapId; sky: SkyId; ladder: boolean }
/** Where a challenge can be done, for starting a match from it. */
export interface Suits { mode?: GameMode; map?: MapId; sky?: SkyId; jet?: JetId; /** The easiest bots that will do. */ difficulty?: Difficulty; ladder?: boolean }

interface Moment { e: GameEvent; me: number; mine: RosterEntry; roster: RosterEntry[]; at: Setting; /** What this event was worth, by label. */ paid(label: string): boolean; /** Enemy pilots shot down since the last take-off. */ life: number }
interface Kind {
  tier: Tier; n: number[]; text(n: number): string; suits: Suits;
  /** What an event adds. */
  on?(m: Moment): number;
  /** Count the best so far instead of adding up. */
  peak?: boolean;
  /** What a won match adds. */
  win?(at: Setting): number;
}
const some = (n: number, one: string, many = `${one}s`) => (n === 1 ? (/^[aeiou]/.test(one) ? `an ${one}` : `a ${one}`) : `${n} ${many}`);
const shot = (m: Moment): boolean => m.e.t === 'kill' && m.e.killer === m.me && (m.paid('Kills') || m.paid('Bomber shot down'));
const kill = (m: Moment, ok: (m: Moment) => boolean = () => true): number => (shot(m) && ok(m) ? 1 : 0);
const with_ = (w: WeaponName) => (m: Moment) => kill(m, () => m.e.t === 'kill' && m.e.weapon === w);
const inJet = (jet: JetId, n: number[]): Kind => ({ tier: 1, n, text: (k) => `Shoot down ${some(k, 'enemy', 'enemies')} in the ${JETS[jet].name}`, suits: { mode: 'dogfight', jet }, on: (m) => kill(m, () => m.mine.type === jet) });
const wonIn = (mode: GameMode, name: string): Kind => ({ tier: 1, n: [1], text: () => `Win a ${name}`, suits: { mode }, win: (at) => (at.mode === mode ? 1 : 0) });

export const CHALLENGES = {
  kills: { tier: 0, n: [4, 5, 6], text: (n) => `Shoot down ${n} enemies`, suits: { mode: 'dogfight' }, on: (m) => kill(m) },
  heat: { tier: 0, n: [2, 3], text: (n) => `Shoot down ${n} enemies with heat seekers`, suits: { mode: 'dogfight' }, on: with_('heat') },
  radar: { tier: 0, n: [2, 3], text: (n) => `Shoot down ${n} enemies with radar missiles`, suits: { mode: 'dogfight' }, on: with_('radar') },
  trap: { tier: 0, n: [1, 2], text: (n) => `Catch a wire on the carrier${n > 1 ? ' twice' : ''}`, suits: { mode: 'dogfight' }, on: (m) => (m.paid('Carrier landings') ? 1 : 0) },
  ground: { tier: 0, n: [4, 6], text: (n) => `Destroy ${n} ground targets`, suits: { mode: 'ground' }, on: (m) => (m.paid('Ground targets') ? 1 : 0) },
  laps: { tier: 0, n: [2, 3], text: (n) => `Fly ${n} laps inside the limits in a race`, suits: { mode: 'race' }, on: (m) => (m.paid('Clean laps') ? 1 : 0) },
  assists: { tier: 0, n: [2, 3], text: (n) => `Get ${n} assists`, suits: { mode: 'dogfight' }, on: (m) => (m.paid('Assists') ? 1 : 0) },

  gun: { tier: 1, n: [2, 3], text: (n) => `Shoot down ${n} enemies with the gun`, suits: { mode: 'dogfight' }, on: with_('gun') },
  falcon: inJet('falcon', [3, 4]), flanker: inJet('flanker', [3, 4]), gripen: inJet('gripen', [3, 4]), widow: inJet('widow', [3, 4]), lightning: inJet('lightning', [3, 4]), harrier: inJet('harrier', [2, 3]),
  night: { tier: 1, n: [4, 5], text: (n) => `Shoot down ${n} enemies at night`, suits: { mode: 'dogfight', sky: 'night' }, on: (m) => kill(m, () => m.at.sky === 'night') },
  storm: { tier: 1, n: [4, 5], text: (n) => `Shoot down ${n} enemies in a storm`, suits: { mode: 'dogfight', sky: 'storm' }, on: (m) => kill(m, () => m.at.sky === 'storm') },
  city: { tier: 1, n: [4, 5], text: (n) => `Shoot down ${n} enemies over Harbour City`, suits: { mode: 'dogfight', map: 'city' }, on: (m) => kill(m, () => m.at.map === 'city') },
  escort: wonIn('escort', 'bomber escort'), carriers: wonIn('carriers', 'carrier battle'), siege: wonIn('ground', 'ground attack'),
  podium: { tier: 1, n: [1], text: () => 'Finish a race in the first three', suits: { mode: 'race' }, on: (m) => (m.e.t === 'finished' && m.e.id === m.me && m.e.place <= 3 ? 1 : 0) },
  refuel: { tier: 1, n: [1], text: () => 'Take a quarter of a tank from the tanker', suits: { mode: 'carriers' }, on: (m) => (m.paid('Refuelled in the air') ? 1 : 0) },
  rotor: { tier: 1, n: [2], text: (n) => `Shoot down ${n} enemies in a helicopter`, suits: { mode: 'dogfight', jet: 'apache' }, on: (m) => kill(m, () => !!JETS[m.mine.type].helicopter) },

  life: { tier: 2, n: [3, 4], text: (n) => `Shoot down ${n} enemies without losing your jet`, suits: { mode: 'dogfight' }, peak: true, on: (m) => (shot(m) ? m.life : 0) },
  ace: { tier: 2, n: [1, 2], text: (n) => `Shoot down ${some(n, 'enemy ace')}`, suits: { mode: 'dogfight', difficulty: 'normal' }, on: (m) => kill(m, () => m.e.t === 'kill' && !!victim(m, m.e.victim)?.ace) },
  destroyer: { tier: 2, n: [1], text: () => 'Sink a destroyer', suits: { mode: 'carriers' }, on: (m) => (m.paid('Destroyers sunk') ? 1 : 0) },
  hull: { tier: 2, n: [1000, 1500], text: (n) => `Do ${n.toLocaleString('en-US')} damage to enemy ships`, suits: { mode: 'carriers' }, on: (m) => { const e = m.e; return e.t === 'hit' && e.by === m.me && SHIPS.some((s) => s.id === e.victim && s.team !== m.mine.team) ? e.damage : 0; } },
  support: { tier: 2, n: [1], text: () => 'Earn CCAs with a scorestreak', suits: { mode: 'dogfight' }, on: (m) => (m.e.t === 'ccas' && m.e.lead === m.me ? 1 : 0) },
  wins: { tier: 2, n: [2], text: (n) => `Win ${n} matches`, suits: {}, win: () => 1 },
  ladder: { tier: 2, n: [1], text: () => 'Win a ladder match', suits: { ladder: true }, win: (at) => (at.ladder ? 1 : 0) },
  winner: { tier: 2, n: [1], text: () => 'Win a race', suits: { mode: 'race' }, on: (m) => (m.e.t === 'finished' && m.e.id === m.me && m.e.place === 1 ? 1 : 0) },
} satisfies Record<string, Kind>;
export type ChallengeId = keyof typeof CHALLENGES;
export const CHALLENGE_IDS = Object.keys(CHALLENGES) as ChallengeId[];
const kindOf = (id: ChallengeId): Kind => CHALLENGES[id];
function victim(m: Moment, id: number): RosterEntry | undefined { return m.roster.find((r) => r.id === id); }

export interface Challenge { id: ChallengeId; tier: Tier; goal: number; text: string; points: number; suits: Suits }
/** Days since 1970 on the pilot's own calendar, so that new challenges come at midnight where they are. */
export const dayOf = (d: Date): number => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
/** The challenges of a day. Each kind comes up once before any of its tier comes again. */
export function challengesOn(day: number): Challenge[] {
  return ([0, 1, 2] as Tier[]).map((tier) => {
    const id = dealt(CHALLENGE_IDS.filter((c) => kindOf(c).tier === tier), day, tier * 17 + 9), k = kindOf(id), r = rng(day * 53 + tier); r(); const goal = k.n[Math.floor(r() * k.n.length)]; return { id, tier, goal, text: k.text(goal), points: DAILY.points[tier], suits: k.suits };
  });
}
export const bonusFor = (run: number): number => Math.min(DAILY.most, DAILY.all + DAILY.more * (Math.max(1, run) - 1));

export interface Daily {
  day: number;
  /** How far each challenge of the day is. Left out at zero. */
  done: Partial<Record<ChallengeId, number>>;
  /** Days in a row with all three done, and the last of them. */
  run: number; last: number;
}
export const newDaily = (): Daily => ({ day: 0, done: {}, run: 0, last: 0 });
export function cleanDaily(v: unknown): Daily {
  const d = newDaily(); if (!v || typeof v !== 'object') return d; const o = v as Record<string, unknown>, whole = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
  d.day = whole(o.day); d.run = whole(o.run); d.last = whole(o.last); const t = (o.done && typeof o.done === 'object' ? o.done : {}) as Record<string, unknown>; for (const id of CHALLENGE_IDS) { const n = whole(t[id]); if (n) d.done[id] = n; } return d;
}
/** Turns the page to a new day. A clock that goes back a day, as on a journey west, changes nothing. */
export function turn(d: Daily, today: number): void { if (today > d.day || today < d.day - 1) { d.day = today; d.done = {}; } if (d.last > d.day) d.last = d.run = 0; }
/** Days in a row that still count: yesterday's run goes on until today is over. */
export const runNow = (d: Daily): number => (d.last >= d.day - 1 ? d.run : 0);
export const progressOf = (d: Daily, c: Challenge): number => Math.min(c.goal, d.done[c.id] ?? 0);
export const doneToday = (d: Daily): number => challengesOn(d.day).filter((c) => progressOf(d, c) >= c.goal).length;

export interface Finished { text: string; points: number; /** Set when that was the last of the three: days in a row. */ run?: number }
/** Watches one match for the challenges of the day. */
export class DailyWatch {
  private life = 0; private at: Setting; private known: { day: number; all: Challenge[] } | null = null; /** Set when any progress was made. */ changed = false;
  constructor(at: Setting) { this.at = at; }
  /** An event, and what it earned. Returns the challenges it completed. */
  on(d: Daily, e: GameEvent, me: number, roster: RosterEntry[], awards: readonly Award[]): Finished[] {
    const mine = roster.find((r) => r.id === me); if (!mine) return []; if ((e.t === 'kill' && e.victim === me) || (e.t === 'spawn' && e.id === me)) this.life = 0;
    const m: Moment = { e, me, mine, roster, at: this.at, paid: (label) => awards.some((a) => a.label === label), life: 0 }; if (shot(m)) this.life++; m.life = this.life; return this.add(d, (k) => k.on?.(m) ?? 0);
  }
  /** The pilot's team has won, after this many seconds of theirs in the match. */
  won(d: Daily, time: number): Finished[] { return time < DAILY.share ? [] : this.add(d, (k) => k.win?.(this.at) ?? 0); }
  private add(d: Daily, by: (k: Kind) => number): Finished[] {
    if (this.known?.day !== d.day) this.known = { day: d.day, all: challengesOn(d.day) }; const out: Finished[] = [], today = this.known.all;
    for (const c of today) {
      const k = kindOf(c.id), was = progressOf(d, c), n = by(k); if (n <= 0 || was >= c.goal) continue; const now = k.peak ? Math.max(was, n) : was + n; if (now === was) continue; d.done[c.id] = Math.min(now, c.goal); this.changed = true; if (now < c.goal) continue;
      out.push({ text: c.text, points: c.points }); if (today.some((o) => progressOf(d, o) < o.goal)) continue;
      d.run = d.last === d.day - 1 ? d.run + 1 : 1; d.last = d.day; out.push({ text: 'All three challenges', points: bonusFor(d.run), run: d.run });
    }
    return out;
  }
}
