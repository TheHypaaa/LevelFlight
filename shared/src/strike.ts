/**
 * The B-21 strike of a scorestreak: a bomber comes in high from its own side, drops a stick of bombs on what the pilot
 * had picked, and leaves. The enemy can shoot it down on the way.
 */
import { newBotMind } from './bots.ts';
import { ESCORT, targetPoint } from './escort.ts';
import { DT, MODE } from './flight.ts';
import { GROUND_BASES, GROUND_ID, blastSites, isGround, siteCentre } from './groundwar.ts';
import { type Vec3, add, addScaled, lookRotation, norm, scale, v3 } from './math.ts';
import { SHIPS, SHIP_BOXES, SHIP_ID, onShip } from './ships.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** First id of these bombers, clear of everything else in a match. */
export const STRIKE_ID = 140;
export const STRIKE = {
  speed: 175,
  /** Metres it flies to the target, and past it before it is gone. */
  run: 7000, away: 3500,
  /** Metres above the target, and at least this far above the hills on the way. */
  height: 1300, clear: 280,
  /** Of each bomb: damage to buildings and how far it reaches, and damage to a ship. */
  groundDamage: 230, blast: 70, shipDamage: 130,
  /** What bombing the enemy air base is worth in a dogfight. */
  points: 3,
};
/** What a strike bomber is up to. */
export interface Sortie { target: number; dir: Vec3; flown: number; dropped: boolean }
export interface Falling { pos: Vec3; at: number; /** From a strike: the bomber, who called it, their team, and the id of the ship below. */ by?: number; owner?: number; team?: Jet['team']; ship?: number; last?: boolean }

/** Sends a B-21 for `lead`. Returns the id of what it is going to bomb, or NO_TARGET over an air base. */
export function launchStrike(w: World, lead: Jet, random: () => number): number {
  const team = lead.team, target = pickTarget(w, lead), goal = overhead(w, team, target), home = w.carrier(team), dir = norm(v3(goal.x - home.x, 0, goal.z - home.z)), from = addScaled({ ...goal }, dir, -STRIKE.run);
  let y = goal.y + STRIKE.height; for (let d = 0; d < STRIKE.run + STRIKE.away; d += 120) y = Math.max(y, w.terrain.surface(from.x + dir.x * d, from.z + dir.z * d) + STRIKE.clear);
  const mind = newBotMind(random); mind.lead = NO_TARGET; const j = w.addJet('B-21', 'raider', team, mind, undefined, undefined, STRIKE_ID); j.owner = lead.id; j.sortie = { target, dir, flown: 0, dropped: false };
  Object.assign(j.flight, { pos: v3(from.x, y, from.z), vel: scale(dir, STRIKE.speed), rot: lookRotation(dir), mode: MODE.air, gear: 0, engine: 0.8 }); j.flown = true; j.protectUntil = 0; j.history = []; return target;
}
/** What the pilot has picked, if bombs can hurt it. Or else the enemy carrier, or the base with the most left. */
function pickTarget(w: World, lead: Jet): number {
  const t = lead.input.target, m = t >= SHIP_ID ? w.mark(t, lead.flight.pos) : null; if (m && m.team !== lead.team) return t;
  if (w.mode === 'carriers') return w.carrier(lead.team === 0 ? 1 : 0).id; if (w.mode !== 'ground') return NO_TARGET;
  const left = w.targets.filter((s) => s.team !== lead.team && s.health > 0), count = (b: number) => left.reduce((n, s) => n + (s.base === b ? s.health : 0), 0), best = GROUND_BASES.map((b) => b.index).reduce((a, b) => (count(b) > count(a) ? b : a), left[0]?.base ?? 0);
  return left.filter((s) => s.base === best).reduce((a, b) => (b.max > a.max ? b : a), left[0])?.id ?? NO_TARGET;
}
function overhead(w: World, team: Jet['team'], target: number): Vec3 {
  if (isGround(target)) return siteCentre(w.targets[target - GROUND_ID]); const s = SHIPS.find((o) => o.id === target); return s ? v3(s.x, 0, s.z) : targetPoint(team);
}

/** One tick of a strike bomber. */
export function stepStrike(w: World, j: Jet): void {
  const o = j.sortie!, s = j.flight; o.flown += STRIKE.speed * DT; addScaled(s.pos, s.vel, DT);
  if (o.flown > STRIKE.run + STRIKE.away) { w.removeJet(j.id); return; } if (o.dropped || o.flown < STRIKE.run - STRIKE.speed * ESCORT.fall * 0.9) return;
  o.dropped = true; const mid = overhead(w, j.team, o.target), ship = SHIPS.find((k) => k.id === o.target), n = ESCORT.bombs;
  const drops = Array.from({ length: n }, (_, i) => {
    const k = i / (n - 1) - 0.5, side = i % 2 ? 1 : -1, hull = ship && SHIP_BOXES[ship.kind][0], x = mid.x + o.dir.x * k * 200 + o.dir.z * side * 22, z = mid.z + o.dir.z * k * 200 - o.dir.x * side * 22;
    return { to: hull ? onShip(ship, v3(side * hull.w * 0.2, hull.h, hull.l * 0.7 * k)) : v3(x, w.terrain.surface(x, z), z), wait: i * ESCORT.gap, from: add(s.pos, add(scale(s.vel, ESCORT.gap * i), v3(0, -3, 0))) };
  });
  w.events.push({ t: 'bombs', id: j.id, fall: ESCORT.fall, drops }); drops.forEach((d, i) => w.falling.push({ pos: d.to, at: w.time + d.wait + ESCORT.fall, by: j.id, owner: j.owner, team: j.team, last: i === n - 1, ...(ship ? { ship: ship.id } : {}) }));
}
/** A bomb of a strike lands. */
export function landBomb(w: World, f: Falling, team: Jet['team']): void {
  if (w.phase !== 'live') return; blastSites(w, f.pos, STRIKE.blast, STRIKE.groundDamage, f.by!, 'strike', team, 'bomb');
  const s = f.ship === undefined ? undefined : w.ships[f.ship - SHIP_ID]; if (s) w.damageShip(s, STRIKE.shipDamage, f.by!, 'strike', f.pos);
  if (f.last && w.mode === 'dogfight') { w.score[team] += STRIKE.points; w.events.push({ t: 'struck', lead: f.owner ?? NO_TARGET, team, points: STRIKE.points }); }
}
