/**
 * Boarding the enemy carrier, in a solo carrier battle. A pilot who has set a tiltrotor down on the enemy's deck gets out with four
 * soldiers, fights the crew's guards on foot and leaves charges at what the ship cannot do without. Each one costs the carrier a part of
 * its health. Not played online yet, so `protocol.ts` leaves it out.
 */
import { footing, fromDeck, toShip } from './deck.ts';
import { type Solid, Ground, SITES, type Site, type SiteId } from './deckwalk.ts';
import { DT, MODE } from './flight.ts';
import { CARRIERS, type Carrier, type Team } from './map.ts';
import { type Vec3, add, clamp, dist, forward, lerp, norm, scale, sub, v3 } from './math.ts';
import type { Difficulty } from './pilots.ts';
import { deckLift } from './sea.ts';
import type { Jet, World } from './world.ts';

export const BOARDING = {
  /** Soldiers who come along, guards on deck at the start, and how many more come up from below, one by one. */
  squad: 4, guards: 9, more: 12, moreEvery: 9,
  /** Health the carrier loses for each target, of its 5200, and the seconds to set a charge and until it goes off. */
  damage: 900, set: 2.2, fuse: 7, blast: 8,
  /** How near to the ramp someone has to be to get back in, and for how long to hold the button. */
  ramp: 3.6, enter: 0.5,
  /** Guards are on deck once the aircraft is this close. */
  near: 1500,
  /** A tiltrotor lower than this on its way to the deck is hard for ships' guns to hit, this much less likely. */
  skim: { height: 70, aim: 0.3 },
  /** What is left of a hit by another aircraft while it is that low and that close to the enemy's ships, so that the last kilometre is a dash and not a coin toss. */
  armour: { range: 2600, left: 0.3 },
};
export const SOLDIER = { radius: 0.32, tall: 1.8, low: 1.2, health: 100, walk: 3.9, aim: 2.3, crouch: 1.9, sprint: 6.6, run: 5.2, jump: 4.3 };
export const RIFLE = { mag: 30, rate: 11, reload: 2, reach: 220, damage: 27, head: 2.6, /** Half the cone of fire in radians: from the hip, down the sights, and more while moving. */ hip: 0.024, sights: 0.0022, moving: 0.02 };
/** How well guards shoot: seconds until they react, half the cone of their fire in radians, and the damage of a round that hits the player. */
const GUARD: Record<Difficulty, { react: number; cone: number; damage: number }> = { easy: { react: 1.2, cone: 0.055, damage: 5 }, normal: { react: 0.9, cone: 0.044, damage: 7 }, hard: { react: 0.65, cone: 0.034, damage: 9 }, elite: { react: 0.45, cone: 0.027, damage: 11 } };

/** What a player on foot is doing. Heading and pitch are where they look, in the world. */
export interface Walk { x: number; z: number; yaw: number; pitch: number; fire: boolean; aim: boolean; sprint: boolean; crouch: boolean; jump: boolean; reload: boolean; /** Held to set a charge, and to get out or back in. */ use: boolean; /** How far off a shot may be, in radians, and still be drawn onto its target. For thumbs. */ help: number }
export const standing = (yaw = 0): Walk => ({ x: 0, z: 0, yaw, pitch: 0, fire: false, aim: false, sprint: false, crouch: false, jump: false, reload: false, use: false, help: 0 });

interface Mind { post: Vec3; site: SiteId | null; /** Who they fight, since when they have seen them, and where they last did. */ foe: number; seen: number; lost: number; last: Vec3 | null; path: Vec3[]; goal: Vec3 | null; think: number; burst: number; wait: number; stay: number; hide: number }
export interface Soldier {
  id: number; team: Team; name: string; /** The player's jet, for the one they play. */ pilot: number | null; mind: Mind | null;
  /** Feet, in deck axes, which go up and down with the deck. */ pos: Vec3; vel: Vec3; /** From the bow to starboard, and up. */ heading: number; pitch: number; crouch: number; aim: number; sprinting: boolean;
  health: number; hurtAt: number; /** Match time at which they fell. */ downAt: number | null; mag: number; reload: number; cool: number; firedAt: number; air: boolean;
}
export interface SoldierSnap { id: number; team: Team; name: string; mine: boolean; pos: Vec3; heading: number; pitch: number; speed: number; crouch: number; firing: boolean; health: number; /** Seconds since they fell, or -1. */ down: number }
export interface SiteSnap { id: SiteId; name: string; pos: Vec3; state: 'whole' | 'set' | 'gone'; /** Seconds left on the fuse. */ left: number }
/** Everything about the player's own soldier that the others don't show. */
export interface OnFoot { id: number; eye: Vec3; aim: number; health: number; mag: number; reload: number; sprinting: boolean; speed: number; air: boolean; /** What the use button does here, how far along it is, and where. */ use: 'set' | 'enter' | null; held: number; site: SiteId | null; ramp: Vec3; squad: number }
export interface BoardingSnap { team: Team; soldiers: SoldierSnap[]; sites: SiteSnap[]; guards: number; /** Null while nobody is out. */ foot: OnFoot | null }

interface Target extends Site { state: SiteSnap['state']; blowAt: number; by: number }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const tallOf = (s: Soldier): number => lerp(SOLDIER.tall, SOLDIER.low, s.crouch);
const eyeOf = (s: Soldier): Vec3 => v3(s.pos.x, s.pos.y + tallOf(s) - 0.14, s.pos.z);
const chestOf = (s: Soldier): Vec3 => v3(s.pos.x, s.pos.y + tallOf(s) * 0.72, s.pos.z);
/** A direction in the world as it runs along a deck that the sea tilts, so that a round goes where the sights point. Deck axes have no tilt of their own. */
const onDeck = (d: Vec3): Vec3 => norm(v3(d.x, d.y - deckLift(d.x, d.z).lift + deckLift(0, 0).lift, d.z));
const look = (yaw: number, pitch: number): Vec3 => v3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const flat = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Where the ramp of a tiltrotor ends, in metres from its middle, and the part of it nobody can walk through. */
const RAMP = -7.4, BODY = { w: 3, l: 10.6, h: 2.6, z: 1.3 };
/** Places guards come up from below, out of sight. */
const STAIRS: Vec3[] = [v3(27.6, 0, -87.5), v3(19.6, 0, -84), v3(31.5, 0, -124), v3(32, 0, 16), v3(31.8, 0, -66), v3(22, 0, 52)];
const NAMES = ['Reyes', 'Kowalski', 'Adeyemi', 'Novak', 'Brandt', 'Singh', 'Moreau', 'Okafor'];

/** The carrier a tiltrotor stands on, if it is the enemy's and it has come to rest. */
export function boardable(w: World, j: Jet): Carrier | null {
  if (!w.boards || w.mode !== 'carriers' || w.phase !== 'live' || !j.alive || !j.spec.tiltrotor || j.flight.mode === MODE.air || Math.hypot(j.flight.vel.x, j.flight.vel.z) > 1) return null;
  const on = footing(j.flight.pos); return on?.carrier && on.team !== j.team && w.carrier(on.team).sunkAt === null ? on.carrier : null;
}

/** The fight on one carrier. It is there from the first time a tiltrotor comes near until the match ends. */
export class Boarding {
  readonly carrier: Carrier; /** Who is boarding. */ readonly team: Team; soldiers: Soldier[] = []; private ground = new Ground(); private next = 1; private more = BOARDING.more; private moreAt = 0;
  readonly sites: Target[] = SITES.map((s) => ({ ...s, state: 'whole', blowAt: 0, by: 255 }));
  /** The player who is out on deck. */ pilot: number | null = null; private held = 0; private wasUsing = true; private random: () => number; private skill: (typeof GUARD)[Difficulty];
  constructor(w: World, carrier: Carrier, random: () => number) {
    this.carrier = carrier; this.team = carrier.team ? 0 : 1; this.random = random; this.skill = GUARD[w.rules.difficulty ?? 'normal'];
    for (let i = 0; i < BOARDING.guards; i++) { const s = this.sites[i % 3], post = this.around(s, 3 + random() * 6); this.recruit(carrier.team, post, random() * 6.28, { post, site: s.id }); }
  }
  /** Somewhere to stand near a target. */
  private around(s: { x: number; z: number }, far: number): Vec3 {
    for (let i = 0; i < 30; i++) { const a = this.random() * 6.28, p = v3(s.x + Math.sin(a) * far, 0, s.z + Math.cos(a) * far), q = { ...p }; this.ground.clear(q, 0.5); if (flat(p, q) < 0.1 && (s.z !== SITES[1].z || this.ground.path(p, v3(s.x, 0, s.z + 2)).length < 3)) return p; } return v3(s.x - 5, 0, s.z);
  }
  private recruit(team: Team, pos: Vec3, heading: number, mind: Partial<Mind> | null, pilot: number | null = null, name = ''): Soldier {
    const s: Soldier = {
      id: this.next++, team, name, pilot, pos: { ...pos }, vel: v3(), heading, pitch: 0, crouch: 0, aim: 0, sprinting: false, health: SOLDIER.health, hurtAt: -99, downAt: null, mag: RIFLE.mag, reload: 0, cool: 0, firedAt: -99, air: false,
      mind: mind && { post: { ...pos }, site: null, foe: 0, seen: 0, lost: 0, last: null, path: [], goal: null, think: this.random() * 0.5, burst: 0, wait: 0, stay: 0, hide: 0, ...mind },
    }; this.soldiers.push(s); return s;
  }
  private get me(): Soldier | undefined { return this.soldiers.find((s) => s.pilot !== null); }
  private heading(j: Jet): number { const f = forward(j.flight.rot); return Math.atan2(f.x, f.z) - this.carrier.heading; }
  private ramp(j: Jet): Vec3 { const a = this.heading(j), p = toShip(this.carrier, j.flight.pos); return v3(p.x + Math.sin(a) * RAMP, 0, p.z + Math.cos(a) * RAMP); }

  /** Down the ramp. */
  land(w: World, j: Jet): void {
    const a = this.heading(j), p = toShip(this.carrier, j.flight.pos), body: Solid = { x: p.x + Math.sin(a) * BODY.z, z: p.z + Math.cos(a) * BODY.z, w: BODY.w, l: BODY.l, h: BODY.h, yaw: a }; this.ground = new Ground([body]);
    const out = this.ramp(j), at = (x: number, z: number): Vec3 => { const q = v3(out.x + x * Math.cos(a) + z * Math.sin(a), 0, out.z - x * Math.sin(a) + z * Math.cos(a)); this.ground.clear(q, SOLDIER.radius); return q; };
    this.soldiers = this.soldiers.filter((s) => s.team !== this.team); this.recruit(this.team, at(0, -4.1), a + Math.PI, null, j.id, j.name);
    for (let i = 0; i < j.squad; i++) this.recruit(this.team, at(i % 2 ? 1.5 : -1.5, -2.6 + (i >> 1) * 1.6), a + Math.PI, {}, null, NAMES[(i + w.tick) % NAMES.length]);
    for (const s of this.soldiers) if (s.mind && s.team !== this.team) { const d = flat(s.pos, out); s.mind.last = d < 38 ? { ...out } : null; s.mind.lost = -d / 12; } // A tiltrotor is hard to miss
    this.pilot = j.id; this.held = 0; this.wasUsing = true; j.firing = false; j.protectUntil = Infinity; w.events.push({ t: 'foot', id: j.id, out: true });
  }
  /** Back into the aircraft, with whoever is left. */
  private leave(w: World, j: Jet): void { j.squad = this.standing().length; this.clear(j); j.protectUntil = w.time + 6; w.events.push({ t: 'foot', id: j.id, out: false }); }
  private clear(j: Jet): void { this.soldiers = this.soldiers.filter((s) => s.team !== this.team); this.pilot = null; j.protectUntil = 0; }
  private standing(): Soldier[] { return this.soldiers.filter((s) => s.team === this.team && s.pilot === null && s.downAt === null); }

  step(w: World): void {
    if (w.phase !== 'live') return; const t = w.time, j = this.pilot === null ? undefined : w.jets.get(this.pilot), me = this.me;
    for (const s of this.sites) if (s.state === 'set' && t >= s.blowAt) this.blow(w, s);
    if (!j || !me) return; if (!j.alive) { this.clear(j); return; }
    if (this.more > 0 && t >= this.moreAt && this.soldiers.filter((s) => s.team !== this.team && s.downAt === null).length < BOARDING.guards) this.reinforce(t, me);
    this.soldiers = this.soldiers.filter((s) => s.downAt === null || t - s.downAt < 25);
    this.control(w, j, me); for (const s of this.soldiers) if (s.mind && s.downAt === null) this.decide(w, s, s.mind, me);
    if (this.pilot !== null && me.health <= 0) { w.fallOnFoot(j); this.clear(j); }
  }
  private reinforce(t: number, me: Soldier): void {
    this.moreAt = t + BOARDING.moreEvery; const hidden = STAIRS.filter((p) => flat(p, me.pos) > 14 && !this.soldiers.some((s) => s.team === this.team && s.downAt === null && this.ground.sees(eyeOf(s), v3(p.x, 1.5, p.z)))); if (!hidden.length) return;
    const from = hidden.sort((a, b) => flat(a, me.pos) - flat(b, me.pos))[0], left = this.sites.filter((s) => s.state !== 'gone'), site = left.sort((a, b) => flat(v3(a.x, 0, a.z), me.pos) - flat(v3(b.x, 0, b.z), me.pos))[0]; this.more--;
    this.recruit(this.carrier.team, from, 0, { post: site ? this.around(site, 4 + this.random() * 5) : from, site: site?.id ?? null, last: { ...me.pos }, lost: 0 });
  }

  /** The player's own soldier. */
  private control(w: World, j: Jet, s: Soldier): void {
    const i = j.input.walk ?? standing(s.heading + this.carrier.heading); s.heading = wrap(i.yaw - this.carrier.heading); s.pitch = clamp(i.pitch, -1.45, 1.45);
    const moving = Math.hypot(i.x, i.z), push = Math.min(1, moving), sprint = i.sprint && i.z > 0.5 && !i.crouch && !i.aim && !i.fire && s.reload <= 0; s.sprinting = sprint; s.crouch = clamp(s.crouch + (i.crouch ? DT : -DT) / 0.16, 0, 1); s.aim = clamp(s.aim + (i.aim && s.reload <= 0 && !sprint ? DT : -DT) / 0.16, 0, 1);
    const speed = push * (sprint ? SOLDIER.sprint : lerp(lerp(SOLDIER.walk, SOLDIER.aim, s.aim), SOLDIER.crouch, s.crouch)), a = s.heading, k = moving > 0.01 ? speed / moving : 0; if (i.jump && !s.air && s.crouch < 0.3) { s.vel.y = SOLDIER.jump; s.air = true; }
    this.walk(s, (i.x * Math.cos(a) + i.z * Math.sin(a)) * k, (i.z * Math.cos(a) - i.x * Math.sin(a)) * k, s.air ? 3 : 14);
    if (w.time - s.hurtAt > 4.5) s.health = Math.min(SOLDIER.health, s.health + 22 * DT);
    this.load(s, i.reload); if (i.fire && !sprint && this.ready(s)) {
      const cone = lerp(RIFLE.hip, RIFLE.sights, s.aim) * (1 - 0.35 * s.crouch) + (Math.hypot(s.vel.x, s.vel.z) / SOLDIER.walk) * RIFLE.moving * (1 - s.aim * 0.8); let dir = onDeck(look(s.heading, s.pitch)); const eye = eyeOf(s);
      if (i.help > 0) { let best = i.help; for (const f of this.soldiers) if (f.team !== s.team && f.downAt === null) { const to = norm(sub(chestOf(f), eye)), off = Math.acos(clamp(to.x * dir.x + to.y * dir.y + to.z * dir.z, -1, 1)); if (off < best && this.ground.sees(eye, chestOf(f))) { best = off; dir = to; } } }
      this.shoot(w, s, eye, dir, cone);
    }
    // One button for everything else: a charge, or the way back in.
    const use = this.useful(j, s), at = i.use && !(this.wasUsing && this.held === 0); if (!i.use) this.wasUsing = false; if (!at || !use) { this.held = 0; return; }
    this.held += DT; if (use.what === 'set' && this.held >= BOARDING.set) { use.site!.state = 'set'; use.site!.blowAt = w.time + BOARDING.fuse; use.site!.by = j.id; this.held = 0; this.wasUsing = true; w.events.push({ t: 'charge', id: j.id, site: use.site!.id, pos: this.world(v3(use.site!.x, use.site!.y, use.site!.z)), gone: false }); }
    else if (use.what === 'enter' && this.held >= BOARDING.enter) this.leave(w, j);
  }
  private useful(j: Jet, s: Soldier): { what: 'set' | 'enter'; site: Target | null } | null {
    const site = this.sites.find((o) => o.state === 'whole' && flat(o as unknown as Vec3, s.pos) < o.reach && (o.id !== 'computers' || this.ground.sees(eyeOf(s), v3(o.x, 1.5, o.z + 0.8)))); if (site) return { what: 'set', site };
    return flat(this.ramp(j), s.pos) < BOARDING.ramp ? { what: 'enter', site: null } : null;
  }
  private world(p: Vec3): Vec3 { return fromDeck(this.carrier, p); }

  private walk(s: Soldier, vx: number, vz: number, grip: number): void {
    const k = 1 - Math.exp(-DT * grip), was = { ...s.pos }; s.vel.x += (vx - s.vel.x) * k; s.vel.z += (vz - s.vel.z) * k; s.pos.x += s.vel.x * DT; s.pos.z += s.vel.z * DT; this.ground.clear(s.pos, SOLDIER.radius, tallOf(s));
    if (!s.air) { const dx = (s.pos.x - was.x) / DT, dz = (s.pos.z - was.z) / DT; if (Math.hypot(dx, dz) < Math.hypot(s.vel.x, s.vel.z)) { s.vel.x = dx; s.vel.z = dz; } }
    s.vel.y -= 11 * DT; s.pos.y += s.vel.y * DT; const floor = this.ground.floor(s.pos.x, s.pos.z, was.y); if (s.pos.y <= floor) { s.pos.y = floor; s.vel.y = 0; s.air = false; } else s.air = s.pos.y > floor + 0.05;
  }
  private load(s: Soldier, want: boolean): void { s.cool -= DT; if (s.reload > 0) { if ((s.reload -= DT) <= 0) { s.reload = 0; s.mag = RIFLE.mag; } } else if (s.mag === 0 || (want && s.mag < RIFLE.mag)) s.reload = RIFLE.reload; }
  private ready(s: Soldier): boolean { return s.reload <= 0 && s.cool <= 0 && s.mag > 0; }
  /** One round. What it hits is decided at once. */
  private shoot(w: World, s: Soldier, eye: Vec3, dir: Vec3, cone: number): void {
    s.cool = Math.max(0, s.cool) + 1 / RIFLE.rate; s.mag--; s.firedAt = w.time; const r = Math.sqrt(this.random()) * cone, a = this.random() * 6.28, side = norm(v3(dir.z, 0, -dir.x)), up = v3(dir.y * side.z, dir.z * side.x - dir.x * side.z, -dir.y * side.x), way = norm(add(dir, add(scale(side, Math.cos(a) * r), scale(up, Math.sin(a) * r))));
    const end = add(eye, scale(way, RIFLE.reach)); let t = this.ground.hit(eye, end), hit: Soldier | null = null, head = false; const wall = t < 1;
    for (const f of this.soldiers) {
      if (f.downAt !== null || f.team === s.team) continue; const dx = f.pos.x - eye.x, dz = f.pos.z - eye.z, ll = way.x * way.x + way.z * way.z, k = (dx * way.x + dz * way.z) / Math.max(1e-6, ll); if (k < 0 || k / RIFLE.reach > t) continue;
      const off = Math.hypot(dx - way.x * k, dz - way.z * k), y = eye.y + way.y * k - f.pos.y, tall = tallOf(f); if (y < 0 || y > tall + 0.04) continue; const top = y > tall - 0.3; if (off > (top ? 0.17 : 0.3)) continue; t = k / RIFLE.reach; hit = f; head = top;
    }
    const at = add(eye, scale(way, RIFLE.reach * t)); w.events.push({ t: 'shot', id: s.id, mine: s.pilot !== null, from: this.world(eye), to: this.world(at), hit: hit ? 'soldier' : wall ? 'wall' : 'none' });
    for (const o of this.soldiers) if (o.mind && o.team !== s.team && o.mind.foe === 0 && flat(o.pos, s.pos) < 48) { o.mind.last = { ...s.pos }; o.mind.lost = Math.min(o.mind.lost, 2); } // Everybody near hears it
    if (hit) { const own = s.pilot === null ? (s.team === this.team ? 20 : hit.pilot !== null ? this.skill.damage : 8) : RIFLE.damage; this.wound(w, hit, own * (head && (s.pilot !== null || hit.pilot === null) ? RIFLE.head : 1), s, head); }
  }
  private wound(w: World, s: Soldier, amount: number, by: Soldier | null, head = false): void {
    if (s.downAt !== null) return; s.health -= amount; s.hurtAt = w.time; w.events.push({ t: 'wound', id: s.id, by: by?.pilot ?? null, pilot: s.pilot, from: this.world(by?.pos ?? s.pos), damage: Math.round(amount), head });
    if (s.mind && by) { s.mind.last = { ...by.pos }; s.mind.lost = 0; } if (s.health > 0) return;
    s.health = 0; if (s.pilot !== null) return; s.downAt = w.time; s.vel = v3(); w.events.push({ t: 'fell', id: s.id, name: s.name, guard: s.team !== this.team, by: by?.pilot ?? null, head, pos: this.world(s.pos) });
  }
  private blow(w: World, s: Target): void {
    s.state = 'gone'; const at = v3(s.x, s.y, s.z), pos = this.world(at); w.events.push({ t: 'charge', id: s.by, site: s.id, pos, gone: true });
    for (const o of this.soldiers) { const d = dist(chestOf(o), at); if (d < BOARDING.blast && (d < 3 || this.ground.hit(at, chestOf(o)) > 0.3)) this.wound(w, o, 190 * (1 - d / BOARDING.blast), this.me ?? null); }
    w.damageShip(w.carrier(this.carrier.team), BOARDING.damage, s.by, 'charge', pos);
  }

  /** What a soldier without a player does: fight whoever is in sight, from behind something, and otherwise guard a target or follow the player. */
  private decide(w: World, s: Soldier, m: Mind, me: Soldier): void {
    const guard = s.team !== this.team, g = this.ground; m.think -= DT; m.wait -= DT; m.stay -= DT; m.hide -= DT; if (!guard && w.time - s.hurtAt > 6) s.health = Math.min(SOLDIER.health, s.health + 9 * DT);
    let foe = this.soldiers.find((o) => o.id === m.foe && o.downAt === null);
    if (m.think <= 0) {
      m.think = 0.3 + this.random() * 0.2; const eye = v3(s.pos.x, s.pos.y + SOLDIER.tall - 0.14, s.pos.z), alert = !guard || m.last !== null || m.foe !== 0; let best = Infinity, pick: Soldier | undefined;
      for (const o of this.soldiers) { if (o.team === s.team || o.downAt !== null) continue; const d = flat(o.pos, s.pos); if (d > (guard ? 70 : 85) || (!alert && d > 9 && Math.abs(wrap(Math.atan2(o.pos.x - s.pos.x, o.pos.z - s.pos.z) - s.heading)) > 1.1)) continue; const c = d * (o.pilot !== null ? 0.8 : 1) * (o.id === m.foe ? 0.7 : 1); if (c < best && (g.sees(eye, eyeOf(o)) || g.sees(eye, chestOf(o)))) { best = c; pick = o; } }
      if (pick) { if (pick.id !== m.foe) { m.foe = pick.id; m.seen = 0; m.wait = this.skill.react * (0.7 + this.random() * 0.8); } m.last = { ...pick.pos }; m.lost = 0; foe = pick; if (guard) for (const o of this.soldiers) if (o.mind && o.team === s.team && !o.mind.last && flat(o.pos, s.pos) < 30) { o.mind.last = { ...pick.pos }; o.mind.lost = 0; } }
      else { m.foe = 0; foe = undefined; if (m.last && (m.lost += 0.4) > (guard ? 12 : 3)) m.last = null; }
      this.plan(s, m, me, foe, guard);
    }
    // Walk.
    let vx = 0, vz = 0; const to = m.path[0], far = m.goal ? flat(s.pos, m.goal) : 0; if (to) { const d = flat(s.pos, to); if (d < (m.path.length > 1 ? 0.5 : 0.3)) m.path.shift(); else { const calm = !foe && !m.last && guard, v = calm ? 1.3 : !guard && !foe && far > 6 ? SOLDIER.sprint : foe ? (far > 5 ? SOLDIER.run : SOLDIER.walk) : SOLDIER.run * 0.9; vx = ((to.x - s.pos.x) / d) * v; vz = ((to.z - s.pos.z) / d) * v; } }
    for (const o of this.soldiers) if (o !== s && o.downAt === null) { const d = flat(o.pos, s.pos); if (d < 0.9 && d > 0.01) { vx += ((s.pos.x - o.pos.x) / d) * (0.9 - d) * 4; vz += ((s.pos.z - o.pos.z) / d) * (0.9 - d) * 4; } }
    this.walk(s, vx, vz, 10); const moving = Math.hypot(s.vel.x, s.vel.z), low = moving < 0.8 && ((foe && m.hide > 0) || s.reload > 0 || (!guard && !foe && me.crouch > 0.5)); s.crouch = clamp(s.crouch + (low ? DT : -DT) / 0.22, 0, 1);
    // Turn, and shoot.
    const eye = eyeOf(s), aim = foe ? norm(sub(chestOf(foe), eye)) : m.last && moving < 1 ? norm(sub(add(m.last, v3(0, 1.3, 0)), eye)) : moving > 0.5 ? v3(s.vel.x / moving, 0, s.vel.z / moving) : !guard ? look(me.heading + (s.id % 2 ? 0.6 : -0.6), 0) : look(s.heading + Math.sin(w.time * 0.4 + s.id) * DT * 0.8, 0);
    const turn = wrap(Math.atan2(aim.x, aim.z) - s.heading); s.heading = wrap(s.heading + clamp(turn, -DT * 7, DT * 7)); s.pitch += (Math.asin(clamp(aim.y, -1, 1)) - s.pitch) * (1 - Math.exp(-DT * 9)); this.load(s, !foe && !m.last && s.mag < 12);
    if (!foe) { m.burst = 0; return; } m.seen += DT; if (m.wait > 0 || Math.abs(turn) > 0.2 || moving > SOLDIER.walk + 0.6) return;
    if (m.burst <= 0) { if (!g.sees(eye, chestOf(foe)) && !g.sees(eye, eyeOf(foe))) return; m.burst = 3 + Math.floor(this.random() * 4); }
    if (!this.ready(s)) return; const steady = this.skill.cone * (guard ? 1 : 0.95) * (moving > 1 ? 1.7 : 1) * (1 + 0.9 * Math.exp(-m.seen * 0.7)) * (foe.pilot !== null && foe.sprinting ? 1.5 : 1);
    this.shoot(w, s, eye, norm(sub(g.sees(eye, chestOf(foe)) ? chestOf(foe) : eyeOf(foe), eye)), steady); s.cool += 0.04; if (--m.burst <= 0) { m.wait = 0.5 + this.random() * 1.1; if (this.random() < 0.55) m.hide = m.wait; }
  }
  /** Where to go next. */
  private plan(s: Soldier, m: Mind, me: Soldier, foe: Soldier | undefined, guard: boolean): void {
    let goal: Vec3 | null = null; const g = this.ground;
    if (foe) { // The best spot nearby: low cover toward the enemy that can be fired over
      if (m.stay > 0 && m.goal) return; m.stay = 3 + this.random() * 3.5; let best = Infinity; const eye = v3(foe.pos.x, 1.6, foe.pos.z), base = guard ? s.pos : me.pos;
      for (const n of g.nooks) { const d = flat(n, s.pos), from = flat(n, foe.pos); if (d > 16 || from < 7 || flat(n, base) > 18) continue; const c = d + Math.abs(from - 20) * 0.35 + this.random() * 3 + (this.soldiers.some((o) => o !== s && o.downAt === null && flat(o.mind?.goal ?? o.pos, n) < 1.2) ? 12 : 0); if (c < best && !g.sees(eye, v3(n.x, 0.8, n.z)) && g.sees(eye, v3(n.x, 1.62, n.z))) { best = c; goal = n; } }
      goal ??= v3(s.pos.x + (this.random() - 0.5) * 5, 0, s.pos.z + (this.random() - 0.5) * 5);
    } else if (guard) { if (m.last) { if (m.stay > 0 && m.goal) return; m.stay = 2.5; goal = flat(s.pos, m.last) > 12 ? m.last : m.post; } else { if (m.stay > 0) return; m.stay = 5 + this.random() * 7; goal = v3(m.post.x + (this.random() - 0.5) * 4, 0, m.post.z + (this.random() - 0.5) * 4); } }
    else { // Behind the player, two on either side
      const i = this.standing().indexOf(s), side = i % 2 ? 1 : -1, x = side * (1.7 + (i >> 1) * 1.1), z = -2 - (i >> 1) * 1.7, a = me.heading, at = v3(me.pos.x + x * Math.cos(a) + z * Math.sin(a), 0, me.pos.z - x * Math.sin(a) + z * Math.cos(a)); g.clear(at, 0.4); if (flat(at, s.pos) < 2.6 && g.straight(s.pos, at)) { m.goal = null; m.path = []; return; } goal = g.path(me.pos, at).length > 1 ? { ...me.pos } : at; if (flat(s.pos, me.pos) < 2.6 && goal !== at) { m.goal = null; m.path = []; return; }
    }
    if (m.goal && m.path.length && flat(goal, m.goal) < 1.2) return; goal = v3(goal.x, 0, goal.z); g.clear(goal, 0.36); m.goal = goal; m.path = g.path(s.pos, goal);
  }

  snapshot(w: World): BoardingSnap {
    const t = w.time, h = this.carrier.heading, j = this.pilot === null ? undefined : w.jets.get(this.pilot), me = this.me, use = j && me ? this.useful(j, me) : null;
    return {
      team: this.team, guards: this.more + this.soldiers.filter((s) => s.team !== this.team && s.downAt === null).length, sites: this.sites.map((s) => ({ id: s.id, name: s.name, pos: this.world(v3(s.x, s.y, s.z)), state: s.state, left: s.state === 'set' ? Math.max(0, s.blowAt - t) : 0 })),
      soldiers: this.soldiers.map((s) => ({ id: s.id, team: s.team, name: s.name, mine: s.pilot !== null, pos: this.world(s.pos), heading: wrap(s.heading + h), pitch: s.pitch, speed: Math.hypot(s.vel.x, s.vel.z), crouch: s.crouch, firing: t - s.firedAt < 0.09, health: s.health / SOLDIER.health, down: s.downAt === null ? -1 : t - s.downAt })),
      foot: j && me ? { id: me.id, eye: this.world(eyeOf(me)), aim: me.aim, health: Math.max(0, me.health / SOLDIER.health), mag: me.mag, reload: me.reload > 0 ? 1 - me.reload / RIFLE.reload : 0, sprinting: me.sprinting && Math.hypot(me.vel.x, me.vel.z) > 4.5, speed: Math.hypot(me.vel.x, me.vel.z), air: me.air, use: use?.what ?? null, held: use && this.held > 0 ? Math.min(1, this.held / (use.what === 'set' ? BOARDING.set : BOARDING.enter)) : 0, site: use?.site?.id ?? null, ramp: this.world(this.ramp(j)), squad: this.standing().length } : null,
    };
  }
}

/** Once a tick: guards turn out as a tiltrotor comes near, and its pilot can get out once it stands. Returns whether this pilot is on foot. */
export function stepBoarding(w: World, j: Jet, random: () => number): boolean {
  if (!w.boards || w.mode !== 'carriers' || j.bot || !j.spec.tiltrotor) return w.boarding?.pilot === j.id; const enemy = CARRIERS.find((c) => c.team !== j.team);
  if (!w.boarding && enemy && Math.hypot(enemy.x - j.flight.pos.x, enemy.z - j.flight.pos.z) < BOARDING.near) w.boarding = new Boarding(w, enemy, random);
  const b = w.boarding; if (!b) return false; if (b.pilot === j.id) return true; if (!j.input.walk?.use || j.prev.use || !boardable(w, j)) return false; b.land(w, j); return true;
}
