/**
 * Missile sites of a carrier battle: two launchers on the ground between the fleets that belong to nobody at first.
 * A team takes one by setting down a helicopter, an Osprey or a hovering jet next to it, or by sending in soldiers, and
 * holding out for a while. From then on the launcher fires ballistic missiles at the enemy carrier, until the others take it.
 *
 * The soldiers are not pilots: they run, take cover and shoot by themselves, and only carrier battle knows them.
 */
import { MISSILES, type MissileSpec } from './combat.ts';
import { DT, MODE } from './flight.ts';
import { JETS } from './jets.ts';
import type { Team } from './map.ts';
import { type Vec3, add, clamp, dist, forward, len, qAxis, rotate, unrotate, v3 } from './math.ts';
import { MISSILE_GROUNDS, perMap } from './terrain.ts';
import type { Jet, Mark, World } from './world.ts';

/** Ids of the soldiers at a site as something to lock on to: one for each site and team, after those of ground targets. */
export const SITE_ID = 248;
export const SITE_NAMES = ['Alpha', 'Bravo'] as const;
export interface SitePlace { index: number; name: string; pos: Vec3; heading: number }
export let SITE_PLACES: SitePlace[];
perMap((map) => MISSILE_GROUNDS[map].map((c, index): SitePlace => ({ index, name: SITE_NAMES[index], pos: v3(c.x, c.elevation, c.z), heading: Math.atan2(-c.x, -c.z) })), (v) => { SITE_PLACES = v; });

/** What stands there, in site axes: x to the right and z toward the middle of the map. `w`, `h` and `l` are along x, y and z. */
export const SITE_BOXES = {
  launcher: { x: 0, z: 30, w: 4.5, h: 15, l: 15 }, bunker: { x: -46, z: 34, w: 14, h: 4.4, l: 10 }, van: { x: 44, z: 36, w: 3.4, h: 4.2, l: 9.5 },
};
/** Where to set down: a pad for each team's helicopters, though anyone can use either. */
export const SITE_PADS = [{ x: -25, z: -24 }, { x: 25, z: -24 }];
/** Walls of sandbags that the garrison shoots from, and the way each faces. */
export const SITE_POSTS = [{ x: -30, z: 8, turn: -1.2 }, { x: 30, z: 8, turn: 1.2 }, { x: -50, z: -46, turn: -2.3 }, { x: 50, z: -46, turn: 2.3 }, { x: 0, z: -58, turn: Math.PI }, { x: -24, z: 58, turn: -0.3 }, { x: 24, z: 58, turn: 0.3 }, { x: 0, z: -8, turn: Math.PI }];

export const SITE = {
  /** Metres from the middle of a site inside which an aircraft or a soldier counts. */
  reach: 75,
  /** Seconds to take one with an aircraft alone. Each soldier is worth a third of an aircraft, and nobody is quicker than `quickest`. */
  take: 12, quickest: 5, aircraft: 3,
  /** Seconds in which progress is lost once nobody is there. */
  forget: 10,
  /** Seconds from taking it to the first missile, and between two. The clock stands still while the others are taking it. */
  first: 20, every: 42,
  /** Soldiers who come out to guard a site that has just been taken, and the most a team can have at one. */
  guards: 4, most: 12,
  /** Soldiers an Osprey carries, seconds between two jumping out, and seconds to load one at home. */
  aboard: 8, out: 0.35, load: 0.6,
  /** Seconds until a team's computer-flown Osprey is replaced. */
  transport: 30,
};
export const TROOPER = {
  /** m/s. */
  run: 5.6,
  /** Metres at which they shoot at each other and at aircraft. */
  range: 130, flak: 430,
  /** Seconds between two bursts, and how long one lasts. */
  pause: 1.5, burst: 0.5,
  /** Chance of a burst to hit at point-blank range: somebody in the open, and somebody behind sandbags. */
  open: 0.3, cover: 0.14,
  /** Damage of a burst to an aircraft that stands still and is close. */
  damage: 3.4,
  /** Seconds that one who was hit is still seen. */
  gone: 6,
};
/** Goes straight up, far above the hills, and comes down steeply on the carrier. Only the guns of the ships can stop it. */
export const BALLISTIC: MissileSpec = { ...MISSILES[2], name: 'Ballistic missile', short: 'Ballistic', code: 'BLM', maxSpeed: 430, accel: 95, burnTime: 60, life: 60, turnRate: 0.55, shipDamage: 420, blast: 0, boost: 3.2, skim: undefined, arc: 2400 };

export interface Trooper {
  /** Counts up at each site, and starts again at 0 after 255. */
  id: number; team: Team; pos: Vec3; heading: number; /** m/s */ speed: number; /** Id of the aircraft that brought them, or -1. */ from: number;
  /** Where they want to be, and whether sandbags cover them there. */
  post: { x: number; z: number; turn: number; cover: boolean };
  wait: number; /** Seconds left of the current burst. */ burst: number; /** Aim up or down in radians. */ pitch: number;
  /** Seconds since being hit, or -1. */ down: number;
}
export interface MissileSite {
  place: SitePlace; owner: Team | null;
  /** Who is taking it, and how far they are, 0 to 1. */
  by: Team | null; progress: number;
  /** Seconds to the next missile. */
  reload: number; soldiers: Trooper[]; next: number;
}
/** What everybody sees of a soldier. */
export interface TrooperSnap { id: number; team: Team; pos: Vec3; heading: number; speed: number; crouch: number; pitch: number; firing: boolean; down: number }
export interface MissileSiteSnap { owner: Team | null; by: Team | null; progress: number; /** Seconds. */ reload: number; soldiers: TrooperSnap[] }

export const newSites = (): MissileSite[] => SITE_PLACES.map((place) => ({ place, owner: null, by: null, progress: 0, reload: SITE.first, soldiers: [], next: 0 }));
const yaw = (h: number) => qAxis(v3(0, 1, 0), h);
/** From site axes to the world. */
export const fromSite = (s: SitePlace, x: number, z: number, y = 0): Vec3 => add(s.pos, rotate(yaw(s.heading), v3(x, y, z)));
export const siteTarget = (index: number, team: Team): number => SITE_ID + index * 2 + team;
export const isSite = (id: number): boolean => id >= SITE_ID && id < SITE_ID + SITE_NAMES.length * 2;
const standing = (s: MissileSite, t: Team): Trooper[] => s.soldiers.filter((o) => o.team === t && o.down < 0);

/** The soldiers of one team at a site as something to aim at: the one nearest to `from`. Null once none is left. */
export function siteMark(w: World, id: number, from: Vec3): Mark | null {
  const s = w.sites[(id - SITE_ID) >> 1], team = ((id - SITE_ID) & 1) as Team; let best: Trooper | null = null, near = Infinity; if (!s) return null;
  for (const o of s.soldiers) { if (o.team !== team || o.down >= 0) continue; const d = dist(o.pos, from); if (d < near) { near = d; best = o; } }
  return best && { kind: 'ground', pos: add(best.pos, v3(0, 0.9, 0)), vel: v3(), team, stealth: 0, ship: null, jet: null };
}
/** Whether a point is inside something solid at a site. */
export function inSite(w: World, p: Vec3, pad: number): boolean {
  return w.sites.some((s) => {
    if (p.y > s.place.pos.y + 25 || Math.abs(p.x - s.place.pos.x) > 90 || Math.abs(p.z - s.place.pos.z) > 90) return false; const l = unrotate(yaw(s.place.heading), v3(p.x - s.place.pos.x, p.y - s.place.pos.y, p.z - s.place.pos.z));
    return Object.values(SITE_BOXES).some((b) => Math.abs(l.x - b.x) < b.w / 2 + pad && Math.abs(l.z - b.z) < b.l / 2 + pad && l.y < b.h + pad * 0.5);
  });
}
/** Something hit the ground at `at`: takes out the enemy soldiers within `radius`, those near the edge with some luck. */
export function shootSoldiers(w: World, at: Vec3, radius: number, by: number, team: Team, random: () => number): void {
  for (const s of w.sites) {
    if (Math.abs(at.x - s.place.pos.x) > 130 + radius || Math.abs(at.z - s.place.pos.z) > 130 + radius) continue;
    for (const o of s.soldiers) if (o.team !== team && o.down < 0) { const d = dist(at, o.pos); if (d < radius && random() > (d / radius) ** 2 * 0.8) fell(w, s, o, by); }
  }
}
function fell(w: World, s: MissileSite, o: Trooper, by: number): void { o.down = 0; o.speed = o.burst = 0; w.events.push({ t: 'soldier', site: s.place.index, team: o.team, by, at: { ...o.pos } }); }

/** Whether an aircraft can set down here and hold the place. Jets that need a runway cannot. */
export const canHold = (j: Jet): boolean => !!(JETS[j.type].helicopter || JETS[j.type].hovers) && !JETS[j.type].uncrewed;
/** A landed aircraft that stands inside a site. */
const holds = (j: Jet, s: MissileSite): boolean => j.alive && j.flight.mode !== MODE.air && canHold(j) && len(j.flight.vel) < 3 && Math.hypot(j.flight.pos.x - s.place.pos.x, j.flight.pos.z - s.place.pos.z) < SITE.reach && Math.abs(j.flight.pos.y - s.place.pos.y) < 12;

/** Whether an aircraft has set down at a site after a flight, where it can be shot at like one in the air. */
export const atSite = (w: World, j: Jet): boolean => j.flown && w.sites.some((s) => holds(j, s));

function enlist(s: MissileSite, team: Team, pos: Vec3, post: Trooper['post'], random: () => number, from = -1): void {
  s.soldiers.push({ id: s.next, team, pos: v3(pos.x, s.place.pos.y, pos.z), heading: s.place.heading, speed: 0, from, post, wait: 0.6 + random() * TROOPER.pause, burst: 0, pitch: 0, down: -1 }); s.next = (s.next + 1) % 256;
}
/** Sandbags nobody of the team has taken yet, or a place in the open once they are full. */
function findPost(s: MissileSite, team: Team, random: () => number): Trooper['post'] {
  const free = SITE_POSTS.map((p) => { const at = fromSite(s.place, p.x - Math.sin(p.turn) * 1.5, p.z - Math.cos(p.turn) * 1.5); return { x: at.x, z: at.z, turn: s.place.heading + p.turn, cover: true }; }).filter((p) => !s.soldiers.some((o) => o.team === team && o.down < 0 && Math.hypot(o.post.x - p.x, o.post.z - p.z) < 1));
  if (free.length) return free[Math.floor(random() * free.length)];
  const a = random() * Math.PI * 2, d = 14 + random() * 34, at = fromSite(s.place, Math.sin(a) * d, Math.cos(a) * d - 14); return { x: at.x, z: at.z, turn: a, cover: false };
}

/** One tick of every site. */
export function stepSites(w: World, random: () => number): void {
  for (const s of w.sites) {
    for (const o of s.soldiers) if (o.down >= 0) o.down += DT; s.soldiers = s.soldiers.filter((o) => o.down < TROOPER.gone);
    if (w.phase !== 'live') continue;
    const here = [...w.jets.values()].filter((j) => holds(j, s));
    for (const j of here) {
      if (!j.troops || (j.unload -= DT) > 0 || standing(s, j.team).length >= SITE.most) continue;
      const back = rotate(yaw(Math.atan2(forward(j.flight.rot).x, forward(j.flight.rot).z)), v3((j.troops % 2 ? 1 : -1) * 0.7, 0, -11)); enlist(s, j.team, add(j.flight.pos, back), findPost(s, j.team, random), random, j.id); j.unload = SITE.out;
      if (!j.dropping) w.events.push({ t: 'troops', id: j.id, site: s.place.index, team: j.team }); j.dropping = true; j.troops--;
    }
    for (const o of s.soldiers) if (o.down < 0) stepSoldier(w, s, o, random);

    const force = ([0, 1] as Team[]).map((t) => standing(s, t).length + here.filter((j) => j.team === t).length * SITE.aircraft), rival = s.owner === null ? null : ((1 - s.owner) as Team);
    const taker = force[0] && force[1] ? null : force[0] ? 0 : force[1] ? 1 : null;
    if (taker !== null && taker !== s.owner) {
      if (s.by !== taker && s.progress > 0) s.progress = Math.max(0, s.progress - DT / SITE.quickest);
      else { s.by = taker; s.progress += DT / Math.max(SITE.quickest, (SITE.take * SITE.aircraft) / force[taker]); }
      if (s.progress >= 1) {
        const by = [...new Set([...here.map((o) => o.id), ...standing(s, taker).map((o) => o.from)])].filter((id) => w.jets.get(id)?.team === taker); s.owner = taker; s.by = null; s.progress = 0; s.reload = SITE.first;
        for (let n = standing(s, taker).length; n < SITE.guards; n++) enlist(s, taker, fromSite(s.place, SITE_BOXES.bunker.x + 3 + n, SITE_BOXES.bunker.z - 8), findPost(s, taker, random), random);
        w.events.push({ t: 'site', site: s.place.index, team: taker, by });
      }
    } else if (!(force[0] && force[1])) { s.progress = Math.max(0, s.progress - DT / SITE.forget); if (!s.progress) s.by = null; }

    if (s.owner === null || (rival !== null && force[rival] > 0)) continue; const foe = w.carrier((1 - s.owner) as Team); if (foe.sunkAt !== null || w.carrier(s.owner).sunkAt !== null) continue;
    if ((s.reload -= DT) > 0) continue; s.reload = SITE.every; w.launchFromSite(siteTarget(s.place.index, s.owner), s.owner, fromSite(s.place, SITE_BOXES.launcher.x, SITE_BOXES.launcher.z - 7.3, 7.6), foe.id, BALLISTIC);
  }
}

function stepSoldier(w: World, s: MissileSite, o: Trooper, random: () => number): void {
  o.burst = Math.max(0, o.burst - DT); o.wait -= DT;
  const dx = o.post.x - o.pos.x, dz = o.post.z - o.pos.z, far = Math.hypot(dx, dz), there = far < 0.6;
  // They stop to shoot, and run on in between.
  o.speed = there || o.burst > 0 ? 0 : TROOPER.run;
  if (o.speed) { const step = Math.min(far, o.speed * DT); let x = o.pos.x + (dx / far) * step, z = o.pos.z + (dz / far) * step; // Around the launcher and the buildings, not through them
    if (blocked(s, x, z)) { const side = o.id % 2 ? 1 : -1; x = o.pos.x + (dz / far) * step * side; z = o.pos.z - (dx / far) * step * side; } o.pos.x = x; o.pos.z = z; o.heading = Math.atan2(x - o.pos.x + dx, z - o.pos.z + dz); }
  if (o.wait > 0) return;
  let foe: Trooper | null = null, near: number = TROOPER.range; for (const e of s.soldiers) if (e.team !== o.team && e.down < 0) { const d = dist(e.pos, o.pos); if (d < near) { near = d; foe = e; } }
  if (foe) {
    aim(o, foe.pos); o.wait = TROOPER.pause * (0.7 + random() * 0.6); const safe = foe.post.cover && Math.hypot(foe.post.x - foe.pos.x, foe.post.z - foe.pos.z) < 1;
    if (random() < (safe ? TROOPER.cover : TROOPER.open) * (1 - (near / TROOPER.range) * 0.7)) fell(w, s, foe, siteTarget(s.place.index, o.team)); return;
  }
  let prey: Jet | null = null; near = TROOPER.flak; for (const j of w.jets.values()) if (j.alive && j.team !== o.team && w.time >= j.protectUntil) { const d = dist(j.flight.pos, o.pos); if (d < near) { near = d; prey = j; } }
  if (!prey) { o.wait = 0.25 + random() * 0.2; if (there) { o.heading = o.post.turn; o.pitch = 0; } return; }
  aim(o, prey.flight.pos); o.wait = TROOPER.pause * (0.7 + random() * 0.6);
  if (random() < 1 - near / TROOPER.flak * 0.8) w.damage(prey, TROOPER.damage / (1 + len(prey.flight.vel) / 45), siteTarget(s.place.index, o.team), 'gun');
}
function aim(o: Trooper, at: Vec3): void { o.burst = TROOPER.burst; o.speed = 0; o.heading = Math.atan2(at.x - o.pos.x, at.z - o.pos.z); o.pitch = clamp(Math.atan2(at.y - o.pos.y - 1.4, Math.max(1, Math.hypot(at.x - o.pos.x, at.z - o.pos.z))), -0.6, 1.2); }
function blocked(s: MissileSite, x: number, z: number): boolean {
  const l = unrotate(yaw(s.place.heading), v3(x - s.place.pos.x, 0, z - s.place.pos.z)); return Object.values(SITE_BOXES).some((b) => Math.abs(l.x - b.x) < b.w / 2 + 0.8 && Math.abs(l.z - b.z) < b.l / 2 + 0.8);
}

/** Where a ballistic missile steers: up to its height, across, and then straight down on the ship. */
export function overTheTop(at: Vec3, goal: Vec3, height: number): Vec3 {
  const x = goal.x - at.x, z = goal.z - at.z, d = Math.hypot(x, z); if (d < height * 0.75) return goal;
  return v3(at.x + (x / d) * 600, at.y + clamp(height - at.y, -500, 900), at.z + (z / d) * 600);
}
export const siteSnaps = (sites: readonly MissileSite[]): MissileSiteSnap[] => sites.map((s) => ({
  owner: s.owner, by: s.by, progress: s.progress, reload: s.reload,
  soldiers: s.soldiers.map((o) => ({ id: o.id, team: o.team, pos: { ...o.pos }, heading: o.heading, speed: o.speed, crouch: o.speed ? 0 : o.post.cover && Math.hypot(o.post.x - o.pos.x, o.post.z - o.pos.z) < 1 ? 0.8 : 0.45, pitch: o.pitch, firing: o.burst > 0, down: o.down })),
}));
/** Enemy soldiers that can be picked as a target, one entry for each site where there are any. */
export const soldiersIn = (snap: { sites?: MissileSiteSnap[] }, team: Team, from: Vec3): { id: number; pos: Vec3; name: string }[] => (snap.sites ?? []).flatMap((s, i) => {
  const foes = s.soldiers.filter((o) => o.team !== team && o.down < 0); if (!foes.length || !SITE_PLACES[i]) return []; const o = foes.reduce((a, b) => (dist(b.pos, from) < dist(a.pos, from) ? b : a));
  return [{ id: siteTarget(i, o.team), pos: add(o.pos, v3(0, 0.9, 0)), name: `Soldiers at ${SITE_PLACES[i].name}` }];
});
