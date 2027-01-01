/**
 * Aircraft without a pilot.
 *
 * CCAs (collaborative combat aircraft) are small jets that fly beside a pilot and fight for them. They use the same
 * flight model and the same brain as computer pilots, and follow the orders in `PlayerInput`.
 * Kamikaze drones fly into something and blow up: slowly into ships and bases, or fast into enemy jets in modes without those.
 */
import { newBotMind } from './bots.ts';
import { AGM, HEAT, RADAR, WEAPONS } from './combat.ts';
import { LAUNCH_POINTS } from './deck.ts';
import type { GameMode } from './escort.ts';
import { DT, MODE } from './flight.ts';
import { GROUND_BASES, GROUND_ID, isGround, type GroundTarget, blastSites, damageSite, groundHit } from './groundwar.ts';
import { type HeliId, JETS, type PilotJet } from './jets.ts';
import { type Vec3, addScaled, clamp, dist, forward, len, lookRotation, norm, scale, sub, turnToward, v3 } from './math.ts';
import { WINGMAN_SKILL } from './pilots.ts';
import { SHIP_ID, shipHit } from './ships.ts';
import { AIRFIELDS } from './terrain.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** First ids of each kind, clear of the ten seats and of everything else in a match. */
export const CCA_ID = 40, DRONE_ID = 60;
/** How many ids kamikaze drones take turns with, so that a new one is not mistaken for the last. */
const DRONE_IDS = 40;

// --- CCAs ---------------------------------------------------------------------
/**
 * What a leader wants from their wingmen, with and without a pilot: stay close and keep hunters away, go for one target,
 * fight wherever they like, or leave everything, come back beside the leader and hold their fire.
 */
export const ORDER = { cover: 0, attack: 1, free: 2, regroup: 3 } as const;
export type Order = 0 | 1 | 2 | 3;

export const CCA = {
  /** Metres that one waiting for its leader goes to meet an enemy. */
  guard: 4500,
  /** Metres behind its leader, or above the launch point, where a new one arrives, and its speed. */
  behind: 700, height: 420, speed: 260,
  /** Weapons in modes that are won by wrecking things. Elsewhere it is `arms` in `jets.ts`. */
  siege: { [HEAT]: 2, [RADAR]: 1, [AGM]: 2 } as Record<number, number>,
};
/** Which CCA flies with each jet. */
const COMPANION: Record<PilotJet | HeliId, 'fury' | 'hunter'> = { falcon: 'fury', eagle: 'fury', raptor: 'fury', lightning: 'fury', widow: 'fury', flanker: 'hunter', felon: 'hunter', shenyang: 'hunter', hornet: 'fury', harrier: 'fury', typhoon: 'fury', rafale: 'fury', rafalec: 'fury', gripen: 'fury', b21: 'fury', osprey: 'fury', apache: 'fury', alligator: 'hunter', comanche: 'fury' };

export const isCca = (j: Pick<Jet, 'type'>): boolean => JETS[j.type].uncrewed === 'cca';
export const isAttackDrone = (j: Pick<Jet, 'type'>): boolean => JETS[j.type].uncrewed === 'drone';
const ccasOf = (w: World, lead: Jet): Jet[] => [...w.jets.values()].filter((j) => isCca(j) && j.bot!.lead === lead.id && j.team === lead.team);
/** What a CCA carries in a mode, by weapon number. */
export const ccaArms = (type: Jet['type'], mode: GameMode): number[] => WEAPONS.map((k) => (mode === 'carriers' || mode === 'ground' ? CCA.siege : JETS[type].arms ?? {})[k as number] ?? 0);

/** Brings a pilot up to `n` CCAs, and repairs and rearms those they still have. Returns how many are new. */
export function callCcas(w: World, lead: Jet, n: number, random: () => number): number {
  for (const j of ccasOf(w, lead)) if (j.alive) w.refill(j); else w.removeJet(j.id);
  const slots = ccasOf(w, lead).map((j) => j.bot!.slot); let fresh = 0; for (let k = 0; k < n; k++) if (!slots.includes(k)) { addCca(w, lead, random, k); fresh++; } return fresh;
}
/** Give a pilot one more CCA. */
export function addCca(w: World, lead: Jet, random: () => number, slot = 0): Jet {
  const mind = newBotMind(random); mind.lead = lead.id; mind.slot = slot; return w.addJet('CCA', COMPANION[lead.type as keyof typeof COMPANION], lead.team, mind, undefined, undefined, CCA_ID);
}
/** Before a CCA flies: the type that goes with its leader's jet, a name and a skill. */
export function readyCca(w: World, j: Jet): void {
  const m = j.bot!, lead = w.jets.get(m.lead); m.skill = w.rules.skill ?? WINGMAN_SKILL; if (!lead) return;
  const type = COMPANION[(lead.next?.type ?? lead.type) as keyof typeof COMPANION], name = `${JETS[type].name.split(' ').at(-1)} ${j.id - CCA_ID + 1}`;
  if (type !== j.type || name !== j.name) { j.name = name; j.next = { type, loadout: [], fit: j.fit }; w.rosterDirty = true; }
}
/** A place behind a pilot in the air, clear of the hills. */
function behindOf(w: World, lead: Jet, side: number, behind: number, wide: number): { pos: Vec3; heading: number } {
  const s = lead.flight, f = forward(s.rot), way = norm(Math.hypot(f.x, f.z) > 0.05 ? v3(f.x, 0, f.z) : v3(0, 0, 1)), x = s.pos.x - way.x * behind + way.z * side * wide, z = s.pos.z - way.z * behind - way.x * side * wide;
  return { pos: v3(x, Math.max(s.pos.y + 60, w.terrain.cover(x, z) + 250), z), heading: Math.atan2(way.x, way.z) };
}
/** Where a CCA arrives: from behind its leader, or near home while they are not in the air. */
export function ccaStart(w: World, j: Jet): { pos: Vec3; heading: number } {
  const lead = w.jets.get(j.bot!.lead), side = j.bot!.slot % 2 ? 1 : -1; if (lead?.alive && lead.flight.mode === MODE.air) return behindOf(w, lead, side, CCA.behind, 120);
  const p = LAUNCH_POINTS[j.team].find((l) => l.from === 'carrier' || w.carrier(j.team).sunkAt !== null)!, x = p.pos.x + Math.cos(p.heading) * side * 160, z = p.pos.z - Math.sin(p.heading) * side * 160 ;
  return { pos: v3(x, Math.max(p.pos.y, w.terrain.cover(x, z)) + CCA.height, z), heading: p.heading };
}
/** What a wingman or CCA has been told to do. A leader who is not flying gives no orders but the one to fight freely. */
export function orderFor(w: World, j: Jet): { order: Order; target: number } {
  const lead = w.jets.get(j.bot!.lead); if (!lead) return { order: ORDER.cover, target: NO_TARGET };
  const { order, orderTarget } = lead.input; if (order === ORDER.regroup && !(lead.alive && lead.flight.mode === MODE.air)) return { order: ORDER.cover, target: NO_TARGET }; if (order !== ORDER.attack) return { order, target: NO_TARGET };
  const t = lead.alive ? w.mark(orderTarget, j.flight.pos) : null, good = t && t.team !== j.team && (!t.jet || (t.jet.flight.mode === MODE.air && w.seen(j, t.jet)));
  return good ? { order, target: orderTarget } : { order: ORDER.cover, target: NO_TARGET };
}
/** The aircraft whose radar and eyes a pilot shares: a leader and their CCAs see what any of them sees, and everyone what their radar plane sees. With a `datalink`, that is the whole team but its kamikaze drones. */
export function linked(w: World, j: Jet): Jet[] {
  const lead = isCca(j) ? j.bot!.lead : j.id, all = [j]; if (JETS[j.type].uncrewed === 'drone') return all;
  const team = !!w.jets.get(lead)?.spec.datalink && w.jets.get(lead)!.alive;
  for (const o of w.jets.values()) if (o !== j && o.alive && ((o.team === j.team && (team ? JETS[o.type].uncrewed !== 'drone' : o.spec.radarPlane)) || o.id === lead || (o.bot?.lead === lead && isCca(o)))) all.push(o); return all;
}

// --- Kamikaze drones ------------------------------------------------------------
export const SWARM = {
  /** Drones in a wave. */
  size: 4,
  /** Metres per second on the way and in the dive, and metres above the ground. */
  speed: 105, dive: 150, height: 130,
  /** Steepest climb, as height over distance, and turning in rad/s. */
  climb: 0.55, turn: 0.55,
  /** Metres from the target at which the dive starts. */
  tip: 420,
  /** Damage on a ship and on the ground, and how far the explosion reaches there. */
  shipDamage: 100, groundDamage: 140, blast: 18,
  /** Against jets: speed, turning in rad/s, seconds in the air, damage, and metres at which it goes off. */
  chase: { speed: 265, turn: 0.95, life: 40, damage: 70, fuse: 16 },
};
/** Whether drones go for jets here, for want of anything on the ground. */
const chasing = (w: World): boolean => w.mode !== 'carriers' && w.mode !== 'ground';

/** Sends a wave for `lead`, at what they have picked or else at whatever is worth it. Returns the id that the first one goes for. */
export function launchSwarm(w: World, lead: Jet, size: number, random: () => number): number {
  const picked = lead.input.target, mark = w.mark(picked, lead.flight.pos), foe = !!mark && mark.team !== lead.team, kind = foe ? (isGround(picked) ? GROUND_BASES[w.targets[picked - GROUND_ID].base].index % 3 : undefined) : Math.floor(random() * 3); let first = NO_TARGET;
  for (let i = 0; i < size; i++) {
    const mind = newBotMind(random); mind.slot = i; mind.lead = NO_TARGET; const j = w.addJet('Kamikaze drone', 'shahed', lead.team, mind, undefined, undefined, DRONE_ID + (w.dronesSent++ % DRONE_IDS)); j.owner = lead.id;
    const own = foe && picked >= SHIP_ID !== chasing(w) && (i === 0 || w.mode === 'carriers'); // The others spread out over the same base, or over the jets nearby
    j.flight.pos = { ...lead.flight.pos }; j.input.target = own ? picked : pickGoal(w, j, kind); if (!i) first = j.input.target;
    if (chasing(w)) { release(w, j, lead); continue; }
    const goal = w.mark(j.input.target, j.flight.pos)?.pos; if (!goal) { w.removeJet(j.id); continue; }
    const a = AIRFIELDS.filter((f) => f.team === lead.team).reduce((p, q) => (Math.hypot(q.x - goal.x, q.z - goal.z) < Math.hypot(p.x - goal.x, p.z - goal.z) ? q : p)), way = norm(v3(goal.x - a.x, 0, goal.z - a.z)), side = (i - (size - 1) / 2) * 70;
    const x = a.x + way.z * side - way.x * (i % 2) * 90, z = a.z - way.x * side - way.z * (i % 2) * 90; Object.assign(j.flight, { pos: v3(x, w.terrain.cover(x, z) + 25, z), vel: scale(way, SWARM.speed), rot: lookRotation(way), mode: MODE.air, gear: 0, engine: 0.25 }); j.flown = true; j.protectUntil = 0;
  }
  return first;
}
/** A drone for chasing jets comes from behind the pilot who called it. */
function release(w: World, j: Jet, lead: Jet): void {
  const at = behindOf(w, lead, j.bot!.slot % 2 ? 1 : -1, 260 + (j.bot!.slot >> 1) * 90, 60), dir = v3(Math.sin(at.heading), 0, Math.cos(at.heading));
  Object.assign(j.flight, { pos: at.pos, vel: scale(dir, SWARM.chase.speed), rot: lookRotation(dir), mode: MODE.air, gear: 0, engine: 1 }); j.flown = true; j.protectUntil = 0; j.bot!.fireWait = w.time + SWARM.chase.life;
}
/** What a drone flies at: one ship in four is a destroyer, and on land each takes something else of one base. */
function pickGoal(w: World, j: Jet, kind?: number): number {
  if (chasing(w)) { // The nearest enemy jet that no other drone of the wave is after
    let best = NO_TARGET, least = Infinity; for (const t of w.jets.values()) { if (!t.alive || t.team === j.team || JETS[t.type].bomber || JETS[t.type].radarPlane || isAttackDrone(t) || t.flight.mode !== MODE.air) continue; const d = dist(t.flight.pos, j.flight.pos) + [...w.jets.values()].filter((o) => o !== j && isAttackDrone(o) && o.alive && o.input.target === t.id).length * 2500; if (d < least) { least = d; best = t.id; } } return best;
  }
  if (w.mode === 'carriers') { const foes = w.ships.filter((s) => s.team !== j.team && s.sunkAt === null); return (j.bot!.slot === 3 ? foes.find((s) => s.kind === 'destroyer') : undefined)?.id ?? foes.find((s) => s.kind === 'carrier')?.id ?? NO_TARGET; }
  const left = w.targets.filter((s) => s.team !== j.team && s.health > 0 && s.kind !== 'truck'); if (!left.length) return NO_TARGET;
  const base = kind === undefined ? undefined : GROUND_BASES.find((b) => b.team !== j.team && b.index % 3 === kind && left.some((s) => s.base === b.index)), near = base ? left.filter((s) => s.base === base.index) : left;
  return base ? near[j.bot!.slot % near.length].id : near.reduce((a, b) => (dist(a.pos, j.flight.pos) < dist(b.pos, j.flight.pos) ? a : b)).id;
}
/** One tick of a kamikaze drone: low over the hills, straight to its target, and down onto it. */
export function stepDrone(w: World, j: Jet): void {
  if (chasing(w)) { chase(w, j); return; }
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
/** One tick of a drone after a jet: it cuts the corner, keeps off the hills and goes off when it is close. */
function chase(w: World, j: Jet): void {
  const s = j.flight, C = SWARM.chase, from = { ...s.pos }; let t = w.jets.get(j.input.target); if (!t?.alive) { j.input.target = pickGoal(w, j); t = w.jets.get(j.input.target); }
  const f = forward(s.rot); let want = f; if (t) want = norm(sub(addScaled({ ...t.flight.pos }, t.flight.vel, Math.min(2.5, dist(t.flight.pos, s.pos) / C.speed)), s.pos));
  for (const d of [150, 350, 650]) { const x = s.pos.x + f.x * d, z = s.pos.z + f.z * d, least = (w.terrain.cover(x, z) + 45 - s.pos.y) / d; if (want.y < least) want = norm(v3(want.x, least + 0.1, want.z)); }
  const dir = turnToward(f, want, C.turn * DT); s.rot = lookRotation(dir); s.vel = scale(dir, C.speed); addScaled(s.pos, s.vel, DT); j.history.push({ ...s.pos }); if (j.history.length > 40) j.history.shift();
  if (t && dist(t.flight.pos, s.pos) < C.fuse) { detonate(w, j, s.pos); w.damage(t, C.damage, j.id, 'drone'); return; }
  const hit = impact(w, j, from); if (hit) detonate(w, j, hit.at); else if (w.time > j.bot!.fireWait) detonate(w, j, s.pos);
}
/** Straight ahead if the hills allow it, or else around the highest of them. */
function pickWay(w: World, from: Vec3, rel: Vec3, flat: number): Vec3 {
  let least = Infinity, best = rel;
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) {
    const x = (rel.x * Math.cos(turn) + rel.z * Math.sin(turn)) / flat, z = (rel.z * Math.cos(turn) - rel.x * Math.sin(turn)) / flat; let slope = -0.25;
    for (let d = 60; d < Math.min(flat, 4800); d += d < 900 ? 70 : 160) slope = Math.max(slope, (w.terrain.cover(from.x + x * d, from.z + z * d) + SWARM.height - from.y) / Math.max(d, 260));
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
