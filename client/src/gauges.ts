/** The thin lines around the jet while flying: speed on the left, fuel on the right, the nose and the aim circle between them, and warnings above. */
import { type JetSpec, type MissileSpec, bestTurnBand, bestTurnSpeed, clamp } from '@levelflight/shared';
import type { Hud } from './hud.ts';
import { AIM, DIM, FONT, INK, LINE, NUM, ORANGE, RED, YELLOW } from './look.ts';

/** Half the height of the two bars, before scaling. */
export const BAR = 112;
/** Where the left bar stands. */
export const barAt = (W: number, u: number): number => Math.max(W * 0.5 - Math.min(W * 0.25, 280 * u), 104 * u);
/** Where the right bar stands: as far out as the left one, but clear of the touch buttons on a phone held sideways. */
export const fuelAt = (W: number, u: number, buttons: boolean): number => Math.min(W - barAt(W, u), buttons ? Math.max(W - 268, W * 0.5 + 110) : W);
/** Middle of the instruments that show up beside the left bar when they are needed. */
export const besideBar = (W: number, u: number): number => barAt(W, u) - 58 * u;

/** A small filled triangle that points left (-1) or right (1) at x. */
function pointer(h: Hud, x: number, y: number, way: -1 | 1, size: number, colour: string): void {
  const c = h.c; c.beginPath(); c.moveTo(x, y); c.lineTo(x - way * size * 1.25, y - size * 0.75); c.lineTo(x - way * size * 1.25, y + size * 0.75); c.closePath(); c.strokeStyle = 'rgba(8,14,20,0.5)'; c.lineWidth = 2.5; c.stroke(); c.fillStyle = colour; c.fill();
}

/** Speed, with a block where the jet turns best and a small mark at the base speed. All of it turns yellow at the best speed. */
export function speedBar(h: Hud, spec: JetSpec, speed: number, density: number, base: number, x: number, cy: number, u: number): void {
  const half = BAR * u, bottom = cy + half, least = spec.stallSpeed * 0.8, most = Math.max(spec.topSpeed, bestTurnSpeed(spec, density) * 1.2) * 1.08, at = (v: number) => bottom - half * 2 * clamp((v - least) / (most - least), 0, 1);
  const [slow, fast] = bestTurnBand(spec, density), best = speed > slow && speed < fast, y0 = at(fast), y1 = at(slow);
  h.line([[x, bottom], [x, cy - half]], LINE, 1.6); for (const k of [-0.6, 0.6]) h.line([[x - 5 * u, cy + half * k], [x, cy + half * k]], LINE, 1.6);
  h.pill(x - 6 * u, y0 - 1, 7 * u, y1 - y0 + 2, 'rgba(8,14,20,0.45)', 2); h.pill(x - 5 * u, y0, 5.5 * u, y1 - y0, best ? YELLOW : LINE, 1.5);
  pointer(h, x + 5 * u, at(base), -1, 4 * u, LINE); pointer(h, x + 4 * u, at(speed), -1, 8.5 * u, best ? YELLOW : LINE);
}

/** Speed, height, how fast the jet turns and how fast it could at this speed, in degrees a second. */
export function readings(h: Hud, r: { speed: number; high: number; /** Over the ground, when close to it. */ above: number | null; turn: number | null; most: number; slow: boolean }, x: number, cy: number, u: number): void {
  const size = 15 * u, step = 20.5 * u; let y = cy + (BAR + 15) * u;
  const row = (n: string, unit: string, colour = LINE) => { const w = h.text(n, x - 3 * u, y, size, colour, 'left', NUM, 650); const end = x + w + (unit === '°/s' ? 0 : 2 * u); h.text(unit, end, y + 0.5 * u, unit === '°/s' ? size : size * 0.78, colour, 'left', FONT, 600); y += step; return end; };
  row(String(Math.round(r.speed * 3.6)), 'km/h', r.slow ? RED : LINE);
  const end = row(String(Math.round(r.high)), 'm'); if (r.above !== null) h.text(`${Math.round(r.above)} above ground`, end + 17 * u, y - step + 0.5 * u, size * 0.78, r.above < 90 ? YELLOW : DIM);
  if (r.turn !== null) { row(r.turn.toFixed(1), '°/s'); row(r.most.toFixed(1), '°/s'); }
}

/** What is left to burn, from the bottom up: the afterburner reserve, or the tank where fuel counts. */
export function fuelBar(h: Hud, left: number, low: number, spent: boolean, x: number, cy: number, u: number, name = 'Fuel'): void {
  const half = BAR * u, bottom = cy + half, y = bottom - half * 2 * clamp(left, 0, 1), col = spent ? RED : left < low ? ORANGE : LINE;
  h.line([[x, bottom], [x, cy - half]], col, 1.6); if (bottom - y > 1) { h.pill(x - 1, y - 1, 6.5 * u + 2, bottom - y + 2, 'rgba(8,14,20,0.45)', 2); h.pill(x, y, 6.5 * u, bottom - y, col, 1.5); }
  pointer(h, x - 4 * u, y, 1, 8.5 * u, col); const w = h.text(name, x + 4 * u, cy + (BAR + 16) * u, 11.5 * u, col, 'right', FONT, 600); h.text(`${Math.round(left * 100)}%`, x - w - 1 * u, cy + (BAR + 15) * u, 15 * u, col, 'right', NUM, 650);
}

/** How hot the gun is, under the jet. Hidden while it is cold. */
export function heatBar(h: Hud, heat: number, jammed: boolean, x: number, y: number, u: number): void {
  if (heat < 0.02 && !jammed) return; const w = 118 * u; h.line([[x - w, y + 6 * u], [x - w, y], [x + w, y], [x + w, y + 6 * u]], LINE, 1.6); h.pill(x - w * heat, y - 5 * u, w * 2 * heat, 3.5 * u, jammed || heat > 0.75 ? RED : ORANGE, 1.5);
  if (jammed) h.text('Gun too hot', x, y + 19 * u, 15 * u, RED, 'center', FONT, 700);
}

/** Where the nose and the gun point, and around it how far to the side the chosen missile can see: dashed while it looks, solid once it has something. */
export function noseMark(h: Hud, x: number, y: number, missile: (MissileSpec & { cone: number }) | null, ready: boolean, lock: number, u: number): void {
  h.circle(x, y, 13 * u, LINE, 2.2); h.circle(x, y, 1.1 * u, LINE, 1.8); if (!missile) return;
  const c = h.c, r = missile.cone * 2.5 * u; c.save(); c.globalAlpha = ready ? 0.95 : 0.4; if (lock <= 0) c.setLineDash([7 * u, 5 * u]); h.circle(x, y, r, LINE, 1.4); c.restore();
}

/** The circle the pilot moves. Chevrons lead to it from the nose while the jet is still coming round. */
export function aimMark(h: Hud, x: number, y: number, nose: { x: number; y: number; front: boolean }, u: number): void {
  h.circle(x, y, 18 * u, AIM, 2.4); const dx = x - nose.x, dy = y - nose.y, d = Math.hypot(dx, dy); if (!nose.front || d < 95 * u) return;
  const a = Math.atan2(dy, dx), c = h.c, from = 24 * u, room = d - from - 30 * u;
  [0.5, 0.75, 1].forEach((k, i) => { const s = (6 + i * 2.2) * u, at = from + room * k; c.save(); c.translate(nose.x + Math.cos(a) * at, nose.y + Math.sin(a) * at); c.rotate(a); c.globalAlpha = 0.45 + i * 0.25; h.line([[-s * 0.55, -s], [0, 0], [-s * 0.55, s]], AIM, 2.6); c.restore(); });
}

/** A line of warning on a band that fades out to both sides. */
export function banner(h: Hud, s: string, x: number, y: number, size: number, rgb: string, u: number): void {
  const c = h.c; c.font = `750 ${size}px ${FONT}`; const w = Math.max(320 * u, c.measureText(s).width + 90 * u), g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.22, `rgba(${rgb},0.78)`); g.addColorStop(0.78, `rgba(${rgb},0.78)`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - w / 2, y - size * 0.72, w, size * 1.44); h.text(s, x, y + size * 0.04, size, INK, 'center', FONT, 750);
}

/** Side views of what hangs under the wings, and the burst of a flare, drawn around x, y and `w` wide. */
export function storeIcon(h: Hud, kind: MissileSpec['key'] | 'flare', x: number, y: number, w: number, colour: string): void {
  const c = h.c, k = w / 60; c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = c.strokeStyle = colour; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath();
  /** A body from tail to tip with fins at places along it, each [middle, length, height]. */
  const body = (r: number, x0: number, x1: number, tip: number, fins: [number, number, number][]) => { c.moveTo(x0, -r); c.lineTo(x1, -r); c.quadraticCurveTo(x1 + tip * 0.6, -r, x1 + tip, 0); c.quadraticCurveTo(x1 + tip * 0.6, r, x1, r); c.lineTo(x0, r); c.closePath(); for (const [m, l, t] of fins) for (const s of [-1, 1]) { c.moveTo(m - l / 2, s * (r + 1)); c.lineTo(m - l / 2, s * (r + t)); c.lineTo(m, s * (r + t)); c.lineTo(m + l / 2, s * (r + 1)); c.closePath(); } };
  if (kind === 'flare') { for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2, r0 = 5.5, r1 = i % 2 ? 11 : 15; c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); } c.stroke(); c.beginPath(); c.arc(0, 0, 3, 0, 7); }
  else if (kind === 'heat') body(2.4, -26, 20, 6, [[-21, 10, 6], [12, 6, 4.5]]); else if (kind === 'radar') body(2.8, -29, 18, 11, [[-24, 8, 5], [-3, 12, 6]]); else if (kind === 'antiship') body(4.6, -26, 17, 9, [[-21, 9, 5], [2, 12, 7]]);
  else if (kind === 'torpedo') body(4, -22, 18, 7, [[-19, 7, 4]]); else if (kind === 'agm') body(4.2, -23, 15, 8, [[-10, 20, 5]]); else if (kind === 'bomb') { c.ellipse(3, 0, 21, 6.5, 0, 0, 7); for (const s of [-1, 1]) { c.moveTo(-24, s * 8); c.lineTo(-15, s * 8); c.lineTo(-8, s * 4); c.lineTo(-16, 0); c.lineTo(-24, 0); c.closePath(); } }
  else for (const y of [-7, 0, 7]) { c.rect(-20 + Math.abs(y) * -0.6, y - 1.5, 34, 3); c.moveTo(14 - Math.abs(y) * 0.6, y - 1.5); c.lineTo(21 - Math.abs(y) * 0.6, y); c.lineTo(14 - Math.abs(y) * 0.6, y + 1.5); c.closePath(); }
  c.fill(); c.restore();
}

/** A jet from above for the team lists, crossed out while it is down. */
export function jetPip(h: Hud, x: number, y: number, size: number, colour: string, up: boolean): void {
  const c = h.c, s = size; if (!up) { h.line([[x - s * 0.55, y - s * 0.7], [x + s * 0.55, y + s * 0.7]], colour, 1.8); h.line([[x + s * 0.55, y - s * 0.7], [x - s * 0.55, y + s * 0.7]], colour, 1.8); return; }
  c.beginPath(); for (const [i, [px, py]] of [[0, -1], [0.17, -0.45], [0.2, -0.15], [0.8, 0.35], [0.8, 0.55], [0.2, 0.42], [0.42, 0.85], [0, 0.72]].entries()) (i ? c.lineTo(x + px * s, y + py * s) : c.moveTo(x, y - s)); for (const [px, py] of [[0.42, 0.85], [0.2, 0.42], [0.8, 0.55], [0.8, 0.35], [0.2, -0.15], [0.17, -0.45]]) c.lineTo(x - px * s, y + py * s); c.closePath();
  c.strokeStyle = 'rgba(8,14,20,0.5)'; c.lineWidth = 2; c.stroke(); c.fillStyle = colour; c.fill();
}
