/** What a pilot needs to know in a mission: the objective, the jets and time, the ace being fought and what has to be protected. */
import { type MissionSnap, clamp } from '@levelflight/shared';
import type { Hud } from './hud.ts';
import { DIM, FONT, FRIEND, INK, NUM, RED, YELLOW } from './look.ts';

/** Seconds of showing on radar until the launchers of a canyon fire. */
const GRACE = 3;
/** The objective at the top, clear of anything from `edge` on. A phone held upright has it below the map. Returns where it ends. */
export function missionTop(h: Hud, m: MissionSnap, edge: number, W: number, H: number, scale: number, now: number): number {
  const u = Math.max(scale, 0.88), upright = W < 560 && H > W, w = upright ? W - 104 : Math.min(480 * scale, W - 24), x = upright ? 14 : Math.min(W / 2, edge - w / 2 - 8) - w / 2, y = upright ? 216 : 12 * scale, hh = 54 * u, pad = 20 * u, over = m.state !== 'flying'; h.glass(x, y, w, hh, 24 * u);
  const count = over || !m.count ? '' : m.count[1] === 100 ? `${m.count[0]}%` : `${m.count[0]}/${m.count[1]}`, clock = `${Math.floor(m.time / 60)}:${String(Math.floor(m.time % 60)).padStart(2, '0')}`, left = m.jets === 1 ? 'Last jet' : `${m.jets} jets`;
  const fit = (s: string, size: number, weight: number, room: number) => { h.c.font = `${weight} ${size}px ${FONT}`; return Math.min(size, (size * room) / h.c.measureText(s).width); };
  const hint = m.state === 'lost' ? m.why : over ? '' : m.hint, goal = m.state === 'won' ? 'Mission complete' : m.state === 'lost' ? 'Mission failed' : m.goal; h.text(goal, x + pad, y + (hint ? 19 : 28) * u, fit(goal, 17 * u, 680, w - pad * 2 - (count ? 62 * u : 0)), m.state === 'lost' ? RED : over ? YELLOW : INK, 'left', FONT, 680); if (count) h.text(count, x + w - pad, y + 19 * u, 17 * u, YELLOW, 'right', NUM, 700);
  const side = h.text(clock, x + w - pad, y + 38 * u, 13 * u, INK, 'right', NUM, 600) + 10 * u; h.text(left, x + w - pad - side, y + 38 * u, 12.5 * u, m.jets === 1 ? RED : INK, 'right', FONT, 600);
  const small = hint ? fit(hint, 12.5 * u, 500, w - pad * 2 - side - 62 * u) : 0; if (small > 8.5) h.text(hint, x + pad, y + 38 * u, small, DIM);
  // The ace on the right, whoever needs help on the left, each with what is left of them.
  const bars = [...(m.ward && !over ? [{ ...m.ward, col: FRIEND }] : []), ...(m.boss && !over ? [{ ...m.boss, col: RED }] : [])], bw = bars.length > 1 ? (w - 8 * u) / 2 : Math.min(w, 320 * u); h.follow(m, now);
  bars.forEach((b, i) => {
    const bx = bars.length > 1 ? x + i * (bw + 8 * u) : x + (w - bw) / 2, by = y + hh + 7 * u, bh = 30 * u, mid = by + bh / 2 + 1, hit = b.col === FRIEND && now - h.wardHitAt < 0.6; h.glass(bx, by, bw, bh);
    const name = h.text(b.name, bx + 16 * u, mid, 13.5 * u, hit ? RED : b.col, 'left', FONT, 680), pct = 46 * u; h.bar(bx + 26 * u + name, mid - 3 * u, Math.max(20 * u, bw - 40 * u - name - pct), 6 * u, b.health, hit ? RED : b.col); h.text(`${Math.ceil(b.health * 100)}%`, bx + bw - 14 * u, mid, 13 * u, b.health < 0.3 && b.col === FRIEND ? RED : INK, 'right', NUM, 650);
  });
  return y + hh + (bars.length ? 37 * u : 0);
}
/** Over the canyon's edge, launchers can see the jet. Returns the warning to show. */
export function missionAlarm(h: Hud, m: MissionSnap, u: number, W: number, H: number): string {
  if (!m.course || m.alarm < 0.12 || m.state !== 'flying') return ''; h.line([[W / 2 - 18 * u, H * 0.6], [W / 2, H * 0.6 + 16 * u], [W / 2 + 18 * u, H * 0.6]], RED, 5);
  h.text(`Missiles in ${Math.max(0.1, clamp(1 - m.alarm, 0, 1) * GRACE).toFixed(1)}`, W / 2, H * 0.68 + 28 * u, 16 * u, INK, 'center', FONT, 600); return 'They see you on radar. Get down';
}
