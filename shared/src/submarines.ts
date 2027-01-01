/**
 * Submarines: one for each team in a carrier battle, hidden under the water near the enemy carrier. Every minute or so it
 * comes up, sends two torpedoes at the carrier and dives again. Nobody sees it while it is down. What finds it is the
 * sonar of a helicopter that stays low and slow over the water, and what sinks it there is a torpedo dropped from one.
 * While it is up, anything that can hurt a ship can hurt it too.
 */
import { MISSILES, type MissileSpec, TORPEDO } from './combat.ts';
import { DT, MODE } from './flight.ts';
import { JETS } from './jets.ts';
import type { Team } from './map.ts';
import { type Vec3, add, addScaled, clamp, dist, lerp3, norm, qAxis, scale, segmentDistance, sub, turnToward, unrotate, v3 } from './math.ts';
import { HALF, type Terrain } from './terrain.ts';
import { type ShipBox, type ShipState, aimPoint, boxEntry, shipHit } from './ships.ts';
import { type Jet, type Missile, NO_TARGET, type WeaponName, type World } from './world.ts';

/** They share the range of target ids with the ships and come after them. */
export const SUB_ID = 206;
export const isSub = (id: number): boolean => id === SUB_ID || id === SUB_ID + 1;
export const subTeam = (id: number): Team => (id - SUB_ID) as Team;
export const SUB_NAMES: Record<Team, string> = { 0: 'USS Marlin', 1: 'Sevryuga' };
/** Sizes in metres, for both. `pos` is on the axis of the hull, in the middle. The boxes are in its own axes: x to starboard, y up, z to the bow. */
export const SUB_LENGTH = 118, SUB_BEAM = 11;
const BOXES: ShipBox[] = [{ x: 0, y: -5.2, z: 0, w: SUB_BEAM, h: 10.4, l: SUB_LENGTH }, { x: 0, y: 4, z: 17, w: 4, h: 7.5, l: 13 }];

export const SUB = {
  health: 260,
  /** Depth of the axis of the hull: on patrol, and up. Then the sail and the back of the hull are out of the water. */
  deep: -40, up: -3.6, /** Above the sea bed. */ clear: 16,
  /** m/s, and radians a second. */
  patrol: 8, sprint: 14, creep: 4, turn: 0.07, rise: 3.8,
  /** Metres from the enemy carrier between which it prowls, and from which it attacks. */
  near: 1300, far: 2700,
  /** Seconds until the first attack, between attacks, and until the next boat comes after one is sunk. */
  first: 55, every: 78, back: 90,
  /** Seconds it stays up, and when in that time the torpedoes leave. */
  stay: 11, shots: [2, 5],
  /** Seconds that everybody on the other side sees where it is after it has fired, and metres from which a pilot sees it on the surface. */
  flash: 6, sight: 2200,
  /** Chance that it fools a torpedo that comes near, once for each. */
  decoy: 0.3,
};
/** What it fires. It runs straight and slowly, and leaves a wake to see. */
export const SUB_TORPEDO: MissileSpec = { ...MISSILES[TORPEDO], name: 'Heavy torpedo', targets: ['ship'], maxSpeed: 46, accel: 12, life: 90, burnTime: 90, turnRate: 0.35, shipDamage: 180 };
export const SONAR = {
  /** Metres above the water and m/s below which a helicopter lowers it. */
  height: 48, speed: 13,
  /** Seconds until it listens, and between pings. */
  lower: 3, every: 3,
  /** Metres within which it finds a boat, and within which it only hears that one is about. */
  sure: 1300, faint: 2600,
  /** Seconds that a contact lasts without another ping. */
  hold: 7,
  /** How well the computer's crews listen, compared with a person. */
  crew: 0.62,
};
/** How an air-dropped torpedo looks around by itself: metres, and the turn of its circles in radians a second. */
const SEEK = { range: 650, circle: 0.3, hit: 7 };

export type SubState = 'patrol' | 'up' | 'sunk';
/** Where the other side looks for it: somewhere in a circle, which grows while nobody hears it. */
export interface Datum { x: number; z: number; r: number }
export interface Sub {
  id: number; team: Team; pos: Vec3; heading: number; pitch: number; speed: number; health: number; max: number;
  state: SubState; goal: Vec3; /** Match time of the next attack, of reaching the surface, and of sinking. */ attackAt: number; upAt: number; sunkAt: number;
  fired: number; /** Until then the other side knows exactly where it is, and it runs away. */ foundUntil: number; fleeUntil: number; datum: Datum | null;
}
export interface SubSnap { pos: Vec3; heading: number; pitch: number; /** 0..1 */ health: number; /** The other side knows where it is. */ found: boolean; /** Seconds since it was sunk, or -1. */ sunkFor: number; datum: Datum | null }

const hasSubs = (w: World): boolean => w.mode === 'carriers' && !w.training && !w.mission && (w.rules.subs ?? w.teamSize >= 3);
export function newSubs(w: World, random: () => number): Sub[] { return hasSubs(w) ? ([0, 1] as Team[]).map((t) => launch(w, t, random, SUB.first + t * 6)) : []; }
const enemyCarrier = (w: World, s: Sub): ShipState => w.carrier(s.team === 0 ? 1 : 0);
/** Deep enough to hide in, all the way, and not off the map. */
function swims(t: Terrain, a: Vec3, b: Vec3, depth = -44): boolean {
  if (Math.max(Math.abs(b.x), Math.abs(b.z)) > HALF - 250) return false; const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 60) + 1;
  for (let i = 0; i <= n; i++) if (t.height(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n) > depth) return false; return true;
}
function launch(w: World, team: Team, random: () => number, wait: number): Sub {
  const s: Sub = { id: SUB_ID + team, team, pos: v3(), heading: 0, pitch: 0, speed: SUB.patrol, health: SUB.health, max: SUB.health, state: 'patrol', goal: v3(), attackAt: w.time + wait, upAt: 0, sunkAt: -1, fired: 0, foundUntil: -1, fleeUntil: -1, datum: null };
  const c = enemyCarrier(w, s); let best = v3(c.x + Math.sign(c.x) * SUB.near, 0, c.z), far = 0;
  for (let i = 0; i < 24; i++) { const p = around(c, random, SUB.far); if (swims(w.terrain, p, p) && dist(p, v3(c.x, 0, c.z)) > far) { far = dist(p, v3(c.x, 0, c.z)); best = p; } }
  s.pos = v3(best.x, SUB.deep, best.z); s.heading = random() * 6.28; s.goal = { ...best }; return s;
}
function around(c: { x: number; z: number }, random: () => number, reach: number): Vec3 { const a = random() * Math.PI * 2, r = SUB.near + random() * (reach - SUB.near); return v3(c.x + Math.sin(a) * r, 0, c.z + Math.cos(a) * r); }
/** Whether a torpedo from here gets to the carrier, past land and the destroyers. */
function open(w: World, s: Sub, c: ShipState): boolean {
  const from = v3(s.pos.x, 0, s.pos.z), to = aimPoint(c, from), d = Math.hypot(to.x - from.x, to.z - from.z); if (d < SUB.near * 0.75 || d > SUB.far + 300) return false;
  to.y = 2; from.y = 2; return swims(w.terrain, from, to, -11) && !w.ships.some((o) => o !== c && o.sunkAt === null && shipHit(o, from, to, 40)) && !w.ships.some((o) => Math.hypot(o.x - s.pos.x, o.z - s.pos.z) < 420);
}
function newGoal(w: World, s: Sub, random: () => number, least = 500): void {
  const c = enemyCarrier(w, s); for (let i = 0; i < 30; i++) { const p = around(c, random, SUB.far); if (Math.hypot(p.x - s.pos.x, p.z - s.pos.z) > least * (1 - i / 40) && swims(w.terrain, s.pos, p)) { s.goal = p; return; } }
  s.goal = v3(c.x + Math.sign(c.x) * SUB.near, 0, c.z); // Hemmed in by the shore: back to the open sea behind the carrier, with `steer` keeping it off the land
}

/** What can be hit of it. Under water it takes a torpedo, and on the surface whatever hits a ship. */
export const surfaced = (s: Pick<Sub, 'pos'>): boolean => s.pos.y > -9;
export const subFound = (w: World, s: Sub): boolean => s.state !== 'sunk' && w.time < s.foundUntil;
/** The other side learns where it is, to within `r` metres. */
function reveal(w: World, s: Sub, r: number, hold: number, random: () => number): void {
  if (hold > 0) s.foundUntil = Math.max(s.foundUntil, w.time + hold); if (s.datum && s.datum.r < r) return;
  const a = random() * Math.PI * 2, off = r * 0.75 * Math.sqrt(random()); s.datum = { x: s.pos.x + Math.sin(a) * off, z: s.pos.z + Math.cos(a) * off, r };
}
/** Where a straight move from `a` to `b` meets the boat, or null. */
export function subHit(s: Pick<Sub, 'pos' | 'heading'>, a: Vec3, b: Vec3, pad = 0): Vec3 | null {
  if (Math.hypot(a.x - s.pos.x, a.z - s.pos.z) > SUB_LENGTH + pad + dist(a, b)) return null; const q = qAxis(v3(0, 1, 0), s.heading), p = unrotate(q, sub(a, s.pos)), e = unrotate(q, sub(b, s.pos)); let first = Infinity;
  for (const k of BOXES) first = Math.min(first, boxEntry(p, e, k, pad) ?? Infinity); return first <= 1 ? lerp3(a, b, first) : null;
}
export function damageSub(w: World, s: Sub, amount: number, by: number, weapon: WeaponName, at: Vec3): void {
  if (w.phase !== 'live' || s.state === 'sunk' || w.ships.some((o) => o.kind === 'carrier' && o.sunkAt !== null)) return;
  s.health = Math.max(0, s.health - amount); w.events.push({ t: 'hit', by, victim: s.id, damage: Math.round(amount), weapon, at: { ...at } });
  if (s.health > 0) { if (s.state === 'up') dive(w, s); s.fleeUntil = w.time + 14; return; }
  s.state = 'sunk'; s.sunkAt = w.time; s.datum = null; w.events.push({ t: 'sunk', id: s.id, by });
}
function dive(w: World, s: Sub): void { s.state = 'patrol'; s.attackAt = Math.max(s.attackAt, w.time + SUB.every * 0.5); s.fleeUntil = Math.max(s.fleeUntil, w.time + 12); s.goal = { ...s.pos }; }

/** One tick of both boats. */
export function stepSubs(w: World, random: () => number): void {
  if (w.phase !== 'live') return;
  for (const s of w.subs) {
    if (s.state === 'sunk') { if (w.time - s.sunkAt > SUB.back) Object.assign(s, launch(w, s.team, random, SUB.first * 0.6)); else sink(w, s); continue; }
    const c = enemyCarrier(w, s), fleeing = w.time < s.fleeUntil, sunk = w.ships.some((o) => o.kind === 'carrier' && o.sunkAt !== null);
    if (s.datum) { s.datum.r += (w.time < s.foundUntil ? 0 : s.speed + 5) * DT; if (w.time < s.foundUntil) s.datum = { x: s.pos.x, z: s.pos.z, r: 60 }; else if (s.datum.r > 1500) s.datum = null; }
    // A torpedo that hunts it: away from there, and perhaps a decoy.
    for (const m of w.missiles) if (m.target === s.id && m.spec === undefined && MISSILES[m.type].class === 'torpedo' && m.wet && !m.decoy && !m.lastSalvo && dist(m.pos, s.pos) < 420) {
      m.lastSalvo = 1; s.fleeUntil = w.time + 12; if (s.state === 'up') dive(w, s); const away = norm(v3(s.pos.x - m.pos.x, 0, s.pos.z - m.pos.z)), p = addScaled({ ...s.pos }, away, 700); if (swims(w.terrain, s.pos, p)) s.goal = p;
      if (random() < SUB.decoy) { m.decoy = { ...s.pos }; w.events.push({ t: 'boom', kind: 'splash', pos: v3(s.pos.x, 0, s.pos.z) }); }
    }
    let depth = Math.max(SUB.deep, w.terrain.height(s.pos.x, s.pos.z) + SUB.clear), speed = fleeing ? SUB.sprint : SUB.patrol;
    if (s.state === 'patrol') {
      if (Math.hypot(s.goal.x - s.pos.x, s.goal.z - s.pos.z) < 130) newGoal(w, s, random, fleeing ? 900 : 500);
      if (!sunk && w.time > s.attackAt && !fleeing && w.tick % 30 === 0 && open(w, s, c)) { s.state = 'up'; s.fired = 0; s.upAt = 0; }
    } else {
      depth = SUB.up; speed = SUB.creep; if (!s.upAt && s.pos.y > SUB.up - 0.5) s.upAt = w.time; const up = s.upAt ? w.time - s.upAt : -1;
      if (s.fired < SUB.shots.length && up > SUB.shots[s.fired]) fire(w, s, c, random);
      if (up > SUB.stay || sunk) { s.attackAt = w.time + SUB.every * (0.9 + random() * 0.2); dive(w, s); }
    }
    // Pilots who pass close see it while it is up.
    if (surfaced(s) && w.tick % 15 === 0 && [...w.jets.values()].some((j) => j.alive && j.team !== s.team && dist(j.flight.pos, s.pos) < SUB.sight && w.terrain.clear(j.flight.pos.x, j.flight.pos.y, j.flight.pos.z, s.pos.x, 4, s.pos.z))) reveal(w, s, 60, 2, random);
    steer(w.terrain, s, depth, speed);
  }
  for (const j of w.jets.values()) listen(w, j, random);
}
/** Where the sea bed gets too near ahead it turns to the deeper side, whatever else it wants, and it never sails onto the shore. */
function steer(t: Terrain, s: Sub, depth: number, speed: number): void {
  const bed = (a: number, d: number) => t.height(s.pos.x + Math.sin(s.heading + a) * d, s.pos.z + Math.cos(s.heading + a) * d), shoal = Math.max(bed(0, 130), bed(0, 260)) > -46;
  if (shoal) { const side = Math.max(bed(0.9, 130), bed(0.9, 260)) < Math.max(bed(-0.9, 130), bed(-0.9, 260)) ? 1 : -1; s.heading += side * SUB.turn * DT * (s.state === 'patrol' ? 1.6 : 0.6); speed = Math.min(speed, 5); if (bed(0, SUB_LENGTH / 2 + 15) > -26) { speed = 0; s.speed *= 1 - DT; } }
  const off = Math.atan2(s.goal.x - s.pos.x, s.goal.z - s.pos.z) - s.heading, turn = Math.atan2(Math.sin(off), Math.cos(off)); if (s.state === 'patrol' && !shoal) s.heading += clamp(turn * 0.5, -SUB.turn, SUB.turn) * DT;
  s.speed += clamp(speed - s.speed, -1.5 * DT, 1.5 * DT); const lift = clamp((depth - s.pos.y) * 0.5, -SUB.rise, SUB.rise); s.pos.y += lift * DT; s.pitch += (Math.atan2(lift, Math.max(5, s.speed)) * 0.35 - s.pitch) * DT * 0.6;
  s.pos.x += Math.sin(s.heading) * s.speed * DT; s.pos.z += Math.cos(s.heading) * s.speed * DT;
}
/** Blows up to the surface, bow first, and goes down by the stern. */
function sink(w: World, s: Sub): void {
  const t = w.time - s.sunkAt, up = t < 16; s.speed = Math.max(0, s.speed - DT); s.pitch += ((up ? 0.3 : 0.75) - s.pitch) * DT * 0.25; s.pos.y += up ? (SUB.up - s.pos.y) * DT * 0.45 : Math.max(-3.4, -(t - 16) * 0.3) * DT; s.pos.x += Math.sin(s.heading) * s.speed * DT; s.pos.z += Math.cos(s.heading) * s.speed * DT;
}
function fire(w: World, s: Sub, c: ShipState, random: () => number): void {
  const ahead = v3(Math.sin(s.heading), 0, Math.cos(s.heading)), pos = addScaled({ ...s.pos }, ahead, SUB_LENGTH / 2 + 4), goal = aimPoint(c, pos), side = s.fired % 2 ? 40 : -40; pos.y = -5; s.fired++;
  const q = norm(v3(goal.x - pos.x, 0, goal.z - pos.z)), m = w.addMissile({ type: TORPEDO, owner: s.id, team: s.team, target: c.id, pos, dir: q, speed: 16, spec: SUB_TORPEDO });
  m.wet = true; m.decoy = null; m.aside = side; w.events.push({ t: 'torpedo', sub: s.id, target: c.id, pos: { ...pos } }); reveal(w, s, 60, SUB.flash, random);
}

// --- Sonar ------------------------------------------------------------------
/** Whether a helicopter is where it can lower its sonar. */
export function dips(w: Pick<World, 'terrain' | 'mode'>, j: { type: Jet['type']; pos: Vec3; vel: Vec3; mode: number }): boolean {
  return w.mode === 'carriers' && !!JETS[j.type].helicopter && j.mode === MODE.air && j.pos.y < SONAR.height && Math.hypot(j.vel.x, j.vel.y, j.vel.z) < SONAR.speed && w.terrain.height(j.pos.x, j.pos.z) < -6;
}
function listen(w: World, j: Jet, random: () => number): void {
  if (!w.subs.length || !j.alive || !JETS[j.type].helicopter) { j.sonar = 0; return; }
  if (!dips(w, { type: j.type, ...j.flight })) { j.sonar = Math.max(0, Math.min(j.sonar, SONAR.lower) - DT * 2); return; }
  const was = j.sonar; j.sonar += DT; if (j.sonar < SONAR.lower || Math.floor((was - SONAR.lower) / SONAR.every) === Math.floor((j.sonar - SONAR.lower) / SONAR.every) && was >= SONAR.lower) return;
  const s = w.subs[j.team === 0 ? 1 : 0], d = s.state === 'sunk' ? Infinity : Math.hypot(s.pos.x - j.flight.pos.x, s.pos.z - j.flight.pos.z) / (j.bot && !j.away ? SONAR.crew : 1), heard = d < SONAR.sure ? 2 : d < SONAR.faint ? 1 : 0;
  if (heard === 2) reveal(w, s, 60, SONAR.hold, random); else if (heard === 1) reveal(w, s, 250 + d * 0.16, 0, random);
  w.events.push({ t: 'ping', id: j.id, heard });
}

// --- Torpedoes --------------------------------------------------------------
/** One tick of a torpedo: it falls into the water on a parachute, then looks for a boat or runs at its ship. False once it is gone. */
export function stepTorpedo(w: World, m: Missile, spec: MissileSpec): boolean {
  const from = { ...m.pos }, floor = w.terrain.height(m.pos.x, m.pos.z);
  if (!m.wet) {
    const v = scale(m.dir, m.speed), k = Math.exp(-DT * 0.9); v.x *= k; v.z *= k; v.y = Math.max(-24, v.y - 9.81 * DT); m.speed = Math.max(1, Math.hypot(v.x, v.y, v.z)); m.dir = scale(v, 1 / m.speed); addScaled(m.pos, v, DT);
    if (floor > -4 ? m.pos.y < Math.max(0, floor) : false) { w.events.push({ t: 'boom', kind: floor > 0 ? 'rocket' : 'splash', pos: { ...m.pos } }); return false; }
    if (w.ships.some((o) => shipHit(o, from, m.pos))) { w.events.push({ t: 'boom', kind: 'rocket', pos: { ...m.pos } }); return false; }
    if (m.pos.y < 0) { m.wet = true; m.age = 0; m.speed = 12; const a = Math.atan2(m.dir.x, m.dir.z); m.dir = norm(v3(Math.sin(a), -0.4, Math.cos(a))); w.events.push({ t: 'boom', kind: 'splash', pos: v3(m.pos.x, 0, m.pos.z) }); }
    return true;
  }
  m.speed = Math.min(spec.maxSpeed, m.speed + spec.accel * DT); let aim: Vec3 | null = null;
  if (m.target >= SUB_ID || m.target === NO_TARGET || m.decoy) {
    if (m.decoy) { aim = m.decoy; if (dist(m.pos, m.decoy) < 20) { m.decoy = null; m.target = NO_TARGET; m.lost = false; m.age = Math.max(m.age, spec.life - 8); } }
    else {
      const s = w.subs[m.team === 0 ? 1 : 0], d = s ? dist(s.pos, m.pos) : Infinity; if (s && s.state !== 'sunk' && (d < SEEK.range || (m.target === s.id && w.time < s.foundUntil))) { m.target = s.id; aim = { ...s.pos }; } else if (m.target !== NO_TARGET && d > SEEK.range * 1.4) m.target = NO_TARGET;
      if (s && s.state !== 'sunk' && m.target === s.id) {
        const ahead = v3(Math.sin(s.heading) * 50, 0, Math.cos(s.heading) * 50), a = sub(s.pos, ahead), b = add(s.pos, ahead), near = segmentDistance(m.pos, a, b); if (near.d < SEEK.hit) { w.events.push({ t: 'boom', kind: 'depth', pos: v3(m.pos.x, Math.min(0, m.pos.y), m.pos.z) }); damageSub(w, s, spec.shipDamage, m.owner, 'torpedo', m.pos); return false; }
      }
    }
  } else { const c = w.ships.find((o) => o.id === m.target); if (c) { const p = aimPoint(c, m.pos), d = Math.hypot(p.x - m.pos.x, p.z - m.pos.z), q = norm(v3(p.x - m.pos.x, 0, p.z - m.pos.z)), k = (m.aside ?? 0) * clamp((d - 300) / 900, 0, 1); aim = v3(p.x + q.z * k, -4, p.z - q.x * k); } }
  // With nothing to go for it circles.
  if (!aim) { const a = Math.atan2(m.dir.x, m.dir.z) + 0.5; aim = add(m.pos, v3(Math.sin(a) * 60, clamp(-26 - m.pos.y, -14, 14), Math.cos(a) * 60)); }
  m.dir = turnToward(m.dir, norm(sub(aim, m.pos)), (m.target === NO_TARGET ? SEEK.circle : spec.turnRate) * DT); addScaled(m.pos, m.dir, m.speed * DT); m.pos.y = Math.min(-2, m.pos.y);
  if (w.terrain.height(m.pos.x, m.pos.z) > m.pos.y) { w.events.push({ t: 'boom', kind: 'splash', pos: v3(m.pos.x, 0, m.pos.z) }); return false; }
  if (m.owner >= SUB_ID && m.owner < NO_TARGET) for (const o of w.ships) { if (o.team === m.team || o.sunkAt !== null) continue; const at = shipHit(o, v3(from.x, 2, from.z), v3(m.pos.x, 2, m.pos.z), 1); if (at) { at.y = 0; w.events.push({ t: 'boom', kind: 'depth', pos: at }); w.damageShip(o, spec.shipDamage, m.owner, 'torpedo', at); return false; } }
  return true;
}
/** The boats as a snapshot shows them, with their ids and teams. Empty where there are none. */
export interface SeenSub extends SubSnap { id: number; team: Team; name: string }
export const subsIn = (snap: { subs?: SubSnap[] }): SeenSub[] => (snap.subs ?? []).map((s, i) => ({ ...s, id: SUB_ID + i, team: i as Team, name: SUB_NAMES[i as Team] }));
export const snapSubs = (w: World): SubSnap[] => w.subs.map((s) => ({ pos: { ...s.pos }, heading: s.heading, pitch: s.pitch, health: s.health / s.max, found: subFound(w, s), sunkFor: s.state === 'sunk' ? w.time - s.sunkAt : -1, datum: s.datum && { ...s.datum } }));
