/** What a pilot sees over the view while they are out on the enemy's deck: sights, magazine, health, the targets and the way back. */
import { type BoardingSnap, type OnFoot, clamp, dist, v3 } from '@levelflight/shared';
import { label, say } from './bindings.ts';
import type { Controls } from './controls.ts';
import type { Hud } from './hud.ts';
import { DIM, FONT, FRIEND, INK, NUM, RED, YELLOW } from './look.ts';
import type { Stage } from './view/stage.ts';

const metres = (d: number): string => `${Math.round(d)} m`;

export function footHud(hud: Hud, b: BoardingSnap, me: OnFoot, stage: Stage, ctl: Controls, hit: { at: number; killed: number }, now: number, u: number, W: number, H: number): void {
  const touch = ctl.method === 'touch', x = W / 2, y = H / 2, tall = W < H;
  // Crosshair, which opens with movement and gives way to the red dot of the sight.
  if (me.aim < 0.75) { hud.c.globalAlpha = 1 - me.aim; const g = (7 + me.speed * 2.2 + (me.air ? 12 : 0)) * u, l = 8 * u; if (!me.sprinting) { for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hud.line([[x + a * g, y + c * g], [x + a * (g + l), y + c * (g + l)]], INK, 2); hud.pill(x - 1.2, y - 1.2, 2.4, 2.4, INK); } hud.c.globalAlpha = 1; }
  else if (me.reload === 0) { const c = hud.c, r = 3.2 * u, glow = c.createRadialGradient(x, y, 0, x, y, r * 3.4); glow.addColorStop(0, 'rgba(255,40,25,0.95)'); glow.addColorStop(0.24, 'rgba(255,40,25,0.9)'); glow.addColorStop(0.36, 'rgba(255,40,25,0.25)'); glow.addColorStop(1, 'rgba(255,40,25,0)'); c.fillStyle = glow; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8); }
  const killed = now - hit.killed < 0.4; if (killed || now - hit.at < 0.16) { const a = 9 * u, k = (killed ? 20 : 15) * u; for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) hud.line([[x + p * a, y + q * a], [x + p * k, y + q * k]], killed ? RED : '#ffffff', killed ? 3 : 2); }

  // Targets, and the aircraft to go back to.
  const left = b.sites.filter((s) => s.state !== 'gone'), marks: { text: string; pos: typeof me.eye; col: string }[] = left.map((s) => ({ text: s.state === 'set' ? `${s.name}, get clear: ${Math.ceil(s.left)}` : s.name, pos: s.state === 'set' ? s.pos : v3(s.pos.x, s.pos.y + 1, s.pos.z), col: s.state === 'set' ? RED : YELLOW }));
  const ramp = v3(me.ramp.x, me.ramp.y + 2.6, me.ramp.z); if (!left.length || dist(me.ramp, me.eye) > 12) marks.push({ text: 'Osprey', pos: ramp, col: left.length ? FRIEND : YELLOW });
  const rim = Math.min(W, H) * 0.36, put: { x: number; y: number }[] = []; for (const m of marks) {
    const p = stage.project(m.pos), d = dist(m.pos, me.eye), k = 6 * u, seen = p.front && p.x > 40 && p.x < W - 40 && p.y > 70 * u && p.y < H - 60 * u; if (!seen) { hud.arrow(stage, me.eye, m.pos, W, H, rim, m.col, 11 * u); continue; }
    let ty = p.y - 34 * u; while (put.some((o) => Math.abs(o.x - p.x) < 120 * u && Math.abs(o.y - ty) < 30 * u)) ty -= 31 * u; put.push({ x: p.x, y: ty }); // One name never covers another
    const near = Math.hypot(p.x - x, p.y - y) < 60 * u; hud.c.globalAlpha = near ? 0.45 : 1; hud.line([[p.x, p.y - k], [p.x + k, p.y], [p.x, p.y + k], [p.x - k, p.y]], m.col, 2, true); hud.text(m.text, p.x, ty, 14 * u, m.col, 'center', FONT, 650); hud.text(metres(d), p.x, ty + 16 * u, 12.5 * u, INK, 'center', NUM, 700); hud.c.globalAlpha = 1;
  }
  // Names of the squad, close by only, so nobody gets shot at by mistake.
  for (const s of b.soldiers) if (s.team === b.team && !s.mine && s.down < 0) { const d = dist(s.pos, me.eye); if (d > 30) continue; const p = stage.project(v3(s.pos.x, s.pos.y + 2.05 - s.crouch * 0.5, s.pos.z)); if (p.front) { hud.c.globalAlpha = clamp(1.3 - d / 30, 0.25, 0.9) * (Math.hypot(p.x - x, p.y - y) < 50 * u ? 0.35 : 1); hud.text(s.name, p.x, p.y, 12 * u, FRIEND, 'center', FONT, 650); hud.c.globalAlpha = 1; } }

  // Magazine on the right and health in the middle, where a jet has its own.
  const low = H - (touch ? 30 : 40 * u), w = Math.min(230 * u, W * 0.3); hud.text('Health', x - w / 2, low - 16 * u, 12.5 * u, DIM, 'left', FONT, 600); hud.text(String(Math.ceil(me.health * 100)), x + w / 2, low - 16 * u, 14 * u, me.health < 0.35 ? RED : INK, 'right', NUM, 700); hud.bar(x - w / 2, low - 4 * u, w, 7 * u, me.health, me.health < 0.35 ? RED : INK);
  const rx = touch ? (tall ? W - 20 : x - w / 2 - 20 * u) : W - 34 * u, ry = touch ? (tall ? H * 0.5 : low - 8 * u) : low - 10 * u; if (me.reload > 0) { hud.text('Reloading', rx, ry - 14 * u, 15 * u, YELLOW, 'right', FONT, 650); hud.bar(rx - 92 * u, ry + 2 * u, 92 * u, 5 * u, me.reload, YELLOW); }
  else { const few = me.mag <= 8; hud.text(String(me.mag), rx, ry - 8 * u, 34 * u, few ? RED : INK, 'right', NUM, 700); if (!touch) hud.text(few ? `${label('reload', ctl.method)} to reload` : 'Rifle', rx, ry + 16 * u, 12.5 * u, few ? YELLOW : DIM, 'right', FONT, 600); }
  const lx = touch ? 18 + hud.inset : 34 * u, ly = touch ? 96 : low - 26 * u; hud.text(`Squad ${me.squad}`, lx, ly, 16 * u, FRIEND, 'left', FONT, 650); hud.text(`Guards ${b.guards}`, lx, ly + 22 * u, 16 * u, RED, 'left', FONT, 650);

  // What the use button does here.
  if (me.use) {
    const what = me.use === 'enter' ? 'get in' : 'set the charge', at = H * 0.66, fits = Math.min(18 * u, W / 18); if (!touch) hud.text(`Hold ${say('use', ctl.method)} to ${what}`, x, at, fits, INK, 'center', FONT, 650);
    if (me.held > 0) hud.bar(x - 80 * u, at + 18 * u, 160 * u, 6 * u, me.held, YELLOW);
  } else if (left.some((s) => s.state === 'set' && dist(s.pos, me.eye) < 9)) hud.text('Get clear', x, H * 0.66, 22 * u, RED, 'center', FONT, 700);
}
