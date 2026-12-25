/** Everything drawn over the 3D view while flying. */
import {
  HIDDEN, SHIP_ID, ORDER, LADDER, nextRung, type MissionSnap, aimPoint, shipsIn, GUN, HALF, JETS, type JetSnap, type JetSpec, MODE, MATCH, MISSILES, NO_TARGET, type RosterEntry, type TargetKind, TEAM_NAMES, type Team, type Terrain, targetPoint, type Vec3, WORLD_POINTS, add,
  BOMBING, bombReach, fallPoint, type GhostRun, bestTurnBand, bestTurnSpeed, turnShare, courseOn, airDensity, radarLockReach, angleBetween, availableG, clamp, dist, forward, leadPoint, len, norm, scale, sub, up, v3, BASE_NAMES, GROUND_ATTACK, GROUND_BASES, groundIn, isGround, siteCentre,
} from '@levelflight/shared';
import { type Action, label } from './bindings.ts';
import { type Box, placeTag } from './tags.ts';
import type { Controls } from './controls.ts';
import { DIM, FONT, FRIEND, GREEN, INK, NUM, RED, YELLOW } from './look.ts';
import { Procedures } from './procedures.ts';
import type { Frame, Session } from './session.ts';
import { missionAlarm, missionTop } from './missionhud.ts';
import { courseLine, ghostMark, raceMap, raceMarks, raceNames, raceTop, trialTop } from './racehud.ts';
import { RefuelHelp } from './refuel.ts';
import { CLOSE, headingOf, roughly, urgency, type Warning, warnings } from './threats.ts';
import type { Panel } from './view/glass.ts';
import type { Stage } from './view/stage.ts';

/** Right edge of the speed readout, with room for the speed bar on its left. Height mirrors it. */
export const readoutEdge = (W: number, u: number): number => Math.max(W * 0.5 - Math.min(W * 0.27, 390 * u), 134 * u);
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
  feed: FeedLine[] = []; private hitAt = -9; private killAt = -9; private tallies: { id: number; amount: number; at: number; pos: Vec3 | null }[] = []; private bomberHealth = 1; private bomberHitAt = -9; private carrierHealth = 1; private carrierHitAt = -9; private baseHealth = 1; private baseHit = { at: -9, name: '' }; private hurtAt = -9; private hurtFrom: Vec3 | null = null; private notice: { text: string; sub: string; until: number; colour: string } | null = null;
  readonly procedures = new Procedures(); private refuel = new RefuelHelp(); /** What is being said on the radio. */ caption: { name: string; text: string; foe?: boolean } | null = null; showNet = false; fps = 60;
  /** Whether an enemy can see this jet. Shown to pilots of stealth jets. */
  spotted = true;
  /** Hides the match clock and score. */
  training = false;
  /** A place to fly to, pointed at by an arrow when it is out of view. */
  marker: Vec3 | null = null;
  /** The pilot's laps and ghost in a race, whether to show the ghost, and the time to beat. */
  ghost: GhostRun | null = null; showGhost = true; best: number | undefined;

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
  /** Whether a notice is on the screen. */
  telling = false;
  say(text: string, sub: string, until: number, colour = INK): void { this.notice = { text, sub, until, colour }; }
  push(line: [string, string][], t: number): void { this.feed.unshift({ text: line, until: t + 6 }); this.feed.length = Math.min(5, this.feed.length); }
  clear(): void { const d = Hud.density(); this.c.setTransform(d, 0, 0, d, 0, 0); this.c.clearRect(0, 0, innerWidth, innerHeight); }
  reset(): void { this.marker = null; this.ghost = null; this.caption = null; this.procedures.way = null; this.feed = []; this.notice = null; this.hitAt = this.killAt = this.hurtAt = -9; this.tallies = []; this.bomberHealth = this.carrierHealth = 1; this.bomberHitAt = this.carrierHitAt = this.baseHit.at = this.wardHitAt = -9; this.wardHealth = 1; this.baseHealth = 1; this.clear(); }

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
    const touch = ctl.method === 'touch';
    const race = f.snap.race, course = race && courseOn(this.terrain, race.course), task = f.snap.mission; let clear = 0; // Where the readouts at the top end
    if (race) { const edge = touch ? this.beforeTools(W) : W; if (race.trial) trialTop(this, f, this.ghost, this.best, session.myId, label('again', ctl.method), edge, W, u); else raceTop(this, f, course!, session.myId, roster, edge, W, u); this.drawFeed(W, u, now, touch ? 62 : 28 * u); }
    else if (task) { clear = missionTop(this, task, touch ? this.beforeTools(W) : W, W, H, u, now); this.drawFeed(W, u, now, touch ? 62 : 28 * u); }
    else { if (!this.training) { this.top(f, W, u, team); this.run(f, W, u, team, now); this.battle(f, W, u, team, now); this.bases(f, W, u, team, now); } this.drawFeed(W, u, now, touch ? 62 : 28 * u); }
    const me = f.me, self = f.self;
    if (me?.alive && mine) {
      const spec = ctl.spec, speed = len(me.vel), flying = me.mode === MODE.air, slow = flying && me.vtol < 0.3 && availableG(spec, speed, airDensity(me.pos.y), me.gear) < (me.gear > 0 ? 1.25 : 1.7);
      let astray = ''; if (race) { raceNames(this, f, stage, roster, u, W, H); if (race.trial && this.ghost && this.showGhost) ghostMark(this, this.ghost, me.pos, stage, u, W, H); astray = raceMarks(this, f, course!, stage, u, W, H); }
      else {
        this.taken = []; const x = readoutEdge(W, u), y = H * 0.5, block = (x0: number, y0: number, x1: number, y1: number) => { this.taken.push({ x0, y0: y + y0 * u, x1, y1: y + y1 * u }); };
        block(-1e4, -1e4, 0, 1e4); block(W, -1e4, W + 1e4, 1e4); // Beyond the edges of the screen
        if (flying) { block(x - 122 * u, -90, x - 86 * u, 88); block(x - 134 * u, -107, x - 70 * u, -88); } if (ctl.view !== 'cockpit' || this.training) { block(x - 78 * u, -57, x + 46 * u, 58); block(W - x - 6 * u, -20, W - x + 126 * u, 40); } // The turning meter, speed and height
        this.target(f, me, stage, roster, ctl, u, W, H); this.others(f, me, stage, roster, team, ctl, u, W, H); this.mission(f, me, stage, team, ctl, u, W, H, now); this.fleet(f, me, stage, team, ctl, u, W, H, now); this.sites(f, me, stage, team, ctl, u, W, H, now); if (task) astray = missionAlarm(this, task, u, W, H);
      }
      if (this.marker) { const p = stage.project(this.marker), d = dist(this.marker, me.pos); const k = 7 * u; if (task && this.on(p, W, H, 10)) this.line([[p.x, p.y - k], [p.x + k, p.y], [p.x, p.y + k], [p.x - k, p.y]], YELLOW, 2.4, true); if (this.on(p, W, H, 10)) this.text(this.range(d), p.x, p.y - (task ? 21 * u : 0), 14 * u, YELLOW, 'center', NUM, 700); else this.arrow(stage, me.pos, this.marker, W, H, Math.min(W, H) * 0.3, YELLOW, 15 * u); }

      // Nose marker and the point the player is steering for.
      const nose = stage.project(add(me.pos, scale(forward(me.rot), 1400))), aim = stage.project(add(me.pos, scale(ctl.aim, 1400)));
      if (nose.front && ctl.view !== 'cockpit') { const s = 9 * u; this.line([[nose.x - s * 2, nose.y], [nose.x - s * 0.7, nose.y]], INK, 2); this.line([[nose.x + s * 0.7, nose.y], [nose.x + s * 2, nose.y]], INK, 2); this.line([[nose.x, nose.y - s * 1.4], [nose.x, nose.y - s * 0.6]], INK, 2); this.circle(nose.x, nose.y, 1.4 * u, INK, 2); }
      if (nose.front && ctl.carried.length && MISSILES[ctl.weapon].class === 'rocket') this.circle(nose.x, nose.y, 24 * u, self.ammo[ctl.weapon] ? YELLOW : DIM, 1.8); // Rockets go where the nose points
      if (flying && !race && ctl.carried.length && MISSILES[ctl.weapon].class === 'bomb') this.bombsight(f, me, stage, team, ctl, u, W, H);
      if (aim.front && ctl.circle) this.circle(aim.x, aim.y, 15 * u, DIM, 1.6);
      const kill = now - this.killAt < 0.55; if ((kill || now - this.hitAt < 0.22) && nose.front) { const a = (kill ? 14 : 13) * u, b = (kill ? 27 : 20) * u; for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.line([[nose.x + x * a, nose.y + y * a], [nose.x + x * b, nose.y + y * b]], kill ? RED : '#ffffff', kill ? 3.6 : 2.4); }
      this.damage(f, stage, u, W, H, now);

      // Looking ahead in the cockpit, the jet's own displays show speed, height, throttle and map. The lesson card covers them, so lessons keep the usual readouts.
      const inside = ctl.view === 'cockpit' && !this.training && nose.front && Math.hypot(nose.x - W / 2, nose.y - H / 2) < H * 0.4;
      // Speed left, height right
      const cy = H * 0.5, lx = readoutEdge(W, u), rx = W - lx, alt = me.pos.y, ground = Math.max(0, this.terrain.height(me.pos.x, me.pos.z));
      if (!inside) {
        this.text(String(Math.round(speed * 3.6)), lx, cy, 30 * u, slow ? RED : INK, 'right', NUM, 700); this.text('km/h', lx + 8 * u, cy + 5 * u, 13 * u, DIM);
        const high = this.text(String(Math.round(alt)), rx, cy, 30 * u, INK, 'left', NUM, 700); this.text('m', rx + high + 8 * u, cy + 5 * u, 13 * u, DIM);
        this.text(`${me.g.toFixed(1)} g`, lx, cy + 30 * u, 15 * u, me.g > spec.maxG * 0.92 ? YELLOW : DIM, 'right', NUM);
        if (flying && me.vtol < 0.5 && alt - ground < 400) this.text(`${Math.round(alt - ground)} above ground`, rx, cy + 30 * u, 13 * u, alt - ground < 90 ? YELLOW : DIM);
        // Throttle
        const tw = 92 * u, tx = lx - tw + 34 * u, ty = cy - 32 * u; this.bar(tx, ty, tw, 5 * u, Math.min(1, me.engine), INK); if (me.engine > 1.02) { this.pill(tx, ty, Math.max(5 * u, tw * (me.engine - 1)), 5 * u, YELLOW); this.text('Afterburner', tx, ty - 12 * u, 12 * u, YELLOW); } else this.text(ctl.hovering ? (Math.abs(ctl.throttle - 0.5) < 0.07 ? 'Holding height' : ctl.throttle > 0.5 ? 'Climbing' : 'Sinking') : !flying || ctl.hover ? `Throttle ${Math.round(ctl.throttle * 100)}%` : ctl.formation.off ? 'With the tanker' : ctl.order > 0.05 ? 'Faster' : ctl.order < -0.05 ? 'Slower' : ctl.base < spec.stallSpeed * 1.3 ? 'Landing speed' : 'Base speed', tx, ty - 12 * u, 12 * u, DIM);
      }
      if (flying && me.vtol < 0.5 && !ctl.hover) this.speedBar(spec, speed, airDensity(me.pos.y), ctl.base, lx - 106 * u, cy, u);
      if (spec.stealth && flying && !this.training && !race) this.text(this.spotted ? 'Enemies see you' : 'Hidden', W / 2, H - (touch ? 38 : 104 * u), 13 * u, this.spotted ? YELLOW : FRIEND, 'center', FONT, 650);
      this.weapons(f, spec.health, ctl, u, W, H); this.wingmen(f, me, roster, ctl, u, H); if (!inside) this.radar(f, me, roster, team, ctl, u, W, H); this.threats(f, me, stage, u, W, H, now, label('flare', ctl.method));

      // Warnings, most urgent first
      const vy = me.vel.y, look = race ? 1.1 : 2.4, room = alt - Math.max(ground, this.terrain.surface(me.pos.x + me.vel.x * look, me.pos.z + me.vel.z * look)) + vy * look; // Canyon walls are close, and the turn is part of the course
      let warn = ''; if (self.outFor > 0) warn = `Turn back. Leaving the combat area in ${Math.ceil(MATCH.outLimit - self.outFor)}`; else if (flying && me.vtol < 0.5 && me.gear < 1 && room < (race ? 8 : 30) && vy < 6) warn = 'Pull up'; else if (astray) warn = astray; else if (slow) warn = me.gear > 0 ? 'Too slow. Add throttle' : 'Too slow. Lower the nose';
      if (warn) this.text(warn, W / 2, H * (inside ? 0.58 : 0.68), 24 * u, RED, 'center', FONT, 700); else if (flying && self.repairing && (me.health < 1 || self.flares < spec.flares || ctl.carried.some((w) => self.ammo[w] < ctl.caps[w]))) this.text('Repairing and rearming', W / 2, H * 0.68, 17 * u, FRIEND, 'center'); else if (flying && !race && session.weather.density(me.pos) > 0.5) this.text(spec.stealth > 0.3 && !this.spotted ? 'In cloud. Nobody can see you' : 'In cloud. Heat seekers cannot see you', W / 2, H * 0.68, 15 * u, DIM, 'center');
      if (!race) this.refuel.draw(this, me, self, ctl.tanker, stage, ctl, u, W, H, !!warn || this.training || f.snap.missiles.some((m) => m.target === me.id));
      if (!race) this.procedures.draw(this, me, self, mine.type, team, stage, ctl, this.terrain, u, W, H, !!warn || this.training || this.refuel.busy || f.snap.missiles.some((m) => m.target === me.id));
      const hurt = clamp(1 - (now - this.hurtAt) / 0.7, 0, 1), low = me.health < 0.3 ? 0.25 + 0.12 * Math.sin(now * 5) : 0;
      if (hurt + low > 0) { const g = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95); g.addColorStop(0, 'rgba(190,20,5,0)'); g.addColorStop(1, `rgba(190,20,5,${Math.min(0.7, hurt * 0.6 + low)})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
      if (hurt > 0 && this.hurtFrom) this.arrow(stage, me.pos, this.hurtFrom, W, H, 120 * u, RED, 11 * u);
    } else if (!self.alive && f.snap.phase === 'live') this.text(self.respawnIn > 0.1 ? `${race ? 'Back on the course' : 'Next jet'} in ${Math.ceil(self.respawnIn)}` : 'Getting your jet ready', W / 2, H * 0.62, 20 * u, INK, 'center');

    this.telling = !!this.notice && now < this.notice.until; if (this.notice && now < this.notice.until) { const a = clamp((this.notice.until - now) * 2.5, 0, 1); const at = Math.max(H * 0.24, clear + 24 * u), beside = touch && W < 560 && H > W, x = beside ? W / 2 - 38 : W / 2, room = beside ? W - 104 : W - 24; /* A phone held upright has the speed slider on the right */ const fit = (s: string, size: number, weight: number) => Math.min(size, (size * room) / this.width(s, size, weight)); c.globalAlpha = a; this.text(this.notice.text, x, at, fit(this.notice.text, 30 * u, 700), this.notice.colour, 'center', FONT, 700); if (this.notice.sub) this.text(this.notice.sub, x, at + 31 * u, fit(this.notice.sub, 16 * u, 500), DIM, 'center'); c.globalAlpha = 1; }
    if (this.caption) this.radio(this.caption, ctl.view === 'cockpit' && !!me?.alive, touch, u, W, H);
    if (this.showNet) this.text(`${Math.round(this.fps)} fps${session.ping !== null ? `   ${Math.round(session.ping)} ms` : ''}`, 14, H - 14, 12, DIM);
    // Nothing shows through a menu or a button but the view.
    c.globalCompositeOperation = 'destination-out'; for (const p of stage.glass.elements) this.pill(p.x, p.y, p.w, p.h, '#000', p.r); c.globalCompositeOperation = 'source-over'; stage.glass.overlay = this.plates;
  }

  /** Who is talking on the radio, and the words, above the weapons. */
  private radio(s: { name: string; text: string; foe?: boolean }, inside: boolean, touch: boolean, u: number, W: number, H: number): void {
    const size = Math.max(12.5, 16 * u), gap = 9 * u, y = touch ? H - (W < 560 && H > W ? 236 : 62) : H - (inside ? 150 : 136) * u, a = this.width(s.name, size, 700) + gap, room = Math.min(W - 28, touch && W > H ? W - 512 : 760 * u); // Between the thumbs on a phone
    // Long lines are broken, and grow upward.
    const rows = ['']; for (const word of s.text.split(' ')) { const next = `${rows[rows.length - 1]} ${word}`.trim(); if (rows[rows.length - 1] && this.width(next, size) + (rows.length > 1 ? 0 : a) > room) rows.push(word); else rows[rows.length - 1] = next; }
    rows.forEach((r, i) => { const at = y - (rows.length - 1 - i) * size * 1.35, x = W / 2 - (this.width(r, size) + (i ? 0 : a)) / 2; if (!i) this.text(s.name, x, at, size, s.foe ? RED : FRIEND, 'left', FONT, 700); this.text(r, x + (i ? 0 : a), at, size); });
  }
  private top(f: Frame, W: number, u: number, team: Team): void {
    const s = f.snap.score, t = Math.ceil(f.snap.timeLeft), h = 40 * u, y = 12 * u, mid = y + h / 2 + 1, side = 104 * u, clock = 92 * u, gap = 4 * u, w = side * 2 + clock, x = W / 2 - w / 2, other: Team = team ? 0 : 1;
    this.glass(x, y, w, h); this.pill(x + gap, y + gap, side - gap, h - gap * 2, 'rgba(24,104,214,0.78)'); this.pill(x + w - side, y + gap, side - gap, h - gap * 2, 'rgba(206,48,32,0.78)');
    const waiting = !!f.snap.escort && f.snap.escort.state !== 'flying'; // Between rounds there is nothing to count down to
    this.text(waiting ? '-:--' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2, mid, 19 * u, !waiting && t < 30 ? RED : INK, 'center', NUM, 600);
    this.text(TEAM_NAMES[team], x + 18 * u, mid, 13 * u, INK); this.text(String(s[team]), x + side - 16 * u, mid, 20 * u, INK, 'right', NUM, 700);
    this.text(TEAM_NAMES[other], x + w - 18 * u, mid, 13 * u, INK, 'right'); this.text(String(s[other]), x + w - side + 16 * u, mid, 20 * u, INK, 'left', NUM, 700);
  }
  /** Speed as a bar, with the stretch where the jet turns best in green and a white mark at the base speed. */
  private speedBar(spec: JetSpec, speed: number, density: number, base: number, x: number, cy: number, u: number): void {
    const w = 9 * u, h = 170 * u, bottom = cy + h / 2, least = spec.stallSpeed * 0.8, most = Math.max(spec.topSpeed, bestTurnSpeed(spec, density) * 1.2) * 1.08, at = (v: number) => bottom - h * clamp((v - least) / (most - least), 0, 1), [slow, fast] = bestTurnBand(spec, density), best = speed > slow && speed < fast, y = at(speed);
    this.pill(x - 1, bottom - h - 1, w + 2, h + 2, PLATE); this.pill(x, y, w, bottom - y, 'rgba(255,255,255,0.55)', w / 2);
    this.pill(x - (best ? 2 * u : 0), at(fast), w + (best ? 4 * u : 0), at(slow) - at(fast), best ? GREEN : 'rgba(125,240,160,0.85)', 2 * u); this.line([[x + w + 3 * u, at(base)], [x + w + 9 * u, at(base)]], INK, 2);
    const c = this.c, tip = x - 3 * u, k = 7 * u; c.beginPath(); c.moveTo(tip, y); c.lineTo(tip - k * 1.3, y - k * 0.75); c.lineTo(tip - k * 1.3, y + k * 0.75); c.closePath(); c.strokeStyle = 'rgba(8,14,20,0.5)'; c.lineWidth = 2.5; c.stroke(); c.fillStyle = best ? GREEN : INK; c.fill();
    this.text(best ? 'Best turn' : `Turn ${Math.round(clamp(turnShare(spec, speed, density), 0, 1) * 100)}%`, x + w / 2, bottom - h - 12 * u, 12 * u, best ? GREEN : DIM, 'center', FONT, best ? 700 : 500);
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
    const ships = shipsIn(f.snap); if (!ships.length || f.snap.phase === 'ended') return; const c = this.c, w = 392 * u, h = 34 * u, x = W / 2 - w / 2, y = 58 * u, mid = y + h / 2 + 1; this.glass(x, y, w, h);
    for (const side of [-1, 1]) {
      const ours = side < 0, mine = ships.filter((s) => (s.team === team) === ours), s = mine.find((o) => o.kind === 'carrier')!, col = ours ? FRIEND : RED, at = (d: number) => W / 2 + side * d * u, bw = 78 * u;
      if (ours) { if (s.health < this.carrierHealth - 0.0001) this.carrierHitAt = now; this.carrierHealth = s.health; }
      this.text(ours ? 'Your carrier' : 'Enemy carrier', at(182), mid, 12 * u, col, ours ? 'left' : 'right', FONT, 650); this.bar(ours ? at(90) : at(90) - bw, mid - 2.5 * u, bw, 5 * u, s.health, s.health < 0.3 ? YELLOW : col);
      if (s.sunkFor >= 0) this.text('Sunk', W / 2 + side * 22 * u, y + h + 13 * u, 12 * u, col, 'center', FONT, 700);
      mine.filter((o) => o.kind === 'destroyer').forEach((o, i) => { c.beginPath(); c.arc(at(6), mid + (i ? 5 : -5) * u, 2.6 * u, 0, 7); c.fillStyle = o.sunkFor < 0 ? col : 'rgba(255,255,255,0.22)'; c.fill(); });
    }
  }
  /** Ships, marked where they are. The enemy carrier gets an arrow when it is out of view. */
  private fleet(f: Frame, me: JetSnap, stage: Stage, team: Team, ctl: Controls, u: number, W: number, H: number, now: number): void {
    for (const s of shipsIn(f.snap)) {
      if (s.sunkFor >= 0 || s.id === ctl.target) continue; const big = s.kind === 'carrier', ours = s.team === team, col = ours ? FRIEND : RED, at = v3(s.x, big ? 62 : 38, s.z), d = dist(at, me.pos), p = stage.project(at); if (d < 700 || (!big && d > 7000)) continue;
      if (this.on(p, W, H, 24)) { const k = (big ? 10 : 6) * u; this.line([[p.x - k, p.y - k * 0.6], [p.x, p.y], [p.x + k, p.y - k * 0.6]], col, big ? 3 : 2); this.tag(big ? `${ours ? 'Your carrier' : 'Enemy carrier'}  ${this.range(d)}` : ours ? '' : this.range(d), p.x, p.y - k - 9 * u, (big ? 13 : 11) * u, col, u, 600); }
      else if (big && !ours && !f.snap.mission && me.mode === MODE.air) this.arrow(stage, me.pos, at, W, H, Math.min(W, H) * 0.35, col, 15 * u);
    }
    if (now - this.carrierHitAt < 2 && f.snap.phase === 'live' && !(this.notice && now < this.notice.until)) this.text('Your carrier is under attack', W / 2, H * 0.3, 17 * u, RED, 'center', FONT, 700);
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
  private drawFeed(W: number, u: number, now: number, top: number): void {
    const c = this.c; this.feed = this.feed.filter((l) => l.until > now);
    this.feed.forEach((l, i) => { c.globalAlpha = clamp(l.until - now, 0, 1); let x = W - 18 * u; const y = top + i * 23 * u; for (const [s, col] of [...l.text].reverse()) { this.text(s, x, y, 14 * u, col, 'right'); x -= c.measureText(s).width + 7 * u; } }); c.globalAlpha = 1;
  }

  /** Arrow around the middle of the screen pointing at something out of view. */
  arrow(stage: Stage, from: Vec3, at: Vec3, W: number, H: number, r: number, colour: string, size: number): void {
    const p = stage.project(at); let dx = p.x - W / 2, dy = p.y - H / 2; if (!p.front) { dx = -dx; dy = -dy; } if (dist(from, at) < 1) return;
    const a = Math.atan2(dy, dx), x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r, c = this.c; c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(size, 0); c.lineTo(-size * 0.6, -size * 0.75); c.lineTo(-size * 0.2, 0); c.lineTo(-size * 0.6, size * 0.75); c.closePath(); c.fillStyle = colour; c.strokeStyle = 'rgba(8,14,20,0.55)'; c.lineWidth = 3; c.stroke(); c.fill(); c.restore();
  }
  private on = (p: { x: number; y: number; front: boolean }, W: number, H: number, m = 30): boolean => p.front && p.x > m && p.x < W - m && p.y > m && p.y < H - m;

  private others(f: Frame, me: JetSnap, stage: Stage, roster: Map<number, RosterEntry>, team: Team, ctl: Controls, u: number, W: number, H: number): void {
    for (const j of f.snap.jets) {
      const r = roster.get(j.id); if (!r || !j.alive || j.id === me.id || j.id === ctl.target || j.id === f.snap.escort?.bomber || j.id === ctl.tanker?.id) continue; const p = stage.project(add(j.pos, v3(0, 9, 0))); if (!this.on(p, W, H, 0)) continue;
      const foe = r.team !== team, d = dist(j.pos, me.pos), col = foe ? RED : FRIEND, y = p.y - 14 * u, drone = JETS[r.type].uncrewed === 'drone', s = (drone ? 4 : 6) * u;
      if (foe) this.line([[p.x - s, y - s], [p.x, y], [p.x + s, y - s]], col, 2.2); else this.line([[p.x - s * 0.7, y - s * 0.7], [p.x, y], [p.x + s * 0.7, y - s * 0.7]], col, 1.8);
      // Aces and your wingmen stand out: a second chevron, and their name from any distance.
      const wing = r.wing === me.id, k = foe ? s : s * 0.7; if (r.ace || wing) this.line([[p.x - k, y - k * 2], [p.x, y - k], [p.x + k, y - k * 2]], col, foe ? 2.2 : 1.8);
      if (r.ace || wing || JETS[r.type].bomber || d < (drone ? (foe ? 3000 : 900) : 4200)) this.tag(foe ? `${r.ace || j.turret || JETS[r.type].bomber ? `${r.name}  ` : ''}${this.range(d)}` : r.name, p.x, y - (r.ace || wing ? 23 : 17) * u, 12 * u, col, u, r.ace || wing ? 650 : 500);
    }
  }
  /** Half the size of the frame around a jet at this distance. */
  private box = (d: number, u: number, H: number): number => clamp((14 / d) * H * 0.9, 17 * u, 90 * u);
  private target(f: Frame, me: JetSnap, stage: Stage, roster: Map<number, RosterEntry>, ctl: Controls, u: number, W: number, H: number): void {
    const jet = f.snap.jets.find((j) => j.id === ctl.target && j.alive), r = jet && roster.get(ctl.target), ship = ctl.target >= SHIP_ID ? shipsIn(f.snap).find((s) => s.id === ctl.target && s.sunkFor < 0) : undefined;
    const site = isGround(ctl.target) ? groundIn(f.snap).find((s) => s.id === ctl.target && s.health > 0) : undefined;
    const t = site ? { pos: siteCentre(site), vel: v3(), health: site.health } : ship ? { pos: aimPoint(ship, me.pos), vel: v3(), health: ship.health } : jet; if (!t || (!r && !ship && !site)) return; const big = !!r && !!(JETS[r.type].bomber || JETS[r.type].tanker), name = site ? GROUND_ATTACK.targets[site.kind].name : ship ? (ship.kind === 'carrier' ? `Carrier ${ship.name}` : 'Destroyer') : big || JETS[r!.type].helicopter || JETS[r!.type].uncrewed === 'drone' ? JETS[r!.type].name : `${r!.ace ? 'Ace ' : ''}${r!.name}  ${JETS[r!.type].name}`; const d = dist(t.pos, me.pos), p = stage.project(t.pos);
    if (!this.on(p, W, H, 10)) { this.arrow(stage, me.pos, t.pos, W, H, Math.min(W, H) * 0.36, RED, 13 * u); return; }
    const b = this.box(ship ? d * (ship.kind === 'carrier' ? 0.12 : 0.24) : big ? d * 0.45 : d, u, H), k = b * 0.45; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.line([[p.x + x * b, p.y + y * (b - k)], [p.x + x * b, p.y + y * b], [p.x + x * (b - k), p.y + y * b]], RED, 2.2);
    const on = !!ctl.lead && angleBetween(forward(me.rot), ctl.lead) < (GUN.radius * 0.9) / Math.max(120, d);
    const lock = f.self.lockTarget === ctl.target ? f.self.lock : 0, locked = lock >= 1; if (lock > 0) { const s = locked ? b * 1.02 : b * (1.02 + (1 - lock) * 2.4); this.line([[p.x, p.y - s], [p.x + s, p.y], [p.x, p.y + s], [p.x - s, p.y]], locked ? YELLOW : INK, locked ? 3 : 1.8, true); }
    const attack = ctl.wingOrder === ORDER.attack && ctl.orderTarget === ctl.target ? (ctl.wingmen > 1 ? 'Wingmen attacking' : 'Wingman attacking') : '';
    const state = locked ? (!f.self.ammo[ctl.weapon] ? 'Reloading' : MISSILES[ctl.weapon].class !== 'bomb' ? 'Locked' : `Locked. ${this.dropKey(ctl)}`) : lock > 0 ? '' : this.hindrance(ctl, site ? 'ground' : ship ? 'ship' : 'air', me.pos, t.pos, jet?.stealth, me.vel) || (MISSILES[ctl.weapon].key === 'heat' && !this.training && stage.environment.weather.clear(me.pos, t.pos) <= HIDDEN ? 'Behind cloud. Use radar' : '');
    // The words above and below the frame step aside for the readouts, and names of others step aside for them
    this.taken.push({ x0: p.x - b, y0: p.y - b, x1: p.x + b, y1: p.y + b });
    const above = this.aside(p.x, p.y - b - (attack ? 50 : 33) * u, p.y - b - 8 * u, Math.max(56 * u, this.width(name, 13 * u), this.width(attack, 12 * u, 650)), u), ax = p.x + above.x, ay = p.y - b + above.y;
    this.text(name, ax, ay - 25 * u, 13 * u, RED, 'center'); this.bar(ax - 28 * u, ay - 13 * u, 56 * u, 4 * u, t.health, RED); if (attack) this.text(attack, ax, ay - 42 * u, 12 * u, FRIEND, 'center', FONT, 650);
    const range = this.range(d), below = this.aside(p.x, p.y + b + 6 * u, p.y + b + (state ? 42 : 24) * u, Math.max(this.width(range, 14 * u), this.width(state, (locked ? 15 : 12) * u, locked ? 700 : 500)), u), bx = p.x + below.x, by = p.y + b + below.y;
    this.text(range, bx, by + 15 * u, 14 * u, INK, 'center', NUM); if (state) this.text(state, bx, by + (locked ? 34 : 33) * u, (locked ? 15 : 12) * u, locked ? YELLOW : DIM, 'center', FONT, locked ? 700 : 500);
    // Where to put the nose to hit with the gun
    if (d < 1450 && (MISSILES[ctl.weapon].class !== 'bomb' || jet)) { const l = leadPoint(me.pos, me.vel, t.pos, t.vel, GUN.speed), q = stage.project(add(me.pos, scale(norm(sub(l, me.pos)), 1400))); if (q.front) { this.line([[p.x, p.y], [q.x, q.y]], 'rgba(255,208,46,0.4)', 1); this.circle(q.x, q.y, (on ? 11 : 9) * u, YELLOW, on ? 4 : 2.2); if (!on) this.circle(q.x, q.y, 1.5 * u, YELLOW, 2); } }
  }

  /** Why the chosen weapon cannot lock on to a target, if there is a plain reason. */
  hindrance(ctl: Controls, kind: TargetKind, from: Vec3, at: Vec3, stealth = 0, vel = v3()): string {
    const spec = MISSILES[ctl.weapon], d = dist(from, at), far = Math.hypot(at.x - from.x, at.z - from.z); if (!ctl.carried.length) return 'Gun only';
    if (!ctl.suits(kind)) return `${spec.name}s do not lock on to ${{ air: 'jets', ship: 'ships', ground: 'ground targets' }[kind]}`; if (d > (spec.key === 'radar' ? radarLockReach(spec.lockRange, stealth, ctl.spec.radarPower) : spec.lockRange)) return 'Out of range';
    return spec.glide && far > bombReach(vel, from.y - at.y) ? 'Too far for a bomb. Get closer' : '';
  }
  private dropKey = (ctl: Controls): string => (ctl.method === 'touch' ? 'Drop now' : `Drop with ${label('missile', ctl.method)}`);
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
  private weapons(f: Frame, hp: number, ctl: Controls, u: number, W: number, H: number): void {
    const s = f.self, h = 52 * u, y = H - h - 16 * u, racing = !!f.snap.race, n = racing ? 1 : ctl.carried.length + 2, cell = Math.min((racing ? 190 : 138) * u, (W - 470 * u) / n), w = cell * n, x0 = W / 2 - w / 2, spec = ctl.spec, gap = 4 * u, tight = cell < 118 * u ? 0.7 : 1;
    const slot = (i: number, name: string, key: string, count: string, load: number, on: boolean, bad = false) => {
      const c = this.c, x = x0 + i * cell, left = x + 20 * u * tight, right = x + cell - 18 * u * tight, ink = on ? '#1a1e21' : INK; if (on) this.pill(x + gap, y + gap, cell - gap * 2, h - gap * 2, YELLOW);
      c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = ink; c.font = `600 ${13 * u}px ${FONT}`; c.fillText(name, left, y + 19 * u); c.globalAlpha = on ? 0.75 : 0.8; c.font = `500 ${11 * u}px ${FONT}`; c.fillText(key, left, y + 34 * u); c.globalAlpha = 1;
      c.font = `700 ${18 * u}px ${FONT}`; c.textAlign = 'right'; c.fillStyle = bad ? (on ? '#a31708' : RED) : ink; c.fillText(count, right, y + h / 2 + 1); if (load > 0) this.pill(left, y + h - 9 * u, Math.max(3 * u, (right - left) * load), 3 * u, on ? '#1a1e21' : YELLOW);
    };
    const m = ctl.method, hp01 = clamp(f.me!.health, 0, 1);
    if (m === 'touch') { // The buttons carry the counts, so only health is drawn, small and out of the thumbs' way.
      const all = Math.min(200, W * 0.24) * (s.flight.fuel < 0 ? 1 : 1.35), bx = W < H ? 40 : W / 2 - all / 2, bw = s.flight.fuel < 0 ? all : all * 0.5; if (s.flight.fuel >= 0) this.refuel.gauge(this, s.flight.fuel, bx + bw + 10, H - 20, all - bw - 10, 7, 12); this.bar(bx, H - 20, bw, 7, hp01, hp01 < 0.3 ? RED : hp01 < 0.6 ? YELLOW : INK); this.text(`${Math.ceil(hp01 * hp)}`, bx - 8, H - 16, 12, hp01 < 0.3 ? RED : INK, 'right', NUM); return;
    }
    this.glass(x0, y, w, h);
    if (!racing) slot(0, 'Gun', label('gun', m), s.jammed ? 'Hot' : `${Math.round((1 - s.gunHeat) * 100)}`, s.gunHeat, false, s.jammed);
    ctl.carried.forEach((w, i) => slot(1 + i, MISSILES[w].short, ctl.weapon === w ? label('missile', m) : m === 'gamepad' ? label('swap', m) : label(`arm${i + 1}` as Action, m), `${s.ammo[w]}/${ctl.caps[w]}`, s.reload[w], ctl.weapon === w, s.ammo[w] === 0));
    slot(n - 1, 'Flares', label('flare', m), `${s.flares}/${spec.flares}`, s.flareReload, false, s.flares === 0);
    const v = hp01, bx = x0 + h / 2, by = y - 16 * u, bw = (w - h) * (s.flight.fuel < 0 ? 1 : 0.56); if (s.flight.fuel >= 0) this.refuel.gauge(this, s.flight.fuel, bx + bw + 18 * u, by, w - h - bw - 18 * u, 6 * u, 13 * u); this.bar(bx, by, bw, 6 * u, v, v < 0.3 ? RED : v < 0.6 ? YELLOW : INK); this.text(`${Math.ceil(v * hp)}`, bx - 10 * u, by + 3 * u, 14 * u, v < 0.3 ? RED : INK, 'right', NUM);
  }

  /** The pilot's wingmen and CCAs: how they are doing, and what they have been told. A phone shows the order on its button instead. */
  private wingmen(f: Frame, me: JetSnap, roster: Map<number, RosterEntry>, ctl: Controls, u: number, H: number): void {
    const rung = ctl.lessons || f.snap.race ? undefined : nextRung(f.snap.escort ? 'escort' : 'dogfight', f.self.streak), ready = ctl.lessons ? [] : [...f.self.calls].reverse(); if (ctl.method === 'touch' || !(ctl.wingmen || rung)) return; const mine = [...roster.values()].filter((r) => r.wing === me.id).sort((a, b) => a.id - b.id), line = 21 * u, w = 218 * u, h = 48 * u + (mine.length + ready.length + (rung ? 1 : 0)) * line, x = 16 * u, y = H - h - 16 * u, pad = 18 * u, o = ctl.wingOrder;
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
    const touch = ctl.method === 'touch', c = this.c, R = (touch ? 78 : 92) * u, edge = 9 * u, x = touch ? R + edge + 10 + this.inset : W - R - edge - 16 * u, y = touch ? R + edge + 8 : H - R - edge - 16 * u, span = 4200, k = R / span, head = Math.atan2(ctl.aim.x, ctl.aim.z);
    this.glass(x - R - edge, y - R - edge, (R + edge) * 2, (R + edge) * 2);
    c.save(); c.beginPath(); c.arc(x, y, R, 0, 7); c.fillStyle = '#16384c'; c.fill(); c.clip(); c.translate(x, y); c.rotate(-head); const m = HALF * 2 * k; c.globalAlpha = 0.85; c.drawImage(this.map, -me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,90,67,0.8)'; c.lineWidth = 2; c.strokeRect(-me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m);
    if (f.snap.race) raceMap(this, courseOn(this.terrain, f.snap.race.course), f.snap.race, me.id, (p) => [(p.x - me.pos.x) * k, -(p.z - me.pos.z) * k], u, f.snap.race.trial && this.showGhost ? this.ghost?.pose?.pos : undefined);
    else for (const p of WORLD_POINTS) { const px = (p.x - me.pos.x) * k, py = -(p.z - me.pos.z) * k; c.save(); c.translate(px, py); c.rotate(p.heading); c.fillStyle = p.team === team ? FRIEND : RED; c.globalAlpha = 0.9; c.fillRect(-2 * u, -(p.kind === 'carrier' ? 6 : 9) * u, 4 * u, (p.kind === 'carrier' ? 12 : 18) * u); c.restore(); }
    if (f.snap.mission?.course) courseLine(this, courseOn(this.terrain, f.snap.mission.course), (p) => [(p.x - me.pos.x) * k, -(p.z - me.pos.z) * k], u);
    for (const s of groundIn(f.snap)) { const px = (s.pos.x - me.pos.x) * k, py = -(s.pos.z - me.pos.z) * k, r = (s.health <= 0 ? 1 : s.kind === 'truck' || s.kind === 'flak' ? 1.4 : 2) * u; c.fillStyle = s.health <= 0 ? '#5b6a74' : s.team === team ? FRIEND : RED; c.fillRect(px - r, py - r, r * 2, r * 2); if (s.id === ctl.target) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(px, py, 7 * u, 0, 7); c.stroke(); } }
    for (const s of shipsIn(f.snap)) { // Dimmed once sunk
      const px = (s.x - me.pos.x) * k, py = -(s.z - me.pos.z) * k, on = s.id === ctl.target; c.save(); c.translate(px, py); c.rotate(s.heading); c.fillStyle = s.sunkFor >= 0 ? '#5b6a74' : s.team === team ? FRIEND : RED; const l = (s.kind === 'carrier' ? 6 : 3.6) * u; c.fillRect(-1.8 * u, -l, 3.6 * u, l * 2); if (on) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 8 * u, 0, 7); c.stroke(); } c.restore();
    }
    for (const j of f.snap.jets) {
      const r = roster.get(j.id); if (!r || !j.alive || j.id === me.id) continue; let px = (j.pos.x - me.pos.x) * k, py = -(j.pos.z - me.pos.z) * k; const l = Math.hypot(px, py), far = l > R - 7 * u; if (far) { px *= (R - 7 * u) / l; py *= (R - 7 * u) / l; }
      const f2 = forward(j.rot), kind = JETS[r.type].uncrewed, big = JETS[r.type].bomber || JETS[r.type].tanker ? 1.9 : kind === 'drone' ? 0.6 : kind ? 0.75 : 1; c.save(); c.translate(px, py); c.rotate(Math.atan2(f2.x, f2.z)); c.scale(big, big * (big > 1 ? 0.8 : 1)); c.globalAlpha = far ? 0.55 : 1; c.fillStyle = f.snap.race ? INK : r.team === team ? FRIEND : RED; c.beginPath();
      if (j.turret) { // A helicopter: crossed blades over a body with a tail
        c.rect(-1.5 * u, -3.2 * u, 3 * u, 6 * u); c.rect(-0.6 * u, 2.8 * u, 1.2 * u, 4.4 * u); for (const a of [0.785, 2.356]) { const x = Math.cos(a) * 5.6 * u, y = Math.sin(a) * 5.6 * u, n = 0.75 * u; c.moveTo(x - n, y); c.lineTo(-x - n, -y); c.lineTo(-x + n, -y); c.lineTo(x + n, y); c.closePath(); }
      } else { c.moveTo(0, -6 * u); c.lineTo(4.4 * u, 5 * u); c.lineTo(0, 2.6 * u); c.lineTo(-4.4 * u, 5 * u); c.closePath(); }
        c.strokeStyle = 'rgba(8,14,20,0.7)'; c.lineWidth = 2; c.stroke(); c.fill(); if (j.id === ctl.target) { c.strokeStyle = YELLOW; c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 8 * u, 0, 7); c.stroke(); } c.restore();
    }
    for (const mi of f.snap.missiles) { c.fillStyle = mi.target === me.id ? YELLOW : '#ffffff'; c.fillRect((mi.pos.x - me.pos.x) * k - 1.5 * u, -(mi.pos.z - me.pos.z) * k - 1.5 * u, 3 * u, 3 * u); }
    const goal = f.snap.mission && this.marker; if (goal) { let px = (goal.x - me.pos.x) * k, py = -(goal.z - me.pos.z) * k; const l = Math.hypot(px, py), most = R - 8 * u; if (l > most) { px *= most / l; py *= most / l; } c.beginPath(); c.arc(px, py, 4.6 * u, 0, 7); c.fillStyle = YELLOW; c.strokeStyle = 'rgba(8,14,20,0.7)'; c.lineWidth = 2; c.stroke(); c.fill(); }
    c.restore(); const nose = forward(me.rot), a = Math.atan2(nose.x, nose.z) - head; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = INK; c.beginPath(); c.moveTo(0, -7 * u); c.lineTo(5 * u, 6 * u); c.lineTo(0, 3 * u); c.lineTo(-5 * u, 6 * u); c.closePath(); c.strokeStyle = 'rgba(8,14,20,0.8)'; c.lineWidth = 2.5; c.stroke(); c.fill(); c.restore();
  }
  /** An arrow towards missiles out of view, with one to three chevrons for how close they are, and the distance on its inner side. */
  private warning(w: Warning, u: number, W: number, H: number, now: number): void {
    const n = urgency(w.d), col = n > 1 ? RED : YELLOW, dx = Math.sin(w.bearing), dy = -Math.cos(w.bearing), c = this.c, s = 17 * u, step = 11 * u;
    // Flatter than round, to stay clear of the words above and below, and of the speed and height on narrow screens.
    const rx = clamp(W / 2 - readoutEdge(W, u) - 74 * u, 62 * u, 165 * u), ry = 122 * u, x = W / 2 + dx * rx, y = H / 2 + dy * ry;
    c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx)); c.lineJoin = 'round';
    for (let i = n - 1; i >= 0; i--) { // The chevrons light up one after another, outwards
      const at = -i * step; c.beginPath(); c.moveTo(at + s * 0.6, 0); c.lineTo(at - s * 0.35, -s); c.lineTo(at - s * 0.8, -s); c.lineTo(at + s * 0.05, 0); c.lineTo(at - s * 0.8, s); c.lineTo(at - s * 0.35, s); c.closePath();
      c.globalAlpha = 0.7 + 0.3 * Math.sin(now * (n > 2 ? 20 : 10) + i); c.strokeStyle = 'rgba(8,14,20,0.6)'; c.lineWidth = 3.5; c.stroke(); c.fillStyle = col; c.fill();
    }
    c.restore(); const back = (n - 1) * step + s * 0.8, tx = x - dx * (back + (w.count > 1 ? 46 : 34) * u), ty = y - dy * (back + 13 * u);
    this.text(`${roughly(w.d)}${w.count > 1 ? `  ×${w.count}` : ''}`, tx, ty, 17 * u, col, 'center', NUM, 700); if (w.height) this.text(w.height === 'above' ? 'Above' : 'Below', tx, ty + (dy > 0.3 ? -16 : 16) * u, 12 * u, col, 'center', FONT, 650);
  }
  private threats(f: Frame, me: JetSnap, stage: Stage, u: number, W: number, H: number, now: number, flare: string): void {
    const inc = f.snap.missiles.filter((m) => m.target === me.id).map((m) => ({ m, d: dist(m.pos, me.pos) })).sort((a, b) => a.d - b.d); if (!inc.length) return;
    // A missile in view is ringed where it is. The rest get arrows around the middle, as on a map: up is ahead, down is behind.
    const hidden: Vec3[] = [], q = stage.camera.rotationQuaternion!;
    for (const { m, d } of inc) { const p = stage.project(m.pos); if (!this.on(p, W, H, 20)) { hidden.push(m.pos); continue; } const col = d < CLOSE.flares ? RED : YELLOW; this.circle(p.x, p.y, 11 * u, col, 2.6); this.text(roughly(d), p.x, p.y - 22 * u, 15 * u, col, 'center', NUM, 700); }
    for (const w of warnings(me.pos, headingOf(forward(q), up(q)), hidden).slice(0, 4).reverse()) this.warning(w, u, W, H, now);
    const d = inc[0].d, blink = Math.sin(now * (d < 800 ? 26 : 13)) > -0.3; if (blink) this.text(d < CLOSE.flares && f.self.flares > 0 ? 'Missile close. Flares now (' + flare + ')' : 'Missile incoming. Turn hard', W / 2, this.training && H < 500 ? 172 : H * 0.35, 21 * u, RED, 'center', FONT, 700);
  }
}
/** Whether a missile is chasing this jet, and how far away the nearest one is. */
export const nearestThreat = (f: Frame): number | null => { const me = f.me; if (!me?.alive) return null; let best: number | null = null; for (const m of f.snap.missiles) if (m.target === me.id && m.target !== NO_TARGET) { const d = dist(m.pos, me.pos); if (best === null || d < best) best = d; } return best; };
