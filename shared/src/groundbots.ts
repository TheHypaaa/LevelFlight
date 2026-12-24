/** How computer pilots play ground attack: who attacks, what they pick, and how they fly the run. */
import type { BotMind } from './bots.ts';
import { AGM, BOMB, MISSILES, type MissileType, ROCKETS } from './combat.ts';
import { GROUND_ATTACK, GROUND_BASES, type GroundTarget, type SiteKind, isGround, siteCentre } from './groundwar.ts';
import { type Vec3, add, angleBetween, clamp, dist, forward, len, norm, scale, sub, v3 } from './math.ts';
import type { Jet, World } from './world.ts';

/** Three of five attack. The other two hunt whoever is after their own bases. */
export const isAttacker = (j: { id: number }): boolean => j.id % 5 < 3;

/** Metres of detour each kind is worth. What shoots back goes first, then what brings most points. */
const WORTH: Record<SiteKind, number> = { sam: 1500, radar: 1300, flak: 500, bunker: 1100, depot: 700, fuel: 1000, truck: 0 };

const STRIKE: MissileType[] = [BOMB, AGM, ROCKETS];

/** The ground target this jet should go for, with a cost to weigh against chasing a jet. */
export function pickSite(w: World, j: Jet): { id: number; cost: number } | null {
  let best: GroundTarget | null = null, least = Infinity; const pos = j.flight.pos, arms = STRIKE.filter((a) => j.ammo[a] > 0);
  for (const s of w.targets) {
    if (s.team === j.team || s.health <= 0) continue;
    const crowd = [...w.jets.values()].filter((o) => o !== j && o.team === j.team && o.bot?.target === s.id).length;
    // Finishing something off is worth more than starting afresh, and armour is a waste of time without something that gets through it.
    const armour = GROUND_ATTACK.targets[s.kind].armour, through = Math.max(armour.gun * 0.6, ...arms.map((a) => armour[MISSILES[a].class]));
    let cost = dist(pos, s.pos) - WORTH[s.kind] - (1 - s.health / s.max) * 900 + crowd * 900 - (j.bot?.target === s.id ? 700 : 0); cost += (1 - through) * 3000;
    // Each attacker leans toward a base of its own, so that they do not all arrive at the same guns.
    if ((j.id + s.base) % 3) cost += 1400;
    if (cost < least) { least = cost; best = s; }
  }
  return best && { id: best.id, cost: 2300 + dist(pos, best.pos) * 0.12 };
}

/** Where defenders wait: above the base an enemy is closest to, or else the one nearest the enemy. */
export function guardPost(w: World, j: Jet): Vec3 {
  const alive = GROUND_BASES.filter((b) => b.team === j.team && w.targets.some((s) => s.base === b.index && s.health > 0)), foes = [...w.jets.values()].filter((o) => o.alive && o.team !== j.team && isGround(o.input.target));
  let post = alive[j.id % Math.max(1, alive.length)] ?? GROUND_BASES.find((b) => b.team === j.team)!, least = 6000;
  for (const b of alive) for (const o of foes) { const d = dist(o.flight.pos, b.pos); if (d < least) { least = d; post = b; } }
  return v3(post.pos.x, post.pos.y + 700, post.pos.z);
}

/** How steeply to climb toward a point, as height over distance, to pass every hill in the next four kilometres with room to spare. */
function climbOver(w: World, from: Vec3, to: Vec3): number {
  const d = Math.max(1, Math.hypot(to.x - from.x, to.z - from.z)), end = Math.min(d, 4000); let slope = -1;
  for (let i = 1; i <= 14; i++) { const m = (i / 14) * end, y = w.terrain.surface(from.x + ((to.x - from.x) * m) / d, from.z + ((to.z - from.z) * m) / d); slope = Math.max(slope, (y + 260 - from.y) / m); }
  return slope;
}

export interface Run { goal: Vec3; burner: boolean; throttle: number }
/** One moment of an attack: come in high, dive, let the missiles go, use the gun, then climb away before the next pass. */
export function flyAttack(w: World, j: Jet, s: GroundTarget, m: BotMind, random: () => number): Run {
  const inp = j.input, pos = j.flight.pos, speed = len(j.flight.vel), f = forward(j.flight.rot), at = siteCentre(s), rel = sub(at, pos), d = len(rel), off = angleBetween(f, rel), flat = Math.hypot(rel.x, rel.z), high = pos.y - at.y;
  // Break off low, close or badly lined up.
  if (d < 760 || (d < 1300 && (off > 0.6 || high < 130))) m.leaving = true; else if (d > 3600 || (d > 2400 && off < 1)) m.leaving = false;
  m.diving = false;
  if (m.leaving) {
    const side = m.dodgeSide * 0.6, out = d < 1300 ? norm(v3(f.x, 0, f.z)) : norm(v3(-rel.x, 0, -rel.z));
    const way = norm(v3(out.x + out.z * side, 0, out.z - out.x * side)), up = Math.max((900 - high) / 1000, climbOver(w, pos, add(pos, scale(way, 2500))));
    return { goal: norm(v3(way.x, clamp(up, 0.08, 0.7), way.z)), burner: true, throttle: 1 };
  }
  const clear = w.terrain.clear(pos.x, pos.y - 60, pos.z, at.x, at.y, at.z), armour = GROUND_ATTACK.targets[s.kind].armour, bombing = j.ammo[BOMB] > 0 && s.kind !== 'truck' && s.kind !== 'flak';
  inp.weapon = bombing ? BOMB : j.ammo[AGM] > 0 ? AGM : j.ammo[ROCKETS] > 0 ? ROCKETS : BOMB; const spec = MISSILES[inp.weapon];
  if (spec.class !== 'rocket' && j.lock >= 1 && j.lockTarget === s.id && m.fireWait <= 0 && d < spec.lockRange * 0.92) { inp.missile = true; m.fireWait = 1.4 + (1 - m.skill) * 1.6 + random(); }
  // Cross the hills in between with room to spare, and only dive with a clear view of the target. Bombs are dropped from level flight, high up.
  if (flat > 2700 || !clear || bombing) {
    if (bombing && flat < 900) m.leaving = true;
    const up = Math.max(((bombing ? 950 : 620) + (j.id % 3) * 130 - high) / Math.max(bombing ? 1500 : 1, flat), climbOver(w, pos, at)); return { goal: norm(v3(rel.x, clamp(up, -0.4, 0.7) * flat, rel.z)), burner: speed < 260 || up > 0.2, throttle: 0.95 };
  }
  // Too low for a safe dive: hold height until the angle is there.
  if (high < d * 0.13) return { goal: norm(v3(rel.x, 60, rel.z)), burner: speed < 240, throttle: 0.95 };
  m.diving = true; if (d < 1450 && off < 0.05 && armour.gun > 0) inp.gun = true;
  if (spec.class === 'rocket' && d < 1500 && off < 0.03 && w.tick % 12 === 0) inp.missile = true;
  return { goal: norm(add(rel, scale(m.aimError, 0.25))), burner: speed < 200, throttle: speed > 260 ? 0.55 : 0.9 };
}
