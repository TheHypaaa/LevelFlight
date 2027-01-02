/**
 * Air-to-air refuelling. A tanker flies a long oval at a steady speed. A pilot who holds their jet in a box below and
 * behind its tail gets the boom, and fuel for as long as they stay there.
 */
import { newBotMind } from './bots.ts';
import { DT, GRAVITY, MODE } from './flight.ts';
import type { Team } from './map.ts';
import { type Quat, type Vec3, add, clamp, dot, forward, lookRotation, norm, qAxis, qMul, rotate, scale, sub, unrotate, v3 } from './math.ts';
import type { Terrain } from './terrain.ts';
import type { Jet, World } from './world.ts';

/** First id of the tankers, after everything else that flies but the radar planes. */
export const TANKER_ID = 190;
export const TANKER = {
  /** Metres per second. Slower than any jet's base speed and well above where they stall. */
  speed: 160,
  /** Where the middle of the receiving jet belongs, in metres from the middle of the tanker: x right, y up, z forward. */
  contact: v3(0, -11, -34),
  /** Half the size of the box around that place, and how much larger it gets once the boom is in. */
  box: v3(7, 5.5, 9), hold: 1.5,
  /** Seconds in the box until the boom is in, and to fill an empty tank. */
  connect: 1.2, fill: 14,
  /** The boom lets go of a full jet, and does not come back before it has burnt this much. */
  topUp: 0.95,
};

/** A long oval: two straight legs along `heading`, joined by half circles. Turns under 2500 m are hard to follow. */
export interface TankerTrack { middle: Vec3; heading: number; /** Metres of each straight leg, and of the half circles' radius. */ leg: number; radius: number }
export interface TankerPose { pos: Vec3; rot: Quat; dir: Vec3 }

const placeOn = (t: TankerTrack, metres: number): Vec3 => {
  const bend = Math.PI * t.radius, loop = 2 * (t.leg + bend); let m = ((metres % loop) + loop) % loop, x = 0, z = 0; const half = t.leg / 2, r = t.radius, back = m >= t.leg + bend; if (back) m -= t.leg + bend;
  if (m < t.leg) { x = -r; z = m - half; } else { const a = (m - t.leg) / r; x = -r * Math.cos(a); z = half + r * Math.sin(a); }
  if (back) { x = -x; z = -z; } return add(t.middle, rotate(qAxis(v3(0, 1, 0), t.heading), v3(x, 0, z)));
};
/** Where the tanker is after so many metres. It banks into the turns, and rolls in and out of them gently. */
export function tankerPose(t: TankerTrack, metres: number, speed = TANKER.speed): TankerPose {
  const pos = placeOn(t, metres), dir = norm(sub(placeOn(t, metres + 40), placeOn(t, metres - 40))), a = sub(placeOn(t, metres), placeOn(t, metres - 260)), b = sub(placeOn(t, metres + 260), pos);
  const turn = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z), most = 260 / t.radius, bank = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) / most, -1, 1) * Math.atan(speed ** 2 / GRAVITY / t.radius);
  return { pos, dir, rot: qMul(lookRotation(dir), qAxis(v3(0, 0, 1), -bank)) };
}
/** The usual track of a team: over its own side of the map, across the way to the enemy and clear of every hill. In a storm it is `above` the clouds, in the sun. */
export function homeTrack(terrain: Terrain, team: Team, above = 0): TankerTrack {
  const side = team === 0 ? -1 : 1, t: TankerTrack = { middle: v3(side * 4300, Math.max(2100, above), 0), heading: team === 0 ? 0 : Math.PI, leg: 6000, radius: 3000 };
  return clearOfHills(terrain, t);
}
/** Raises a track until it is well above every hill on the way. */
export function clearOfHills(terrain: Terrain, t: TankerTrack): TankerTrack {
  for (let m = 0; m < 2 * (t.leg + Math.PI * t.radius); m += 100) { const p = placeOn(t, m); t.middle.y = Math.max(t.middle.y, terrain.cover(p.x, p.z) + 500); }
  return t;
}

/** Where a tanker flies, and the match time at which it was at the start of its track. */
export interface TankerRun { track: TankerTrack; since: number }
/**
 * Put a tanker into a match or mission. Without a `track` it flies the usual one. `metres` is how far along it starts.
 * One that is shot down is replaced after a while.
 */
export function addTanker(w: World, team: Team, track = homeTrack(w.terrain, team, w.weather.deck ? w.weather.deck[1] + 350 : 0), metres = 0): Jet {
  const j = w.addJet('Tanker', 'pegasus', team, newBotMind(() => 0.5), undefined, undefined, TANKER_ID); w.tankers.set(j.id, { track, since: w.time - metres / TANKER.speed }); moveTanker(w, j); return j;
}
const poseAt = (r: TankerRun, time: number): TankerPose => tankerPose(r.track, (time - r.since) * TANKER.speed);
/** One tick along the track. */
export function moveTanker(w: World, j: Jet): void {
  const r = w.tankers.get(j.id); if (!r) return; const p = poseAt(r, w.time);
  Object.assign(j.flight, { pos: p.pos, rot: p.rot, vel: scale(p.dir, TANKER.speed), mode: MODE.air, gear: 0, engine: 0.6, g: 1 }); j.flown = true;
}

/** Where the receiving jet belongs, in the world. */
export const contactPoint = (t: { pos: Vec3; rot: Quat }): Vec3 => add(t.pos, rotate(t.rot, TANKER.contact));
/** How far a jet is from there, seen from the tanker: x too far right, y too high, z too far forward. */
export const offContact = (t: { pos: Vec3; rot: Quat }, pos: Vec3): Vec3 => sub(unrotate(t.rot, sub(pos, t.pos)), TANKER.contact);
/** Whether that is inside the box. */
export function inBox(off: Vec3, connected = false): boolean {
  const k = connected ? TANKER.hold : 1, b = TANKER.box; return Math.abs(off.x) < b.x * k && Math.abs(off.y) < b.y * k && Math.abs(off.z) < b.z * k;
}

/** One tick of a jet that may be at a tanker. `j.boom` is how far in the boom is, and fuel flows at 1. */
export function stepRefuel(w: World, j: Jet): void {
  const s = j.flight; if (s.fuel < 0) return; let at = false;
  if (s.mode === MODE.air && s.gear === 0 && s.vtol === 0 && s.fuel < (j.boom > 0 ? 1 : TANKER.topUp)) for (const [id, r] of w.tankers) {
    const t = w.jets.get(id); if (!t?.alive || t.team !== j.team) continue;
    // Judged against where the pilot saw the tanker.
    const p = poseAt(r, w.time - j.viewDelay * DT); if (inBox(offContact(p, s.pos), j.boom > 0) && dot(forward(s.rot), p.dir) > 0.9) { at = true; break; }
  }
  if (at) { j.boom = Math.min(1, j.boom + DT / TANKER.connect); if (j.boom === 1) { const more = Math.min(1 - s.fuel, DT / TANKER.fill); s.fuel += more; j.taken += more; } }
  if ((!at || s.fuel >= 1) && j.boom > 0) { j.boom = 0; if (j.taken > 0) w.events.push({ t: 'refuelled', id: j.id, amount: j.taken, full: s.fuel >= 1 }); j.taken = 0; }
}
