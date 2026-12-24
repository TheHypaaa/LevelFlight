/**
 * Aircraft without a pilot.
 *
 * CCAs (collaborative combat aircraft) are small jets that fly beside a pilot and fight for them. They use the same
 * flight model and the same brain as computer pilots, and follow the orders in `PlayerInput`.
 * Attack drones are slow, fly a path of their own to something on the ground or a ship, and blow up on it.
 */
import { newBotMind } from './bots.ts';
import { AGM, HEAT, RADAR, WEAPONS } from './combat.ts';
import { LAUNCH_POINTS } from './deck.ts';
import type { GameMode } from './escort.ts';
import { DT, MODE } from './flight.ts';
import { GROUND_BASES, type GroundTarget, blastSites, damageSite, groundHit } from './groundwar.ts';
import { JETS, type PilotJet } from './jets.ts';
import type { Team } from './map.ts';
import { type Vec3, addScaled, clamp, dist, forward, len, lookRotation, norm, scale, sub, turnToward, v3 } from './math.ts';
import { WINGMAN_SKILL } from './pilots.ts';
import { SHIP_ID, shipHit } from './ships.ts';
import { AIRFIELDS } from './terrain.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** First ids of each kind, clear of the ten seats and of everything else in a match. */
export const CCA_ID = 40, DRONE_ID = 60;
/** How many ids attack drones take turns with, so that a new one is not mistaken for the last. */
const DRONE_IDS = 40;

// --- CCAs ---------------------------------------------------------------------
/**
 * What a leader wants from their wingmen, with and without a pilot: stay close and keep hunters away, go for one target,
 * fight wherever they like, or leave everything, come back beside the leader and hold their fire.
 */
export const ORDER = { cover: 0, attack: 1, free: 2, regroup: 3 } as const;
export type Order = 0 | 1 | 2 | 3;

export const CCA = {
  /** On each team, by how many people the fuller team has. Both teams always get the same number. */
  each: [2, 2, 4, 3, 4, 5],
  /** Metres that one waiting for its leader goes to meet an enemy. */
  guard: 4500,
  /** Metres above the launch point, and speed, where a new one arrives. */
  height: 420, speed: 215,
  /** Weapons in modes that are won by wrecking things. Elsewhere it is `arms` in `jets.ts`. */
  siege: { [HEAT]: 2, [RADAR]: 1, [AGM]: 2 } as Record<number, number>,
};
/** Which CCA flies with each jet. */
const COMPANION: Record<PilotJet, 'fury' | 'hunter'> = { falcon: 'fury', eagle: 'fury', raptor: 'fury', lightning: 'fury', flanker: 'hunter', felon: 'hunter' };

export const isCca = (j: Pick<Jet, 'type'>): boolean => JETS[j.type].uncrewed === 'cca';
export const isAttackDrone = (j: Pick<Jet, 'type'>): boolean => JETS[j.type].uncrewed === 'drone';
const ccasOf = (w: World, t: Team): Jet[] => [...w.jets.values()].filter((j) => j.team === t && isCca(j));
/** What a CCA carries in a mode, by weapon number. */
export const ccaArms = (type: Jet['type'], mode: GameMode): number[] => WEAPONS.map((k) => (mode === 'carriers' || mode === 'ground' ? CCA.siege : JETS[type].arms ?? {})[k as number] ?? 0);

function ccasWanted(w: World): number {
  if (w.mode === 'race' || w.training || !w.teamSize) return 0; if (w.rules.ccas !== undefined) return w.rules.ccas;
  const people = Math.max(...([0, 1] as Team[]).map((t) => w.team(t).filter((j) => !j.bot || j.away).length)); return CCA.each[Math.min(people, CCA.each.length - 1)];
}
/** Shares the CCAs out: to the people of a team, or else to its aces and then the other bots. Called whenever somebody joins or leaves. */
export function dealCcas(w: World, random: () => number): void {
  const wanted = ccasWanted(w);
  for (const t of [0, 1] as Team[]) {
    const pilots = w.team(t).sort((a, b) => a.id - b.id), people = pilots.filter((j) => !j.bot || j.away), leads = people.length ? people : pilots.sort((a, b) => Number(!!b.bot?.ace) - Number(!!a.bot?.ace)), have = ccasOf(w, t);
    for (let i = 0; i < Math.max(wanted, have.length); i++) {
      const lead = i < wanted && leads.length ? leads[i % leads.length] : null, slot = Math.floor(i / Math.max(1, leads.length));
      if (have[i]) { have[i].bot!.lead = lead?.id ?? NO_TARGET; have[i].bot!.slot = slot; } else if (lead) addCca(w, lead, random, slot);
    }
  }
}
/** Give a pilot one more CCA. */
export function addCca(w: World, lead: Jet, random: () => number, slot = 0): Jet {
  const mind = newBotMind(random); mind.lead = lead.id; mind.slot = slot; return w.addJet('CCA', COMPANION[lead.type as PilotJet], lead.team, mind, undefined, undefined, CCA_ID);
}
/** Whether nobody has a use for it any more. It is not replaced once it is lost. */
export const isSpare = (w: World, j: Jet): boolean => isCca(j) && !w.jets.has(j.bot!.lead);
/** Before a CCA flies: the type that goes with its leader's jet, a name and a skill. */
export function readyCca(w: World, j: Jet): void {
  const m = j.bot!, lead = w.jets.get(m.lead); m.skill = w.rules.skill ?? WINGMAN_SKILL; if (!lead) return;
  const type = COMPANION[(lead.next?.type ?? lead.type) as PilotJet], name = `${JETS[type].name.split(' ').at(-1)} ${j.id - CCA_ID + 1}`;
  if (type !== j.type || name !== j.name) { j.name = name; j.next = { type, loadout: [], fit: j.fit }; w.rosterDirty = true; }
}
/** Where it arrives: in the air near home, so that it is ready when its leader has taken off. */
export function ccaStart(w: World, j: Jet): { pos: Vec3; heading: number } {
  const p = LAUNCH_POINTS[j.team].find((l) => l.from === 'carrier' || w.carrier(j.team).sunkAt !== null)!, x = p.pos.x + Math.cos(p.heading) * (j.id % 2 ? 160 : -160), z = p.pos.z - Math.sin(p.heading) * (j.id % 2 ? 160 : -160) - j.bot!.slot * 120;
  return { pos: v3(x, Math.max(p.pos.y, w.terrain.surface(x, z)) + CCA.height, z), heading: p.heading };
}
/** What a wingman or CCA has been told to do. A leader who is not flying gives no orders but the one to fight freely. */
export function orderFor(w: World, j: Jet): { order: Order; target: number } {
  const lead = w.jets.get(j.bot!.lead); if (!lead) return { order: ORDER.cover, target: NO_TARGET };
  const { order, orderTarget } = lead.input; if (order === ORDER.regroup && !(lead.alive && lead.flight.mode === MODE.air)) return { order: ORDER.cover, target: NO_TARGET }; if (order !== ORDER.attack) return { order, target: NO_TARGET };
  const t = lead.alive ? w.mark(orderTarget, j.flight.pos) : null, good = t && t.team !== j.team && (!t.jet || (t.jet.flight.mode === MODE.air && w.seen(j, t.jet)));
  return good ? { order, target: orderTarget } : { order: ORDER.cover, target: NO_TARGET };
}
/** The aircraft whose radar and eyes a pilot shares: a leader and their CCAs see what any of them sees. */
export function linked(w: World, j: Jet): Jet[] {
  const lead = isCca(j) ? j.bot!.lead : j.id, all = [j]; if (JETS[j.type].uncrewed === 'drone') return all;
  for (const o of w.jets.values()) if (o !== j && o.alive && (o.id === lead || (o.bot?.lead === lead && isCca(o)))) all.push(o); return all;
}

// --- Attack drones ------------------------------------------------------------
export const SWARM = {
  /** Seconds from the start of a match to the first wave, and from one to the next. */
  first: 25, every: 80,
  /** Drones in a wave, for each team. */
  size: 4,
  /** Metres per second on the way and in the dive, and metres above the ground. */
  speed: 105, dive: 150, height: 130,
  /** Steepest climb, as height over distance, and turning in rad/s. */
  climb: 0.55, turn: 0.55,
  /** Metres from the target at which the dive starts. */
  tip: 420,
  /** Damage on a ship and on the ground, and how far the explosion reaches there. */
  shipDamage: 100, groundDamage: 140, blast: 18,
};
export interface SwarmState { /** Match time of the next wave. */ next: number; /** Counts every drone so far. */ count: number }
export const newSwarm = (now = 0): SwarmState => ({ next: now + SWARM.first, count: 0 });

/** Sends a wave from each side when it is time. Only in modes that are won by wrecking things. */
export function stepSwarm(w: World, s: SwarmState, random: () => number): void {
  if ((w.mode !== 'carriers' && w.mode !== 'ground') || w.phase !== 'live' || w.training || !(w.rules.swarm ?? w.teamSize > 0) || w.time < s.next) return; s.next += SWARM.every;
  const kind = Math.floor(random() * 3); // Both sides send theirs against the same kind of base
  const targets: [number, number] = [NO_TARGET, NO_TARGET];
  for (let i = 0; i < SWARM.size; i++) for (const t of [0, 1] as Team[]) { const id = launch(w, s, t, i, kind, random); if (!i) targets[t] = id; }
  w.events.push({ t: 'swarm', targets });
}
function launch(w: World, s: SwarmState, team: Team, n: number, kind: number, random: () => number): number {
  const mind = newBotMind(random); mind.slot = n; mind.lead = NO_TARGET;
  const j = w.addJet('Attack drone', 'shahed', team, mind, undefined, undefined, DRONE_ID + (s.count++ % DRONE_IDS)); j.input.target = pickGoal(w, j, kind); const goal = w.mark(j.input.target, j.flight.pos)?.pos; if (!goal) { w.removeJet(j.id); return NO_TARGET; }
  const a = AIRFIELDS.filter((f) => f.team === team).reduce((p, q) => (Math.hypot(q.x - goal.x, q.z - goal.z) < Math.hypot(p.x - goal.x, p.z - goal.z) ? q : p)), way = norm(v3(goal.x - a.x, 0, goal.z - a.z)), side = (n - (SWARM.size - 1) / 2) * 70;
  const x = a.x + way.z * side - way.x * (n % 2) * 90, z = a.z - way.x * side - way.z * (n % 2) * 90; Object.assign(j.flight, { pos: v3(x, w.terrain.surface(x, z) + 25, z), vel: scale(way, SWARM.speed), rot: lookRotation(way), mode: MODE.air, gear: 0, engine: 0.25 }); j.flown = true; j.protectUntil = 0; return j.input.target;
}
/** What a drone flies at: one ship in four is a destroyer, and on land each takes something else of one base. */
function pickGoal(w: World, j: Jet, kind?: number): number {
  if (w.mode === 'carriers') { const foes = w.ships.filter((s) => s.team !== j.team && s.sunkAt === null); return (j.bot!.slot === 3 ? foes.find((s) => s.kind === 'destroyer') : undefined)?.id ?? foes.find((s) => s.kind === 'carrier')?.id ?? NO_TARGET; }
  const left = w.targets.filter((s) => s.team !== j.team && s.health > 0 && s.kind !== 'truck'); if (!left.length) return NO_TARGET;
  const base = kind === undefined ? undefined : GROUND_BASES.find((b) => b.team !== j.team && b.index % 3 === kind && left.some((s) => s.base === b.index)), near = base ? left.filter((s) => s.base === base.index) : left;
  return base ? near[j.bot!.slot % near.length].id : near.reduce((a, b) => (dist(a.pos, j.flight.pos) < dist(b.pos, j.flight.pos) ? a : b)).id;
}
/** One tick of an attack drone: low over the hills, straight to its target, and down onto it. */
export function stepDrone(w: World, j: Jet): void {
  const s = j.flight, S = SWARM; let goal = w.mark(j.input.target, s.pos); if (!goal) { j.input.target = pickGoal(w, j); goal = w.mark(j.input.target, s.pos); }
  const f = forward(s.rot), rel = goal ? sub(goal.pos, s.pos) : scale(f, 5000), flat = Math.max(1, Math.hypot(rel.x, rel.z)); let want: Vec3, diving = false;
  if (goal && flat < S.tip && w.terrain.clear(s.pos.x, s.pos.y, s.pos.z, goal.pos.x, goal.pos.y + 4, goal.pos.z)) { want = norm(rel); diving = true; } else {
    // Look for the way four times a second, and keep to it in between.
    const m = j.bot!; if ((w.tick + j.id) % 15 === 0 || !m.departing) { m.departing = true; m.wander = pickWay(w, s.pos, rel, flat); } want = m.wander;
  }
  const dir = turnToward(f, want, S.turn * (diving ? 5 : 1) * DT), speed = clamp(len(s.vel) + (diving ? 40 : -20) * DT, S.speed, S.dive), from = { ...s.pos };
  s.rot = lookRotation(dir); s.vel = scale(dir, speed); addScaled(s.pos, s.vel, DT); j.history.push({ ...s.pos }); if (j.history.length > 40) j.history.shift();
  const hit = impact(w, j, from); if (hit) detonate(w, j, hit.at, hit.site, hit.ship);
}
/** Straight ahead if the hills allow it, or else around the highest of them. */
function pickWay(w: World, from: Vec3, rel: Vec3, flat: number): Vec3 {
  let least = Infinity, best = rel;
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) {
    const x = (rel.x * Math.cos(turn) + rel.z * Math.sin(turn)) / flat, z = (rel.z * Math.cos(turn) - rel.x * Math.sin(turn)) / flat; let slope = -0.25;
    for (let d = 60; d < Math.min(flat, 4800); d += d < 900 ? 70 : 160) slope = Math.max(slope, (w.terrain.surface(from.x + x * d, from.z + z * d) + SWARM.height - from.y) / Math.max(d, 260));
    const cost = Math.max(0, slope - 0.1) * 4 + Math.abs(turn); if (cost < least) { least = cost; best = norm(v3(x, Math.min(slope, SWARM.climb), z)); } if (!turn && slope < 0.1) break;
  }
  return best;
}
interface Impact { at: Vec3; site?: GroundTarget; ship?: number }
function impact(w: World, j: Jet, from: Vec3): Impact | null {
  const to = j.flight.pos;
  if (w.mode === 'ground') { const h = groundHit(w.targets, from, to, 2, (s) => s.team !== j.team && s.health > 0); if (h) return h; }
  if (w.mode === 'carriers') for (const s of w.ships) { const at = s.team !== j.team && s.sunkAt === null ? shipHit(s, from, to, 2) : null; if (at) return { at, ship: s.id }; }
  const ground = w.terrain.surface(to.x, to.z); return to.y < ground + 1 ? { at: v3(to.x, ground, to.z) } : null;
}
/** It is used up, which is nobody's kill. */
function detonate(w: World, j: Jet, at: Vec3, site?: GroundTarget, ship?: number): void {
  j.alive = false; j.health = 0; j.respawnAt = w.time + 5; w.events.push({ t: 'boom', kind: 'bomb', pos: { ...at } });
  if (site) damageSite(w, site, SWARM.groundDamage, j.id, 'drone', at, 'bomb'); blastSites(w, at, SWARM.blast, SWARM.groundDamage, j.id, 'drone', j.team, 'bomb', site);
  const s = ship === undefined ? undefined : w.ships[ship - SHIP_ID]; if (s) w.damageShip(s, SWARM.shipDamage, j.id, 'drone', at);
}
