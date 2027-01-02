/** Computer pilots. They fly with the same inputs and limits as a person. */
import { AGM, ANTISHIP, BOMB, GUN, HEAT, MISSILES, type MissileType, RADAR } from './combat.ts';
import { CCA, ORDER, type Order, isAttackDrone, isCca, orderFor } from './drones.ts';
import { bomberPath } from './escort.ts';
import { flyAttack, guardPost, pickSite } from './groundbots.ts';
import { GROUND_ID } from './groundwar.ts';
import { DT, MODE, climbingAway, leadPoint, steerToward, takeoffInput } from './flight.ts';
import { type JetId } from './jets.ts';
import { DEG, type Vec3, add, angleBetween, clamp, dist, forward, len, norm, scale, sub, v3 } from './math.ts';
import { type AceId, type Style, isStriker, leadOf } from './pilots.ts';
import { raceThink } from './race.ts';
import { weighRadarPlanes } from './radarplane.ts';
import { SHIP_ID } from './ships.ts';
import { atSite } from './sites.ts';
import { alertRange, fly, shotPause, shotRange, strikePause, takeStock, weigh } from './tactics.ts';
import { HALF } from './terrain.ts';
import { HIDDEN } from './weather.ts';
import { type Jet, NO_TARGET, type World } from './world.ts';

export interface BotMind {
  /** 0..1. Better pilots react faster, aim tighter and flare more reliably. Comes from the difficulty and from `talent`. */
  skill: number;
  /** 0..1. Where this pilot stands among the bots of one difficulty. */
  talent: number;
  style: Style;
  /** Set while flying as an ace. `name` and `jet` are what the bot goes back to afterwards. */
  ace: AceId | null; name: string; jet: JetId;
  /** Its jet and loadout were chosen with `setJet`, so it keeps them and is never an ace. */
  assigned: boolean;
  /** Part of a mission, which has settled how good it is and what it does. It never comes back, and enemies don't go home for repairs. */
  cast?: { skill: number; role?: 'strike' | 'hunt' };
  /** Id of the pilot this bot flies as wingman for, or NO_TARGET. */
  lead: number;
  /** What its leader wants from it, and its place among those with the same leader. */
  order: Order; slot: number;
  /** Id of the enemy seen close behind, or NO_TARGET. */
  tail: number;
  /** Going home for repairs. */
  homing: boolean;
  /** Seconds left of turning away before the next attack. */
  breaking: number;
  /** The last enemy it told somebody about. */
  told: number;
  target: number; rethink: number;
  fireWait: number; flareWait: number; dodgeSide: number;
  wander: Vec3; aimError: Vec3;
  /** Practice target: cruises at this speed in m/s and never fights. 0 for a normal bot. */
  drone: number;
  /** Cloud hides the target from a heat seeker. */
  hazy: boolean;
  /** Still taking off. */
  departing: boolean;
  /** Flying clear of a ship after an attack on it. */
  leaving: boolean;
  /** Diving at something on the ground, so the ground ahead is no reason to turn away until it is close. */
  diving: boolean;
}
export const newBotMind = (random: () => number): BotMind => ({
  skill: 0.5, talent: random(), style: 'steady', ace: null, name: '', jet: 'falcon', assigned: false, lead: NO_TARGET, order: ORDER.cover, slot: 0, tail: NO_TARGET, homing: false, breaking: 0, told: NO_TARGET, target: NO_TARGET, rethink: random(), fireWait: 2 + random() * 3, flareWait: -1, dodgeSide: 1,
  wander: v3((random() - 0.5) * 6000, 900 + random() * 900, (random() - 0.5) * 6000), aimError: v3(), hazy: false, departing: false, leaving: false, diving: false, drone: 0,
});

/** 0 = clear, 1 or more = hits the ground soon along this direction. */
function blocked(w: World, pos: Vec3, dir: Vec3, speed: number, ahead = 6): number {
  // A turn gets wider with the square of the speed, so a fast jet has to look further ahead than the same few seconds.
  let worst = 0; const reach = speed * clamp(speed / 230, 1, 1.6);
  for (const look of [0.6, 1.3, 2.1, 3, 4, 5.2]) {
    if (look > ahead) break; const p = add(pos, scale(dir, reach * look));
    worst = Math.max(worst, clamp((110 - (p.y - w.terrain.cover(p.x, p.z))) / 130, 0, 1) * (1.35 - look * 0.14));
  }
  return worst;
}

export function botThink(w: World, j: Jet, random: () => number): void {
  const m = j.bot!, s = j.flight, inp = j.input, pos = s.pos, speed = len(s.vel);
  inp.missile = false; inp.flare = false; inp.gun = false; inp.brake = false;
  if (w.race) { raceThink(w, w.race, j); return; }
  if (s.mode !== MODE.air) m.departing = true; else if (climbingAway(s)) m.departing = false;
  if (m.departing) { Object.assign(inp, takeoffInput(s, j.spec)); return; }
  inp.gear = inp.hook = inp.launch = false;

  // A new order is followed at once, but not by a pilot on the way home for repairs. Without a leader in the air a CCA waits near home.
  const told = orderFor(w, j), changed = told.order !== m.order; if (changed || (told.order === ORDER.attack && told.target !== m.target)) { m.order = told.order; m.rethink = 0; }
  if (changed && m.homing && w.jets.get(m.lead)?.alive) w.events.push({ t: 'radio', from: j.id, to: m.lead, line: 'home' });
  m.rethink -= DT; m.fireWait -= DT;
  if (m.rethink <= 0) {
    m.rethink = 0.8 + random() * 0.8;
    let best = Infinity; const f = forward(s.rot); m.target = NO_TARGET;
    // In bomber escort one side fights around the bomber, and most of the other side goes for it.
    const run = w.escort, bomber = run ? w.jets.get(run.bomber) : undefined, guarding = !leadOf(w, m) && !!bomber?.alive && run?.state === 'flying' && run.team === j.team;
    // In carrier battle three go for the enemy's ships and the others stay near their own carrier.
    // In ground attack it is the same with bases. Aces hunt jets, and wingmen do as their leader does.
    const ground = w.mode === 'ground', battle = w.mode === 'carriers' || ground, lead = leadOf(w, m), raider = isStriker(w, j), regroup = m.order === ORDER.regroup, home = w.carrier(j.team), homeAt = ground ? guardPost(w, j) : v3(home.x, 700, home.z), waiting = isCca(j) && !lead && m.order !== ORDER.free;
    if (!m.drone && !regroup) for (const t of w.jets.values()) {
      if ((t === bomber && run?.state !== 'flying') || w.tankers.has(t.id)) continue; // Tankers are left alone
      if (!t.alive || t.team === j.team || (t.flight.mode !== MODE.air && !atSite(w, t)) || !w.seen(j, t)) continue;
      const rel = sub(t.flight.pos, pos), d = len(rel); if (waiting && d > CCA.guard) continue;
      const crowd = [...w.jets.values()].filter((o) => o !== j && o.team === j.team && o.bot?.target === t.id).length;
      let cost = d * (1 + angleBetween(f, rel) * 0.45) + crowd * 1500;
      if (t === bomber) cost = j.id % 5 < 3 ? cost * 0.3 - crowd * 450 : cost * 1.3;
      else if (guarding) {
        const near = dist(t.flight.pos, bomber.flight.pos); if (near > 5200 && d > 1800) continue;
        cost = cost * 0.5 + near * 0.8 - (t.input.target === bomber.id ? 1500 : 0);
      }
      else if (raider) cost += t.input.target === j.id ? 0 : 1800; // Not worth turning back for, unless it is after this jet
      else if (battle) cost = cost * 0.6 + dist(t.flight.pos, homeAt) * 0.6 - (t.input.target >= SHIP_ID ? 1500 : 0);
      if (isAttackDrone(t)) cost += 1200; else if (isCca(t)) cost += 500; // Pilots come first
      if (t.rotor) cost += 1300; // Low, slow and hard to get at between the hills
      if (!raider || lead) cost = weigh(w, j, t, cost); cost = weighRadarPlanes(w, j, t, cost, !raider && !lead && !guarding); if (cost < best) { best = cost; m.target = t.id; }
    }
    if (raider && ground) { const s = pickSite(w, j); if (s && s.cost < best) { best = s.cost; m.target = s.id; } }
    else if (raider) for (const s of w.ships) {
      if (s.team === j.team || s.sunkAt !== null) continue;
      // One of them clears the destroyers out of the way first.
      const d = dist(pos, v3(s.x, 0, s.z)), cost = 2300 + d * 0.12 + (s.kind === 'carrier' ? 0 : j.id % 5 === 0 ? -400 : 900); if (cost < best) { best = cost; m.target = s.id; }
    }
    if (told.target !== NO_TARGET) m.target = told.target;
    if (!m.drone) takeStock(w, j);
    const aim = m.target < SHIP_ID ? w.jets.get(m.target)?.flight.pos : undefined; m.hazy = !!aim && w.weather.clear(pos, aim) <= HIDDEN;
    const e = (1 - m.skill) * 30;
    m.aimError = v3((random() - 0.5) * e, (random() - 0.5) * e, (random() - 0.5) * e);
    if (random() < 0.3) m.dodgeSide = -m.dodgeSide;
    if (guarding) { // Nobody to fight: stay a little ahead of the bomber.
      const at = bomberPath(run.route, run.team).at(run.progress * bomberPath(run.route, run.team).length + 900), side = (j.id % 5 - 2) * 260; m.wander = v3(at.pos.x + at.dir.z * side, at.pos.y + 120 + (j.id % 3) * 90, at.pos.z - at.dir.x * side);
    } else if ((battle || waiting) && !raider) { if (dist(pos, m.wander) < 900 || dist(m.wander, homeAt) > 3600) m.wander = add(homeAt, v3((random() - 0.5) * 5000, random() * 500, (random() - 0.5) * 5000)); }
    else if (dist(pos, m.wander) < 1200) m.wander = v3((random() - 0.5) * 9000, 700 + random() * 1200, (random() - 0.5) * 9000);
  }

  const t = w.jets.get(m.target);
  let goal = norm(sub(m.wander, pos)), burner = speed < 230, throttle = 0.95, aggression = 0.8;
  inp.target = m.target;
  if (m.drone) { burner = false; throttle = clamp(0.5 + (m.drone - speed) / 30, 0, 1); aggression = 0.4; }

  if (t?.alive) {
    const d = dist(t.flight.pos, pos);
    const lead = add(leadPoint(pos, s.vel, t.flight.pos, t.flight.vel, GUN.speed), m.aimError);
    goal = norm(sub(d < 1500 ? lead : add(t.flight.pos, scale(t.flight.vel, clamp(d / 900, 0, 3))), pos));
    const off = angleBetween(forward(s.rot), sub(lead, pos));
    burner = d > 1600 || speed < 200; aggression = 1;
    // Do not overshoot a slower target.
    if (d < 500 && speed > len(t.flight.vel) + 25 && off < 0.6) { throttle = 0.2; burner = false; inp.brake = true; }
    if (d < 1000 && off < 0.035 + 7 / d) inp.gun = random() < 0.35 + m.skill || inp.gun;
    // Changing weapon starts the lock again, so the switch between the two comes later the second time.
    inp.weapon = d > (inp.weapon === RADAR ? 1900 : 2500) && j.ammo[RADAR] > 0 ? RADAR : j.ammo[HEAT] > 0 && !m.hazy ? HEAT : RADAR;
    if (j.lock >= 1 && j.lockTarget === t.id && m.fireWait <= 0 && d > 350 && d < shotRange(j)) {
      inp.missile = true; m.fireWait = shotPause(j, random);
    }
  }

  const ship = m.target >= SHIP_ID ? w.mark(m.target, pos) : null;
  if (ship?.ship) {
    // Come in level, let the missiles go, use the gun on the way past, then get well clear, back over the map, before the next run.
    const at = ship.ship, d = dist(ship.pos, pos), off = angleBetween(forward(s.rot), sub(ship.pos, pos));
    if (d < 750) m.leaving = true; else if (d > 4300 || (d > 2600 && j.ammo[RADAR] > 0 && off < 0.9)) m.leaving = false;
    // Anti-ship missiles go from outside the reach of the ships' guns, bombs from high up, everything else on the way in.
    const high = pos.y - ship.pos.y, best = ([ANTISHIP, BOMB, AGM, RADAR] as MissileType[]).find((k) => j.ammo[k] > 0 && (k !== BOMB || high > 500)) ?? HEAT;
    if (m.leaving) {
      const side = m.dodgeSide * 0.5, out = norm(v3((pos.x - at.x) * 0.4 - Math.sign(at.x) * 900, 0, pos.z - at.z)), f = forward(s.rot), way = d < 1100 ? v3(f.x, 0, f.z) : out;
      goal = norm(v3(way.x + way.z * side, clamp((450 - pos.y) / 900, -0.3, 0.4), way.z - way.x * side)); burner = true; throttle = 1;
    } else {
      goal = norm(d < 1500 ? sub(ship.pos, pos) : sub(v3(ship.pos.x, (j.ammo[BOMB] > 0 && !(m.cast && j.ammo[ANTISHIP] > 0) ? 1100 : 230) + m.skill * 260 + (j.id % 3) * 90, ship.pos.z), pos)); burner = speed < 260;
      if (d < 1200 && off < 0.05) inp.gun = true;
      inp.weapon = best;
      if (j.lock >= 1 && j.lockTarget === m.target && m.fireWait <= 0 && d < MISSILES[inp.weapon].lockRange * 0.8) { inp.missile = true; m.fireWait = strikePause(m, random); if (best === ANTISHIP && j.ammo[best] === 1) { m.leaving = true; m.dodgeSide = -m.dodgeSide; } }
    }
  }

  const site = m.target >= GROUND_ID ? w.targets[m.target - GROUND_ID] : undefined; m.diving = false;
  if (site && site.health > 0) ({ goal, burner, throttle } = flyAttack(w, j, site, m, random));

  if (!m.drone) { const p = { goal, throttle, burner, aggression }; fly(w, j, p); ({ goal, throttle, burner, aggression } = p); }

  // A missile is coming: turn across it and flare late.
  let threat = Infinity, from: Vec3 | null = null;
  if (!m.drone) for (const mi of w.missiles) if (mi.target === j.id && !mi.decoy && !mi.lost) { const d = dist(mi.pos, pos); if (d < threat) { threat = d; from = mi.pos; } }
  if (from && threat < alertRange(m)) {
    const away = norm(sub(pos, from));
    goal = norm(v3(-away.z * m.dodgeSide + away.x * 0.25, pos.y > 500 ? -0.3 : 0.12, away.x * m.dodgeSide + away.z * 0.25));
    burner = false; aggression = 1.2;
    if (threat < 1500 && m.flareWait < 0) m.flareWait = (1 - m.skill) * 1.5 + random() * 0.4;
  }
  if (m.flareWait >= 0) { m.flareWait -= DT; if (m.flareWait < 0) inp.flare = random() < 0.35 + m.skill * 0.6; }

  if (pos.y > 3200) goal.y = Math.min(goal.y, -0.15);
  if (speed < 120) { goal = norm(v3(goal.x, Math.min(goal.y, -0.05), goal.z)); burner = true; throttle = 1; inp.brake = false; }
  // Stay inside the map, whatever else is going on.
  const lim = HALF - 1300;
  if (Math.abs(pos.x) > lim || Math.abs(pos.z) > lim) goal = norm(v3(-pos.x, clamp(900 - pos.y, -1500, 1500), -pos.z));

  // Stay out of the ground. Check the current path and the wanted one; if either meets the
  // hills, fan out and take the clear direction closest to where we want to go.
  const vd = norm(s.vel);
  const danger = Math.max(blocked(w, pos, vd, speed, m.diving ? 3 : 6), blocked(w, pos, goal, speed, m.diving ? 3 : 6) * 0.6);
  if (danger > 0.15) {
    const heading = Math.atan2(vd.x, vd.z);
    let best = Infinity, pick = v3(vd.x, 1.2, vd.z);
    for (const side of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8]) for (const climb of [0.1, 0.45, 0.9]) {
      const c = norm(v3(Math.sin(heading + side), climb, Math.cos(heading + side)));
      const cost = blocked(w, pos, c, speed) * 6 + angleBetween(c, goal) * 0.5 + angleBetween(c, vd) * 0.9;
      if (cost < best) { best = cost; pick = c; }
    }
    goal = norm(pick); inp.gun = false; aggression = 1.4;
    if (speed > 240) { burner = false; throttle = 0.7; if (speed > 280) inp.brake = true; }
  }

  const st = steerToward(s, goal, aggression);
  const limit = danger > 0.3 ? 1 : 0.62 + m.skill * 0.33;
  inp.pitch = clamp(st.pitch, -0.6, limit); inp.roll = st.roll; inp.yaw = st.yaw;
  inp.throttle = throttle; inp.burner = burner;
  // Target far behind: commit to the turn.
  if (angleBetween(forward(s.rot), goal) > 120 * DEG) inp.pitch = limit;
}
