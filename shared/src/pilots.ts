/** Who the computer pilots are: how good each difficulty makes them, the named aces, and who flies as whose wingman. */
import type { BotMind } from './bots.ts';
import type { JetId } from './jets.ts';
import { ANTISHIP } from './combat.ts';
import { ORDER, isCca } from './drones.ts';
import { type Loadout, defaultLoadout, preset } from './loadouts.ts';
import type { MissionId } from './campaign.ts';
import type { CourseId } from './courses.ts';
import type { Team } from './map.ts';
import { MODE } from './flight.ts';
import { SHIP_ID } from './ships.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'elite';
export interface DifficultySpec {
  name: string; about: string;
  /** Lowest and highest skill of a normal bot, 0..1. */
  skill: [number, number];
  /** Aces on a team, and their skill. */
  aces: number; aceSkill: number;
  /** Most bots that go after the same person at once. */
  crowd: number;
}
export const DIFFICULTY: Record<Difficulty, DifficultySpec> = {
  easy: { name: 'Easy', about: 'Enemies react slowly, miss often and leave you room. No aces.', skill: [0, 0.25], aces: 0, aceSkill: 0.5, crowd: 1 },
  normal: { name: 'Normal', about: 'A fair fight, with one ace on the enemy team.', skill: [0.3, 0.7], aces: 1, aceSkill: 0.8, crowd: 2 },
  hard: { name: 'Hard', about: 'Sharp enemies who work together, led by two aces.', skill: [0.65, 0.85], aces: 2, aceSkill: 0.95, crowd: 3 },
  elite: { name: 'Elite', about: 'Three aces and a team that rarely makes mistakes.', skill: [0.9, 1], aces: 3, aceSkill: 1, crowd: 4 },
};
export const DIFFICULTIES = Object.keys(DIFFICULTY) as Difficulty[];

/** What a match can change about its bots. */
export interface MatchRules {
  difficulty?: Difficulty;
  /** Aces on each team that has them, instead of the number the difficulty gives. */
  aces?: number;
  /** How good the enemies are, in place of a difficulty. The ladder sets this. */
  level?: DifficultySpec;
  /** Names for the bots on the red team. */
  rivals?: string[];
  /** The same skill for every bot, 0..1. For tuning jets and modes. */
  skill?: number;
  /** False to leave out scorestreaks, and with them CCAs, kamikaze drones and strikes. */
  streaks?: boolean;
  /** Leave out the helicopters. For tests, and for tuning jets without them. */
  noHelicopters?: boolean;
  /** No missile sites to take in a carrier battle. */
  noSites?: boolean;
  /** Whether each team has a submarine in carrier battle. Without it there is one wherever bots fill the teams. */
  subs?: boolean;
  /** Whether jets with a person in them burn fuel. Without it they do in carrier battle and ground attack. */
  fuel?: boolean;
  /** Whether each team has a tanker. Without it there is one wherever fuel counts. */
  tankers?: boolean;
  /** Whether each team has a radar plane. Without it there is one in a dogfight, in carrier battle and in ground attack. */
  radarPlanes?: boolean;
  /** Which course to race on, in a race. */
  course?: CourseId;
  /** Fly against the clock instead, in a race. For a world with nobody else in it, on the pilot's own device. */
  trial?: boolean;
  /** Fly this mission of the campaign. It brings its own aircraft, so the teams start empty, and decides when the match is over. */
  mission?: MissionId;
}

/** How a pilot likes to fight. `steady` is everybody who is not an ace. */
export type Style = 'steady' | 'sniper' | 'brawler' | 'diver' | 'stalker';
export type AceId = 'reaper' | 'cobra' | 'comet' | 'wraith';
export interface AceSpec { name: string; style: Style; jet: JetId; /** Shown when the ace comes for you. */ warning: string }
export const ACES: Record<AceId, AceSpec> = {
  reaper: { name: 'Reaper', style: 'sniper', jet: 'felon', warning: 'Fires radar missiles from far away. Get close' },
  cobra: { name: 'Cobra', style: 'brawler', jet: 'flanker', warning: 'Deadly with the gun up close. Keep your distance' },
  comet: { name: 'Comet', style: 'diver', jet: 'eagle', warning: 'Dives from above and is gone. Turn into the attack' },
  wraith: { name: 'Wraith', style: 'stalker', jet: 'raptor', warning: 'Creeps up on you from behind, close to the ground. Look back often' },
};
export const ACE_IDS = Object.keys(ACES) as AceId[];

/** Bots that fly with each person. Where a team has a job to do, more of them are left to do it. */
const wingmenEach = (w: World, people: number): number => (w.mode === 'race' ? 0 : w.mode === 'dogfight' && people === 1 ? 2 : 1);
/** Wingmen are at least this good, so that they are some help. */
export const WINGMAN_SKILL = 0.6;

const people = (w: World, t: Team): Jet[] => w.team(t).filter((j) => !j.bot);
const isPilot = (w: World, j: Jet): boolean => !!j.bot && !j.bot.drone && w.team(j.team).includes(j);

/** The difficulty is about the enemy, so bots that only have people beside them, not against them, fly at normal. */
export function levelOf(w: World, t: Team): DifficultySpec {
  const wanted = w.rules.level ?? DIFFICULTY[w.rules.difficulty ?? 'normal']; if (w.mode === 'race') return wanted; // Everybody is a rival
  const beside = people(w, t).length > 0, against = people(w, t === 0 ? 1 : 0).length > 0;
  return beside && !against ? DIFFICULTY.normal : wanted;
}
/** Modes won by wrecking things, where part of the team has to attack them. */
const siege = (w: World): boolean => w.mode === 'carriers' || w.mode === 'ground';
/** Whether a bot attacks ships or ground targets. Three do in modes that ask for it, and the others hunt jets. Aces are always hunters, and a wingman does as its leader. */
export function isStriker(w: World, j: Jet): boolean {
  const m = j.bot; if (!siege(w) || !m || m.ace) return false; if (m.cast?.role) return m.cast.role === 'strike';
  if (m.order === ORDER.regroup) return false;
  if (isCca(j)) return m.order === ORDER.free && canStrike(j); // Covering its leader is about jets. Ordered at a target, it goes there anyway
  if (m.lead !== NO_TARGET) { const l = leadOf(w, m); return l ? l.input.target >= SHIP_ID && l.input.target < NO_TARGET : canStrike(j); }
  return w.team(j.team).filter((o) => o.bot && !o.bot.ace && o.bot.lead === NO_TARGET).indexOf(j) < 3;
}
/** Whether a jet carries anything made for ships or ground targets. */
const canStrike = (j: Jet): boolean => j.caps.some((n, i) => i >= ANTISHIP && n > 0);
/** What a bot carries: the mode's own weapons for those who attack, air combat for the rest. */
function botLoadout(w: World, j: Jet, type: JetId): Loadout {
  const l = j.bot!.lead !== NO_TARGET ? w.jets.get(j.bot!.lead) : undefined;
  if (w.mode === 'race') return defaultLoadout(type, w.mode);
  return (l ? siege(w) && canStrike(l) : isStriker(w, j)) ? defaultLoadout(type, w.mode) : preset(type, 'air');
}

/** Aces fly only against people, or for both sides when nobody is watching. */
function acesFor(w: World, t: Team): number {
  if (w.mode === 'race') return w.rules.aces ?? (t === 1 ? levelOf(w, t).aces : 0);
  if (people(w, t).length > 0) return 0;
  return w.rules.aces ?? Math.min(levelOf(w, t).aces, siege(w) ? 2 : 3);
}

/** Decides, as a bot gets a new jet, whether it is an ace this time, how good it is and what it carries. */
export function castBot(w: World, j: Jet, random: () => number): void {
  if (!isPilot(w, j)) return;
  if (j.bot!.cast) { j.bot!.skill = j.bot!.cast.skill; return; }
  const m = j.bot!, level = levelOf(w, j.team), others = [...w.jets.values()].filter((o) => o !== j && o.bot?.ace);
  const wanted = acesFor(w, j.team), have = others.filter((o) => o.team === j.team).length;
  let type = j.next?.type ?? j.type;
  if (m.ace && (m.assigned || have >= wanted)) { j.name = m.name; type = m.jet; m.ace = null; m.style = 'steady'; w.rosterDirty = true; }
  else if (!m.ace && !m.assigned && have < wanted) {
    const free = ACE_IDS.filter((a) => !others.some((o) => o.bot!.ace === a && o.team === j.team)), pick = free[Math.floor(random() * free.length)];
    if (pick) { m.name = j.name; m.jet = type; m.ace = pick; m.style = ACES[pick].style; j.name = ACES[pick].name; type = ACES[pick].jet; w.rosterDirty = true; }
  }
  if (!m.assigned) { const loadout = botLoadout(w, j, type); if (type !== j.type || loadout.join() !== j.loadout.join()) j.next = { type, loadout, fit: j.fit }; }
  m.skill = w.rules.skill ?? (m.ace ? level.aceSkill : level.skill[0] + (level.skill[1] - level.skill[0]) * m.talent);
  if (m.lead !== NO_TARGET && w.rules.skill === undefined) m.skill = Math.max(m.skill, WINGMAN_SKILL);
}

/** Gives every person their wingmen. Called whenever somebody joins or leaves. */
export function pairUp(w: World): void {
  for (const t of [0, 1] as Team[]) {
    const leads = people(w, t), bots = w.team(t).filter((j) => isPilot(w, j)).sort((a, b) => a.id - b.id), each = wingmenEach(w, leads.length);
    bots.forEach((b, i) => { b.bot!.lead = i < leads.length * each ? leads[i % leads.length].id : NO_TARGET; });
  }
  w.rosterDirty = true;
}
/** Whom a wingman covers, while they are in the air and have not sent it off on its own. */
export function leadOf(w: World, m: BotMind): Jet | null {
  const l = w.jets.get(m.lead); return l?.alive && l.flight.mode === MODE.air && m.order !== ORDER.free ? l : null;
}
