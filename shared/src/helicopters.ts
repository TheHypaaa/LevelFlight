/**
 * Attack helicopters. The computer flies some of them, beside the jets and without taking a seat from anybody. A pilot can
 * also pick one: it then has that pilot's seat and flies as in `rotorcraft.ts`, but shares the gun turret and weapons here.
 *
 * They fly nothing like a jet: they tilt to move, stop in the air, follow the ground a few rotor spans up, and hide
 * behind hills until they rise to shoot. The gun sits in a turret that aims on its own while the nose looks elsewhere.
 */
import { AGM, GUN, HEAT, MISSILES, ROCKETS, TORPEDO } from './combat.ts';
import { DT, type FlightState, MODE, leadPoint, newFlightState } from './flight.ts';
import { GROUND_BASES, type GroundTarget, TARGET_SIZE } from './groundwar.ts';
import { type HeliId, JETS, type JetId, takesSeat } from './jets.ts';
import { CARRIERS, STRUCTURES, type Team } from './map.ts';
import { type Vec3, add, addScaled, angleBetween, clamp, cross, dist, dot, forward, len, norm, qAxis, qMul, rotate, scale, sub, turnToward, unrotate, v3 } from './math.ts';
import { levelOf } from './pilots.ts';
import { SHIP_BOXES } from './ships.ts';
import { SONAR, subFound, surfaced } from './submarines.ts';
import { AIRFIELDS, HALF } from './terrain.ts';
import { newBotMind } from './bots.ts';
import { handling } from './rotorcraft.ts';
import { standsAt } from './deck.ts';
import { SITE, SITE_PADS, atSite, fromSite, siteTarget } from './sites.ts';
import { STRIKE_ID } from './strike.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** Where the gun points, in radians from straight ahead: yaw to the right, pitch up. */
export interface Turret { yaw: number; pitch: number }
export interface Rotor {
  turret: Turret;
  /** Seconds since anyone needed the gun, and whether it is out and ready to fire. Only the Comanche ever puts it away. */
  idle: number; ready: boolean;
  /** Id of what the gun and the nose are after, or NO_TARGET. */
  target: number; rethink: number;
  /** Where to be, and the heading on the way there that steers around hills. */
  post: Vec3; steer: number;
  /** Metres it has risen above its usual height to look over something. */
  rise: number;
  /** Seconds left of ducking away after a shot, and which way it slips. */
  duck: number; side: number;
  /** Seconds until the next missile, and of the current burst or the pause after it. */
  wait: number; burst: number;
  aimError: Vec3; flareIn: number;
  /** Lowest safe height here and just ahead, and the fastest speed at which it can still climb over what comes. */
  floor: number; pace: number;
  repairing: boolean;
  /** The missile site it is going to land at, or -1. */
  job: number;
  /** Hunting a submarine: where its crew listens next, and for how long it has listened there. */
  dip: Vec3 | null; heard: number;
}
export const newRotor = (random: () => number): Rotor => ({
  turret: { yaw: 0, pitch: 0 }, idle: 0, ready: true, target: NO_TARGET, rethink: random(), post: v3(), steer: 0, rise: 0, duck: 0, side: random() < 0.5 ? -1 : 1, wait: 3 + random() * 3, burst: -1, aimError: v3(), flareIn: -1, floor: 0, pace: 40, repairing: false, job: -1, dip: null, heard: 0,
});

/** Helicopters count up from here in the ids of aircraft. */
export const HELI_ID = 100;
export const HELI_TYPES: Record<Team, HeliId> = { 0: 'apache', 1: 'alligator' };
/** How many each team gets. */
const COUNT: Partial<Record<World['mode'], number>> = { dogfight: 1, carriers: 2, ground: 2 };

export const HELI = {
  /** m/s up and down. */
  climb: 22, sink: 14,
  /** Steepest tilt in radians, and how fast it changes per second. */
  tilt: 0.5, tiltRate: 0.95,
  /** Metres above the ground, trees and water, on the way and when hovering. */
  travel: 38, hover: 26,
  /** Highest it goes above that to look over a hill. */
  peek: 190,
};
export const HELI_GUN = {
  /** Ticks between rounds. Half as many as a jet's gun fires. */
  interval: 6, spread: 0.0075,
  /** Metres at which the gunner opens fire. */
  range: 1150,
  /** Radians per second. */
  slew: 2.4,
  /** For a gun that folds away: seconds without use before it does, how fast it swings round, and how slowly it moves in the last `ease` radians, while its door opens or shuts. */
  stowAfter: 4, swing: 5, ease: 0.2, creep: 0.7,
};
/** What sets the two apart: how quickly they turn, how far the gun swings, and where the gun sits. Positions are in metres from the centre and match the models. */
export const HELI_KIT: Record<HeliId | 'osprey', { turn: number; yaw: number; up: number; down: number; mount: Vec3; pivot: Vec3; barrel: number; /** Damage of a round, compared with a jet's. */ punch: number; /** Turns round to the left and into the fairing behind it when idle. */ stows?: true }> = {
  apache: { turn: 1.05, yaw: 1.9, up: 0.25, down: 1, mount: v3(0, -0.92, 3.4), pivot: v3(0, -0.33, 0.02), barrel: 1.63, punch: 1 },
  alligator: { turn: 1.8, yaw: 1.3, up: 0.35, down: 0.65, mount: v3(1.02, -0.42, 1), pivot: v3(0.04, -0.08, 0.2), barrel: 2.45, punch: 1.7 },
  comanche: { turn: 1.3, yaw: 1.9, up: 0.25, down: 0.8, mount: v3(0, -0.47, 3.41), pivot: v3(0, -0.155, 0.24), barrel: 1.045, punch: 1.05, stows: true },
  // Not a helicopter, but the gun under its belly aims itself the same way, almost all the way round.
  osprey: { turn: 1, yaw: 2.8, up: 0.06, down: 1.25, mount: v3(0, -1.8, 2.35), pivot: v3(), barrel: 0.8, punch: 0.9 },
};
const kit = (t: JetId) => HELI_KIT[t as keyof typeof HELI_KIT];
export const gunPunch = (t: JetId): number => kit(t).punch;

/** Which way the barrel points in the world. */
export function barrel(s: Pick<FlightState, 'rot'>, t: Turret): Vec3 { return rotate(s.rot, v3(Math.sin(t.yaw) * Math.cos(t.pitch), Math.sin(t.pitch), Math.cos(t.yaw) * Math.cos(t.pitch))); }
/** Where rounds leave the gun. */
export function muzzle(type: JetId, s: Pick<FlightState, 'pos' | 'rot'>, t: Turret): Vec3 {
  const k = kit(type), arm = add(k.pivot, v3(0, Math.sin(t.pitch) * k.barrel, Math.cos(t.pitch) * k.barrel));
  return add(s.pos, rotate(s.rot, add(k.mount, rotate(qAxis(v3(0, 1, 0), t.yaw), arm))));
}
/** Rocket pods tip up and down a little to help the pilot aim. */
export function rocketAim(w: World, j: Jet): Vec3 {
  const f = forward(j.flight.rot), t = w.mark(j.input.target, j.flight.pos); if (!t) return f;
  // Pilots aim for themselves, with next to no help.
  return turnToward(f, norm(sub(leadPoint(j.flight.pos, v3(), t.pos, t.vel, 560), j.flight.pos)), j.bot ? 0.22 : 0.035);
}

// --- Joining the match ------------------------------------------------------
export function addHelicopters(w: World, random: () => number): void {
  const each = COUNT[w.mode] ?? 0; if (!each || w.training || w.rules.noHelicopters || w.teamSize < 3 || !AIRFIELDS.length) return;
  for (const t of [0, 1] as Team[]) for (let i = 0; i < each; i++) {
    const type = HELI_TYPES[t]; w.addJet(`${JETS[type].name.split(' ')[1]}${i ? ` ${i + 1}` : ''}`, type, t, newBotMind(random), undefined, undefined, HELI_ID);
  }
  if (w.sites.length) for (const t of [0, 1] as Team[]) w.addJet('Pelican', 'osprey', t, newBotMind(random), undefined, undefined, HELI_ID);
}
/** The computer's Osprey, which flies soldiers to the missile sites. */
export const isTransport = (j: { id: number; type: JetId }): boolean => j.type === 'osprey' && j.id >= HELI_ID && j.id < STRIKE_ID;
/** The first or second of its team. Those with a pilot's seat are counted apart. */
const place = (w: World, j: Jet): number => [...w.jets.values()].filter((o) => o.rotor && o.team === j.team && o.id < j.id && takesSeat(o) === takesSeat(j)).length;
/** In a carrier battle the first stays with the carrier and the second hunts destroyers. */
const guards = (w: World, j: Jet): boolean => w.mode === 'carriers' && place(w, j) === 0;

const local = (o: { x: number; z: number; heading: number }, y: number, x: number, z: number): Vec3 => { const p = rotate(qAxis(v3(0, 1, 0), o.heading), v3(x, 0, z)); return v3(o.x + p.x, y, o.z + p.z); };
/** Starts in a hover next to its carrier or, elsewhere, at one of its team's bases near the front, since it is slow. */
export function startHelicopter(w: World, j: Jet, r: Rotor): void {
  const n = isTransport(j) ? 2 : place(w, j), afloat = w.mode === 'carriers' && w.carrier(j.team).sunkAt === null, c = CARRIERS[j.team], bases = GROUND_BASES.filter((b) => b.team === j.team), b = bases[n % Math.max(1, bases.length)], a = AIRFIELDS[j.team], f = newFlightState();
  f.pos = afloat ? local(c, 48, n === 1 ? 130 : n ? 120 : -140, n === 1 ? 40 : n ? 125 : -60) : b ? local({ x: b.pos.x, z: b.pos.z, heading: b.heading }, b.pos.y + 30, 0, 125) : local(a, a.elevation + 14, -120, -560 - n * 70);
  if (takesSeat(j)) { // Beside where the computer's start, and clear of whatever stands there
    const out = rotate(qAxis(v3(0, 1, 0), afloat ? c.heading : (b ?? a).heading), v3(afloat ? (n % 2 ? 50 : -50) : 45 + n * 40, 0, afloat ? 70 + n * 45 : 0)); f.pos.x += out.x; f.pos.z += out.z; f.pos.y = Math.max(f.pos.y, topAt(w, f.pos.x, f.pos.z) + (afloat ? 25 : 60));
  }
  const heading = afloat ? c.heading : (b ?? a).heading; f.rot = qAxis(v3(0, 1, 0), heading); f.vel = v3(); f.mode = MODE.air; f.gear = 0; f.engine = 0.6; j.flight = f;
  Object.assign(r, { target: NO_TARGET, rethink: 0.5, post: { ...f.pos }, steer: heading, rise: 0, duck: 0, burst: -1, flareIn: -1, repairing: false, job: -1, turret: { yaw: 0, pitch: 0 }, idle: 0, ready: true, floor: f.pos.y, pace: 30, dip: null, heard: 0 });
  if (!j.bot) return; const s = levelOf(w, j.team).skill; j.bot.skill = w.rules.skill ?? (s[0] + s[1]) / 2;
}

// --- The ground below -------------------------------------------------------
/** Top of whatever stands at a place: ground, sea, buildings and ships, with room for the rotor around them. */
export function topAt(w: World, x: number, z: number): number {
  let y = w.terrain.cover(x, z); const pad = 22;
  for (const b of STRUCTURES) { const reach = Math.max(b.size.x, b.size.z) / 2 + pad; if (Math.abs(b.pos.x - x) < reach * 1.5 && Math.abs(b.pos.z - z) < reach * 1.5) { const l = unrotate(qAxis(v3(0, 1, 0), b.heading), v3(x - b.pos.x, 0, z - b.pos.z)); if (Math.abs(l.x) < b.size.x / 2 + pad && Math.abs(l.z) < b.size.z / 2 + pad) y = Math.max(y, b.pos.y + b.size.y); } }
  for (const s of w.ships) { if (Math.abs(s.x - x) > 200 || Math.abs(s.z - z) > 200) continue; const l = unrotate(qAxis(v3(0, 1, 0), s.heading), v3(x - s.x, 0, z - s.z)); for (const b of SHIP_BOXES[s.kind]) if (Math.abs(l.x - b.x) < b.w / 2 + pad && Math.abs(l.z - b.z) < b.l / 2 + pad) y = Math.max(y, b.y + b.h); }
  if (w.mode === 'ground') for (const s of w.targets) { const k = TARGET_SIZE[s.kind]; if (Math.abs(s.pos.x - x) < k.l / 2 + pad && Math.abs(s.pos.z - z) < k.l / 2 + pad) y = Math.max(y, s.pos.y + k.h); }
  return y;
}
/** Fans out from the straight way to a point and takes the heading with the least climbing, so valleys are followed and peaks flown around. */
function findWay(w: World, from: Vec3, to: Vec3, now: number): number {
  const want = Math.atan2(to.x - from.x, to.z - from.z), far = Math.hypot(to.x - from.x, to.z - from.z), end = Math.min(2200, far); let best = Infinity, pick = want;
  for (const off of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.35, -1.35]) {
    const h = want + off, x = Math.sin(h), z = Math.cos(h); let climb = 0, high = 0, n = 0;
    for (let d = 60; d <= end; d += 90) { const y = w.terrain.cover(from.x + x * d, from.z + z * d); climb = Math.max(climb, y - from.y + 20); high += y; n++; if (Math.max(Math.abs(from.x + x * d), Math.abs(from.z + z * d)) > HALF - 500) climb += 60; }
    const cost = climb / 170 + high / Math.max(1, n) / 420 + Math.abs(off) * 0.9 + Math.abs(wrap(h - now)) * 0.25; if (cost < best) { best = cost; pick = h; }
  }
  return pick;
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

// --- What to do -------------------------------------------------------------
/** Where it waits when there is nothing to shoot at. */
function station(w: World, j: Jet, r: Rotor, random: () => number): Vec3 {
  const turn = w.time / 40 + j.id;
  if (w.mode === 'carriers' && hunts(w, j)) return search(w, j, r, random);
  if (w.mode === 'carriers') { const c = w.carrier(j.team), out = v3(c.x + Math.sin(turn) * 620, 0, c.z + Math.cos(turn) * 620); return out; }
  // Elsewhere it prowls the middle of the map, from one low place to the next.
  if (Math.hypot(r.post.x - j.flight.pos.x, r.post.z - j.flight.pos.z) > 300 && Math.hypot(r.post.x, r.post.z) < 3400) return r.post;
  let least = Infinity; for (let i = 0; i < 14; i++) {
    const p = v3((random() - 0.5) * 4800, 0, (random() - 0.5) * 4800), cost = w.terrain.cover(p.x, p.z) - dist(p, v3(j.flight.pos.x, 0, j.flight.pos.z)) * 0.05; if (cost < least) { least = cost; r.post = p; }
  }
  return r.post;
}
/** The helicopter that stays with its carrier goes after the submarine that threatens it, once somebody has an idea where that is. Looking for one that nobody has heard yet is left to people. */
const hunts = (w: World, j: Jet): boolean => guards(w, j) && w.subs.some((s) => s.team !== j.team && s.datum !== null);
/** From one place to the next where it lowers its sonar inside the circle where the boat was last heard. */
function search(w: World, j: Jet, r: Rotor, random: () => number): Vec3 {
  const d = w.subs.find((s) => s.team !== j.team)!.datum!, pos = j.flight.pos, far = r.dip ? Math.hypot(r.dip.x - pos.x, r.dip.z - pos.z) : 0;
  r.heard = far < 60 ? r.heard + DT : 0;
  // On to a better place after two pings, or at once if something was heard far from where it is going.
  if (!r.dip || r.heard > SONAR.lower + SONAR.every * 1.4 || Math.hypot(d.x - r.dip.x, d.z - r.dip.z) > d.r + SONAR.sure * 0.7) {
    r.heard = 0; for (let i = 0; i < 20; i++) {
      const a = random() * Math.PI * 2, reach = Math.sqrt(random()) * d.r * 0.8, p = v3(d.x + Math.sin(a) * reach, 0, d.z + Math.cos(a) * reach);
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF - 500 && w.terrain.height(p.x, p.z) < -15 && topAt(w, p.x, p.z) < 2) { r.dip = p; break; }
    }
  }
  return r.dip ?? v3(d.x, 0, d.z);
}
/** How much each kind of ground target tempts a crew. What shoots at jets goes first. */
const LURE: Record<GroundTarget['kind'], number> = { sam: 1500, flak: 1300, radar: 900, truck: 500, fuel: 700, depot: 300, bunker: 0 };

function choose(w: World, j: Jet, r: Rotor, random: () => number): void {
  const pos = j.flight.pos, skill = j.bot!.skill, near = (reach: number, rotors: boolean) => {
    let best = reach, id = NO_TARGET; for (const t of w.jets.values()) {
      if (!t.alive || t.team === j.team || (rotors ? !t.rotor : !!t.rotor) || (t.flight.mode !== MODE.air && !atSite(w, t)) || w.time < t.protectUntil || !w.seen(j, t)) continue;
      const d = dist(t.flight.pos, pos); if (d < best) { best = d; id = t.id; }
    } return id;
  };
  if (isTransport(j)) { r.target = near(700, true); if (r.target === NO_TARGET) r.target = near(600, false); r.job = errand(w, j); if (r.target === NO_TARGET && r.job >= 0) r.target = siteTarget(r.job, (1 - j.team) as Team); return; }
  r.job = -1;
  // Enemy helicopters first, then jets that come close, then the job it was sent for.
  r.target = near(w.mode === 'dogfight' ? 5000 : 1300, true); if (r.target === NO_TARGET) r.target = near(w.mode === 'dogfight' ? 2700 : guards(w, j) ? 2600 : 1000, false);
  if (r.target === NO_TARGET && w.mode === 'ground') {
    let least = Infinity; for (const s of w.targets) {
      if (s.team === j.team || s.health <= 0) continue; const other = [...w.jets.values()].some((o) => o !== j && o.rotor && o.team === j.team && o.rotor.target === s.id);
      const cost = dist(s.pos, pos) - LURE[s.kind] + (other ? 1500 : 0) - (j.input.target === s.id ? 900 : 0); if (cost < least) { least = cost; r.target = s.id; }
    }
  } else if (w.mode === 'carriers' && !guards(w, j) && r.target === NO_TARGET && (r.job = errand(w, j)) >= 0) {
    // Soldiers are dealt with from a distance before it sets down.
    const foes = siteTarget(r.job, (1 - j.team) as Team); if (w.mark(foes, pos)) { r.target = foes; r.job = -1; }
  } else if (r.target === NO_TARGET && w.mode === 'carriers' && !guards(w, j)) {
    const s = w.ships.filter((o) => o.team !== j.team && o.kind === 'destroyer' && o.sunkAt === null).sort((a, b) => Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z))[0]; if (s) r.target = s.id;
  }
  // A boat that has been found comes before jets, which only the gun is for.
  const boat = w.mode === 'carriers' && guards(w, j) && !w.jets.get(r.target)?.rotor ? w.subs.find((s) => s.team !== j.team && subFound(w, s) && Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z) < 4500) : undefined; if (boat) r.target = boat.id;
  const health = j.health / j.spec.health; r.repairing = r.repairing ? health < 0.85 : health < 0.35;
  const e = 5 + (1 - skill) * 34; r.aimError = v3((random() - 0.5) * e, (random() - 0.5) * e * 0.6, (random() - 0.5) * e); if (random() < 0.12) r.side = -r.side;
}

/** The site a crew should go to next, or -1. One that the others hold or are taking comes first, and the nearest of those. */
function errand(w: World, j: Jet): number {
  if (isTransport(j) && !j.troops && !atSite(w, j)) return -1; let best = -1, least = Infinity;
  w.sites.forEach((s, i) => {
    const ours = s.owner === j.team && s.by === null, mates = s.soldiers.filter((o) => o.team === j.team && o.down < 0).length; if (ours && (!isTransport(j) || !j.troops || mates >= 8)) return;
    const cost = Math.hypot(s.place.pos.x - j.flight.pos.x, s.place.pos.z - j.flight.pos.z) + (ours ? 9000 : 0) + ([...w.jets.values()].some((o) => o !== j && o.team === j.team && o.alive && (o.rotor ?? o.belly)?.job === i) ? 2500 : 0); if (cost < least) { least = cost; best = i; }
  });
  return best;
}
/** Where a crew sets down at a site. The transports stop a little behind the helicopters. */
const padOf = (w: World, j: Jet, i: number): Vec3 => { const p = SITE_PADS[j.team]; return fromSite(w.sites[i].place, p.x, p.z - (isTransport(j) ? 28 : 0)); };

/** One tick: the crew decides, the airframe follows, and the gun turns. Weapons are fired through `j.input`, like a pilot's. */
export function stepHelicopter(w: World, j: Jet, r: Rotor, random: () => number): undefined {
  const s = j.flight, pos = s.pos, inp = j.input, k = kit(j.type), flying = w.phase === 'live';
  inp.gun = inp.missile = inp.flare = false; r.wait -= DT; r.duck -= DT;
  if ((r.rethink -= DT) <= 0) { r.rethink = 0.7 + random() * 0.6; if (flying) choose(w, j, r, random); }

  const t = w.mark(r.target, pos), boat = t?.sub, heading = Math.atan2(forward(s.rot).x, forward(s.rot).z); inp.target = t ? r.target : NO_TARGET;
  const rel = t ? sub(t.pos, pos) : v3(), d = t ? len(rel) : Infinity, prey = t?.jet ?? null, still = !prey || !!prey.rotor;
  // How far to stay away, by what is left to shoot with.
  const best = !t ? HEAT : boat ? TORPEDO : prey ? (j.ammo[HEAT] > 0 ? HEAT : ROCKETS) : j.ammo[AGM] > 0 ? AGM : ROCKETS; inp.weapon = best;
  // Against another helicopter it closes in for the gun, since flares beat most heat seekers. Hidden targets are flown around.
  const lost = r.rise > (prey ? 60 : HELI.peek * 0.8), ring = prey?.rotor ? (lost ? 300 : 750) : boat ? 450 : best === AGM ? (lost ? 1300 : 2350) : j.ammo[ROCKETS] > 0 ? 1050 : t?.kind === 'ship' ? 1500 : 850;
  const sees = !!boat || !!t && w.terrain.clear(pos.x, pos.y, pos.z, t.pos.x, t.pos.y + 2, t.pos.z);

  // Where to go.
  let goal: Vec3, engaged = false; const bus = isTransport(j), pad = r.job >= 0 && r.job < w.sites.length && !r.repairing && (bus || !t) ? padOf(w, j, r.job) : null;
  if (pad) { if (settle(w, j, pad)) return undefined; goal = pad; }
  else if (r.repairing || bus) { const a = AIRFIELDS[j.team], c = CARRIERS[j.team]; goal = w.mode === 'carriers' && w.carrier(j.team).sunkAt === null ? local(c, 0, -150, 0) : local(a, 0, -120, -520); }
  else if (t && still) {
    const flat = Math.max(1, Math.hypot(rel.x, rel.z)), out = v3(-rel.x / flat, 0, -rel.z / flat), slip = r.side * (r.duck > 0 ? 130 : 45);
    goal = v3(t.pos.x + out.x * ring + out.z * slip, 0, t.pos.z + out.z * ring - out.x * slip); engaged = flat < ring + 500;
    if (boat && flat < 900) goal = v3(pos.x + clamp(goal.x - pos.x, -40, 40), 0, pos.z + clamp(goal.z - pos.z, -40, 40)); // Slow enough to keep listening
  } else { goal = station(w, j, r, random); engaged = !!t; }
  const gap = v3(goal.x - pos.x, 0, goal.z - pos.z), far = Math.hypot(gap.x, gap.z), travelling = far > 420;
  if (bus && !pad && far < 260 && j.troops < SITE.aboard && (j.unload -= DT) <= 0) { j.troops++; j.unload = SITE.load; } // Soldiers climb in from the deck
  if ((w.tick + j.id) % 20 === 0) r.steer = travelling ? findWay(w, pos, goal, r.steer) : Math.atan2(gap.x, gap.z);

  // How high: low over the ground, higher only to look over what hides the target, and down again after a shot.
  if (engaged && !sees && r.duck <= 0 && still) r.rise = Math.min(prey ? 80 : HELI.peek, r.rise + 9 * DT); else r.rise = Math.max(0, r.rise - (r.duck > 0 ? 16 : engaged && still ? 0 : 6) * DT);
  if ((w.tick + j.id) % 4 === 0) {
    const v = Math.hypot(s.vel.x, s.vel.z), way = v > 6 ? v3(s.vel.x / v, 0, s.vel.z / v) : v3(Math.sin(r.steer), 0, Math.cos(r.steer)); r.floor = topAt(w, pos.x, pos.z); r.pace = j.spec.topSpeed;
    // Three feelers, so that a cliff beside the path is noticed in a turn. It starts to climb only when it has to, which keeps it low.
    for (const a of [0, 0.3, -0.3]) for (const m of a ? [45, 90, 150, 220] : [18, 40, 70, 110, 160, 230, 320, 430, 560, 700]) {
      const x = way.x * Math.cos(a) + way.z * Math.sin(a), z = way.z * Math.cos(a) - way.x * Math.sin(a), y = topAt(w, pos.x + x * m, pos.z + z * m), over = y + 24 - pos.y, time = Math.max(0, m - 45 - v) / Math.max(12, v);
      r.floor = Math.max(r.floor, y - time * HELI.climb * 0.55);
      if (over > 0) r.pace = Math.min(r.pace, Math.max(0, (m - 45) / (over / (HELI.climb * 0.7) + 2)));
    }
  }
  const height = r.floor + (travelling ? HELI.travel : HELI.hover) + r.rise, landing = r.job >= 0 && pad && far < 7 && Math.hypot(s.vel.x, s.vel.z) < 5;

  // The way there, never faster than it can climb.
  const quick = Math.min(r.pace, bus ? 105 : j.spec.topSpeed, travelling ? Infinity : far * 0.22), way = v3(Math.sin(r.steer), 0, Math.cos(r.steer)), want = scale(way, quick);
  if (Math.max(Math.abs(pos.x), Math.abs(pos.z)) > HALF - 400) { want.x = -Math.sign(pos.x) * 40; want.z = -Math.sign(pos.z) * 40; }

  // Which way to look: at the target when near it, along the path otherwise.
  const face = pad ? (far > 30 ? r.steer : heading) : t && !bus && d < Math.max(ring + 900, 2900) && r.duck < 2.5 ? Math.atan2(rel.x, rel.z) : quick > 6 ? r.steer : heading;
  fly(s, want, landing ? -clamp((pos.y - pad.y) * 0.5, 1.2, 5) : clamp((height - pos.y) * 0.8, -HELI.sink, HELI.climb), face, k.turn);
  if (bus) { s.vtol = clamp(s.vtol + clamp((Math.hypot(s.vel.x, s.vel.z) < 62 ? 1 : 0.35) - s.vtol, -DT / 3, DT / 3), 0, 1); s.gear = clamp(s.gear + (pad && far < 260 ? DT : -DT) / 3, 0, 1); }

  // Trigger.
  aimGun(j, r, t && flying && d < HELI_GUN.range * 1.7 ? add(leadPoint(muzzle(j.type, s, r.turret), s.vel, t.pos, t.vel, GUN.speed), prey ? scale(r.aimError, clamp(d / 700, 0.4, 1.6)) : v3()) : null);
  if (flying && t && sees && bus) { r.burst -= DT; if (r.burst < -1.6) r.burst = 1.1; const on = barrel(s, r.turret); if (r.burst > 0 && d < HELI_GUN.range * 0.8 && dot(on, rel) > d * Math.cos(0.07 + 14 / Math.max(60, d))) inp.gun = true; }
  else if (flying && t && sees) {
    const spec = MISSILES[best], off = angleBetween(forward(s.rot), rel);
    if (boat) { if (j.lock >= 1 && j.lockTarget === r.target && r.wait <= 0 && d < 1000 && j.ammo[TORPEDO] > 0) { inp.missile = true; r.wait = 15 + (1 - j.bot!.skill) * 12 + random() * 5; } }
    else if (spec.class === 'rocket') { if (d < 1500 && off < 0.2 && j.ammo[ROCKETS] > 0 && r.wait <= 0) { inp.missile = true; r.wait = 3.5 + random() * 2; } }
    else if (j.lock >= 1 && j.lockTarget === r.target && r.wait <= 0 && d > 250) { inp.missile = true; r.wait = 5 + (1 - j.bot!.skill) * 4 + random() * 3; if (still) { r.duck = 5; r.side = -r.side; } }
    // The gun fires in bursts.
    r.burst -= DT; if (r.burst < -(1.3 + (1 - j.bot!.skill) * 1.4)) r.burst = 1.1;
    const on = barrel(s, r.turret), gunRel = sub(t.pos, pos); if (r.burst > 0 && (!boat || surfaced(boat)) && d < HELI_GUN.range && dot(on, gunRel) > d * Math.cos(0.05 + 14 / Math.max(60, d))) inp.gun = true;
  }

  // Flares, once a missile is near.
  if (r.flareIn < 0) { for (const m of w.missiles) if (m.target === j.id && !m.decoy && !m.lost && dist(m.pos, pos) < 1100) { r.flareIn = (1 - j.bot!.skill) * 0.9 + random() * 0.3; r.duck = Math.max(r.duck, 3); break; } }
  else if ((r.flareIn -= DT) < 0) inp.flare = true;
  return undefined;
}

/** Touches down on a pad, and stays there until the work is done or it gets too hot. Returns whether it is standing. */
function settle(w: World, j: Jet, pad: Vec3): boolean {
  const s = j.flight, site = w.sites[j.rotor?.job ?? j.belly!.job], low = pad.y + (j.rotor ? handling(j.type).stand : standsAt(j.spec)), down = s.mode !== MODE.air;
  if (!down && (s.pos.y > low + 0.15 || Math.hypot(s.pos.x - pad.x, s.pos.z - pad.z) > 12)) return false;
  const full = site.soldiers.filter((o) => o.team === j.team && o.down < 0).length >= SITE.most, done = (site.owner === j.team && site.by === null && (!j.troops || full)) || j.health < j.spec.health * 0.35 || w.phase !== 'live';
  if (done) { if (down) { s.mode = MODE.air; s.vel = v3(0, 1, 0); s.pos.y = low + 0.3; } (j.rotor ?? j.belly!).job = -1; (j.rotor ?? j.belly!).rethink = 2; return false; }
  const f = forward(s.rot); s.mode = MODE.roll; s.vel = v3(); s.rates = v3(); s.pos.y = low; s.rot = qAxis(v3(0, 1, 0), Math.atan2(f.x, f.z)); s.engine = 0.4; s.g = 1; if (isTransport(j)) s.gear = s.vtol = 1; return true;
}

/** The gunner of a helicopter or a tiltrotor with a person at the stick: keeps the gun on the pilot's target, or straight ahead. The pilot decides when to fire. */
export function stepGunner(w: World, j: Jet, r: Rotor, random: () => number): void {
  const s = j.flight, t = w.mark(j.input.target, s.pos), foe = t && t.team !== j.team ? t : null, d = foe ? dist(foe.pos, s.pos) : Infinity; r.target = foe ? j.input.target : NO_TARGET;
  if ((r.rethink -= DT) <= 0) { r.rethink = 0.5 + random() * 0.5; r.aimError = v3((random() - 0.5) * 13, (random() - 0.5) * 8, (random() - 0.5) * 13); }
  aimGun(j, r, foe && d < HELI_GUN.range * 1.3 ? add(leadPoint(muzzle(j.type, s, r.turret), s.vel, foe.pos, foe.vel, GUN.speed), foe.jet ? scale(r.aimError, clamp(d / 700, 0.4, 1.6)) : v3()) : null, 0);
  if (s.mode !== MODE.air && !JETS[j.type].helicopter) r.turret.pitch = Math.max(r.turret.pitch, -0.05); // The belly is too close to the ground for more
}

/** Swings the turret toward a point in the world, or back to straight ahead and `rest` above the nose. A gun that folds away does so after a while without a target or a finger on the trigger. */
function aimGun(j: Jet, r: Rotor, at: Vec3 | null, rest = -0.06): void {
  const k = kit(j.type), s = j.flight; let yaw = 0, pitch = rest;
  if (at) { const l = unrotate(s.rot, sub(at, muzzle(j.type, s, r.turret))); yaw = Math.atan2(l.x, l.z); pitch = Math.atan2(l.y, Math.hypot(l.x, l.z)); if (Math.abs(yaw) > k.yaw + 0.5) { yaw = 0; pitch = rest; } }
  const to = (from: number, goal: number, rate = HELI_GUN.slew) => from + clamp(goal - from, -rate * DT, rate * DT), g = r.turret;
  yaw = clamp(yaw, -k.yaw, k.yaw); pitch = clamp(pitch, -k.down, k.up);
  if (k.stows) {
    r.idle = at || j.input.gun ? 0 : r.idle + DT; const away = r.idle > HELI_GUN.stowAfter, folded = Math.PI + g.yaw;
    // The barrels fit through the slot in the fairing only when level.
    if (away) { pitch = 0; yaw = Math.abs(g.pitch) > 0.03 ? Math.max(g.yaw, -k.yaw) : -Math.PI; } else if (g.yaw < -k.yaw) pitch = 0;
    if (away || !r.ready) { r.ready = !away && Math.abs(g.yaw - yaw) < 0.15; g.yaw = to(g.yaw, yaw, folded < HELI_GUN.ease ? HELI_GUN.creep : away ? HELI_GUN.slew : HELI_GUN.swing); g.pitch = to(g.pitch, pitch); return; }
  }
  g.yaw = to(g.yaw, yaw); g.pitch = to(g.pitch, pitch);
}

/**
 * The airframe. The rotor only pushes along its own axis, so to speed up, slow down or slide the whole helicopter leans that
 * way first. `want` is the speed over the ground it should reach, `climb` the speed up, and `face` the heading of the nose.
 */
export function fly(s: FlightState, want: Vec3, climb: number, face: number, turn: number): void {
  const drag = 0.028, g = 9.81, most = Math.tan(HELI.tilt) * g;
  // The lean that brings the speed there, as a sideways push.
  const push = v3((want.x - s.vel.x) * 0.55 + s.vel.x * drag, 0, (want.z - s.vel.z) * 0.55 + s.vel.z * drag), p = len(push); if (p > most) { push.x *= most / p; push.z *= most / p; }
  const goal = norm(v3(push.x, g, push.z)), now = rotate(s.rot, v3(0, 1, 0)), ease = clamp(angleBetween(now, goal) * 2.2, 0, HELI.tiltRate) * DT, axis = turnToward(now, goal, ease);
  const heading = Math.atan2(forward(s.rot).x, forward(s.rot).z), rate = clamp(wrap(face - heading) * 1.8, -turn, turn); s.rates.y += (rate - s.rates.y) * (1 - Math.exp(-DT * 4));
  const lean = cross(v3(0, 1, 0), axis), sin = len(lean); s.rot = qMul(sin > 1e-6 ? qAxis(scale(lean, 1 / sin), Math.atan2(sin, axis.y)) : qAxis(v3(0, 1, 0), 0), qAxis(v3(0, 1, 0), heading + s.rates.y * DT));
  s.vel.x += ((axis.x / axis.y) * g - s.vel.x * drag) * DT; s.vel.z += ((axis.z / axis.y) * g - s.vel.z * drag) * DT;
  const lift = clamp((climb - s.vel.y) * 1.6, -7, 9); s.vel.y += lift * DT; addScaled(s.pos, s.vel, DT);
  s.g = (g + lift) / g / axis.y; s.engine = clamp(0.55 + lift * 0.03 + s.vel.y * 0.01, 0.35, 0.9); s.mode = MODE.air;
}
