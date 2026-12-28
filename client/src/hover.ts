/** Help for hovering drawn over the view: the next step, the spot below the jet, and how fast it is sinking or drifting. */
import { CONVERT_SPEED, GEAR_HEIGHT, JETS, MODE, type JetSnap, type Terrain, add, footing, len, scale, v3 } from '@levelflight/shared';
import { HOVER_KEYS, liftKey, say } from './bindings.ts';
import type { Controls } from './controls.ts';
import { DIM, FONT, GREEN, INK, NUM, RED, YELLOW } from './look.ts';
import type { Hud } from './hud.ts';
import type { Stage } from './view/stage.ts';

export interface Step { text: string; sub?: string; colour?: string }
const RING = 7;

export class HoverHelp {
  private landed = false; private wasDown = true; private since = 0;

  /** Words that fit where the up and down control sits. */
  private lift(ctl: Controls, up: boolean): string { return ctl.method === 'touch' ? `Slide ${up ? 'up' : 'down'}` : `Hold ${say(liftKey(up, ctl.method), ctl.method)}`; }

  /** What to do next while the hover is on, or null when the usual advice applies. */
  step(me: JetSnap, ctl: Controls): Step | null {
    const down = me.mode !== MODE.air, side = !!JETS[ctl.jet].sideNozzles, key = say('vtol', ctl.method); if (down && !this.wasDown) this.landed = true; if (!down) this.landed = false; this.wasDown = down;
    if (!ctl.hover) { this.since = 0; return null; } this.since++;
    if (down) return this.landed ? { text: 'Down safely', sub: `${this.lift(ctl, true)} to rise again, or ${side ? 'turn the nozzles back' : 'close the doors'} with ${key}`, colour: GREEN } : me.vtol < 1 ? { text: side ? 'Turning the nozzles down' : 'Opening the lift doors' } : { text: `${this.lift(ctl, true)} to rise` };
    if (me.vtol === 0) return { text: 'Slowing down to hover', sub: `The ${side ? 'nozzles turn' : 'doors open'} below ${Math.round(CONVERT_SPEED * 0.36) * 10} km/h` };
    if (me.vtol < 1) return { text: side ? 'Nozzles turning down' : 'Lift doors open' };
    const on = footing(me.pos), high = on ? me.pos.y - GEAR_HEIGHT - on.height : Infinity;
    if (high < 70 && me.gear < 1 && me.vel.y < 2) return { text: ctl.gear ? 'Gear moving' : `Lower the gear with ${say('gear', ctl.method)}`, colour: YELLOW };
    if (high < 70 && me.vel.y < 2) return { text: `${this.lift(ctl, false)} to set down`, sub: `It slows for the ground by itself${ctl.method === 'mouse' ? '. Aim lower to see the spot' : ''}` };
    return this.since < 900 ? { text: 'Hovering', sub: HOVER_KEYS[ctl.method] } : null;
  }

  /** Ring on the ground below, a line down to it, and an arrow showing where the jet drifts. */
  draw(hud: Hud, me: JetSnap, terrain: Terrain, stage: Stage, u: number, rx: number, H: number, outside: boolean): void {
    if (me.mode !== MODE.air || me.vtol < 0.5) return;
    const on = footing(me.pos), ground = on?.height ?? Math.max(0, terrain.surface(me.pos.x, me.pos.z)), high = me.pos.y - GEAR_HEIGHT - ground, colour = on ? GREEN : YELLOW;
    const vy = me.vel.y, words = Math.abs(vy) < 0.3 ? 'Level' : `${vy > 0 ? 'Up' : 'Down'} ${Math.abs(vy).toFixed(1)} m/s`;
    hud.text(words, rx, H * 0.5 + 30 * u, 15 * u, vy < -3 - high * 0.35 ? RED : Math.abs(vy) < 0.3 ? DIM : INK, 'left', NUM);
    if (!outside || high > 260) return;
    const at = v3(me.pos.x, ground + 0.3, me.pos.z), pts = Array.from({ length: 28 }, (_, i) => stage.project(add(at, v3(Math.sin((i / 14) * Math.PI) * RING, 0, Math.cos((i / 14) * Math.PI) * RING)))), mid = stage.project(at), jet = stage.project(add(me.pos, v3(0, -GEAR_HEIGHT, 0)));
    if (pts.some((p) => !p.front) || !mid.front) return;
    hud.line(pts.map((p) => [p.x, p.y]), colour, 2.4, true); if (jet.front && high > 3) hud.line([[jet.x, jet.y], [mid.x, mid.y]], colour, 1.2);
    const drift = v3(me.vel.x, 0, me.vel.z), v = len(drift); if (v > 0.8) { const tip = stage.project(add(at, scale(drift, Math.min(2, 60 / v)))); if (tip.front) { hud.line([[mid.x, mid.y], [tip.x, tip.y]], INK, 2.4); hud.circle(tip.x, tip.y, 3.5 * u, INK, 2.4); } }
    hud.text(on ? `${Math.max(0, high).toFixed(high < 20 ? 1 : 0)} m` : 'No place to land', mid.x, mid.y + 24 * u, 14 * u, colour, 'center', on ? NUM : FONT);
  }
}
