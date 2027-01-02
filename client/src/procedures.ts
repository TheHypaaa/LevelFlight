/** Takeoff and landing help drawn over the view: the next step, lever positions, and the way in to land. */
import {
  APPROACHES, BOARDING, type Approach, DECK_HEIGHT, SEA, type Guide, JETS, handling, inServiceZone, type JetId, type JetSnap, MODE, type SelfState, type Team, type Terrain, type Vec3, add, approachSpeed, clamp, footing, glidePoint, len, norm, pickApproach, qAxis, rotate, rotateSpeed, scale, v3,
  isLarge } from '@levelflight/shared';
import { type Action, ROTOR_KEYS, say } from './bindings.ts';
import type { Controls } from './controls.ts';
import { DIM, FONT, GREEN, INK, NUM, RED, YELLOW } from './look.ts';
import { BAR, barAt, besideBar } from './gauges.ts';
import { tapeAt } from './helmet.ts';
import type { Hud } from './hud.ts';
import { HoverHelp } from './hover.ts';
import type { Stage } from './view/stage.ts';

/** How an approach is going: where the jet is beside the ideal path, and whether its speed fits. The picture and the radio both go by this. */
export function approachAdvice(g: Guide, speed: number, want: number): { path: 'low' | 'high' | 'left' | 'right' | 'on'; pace: 'fast' | 'slow' | 'good' } {
  const v = clamp(g.highAngle / 0.03, -1, 1), h = clamp(g.acrossAngle / 0.06, -1, 1);
  return { path: v < -0.6 ? 'low' : v > 0.6 ? 'high' : h > 0.35 ? 'left' : h < -0.35 ? 'right' : 'on', pace: speed > want * 1.2 ? 'fast' : speed < want * 0.93 ? 'slow' : 'good' };
}
const TIPS = { low: 'Too low', high: 'Too high', left: 'Go left', right: 'Go right', on: 'On the path' };
const kmh = (v: number): number => Math.round((v * 3.6) / 10) * 10;

export class Procedures {
  /** The way in that the pilot is following, or null when they are not about to land. */
  way: { approach: Approach; guide: Guide } | null = null;
  /** Since when the jet has been leaving or arriving, so the advice fits. */
  private arriving = false; private departing = true; private wasDown = true; private hovering = new HoverHelp();

  private follow(me: JetSnap): void {
    const down = me.mode !== MODE.air;
    if (down && !this.wasDown) this.arriving = true;
    if (down) this.departing = true; else { if (this.wasDown) this.arriving = false; if (me.gear === 0) this.departing = false; }
    if (down && len(me.vel) < 2) this.arriving = false;
    this.wasDown = down;
  }
  /** Frames flown in this helicopter, for the line about its keys at the start. */
  private aloft = 0;
  private rotorStep(me: JetSnap, self: SelfState, ctl: Controls, team: Team, high: number): { text: string; sub?: string; colour?: string; /** Which way to go. */ to?: Vec3 } | null {
    const hold = (a: 'faster' | 'slower') => (ctl.method === 'touch' ? `Slide ${a === 'faster' ? 'up' : 'down'}` : `Hold ${say(a, ctl.method)}`), empty = ctl.carried.every((w) => self.ammo[w] < ctl.caps[w] / 2), worn = me.health < 0.6 || empty, moving = Math.hypot(me.vel.x, me.vel.z), folds = !!handling(ctl.jet).retracts;
    if (me.mode !== MODE.air) return self.repairing && (me.health < 1 || ctl.carried.some((w) => self.ammo[w] < ctl.caps[w])) ? { text: 'Repairing and rearming', sub: `${hold('faster')} to take off`, colour: GREEN } : { text: `${hold('faster')} to take off` };
    if (folds && ctl.gear && high > 80) return { text: `Raise the gear with ${say('gear', ctl.method)}` };
    if (folds && !ctl.gear && worn && inServiceZone(team, me.pos) && high < 60) return { text: `Lower the gear with ${say('gear', ctl.method)}`, colour: YELLOW };
    if (worn && inServiceZone(team, me.pos)) return high < 40 && moving > 11 ? { text: 'Slow down to land', sub: 'Tilt back' } : { text: 'Land to repair and rearm quickly', sub: `Level out, then ${ctl.method === 'touch' ? 'slide down' : `hold ${say('slower', ctl.method)}`}` };
    if (worn && this.aloft > 700) { // Far from where it can be repaired: show the way
      let best = Infinity, to: Vec3 | undefined; for (const a of APPROACHES) { const d = a.team === team ? Math.hypot(a.aim.x - me.pos.x, a.aim.z - me.pos.z) : Infinity; if (d < best) { best = d; to = a.aim; } }
      if (to) return { text: 'Land at your base to repair and rearm', sub: `${(best / 1000).toFixed(1)} km`, to };
    }
    return this.aloft++ < 700 ? { text: `Flying the ${JETS[ctl.jet].name}`, sub: ROTOR_KEYS[ctl.method] } : null;
  }
  /** The next thing to do, or null while there is nothing special. */
  private step(me: JetSnap, self: SelfState, type: JetId, way: { approach: Approach; guide: Guide } | null, ctl: Controls): { text: string; sub?: string; colour?: string } | null {
    const spec = JETS[type], speed = len(me.vel), name = (a: Action) => say(a, ctl.method), K = { gear: name('gear'), hook: name('hook'), launch: name('launch'), throttleUp: name('faster'), throttleDown: name('slower') }, full = me.engine >= 0.95;
    const lift = spec.hovers ? this.hovering.step(me, ctl) : null; if (ctl.exit !== null) return { text: `Press ${name('use')} to get out`, sub: 'Your squad comes along. The targets are marked', colour: YELLOW };
    if (ctl.raid && !ctl.hover && me.mode === MODE.air) return me.pos.y > BOARDING.skim.height ? { text: `Stay below ${BOARDING.skim.height} m`, sub: 'The guns on their ships hardly hit anything down there', colour: YELLOW } : { text: 'Land on their deck', sub: `Tilt the rotors up with ${name('vtol')}, rise over the edge and come down in a clear spot` };
    const straight = `Or press ${name('vtol')} to go straight up`; if (lift || ctl.hover) return lift;
    switch (me.mode) {
      case MODE.catapult: return full ? { text: `Press ${K.launch} to launch` } : { text: 'Full throttle', sub: spec.hovers ? straight : `Hold ${K.throttleUp}` };
      case MODE.stroke: return null;
      case MODE.tow: return { text: 'The crew is moving you to the catapult' };
      case MODE.trap: return speed > 1 ? { text: `Caught wire ${me.wire}`, colour: GREEN } : { text: `Press ${K.launch} to go back to the catapult`, sub: self.repairing ? 'Repairing and rearming' : '' };
      case MODE.roll: {
        const deck = footing(me.pos)?.kind === 'deck' && !isLarge(spec);
        if (deck) return speed > 15 ? { text: 'Missed the wires. Full throttle and climb', sub: `Hold ${K.throttleUp}`, colour: RED } : { text: `Press ${K.launch} to go to the catapult`, sub: self.repairing ? 'Repairing and rearming' : '' };
        if (this.arriving) return { text: 'Brake', sub: `Hold ${K.throttleDown}` };
        if (speed < 8 && !full) return { text: 'Full throttle for takeoff', sub: spec.hovers ? straight : self.repairing && me.health < 1 ? `Repairing first, or hold ${K.throttleUp} to go now` : `Hold ${K.throttleUp}` };
        return speed < rotateSpeed(spec) ? { text: `Raise the nose at ${kmh(rotateSpeed(spec))} km/h` } : { text: 'Raise the nose', colour: YELLOW };
      }
    }
    if (this.departing) return me.gear === 1 && me.vel.y > 1 ? { text: `Raise the gear with ${K.gear}` } : null;
    if (me.gear > 0 && speed > 165) return { text: 'Slowing down for the gear', sub: `Raise it again with ${K.gear}`, colour: YELLOW };
    if (spec.hovers && me.gear > 0 && way?.approach.kind === 'carrier' && way.guide.left < 1500) return { text: `Press ${name('vtol')} to hover, then set down on the deck`, colour: YELLOW };
    if (!spec.hovers && !spec.heavy && me.gear > 0 && way?.approach.kind === 'carrier' && !me.hook && way.guide.left > 0) return { text: `Lower the hook with ${K.hook}`, colour: YELLOW };
    if (me.gear === 0 && way && way.guide.left > 600 && way.guide.left < 5500 && way.guide.high < 500 && (me.health < 0.5 || self.ammo.every((n) => n === 0))) return { text: `Land to repair and rearm. Lower the gear with ${K.gear}` };
    return null;
  }

  draw(hud: Hud, me: JetSnap, self: SelfState, type: JetId, team: Team, stage: Stage, ctl: Controls, terrain: Terrain, u: number, W: number, H: number, busy: boolean): void {
    if (ctl.rotor) {
      const floor = Math.max(0, footing(me.pos)?.height ?? terrain.surface(me.pos.x, me.pos.z)), high = me.pos.y - handling(type).stand - floor, s = busy || hud.telling ? null : this.rotorStep(me, self, ctl, team, high); this.way = null; this.arriving = false; this.departing = this.wasDown = true;
      if (s) { const top = H * (W < H ? 0.3 : 0.27); hud.text(s.text, W / 2, top, 22 * u, s.colour ?? INK, 'center', FONT, 700); (s.sub?.split('. ') ?? []).forEach((line, i) => hud.text(line, W / 2, top + (25 + i * 20) * u, 15 * u, INK, 'center')); }
      if (s?.to) hud.arrow(stage, me.pos, s.to, W, H, Math.min(W, H) * 0.3, GREEN, 12 * u);
      if (handling(type).retracts) hud.text(me.gear > 0 && me.gear < 1 ? 'Gear moving' : me.gear ? 'Gear down' : 'Gear up', barAt(W, u) - 14 * u, H * 0.5 + (BAR + 15) * u, 13 * u, me.gear > 0 && me.gear < 1 ? YELLOW : me.gear ? GREEN : DIM, 'right');
      return;
    }
    this.follow(me); const flying = me.mode === MODE.air, way = flying ? pickApproach(team, me.pos, me.vel, JETS[type].heavy) : null, landing = flying && me.gear > 0 && !this.departing;
    this.way = landing ? way : null;
    const s = busy ? null : this.step(me, self, type, way, ctl);
    const top = ctl.helmet && W > H ? tapeAt(H, u, false) + 34 * u : ctl.view === 'cockpit' ? H * 0.1 : H * 0.34; // In the cockpit, above the head-up display instead of over it, or under the compass on the visor
    if (s) { hud.text(s.text, W / 2, top, 22 * u, s.colour ?? INK, 'center', FONT, 700); if (s.sub) hud.text(s.sub, W / 2, top + 25 * u, 15 * u, INK, 'center'); }

    // Levers, beside the speed
    const lx = barAt(W, u) - 14 * u, y = H * 0.5 + (BAR + 15) * u, moving = me.gear > 0 && me.gear < 1;
    hud.text(moving ? 'Gear moving' : me.gear ? 'Gear down' : 'Gear up', lx, y, 13 * u, moving ? YELLOW : me.gear ? GREEN : DIM, 'right');
    if (me.hook || ctl.hook) hud.text('Hook down', lx, y + 19 * u, 13 * u, GREEN, 'right');
    if (JETS[type].hovers && (me.vtol > 0 || ctl.hover)) { const turning = me.vtol > 0 && me.vtol < 1, rotors = JETS[type].tiltrotor, nozzle = rotors ? 'Rotors' : JETS[type].sideNozzles ? 'Nozzles' : 'Nozzle'; hud.text(turning ? `${nozzle} ${rotors ? 'tilting' : 'moving'}` : me.vtol ? `${nozzle} ${rotors ? 'up' : 'down'}` : 'Hover on', lx, y + 19 * u, 13 * u, turning ? YELLOW : GREEN, 'right'); this.hovering.draw(hud, me, terrain, stage, u, W - lx, H, ctl.view === 'chase'); return; }
    if (!landing) return;

    // Where the jet is really going; the nose points higher than that on the way in.
    const path = stage.project(add(me.pos, scale(norm(me.vel), 1400)));
    if (path.front) { const r = 7 * u; hud.circle(path.x, path.y, r, GREEN, 2); hud.line([[path.x - r * 2.4, path.y], [path.x - r, path.y]], GREEN, 2); hud.line([[path.x + r, path.y], [path.x + r * 2.4, path.y]], GREEN, 2); hud.line([[path.x, path.y - r], [path.x, path.y - r * 1.9]], GREEN, 2); }
    if (way && way.guide.left > 0) this.wayIn(hud, way.approach, way.guide, len(me.vel), approachSpeed(JETS[type]), stage, u, besideBar(W, u), H);
    else if (!way) this.nearest(hud, me.pos, team, stage, u, W, H);
  }

  private wayIn(hud: Hud, a: Approach, g: Guide, speed: number, want: number, stage: Stage, u: number, x: number, H: number): void {
    const q = qAxis(v3(0, 1, 0), a.heading), corner = (left: number, x: number, y: number) => stage.project(add(glidePoint(a, left), rotate(q, v3(x, y, 0))));
    // Gates along the glide path, closest first.
    for (let i = 1, left = Math.floor((g.left - 60) / 300) * 300; i <= 5 && left >= 300; i++, left -= 300) {
      const w = 16 + left * 0.012, h = w * 0.55, pts = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => corner(left, x, y)); if (pts.some((p) => !p.front)) continue;
      hud.line(pts.map((p) => [p.x, p.y]), `rgba(125,240,160,${0.95 - i * 0.14})`, 1.8, true);
    }
    // In a rough sea the mark goes up and down with the deck, while the gates and the light stay where they are.
    const moved = a.kind === 'carrier' && SEA.rough > 0.1 ? (footing(a.aim)?.height ?? DECK_HEIGHT) - DECK_HEIGHT : null, aim = stage.project(add(a.aim, v3(0, moved ?? 0, 0))); if (aim.front) { const r = 6 * u; hud.line([[aim.x - r, aim.y], [aim.x, aim.y - r], [aim.x + r, aim.y], [aim.x, aim.y + r]], GREEN, 2, true); }

    // Landing light: amber ball against the green row, and a line for left and right.
    const y = H * 0.5 + 4 * u, R = 34 * u, v = clamp(g.highAngle / 0.03, -1, 1), h = clamp(g.acrossAngle / 0.06, -1, 1), { path, pace } = approachAdvice(g, speed, want), low = path === 'low';
    hud.line([[x - R * 1.35, y], [x - R * 0.45, y]], GREEN, 4); hud.line([[x + R * 0.45, y], [x + R * 1.35, y]], GREEN, 4); hud.circle(x, y - v * R, 6 * u, low ? RED : YELLOW, 5 * u);
    hud.line([[x - h * R * 1.35, y + R * 1.25], [x - h * R * 1.35, y + R * 1.6]], Math.abs(h) > 0.35 ? YELLOW : GREEN, 3); hud.line([[x, y + R * 1.32], [x, y + R * 1.52]], DIM, 1.5);
    hud.text(TIPS[path], x, y + R * 2.05, 14 * u, path === 'on' ? GREEN : low ? RED : YELLOW, 'center');
    const fast = pace === 'fast', slow = pace === 'slow';
    hud.text(fast ? `Slow to ${kmh(want)}` : slow ? 'Too slow' : 'Good speed', x, y + R * 2.05 + 19 * u, 14 * u, fast ? YELLOW : slow ? RED : GREEN, 'center');
    if (moved !== null) hud.text(`Deck ${moved < 0 ? '−' : '+'}${Math.abs(moved).toFixed(1)} m`, x, y - R * 1.7 - 19 * u, 14 * u, Math.abs(moved) > 1 ? YELLOW : INK, 'center', NUM);
    hud.text(g.left > 1000 ? `${(g.left / 1000).toFixed(1)} km` : `${Math.round(g.left / 10) * 10} m`, x, y - R * 1.7, 14 * u, INK, 'center', NUM);
  }
  /** Gear down but not lined up: point at the start of the closest way in. */
  private nearest(hud: Hud, from: Vec3, team: Team, stage: Stage, u: number, W: number, H: number): void {
    let best = Infinity, at: Vec3 | null = null; for (const a of APPROACHES) { if (a.team !== team) continue; const p = glidePoint(a, 1800), d = Math.hypot(p.x - from.x, p.z - from.z); if (d < best) { best = d; at = p; } }
    if (!at) return; const p = stage.project(at), r = 9 * u;
    if (p.front && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) { hud.circle(p.x, p.y, r, GREEN, 2); hud.text(`Start of approach, ${(best / 1000).toFixed(1)} km`, p.x, p.y - r - 12 * u, 13 * u, GREEN, 'center'); }
    else hud.arrow(stage, from, at, W, H, Math.min(W, H) * 0.3, GREEN, 12 * u);
  }
}
