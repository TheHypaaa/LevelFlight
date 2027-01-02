/** Everything drawn over the 3D view while flying. */
import {
  HIDDEN, SHIP_ID, ORDER, LADDER, nextRung, type MissionSnap, aimPoint, shipsIn, subsIn, surfaced, isSub, SONAR, TORPEDO, type SeenSub, GUN, HALF, JETS, type JetSnap, MODE, MATCH, MISSILES, NO_TARGET, type RosterEntry, type TargetKind, TEAM_NAMES, type Team, type Terrain, targetPoint, type Vec3, WORLD_POINTS, add,
  BOOST, DEG, FUEL, ROCKETS, barrel, handling, takesSeat, turnRate, BOMBING, bombReach, fallPoint, type GhostRun, courseOn, airDensity, radarLockReach, angleBetween, availableG, clamp, dist, footing, forward, leadPoint, len, norm, scale, sub, up, v3, BASE_NAMES, GROUND_ATTACK, GROUND_BASES, SITE, SITE_NAMES, SITE_PLACES, type MissileSiteSnap, isSite, soldiersIn, groundIn, isGround, siteCentre,
} from '@levelflight/shared';
import { type Action, label } from './bindings.ts';
import { type Box, placeTag } from './tags.ts';
import type { Controls } from './controls.ts';
import { BAR, aimMark, banner, barAt, fuelAt, fuelBar, heatBar, jetPip, noseMark, readings, speedBar, storeIcon } from './gauges.ts';
import { sightsOf } from './view/cockpit.ts';
import { helmet, helmetPlaces, tapeAt } from './helmet.ts';
import { DIM, FONT, FRIEND, INK, LINE, NUM, ORANGE, RED, YELLOW } from './look.ts';
import { footHud } from './foothud.ts';
import { Procedures } from './procedures.ts';
import type { Frame, Session } from './session.ts';
import { missionAlarm, missionTop } from './missionhud.ts';
import { courseLine, ghostMark, raceGains, raceMap, raceMarks, raceNames, raceTop, trialTop } from './racehud.ts';
import { RefuelHelp } from './refuel.ts';
import { CLOSE, headingOf, roughly, urgency, type Warning, warnings } from './threats.ts';
import type { Panel } from './view/glass.ts';
import type { Stage } from './view/stage.ts';

/** Behind bars and the like, where there is no glass. */
const PLATE = 'rgba(10,16,22,0.42)';

export interface FeedLine { text: [string, string][]; until: number }

export class Hud {
  /** Width of a phone's camera notch on the left, in CSS pixels. */
  inset = 0;
  c: CanvasRenderingContext2D; private canvas: HTMLCanvasElement; private map: HTMLCanvasElement; private terrain: Terrain;
  private plates: Panel[] = []; /** Where there is text already that names must not cover. */ private taken: Box[] = [];
  /** Canvas pixels per CSS pixel. Phones have three, but two look the same here and are half the work. */
  private static density = (): number => Math.min(2, window.devicePixelRatio || 1);
  feed: FeedLine[] = []; private noticeAt = 0; private hitAt = -9; private killAt = -9; private tallies: { id: number; amount: number; at: number; pos: Vec3 | null }[] = []; private bomberHealth = 1; private bomberHitAt = -9; private carrierHealth = 1; private carrierHitAt = -9; private baseHealth = 1; private baseHit = { at: -9, name: '' }; private hurtAt = -9; private hurtFrom: Vec3 | null = null; private notice: { text: string; sub: string; until: number; colour: string } | null = null;
  readonly procedures = new Procedures(); private refuel = new RefuelHelp(); /** What is being said on the radio. */ caption: { name: string; text: string; foe?: boolean } | null = null; showNet = false; fps = 60;
  /** Whether an enemy can see this jet. Shown to pilots of stealth jets. */
  spotted = true;
  /** Enemies that only teammates see, drawn hollow. For jets with a datalink. */
  relayed: ReadonlySet<number> = new Set();
  /** Until when to point at the team's own radar plane, because somebody is shooting at it. */
  alarm = 0;
  /** Hides the match clock and score. */
  training = false;
  /** A place to fly to, pointed at by an arrow when it is out of view. */
  marker: Vec3 | null = null;
  /** The pilot's laps and ghost in a race, whether to show the ghost, and the time to beat. */
  ghost: GhostRun | null = null; showGhost = true; /** When they last flew close past a rival. */ passedAt = -9; best: number | undefined;

  constructor(canvas: HTMLCanvasElement, map: HTMLCanvasElement, terrain: Terrain) { this.canvas = canvas; this.c = canvas.getContext('2d')!; this.map = map; this.terrain = terrain; }
  /** Your own shots landing. Gun hits close together add up to one number. */
  hit(t: number, victim: number, damage: number, killed = false, at: Vec3 | null = null): void {
    this.hitAt = t; if (killed) { this.killAt = t; return; }
    const last = this.tallies.find((h) => h.id === victim && t - h.at < 0.6); if (last) { last.amount += damage; last.at = t; } else this.tallies.push({ id: victim, amount: damage, at: t, pos: at });
  }
  hurt(t: number, from: Vec3 | null): void { this.hurtAt = t; this.hurtFrom = from; }
  /** When whoever needs protection in a mission was last hit. */
  wardHitAt = -9; private wardHealth = 1;
  follow(m: MissionSnap, t: number): void { const v = m.ward?.health ?? 1; if (v < this.wardHealth - 0.0001) this.wardHitAt = t; this.wardHealth = v; }
  private refused = { text: '', until: -9 }; private kills: { title: string; sub: string; points: number; until: number }[] = [];
  /** A kill, told beside the jet instead of in front of it. */
  score(points: number, title: string, sub: string[], t: number): void { this.kills.unshift({ title, sub: sub.join(', '), points, until: t + 2.8 }); this.kills.length = Math.min(3, this.kills.length); }
  private scored(u: number, W: number, H: number, now: number): void {
    this.kills = this.kills.filter((k) => k.until > now); const tall = W < H, x = tall ? W / 2 : W / 2 + 112 * u; let y = H * 0.5 + (tall ? -96 : 6) * u;
    for (const k of this.kills) { this.c.globalAlpha = clamp((k.until - now) * 3, 0, 1); const side = tall ? 'center' : 'left'; if (k.points) { this.text(`+${k.points}`, x, y, 23 * u, INK, side, NUM, 700); y += 24 * u; } this.text(k.title, x, y, 15 * u, INK, side, FONT, 700); y += 20 * u; if (k.sub) { this.text(k.sub, x, y, 13 * u, DIM, side); y += 20 * u; } y += 8 * u; } this.c.globalAlpha = 1;
  }
  private path: { dir: Vec3; at: number; rate: number } | null = null;
  /** How fast the flight path bends, in degrees a second, evened out over a moment. */
  private turning(me: JetSnap, now: number): number {
    const dir = norm(me.vel), p = this.path, dt = p ? now - p.at : 0; if (!p || dt > 0.5 || dt < 0) { this.path = { dir, at: now, rate: 0 }; return 0; } if (dt < 0.004) return p.rate;
    const rate = p.rate + (angleBetween(p.dir, dir) / DEG / dt - p.rate) * (1 - Math.exp(-dt * 7)); this.path = { dir, at: now, rate }; return rate;
  }
  /** Whether a notice is on the screen. */
  telling = false;
  say(text: string, sub: string, until: number, colour = INK): void { this.notice = { text, sub, until, colour }; }
  push(line: [string, string][], t: number): void { this.feed.unshift({ text: line, until: t + 6 }); this.feed.length = Math.min(5, this.feed.length); }
  clear(): void { const d = Hud.density(); this.c.setTransform(d, 0, 0, d, 0, 0); this.c.clearRect(0, 0, innerWidth, innerHeight); }
  reset(): void { this.marker = null; this.alarm = 0; this.passedAt = -9; this.kills = []; this.path = null; this.ghost = null; this.caption = null; this.procedures.way = null; this.feed = []; this.notice = null; this.hitAt = this.killAt = this.hurtAt = -9; this.tallies = []; this.bomberHealth = this.carrierHealth = 1; this.bomberHitAt = this.carrierHitAt = this.baseHit.at = this.wardHitAt = -9; this.wardHealth = 1; this.baseHealth = 1; this.clear(); }

  /** Returns the width. */
  text(s: string, x: number, y: number, size: number, colour = INK, align: CanvasTextAlign = 'left', font = FONT, weight = 500): number {
    const c = this.c; c.font = `${weight} ${size}px ${font}`; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(8,14,20,0.42)'; c.lineWidth = Math.max(2, size * 0.14);
    if (font !== NUM) { c.textAlign = align; c.strokeText(s, x, y); c.fillStyle = colour; c.fillText(s, x, y); return c.measureText(s).width; }
    // Numbers: every digit gets the room of a zero.
    const zero = c.measureText('0').width, chars = [...s], widths = chars.map((k) => (k >= '0' && k <= '9' ? zero : c.measureText(k).width)), total = widths.reduce((a, b) => a + b, 0), x0 = x - (align === 'right' ? total : align === 'center' ? total / 2 : 0); c.textAlign = 'center';
    for (const pass of ['stroke', 'fill'] as const) { if (pass === 'fill') c.fillStyle = colour; let at = x0; chars.forEach((k, i) => { c[`${pass}Text`](k, at + widths[i] / 2, y); at += widths[i]; }); }
    return total;
  }
  /** The name over a mark. It makes way for other names and the readouts, and is left out where there is no room. */
  private tag(s: string, x: number, y: number, size: number, colour: string, u: number, weight = 500): void {
    if (!s) return; this.c.font = `${weight} ${size}px ${FONT}`; const w = this.c.measureText(s).width + 8 * u, h = size * 1.25, at = placeTag(this.taken, x, y, w, h, w / 2 + 60 * u); if (!at) return;
    this.taken.push({ x0: at.x - w / 2, y0: at.y - h / 2, x1: at.x + w / 2, y1: at.y + h / 2 }); this.text(s, at.x, at.y, size, colour, 'center', FONT, weight);
  }
  private width(s: string, size: number, weight = 500): number { this.c.font = `${weight} ${size}px ${FONT}`; return this.c.measureText(s).width; }
  /** How far words centred on x, between y0 and y1, have to move to be clear of the readouts. They stay where nothing near is free. */
  private aside(x: number, y0: number, y1: number, w: number, u: number): { x: number; y: number } {
    const y = (y0 + y1) / 2, h = y1 - y0, wide = w + 8 * u, at = placeTag(this.taken, x, y, wide, h, wide / 2 + 130 * u) ?? { x, y }; this.taken.push({ x0: at.x - wide / 2, y0: at.y - h / 2, x1: at.x + wide / 2, y1: at.y + h / 2 }); return { x: at.x - x, y: at.y - y };
  }
  line(pts: [number, number][], colour: string, w = 1.6, close = false): void {
    const c = this.c; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (close) c.closePath(); c.lineCap = 'round'; c.strokeStyle = 'rgba(8,14,20,0.4)'; c.lineWidth = w + 2; c.stroke(); c.strokeStyle = colour; c.lineWidth = w; c.stroke();
  }
  circle(x: number, y: number, r: number, colour: string, w = 1.6, a0 = 0, a1 = Math.PI * 2): void {
    const c = this.c; c.beginPath(); c.arc(x, y, r, a0, a1); c.strokeStyle = 'rgba(8,14,20,0.4)'; c.lineWidth = w + 2; c.stroke(); c.strokeStyle = colour; c.lineWidth = w; c.stroke();
  }
  pill(x: number, y: number, w: number, h: number, colour: string, r = h / 2): void { const c = this.c; c.beginPath(); c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); c.fillStyle = colour; c.fill(); }
  bar(x: number, y: number, w: number, h: number, v: number, colour: string): void { this.pill(x - 1, y - 1, w + 2, h + 2, PLATE); if (v > 0) this.pill(x, y, Math.max(h, w * clamp(v, 0, 1)), h, colour); }
  /** A piece of glass, which the 3D view draws, with a faint line around it. */
  glass(x: number, y: number, w: number, h: number, r = h / 2): void { this.plates.push({ x, y, w, h, r }); const c = this.c; c.beginPath(); c.roundRect(x + 0.25, y + 0.25, w - 0.5, h - 0.5, r); c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 0.75; c.stroke(); }
  private range = (d: number): string => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`);

  draw(f: Frame, session: Session, stage: Stage, ctl: Controls, now: number): void {
    const d = Hud.density(), W = innerWidth, H = innerHeight; if (this.canvas.width !== Math.round(W * d) || this.canvas.height !== Math.round(H * d)) { this.canvas.width = Math.round(W * d); this.canvas.height = Math.round(H * d); }
    this.clear(); this.plates = []; const c = this.c, u = clamp(H / 900, 0.72, 1.25), roster = new Map(session.roster.map((r) => [r.id, r])), mine = roster.get(session.myId), team: Team = mine?.team ?? 0;
    const touch = ctl.method === 'touch', upright = touch && W < 560 && H > W;
    const race = f.snap.race, course = race && courseOn(this.terrain, race.course), task = f.snap.mission; let clear = 0; // Where the readouts at the top end
    if (race) { const edge = touch ? this.beforeTools(W) : W; if (race.trial) trialTop(this, f, this.ghost, this.best, session.myId, label('again', ctl.method), edge, W, u); else raceTop(this, f, course!, session.myId, roster, edge, W, u); this.drawFeed(W, u, now, touch); }
    else if (task) { clear = missionTop(this, task, touch ? this.beforeTools(W) : W, W, H, u, now); this.drawFeed(W, u, now, touch); }
    else { if (!this.training) { this.top(f, W, u, team, session.roster, session.myId, touch ? this.beforeTools(W) : W); this.run(f, W, u, team, now); this.battle(f, W, u, team, now); this.launchers(f, W, u, team); this.bases(f, W, u, team, now); } this.drawFeed(W, u, now, touch); }
    const me = f.me, self = f.self, fight = f.snap.boarding, foot = ctl.boots.on ? fight?.foot : null;
    if (foot && fight) {
      footHud(this, fight, foot, stage, ctl, { at: this.hitAt, killed: this.killAt }, now, u, W, H); this.scored(u, W, H, now);
      const hurt = clamp(1 - (now - this.hurtAt) / 0.6, 0, 1), low = foot.health < 0.4 ? (0.4 - foot.health) * 1.2 : 0; if (hurt + low > 0) this.redden(hurt * 0.4 + low, W, H); if (hurt > 0 && this.hurtFrom) this.arrow(stage, foot.eye, this.hurtFrom, W, H, 110 * u, RED, 12 * u);
    } else if (me?.alive && mine) {
      const spec = ctl.spec, speed = len(me.vel), flying = me.mode === MODE.air, heli = ctl.rotor, slow = flying && !heli && me.vtol < 0.3 && availableG(spec, speed, airDensity(me.pos.y), me.gear) < (me.gear > 0 ? 1.25 : 1.7);
      let astray = ''; if (race) { raceNames(this, f, stage, roster, u, W, H); if (race.trial && this.ghost && this.showGhost) ghostMark(this, this.ghost, me.pos, stage, u, W, H); astray = raceMarks(this, f, course!, stage, u, W, H); }
      else {
        this.taken = []; const x = barAt(W, u), right = fuelAt(W, u, touch && !upright), y = H * 0.5, block = (x0: number, y0: number, x1: number, y1: number) => { this.taken.push({ x0, y0: y + y0 * u, x1, y1: y + y1 * u }); };
        block(-1e4, -1e4, 0, 1e4); block(W, -1e4, W + 1e4, 1e4); // Beyond the edges of the screen
        if (flying) { block(x - 8 * u, -BAR, x + 18 * u, BAR); block(right - 18 * u, -BAR, right + 10 * u, BAR); block(right - 74 * u, BAR, right + 8 * u, BAR + 28); } if (ctl.helmet) for (const [x0, y0, x1, y1] of helmetPlaces(W, H, u, touch && !upright, upright)) this.taken.push({ x0, y0, x1, y1 }); else if (ctl.view !== 'cockpit' || this.training) block(x - 8 * u, BAR, x + 72 * u, BAR + 88); // The two bars and the numbers under them
        this.target(f, me, stage, roster, ctl, u, W, H); this.others(f, me, stage, roster, team, ctl, u, W, H, now); this.mission(f, me, stage, team, ctl, u, W, H, now); this.fleet(f, me, stage, team, ctl, u, W, H, now); this.sites(f, me, stage, team, ctl, u, W, H, now); this.places(f, me, stage, team, ctl, u, W, H, now); if (task) astray = missionAlarm(this, task, u, W, H);
      }
      if (this.marker) { const p = stage.project(this.marker), d = dist(this.marker, me.pos); const k = 7 * u; if (task && this.on(p, W, H, 10)) this.line([[p.x, p.y - k], [p.x + k, p.y], [p.x, p.y + k], [p.x - k, p.y]], YELLOW, 2.4, true); if (this.on(p, W, H, 10)) this.text(this.range(d), p.x, p.y - (task ? 21 * u : 0), 14 * u, YELLOW, 'center', NUM, 700); else this.arrow(stage, me.pos, this.marker, W, H, Math.min(W, H) * 0.3, YELLOW, 15 * u); }

      // Nose marker and the point the player is steering for.
      const nose = stage.project(add(me.pos, scale(forward(me.rot), 1400))), aim = stage.project(add(me.pos, scale(ctl.aim, 1400)));
      const arm = ctl.carried.length ? MISSILES[ctl.weapon] : null, own = arm?.key === 'heat' && spec.heatCone ? Math.max(spec.heatCone, arm.lockCone) : arm?.lockCone ?? 0;
      if (nose.front && ctl.view !== 'cockpit') noseMark(this, nose.x, nose.y, flying && !race && arm?.class === 'missile' ? { ...arm, cone: own } : null, self.ammo[ctl.weapon] > 0, self.lock, u);
      if (flying && me.turret) { const g = stage.project(add(me.pos, scale(barrel(me, me.turret), 1400))), r = 5 * u; if (g.front) { this.line([[g.x - r, g.y - r], [g.x + r, g.y + r]], me.firing ? ORANGE : INK, 1.8); this.line([[g.x - r, g.y + r], [g.x + r, g.y - r]], me.firing ? ORANGE : INK, 1.8); } } // Where the gunner has the gun
      if (nose.front && ctl.carried.length && MISSILES[ctl.weapon].class === 'rocket') this.circle(nose.x, nose.y, 24 * u, self.ammo[ctl.weapon] ? YELLOW : DIM, 1.8); // Rockets go where the nose points
      if (flying && !race && ctl.carried.length && MISSILES[ctl.weapon].class === 'bomb') this.bombsight(f, me, stage, team, ctl, u, W, H);
      if (aim.front && ctl.circle) aimMark(this, aim.x, aim.y, ctl.view === 'cockpit' ? { ...nose, front: false } : nose, u);
      const kill = now - this.killAt < 0.55; if ((kill || now - this.hitAt < 0.22) && nose.front) { const a = (kill ? 14 : 13) * u, b = (kill ? 27 : 20) * u; for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.line([[nose.x + x * a, nose.y + y * a], [nose.x + x * b, nose.y + y * b]], kill ? RED : '#ffffff', kill ? 3.6 : 2.4); }
      this.sonar(f, me, team, ctl, u, W, H, now); this.damage(f, stage, u, W, H, now); this.scored(u, W, H, now);

      // Looking ahead in the cockpit, the jet's own displays show speed, height, throttle and map. The lesson card covers them, so lessons keep the usual readouts. A helmet display always has them.
      const inside = ctl.view === 'cockpit' && !this.training && nose.front && Math.hypot(nose.x - W / 2, nose.y - H / 2) < H * 0.4;
      // Speed and what it means on the left, what is left to burn on the right
      const cy = H * 0.5, lx = barAt(W, u), density = airDensity(me.pos.y), alt = me.pos.y, ground = Math.max(0, this.terrain.height(me.pos.x, me.pos.z)), winged = flying && me.vtol < 0.5 && !heli, turn = this.turning(me, now);
      if (winged && !ctl.hover) speedBar(this, spec, speed, density, ctl.base, lx, cy, u);
      const { fuel, boost } = self.flight, tank = fuel >= 0; if (tank || boost >= 0) fuelBar(this, tank ? fuel : boost, tank ? FUEL.low : 0.3, tank ? fuel === 0 : boost < (me.engine > 1.02 ? 0.01 : BOOST.relight), fuelAt(W, u, touch && !upright), cy, u, race ? 'Boost' : 'Fuel'); if (race && flying && race.clock >= 0) raceGains(this, this.terrain, me, self.flight.draft, now - this.passedAt < 1.6, fuelAt(W, u, touch && !upright), cy - (BAR + 15) * u, u);
      if (ctl.helmet) helmet(this, { me, stage, sight: ctl.sight, slow, above: alt - ground < 400 ? alt - ground : null, missile: flying && !race && arm?.class === 'missile' ? { ...arm, cone: own } : null, ready: self.ammo[ctl.weapon] > 0, lock: self.lock, quiet: this.telling, buttons: touch && !upright, upright, hovering: !!JETS[mine!.type].hovers && (me.vtol > 0 || ctl.hover) }, W, H, u);
      if (!inside || ctl.helmet) {
        if (!ctl.helmet) readings(this, { speed, high: alt, above: heli ? Math.max(0, alt - Math.max(ground, footing(me.pos)?.height ?? 0) - handling(ctl.jet).stand) : winged && alt - ground < 400 ? alt - ground : null, turn: winged && !upright ? turn : null, most: turnRate(spec, speed, density) / DEG, slow }, lx, cy, u);
        const vy0 = me.vel.y, doing = heli ? (!flying ? 'On the ground' : Math.abs(vy0) < 0.7 ? 'Level' : `${vy0 > 0 ? 'Up' : 'Down'} ${Math.abs(vy0).toFixed(0)} m/s`) : ctl.hovering ? (Math.abs(ctl.throttle - 0.5) < 0.07 ? 'Holding height' : ctl.throttle > 0.5 ? 'Climbing' : 'Sinking') : !flying || ctl.hover ? (me.engine > 1.02 ? 'Afterburner' : `Throttle ${Math.round(ctl.throttle * 100)}%`) : ctl.formation.off ? 'With the tanker' : ctl.base < spec.stallSpeed * 1.3 ? 'Landing speed' : '';
        if (doing) this.text(doing, lx, cy - (BAR + 15) * u, 13 * u, LINE, 'center', FONT, 600);
      }
      if (!race && !spec.noGun) heatBar(this, self.gunHeat, self.jammed, W / 2, cy + (BAR + 26) * u, u);
      if (spec.stealth && flying && !this.training && !race) this.text(this.spotted ? 'Enemies see you' : 'Hidden', upright ? 14 : W / 2, H - (touch ? 38 : 62 * u), 13 * u, this.spotted ? YELLOW : FRIEND, upright ? 'left' : 'center', FONT, 650);
      this.weapons(f, spec.health, ctl, u, W, H); this.wingmen(f, me, roster, ctl, u, W, H); if (!inside || (ctl.helmet && ctl.sight && sightsOf(ctl.jet).length === 1)) this.radar(f, me, roster, team, ctl, u, W, H); this.threats(f, me, stage, u, W, H, now, label('flare', ctl.method), team, roster);

      // Warnings, most urgent first
      const vy = me.vel.y, look = race ? 1.1 : 2.4, room = alt - Math.max(ground, this.terrain.surface(me.pos.x + me.vel.x * look, me.pos.z + me.vel.z * look)) + vy * look; // Canyon walls are close, and the turn is part of the course
      let warn = ''; if (self.outFor > 0) warn = `Turn back. Leaving the combat area in ${Math.ceil(MATCH.outLimit - self.outFor)}`; else if (heli) { const down = alt - Math.max(ground, footing(me.pos)?.height ?? 0); if (flying && ((vy < -7 && down + vy * 2.2 < 4) || (speed > 25 && room < 2))) warn = 'Pull up'; } else if (flying && me.vtol < 0.5 && me.gear < 1 && room < (race ? 8 : 30) && vy < 6) warn = 'Pull up'; else if (astray) warn = astray; else if (slow) warn = me.gear > 0 ? 'Too slow. Add throttle' : 'Too slow. Lower the nose';
      if (ctl.triedMissile && ctl.active && !race && arm) this.refused = { text: !self.ammo[ctl.weapon] ? `No ${arm.short.toLowerCase()} ready` : arm.class === 'missile' && self.lock < 1 ? 'No lock' : '', until: now + 1.1 };
      if (this.refused.text && now < this.refused.until && !warn) this.text(this.refused.text, W / 2, H * 0.735, 20 * u, RED, 'center', FONT, 700);
      if (warn) this.text(warn, W / 2, H * (inside ? 0.58 : 0.68), 24 * u, RED, 'center', FONT, 700); else if (flying && self.repairing && (me.health < 1 || self.flares < spec.flares || ctl.carried.some((w) => self.ammo[w] < ctl.caps[w]))) this.text('Repairing and rearming', W / 2, H * 0.68, 17 * u, FRIEND, 'center'); else if (flying && !race && session.weather.density(me.pos) > 0.5) this.text(spec.stealth > 0.3 && !this.spotted ? 'In cloud. Nobody can see you' : 'In cloud. Heat seekers cannot see you', W / 2, H * 0.68, 15 * u, DIM, 'center');
      if (!race) this.refuel.draw(this, me, self, ctl.tanker, stage, ctl, u, W, H, !!warn || this.training || f.snap.missiles.some((m) => m.target === me.id));
      if (!race) this.procedures.draw(this, me, self, mine.type, team, stage, ctl, this.terrain, u, W, H, !!warn || this.training || this.refuel.busy || f.snap.missiles.some((m) => m.target === me.id));
      const hurt = clamp(1 - (now - this.hurtAt) / 0.7, 0, 1), low = me.health < 0.3 ? 0.25 + 0.12 * Math.sin(now * 5) : 0;
      if (hurt + low > 0) this.redden(hurt * 0.6 + low, W, H);
      if (hurt > 0 && this.hurtFrom) this.arrow(stage, me.pos, this.hurtFrom, W, H, 120 * u, RED, 11 * u);
    } else if (!self.alive && f.snap.phase === 'live') this.text(self.respawnIn > 0.1 ? `${race ? 'Back on the course' : ctl.rotor ? 'Next helicopter' : 'Next jet'} in ${Math.ceil(self.respawnIn)}` : `Getting your ${ctl.rotor ? 'helicopter' : 'jet'} ready`, W / 2, H * 0.62, 20 * u, INK, 'center');

    this.telling = !!this.notice && now < this.notice.until; if (this.notice && now < this.notice.until) { const a = clamp((this.notice.until - now) * 2.5, 0, 1); this.noticeAt = Math.max(H * 0.24, clear + 24 * u, f.snap.sites ? 152 * u : 0, ctl.helmet && !upright ? tapeAt(H, u, false) + 98 * u : 0); const at = this.noticeAt, beside = upright, x = beside ? W / 2 - 38 : W / 2, room = beside ? W - 104 : W - 24; /* A phone held upright has the speed slider on the right */ const fit = (s: string, size: number, weight: number) => Math.min(size, (size * room) / this.width(s, size, weight)); c.globalAlpha = a; this.text(this.notice.text, x, at, fit(this.notice.text, 30 * u, 700), this.notice.colour, 'center', FONT, 700); if (this.notice.sub) this.text(this.notice.sub, x, at + 31 * u, fit(this.notice.sub, 16 * u, 500), DIM, 'center'); c.globalAlpha = 1; }
    if (this.caption) this.radio(this.caption, touch, u, W, H);
    if (this.showNet) this.text(`${Math.round(this.fps)} fps${session.ping !== null ? `   ${Math.round(session.ping)} ms` : ''}`, 14, H - 5, 11, DIM);
    // Nothing shows through a menu or a button but the view.
    c.globalCompositeOperation = 'destination-out'; for (const p of stage.glass.elements) this.pill(p.x, p.y, p.w, p.h, '#000', p.r); c.globalCompositeOperation = 'source-over'; stage.glass.overlay = this.plates;
  }

  /** Red at the edges of the view. */
  private redden(v: number, W: number, H: number): void { const c = this.c, g = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95); g.addColorStop(0, 'rgba(190,20,5,0)'); g.addColorStop(1, `rgba(190,20,5,${Math.min(0.7, v)})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  /** Who is talking on the radio, and the words, above the weapons. */
  private radio(s: { name: string; text: string; foe?: boolean }, touch: boolean, u: number, W: number, H: number): void {
    const size = Math.max(12.5, 16 * u), gap = 9 * u, y = touch ? H - (W < 560 && H > W ? 236 : 62) : H - 92 * u, a = this.width(s.name, size, 700) + gap, room = Math.min(W - 28, touch && W > H ? W - 512 : 760 * u); // Between the thumbs on a phone
    // Long lines are broken, and grow upward.
    const rows = ['']; for (const word of s.text.split(' ')) { const next = `${rows[rows.length - 1]} ${word}`.trim(); if (rows[rows.length - 1] && this.width(next, size) + (rows.length > 1 ? 0 : a) > room) rows.push(word); else rows[rows.length - 1] = next; }
    rows.forEach((r, i) => { const at = y - (rows.length - 1 - i) * size * 1.35, x = W / 2 - (this.width(r, size) + (i ? 0 : a)) / 2; if (!i) this.text(s.name, x, at, size, s.foe ? RED : FRIEND, 'left', FONT, 700); this.text(r, x + (i ? 0 : a), at, size); });
  }
  private top(f: Frame, W: number, u: number, team: Team, roster: readonly RosterEntry[], me: number, edge: number): void {
    const s = f.snap.score, t = Math.ceil(f.snap.timeLeft), h = 40 * u, y = 12 * u, mid = y + h / 2 + 1, side = 104 * u, clock = 92 * u, gap = 4 * u, w = side * 2 + clock, x = W / 2 - w / 2, other: Team = team ? 0 : 1;
    this.glass(x, y, w, h); this.pill(x + gap, y + gap, side - gap, h - gap * 2, 'rgba(24,104,214,0.78)'); this.pill(x + w - side, y + gap, side - gap, h - gap * 2, 'rgba(206,48,32,0.78)');
    // Who is up and who is down, on both sides of the score where there is room.
    const step = 23 * u, size = 9.5 * u, crew = (k: Team) => roster.filter((r) => r.team === k && takesSeat(r)), most = Math.max(crew(0).length, crew(1).length), reach = w / 2 + (most + 0.6) * step;
    if (W / 2 + reach < edge && W / 2 - reach > (edge < W ? 178 * u + this.inset : 0)) for (const k of [team, other]) crew(k).forEach((r, i) => { const way = k === team ? -1 : 1, j = f.snap.jets.find((o) => o.id === r.id); jetPip(this, W / 2 + way * (w / 2 + (i + 0.9) * step), mid, size, r.id === me ? INK : k === team ? FRIEND : RED, j ? j.alive : true); });
    const waiting = !!f.snap.escort && f.snap.escort.state !== 'flying'; // Between rounds there is nothing to count down to
    this.text(waiting ? '-:--' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2, mid, 19 * u, !waiting && t < 30 ? RED : INK, 'center', NUM, 600);
    this.text(TEAM_NAMES[team], x + 18 * u, mid, 13 * u, INK); this.text(String(s[team]), x + side - 16 * u, mid, 20 * u, INK, 'right', NUM, 700);
    this.text(TEAM_NAMES[other], x + w - 18 * u, mid, 13 * u, INK, 'right'); this.text(String(s[other]), x + w - side + 16 * u, mid, 20 * u, INK, 'left', NUM, 700);
  }
  private tools = { W: 0, x: 0 };
  /** Where the row of touch buttons in the top corner begins. */
  private beforeTools(W: number): number { if (this.tools.W !== W) { const x = document.querySelector('.touch .tools')?.getBoundingClientRect().left; if (!x) return W; this.tools = { W, x }; } return this.tools.x; }
  /** Bomber escort: how far along the bomber is and how much of it is left. */
  private run(f: Frame, W: number, u: number, team: Team, now: number): void {
    const e = f.snap.escort; if (!e || f.snap.phase === 'ended') return; const c = this.c, ours = e.team === team, col = ours ? FRIEND : RED, w = 304 * u, h = 34 * u, x = W / 2 - w / 2, y = 58 * u, mid = y + h / 2 + 1, health = e.state === 'lost' ? 0 : f.snap.jets.find((j) => j.id === e.bomber)?.health ?? 0;
    if (health < this.bomberHealth - 0.001) this.bomberHitAt = now; this.bomberHealth = health; const hit = now - this.bomberHitAt < 0.5;
    this.glass(x, y, w, h); this.text('B-21', x + 16 * u, mid, 13 * u, col, 'left', FONT, 650);
    const x0 = x + 66 * u, x1 = x + w - 84 * u, at = x0 + (x1 - x0) * e.progress; this.bar(x0, mid - 2 * u, x1 - x0, 4 * u, e.progress, col);
    // Where it is, and the target at the end of the line.
    c.beginPath(); c.moveTo(at + 9 * u, mid); c.lineTo(at - 7 * u, mid - 9 * u); c.lineTo(at - 3 * u, mid); c.lineTo(at - 7 * u, mid + 9 * u); c.closePath(); c.fillStyle = e.state === 'lost' ? DIM : INK; c.strokeStyle = 'rgba(8,14,20,0.6)'; c.lineWidth = 2; c.stroke(); c.fill();
    const d = 6 * u; this.line([[x1 + 6 * u, mid - d], [x1 + 6 * u + d, mid], [x1 + 6 * u, mid + d], [x1 + 6 * u - d, mid]], e.state === 'struck' ? YELLOW : INK, 1.8, true);
    this.text(e.state === 'struck' ? 'Hit' : e.state === 'lost' ? 'Down' : `${Math.ceil(health * 100)}%`, x + w - 16 * u, mid, 14 * u, hit || health < 0.3 ? RED : INK, 'right', NUM, 700);
  }
  /** Carrier battle: what is left of both carriers, with a dot for each destroyer still afloat. */
  private battle(f: Frame, W: number, u: number, team: Team, now: number): void {
    const ships = shipsIn(f.snap); if (!ships.length || f.snap.phase === 'ended') return; const c = this.c, w = 392 * u, h = 34 * u, x = W / 2 - w / 2, y = 58 * u, mid = y + h / 2 + 1, boats = subsIn(f.snap); this.glass(x, y, w, h);
    for (const side of [-1, 1]) {
      const ours = side < 0, mine = ships.filter((s) => (s.team === team) === ours), s = mine.find((o) => o.kind === 'carrier')!, col = ours ? FRIEND : RED, at = (d: number) => W / 2 + side * d * u, bw = 78 * u;
      if (ours) { if (s.health < this.carrierHealth - 0.0001) this.carrierHitAt = now; this.carrierHealth = s.health; }
      this.text(ours ? 'Your carrier' : 'Enemy carrier', at(182), mid, 12 * u, col, ours ? 'left' : 'right', FONT, 650); this.bar(ours ? at(90) : at(90) - bw, mid - 2.5 * u, bw, 5 * u, s.health, s.health < 0.3 ? YELLOW : col);
      if (s.sunkFor >= 0) this.text('Sunk', W / 2 + side * 22 * u, y + h + (f.snap.sites ? 50 : 13) * u, 12 * u, col, 'center', FONT, 700);
      mine.filter((o) => o.kind === 'destroyer').forEach((o, i) => { c.beginPath(); c.arc(at(6), mid + (i ? 5 : -5) * u - (boats.length ? 3.5 * u : 0), 2.6 * u, 0, 7); c.fillStyle = o.sunkFor < 0 ? col : 'rgba(255,255,255,0.22)'; c.fill(); });
      const boat = boats.find((b) => (b.team === team) === ours); if (boat) this.pill(at(6) - 4.5 * u, mid + 7.5 * u, 9 * u, 3.6 * u, boat.sunkFor < 0 ? col : 'rgba(255,255,255,0.22)'); // And a bar for the submarine
    }
  }
  /** Ships, marked where they are. The enemy carrier gets an arrow when it is out of view. */
  private fleet(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    for (const s of shipsIn(f.snap)) {
      if (s.sunkFor >= 0 || s.id === ctl.target) continue; const big = s.kind === 'carrier', ours = s.team === team, col = ours ? FRIEND : RED, at = v3(s.x, big ? 62 : 38, s.z), d = dist(at, me.pos), p = stage.project(at); if (d < 700 || (!big && d > 7000)) continue;
      if (this.on(p, W, H, 24)) { const k = (big ? 10 : 6) * u; this.line([[p.x - k, p.y - k * 0.6], [p.x, p.y], [p.x + k, p.y - k * 0.6]], col, big ? 3 : 2); this.tag(big ? `${ours ? 'Your carrier' : 'Enemy carrier'}  ${this.range(d)}` : ours ? '' : this.range(d), p.x, p.y - k - 9 * u, (big ? 13 : 11) * u, col, u, 600); }
      else if (big && !ours && !f.snap.mission && me.mode === MODE.air) this.arrow(stage, me.pos, at, W, H, Math.min(W, H) * 0.35, col, 15 * u);
    }
    // The enemy's submarine: where it is, or for a helicopter without a contact, where to look for it.
    const sub = this.prey(f, team), own = subsIn(f.snap).find((s) => s.team === team), lost = ctl.rotor && !sub ? subsIn(f.snap).find((s) => s.team !== team)?.datum : null;
    for (const s of [sub, own && own.sunkFor < 0 && surfaced(own) ? own : undefined]) if (s && s.id !== ctl.target) { const at = v3(s.pos.x, Math.max(6, s.pos.y + 12), s.pos.z), p = stage.project(at), col = s === own ? FRIEND : RED, k = 8 * u, d = dist(at, me.pos); if (d > 400 && this.on(p, W, H, 24)) { this.line([[p.x - k, p.y - k * 0.6], [p.x, p.y], [p.x + k, p.y - k * 0.6]], col, 2.4); this.tag(`${s === own ? 'Your submarine' : 'Submarine'}  ${this.range(d)}`, p.x, p.y - k - 9 * u, 12 * u, col, u, 600); } }
    if (lost && me.mode === MODE.air) { const at = v3(lost.x, 4, lost.z), d = Math.hypot(lost.x - me.pos.x, lost.z - me.pos.z), p = stage.project(at); if (d > Math.max(250, lost.r * 0.6)) { if (this.on(p, W, H, 24)) { this.circle(p.x, p.y, 9 * u, ORANGE, 2.4); this.tag(`Search here  ${this.range(d)}`, p.x, p.y - 20 * u, 12.5 * u, ORANGE, u, 650); } else this.arrow(stage, me.pos, at, W, H, Math.min(W, H) * 0.3, ORANGE, 13 * u); } }
    if (now - this.carrierHitAt < 2 && f.snap.phase === 'live' && !(this.notice && now < this.notice.until)) this.text('Your carrier is under attack', W / 2, H * 0.3, 17 * u, RED, 'center', FONT, 700);
  }
  /** A missile site as a letter in a ring, in the colour of its owner. Around it runs how far somebody is with taking it. */
  private badge(s: MissileSiteSnap, name: string, x: number, y: number, r: number, team: Team): void {
    const c = this.c, of = (t: Team | null) => (t === null ? INK : t === team ? FRIEND : RED), col = of(s.owner); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = PLATE; c.fill(); this.circle(x, y, r, s.by === null ? col : LINE, 2);
    if (s.by !== null) { c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + s.progress * Math.PI * 2); c.strokeStyle = of(s.by); c.lineWidth = 3.4; c.stroke(); } this.text(name[0], x, y + 0.5, r * 1.15, col, 'center', FONT, 750);
  }
  /** Carrier battle: who holds the missile sites, and the seconds until each fires again. */
  private launchers(f: Frame, W: number, u: number, team: Team): void {
    const sites = f.snap.sites ?? []; if (!sites.length || f.snap.phase === 'ended') return; const w = 190 * u, h = 30 * u, x = W / 2 - w / 2, y = 97 * u, mid = y + h / 2; this.glass(x, y, w, h);
    sites.forEach((s, i) => { const at = x + (24 + i * 91) * u, col = s.owner === null ? DIM : s.owner === team ? FRIEND : RED; this.badge(s, SITE_NAMES[i], at, mid, 9.5 * u, team); this.text(s.owner === null ? 'Free' : s.by !== null ? 'Held up' : `Fires ${Math.ceil(s.reload)}`, at + 17 * u, mid + 0.5, 12 * u, col, 'left', NUM, 600); });
  }
  /** The missile sites on the map, and what goes on at the one the pilot is at. */
  private places(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    const sites = f.snap.sites ?? []; if (!sites.length) return; const lands = ctl.rotor || !!ctl.spec.hovers; let way: Vec3 | null = null, near = Infinity, told = false;
    SITE_PLACES.forEach((p, i) => {
      const s = sites[i]; if (!s) return; const top = add(p.pos, v3(0, 34, 0)), d = dist(p.pos, me.pos), at = stage.project(top); if (lands && (s.owner !== team || s.by !== null) && d < near) { near = d; way = this.on(at, W, H, 24) ? null : top; }
      if (d > 260 && this.on(at, W, H, 24)) { this.badge(s, p.name, at.x, at.y - 12 * u, 10 * u, team); this.tag(`${p.name}  ${this.range(d)}`, at.x, at.y - 32 * u, 12 * u, s.owner === null ? INK : s.owner === team ? FRIEND : RED, u, 600); }
      if (d < 900) for (const o of s.soldiers) if (o.down < 0) { // A mark over each head, because clothes alone do not tell the teams apart
        const q = stage.project(add(o.pos, v3(0, 2.5, 0))), r = clamp(700 / Math.max(60, dist(o.pos, me.pos)), 1.6, 4) * u; if (!this.on(q, W, H, 8)) continue; const c = this.c; c.beginPath(); c.moveTo(q.x - r, q.y - r * 1.5); c.lineTo(q.x + r, q.y - r * 1.5); c.lineTo(q.x, q.y); c.closePath(); c.fillStyle = o.team === team ? FRIEND : RED; c.fill();
      }
      if (Math.hypot(p.pos.x - me.pos.x, p.pos.z - me.pos.z) > SITE.reach + (me.mode === MODE.air ? 120 : 0) || f.snap.phase !== 'live' || (this.notice && now < this.notice.until)) return;
      const foes = s.soldiers.filter((o) => o.team !== team && o.down < 0).length, ours = s.soldiers.filter((o) => o.team === team && o.down < 0).length, y = Math.max(H * 0.27, 143 * u), men = (n: number) => `${n} enemy soldier${n === 1 ? '' : 's'}`;
      const down = me.mode !== MODE.air, line = s.by === team && !foes ? `Taking ${p.name}` : foes ? (ours ? `${ours} of yours against ${men(foes)}` : `${men(foes)} at ${p.name}`) : s.owner === team ? (s.by !== null ? `They are taking ${p.name}` : `${p.name} is yours`) : lands && !down ? `Land to take ${p.name}` : p.name;
      told = true; this.text(line, W / 2, y, 18 * u, foes || (s.by !== null && s.by !== team) ? RED : INK, 'center', FONT, 700); if (s.by !== null) this.bar(W / 2 - 70 * u, y + 15 * u, 140 * u, 5 * u, s.progress, s.by === team ? FRIEND : RED);
    });
    if (way && me.mode === MODE.air) this.arrow(stage, me.pos, way, W, H, Math.min(W, H) * 0.35, INK, 13 * u);
    if (ctl.spec.tiltrotor && !told) this.text(f.self.troops ? `${f.self.troops} soldiers on board` : 'All soldiers dropped off. Land at your base for more', W / 2, 142 * u, 13 * u, f.self.troops ? INK : DIM, 'center', FONT, 600);
  }
  /** What a helicopter's sonar is doing, and what it heard last. */
  private heard = { what: 0 as 0 | 1 | 2, at: -99 }; private dipAt = -1;
  ping(what: 0 | 1 | 2, now: number): void { this.heard = { what, at: now }; }
  private sonar(f: Frame, me: JetSnap, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    if (!ctl.rotor || me.mode !== MODE.air || !f.snap.subs?.length) { this.dipAt = -1; return; }
    const y = this.telling && H < 560 ? this.noticeAt + 56 * u : Math.max((f.snap.sites ? 144 : 122) * u, ctl.helmet ? tapeAt(H, u, false) + 62 * u : 0);
    if (!me.dipping) {
      this.dipAt = -1; if (ctl.weapon !== TORPEDO || this.terrain.height(me.pos.x, me.pos.z) > -6 || this.prey(f, team)) return; const low = me.pos.y < SONAR.height, slow = len(me.vel) < SONAR.speed;
      this.text(low && slow ? '' : `For sonar, ${[low ? '' : `go below ${SONAR.height} m`, slow ? '' : `slow down to ${Math.floor((SONAR.speed * 3.6) / 5) * 5} km/h`].filter(Boolean).join(' and ')}`, W / 2, y, 15 * u, DIM, 'center', FONT, 600); return;
    }
    if (this.dipAt < 0) this.dipAt = now; const t = now - this.dipAt, fresh = this.heard.at > this.dipAt, v = this.heard.what, [say, col] = !fresh ? ['Sonar going down', INK] : v === 2 ? ['Sonar: submarine found', YELLOW] : v === 1 ? ['Sonar: faint sound. Look inside the circle on the map', ORANGE] : ['Sonar: nothing near', DIM];
    this.text(say, W / 2, y, 17 * u, col, 'center', FONT, 650); this.bar(W / 2 - 60 * u, y + 15 * u, 120 * u, 4 * u, fresh ? (now - this.heard.at) / SONAR.every : t / SONAR.lower, col);
  }
  /** What is left of a base, 0 to 1, counted in points. */
  private standing(sites: ReturnType<typeof groundIn>, base: number): number { let all = 0, left = 0; for (const s of sites) if (s.base === base) { const p = GROUND_ATTACK.targets[s.kind].points; all += p; if (s.health > 0) left += p; } return left / Math.max(1, all); }
  /** Ground attack: how much of each base is left, three on either side. */
  private bases(f: Frame, W: number, u: number, team: Team, now: number): void {
    const sites = groundIn(f.snap); if (!sites.length || f.snap.phase === 'ended') return; const w = 440 * u, h = 34 * u, x = W / 2 - w / 2, y = 58 * u, mid = y + h / 2 + 1, bw = 29 * u, step = 35 * u; this.glass(x, y, w, h);
    const own = sites.filter((s) => s.team === team), health = own.reduce((n, s) => n + s.health, 0) / own.length; if (health < this.baseHealth - 0.0001) { const hit = own.reduce((a, b) => (b.health > 0 && b.health < 1 && b.health < a.health ? b : a)); this.baseHit = { at: now, name: BASE_NAMES[GROUND_BASES[hit.base].kind] }; } this.baseHealth = health;
    for (const side of [-1, 1]) {
      const ours = side < 0, col = ours ? FRIEND : RED; this.text(ours ? 'Your bases' : 'Enemy bases', W / 2 + side * 206 * u, mid, 12 * u, col, ours ? 'left' : 'right', FONT, 650);
      GROUND_BASES.filter((b) => (b.team === team) === ours).forEach((b, i) => { const v = this.standing(sites, b.index), at = W / 2 + side * (8 * u + i * step); this.bar(ours ? at - bw : at, mid - 2.5 * u, bw, 5 * u, v, col); });
    }
  }
  /** Bases from afar, and each target in them from nearby. */
  private sites(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    const sites = groundIn(f.snap); if (!sites.length) return; const chosen = sites.find((s) => s.id === ctl.target), mark = chosen && stage.project(siteCentre(chosen));
    for (const b of GROUND_BASES) {
      const left = this.standing(sites, b.index), d = dist(b.pos, me.pos), ours = b.team === team, col = ours ? FRIEND : RED; if (left <= 0) continue;
      if (d > 3400 || ours) { const p = stage.project(add(b.pos, v3(0, 60, 0))); if (d < 900 || !this.on(p, W, H, 24) || sites.some((s) => s.id === ctl.target && s.base === b.index)) continue; const k = 8 * u; this.line([[p.x - k, p.y - k * 0.6], [p.x, p.y], [p.x + k, p.y - k * 0.6]], col, ours ? 1.8 : 2.6); this.tag(`${BASE_NAMES[b.kind]}  ${this.range(d)}`, p.x, p.y - k - 9 * u, 12 * u, col, u, 600); continue; }
      for (const s of sites) {
        if (s.base !== b.index || s.health <= 0 || s.id === ctl.target) continue; const at = siteCentre(s), p = stage.project(add(at, v3(0, 14, 0))); if (!this.on(p, W, H, 10)) continue; const k = 5 * u, near = dist(at, me.pos) < 1500; const clear = !mark || Math.hypot(p.x - mark.x, p.y - mark.y) > 90 * u; // Leaves the name of the chosen target readable
        this.line([[p.x - k, p.y - k], [p.x, p.y], [p.x + k, p.y - k]], RED, 2); if (clear && (near || s.kind === 'bunker' || s.kind === 'radar' || s.kind === 'sam')) this.tag(GROUND_ATTACK.targets[s.kind].name, p.x, p.y - k - 8 * u, 11 * u, RED, u); if (s.health < 1) this.bar(p.x - 14 * u, p.y + 3 * u, 28 * u, 3 * u, s.health, RED);
      }
    }
    if (now - this.baseHit.at < 2 && f.snap.phase === 'live' && !(this.notice && now < this.notice.until)) this.text(`Your ${this.baseHit.name.toLowerCase()} is under attack`, W / 2, H * 0.3, 15 * u, RED, 'center', FONT, 650);
  }
  /** The bomber and its target, marked wherever they are. */
  private mission(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    const e = f.snap.escort, b = f.snap.jets.find((j) => j.id === e?.bomber); if (!e || !b?.alive || e.state !== 'flying') return; const ours = e.team === team, col = ours ? FRIEND : RED, d = dist(b.pos, me.pos), p = stage.project(add(b.pos, v3(0, 10, 0)));
    if (b.id !== ctl.target) {
      if (this.on(p, W, H, 24)) {
        const y = p.y - 20 * u; this.line([[p.x - 11 * u, y - 7 * u], [p.x, y], [p.x + 11 * u, y - 7 * u]], col, 3); this.text(`B-21  ${this.range(d)}`, p.x, y - 30 * u, 14 * u, col, 'center', FONT, 650); this.bar(p.x - 28 * u, y - 18 * u, 56 * u, 4 * u, b.health, col);
        if (ours && now - this.bomberHitAt < 1.5) this.text('Under attack', p.x, y - 48 * u, 14 * u, RED, 'center', FONT, 700);
      } else { this.arrow(stage, me.pos, b.pos, W, H, Math.min(W, H) * 0.35, col, 17 * u); if (ours && now - this.bomberHitAt < 1.5) this.text('The B-21 is under attack', W / 2, H * 0.3, 17 * u, RED, 'center', FONT, 700); }
    }
    const goal = targetPoint(e.team), q = stage.project(add(goal, v3(0, 70, 0))); if (!this.on(q, W, H, 24) || dist(goal, me.pos) < 500) return;
    const s = 7 * u; this.line([[q.x, q.y - s], [q.x + s, q.y], [q.x, q.y + s], [q.x - s, q.y]], INK, 2, true); this.text(ours ? 'Target' : 'Your base', q.x, q.y - 17 * u, 12 * u, DIM, 'center');
  }
  /** News of the match. On the left, or under the buttons on a touch screen, which has its map there. */
  private drawFeed(W: number, u: number, now: number, touch: boolean): void {
    const c = this.c; this.feed = this.feed.filter((l) => l.until > now);
    this.feed.forEach((l, i) => {
      c.globalAlpha = clamp(l.until - now, 0, 1); let x = touch ? W - 18 * u : 18 * u; const y = (touch ? 62 : 28 * u) + i * 23 * u;
      for (const [s, col] of touch ? [...l.text].reverse() : l.text) { this.text(s, x, y, 14 * u, col, touch ? 'right' : 'left'); x += (touch ? -1 : 1) * (c.measureText(s).width + 7 * u); }
    }); c.globalAlpha = 1;
  }

  /** Arrow around the middle of the screen pointing at something out of view. */
  arrow(stage: Stage, from: Vec3, at: Vec3, W: number, H: number, r: number, colour: string, size: number): void {
    const p = stage.project(at); let dx = p.x - W / 2, dy = p.y - H / 2; if (!p.front) { dx = -dx; dy = -dy; } if (dist(from, at) < 1) return;
    const a = Math.atan2(dy, dx), x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r, c = this.c; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(size, 0); c.lineTo(-size * 0.6, -size * 0.75); c.lineTo(-size * 0.2, 0); c.lineTo(-size * 0.6, size * 0.75); c.closePath(); c.fillStyle = colour; c.strokeStyle = 'rgba(8,14,20,0.55)'; c.lineWidth = 3; c.stroke(); c.fill(); c.restore();
  }
  private on = (p: { x: number; y: number; front: boolean }, W: number, H: number, m = 30): boolean => p.front && p.x > m && p.x < W - m && p.y > m && p.y < H - m;

  private others(f: Frame, me: JetSnap, stage: Stage, roster: Map<number, RosterEntry>, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    for (const j of f.snap.jets) {
      const r = roster.get(j.id); if (!r || !j.alive || j.id === me.id || j.id === ctl.target || j.id === f.snap.escort?.bomber || j.id === ctl.tanker?.id) continue; const p = stage.project(add(j.pos, v3(0, 9, 0))); if (!this.on(p, W, H, 0)) { if (now < this.alarm && r.team === team && JETS[r.type].radarPlane) this.arrow(stage, me.pos, j.pos, W, H, Math.min(W, H) * 0.32, YELLOW, 14 * u); continue; }
      const foe = r.team !== team, d = dist(j.pos, me.pos), col = foe ? RED : FRIEND, y = p.y - 14 * u, drone = JETS[r.type].uncrewed === 'drone', s = (drone ? 4 : 6) * u;
      const relayed = this.relayed.has(j.id); if (foe) this.line([[p.x - s, y - s], [p.x, y], [p.x + s, y - s]], col, relayed ? 1.4 : 2.2, relayed); else this.line([[p.x - s * 0.7, y - s * 0.7], [p.x, y], [p.x + s * 0.7, y - s * 0.7]], col, 1.8); const plane = !!JETS[r.type].radarPlane;
      // Aces and your wingmen stand out: a second chevron, and their name from any distance.
      const wing = r.wing === me.id, k = foe ? s : s * 0.7; if (r.ace || wing) this.line([[p.x - k, y - k * 2], [p.x, y - k], [p.x + k, y - k * 2]], col, foe ? 2.2 : 1.8);
      if (r.ace || wing || plane || JETS[r.type].bomber || d < (drone ? (foe ? 3000 : 900) : 4200)) this.tag(foe ? `${r.ace || plane || JETS[r.type].helicopter || JETS[r.type].bomber ? `${r.name}  ` : ''}${this.range(d)}` : r.name, p.x, y - (r.ace || wing ? 23 : 17) * u, 12 * u, col, u, r.ace || wing ? 650 : 500);
    }
  }
  /** Half the size of the frame around a jet at this distance. */
  private box = (d: number, u: number, H: number): number => clamp((14 / d) * H * 0.9, 17 * u, 90 * u);
  /** The enemy's submarine, if this team knows where it is right now. */
  private prey = (f: Frame, team: Team): SeenSub | undefined => subsIn(f.snap).find((s) => s.team !== team && s.found && s.sunkFor < 0);
  private target(f: Frame, me: JetSnap, stage: Stage, roster: Map<number, RosterEntry>, ctl: Controls, u: number, W: number, H: number): void {
    const troop = isSite(ctl.target) ? soldiersIn(f.snap, roster.get(me.id)?.team ?? 0, me.pos).find((s) => s.id === ctl.target) : undefined, jet = f.snap.jets.find((j) => j.id === ctl.target && j.alive), r = jet && roster.get(ctl.target), ship = ctl.target >= SHIP_ID ? shipsIn(f.snap).find((s) => s.id === ctl.target && s.sunkFor < 0) : undefined, boat = isSub(ctl.target) ? subsIn(f.snap).find((s) => s.id === ctl.target && s.found && s.sunkFor < 0) : undefined;
    const site = isGround(ctl.target) ? groundIn(f.snap).find((s) => s.id === ctl.target && s.health > 0) : undefined;
    const t = troop ? { pos: troop.pos, vel: v3(), health: 1 } : site ? { pos: siteCentre(site), vel: v3(), health: site.health } : ship ? { pos: aimPoint(ship, me.pos), vel: v3(), health: ship.health } : boat ? { pos: v3(boat.pos.x, Math.max(boat.pos.y, 2), boat.pos.z), vel: v3(), health: boat.health } : jet; if (!t || (!r && !ship && !site && !troop && !boat)) return; const big = !!r && !!(JETS[r.type].bomber || JETS[r.type].heavy || JETS[r.type].tanker || JETS[r.type].radarPlane), name = troop ? troop.name : site ? GROUND_ATTACK.targets[site.kind].name : ship ? (ship.kind === 'carrier' ? `Carrier ${ship.name}` : 'Destroyer') : boat ? `Submarine ${boat.name}` : (big && !JETS[r!.type].heavy) || JETS[r!.type].helicopter || JETS[r!.type].uncrewed === 'drone' ? JETS[r!.type].name : `${r!.ace ? 'Ace ' : ''}${r!.name}`, type = r && (!big || JETS[r.type].heavy) && !JETS[r.type].helicopter && JETS[r.type].uncrewed !== 'drone' ? JETS[r.type].name : ''; const d = dist(t.pos, me.pos), p = stage.project(t.pos);
    if (!this.on(p, W, H, 10)) { this.arrow(stage, me.pos, t.pos, W, H, Math.min(W, H) * 0.36, RED, 13 * u); return; }
    const b = this.box(boat ? d * 0.3 : ship ? d * (ship.kind === 'carrier' ? 0.12 : 0.24) : big ? d * 0.45 : d, u, H), k = b * 0.45; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.line([[p.x + x * b, p.y + y * (b - k)], [p.x + x * b, p.y + y * b], [p.x + x * (b - k), p.y + y * b]], RED, 2.2);
    const on = !!ctl.lead && angleBetween(forward(me.rot), ctl.lead) < (GUN.radius * 0.9) / Math.max(120, d);
    const lock = f.self.lockTarget === ctl.target ? f.self.lock : 0, locked = lock >= 1; if (lock > 0) { this.circle(p.x, p.y, b * (1.45 + (1 - lock) * 2.4), locked ? RED : LINE, locked ? 3.6 : 1.8); }
    const attack = ctl.wingOrder === ORDER.attack && ctl.orderTarget === ctl.target ? (ctl.wingmen > 1 ? 'Wingmen attacking' : 'Wingman attacking') : '';
    const state = locked ? (!f.self.ammo[ctl.weapon] ? 'Reloading' : !['bomb', 'torpedo'].includes(MISSILES[ctl.weapon].class) ? 'Locked' : `Locked. ${this.dropKey(ctl)}`) : lock > 0 ? '' : this.hindrance(ctl, site || troop ? 'ground' : ship || (boat && surfaced(boat)) ? 'ship' : boat ? 'sub' : 'air', me.pos, t.pos, jet?.stealth, me.vel) || (MISSILES[ctl.weapon].key === 'heat' && !this.training && stage.environment.weather.clear(me.pos, t.pos) <= HIDDEN ? 'Behind cloud. Use radar' : '');
    // The words above and below the frame step aside for the readouts, and names of others step aside for them
    this.taken.push({ x0: p.x - b, y0: p.y - b, x1: p.x + b, y1: p.y + b });
    const range = this.range(d), lines: [string, number, string, number][] = [...(attack ? [[attack, 12, FRIEND, 650] as [string, number, string, number]] : []), [name, 13.5, RED, 600], [range, 14, RED, 650], ...(type ? [[type, 14.5, RED, 700] as [string, number, string, number]] : [])], tall = lines.length * 17.5 + 12;
    const above = this.aside(p.x, p.y - b - (tall + 6) * u, p.y - b - 6 * u, Math.max(62 * u, ...lines.map(([s, size, , weight]) => this.width(s, size * u, weight))), u), ax = p.x + above.x, ay = p.y - b + above.y - 12 * u;
    this.bar(ax - 31 * u, ay - 2 * u, 62 * u, 4 * u, t.health, RED); [...lines].reverse().forEach(([s, size, col, weight], i) => this.text(s, ax, ay - (13 + i * 17.5) * u, size * u, col, 'center', FONT, weight));
    if (state) { const size = (locked ? 15 : 12) * u, weight = locked ? 700 : 500, below = this.aside(p.x, p.y + b + 6 * u, p.y + b + 24 * u, this.width(state, size, weight), u); this.text(state, p.x + below.x, p.y + b + 15 * u + below.y, size, locked ? RED : DIM, 'center', FONT, weight); }
    // Where to put the nose to hit with the gun, or with a helicopter's rockets. Its gun has a gunner
    if (ctl.gunner) { if (ctl.lead && ctl.weapon === ROCKETS) { const q = stage.project(add(me.pos, scale(ctl.lead, 1400))), near = angleBetween(forward(me.rot), ctl.lead) < 12 / Math.max(150, d); if (q.front) { this.line([[p.x, p.y], [q.x, q.y]], 'rgba(255,208,46,0.4)', 1); this.circle(q.x, q.y, (near ? 11 : 9) * u, YELLOW, near ? 4 : 2.2); if (!near) this.circle(q.x, q.y, 1.5 * u, YELLOW, 2); } } return; }
    if (d < 1450 && !ctl.spec.noGun && (MISSILES[ctl.weapon].class !== 'bomb' || jet)) { const l = leadPoint(me.pos, me.vel, t.pos, t.vel, GUN.speed), q = stage.project(add(me.pos, scale(norm(sub(l, me.pos)), 1400))); if (q.front) { this.line([[p.x, p.y], [q.x, q.y]], 'rgba(255,208,46,0.4)', 1); this.circle(q.x, q.y, (on ? 11 : 9) * u, YELLOW, on ? 4 : 2.2); if (!on) this.circle(q.x, q.y, 1.5 * u, YELLOW, 2); } }
  }

  /** Why the chosen weapon cannot lock on to a target, if there is a plain reason. */
  hindrance(ctl: Controls, kind: TargetKind, from: Vec3, at: Vec3, stealth = 0, vel = v3()): string {
    const spec = MISSILES[ctl.weapon], d = dist(from, at), far = Math.hypot(at.x - from.x, at.z - from.z); if (!ctl.carried.length) return 'Gun only';
    if (!ctl.suits(kind)) return kind === 'sub' ? (ctl.carried.includes(TORPEDO) ? 'Under water. Use a torpedo' : 'Under water. A helicopter\'s torpedo can reach it') : `${spec.name}${spec.key === 'torpedo' ? 'e' : ''}s do not lock on to ${{ air: 'jets', ship: 'ships', ground: 'ground targets' }[kind]}`; if (d > (spec.key === 'radar' ? radarLockReach(spec.lockRange, stealth, ctl.spec.radarPower) : spec.lockRange)) return 'Out of range';
    return spec.glide && far > bombReach(vel, from.y - at.y) ? 'Too far for a bomb. Get closer' : '';
  }
  private dropKey = (ctl: Controls): string => (ctl.method === 'touch' ? (ctl.spec.heavy ? 'Hold to drop' : 'Drop now') : `${ctl.spec.heavy ? 'Hold' : 'Drop with'} ${label('missile', ctl.method)}${ctl.spec.heavy ? ' to drop' : ''}`);
  /** Where a bomb let go now would land: a ring on the ground, yellow with a target in it. Bombs on the way down are marked too. */
  private bombsight(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number): void {
    for (const m of f.snap.missiles) if (m.owner === me.id && MISSILES[m.type].class === 'bomb') { const p = stage.project(m.pos), s = 7 * u; if (this.on(p, W, H, 0)) { this.line([[p.x, p.y - s], [p.x + s, p.y], [p.x, p.y + s], [p.x - s, p.y]], YELLOW, 2, true); this.text('Bomb', p.x, p.y - 16 * u, 12 * u, YELLOW, 'center'); } }
    const at = fallPoint(this.terrain, me.pos, me.vel); if (!at) return; const p = stage.project(at); if (!p.front) return;
    const near = (pos: Vec3) => dist(pos, at) < BOMBING.catch, on = groundIn(f.snap).some((s) => s.team !== team && s.health > 0 && near(siteCentre(s))) || shipsIn(f.snap).some((s) => s.team !== team && s.sunkFor < 0 && near(aimPoint(s, at)));
    const ready = f.self.ammo[ctl.weapon] > 0, low = H - 150 * u, below = p.y > low, x = clamp(p.x, 60 * u, W - 60 * u), y = Math.max(40 * u, below ? low : p.y), r = 22 * u, col = !ready ? DIM : on ? YELLOW : INK;
    // The line from where the jet is heading to the ring is the path the ring takes over the ground.
    const way = stage.project(add(me.pos, scale(norm(me.vel), 1400))); if (way.front && Math.hypot(way.x - x, way.y - y) > r * 1.6) { const l = Math.hypot(way.x - x, way.y - y); this.line([[way.x, way.y], [x + ((way.x - x) / l) * r, y + ((way.y - y) / l) * r]], 'rgba(255,255,255,0.45)', 1.4); }
    this.circle(x, y, r, col, on && ready ? 4 : 2.4); this.circle(x, y, 2 * u, col, 2.4); if (below) this.line([[x - 7 * u, y + r + 6 * u], [x, y + r + 13 * u], [x + 7 * u, y + r + 6 * u]], col, 2.4);
    this.text(!ready ? 'Bombs reloading' : !on ? 'Bomb lands here' : f.self.lock >= 1 ? '' : this.dropKey(ctl), x + r + 9 * u, y + 5 * u, (on && ready ? 15 : 13) * u, col, 'left', FONT, on && ready ? 700 : 500);
  }

  /** How much each of your hits took off, floating up from the jet it hit. */
  private damage(f: Frame, stage: Stage, u: number, W: number, H: number, now: number): void {
    this.tallies = this.tallies.filter((h) => now - h.at < 1.1);
    for (const h of this.tallies) {
      const j = h.id >= SHIP_ID ? undefined : f.snap.jets.find((x) => x.id === h.id); if (j?.alive || !h.pos) h.pos = j ? { ...j.pos } : h.pos; if (!h.pos) continue; const p = stage.project(h.pos), t = now - h.at, off = this.box(dist(h.pos, f.me!.pos), u, H) + 8 * u; if (!this.on(p, W, H, 0)) continue;
      this.c.globalAlpha = clamp((1.1 - t) * 3, 0, 1); this.text(String(Math.round(h.amount)), p.x + off, p.y - (10 + t * 26) * u, (h.amount >= 40 ? 24 : 18) * u, YELLOW, 'left', NUM, 700); this.c.globalAlpha = 1;
    }
  }
  /** Health at the bottom in the middle, and flares and weapons in the corner on its left. */
  private weapons(f: Frame, hp: number, ctl: Controls, u: number, W: number, H: number): void {
    const s = f.self, m = ctl.method, v = clamp(f.me!.health, 0, 1), col = v < 0.3 ? RED : v < 0.6 ? YELLOW : LINE;
    if (m === 'touch') { // The buttons carry the counts, so only health is drawn, small and out of the thumbs' way.
      const bw = Math.min(200, W * 0.24), bx = W < H ? 40 : W / 2 - bw / 2; this.health(v, hp, bx, H - 20, bw, 7, 12, col); return;
    }
    const narrow = W < 900 * u, hw = Math.min(244 * u, W * 0.3); this.health(v, hp, W / 2 - hw / 2, H - 40 * u, hw, 9 * u, 18 * u, col);
    const arms = f.snap.race ? [] : ctl.carried, n = arms.length + 1, h = 74 * u, y = H - h - 16 * u - (narrow ? 60 * u : 0), first = 82 * u, cell = Math.min(116 * u, (W / 2 - hw / 2 - 74 * u - first) / Math.max(1, narrow ? 1 : n - 1)), x = 16 * u;
    this.glass(x, y, first + cell * (n - 1) + 8 * u, h, 20 * u);
    const slot = (at: number, w: number, icon: Parameters<typeof storeIcon>[1], name: string, key: string, have: number, of: number, load: number, on: boolean) => {
      const ink = on ? YELLOW : INK, mid = at + w / 2, small = 11 * u; this.c.globalAlpha = have ? 1 : 0.45; storeIcon(this, icon, mid, y + 21 * u, 58 * u, ink); this.c.globalAlpha = 1;
      this.text(`${have} / ${of}`, mid, y + 43 * u, 16 * u, have ? ink : RED, 'center', NUM, 700); const s = `${name}  ${key}`, room = w - 8 * u, wide = this.width(s, small); this.text(s, mid, y + 60 * u, small * Math.min(1, room / wide), on ? YELLOW : DIM, 'center');
      if (load > 0) this.pill(at + 14 * u, y + h - 5.5 * u, Math.max(3 * u, (w - 28 * u) * load), 2.5 * u, ink);
    };
    slot(x + 4 * u, first, 'flare', 'Flares', label('flare', m), s.flares, ctl.spec.flares, s.flareReload, false);
    arms.forEach((w, i) => slot(x + 4 * u + first + i * cell, cell, MISSILES[w].key, MISSILES[w].short, ctl.weapon === w ? label('missile', m) : m === 'gamepad' ? label('swap', m) : label(`arm${i + 1}` as Action, m), s.ammo[w], ctl.caps[w], s.reload[w], ctl.weapon === w));
  }
  /** What is left of the jet. */
  private health(v: number, hp: number, x: number, y: number, w: number, h: number, size: number, colour: string): void {
    this.pill(x - 1, y - 1, w + 2, h + 2, PLATE, 2); if (v > 0) this.pill(x, y, w * v, h, colour, 1.5); this.text(`${Math.ceil(v * hp)}`, x - size * 0.55, y + h / 2 + 1, size, colour, 'right', NUM, 700);
  }

  /** The pilot's wingmen and CCAs: how they are doing, and what they have been told. A phone shows the order on its button instead. */
  private wingmen(f: Frame, me: JetSnap, roster: Map<number, RosterEntry>, ctl: Controls, u: number, W: number, H: number): void {
    const rung = ctl.lessons || f.snap.race ? undefined : nextRung(f.snap.escort ? 'escort' : 'dogfight', f.self.streak), ready = ctl.lessons ? [] : [...f.self.calls].reverse(); if (ctl.method === 'touch' || !(ctl.wingmen || rung)) return; const mine = [...roster.values()].filter((r) => r.wing === me.id).sort((a, b) => a.id - b.id), line = 21 * u, w = 218 * u, h = 48 * u + (mine.length + ready.length + (rung ? 1 : 0)) * line, x = W - w - 16 * u, y = H - h - 16 * u, pad = 18 * u, o = ctl.wingOrder;
    this.glass(x, y, w, h, 22 * u); this.text(!ctl.wingmen ? 'No wingmen' : o === ORDER.attack ? 'Attacking' : o === ORDER.free ? 'Attacking freely' : o === ORDER.regroup ? 'Beside you, not firing' : 'Covering you', x + pad, y + 21 * u, 14 * u, !ctl.wingmen || o === ORDER.cover ? INK : YELLOW, 'left', FONT, 650); this.text(ctl.method === 'gamepad' || !ctl.wingmen ? '' : `${label('order', ctl.method)}, ${label('regroup', ctl.method)}`, x + w - pad, y + 21 * u, 12 * u, DIM, 'right');
    mine.forEach((r, i) => {
      const j = f.snap.jets.find((k) => k.id === r.id), mid = y + 45 * u + i * line, up = !!j?.alive, v = up ? j.health : 0; this.text(r.name, x + pad, mid, 12.5 * u, up ? FRIEND : DIM);
      if (up && j.mode !== MODE.air) this.text('Taking off', x + w - pad, mid, 11.5 * u, DIM, 'right'); else if (up) this.bar(x + w - pad - 70 * u, mid - 2 * u, 70 * u, 4 * u, v, v < 0.4 ? RED : INK); else this.text(JETS[r.type].uncrewed ? 'Lost' : 'Back soon', x + w - pad, mid, 11.5 * u, DIM, 'right');
    });
    // The scorestreak: what waits to be called, and how far the next step is.
    ready.forEach((what, i) => { const mid = y + 45 * u + (mine.length + i) * line; this.text(`${LADDER.find((r) => r.what === what)!.name} ready`, x + pad, mid, 12.5 * u, YELLOW, 'left', FONT, 650); if (!i) this.text(label('call', ctl.method), x + w - pad, mid, 12 * u, YELLOW, 'right', FONT, 650); });
    if (rung) { const mid = y + 45 * u + (mine.length + ready.length) * line, at = f.self.streak; this.text(`${rung.name}  ${at} / ${rung.at}`, x + pad, mid, 12.5 * u, INK); this.bar(x + w - pad - 62 * u, mid - 2 * u, 62 * u, 4 * u, at / rung.at, YELLOW); }
  }
  private radar(f: Frame, me: JetSnap, roster: Map<number, RosterEntry>, team: Team, ctl: Controls, u: number, W: number, H: number): void {
    const touch = ctl.method === 'touch', c = this.c, R = (touch ? 78 : 92) * u, edge = 9 * u, x = touch ? R + edge + 10 + this.inset : W - R - edge - 16 * u, y = R + edge + (touch ? 8 : 14 * u), span = 4200, k = R / span, head = Math.atan2(ctl.aim.x, ctl.aim.z);
    this.glass(x - R - edge, y - R - edge, (R + edge) * 2, (R + edge) * 2);
    c.save(); c.beginPath(); c.arc(x, y, R, 0, 7); c.fillStyle = '#16384c'; c.fill(); c.clip(); c.translate(x, y); c.rotate(-head); const m = HALF * 2 * k; c.globalAlpha = 0.85; c.drawImage(this.map, -me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,90,67,0.8)'; c.lineWidth = 2; c.strokeRect(-me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m);
    if (f.snap.race) raceMap(this, courseOn(this.terrain, f.snap.race.course), f.snap.race, me.id, (p) => [(p.x - me.pos.x) * k, -(p.z - me.pos.z) * k], u, f.snap.race.trial && this.showGhost ? this.ghost?.pose?.pos : undefined);
    else for (const p of WORLD_POINTS) { const px = (p.x - me.pos.x) * k, py = -(p.z - me.pos.z) * k; c.save(); c.translate(px, py); c.rotate(p.heading); c.fillStyle = p.team === team ? FRIEND : RED; c.globalAlpha = 0.9; c.fillRect(-2 * u, -(p.kind === 'carrier' ? 6 : 9) * u, 4 * u, (p.kind === 'carrier' ? 12 : 18) * u); c.restore(); }
    if (f.snap.mission?.course) courseLine(this, courseOn(this.terrain, f.snap.mission.course), (p) => [(p.x - me.pos.x) * k, -(p.z - me.pos.z) * k], u);
    for (const s of groundIn(f.snap)) { const px = (s.pos.x - me.pos.x) * k, py = -(s.pos.z - me.pos.z) * k, r = (s.health <= 0 ? 1 : s.kind === 'truck' || s.kind === 'flak' ? 1.4 : 2) * u; c.fillStyle = s.health <= 0 ? '#5b6a74' : s.team === team ? FRIEND : RED; c.fillRect(px - r, py - r, r * 2, r * 2); if (s.id === ctl.target) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(px, py, 7 * u, 0, 7); c.stroke(); } }
    (f.snap.sites ?? []).forEach((s, i) => { const p = SITE_PLACES[i]; if (!p) return; const px = (p.pos.x - me.pos.x) * k, py = -(p.pos.z - me.pos.z) * k; c.save(); c.translate(px, py); c.rotate(head); this.badge(s, p.name, 0, 0, 6.5 * u, team); c.restore(); });
    for (const s of shipsIn(f.snap)) { // Dimmed once sunk
      const px = (s.x - me.pos.x) * k, py = -(s.z - me.pos.z) * k, on = s.id === ctl.target; c.save(); c.translate(px, py); c.rotate(s.heading); c.fillStyle = s.sunkFor >= 0 ? '#5b6a74' : s.team === team ? FRIEND : RED; const l = (s.kind === 'carrier' ? 6 : 3.6) * u; c.fillRect(-1.8 * u, -l, 3.6 * u, l * 2); if (on) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 8 * u, 0, 7); c.stroke(); } c.restore();
    }
    for (const s of subsIn(f.snap)) { // Ours, theirs while it is found, and the circle it must be in when it is not
      const ours = s.team === team, d = s.datum; if (!ours && !s.found && d && s.sunkFor < 0) { c.beginPath(); c.arc((d.x - me.pos.x) * k, -(d.z - me.pos.z) * k, Math.max(4 * u, d.r * k), 0, 7); c.fillStyle = 'rgba(255,150,40,0.16)'; c.fill(); c.strokeStyle = ORANGE; c.lineWidth = 1.5; c.setLineDash([4 * u, 3 * u]); c.stroke(); c.setLineDash([]); }
      if (s.sunkFor >= 0 || (!ours && !s.found)) continue; c.save(); c.translate((s.pos.x - me.pos.x) * k, -(s.pos.z - me.pos.z) * k); c.rotate(s.heading); c.beginPath(); c.roundRect(-1.7 * u, -5 * u, 3.4 * u, 10 * u, 1.7 * u); c.rect(-3.2 * u, -2 * u, 6.4 * u, 1.5 * u); c.strokeStyle = 'rgba(8,14,20,0.7)'; c.lineWidth = 2; c.stroke(); c.fillStyle = ours ? FRIEND : RED; c.fill(); if (s.id === ctl.target) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 8 * u, 0, 7); c.stroke(); } c.restore();
    }
    for (const j of f.snap.jets) {
      const r = roster.get(j.id); if (!r || !j.alive || j.id === me.id) continue; let px = (j.pos.x - me.pos.x) * k, py = -(j.pos.z - me.pos.z) * k; const l = Math.hypot(px, py), far = l > R - 7 * u; if (far) { px *= (R - 7 * u) / l; py *= (R - 7 * u) / l; }
      const f2 = forward(j.rot), kind = JETS[r.type].uncrewed, big = JETS[r.type].bomber || JETS[r.type].heavy || JETS[r.type].tanker || JETS[r.type].radarPlane ? 1.9 : JETS[r.type].tiltrotor ? 1.4 : kind === 'drone' ? 0.6 : kind ? 0.75 : 1; c.save(); c.translate(px, py); c.rotate(Math.atan2(f2.x, f2.z)); c.scale(big, big * (big > 1 ? 0.8 : 1)); c.globalAlpha = far ? 0.55 : 1; c.fillStyle = f.snap.race ? INK : r.team === team ? FRIEND : RED; c.beginPath();
      if (JETS[r.type].helicopter) { // A helicopter: crossed blades over a body with a tail
        c.rect(-1.5 * u, -3.2 * u, 3 * u, 6 * u); c.rect(-0.6 * u, 2.8 * u, 1.2 * u, 4.4 * u); for (const a of [0.785, 2.356]) { const x = Math.cos(a) * 5.6 * u, y = Math.sin(a) * 5.6 * u, n = 0.75 * u; c.moveTo(x - n, y); c.lineTo(-x - n, -y); c.lineTo(-x + n, -y); c.lineTo(x + n, y); c.closePath(); }
      } else { c.moveTo(0, -6 * u); c.lineTo(4.4 * u, 5 * u); c.lineTo(0, 2.6 * u); c.lineTo(-4.4 * u, 5 * u); c.closePath(); if (JETS[r.type].radarPlane) { c.moveTo(3.4 * u, 1.5 * u); c.arc(0, 1.5 * u, 3.4 * u, 0, 7); } } // The dome
        c.strokeStyle = 'rgba(8,14,20,0.7)'; c.lineWidth = 2; if (this.relayed.has(j.id)) { c.fillStyle = 'rgba(8,14,20,0.55)'; c.strokeStyle = RED; c.lineWidth = 1.4; c.fill(); c.stroke(); } else { c.stroke(); c.fill(); } if (j.id === ctl.target) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 8 * u, 0, 7); c.stroke(); } c.restore();
    }
    for (const mi of f.snap.missiles) { c.fillStyle = mi.target === me.id ? YELLOW : '#ffffff'; c.fillRect((mi.pos.x - me.pos.x) * k - 1.5 * u, -(mi.pos.z - me.pos.z) * k - 1.5 * u, 3 * u, 3 * u); }
    const goal = f.snap.mission && this.marker; if (goal) { let px = (goal.x - me.pos.x) * k, py = -(goal.z - me.pos.z) * k; const l = Math.hypot(px, py), most = R - 8 * u; if (l > most) { px *= most / l; py *= most / l; } c.beginPath(); c.arc(px, py, 4.6 * u, 0, 7); c.fillStyle = YELLOW; c.strokeStyle = 'rgba(8,14,20,0.7)'; c.lineWidth = 2; c.stroke(); c.fill(); }
    c.restore(); // What the camera sees, and north, east, south and west along the rim
    const wide = Math.atan(Math.tan(0.5) * Math.min(1.8, W / H)); c.beginPath(); c.moveTo(x, y); c.arc(x, y, R, -Math.PI / 2 - wide * 0.45, -Math.PI / 2 + wide * 0.45); c.closePath(); c.fillStyle = 'rgba(255,255,255,0.13)'; c.fill();
    ['N', 'E', 'S', 'W'].forEach((s, i) => { const a = (i * Math.PI) / 2 - head; this.text(s, x + Math.sin(a) * (R - 2 * u), y - Math.cos(a) * (R - 2 * u), 13 * u, INK, 'center', FONT, 750); });
    const nose = forward(me.rot), a = Math.atan2(nose.x, nose.z) - head; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = INK; c.beginPath(); c.moveTo(0, -7 * u); c.lineTo(5 * u, 6 * u); c.lineTo(0, 3 * u); c.lineTo(-5 * u, 6 * u); c.closePath(); c.strokeStyle = 'rgba(8,14,20,0.8)'; c.lineWidth = 2.5; c.stroke(); c.fill(); c.restore();
  }
  /** An arrow towards missiles out of view, with one to three chevrons for how close they are, and the distance on its inner side. */
  private warning(w: Warning, u: number, W: number, H: number, now: number): void {
    const n = urgency(w.d), col = n > 1 ? RED : YELLOW, dx = Math.sin(w.bearing), dy = -Math.cos(w.bearing), c = this.c, s = 17 * u, step = 11 * u;
    // Flatter than round, to stay clear of the words above and below, and of the speed and height on narrow screens.
    const rx = clamp(W / 2 - barAt(W, u) - 74 * u, 62 * u, 165 * u), ry = 122 * u, x = W / 2 + dx * rx, y = H / 2 + dy * ry;
    c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx)); c.lineJoin = 'round';
    for (let i = n - 1; i >= 0; i--) { // The chevrons light up one after another, outwards
      const at = -i * step; c.beginPath(); c.moveTo(at + s * 0.6, 0); c.lineTo(at - s * 0.35, -s); c.lineTo(at - s * 0.8, -s); c.lineTo(at + s * 0.05, 0); c.lineTo(at - s * 0.8, s); c.lineTo(at - s * 0.35, s); c.closePath();
      c.globalAlpha = 0.7 + 0.3 * Math.sin(now * (n > 2 ? 20 : 10) + i); c.strokeStyle = 'rgba(8,14,20,0.6)'; c.lineWidth = 3.5; c.stroke(); c.fillStyle = col; c.fill();
    }
    c.restore(); const back = (n - 1) * step + s * 0.8, tx = x - dx * (back + (w.count > 1 ? 46 : 34) * u), ty = y - dy * (back + 13 * u);
    this.text(`${roughly(w.d)}${w.count > 1 ? `  ×${w.count}` : ''}`, tx, ty, 17 * u, col, 'center', NUM, 700); if (w.height) this.text(w.height === 'above' ? 'Above' : 'Below', tx, ty + (dy > 0.3 ? -16 : 16) * u, 12 * u, col, 'center', FONT, 650);
  }
  /** Height of the warnings: a third of the way down, or right under an announcement. */
  private warnAt = (H: number, u: number): number => (this.training && H < 500 ? 172 : Math.max(H * 0.33, this.telling ? this.noticeAt + 60 * u : 0));
  private threats(f: Frame, me: JetSnap, stage: Stage, u: number, W: number, H: number, now: number, flare: string, team: Team, roster: Map<number, RosterEntry>): void {
    const inc = f.snap.missiles.filter((m) => m.target === me.id).map((m) => ({ m, d: dist(m.pos, me.pos) })).sort((a, b) => a.d - b.d); this.alarms(f, me, stage, u, W, H, inc.length > 0, team, roster); if (!inc.length) return;
    // A missile in view is ringed where it is. The rest get arrows around the middle, as on a map: up is ahead, down is behind.
    const hidden: Vec3[] = [], q = stage.camera.rotationQuaternion!;
    for (const { m, d } of inc) { const p = stage.project(m.pos); if (!this.on(p, W, H, 20)) { hidden.push(m.pos); continue; } const col = d < CLOSE.flares ? RED : YELLOW; this.circle(p.x, p.y, 11 * u, col, 2.6); this.text(roughly(d), p.x, p.y - 22 * u, 15 * u, col, 'center', NUM, 700); }
    for (const w of warnings(me.pos, headingOf(forward(q), up(q)), hidden).slice(0, 4).reverse()) this.warning(w, u, W, H, now);
    const d = inc[0].d, blink = Math.sin(now * (d < 800 ? 26 : 13)) > -0.3; if (blink) banner(this, d < CLOSE.flares && f.self.flares > 0 ? 'Missile close. Flares now (' + flare + ')' : 'Missile incoming. Turn hard', W / 2, this.warnAt(H, u), 20 * u, '222,30,48', u);
  }
  /** An enemy locking on, or shooting from behind. */
  private alarms(f: Frame, me: JetSnap, stage: Stage, u: number, W: number, H: number, incoming: boolean, team: Team, roster: Map<number, RosterEntry>): void {
    if (this.training) return; let y = this.warnAt(H, u) + (incoming ? 30 * u : 0);
    const guns = f.snap.jets.find((j) => j.alive && j.firing && (roster.get(j.id)?.team ?? team) !== team && dist(j.pos, me.pos) < 1300 && angleBetween(forward(j.rot), sub(me.pos, j.pos)) < 0.09);
    if (guns) { banner(this, 'Under gunfire', W / 2, y, 14 * u, '226,112,20', u); y += 26 * u; if (!this.on(stage.project(guns.pos), W, H)) this.arrow(stage, me.pos, guns.pos, W, H, 150 * u, ORANGE, 15 * u); }
    if (f.self.hunted) this.text('Enemy is locking on', W / 2, y, 18 * u, YELLOW, 'center', FONT, 700);
  }
}
/** Whether a missile is chasing this jet, and how far away the nearest one is. */
export const nearestThreat = (f: Frame): number | null => { const me = f.me; if (!me?.alive) return null; let best: number | null = null; for (const m of f.snap.missiles) if (m.target === me.id && m.target !== NO_TARGET) { const d = dist(m.pos, me.pos); if (best === null || d < best) best = d; } return best; };
