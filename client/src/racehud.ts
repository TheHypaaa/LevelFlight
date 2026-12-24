/** What a pilot needs to know in a race: place, lap, time, who is close, the next gate, and how to get back inside the limits. */
import { type Course, RACE, type RaceSnap, type RacerSnap, type RosterEntry, type Vec3, beside, courseAt, dist, dot, gateAt, gatesIn, lapOf, len, locate, standings, v3 } from '@levelflight/shared';
import type { Hud } from './hud.ts';
import { DIM, FONT, GREEN, INK, NUM, RED, YELLOW } from './look.ts';
import type { Frame } from './session.ts';
import type { Stage } from './view/stage.ts';

/** 83.42 becomes 1:23.4 */
export const lapTime = (t: number): string => { const n = Math.floor(t * 10 + 1e-6) / 10; return `${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, '0')}`; };
export const nth = (n: number): string => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

/** The strip along the top, clear of anything from `edge` on. */
export function raceTop(h: Hud, f: Frame, course: Course, myId: number, roster: Map<number, RosterEntry>, edge: number, W: number, u: number): void {
  const q = f.snap.race!, order = standings(q.racers), at = order.findIndex((r) => r.id === myId), mine = order[at]; if (!mine) return;
  const w = 388 * u, hh = 40 * u, y = 12 * u, m = Math.min(W / 2, edge - w / 2 - 8), x = m - w / 2, mid = y + hh / 2 + 1, clock = mine.finish || Math.max(0, q.clock); h.glass(x, y, w, hh);
  h.pill(x + 4 * u, y + 4 * u, 88 * u, hh - 8 * u, at === 0 ? YELLOW : 'rgba(255,255,255,0.2)'); const dark = at === 0 ? '#1a1e21' : INK, c = h.c; c.font = `700 ${20 * u}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = dark; c.fillText(nth(at + 1), x + 34 * u, mid); c.font = `550 ${12 * u}px ${FONT}`; c.fillText(`of ${order.length}`, x + 70 * u, mid + u);
  h.text(lapTime(clock), m, mid, 21 * u, mine.finish ? GREEN : INK, 'center', NUM, 700); h.text(mine.finish ? 'Finished' : `Lap ${lapOf(course, Math.max(1, mine.passed))} of ${course.spec.laps}`, x + w - 18 * u, mid, 15 * u, INK, 'right', FONT, 650);
  if (q.clock < 0 || f.snap.phase === 'ended') return;
  // The pilots just ahead and just behind, in seconds.
  const gap = (a: RacerSnap, b: RacerSnap) => { if (a.finish && b.finish) return b.finish - a.finish; const j = f.snap.jets.find((o) => o.id === b.id); return Math.max(0, a.s - b.s) / Math.max(150, j ? len(j.vel) : 250); };
  const ahead = order[at - 1], behind = order[at + 1], name = (r: RacerSnap) => roster.get(r.id)?.name ?? ''; const y2 = y + hh + 14 * u;
  if (ahead) h.text(`${name(ahead)}  +${gap(ahead, mine).toFixed(1)}`, m - 12 * u, y2, 14 * u, INK, 'right', FONT, 600); if (behind) h.text(`${name(behind)}  −${gap(mine, behind).toFixed(1)}`, m + 12 * u, y2, 14 * u, DIM, 'left', FONT, 500);
  // Everybody else will be cut off when the time runs out.
  if (f.snap.timeLeft < RACE.chase && !mine.finish) h.text(`Race ends in ${Math.ceil(f.snap.timeLeft)}`, m, y2 + 22 * u, 14 * u, f.snap.timeLeft < 12 ? RED : YELLOW, 'center', FONT, 650);
}

/** Marks in the view. Returns the warning to show, if there is one. */
export function raceMarks(h: Hud, f: Frame, course: Course, stage: Stage, u: number, W: number, H: number): string {
  const q = f.snap.race!, me = f.me!, mine = q.racers.find((r) => r.id === me.id); if (!mine) return '';
  if (q.clock < 0) { countdown(h, q, u, W, H); return ''; } if (mine.finish || mine.passed >= gatesIn(course)) return '';
  const at = locate(course, me.pos, mine.s), next = gateAt(course, mine.passed), g = courseAt(course, next), mark = beside(course, next, 0, Math.min(g.low + 75, g.top - 25)), d = next - at.s, p = stage.project(mark), last = mine.passed === gatesIn(course) - 1;
  if (d > 60) {
    if (p.front && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) { const k = 7 * u; h.line([[p.x, p.y - k], [p.x + k, p.y], [p.x, p.y + k], [p.x - k, p.y]], YELLOW, 2.4, true); h.text(last ? 'Finish' : `${Math.round(d / 10) * 10} m`, p.x, p.y - 18 * u, 13 * u, YELLOW, 'center', last ? FONT : NUM, 650); }
    else h.arrow(stage, me.pos, mark, W, H, Math.min(W, H) * 0.3, YELLOW, 15 * u);
  }
  const over = Math.max(at.wide, at.high) > 0; if (over) {
    const down = at.high > at.wide, go = down ? v3(me.pos.x, g.top - 60, me.pos.z) : courseAt(course, at.s + 260), left = RACE.grace - mine.out;
    if (!down) h.arrow(stage, me.pos, v3(go.x, me.pos.y, (go as { z: number }).z), W, H, 120 * u, RED, 16 * u); else h.line([[W / 2 - 18 * u, H * 0.6], [W / 2, H * 0.6 + 16 * u], [W / 2 + 18 * u, H * 0.6]], RED, 5);
    h.text(left > 0 ? `Missiles in ${Math.max(0.1, left).toFixed(1)}` : 'The batteries are firing', W / 2, H * 0.68 + 28 * u, 16 * u, INK, 'center', FONT, 600); return down ? 'Too high. Get down' : 'Off the course. Turn back';
  }
  const c = courseAt(course, at.s); if (dot(me.vel, v3(c.tx, 0, c.tz)) < -40) return 'Wrong way. Turn around';
  return '';
}
function countdown(h: Hud, q: RaceSnap, u: number, W: number, H: number): void {
  if (q.held) { h.text('Waiting for everybody to be ready', W / 2, H * 0.36, 20 * u, INK, 'center', FONT, 650); return; }
  const n = Math.ceil(-q.clock); if (n > 3) return; const t = 1 - (-q.clock - (n - 1)); h.text(String(n), W / 2, H * 0.36, (74 - 22 * t) * u, n === 1 ? YELLOW : INK, 'center', NUM, 750);
}
/** Where the course runs on the round map, with its launchers. `to` turns a place into canvas units. */
export function raceMap(h: Hud, course: Course, q: RaceSnap, myId: number, to: (p: { x: number; z: number }) => [number, number], u: number): void {
  const c = h.c, line = () => { c.beginPath(); course.points.forEach((p, i) => { if (i % 4) return; const [x, y] = to(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath(); }; c.lineJoin = 'round'; line(); c.strokeStyle = 'rgba(8,14,20,0.6)'; c.lineWidth = 6 * u; c.stroke(); line(); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 2.6 * u; c.stroke();
  for (const b of course.batteries) { const [x, y] = to(b.pos); c.fillStyle = RED; c.fillRect(x - 2.2 * u, y - 2.2 * u, 4.4 * u, 4.4 * u); }
  const mine = q.racers.find((r) => r.id === myId); if (mine && !mine.finish) { const [x, y] = to(courseAt(course, gateAt(course, mine.passed))); c.beginPath(); c.arc(x, y, 4.2 * u, 0, 7); c.fillStyle = YELLOW; c.fill(); }
}
/** Name and place over the other jets. */
export function raceNames(h: Hud, f: Frame, stage: Stage, roster: Map<number, RosterEntry>, u: number, W: number, H: number): void {
  const me = f.me!, order = standings(f.snap.race!.racers);
  for (const j of f.snap.jets) {
    const r = roster.get(j.id); if (!r || !j.alive || j.id === me.id) continue; const d = dist(j.pos, me.pos), p = stage.project({ x: j.pos.x, y: j.pos.y + 9, z: j.pos.z } as Vec3); if (d > 3200 || !p.front || p.x < 0 || p.x > W || p.y < 0 || p.y > H) continue;
    const y = p.y - 12 * u, s = 5 * u; h.line([[p.x - s, y - s], [p.x, y], [p.x + s, y - s]], r.bot ? INK : GREEN, 2); if (d < 1500) h.text(`${order.findIndex((o) => o.id === j.id) + 1}  ${r.name}`, p.x, y - 15 * u, 12 * u, r.bot ? INK : GREEN, 'center', FONT, 600);
  }
}
