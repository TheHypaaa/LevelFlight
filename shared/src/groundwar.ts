/**
 * Ground attack: each team has three bases on its side of the map and wins by levelling the enemy's.
 * This file holds the targets, how they fight back, the scoring, and every number that tunes the mode.
 *
 * Base axes: metres, x to the right, z toward the middle of the map.
 */
import { MISSILES, type MissileSpec } from './combat.ts';
import { DT, MODE } from './flight.ts';
import type { Team } from './map.ts';
import { type Vec3, clamp, dist, len, lerp3, norm, qAxis, rotate, scale, sub, unrotate, v3 } from './math.ts';
import { boxEntry } from './ships.ts';
import { CLEARINGS, perMap } from './terrain.ts';
import type { Mark, WeaponName, World } from './world.ts';

export type SiteKind = 'radar' | 'sam' | 'flak' | 'fuel' | 'depot' | 'bunker' | 'truck';
/** How a weapon does its damage. Armour is a share of the damage that gets through each. */
export type Punch = 'gun' | MissileSpec['class'];

/** Everything to tune, in one place. */
export const GROUND_ATTACK = {
  /** Seconds in a match. When they run out, the higher score wins. */
  length: 480,
  /** Seconds from the last target to the final scores. */
  linger: 8,
  /** `points` of all the targets of one team add up to 100. */
  targets: {
    radar: { name: 'Radar', points: 14, health: 320, armour: { gun: 0.6, missile: 1, rocket: 1, bomb: 1 } },
    sam: { name: 'Missile launcher', points: 6, health: 140, armour: { gun: 1, missile: 1, rocket: 1, bomb: 1 } },
    flak: { name: 'Flak gun', points: 3, health: 100, armour: { gun: 1, missile: 1, rocket: 1, bomb: 1 } },
    fuel: { name: 'Fuel tank', points: 6, health: 190, armour: { gun: 0.7, missile: 1, rocket: 1, bomb: 1 } },
    depot: { name: 'Ammunition depot', points: 5, health: 380, armour: { gun: 0.3, missile: 0.8, rocket: 0.8, bomb: 1 } },
    bunker: { name: 'Command bunker', points: 17, health: 900, armour: { gun: 0, missile: 0.5, rocket: 0.35, bomb: 1 } },
    truck: { name: 'Truck', points: 2, health: 60, armour: { gun: 1, missile: 1, rocket: 1, bomb: 1 } },
  } satisfies Record<SiteKind, { name: string; points: number; health: number; armour: Record<Punch, number> }>,
  /** Damage of one round from a jet's gun. Other weapons have `groundDamage` in `combat.ts`. */
  gunDamage: 4,
  /** How much harder ground targets are to pick out for a radar missile than a jet, 0 to 1. Shortens its lock range. */
  clutter: 0.75,
  /** Fuel and ammunition go up with a bang that hurts what stands next to them. */
  chain: { fuel: { radius: 48, damage: 70 }, depot: { radius: 60, damage: 90 } } as Partial<Record<SiteKind, { radius: number; damage: number }>>,
  flak: {
    /** Metres, seconds of fire, seconds between bursts. */
    range: 1700, burst: 1.5, pause: 1.8,
    /** Damage of one hit, tries a second to land one, and the chance of each try at point-blank range against a jet flying straight. */
    damage: 4, rate: 9, aim: 0.3,
  },
  sam: { key: 'radar', class: 'missile', targets: ['air'], groundDamage: 0, blast: 0, boom: 'missile', name: 'Ground missile', short: 'SAM', code: 'SAM', lockCone: 180, lockRange: 4300, lockTime: 2.2, maxSpeed: 760, accel: 320, burnTime: 4, life: 9, turnRate: 0.55, damage: 40, fuse: 15, flareChance: 0.65, reload: 13, shipDamage: 0, boost: 1 } satisfies MissileSpec,
  /** Metres. Nearer than this, and lower than this above the launcher, it cannot fire. */
  samMin: 600, samFloor: 60,
  /** What is left of launcher range, and how much longer a lock takes, once a team's radar is gone. */
  blind: { range: 0.55, lock: 2 },
};
const G = GROUND_ATTACK;

/** Width, height and length of the box that can be hit. */
export const TARGET_SIZE: Record<SiteKind, { w: number; h: number; l: number }> = {
  radar: { w: 16, h: 27, l: 16 }, sam: { w: 6, h: 7, l: 13 }, flak: { w: 7, h: 5, l: 7 }, fuel: { w: 21, h: 14, l: 21 },
  depot: { w: 26, h: 12, l: 42 }, bunker: { w: 46, h: 13, l: 36 }, truck: { w: 3.4, h: 3.8, l: 9.4 },
};
/** Where guns and missiles leave the ground, above the base of the target. */
export const MUZZLE = { flak: 3.2, sam: 5 };

export type BaseKind = 'radar' | 'fuel' | 'command';
export const BASE_NAMES: Record<BaseKind, string> = { radar: 'Radar station', fuel: 'Fuel depot', command: 'Command post' };
/** Kind, x, z and turn in base axes. */
const LAYOUT: Record<BaseKind, [SiteKind, number, number, number][]> = {
  radar: [['radar', 0, -10, 0], ['sam', -72, 48, 0], ['flak', 78, 62, 0], ['truck', 40, -52, 1.5], ['truck', 24, -66, 1.7]],
  fuel: [['fuel', -24, 18, 0], ['fuel', 14, 18, 0], ['fuel', -24, -20, 0], ['fuel', 14, -20, 0], ['flak', -88, 66, 0], ['flak', 90, -60, 0], ['truck', 56, 4, 0], ['truck', 64, -10, 0.1]],
  command: [['bunker', 0, 6, 0], ['depot', -76, -52, 0], ['depot', -34, -62, 0], ['sam', 82, 28, 0], ['flak', -78, 72, 0], ['flak', 74, -76, 0]],
};
const BASES: BaseKind[] = ['radar', 'fuel', 'command'];

export interface Base { index: number; kind: BaseKind; team: Team; pos: Vec3; heading: number }
export interface GroundSite { id: number; kind: SiteKind; base: number; team: Team; pos: Vec3; heading: number }
export interface GroundTarget extends GroundSite { health: number; max: number }

/** Ground targets come after ships in the shared range of target ids. */
export const GROUND_ID = 210;
export let GROUND_BASES: Base[];
/** Every ground target on the map, in order of id. */
export let GROUND_SITES: GroundSite[];
perMap((map) => CLEARINGS[map].map((c, index): Base => ({ index, kind: BASES[index % BASES.length], team: index < BASES.length ? 0 : 1, pos: v3(c.x, c.elevation, c.z), heading: Math.atan2(-c.x, -c.z) })), (v) => { GROUND_BASES = v; });
perMap(() => GROUND_BASES.flatMap((b) => LAYOUT[b.kind].map(([kind, x, z, turn]) => {
  const p = rotate(yaw(b.heading), v3(x, 0, z)); return { kind, base: b.index, team: b.team, pos: v3(b.pos.x + p.x, b.pos.y, b.pos.z + p.z), heading: b.heading + turn };
})).map((s, i): GroundSite => ({ id: GROUND_ID + i, ...s })), (v) => { GROUND_SITES = v; });

function yaw(heading: number) { return qAxis(v3(0, 1, 0), heading); }
export const isGround = (id: number): boolean => id >= GROUND_ID && id < GROUND_ID + GROUND_SITES.length;
export const newTargets = (): GroundTarget[] => GROUND_SITES.map((s) => ({ ...s, health: G.targets[s.kind].health, max: G.targets[s.kind].health }));
/** The middle of a target, where weapons are aimed. */
export const siteCentre = (s: GroundSite): Vec3 => v3(s.pos.x, s.pos.y + TARGET_SIZE[s.kind].h * 0.45, s.pos.z);
/** A ground target as something to lock on to, or null once it is destroyed. */
export function groundMark(w: World, id: number): Mark | null {
  const s = w.mode === 'ground' ? w.targets[id - GROUND_ID] : undefined;
  return s && s.health > 0 ? { kind: 'ground', pos: siteCentre(s), vel: v3(), team: s.team, stealth: G.clutter, ship: null, jet: null } : null;
}

const near = (p: Vec3, q: Vec3, reach: number): boolean => Math.abs(p.x - q.x) < reach && Math.abs(p.z - q.z) < reach;
/** The first target that a straight move from `a` to `b` runs into, and where. Destroyed ones are only rubble. */
export function groundHit<T extends GroundSite>(sites: readonly T[], a: Vec3, b: Vec3, pad: number, counts: (s: T) => boolean): { site: T; at: Vec3 } | null {
  const step = dist(a, b), bases = GROUND_BASES.filter((o) => Math.min(a.y, b.y) < o.pos.y + 45 + pad && near(a, o.pos, 180 + pad + step)); if (!bases.length) return null;
  let first = Infinity, site: T | null = null;
  for (const s of sites) {
    if (!bases.some((o) => o.index === s.base) || !counts(s)) continue; const k = TARGET_SIZE[s.kind], q = yaw(s.heading);
    const t = boxEntry(unrotate(q, sub(a, s.pos)), unrotate(q, sub(b, s.pos)), { x: 0, y: 0, z: 0, ...k }, pad); if (t !== null && t < first) { first = t; site = s; }
  }
  return site ? { site, at: lerp3(a, b, first) } : null;
}

/** Hurt one target. Does nothing in other modes, or once a team has won. */
export function damageSite(w: World, s: GroundTarget, amount: number, by: number, weapon: WeaponName, at: Vec3, punch: Punch): void {
  if (w.mode !== 'ground' || w.phase !== 'live' || s.health <= 0 || Math.max(...w.score) >= 100) return;
  const t = G.targets[s.kind], real = Math.min(s.health, amount * t.armour[punch]); if (real <= 0) return;
  s.health -= real; if (s.health < 0.5) s.health = 0;
  w.events.push({ t: 'hit', by, victim: s.id, damage: Math.max(1, Math.round(real)), weapon, at: { ...at } }); if (s.health > 0) return;
  const foe: Team = s.team === 0 ? 1 : 0; w.score[foe] = w.targets.reduce((n, o) => n + (o.team === s.team && o.health <= 0 ? G.targets[o.kind].points : 0), 0);
  const j = w.jets.get(by); if (j) { j.razed++; w.rosterDirty = true; }
  w.events.push({ t: 'razed', id: s.id, by }); if (w.score[foe] >= 100) w.timeLeft = Math.min(w.timeLeft, G.linger);
  const c = G.chain[s.kind]; if (c) blastSites(w, siteCentre(s), c.radius, c.damage, by, weapon, foe, 'missile');
}
/** Something went off at `at`: hurts every target of the other team inside `radius`, less toward the edge. */
export function blastSites(w: World, at: Vec3, radius: number, amount: number, by: number, weapon: WeaponName, team: Team, punch: Punch, except?: GroundTarget): void {
  if (w.mode !== 'ground') return;
  for (const s of w.targets) {
    if (s === except || s.team === team || s.health <= 0 || !near(at, s.pos, radius + 40)) continue; const k = TARGET_SIZE[s.kind], p = unrotate(yaw(s.heading), sub(at, s.pos));
    // Measured to the nearest wall, so a big building is not harder to hit than a small one.
    const d = Math.hypot(Math.max(0, Math.abs(p.x) - k.w / 2), Math.max(0, p.y - k.h, -p.y), Math.max(0, Math.abs(p.z) - k.l / 2));
    if (d < radius) damageSite(w, s, amount * (1 - 0.75 * (d / radius)), by, weapon, siteCentre(s), punch);
  }
}

/** Whether something fired by `team` runs into an enemy target between two points. Sets off the hit if so. */
export function strikeGround(w: World, from: Vec3, to: Vec3, team: Team, by: number, weapon: WeaponName, boom: MissileSpec['boom']): boolean {
  const spec = Object.values(MISSILES).find((m) => m.key === weapon), hit = groundHit(w.targets, from, to, spec ? 3 : 1.5, (s) => s.team !== team && s.health > 0); if (!hit) return false;
  if (!spec) { damageSite(w, hit.site, G.gunDamage, by, weapon, hit.at, 'gun'); return true; }
  w.events.push({ t: 'boom', kind: boom, pos: hit.at }); damageSite(w, hit.site, spec.groundDamage, by, weapon, hit.at, spec.class);
  if (spec.blast) blastSites(w, hit.at, spec.blast, spec.groundDamage, by, weapon, team, spec.class, hit.site); return true;
}

/** Whether a team can still see far with its radar. */
export const radarUp = (w: World, team: Team): boolean => w.targets.some((s) => s.kind === 'radar' && s.team === team && s.health > 0);

/** What one gun or launcher is busy with. */
export interface Crew { left: number; wait: number; target: number; at: number; lock: number }
/** One tick of every flak gun and launcher. */
export function stepGroundDefence(w: World, crews: Map<number, Crew>, random: () => number): void {
  if (w.mode !== 'ground' || w.phase !== 'live') return; const F = G.flak, M = G.sam;
  for (const s of w.targets) {
    if ((s.kind !== 'flak' && s.kind !== 'sam') || s.health <= 0) continue;
    let c = crews.get(s.id); if (!c) crews.set(s.id, (c = { left: 0, wait: random() * (s.kind === 'sam' ? M.reload * 0.5 : 2), target: 255, at: 0, lock: 0 }));
    c.wait -= DT; const from = v3(s.pos.x, s.pos.y + MUZZLE[s.kind], s.pos.z), turn = (w.tick + s.id) % 6 === 0;
    if (s.kind === 'flak' ? c.left <= 0 && (c.wait > 0 || !turn) : !turn) continue;
    const up = radarUp(w, s.team), reach = s.kind === 'flak' ? F.range : M.lockRange * (up ? 1 : G.blind.range), sees = (p: Vec3) => w.terrain.clear(from.x, from.y + 6, from.z, p.x, p.y, p.z);
    const foes = () => [...w.jets.values()].filter((j) => j.alive && j.team !== s.team && j.flight.mode === MODE.air && w.time >= j.protectUntil).map((j) => ({ j, d: dist(j.flight.pos, from) })).filter(({ d }) => d < reach).sort((a, b) => a.d - b.d);

    if (s.kind === 'sam') {
      const t = foes().find(({ j, d }) => d > G.samMin && d < reach * (1 - w.stealthOf(j) * 0.4) && j.flight.pos.y > s.pos.y + G.samFloor && !w.missiles.some((m) => m.target === j.id && isGround(m.owner)) && sees(j.flight.pos))?.j;
      if (!t) { c.lock = 0; c.target = 255; continue; } if (c.target !== t.id) { c.target = t.id; c.lock = 0; }
      if ((c.lock += DT * 6) < M.lockTime * (up ? 1 : G.blind.lock) || c.wait > 0) continue;
      c.lock = 0; c.wait = M.reload; w.launchFromGround(s, from, t, M); continue;
    }
    if (c.left <= 0) {
      const t = foes().find(({ j }) => sees(j.flight.pos))?.j; if (!t) { c.wait = 0.2; continue; }
      c.target = t.id; c.left = F.burst; c.at = 0; w.events.push({ t: 'shipGun', ship: s.id, gun: 0, target: t.id, at: { ...t.flight.pos }, vel: { ...t.flight.vel }, time: F.burst });
    }
    c.left -= DT; if (c.left <= 0) c.wait = F.pause * (0.8 + random() * 0.5);
    if ((c.at += DT) < 1 / F.rate) continue; c.at -= 1 / F.rate;
    const j = w.jets.get(c.target), d = j ? dist(j.flight.pos, from) : Infinity; if (!j?.alive || d > F.range) { c.left = 0; c.wait = F.pause * 0.5; continue; }
    // Distance, crossing speed and hard turns all make a miss likelier.
    const away = norm(sub(j.flight.pos, from)), v = scale(j.flight.vel, 1 / Math.max(1, len(j.flight.vel))), closing = Math.abs(v.x * away.x + v.y * away.y + v.z * away.z);
    if (random() < (F.aim * (1 - d / F.range) * (0.35 + 0.65 * closing)) / (1 + Math.max(0, Math.abs(j.flight.g) - 2) * 0.22)) { w.events.push({ t: 'boom', kind: 'bullet', pos: { ...j.flight.pos } }); w.damage(j, F.damage, s.id, 'gun'); }
  }
}

/** The ground targets of a match as a snapshot shows them, health 0 to 1. Empty in other modes. */
export const groundIn = (snap: { ground?: number[] }): (GroundSite & { health: number })[] => (snap.ground ? GROUND_SITES.map((s, i) => ({ ...s, health: clamp(snap.ground![i] ?? 0, 0, 1) })) : []);
