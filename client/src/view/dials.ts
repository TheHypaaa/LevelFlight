/** The round instruments of the F-16 and Su-27, drawn together on one sheet of 4 by 3 dials. assets/models/fighters/source/cockpit.py places them. */
import { clamp, forward, len, right, up } from '@levelflight/shared';
import type { Flight } from './cockpit.ts';

type Pen = CanvasRenderingContext2D;
/** `east` gives the Su-27's Russian lettering and blue-grey faces. */
export type DialStyle = 'west' | 'east';

const CELL = 256, MID = CELL / 2, TAU = Math.PI * 2;
export const SHEET = { w: CELL * 4, h: CELL * 3 };
const WHITE = '#e9ece6', ORANGE = '#ff8a2a', RED = '#ff4a3a', GREEN = '#5dff9b';

/** A dial with one needle. The scale runs clockwise from angle `a0` to `a1`, in degrees from the top. */
interface Scale { min: number; max: number; a0: number; a1: number; major: number; minor: number; label: (v: number) => string; title: [string, string]; red?: [number, number] }
const angle = (s: Scale, v: number) => ((s.a0 + ((clamp(v, s.min, s.max) - s.min) / (s.max - s.min)) * (s.a1 - s.a0)) * Math.PI) / 180;
const SCALES: Record<'speed' | 'climb' | 'load' | 'rpm' | 'radar' | 'temp', Scale> = {
  speed: { min: 0, max: 2800, a0: 0, a1: 330, major: 400, minor: 100, label: (v) => String(v / 100), title: ['KM/H ×100', 'КМ/Ч ×100'], red: [2500, 2800] },
  climb: { min: -300, max: 300, a0: -240, a1: 60, major: 100, minor: 50, label: (v) => String(Math.abs(v) / 10), title: ['M/S ×10', 'М/С ×10'] },
  load: { min: -4, max: 10, a0: -130, a1: 130, major: 2, minor: 1, label: String, title: ['G', 'nУ'], red: [9, 10] },
  rpm: { min: 0, max: 110, a0: -130, a1: 130, major: 20, minor: 10, label: String, title: ['RPM %', 'ОБ. %'], red: [103, 110] },
  radar: { min: 0, max: 1500, a0: 0, a1: 300, major: 300, minor: 100, label: (v) => String(v / 100), title: ['RADAR ALT', 'РВ'], red: [0, 100] },
  temp: { min: 200, max: 1100, a0: -130, a1: 130, major: 200, minor: 100, label: (v) => String(v / 100), title: ['°C ×100', '°C ×100'], red: [980, 1100] },
};

export class Dials {
  private style: DialStyle; private faces: HTMLCanvasElement;
  constructor(style: DialStyle) { this.style = style; this.faces = document.createElement('canvas'); this.faces.width = SHEET.w; this.faces.height = SHEET.h; }

  /** Everything that never moves. Drawn once, when the fonts are ready. */
  private drawn = false;
  private prepare(): void {
    this.drawn = true; const c = this.faces.getContext('2d')!; c.fillStyle = '#07090a'; c.fillRect(0, 0, SHEET.w, SHEET.h);
    const at = (i: number, draw: () => void) => { c.save(); c.translate((i % 4) * CELL + MID, Math.floor(i / 4) * CELL + MID); draw(); c.restore(); };
    at(0, () => this.scale(c, SCALES.speed)); at(3, () => this.scale(c, SCALES.climb)); at(4, () => this.scale(c, SCALES.load)); at(6, () => this.scale(c, SCALES.rpm)); at(7, () => this.scale(c, SCALES.radar));
    for (const i of [8, 9]) at(i, () => this.scale(c, SCALES.temp));
    at(2, () => { this.ticks(c, 50, 5); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; this.text(c, String(i), Math.sin(a) * 78, -Math.cos(a) * 78, 34); } this.text(c, this.word('ALT M', 'ВЫСОТА'), 0, -42, 18, '#9aa39f'); });
    at(10, () => { this.ticks(c, 60, 5); for (let i = 3; i <= 12; i += 3) { const a = (i / 12) * TAU; this.text(c, String(i), Math.sin(a) * 78, -Math.cos(a) * 78, 36); } });
  }
  private word(west: string, east: string): string { return this.style === 'west' ? west : east; }
  private text(c: Pen, s: string, x: number, y: number, size: number, colour = WHITE): void { c.font = `700 ${size}px "DejaVu Sans", "B612 Mono", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = colour; c.fillText(s, x, y); }
  private line(c: Pen, a: number, r0: number, r1: number, colour: string, width: number): void { c.beginPath(); c.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); c.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); c.strokeStyle = colour; c.lineWidth = width; c.stroke(); }
  private ticks(c: Pen, n: number, every: number): void { for (let i = 0; i < n; i++) this.line(c, (i / n) * TAU, i % every ? 110 : 100, 121, WHITE, i % every ? 3 : 6); }
  private scale(c: Pen, s: Scale): void {
    if (s.red) { c.beginPath(); c.arc(0, 0, 115, angle(s, s.red[0]) - Math.PI / 2, angle(s, s.red[1]) - Math.PI / 2); c.strokeStyle = RED; c.lineWidth = 11; c.stroke(); }
    for (let v = s.min; v <= s.max; v += s.minor) { const a = angle(s, v), big = (v - s.min) % s.major === 0; this.line(c, a, big ? 98 : 108, 121, WHITE, big ? 6 : 3); if (big) this.text(c, s.label(v), Math.sin(a) * 74, -Math.cos(a) * 74, 30); }
    this.text(c, s.title[this.style === 'west' ? 0 : 1], 0, s.a1 - s.a0 > 290 ? 42 : 66, 20, '#9aa39f');
  }
  private needle(c: Pen, a: number, length = 98, colour = this.style === 'west' ? WHITE : ORANGE, width = 9): void {
    c.save(); c.rotate(a); c.beginPath(); c.moveTo(-width / 2, 22); c.lineTo(-width / 2, -length * 0.7); c.lineTo(0, -length); c.lineTo(width / 2, -length * 0.7); c.lineTo(width / 2, 22); c.closePath(); c.fillStyle = colour; c.fill(); c.restore();
    c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fillStyle = '#1b1f20'; c.fill();
  }

  draw(c: Pen, f: Flight): void {
    if (!this.drawn) this.prepare(); c.drawImage(this.faces, 0, 0);
    const me = f.me, n = forward(me.rot), head = Math.atan2(n.x, n.z), hot = Math.max(0, me.engine - 1), dry = Math.min(1, me.engine), rpm = 62 + dry * 38 + hot * 2, temp = 380 + dry * 420 + hot * 150;
    const at = (i: number, draw: () => void) => { c.save(); c.translate((i % 4) * CELL + MID, Math.floor(i / 4) * CELL + MID); draw(); c.restore(); };
    at(0, () => this.needle(c, angle(SCALES.speed, len(me.vel) * 3.6)));
    at(1, () => this.attitude(c, f));
    at(2, () => { const y = Math.max(0, me.pos.y); this.text(c, String(Math.round(y / 10) * 10).padStart(5, '0'), 0, 40, 34); this.needle(c, ((y % 10000) / 10000) * TAU, 60, '#c9ccc6', 11); this.needle(c, ((y % 1000) / 1000) * TAU); });
    at(3, () => this.needle(c, angle(SCALES.climb, me.vel.y))); at(4, () => this.needle(c, angle(SCALES.load, me.g)));
    at(5, () => this.compass(c, f, head));
    at(6, () => { this.needle(c, angle(SCALES.rpm, rpm)); if (this.style === 'east') this.needle(c, angle(SCALES.rpm, rpm - 1.6), 92, WHITE, 6); });
    at(7, () => this.needle(c, angle(SCALES.radar, me.pos.y)));
    at(8, () => this.needle(c, angle(SCALES.temp, temp))); at(9, () => this.needle(c, angle(SCALES.temp, temp - 14)));
    at(10, () => { const s = Math.max(0, f.snap.timeLeft); this.needle(c, (s / 3600) * TAU, 66, '#c9ccc6', 11); this.needle(c, ((s % 60) / 60) * TAU); });
    at(11, () => this.warning(c, f, head));
  }

  /** Attitude ball. */
  private attitude(c: Pen, f: Flight): void {
    const q = f.me.rot, bank = Math.atan2(right(q).y, up(q).y), pitch = Math.asin(clamp(forward(q).y, -1, 1)), k = 150; c.save(); c.beginPath(); c.arc(0, 0, 126, 0, TAU); c.clip(); c.save(); c.rotate(bank); c.translate(0, pitch * k);
    c.fillStyle = this.word('#8fa9b8', '#3f86c4'); c.fillRect(-300, -700, 600, 700); c.fillStyle = this.word('#1d1f21', '#5f4327'); c.fillRect(-300, 0, 600, 700); c.fillStyle = WHITE; c.fillRect(-300, -2.5, 600, 5);
    for (let i = -8; i <= 8; i++) if (i) { const l = i % 3 ? 22 : 44; c.fillRect(-l, (-i * k * Math.PI) / 18 - 1.5, l * 2, 3); } c.restore();
    for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) this.line(c, (d * Math.PI) / 180, d % 30 ? 114 : 106, 126, WHITE, 5);
    c.strokeStyle = ORANGE; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(-80, 0); c.lineTo(-32, 0); c.lineTo(-18, 14); c.moveTo(80, 0); c.lineTo(32, 0); c.lineTo(18, 14); c.stroke(); c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fillStyle = ORANGE; c.fill(); c.restore();
  }
  /** Heading card that turns under a fixed mark, with a pointer to the chosen target. */
  private compass(c: Pen, f: Flight, head: number): void {
    c.save(); c.rotate(-head); for (let d = 0; d < 360; d += 10) { const a = (d * Math.PI) / 180, big = d % 30 === 0; this.line(c, a, big ? 100 : 109, 121, WHITE, big ? 6 : 3); if (big) { c.save(); c.rotate(a); this.text(c, d % 90 ? String(d / 10) : (this.style === 'west' ? 'NESW' : 'СВЮЗ')[d / 90], 0, -82, 32, d % 90 ? WHITE : ORANGE); c.restore(); } }
    const t = f.snap.jets.find((j) => j.id === f.target && j.alive); if (t) { const a = Math.atan2(t.pos.x - f.me.pos.x, t.pos.z - f.me.pos.z); this.line(c, a, -58, 58, '#ffc23d', 7); c.save(); c.rotate(a); c.beginPath(); c.moveTo(0, -68); c.lineTo(14, -42); c.lineTo(-14, -42); c.closePath(); c.fillStyle = '#ffc23d'; c.fill(); c.restore(); } c.restore();
    c.strokeStyle = WHITE; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -24); c.lineTo(0, 28); c.moveTo(-24, 0); c.lineTo(24, 0); c.moveTo(-11, 24); c.lineTo(11, 24); c.stroke(); c.beginPath(); c.moveTo(0, -98); c.lineTo(10, -122); c.lineTo(-10, -122); c.closePath(); c.fillStyle = ORANGE; c.fill();
  }
  /** Who is near, and which way a missile is coming from. The F-16 has a scope, the Su-27 lamps around a jet. */
  private warning(c: Pen, f: Flight, head: number): void {
    const me = f.me, team = f.roster.get(me.id)?.team ?? 0, bearing = (p: { x: number; z: number }) => Math.atan2(p.x - me.pos.x, p.z - me.pos.z) - head, away = (p: { x: number; z: number }) => Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
    const foes = f.snap.jets.filter((j) => j.alive && j.id !== me.id && (f.roster.get(j.id)?.team ?? team) !== team), inbound = f.snap.missiles.filter((m) => m.target === me.id);
    if (this.style === 'west') {
      c.strokeStyle = '#1f6b43'; c.lineWidth = 4; for (const r of [38, 80, 118]) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); } for (let i = 0; i < 12; i++) this.line(c, (i / 12) * TAU, 108, 122, GREEN, 4);
      for (const j of foes) { const a = bearing(j.pos), r = clamp(away(j.pos) / 4500, 0.2, 0.86) * 118; this.text(c, 'F', Math.sin(a) * r, -Math.cos(a) * r, 38, GREEN); }
      for (const m of inbound) { const a = bearing(m.pos), r = clamp(away(m.pos) / 4500, 0.12, 0.8) * 118; c.beginPath(); c.arc(Math.sin(a) * r, -Math.cos(a) * r, 22, 0, TAU); c.strokeStyle = RED; c.lineWidth = 6; c.stroke(); this.text(c, 'M', Math.sin(a) * r, -Math.cos(a) * r, 30, RED); }
      return;
    }
    const lamps = 10, lit = (list: { x: number; z: number }[], i: number) => list.some((p) => { const d = ((bearing(p) - (i / lamps) * TAU) % TAU + TAU) % TAU; return Math.min(d, TAU - d) < Math.PI / lamps; }), near = foes.filter((j) => away(j.pos) < 5000).map((j) => j.pos), coming = inbound.map((m) => m.pos);
    for (let i = 0; i < lamps; i++) { const a = (i / lamps) * TAU, x = Math.sin(a) * 98, y = -Math.cos(a) * 98; c.beginPath(); c.arc(x, y, 17, 0, TAU); c.fillStyle = lit(coming, i) ? RED : lit(near, i) ? '#ffc23d' : '#2a2a22'; c.fill(); }
    c.beginPath(); for (const [i, [x, y]] of ([[0, -62], [9, -30], [12, -6], [50, 22], [50, 32], [14, 28], [14, 44], [28, 58], [28, 66], [0, 56]] as [number, number][]).entries()) if (i) c.lineTo(x, y); else c.moveTo(x, y);
    for (const [x, y] of [[-28, 66], [-28, 58], [-14, 44], [-14, 28], [-50, 32], [-50, 22], [-12, -6], [-9, -30]]) c.lineTo(x, y); c.closePath(); c.fillStyle = coming.length ? RED : '#c8d0c8'; c.fill();
  }
}
