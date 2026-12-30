/** How computer pilots fight: whom they pick, how each style attacks, how wingmen cover their leader and when to break off. */
import type { BotMind } from './bots.ts';
import { HEAT, MISSILES, RADAR } from './combat.ts';
import { isCca } from './drones.ts';
import { DT } from './flight.ts';
import { JETS } from './jets.ts';
import { AIRFIELDS } from './terrain.ts';
import { SERVICE_CEILING } from './map.ts';
import { type Vec3, add, angleBetween, clamp, dist, dot, forward, len, norm, right, scale, sub, v3 } from './math.ts';
import { type Style, leadOf, levelOf } from './pilots.ts';
import { SHIP_ID } from './ships.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

/** What a bot is about to do with the stick and throttle. */
export interface Plan { goal: Vec3; throttle: number; burner: boolean; aggression: number }

/** How far a wingman goes from its leader to fight, in metres. */
const LEASH = 3800;
/** Share of health at which a careful pilot goes home, and at which it comes back. */
const HURT = 0.35, MENDED = 0.8;

/** The pilot's own style, or what suits a jet full of radar missiles. */
const styleOf = (j: Jet): Style => (j.bot!.style === 'steady' && j.caps[RADAR] >= 5 && j.bot!.skill > 0.35 ? 'sniper' : j.bot!.style);

/** Angle between where a jet points and somewhere else, in radians. */
const off = (j: Jet, at: Vec3): number => angleBetween(forward(j.flight.rot), sub(at, j.flight.pos));
/** Whether `foe` is close behind `j` and pointing at it. */
const onTail = (foe: Jet, j: Jet, range = 1300): boolean => dist(foe.flight.pos, j.flight.pos) < range && off(j, foe.flight.pos) > 1.75 && off(foe, j.flight.pos) < 0.4;

/** Changes how much a bot wants a target. `cost` is what its job says, lower is better. */
export function weigh(w: World, j: Jet, t: Jet, cost: number): number {
  const m = j.bot!, d = dist(t.flight.pos, j.flight.pos), after = w.jets.get(t.input.target);
  // Leave people some room on lower difficulties.
  if (!t.bot && [...w.jets.values()].filter((o) => o !== j && o.team === j.team && o.bot?.target === t.id).length >= levelOf(w, j.team).crowd) cost += 5000;
  cost -= (1 - t.health / t.spec.health) * 700 * m.skill;
  if (after && after !== j && after.team === j.team && after.alive && onTail(t, after, 1800)) cost -= 1100 * m.skill;
  const lead = leadOf(w, m);
  if (lead) {
    const near = dist(t.flight.pos, lead.flight.pos), hunting = t.input.target === lead.id;
    if (near > LEASH && d > 1500) return Infinity;
    // Whoever is after the leader comes first. The leader's own target can wait, unless it is the bomber.
    cost = cost * 0.5 + near * 0.7 - (hunting ? 1800 + (onTail(t, lead, 2200) ? 1500 : 0) : 0);
    if (lead.input.target === t.id && !hunting) cost += JETS[t.type].bomber ? -1500 : 1100;
  }
  const style = styleOf(j);
  if (style === 'sniper') cost += d < 1800 ? 1200 : 0;
  else if (style === 'stalker') cost += off(t, j.flight.pos) < 1.2 ? 1300 : 0; // Prefers somebody looking the other way
  else if (style === 'diver') cost += clamp(t.flight.pos.y - j.flight.pos.y, 0, 1200) * 0.8;
  else if (style === 'brawler') cost += d * 0.3;
  return cost;
}

/** Goes with a bot's choice of target: messages to people, and noticing who is behind. Runs about once a second. */
export function takeStock(w: World, j: Jet): void {
  const m = j.bot!, t = w.jets.get(m.target), lead = leadOf(w, m);
  m.tail = NO_TARGET; let best = Infinity;
  if (m.skill > 0.2) for (const o of w.jets.values()) if (o.alive && o.team !== j.team && onTail(o, j)) { const d = dist(o.flight.pos, j.flight.pos); if (d < best) { best = d; m.tail = o.id; } }
  if (t && lead && t.input.target === lead.id && m.told !== t.id) { m.told = t.id; w.events.push({ t: 'radio', from: j.id, to: lead.id, line: 'cover' }); }
  if (t && m.ace && !t.bot && m.told !== t.id && dist(t.flight.pos, j.flight.pos) < 5000) { m.told = t.id; w.events.push({ t: 'ace', id: j.id, target: t.id }); }

  if (isCca(j) || (m.cast && j.team === 1)) return; // Cheap enough to lose
  // Badly hit and with home still there to go to. Beginners fight on, and an attack on a ship is worth more risk.
  const health = j.health / j.spec.health;
  if (m.homing ? health > MENDED : health < (m.target >= SHIP_ID ? HURT * 0.6 : HURT) && m.skill > 0.4) {
    m.homing = !m.homing; if (m.homing && lead) w.events.push({ t: 'radio', from: j.id, to: lead.id, line: 'home' });
  }
}

/** Nearest place that repairs this jet. */
function haven(w: World, j: Jet): Vec3 | null {
  const c = w.carrier(j.team), all = AIRFIELDS.filter((a) => a.team === j.team).map((a) => v3(a.x, a.elevation, a.z)); if (c.sunkAt === null) all.push(v3(c.x, 0, c.z));
  return all.reduce<Vec3 | null>((a, b) => (!a || dist(b, j.flight.pos) < dist(a, j.flight.pos) ? b : a), null);
}

/** Speed for the tightest turn, m/s. */
const corner = (j: Jet): number => j.spec.stallSpeed * Math.sqrt(j.spec.maxG) * 1.05;

/** Fly beside the leader. */
function formUp(j: Jet, lead: Jet, p: Plan): void {
  if (lead.rotor) { // Far too slow to stay beside, so circle above it
    const side = j.id % 2 ? 1 : -1, o = sub(j.flight.pos, lead.flight.pos), out = Math.max(1, Math.hypot(o.x, o.z)), x = o.x / out, z = o.z / out, pull = clamp((out - 1100) / 700, -1, 1.5);
    p.goal = norm(v3(z * side - x * pull, clamp((420 + (j.id % 3) * 60 - o.y) / 900, -0.3, 0.3), -x * side - z * pull)); p.throttle = clamp(0.6 + (190 - len(j.flight.vel)) / 40, 0, 1); p.burner = len(j.flight.vel) < 120; j.input.brake = false; p.aggression = 0.7; return;
  }
  const s = lead.flight, d = dist(s.pos, j.flight.pos), f = forward(s.rot), r = right(s.rot), flat = norm(v3(r.x, 0, r.z)), cca = isCca(j), side = (cca ? j.bot!.slot : j.id) % 2 ? 1 : -1;
  // CCAs keep close and a little ahead, where their leader sees them. Each pair flies further out and back than the one before.
  const row = cca ? j.bot!.slot >> 1 : 0;
  const wide = side * (cca ? 42 + row * 34 : 110), slot = add(add(s.pos, scale(f, cca ? 62 - row * 45 : -90)), v3(flat.x * wide, cca ? 3 : 25, flat.z * wide)), gap = sub(slot, j.flight.pos);
  p.goal = norm(add(gap, scale(s.vel, clamp(d / 260, 1.5, 4))));
  // Behind the slot: catch up. Ahead of it: ease off.
  const behind = dot(gap, norm(s.vel)), want = len(s.vel) + clamp(behind * 0.12, -45, 140), speed = len(j.flight.vel);
  p.throttle = clamp(0.6 + (want - speed) / 25, 0, 1); p.burner = want - speed > 25; j.input.brake = speed - want > 30; p.aggression = 0.7;
}

/** Flies the pilot's own kind of attack on a jet. `p` starts as a plain pursuit. */
function attack(w: World, j: Jet, m: BotMind, t: Jet, p: Plan): void {
  const s = j.flight, pos = s.pos, rel = sub(t.flight.pos, pos), d = len(rel), speed = len(s.vel), inp = j.input, aim = off(j, t.flight.pos), f = forward(s.rot);
  const style = styleOf(j);
  // Turning hard: fly at the speed that turns tightest.
  if (m.skill > 0.45 && d < 2200 && aim > 0.5) {
    const best = corner(j); if (speed > best + 45) { p.burner = false; p.throttle = 0.35; if (speed > best + 90) inp.brake = true; } else if (speed < best) { p.burner = true; p.throttle = 1; }
  }
  if (style === 'sniper') {
    // Shoots from as far as the lock allows and turns away while the missile flies. Caught up close, it fights like anybody.
    if (j.ammo[RADAR] > 0) inp.weapon = RADAR;
    if (inp.missile && d > 2600) m.breaking = 5;
    if (m.breaking > 0) { m.breaking -= DT; if (!inp.missile) flee(p, pos, rel, 0.05); if (d < 1500) m.breaking = 0; }
  } else if (style === 'brawler') {
    if (d < 2300 && j.ammo[HEAT] > 0) inp.weapon = HEAT;
    if (d < 1100 && aim < 0.09) inp.gun = true;
    if (d > 1300) { p.burner = true; p.throttle = 1; } p.aggression = 1.25;
  } else if (style === 'diver') {
    // Climbs above the target, comes down fast, and keeps going.
    if (m.breaking > 0) { m.breaking -= DT; const flat = norm(v3(f.x, 0, f.z)); if (d > 2600) m.breaking = 0; p.goal = norm(v3(flat.x, m.breaking < 2.5 && pos.y < 2700 ? 0.35 : -0.04, flat.z)); p.burner = true; p.throttle = 1; }
    else if (d < 1300 && aim > 1.5) m.breaking = 5;
    else if (d > 2800 && pos.y < Math.min(2700, t.flight.pos.y + 600)) { p.goal = norm(v3(rel.x / d, 0.35, rel.z / d)); p.burner = true; p.throttle = 1; }
    else { p.burner = true; p.throttle = 1; inp.brake = false; }
  } else if (style === 'stalker') {
    // Goes around behind, close to the ground, until near enough to strike.
    if (m.breaking > 0) { m.breaking -= DT; flee(p, pos, rel, 0); p.goal.y = clamp((w.terrain.cover(pos.x, pos.z) + 260 - pos.y) / 700, -0.35, 0.3); }
    else if (d < 1500 && aim > 2.2 && onTail(t, j)) m.breaking = 5;
    else if (d > 1500) {
      const back = add(t.flight.pos, scale(norm(t.flight.vel), -900)), low = w.terrain.cover(pos.x + f.x * 500, pos.z + f.z * 500) + 260;
      if (d > 2400) back.y = pos.y + clamp(low - pos.y, -500, 400) * (dist(back, pos) / 1600); p.goal = norm(sub(back, pos)); p.burner = true;
    }
  }
}
function flee(p: Plan, pos: Vec3, rel: Vec3, climb: number): void {
  const flat = norm(v3(-rel.x, 0, -rel.z)); p.goal = norm(v3(flat.x, pos.y < 2600 ? climb : 0, flat.z)); p.burner = true; p.throttle = 1;
}

/** Everything a bot does beyond chasing its target. Runs after the target has been attacked in the plain way, and may overrule it. */
export function fly(w: World, j: Jet, p: Plan): void {
  const m = j.bot!, inp = j.input, pos = j.flight.pos, t = w.jets.get(m.target), lead = leadOf(w, m);
  if (t?.alive) {
    attack(w, j, m, t, p);
    // A missile fired at somebody whose flares are still burning is wasted.
    if (inp.missile && m.skill > 0.5 && w.time < t.flareUntil) { inp.missile = false; m.fireWait = 0.6; }
  } else if (lead && m.target === NO_TARGET) formUp(j, lead, p);

  const chaser = w.jets.get(m.tail), shooting = t?.alive && dist(t.flight.pos, pos) < 900 && off(j, t.flight.pos) < 0.12;
  if (chaser?.alive && !shooting && onTail(chaser, j, 1000)) {
    // Turn hard across the chaser's nose, toward the side it is on, so that it overshoots.
    const rel = sub(chaser.flight.pos, pos), side = dot(rel, right(j.flight.rot)) >= 0 ? 1 : -1, r = right(j.flight.rot), f = forward(j.flight.rot), flat = norm(v3(r.x * side - f.x * 0.2, 0, r.z * side - f.z * 0.2));
    p.goal = norm(v3(flat.x, pos.y - w.terrain.cover(pos.x, pos.z) > 900 ? -0.15 : 0.12, flat.z)); p.aggression = 1.3; p.burner = len(j.flight.vel) < corner(j) + 40; p.throttle = 1;
  } else if (m.homing && !shooting) {
    const home = haven(w, j); if (!home) { m.homing = false; return; }
    const d = Math.hypot(home.x - pos.x, home.z - pos.z), high = Math.max(home.y + 220, Math.min(SERVICE_CEILING - 180, home.y + 330)), around = v3(home.z - pos.z, 0, pos.x - home.x);
    // Fly in, then circle low until the crew is done.
    p.goal = d > 800 ? norm(v3(home.x - pos.x, (high - pos.y) * clamp(2200 / d, 0.3, 1), home.z - pos.z)) : norm(v3(around.x, high - pos.y, around.z));
    p.burner = d > 1500; p.throttle = d > 1500 ? 1 : 0.75; p.aggression = 1;
  }
}

/** Seconds until the next missile shot. */
export const shotPause = (j: Jet, random: () => number): number => (6.6 - j.bot!.skill * 4.2 + random() * 4) * (styleOf(j) === 'sniper' ? 0.65 : 1);
/** The same against ships and ground targets, where dodging and aiming matter less and a quick hand decides. Beginners dither. */
export const strikePause = (m: BotMind, random: () => number): number => 0.6 + (1 - m.skill) * 7 + Math.max(0, 0.4 - m.skill) * 24 + random();
/** How far out a pilot fires, as a share of the lock range. */
export const shotRange = (j: Jet): number => MISSILES[j.input.weapon].lockRange * (styleOf(j) === 'sniper' ? 0.97 : 0.85);
/** How far away a missile gets noticed, in metres. */
export const alertRange = (m: BotMind): number => 1700 + m.skill * 1600;
