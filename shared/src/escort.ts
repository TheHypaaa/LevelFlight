/**
 * Bomber escort: one team brings a B-21 across the map to the other team's air base, then the teams swap.
 * The bomber follows a fixed path, so the browser can work out its route from two numbers.
 */
import type { Team } from './map.ts';
import { type Quat, type Vec3, clamp, dist, lerp, lerp3, norm, qAxis, qMul, sub, v3 } from './math.ts';
import { AIRFIELDS, type MapId, activeMap } from './terrain.ts';

export type GameMode = 'dogfight' | 'escort' | 'carriers' | 'ground' | 'race';
export const GAME_MODES: GameMode[] = ['dogfight', 'escort', 'carriers', 'ground', 'race'];
export const ESCORT = {
  /** Bomber speed, m/s. */
  speed: 142,
  /** Rounds in a match. Each team escorts once. */
  rounds: 2,
  /** Seconds between the end of a round and the next. */
  pause: 11,
  /** Bombs dropped, seconds they take to fall and seconds between them. */
  bombs: 8, fall: 5.5, gap: 0.22,
  /** Points for reaching the target. What is left of the bomber's health, in percent, comes on top. */
  strike: 100,
};

/** Ways across the map as the blue bomber flies them. Red flies the same ones turned half a circle, which the map mirrors. */
interface Route { name: string; points: [number, number][]; height: number }
const ROUTES: Record<MapId, Route[]> = { isles: [
  { name: 'south coast', points: [[-7600, -5200], [-5200, -6100], [-2200, -6000], [800, -5700], [3800, -5200], [5900, -4300]], height: 1050 },
  { name: 'middle', points: [[-7600, -1900], [-6000, 400], [-3700, 1500], [-1000, 800], [1300, -900], [3600, -400]], height: 1720 },
  { name: 'north coast', points: [[-7600, 2600], [-6100, 4300], [-3400, 5300], [-300, 5000], [2700, 3900], [4600, 1700]], height: 1250 },
], reef: [
  { name: 'south', points: [[-7600, -4300], [-5300, -4100], [-2600, -4300], [200, -5000], [2700, -4700], [4300, -3900]], height: 900 },
  { name: 'middle', points: [[-7600, 800], [-5400, 700], [-3000, 1700], [-600, 700], [1600, -900], [3800, -2300]], height: 1000 },
  { name: 'north', points: [[-7600, 5400], [-5600, 5700], [-2600, 4400], [200, 3200], [2600, 1200], [4600, -1300]], height: 950 },
], city: [
  { name: 'south', points: [[-7600, -5600], [-5400, -3000], [-2600, -3300], [200, -4200], [2700, -4000], [4500, -2900]], height: 900 },
  { name: 'middle', points: [[-7600, -1500], [-5200, -900], [-2800, 300], [0, 900], [1900, -200], [3900, -900]], height: 1000 },
  { name: 'north', points: [[-7600, 5400], [-5600, 4800], [-2700, 3700], [200, 3400], [2900, 2000], [4600, 400]], height: 900 },
], fjords: [
  { name: 'south coast', points: [[-7600, -6300], [-5200, -6700], [-2200, -6500], [900, -6400], [3800, -5600], [5700, -4600]], height: 1150 },
  { name: 'middle', points: [[-7600, -2900], [-5500, -2500], [-3400, -1600], [-1400, -600], [1200, 400], [3600, -400]], height: 1850 },
  { name: 'north coast', points: [[-7600, 4600], [-5900, 5600], [-3500, 6700], [-300, 6300], [3300, 4700], [5400, 1800]], height: 1500 },
], canyon: [] };
export const ROUTE_COUNT = ROUTES.isles.length;
export const routeName = (route: number): string => ROUTES[activeMap()][route].name;

/** The base the escorting team is out to bomb. */
export const targetField = (team: Team) => AIRFIELDS.find((a) => a.team !== team)!;
/** Fuel tanks and hangars, where the bombs land. */
export function targetPoint(team: Team): Vec3 {
  const a = targetField(team), s = Math.sin(a.heading), c = Math.cos(a.heading), x = 235, z = 20;
  return v3(a.x + x * c + z * s, a.elevation, a.z - x * s + z * c);
}

export interface Path {
  /** Metres from the start to where the bombs are let go. */
  length: number;
  at(metres: number): { pos: Vec3; dir: Vec3; rot: Quat };
}
const paths = new Map<string, Path>();
/** Metres between samples. */
const STEP = 40;

export function bomberPath(route: number, team: Team): Path {
  const key = `${activeMap()}${route}${team}`, known = paths.get(key); if (known) return known;
  const r = ROUTES[activeMap()][route], flip = team === 0 ? 1 : -1, end = targetPoint(team), last = r.points.at(-1)!;
  const target = [end.x * flip, end.z * flip], run = Math.hypot(target[0] - last[0], target[1] - last[1]), over = 2600 / run;
  // Through the points, over the target and on for a little, so the bomber has somewhere to go afterwards.
  const p = [...r.points, target, [target[0] + (target[0] - last[0]) * over, target[1] + (target[1] - last[1]) * over]];
  const get = (i: number) => p[clamp(i, 0, p.length - 1)], pts: Vec3[] = []; let release = 0, sum = 0;
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 60; k++) {
    const t = k / 60, [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    const f = (n: number) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
    pts.push(v3(f(0) * flip, r.height, f(1) * flip));
  }
  // Even spacing, so equal distances take equal time.
  const even: Vec3[] = [pts[0]]; let left = STEP;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1]; const b = pts[i]; let d = dist(a, b);
    while (d >= left) { a = lerp3(a, b, left / d); even.push(a); d = dist(a, b); left = STEP; }
    left -= d; sum += d;
  }
  let best = Infinity; even.forEach((q, i) => { const d = Math.hypot(q.x - end.x, q.z - end.z); if (d < best) { best = d; release = i * STEP; } });
  const length = release - ESCORT.speed * ESCORT.fall * 0.9;
  const point = (m: number) => { const x = clamp(m / STEP, 0, even.length - 1.001), i = Math.floor(x); return lerp3(even[i], even[i + 1], x - i); };
  const path: Path = {
    length,
    at(m) {
      const pos = point(m), dir = norm(sub(point(m + 60), point(m - 60))), a = norm(sub(point(m), point(m - 240))), b = norm(sub(point(m + 240), point(m)));
      // Bank for the turn: a coordinated turn at this speed, made a little steeper so it shows.
      const turn = Math.atan2(b.x, b.z) - Math.atan2(a.x, a.z), rate = (Math.atan2(Math.sin(turn), Math.cos(turn)) / 240) * ESCORT.speed, bank = clamp(Math.atan((rate * ESCORT.speed) / 9.81) * 1.3, -0.6, 0.6);
      return { pos, dir, rot: qMul(qAxis(v3(0, 1, 0), Math.atan2(dir.x, dir.z)), qAxis(v3(0, 0, 1), -bank)) };
    },
  };
  paths.set(key, path); return path;
}

/** Where each bomb lands: a stick across the target. */
export function bombPoints(team: Team, route: number): Vec3[] {
  const mid = targetPoint(team), dir = bomberPath(route, team).at(bomberPath(route, team).length).dir;
  return Array.from({ length: ESCORT.bombs }, (_, i) => { const k = lerp(-150, 150, i / (ESCORT.bombs - 1)), side = i % 2 ? 24 : -24; return v3(mid.x + dir.x * k + dir.z * side, mid.y, mid.z + dir.z * k - dir.x * side); });
}

export type RoundState = 'flying' | 'struck' | 'lost';
/** What everybody needs to know about the bomber's run. */
export interface EscortState {
  /** 0 or 1. */
  round: number;
  /** The team flying the bomber. */
  team: Team; route: number;
  /** Id of the bomber among the jets. */
  bomber: number;
  /** Share of the way to the target, 0..1. */
  progress: number;
  state: RoundState;
}
