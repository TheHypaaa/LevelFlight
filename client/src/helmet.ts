/**
 * What the pilots of the newest jets see on their visors in the cockpit, instead of on a fixed sight. After the F-35:
 * speed, height and heading stay in view wherever the head turns, and looking ahead there is a head-up display
 * drawn on the world itself, with the horizon, a ladder of climb angles and where the jet is really going.
 */
import { DEG, type JetSnap, type MissileSpec, type Vec3, add, clamp, forward, len, right, scale, up, v3 } from '@levelflight/shared';
import { barAt, fuelAt, noseMark } from './gauges.ts';
import type { Hud } from './hud.ts';
import { FONT, NUM, RED, YELLOW } from './look.ts';
import { visor } from './view/heat.ts';
import type { Stage } from './view/stage.ts';

/** The one colour of the real display. */
const GREEN = '#5cf788';
/** Metres per second at Mach 1, near the ground and in the cold high up. */
const mach = (speed: number, high: number): number => speed / (340 - 0.0039 * clamp(high, 0, 11000));

export interface HelmetView {
  me: JetSnap; stage: Stage; thermal: boolean; slow: boolean;
  /** Height over the ground, when close to it. */
  above: number | null;
  /** The chosen missile and how far to the side it can see. */
  missile: (MissileSpec & { cone: number }) | null; ready: boolean; lock: number;
  /** A message stands over the ladder, which steps back for it. */
  quiet: boolean;
  /** There are buttons in the way on the right. */
  buttons: boolean;
  /** A phone held upright, with buttons where the compass would be. */
  upright: boolean;
  /** Seen through the camera of a drone, with nobody on board. */
  camera: boolean;
  /** The hover help says how fast the jet rises or sinks. */
  hovering: boolean;
}
/** Where on the screen the boxes and the compass are, so that names stay clear of them: [x0, y0, x1, y1]. */
export function helmetPlaces(W: number, H: number, u: number, buttons: boolean, upright: boolean): [number, number, number, number][] {
  const cy = H * 0.5, l = barAt(W, u) - 14 * u, r = fuelAt(W, u, buttons) + 14 * u, y = tapeAt(H, u, upright);
  return [[l - 78 * u, cy - 18 * u, l, cy + 68 * u], [r, cy - 18 * u, r + 78 * u, cy + 52 * u], [W / 2 - 130 * u, y - 26 * u, W / 2 + 130 * u, y + 14 * u]];
}
/** Below the score and inside the visor, or on an upright phone in the free space over the lower buttons. */
export const tapeAt = (H: number, u: number, upright: boolean): number => (upright ? H * 0.75 : H * 0.06 + 74 * u);

export function helmet(h: Hud, v: HelmetView, W: number, H: number, u: number): void {
  const { me, stage } = v, col = GREEN, eye = stage.camera.position, from = v3(eye.x, eye.y, eye.z), at = (d: Vec3) => stage.project(add(from, scale(d, 3000))), c = h.c, cy = H * 0.5, speed = len(me.vel);
  const n = forward(me.rot), pitch = Math.asin(clamp(n.y, -1, 1)), heading = Math.atan2(n.x, n.z), nose = at(n), room = visor(W, H), ahead = nose.front && Math.hypot((nose.x - room.x) / room.rx, (nose.y - room.y) / room.ry) < 0.8;

  if (v.camera) { // A frame says that this is a picture, not a window
    const m = 16 * u, l = 34 * u; for (const [x, y, a, b] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) h.line([[x + a * l, y], [x, y], [x, y + b * l]], col, 1.6);
    h.text('Nose camera', W / 2, room.y + room.ry * 0.93, 12 * u, col, 'center', FONT, 600);
  }
  if (ahead) {
    // The ladder follows the horizon outside, and ends before it reaches the numbers on either side.
    const reach = Math.min(190 * u, W * 0.2), sky = (az: number, el: number) => at(v3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)));
    for (let p = Math.ceil((pitch / DEG - 24) / 5) * 5; p <= pitch / DEG + 24; p += 5) {
      if (Math.abs(p) > 85) continue; const mid = sky(heading, p * DEG), side = sky(heading + 0.5 * DEG, p * DEG); if (!mid.front || !side.front) continue;
      const far = Math.hypot(mid.x - nose.x, mid.y - nose.y) / (190 * u); if (far > 1 && p) continue;
      const a = Math.atan2(side.y - mid.y, side.x - mid.x), cos = Math.cos(a), sin = Math.sin(a), to = (x: number, y = 0): [number, number] => [mid.x + cos * x - sin * y, mid.y + sin * x + cos * y], out = p ? 74 * u : reach, gap = 34 * u, tip = p > 0 ? 8 * u : -8 * u;
      c.save(); c.globalAlpha = (v.quiet ? 0.25 : 1) * (p ? 0.85 * clamp((1 - far) * 4, 0, 1) : 0.95); if (p < 0) c.setLineDash([9 * u, 6 * u]);
      for (const s of [-1, 1]) { h.line([to(s * gap), to(s * out)], col, 1.5); if (p) { h.line([to(s * out), to(s * out, tip)], col, 1.5); const t = to(s * (out + 14 * u)); h.text(String(Math.abs(p)), t[0], t[1], 12.5 * u, col, 'center', NUM, 600); } }
      c.restore();
    }
    if (speed > 20) { // Where the jet is going, which in a hard turn is not where it points
      const p = at(scale(me.vel, 1 / speed)); if (p.front) { const r = 6.5 * u; h.circle(p.x, p.y, r, col, 2); h.line([[p.x - r * 2.6, p.y], [p.x - r, p.y]], col, 2); h.line([[p.x + r, p.y], [p.x + r * 2.6, p.y]], col, 2); h.line([[p.x, p.y - r * 2], [p.x, p.y - r]], col, 2); }
    }
    noseMark(h, nose.x, nose.y, v.missile, v.ready, v.lock, u);
  } else { // Looking elsewhere: a small horizon, so the pilot still knows which way is up
    const x = room.x, y = room.y + room.ry * 0.74, r = 25 * u, bank = Math.atan2(right(me.rot).y, up(me.rot).y), off = clamp(pitch / 1.2, -1, 1) * r * 0.85, half = Math.sqrt(r * r - off * off), cos = Math.cos(bank), sin = Math.sin(bank), to = (a: number, b: number): [number, number] => [x + cos * a - sin * b, y + sin * a + cos * b];
    h.circle(x, y, r, col, 1.4); h.line([to(-half, off), to(half, off)], col, 2.2); h.line([to(0, off), to(0, off + 6 * u)], col, 1.6); h.line([[x - 11 * u, y], [x - 4 * u, y], [x, y + 4 * u], [x + 4 * u, y], [x + 11 * u, y]], col, 1.8);
  }

  // Speed on the left and height on the right, in boxes that never move
  const box = (x: number, side: -1 | 1, big: string, unit: string, colour: string, small: [string, string][]) => {
    const w = 72 * u, half = 14 * u, x0 = side < 0 ? x - w : x; h.line([[x0, cy - half], [x0 + w, cy - half], [x0 + w, cy + half], [x0, cy + half]], colour, 1.6, true); h.text(big, x0 + w - 7 * u, cy + 0.5 * u, 19 * u, colour, 'right', NUM, 650);
    h.text(unit, x0 + (side < 0 ? 0 : w), cy - half - 9 * u, 11 * u, col, side < 0 ? 'left' : 'right', FONT, 600); small.forEach(([s, k], i) => h.text(s, x0 + w - 7 * u, cy + half + (12 + i * 17) * u, 13 * u, k, 'right', NUM, 600));
  };
  const climb = me.vel.y, places = [barAt(W, u) - 14 * u, fuelAt(W, u, v.buttons) + 14 * u];
  box(places[0], -1, String(Math.round(speed * 3.6)), 'km/h', v.slow ? RED : col, [[`M ${mach(speed, me.pos.y).toFixed(2)}`, col], [`${me.g.toFixed(1)} G`, col], ...(v.thermal ? [['Thermal', col] as [string, string]] : [])]);
  box(places[1], 1, String(Math.round(me.pos.y)), 'm', col, [[v.hovering ? '' : `${climb < 0 ? '-' : '+'}${Math.abs(Math.round(climb))} m/s`, col], ...(v.above !== null ? [[`${Math.round(v.above)} AGL`, v.above < 90 ? YELLOW : col] as [string, string]] : [])]);

  // Which way the jet points
  const y = tapeAt(H, u, v.upright), step = 7.6 * u, deg = ((heading / DEG) % 360 + 360) % 360;
  for (let d = Math.ceil((deg - 15) / 5) * 5; d <= deg + 15; d += 5) {
    const x = W / 2 + (d - deg) * step, ten = d % 10 === 0; h.line([[x, y], [x, y + (ten ? 8 : 5) * u]], col, 1.5); if (ten && Math.abs(d - deg) > 2.6) h.text(String(((d + 360) % 360) / 10).padStart(2, '0'), x, y - 9 * u, 13 * u, col, 'center', NUM, 600);
  }
  h.text(String(Math.round(deg) % 360).padStart(3, '0'), W / 2, y - 10 * u, 17 * u, col, 'center', NUM, 700); h.line([[W / 2 - 5 * u, y + 15 * u], [W / 2, y + 9 * u], [W / 2 + 5 * u, y + 15 * u]], col, 1.8);
}
