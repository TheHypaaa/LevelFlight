/** What the browser and the match server agree on before a match starts. */
import { GAME_MODES, type GameMode } from './escort.ts';
import { type CourseId, COURSES, COURSE_IDS } from './courses.ts';
import { DIFFICULTIES, type Difficulty } from './pilots.ts';
import { MAP_IDS, type MapId } from './terrain.ts';
import { SKY_IDS, type SkyId } from './weather.ts';

/** Everything that is chosen for a match. Add a field here and in `cleanSetup`, and it works online. */
export interface MatchSetup { mode: GameMode; map: MapId; sky: SkyId; difficulty: Difficulty; /** Which course to race on. It decides the map in a race and counts for nothing otherwise. */ course: CourseId }
/** Whether friends fly on one team or are spread over both. Bots fill the rest. */
export type Sides = 'together' | 'against';
export const SETUP_KEYS = ['mode', 'map', 'sky', 'difficulty', 'course'] as const satisfies readonly (keyof MatchSetup)[];

/** Never trust what a browser sends: anything unknown becomes the default. */
export function cleanSetup(o: Partial<Record<keyof MatchSetup, unknown>> | null | undefined): MatchSetup {
  const mode = GAME_MODES.includes(o?.mode as GameMode) ? (o!.mode as GameMode) : 'dogfight', course = COURSE_IDS.includes(o?.course as CourseId) ? (o!.course as CourseId) : 'grand';
  return {
    mode, course,
    map: mode === 'race' ? COURSES[course].map : MAP_IDS.includes(o?.map as MapId) ? (o!.map as MapId) : 'isles',
    sky: SKY_IDS.includes(o?.sky as SkyId) ? (o!.sky as SkyId) : 'day',
    difficulty: DIFFICULTIES.includes(o?.difficulty as Difficulty) ? (o!.difficulty as Difficulty) : 'normal',
  };
}

/** Match codes leave out letters and digits that look alike. */
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODE_LENGTH = 5;
/** The code in whatever someone typed or pasted, also a whole invite link. Empty if there is none. */
export function readCode(text: string): string {
  const code = (/[#&]join=([^&]*)/.exec(text)?.[1] ?? text).replace(/[\s-]/g, '').toUpperCase();
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_LETTERS.includes(c)) ? code : '';
}

/** What `/match/<code>` on the server says about a match. */
export interface MatchCard extends MatchSetup { code: string; sides: Sides; pilots: string[]; seats: number }
/** What `/health` on the server says. `build` differs when browser and server run different versions of the rules. */
export interface ServerCard { ok: true; build: string; players: number; matches: number; full: boolean }

export const ONLINE = {
  /** Seconds without input until a bot flies for a pilot. */
  away: 2,
  /** Seconds a dropped pilot's jet is kept for them. */
  hold: 90,
  /** Seconds without input until the seat is given up. */
  idle: 300,
  /** Seconds an invited match stays open with nobody in it, for whoever is still sharing the link. */
  empty: 600,
};
/** Reasons for the server to close a connection. */
export const CLOSED = { idle: 4100 } as const;
