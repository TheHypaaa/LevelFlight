/**
 * Scorestreaks: points that a pilot earns in one life, and the support they bring.
 *
 * The points are the ones in `AWARDS`, so the numbers on the screen add up. What a pilot's support does to the enemy does
 * not count, or it would keep earning itself.
 */
import { SWARM, isAttackDrone, isCca, launchSwarm } from './drones.ts';
import type { GameMode } from './escort.ts';
import { GROUND_ATTACK, GROUND_SITES, isGround } from './groundwar.ts';
import { JETS, takesSeat } from './jets.ts';
import { ASSIST_DAMAGE, AWARDS } from './progress.ts';
import { SHIPS, SHIP_ID } from './ships.ts';
import { isSub, subTeam } from './submarines.ts';
import { launchStrike } from './strike.ts';
import type { GameEvent, Jet, World } from './world.ts';

export type Support = 'ccas' | 'swarm' | 'strike';
/** The ladder, from the bottom up. After the last rung it starts again. CCAs come by themselves, the others when they are called. */
export const LADDER: { at: number; what: Support; name: string }[] = [
  { at: 300, what: 'ccas', name: 'CCAs' }, { at: 500, what: 'swarm', name: 'Drones' }, { at: 800, what: 'strike', name: 'B-21' },
];
/** How many CCAs come at a time. */
const WINGMEN = 2;
/** The rungs of a mode. A race has no weapons, and in bomber escort there is a B-21 already. */
export const ladder = (mode: GameMode) => (mode === 'race' ? [] : mode === 'escort' ? LADDER.slice(0, 2) : LADDER);
/** The rung that a streak is on its way to. */
export const nextRung = (mode: GameMode, points: number) => ladder(mode).find((r) => r.at > points);

/** Adds up what happened since the last step. `hurt` holds, for each aircraft, who has damaged it and how much. */
export function stepStreaks(w: World, events: GameEvent[], hurt: Map<number, Map<number, number>>, random: () => number): void {
  if (w.phase !== 'live' || w.training || w.race) return;
  for (const e of events) {
    if (e.t === 'spawn') hurt.delete(e.id);
    else if (e.t === 'hit') {
      if (e.victim < SHIP_ID) { const h = hurt.get(e.victim) ?? new Map<number, number>(); h.set(e.by, (h.get(e.by) ?? 0) + e.damage); hurt.set(e.victim, h); }
      else if (isGround(e.victim)) earn(w, e.by, e.damage * AWARDS.groundDamage, GROUND_SITES.find((s) => s.id === e.victim)?.team);
      else earn(w, e.by, e.damage * AWARDS.shipDamage, isSub(e.victim) ? subTeam(e.victim) : SHIPS.find((s) => s.id === e.victim)?.team);
    } else if (e.t === 'razed') { const s = GROUND_SITES.find((o) => o.id === e.id); if (s) earn(w, e.by, AWARDS.razed * GROUND_ATTACK.targets[s.kind].points, s.team); }
    else if (e.t === 'site') for (const id of e.by) earn(w, id, AWARDS.site); else if (e.t === 'soldier') earn(w, e.by, AWARDS.soldier, e.team);
    else if (e.t === 'sunk' && isSub(e.id)) earn(w, e.by, AWARDS.sub, subTeam(e.id));
    else if (e.t === 'sunk') { const s = SHIPS.find((o) => o.id === e.id); if (s) earn(w, e.by, s.kind === 'carrier' ? AWARDS.carrier : AWARDS.destroyer, s.team); }
    else if (e.t === 'kill') {
      const v = w.jets.get(e.victim), h = hurt.get(e.victim); hurt.delete(e.victim); if (!v) continue;
      v.streak = 0; earn(w, e.killer, isCca(v) ? AWARDS.cca : isAttackDrone(v) ? AWARDS.drone : JETS[v.type].bomber ? AWARDS.bomber : JETS[v.type].radarPlane ? AWARDS.radarPlane : AWARDS.kill, v.team);
      if (!JETS[v.type].uncrewed && h) for (const [by, damage] of h) if (by !== e.killer && damage >= ASSIST_DAMAGE) earn(w, by, AWARDS.assist, v.team);
    }
  }
  // Computer pilots call at once. People choose the moment.
  for (const j of w.jets.values()) { const c = j.input.call || (!!j.bot && !j.away && j.calls.length > 0); if (c && !j.prev.call && j.alive && j.flown) call(w, j, random); j.prev.call = j.input.call; }
}
function earn(w: World, id: number, points: number, from?: Jet['team']): void {
  const j = w.jets.get(id); if (!j?.alive || !takesSeat(j) || j.team === from || w.rules.streaks === false) return;
  const rungs = ladder(w.mode), was = j.streak, top = rungs.at(-1)?.at ?? Infinity; j.streak += points;
  for (const r of rungs) if (was < r.at && j.streak >= r.at) grant(w, j, r.what); if (j.streak >= top) j.streak = Math.min(j.streak - top, rungs[0].at - 1);
}
function grant(w: World, j: Jet, what: Support): void {
  if (what === 'ccas') { w.callCcas(j, WINGMEN); return; }
  if (!j.calls.includes(what)) j.calls.push(what); w.events.push({ t: 'earned', id: j.id, what });
}
/** Sends the last thing earned. It goes for what the pilot has picked. */
function call(w: World, j: Jet, random: () => number): void {
  const what = j.calls.pop(); if (!what) return; const target = what === 'strike' ? launchStrike(w, j, random) : launchSwarm(w, j, SWARM.size, random);
  w.events.push({ t: 'called', id: j.id, what, target });
}
