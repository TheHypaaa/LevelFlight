/**
 * The radar plane. Each team has one, circling high over its own side. Its radar reaches over most of the map, and everyone
 * on its team sees what it finds, until somebody shoots it down. Everybody knows where both of them are, since they can be
 * heard sending from anywhere.
 */
import { newBotMind } from './bots.ts';
import { MODE } from './flight.ts';
import type { Team } from './map.ts';
import { dist, scale, v3 } from './math.ts';
import { isStriker } from './pilots.ts';
import { type TankerTrack, clearOfHills, tankerPose } from './tanker.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** First id of the radar planes, after the tankers and below the ships. */
export const RADAR_PLANE_ID = 195;
export const RADAR_PLANE = {
  /** Metres per second along its track, and the usual height in metres, above that of the tankers. */
  speed: 130, height: 2600,
  /** What shooting one down is worth in a dogfight. */
  points: 2,
  /** Seconds a new one is left alone by the computer's pilots, so that it is of some use. */
  grace: 45,
  /** Enemies this close to it are a danger, in metres. */
  near: 4200,
};

/** Modes that have them. A race has no enemies, and in bomber escort there is a bomber to look after already. */
export const hasRadarPlanes = (w: World): boolean => w.rules.radarPlanes ?? ((w.mode === 'dogfight' || w.mode === 'carriers' || w.mode === 'ground') && w.teamSize > 0 && !w.training && !w.mission);

/** An oval over a team's own side, clear of every hill and, in a storm, of the clouds. */
export function radarTrack(w: World, team: Team): TankerTrack {
  const t: TankerTrack = { middle: v3(team === 0 ? -4700 : 4700, Math.max(RADAR_PLANE.height, w.weather.deck ? w.weather.deck[1] + 600 : 0), 0), heading: team === 0 ? 0 : Math.PI, leg: 5000, radius: 2500 };
  return clearOfHills(w.terrain, t);
}
/** Where a radar plane flies, and the match time at which it came. */
export interface RadarRun { track: TankerTrack; since: number }
export const addRadarPlane = (w: World, team: Team): Jet => w.addJet('Radar plane', 'sentry', team, newBotMind(() => 0.5), undefined, undefined, RADAR_PLANE_ID);
/** A new one begins on the leg that is further from the enemy, where every track starts. */
export function startRadarPlane(w: World, j: Jet): void {
  w.radarPlanes.set(j.id, { track: w.radarPlanes.get(j.id)?.track ?? radarTrack(w, j.team), since: w.time }); moveRadarPlane(w, j); j.flown = true;
  w.events.push({ t: 'spawn', id: j.id, from: 'airfield' });
}
/** One tick along the track. */
export function moveRadarPlane(w: World, j: Jet): void {
  const r = w.radarPlanes.get(j.id); if (!r) return; const p = tankerPose(r.track, (w.time - r.since) * RADAR_PLANE.speed, RADAR_PLANE.speed);
  Object.assign(j.flight, { pos: p.pos, rot: p.rot, vel: scale(p.dir, RADAR_PLANE.speed), mode: MODE.air, gear: 0, engine: 0.6, g: 1 });
}
/** The radar plane of a team, while it is in the air. */
export function radarPlaneOf(w: World, team: Team): Jet | undefined { for (const id of w.radarPlanes.keys()) { const j = w.jets.get(id); if (j?.alive && j.team === team) return j; } return undefined; }

/**
 * Changes how much a computer pilot wants a target, for the sake of the radar planes. `cost` is what its job says, lower is
 * better. On each team one of those who hunt jets goes for the enemy's, and another stays ready to drive enemies off its own.
 * `hunter` is false for those with other work: attacking ships and bases, or covering a leader.
 */
export function weighRadarPlanes(w: World, j: Jet, t: Jet, cost: number, hunter: boolean): number {
  if (!w.radarPlanes.size) return cost;
  if (t.spec.radarPlane) {
    const ours = w.jets.get(j.bot!.lead); if (ours?.alive && ours.input.target === t.id) return cost; // Helping the leader with it
    const up = w.time - (w.radarPlanes.get(t.id)?.since ?? 0); return hunter && up > RADAR_PLANE.grace && turnOf(w, j) === 0 ? Math.min(cost * 0.45, 2600) : Infinity;
  }
  const own = radarPlaneOf(w, j.team); if (!own || !hunter) return cost;
  const after = t.input.target === own.id, near = dist(t.flight.pos, own.flight.pos); if (!after && near > RADAR_PLANE.near) return cost;
  return cost - (after ? 1100 : 300) * (turnOf(w, j) === 1 ? 2.2 : 1);
}
/** Place among the team's pilots who hunt jets and have no leader, aces last: 0 goes for the enemy's radar plane and 1 guards their own. */
function turnOf(w: World, j: Jet): number {
  return w.team(j.team).filter((o) => o.bot && o.bot.lead === NO_TARGET && !isStriker(w, o)).sort((a, b) => Number(!!a.bot!.ace) - Number(!!b.bot!.ace) || a.id - b.id).indexOf(j);
}
