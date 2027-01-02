/**
 * The ranked ladder. A pilot has a rating that goes up with wins and down with defeats, as in chess. The enemies of a ladder
 * match are as good as the pilot's rating says, so it keeps getting harder on the way up. The other pilots on the ladder are
 * flown by the computer and keep their ratings.
 */
import type { GameMode } from './escort.ts';
import { clamp, rng } from './math.ts';
import { DIFFICULTY, type Difficulty, type DifficultySpec } from './pilots.ts';
import { MAP_IDS, type MapId } from './terrain.ts';
import { SKY_IDS, type SkyId } from './weather.ts';

export const RANKED = {
  start: 1000,
  /** Most that a result can move the rating, in the first matches and after them. */
  early: 56, k: 32, settling: 5,
  /** Most that flying well or badly adds or takes away. */
  skill: 8,
  /** A win is worth at least this much, and a defeat costs at least a point. */
  least: 5,
  /** Seconds in a match after which leaving it counts as a defeat. */
  commit: 30,
};

export interface Rank { name: string; from: number; /** Points for getting there the first time. */ reward: number }
export const RANKS: readonly Rank[] = [
  { name: 'Cadet', from: 0, reward: 0 }, { name: 'Pilot', from: 900, reward: 0 }, { name: 'Flight lead', from: 1100, reward: 300 }, { name: 'Squadron lead', from: 1300, reward: 600 },
  { name: 'Ace', from: 1500, reward: 1000 }, { name: 'Top ace', from: 1700, reward: 1500 }, { name: 'Legend', from: 1900, reward: 2500 },
];
export const rankIndex = (rating: number): number => RANKS.filter((r) => rating >= r.from).length - 1;
export const rankOf = (rating: number): Rank => RANKS[Math.max(0, rankIndex(rating))];

/** Ratings at which the enemies are exactly as good as one of the difficulties. */
const STEPS: [number, Difficulty][] = [[800, 'easy'], [1100, 'normal'], [1500, 'hard'], [1900, 'elite']];
/** How good the enemies are that a pilot with this rating meets. They get no better than Elite, and no worse than Easy. */
export const foeRating = (rating: number): number => clamp(rating, STEPS[0][0], STEPS[STEPS.length - 1][0]);
export function foesAt(rating: number): DifficultySpec {
  const r = foeRating(rating), i = Math.min(STEPS.length - 2, STEPS.filter(([at]) => r >= at).length - 1), [[a, from], [b, to]] = [STEPS[i], STEPS[i + 1]], lo = DIFFICULTY[from], hi = DIFFICULTY[to], t = (r - a) / (b - a), mix = (x: number, y: number) => x + (y - x) * t;
  return { name: 'Ladder', about: '', skill: [mix(lo.skill[0], hi.skill[0]), mix(lo.skill[1], hi.skill[1])], aces: Math.round(mix(lo.aces, hi.aces)), aceSkill: mix(lo.aceSkill, hi.aceSkill), crowd: Math.round(mix(lo.crowd, hi.crowd)) };
}

/** The computer's pilots on the ladder, from the best down. None of them shares a name with the bots on the pilot's own team. */
const NAMES = ['Saint', 'Kodiak', 'Vandal', 'Sirocco', 'Banshee', 'Hex', 'Falcone', 'Mistral', 'Ember', 'Jackal', 'Frost', 'Raven', 'Dagger', 'Solo', 'Tundra', 'Cinder', 'Badger', 'Zephyr', 'Outlaw', 'Pike', 'Marlin', 'Domino', 'Rusty', 'Bishop', 'Birdie', 'Paddle', 'Waffle', 'Gizmo', 'Noodle', 'Turnip', 'Socks', 'Pickle', 'Muffin', 'Button', 'Puddle', 'Crayon'];
export interface Rival { name: string; rating: number; ace?: boolean }
export const RIVALS: readonly Rival[] = [
  { name: 'Reaper', rating: 2150, ace: true }, { name: 'Wraith', rating: 2080, ace: true }, { name: 'Comet', rating: 2020, ace: true }, { name: 'Cobra', rating: 1970, ace: true },
  ...NAMES.map((name, i) => ({ name, rating: Math.round(1925 - (i * 1185) / (NAMES.length - 1) + ((i * 7) % 11) - 5) })),
];
/** Place on the ladder, from 1. Level with somebody means above them. */
export const placeAt = (rating: number): number => 1 + RIVALS.filter((r) => r.rating > rating).length;
/** The pilots who fly against somebody with this rating: those closest to it. Aces come by themselves. */
export const opponents = (rating: number, n = 5): string[] => RIVALS.filter((r) => !r.ace).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, n).map((r) => r.name);

export type Result = 'win' | 'draw' | 'loss';
export interface Ladder {
  rating: number; best: number; won: number; drawn: number; lost: number;
  /** Decides which matches come up. */
  seed: number;
  /** The last results, newest first. */
  form: Result[];
  /** A match has been going on long enough to count. Still set when the game opens, it was never finished. */
  flying: boolean;
  /** The secret that the shared ladder knows this pilot by, or empty for somebody who has not joined it. */
  key: string;
}
export const newLadder = (): Ladder => ({ rating: RANKED.start, best: RANKED.start, won: 0, drawn: 0, lost: 0, seed: 0, form: [], flying: false, key: '' });
export const played = (l: Ladder): number => l.won + l.drawn + l.lost;
export function cleanLadder(v: unknown): Ladder {
  const l = newLadder(); if (!v || typeof v !== 'object') return l; const o = v as Record<string, unknown>, whole = (k: string, most: number, or = 0) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? Math.round(clamp(o[k] as number, 0, most)) : or);
  l.rating = whole('rating', 4000, l.rating); l.best = Math.max(l.rating, whole('best', 4000)); l.won = whole('won', 1e6); l.drawn = whole('drawn', 1e6); l.lost = whole('lost', 1e6); l.seed = whole('seed', 2 ** 31); l.flying = o.flying === true; if (typeof o.key === 'string' && /^[0-9a-f]{32}$/.test(o.key)) l.key = o.key;
  if (Array.isArray(o.form)) l.form = (o.form as unknown[]).filter((r): r is Result => r === 'win' || r === 'draw' || r === 'loss').slice(0, 5); return l;
}

/** The modes of the ladder. Each comes up once in every four matches. */
export const LADDER_MODES: readonly GameMode[] = ['dogfight', 'escort', 'carriers', 'ground'];
export interface Draw { mode: GameMode; map: MapId; sky: SkyId }
/** The pilot's next match. It stays the same until it has been flown. */
export function nextMatch(l: Ladder): Draw {
  const n = played(l), r = rng(l.seed * 31 + n * 104729 + 5); r(); return { mode: dealt(LADDER_MODES, n, l.seed), map: MAP_IDS[Math.floor(r() * MAP_IDS.length)], sky: SKY_IDS[Math.floor(r() * SKY_IDS.length)] };
}
/** Deals a list out like cards: every one of them comes up before any comes again, and never the same twice in a row. Needs at least three. */
export function dealt<T>(list: readonly T[], at: number, seed: number): T {
  const round = Math.floor(at / list.length), shuffle = (k: number) => { const r = rng(seed + k * 7919 + 1), a = [...list]; r(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, now = shuffle(round);
  // Only the first two trade places, so what the next round has to avoid stays last.
  if (round > 0 && now[0] === shuffle(round - 1)[list.length - 1]) [now[0], now[1]] = [now[1], now[0]]; return now[at % list.length];
}

/** Hangar points that a decent pilot makes in a whole match of each mode, without those for finishing and winning. */
export const PAR: Partial<Record<GameMode, number>> = { dogfight: 550, escort: 400, carriers: 700, ground: 400 };
/** How well somebody has flown, from -1 to 1. */
export const flownWell = (mode: GameMode, points: number): number => clamp(points / (PAR[mode] ?? 500) - 1, -1, 1);
/** What a result does to a rating. */
export function change(l: Ladder, result: Result, form: number): number {
  const expected = 1 / (1 + 10 ** ((foeRating(l.rating) - l.rating) / 400)), k = played(l) < RANKED.settling ? RANKED.early : RANKED.k, raw = Math.round(k * ((result === 'win' ? 1 : result === 'draw' ? 0.5 : 0) - expected) + RANKED.skill * form);
  return result === 'win' ? Math.max(RANKED.least, raw) : result === 'loss' ? Math.min(-1, raw) : raw;
}
export interface Settled { result: Result; was: number; now: number; placeWas: number; place: number; /** A rank reached for the first time, and its points. */ promoted: Rank | null; points: number }
/** Write a result down. `form` is how well the pilot flew, from -1 to 1. */
export function settle(l: Ladder, result: Result, form: number): Settled {
  const was = l.rating, top = l.best; l.rating = Math.max(0, was + change(l, result, form)); l.best = Math.max(top, l.rating); l.flying = false;
  if (result === 'win') l.won++; else if (result === 'draw') l.drawn++; else l.lost++; l.form = [result, ...l.form].slice(0, 5);
  const fresh = RANKS.slice(rankIndex(top) + 1, rankIndex(l.best) + 1); return { result, was, now: l.rating, placeWas: placeAt(was), place: placeAt(l.rating), promoted: fresh.at(-1) ?? null, points: fresh.reduce((n, r) => n + r.reward, 0) };
}
/** A match that was left counts as a defeat without a shot fired. */
export const forfeit = (l: Ladder): Settled => settle(l, 'loss', -1);
