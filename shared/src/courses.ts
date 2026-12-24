/**
 * Race courses: where they run, how wide and how high a pilot may fly, and where the missile batteries stand.
 * A course is a closed loop on one map. Everything here follows from the map and the course alone, so the match and
 * every browser work out the same thing.
 */
import { RIVERS, closedCurve } from './canyon.ts';
import { CARRIERS } from './map.ts';
import { type Vec3, clamp, v3 } from './math.ts';
import { type MapId, type Terrain, useMap } from './terrain.ts';

/** A corner of the loop: x, z, metres a pilot may stray to either side, and metres they may climb above the ground or water. */
type Bend = [x: number, z: number, half: number, ceiling: number];
export interface CourseSpec {
  name: string; about: string; map: MapId; laps: number;
  /** The start line is where the loop passes nearest to this point. */
  start: [x: number, z: number]; bends: Bend[];
}
const SEA: [number, number] = [240, 115];
const shaped = (points: [number, number][], shape: (x: number, z: number) => [half: number, ceiling: number]): Bend[] => points.map(([x, z]) => [x, z, ...shape(x, z)]);

export const COURSES = {
  grand: { name: 'Red Canyon', about: 'Low across the sea, then up a deep river canyon and back.', map: 'canyon', laps: 2, start: [-900, -5800], bends: shaped(RIVERS.grand, (_, z) => (z < -5100 ? SEA : [185, 190])) },
  narrows: { name: 'The Narrows', about: 'A tight river between red cliffs, all the way round.', map: 'canyon', laps: 3, start: [2300, 3650], bends: shaped(RIVERS.narrows, () => [175, 175]) },
  divide: {
    name: 'Island Divide', about: 'Through the canyon that splits Mountain Isles, then home along the coast.', map: 'isles', laps: 2, start: [1830, -3100],
    bends: [
      [-4120, -1900, ...SEA], [-3750, -950, ...SEA], [-2950, -460, ...SEA], [-2100, -420, 180, 190], [-1650, -525, 165, 190], [-1200, -585, 165, 190], [-750, -535, 165, 190], [-300, -300, 165, 190], [150, 140, 165, 190], [600, 470, 165, 190], [1050, 605, 165, 190], [1500, 540, 165, 190],
      [2050, 425, 185, 190], [2700, 210, ...SEA], [2850, -480, ...SEA], [2180, -1250, 200, 120], [1880, -2050, 200, 120], [1840, -3000, ...SEA], [1700, -4050, ...SEA], [850, -5030, ...SEA], [-500, -5480, ...SEA], [-1700, -5100, 200, 120], [-3000, -4600, ...SEA], [-4000, -3600, ...SEA],
    ],
  },
  lagoon: {
    name: 'Lagoon Run', about: 'Skim the water between the rock towers of Limestone Reef.', map: 'reef', laps: 3, start: [700, 1620],
    bends: [
      [1300, 1560, ...SEA], [400, 1640, 200, 120], [-600, 1590, 170, 130], [-1400, 1380, 220, 130], [-1900, 800, 200, 130], [-1970, 150, 160, 140], [-2085, -400, 150, 150], [-1950, -1050, 190, 130], [-1300, -1470, 210, 120], [-550, -1180, 200, 120],
      [100, -945, 150, 150], [800, -960, 180, 140], [1600, -1060, 220, 130], [2250, -800, 190, 130], [2750, -440, 160, 150], [3300, -330, 180, 130], [3500, 300, 190, 120], [3050, 1010, 200, 120], [2250, 1400, ...SEA],
    ],
  },
} satisfies Record<string, CourseSpec>;
export type CourseId = keyof typeof COURSES;
export const COURSE_IDS = Object.keys(COURSES) as CourseId[];

/** A launcher that guards a stretch of the course. `afloat` ones stand on a platform. */
export interface Battery { pos: Vec3; heading: number; afloat: boolean }
export interface Course {
  id: CourseId; spec: CourseSpec; /** Metres in a lap. */ length: number;
  /** A point every `STEP` metres or so, beginning at the start line: place, direction, how sharply the course turns (1/m, right is positive), and the limits. */
  points: { x: number; z: number; tx: number; tz: number; turn: number; half: number; /** Height of the ground or water below, and the highest a pilot may fly, above sea level. */ low: number; top: number }[];
  /** Metres from the start line to each gate. The first is the start line itself. */
  gates: number[];
  batteries: Battery[];
}
const STEP = 20, GATE_GAP = 950, BATTERY_GAP = 1050;

const known = new WeakMap<Terrain, Map<CourseId, Course>>();
/** The course on a terrain of its own map. Worked out once. */
export function courseOn(terrain: Terrain, id: CourseId): Course {
  let m = known.get(terrain); if (!m) known.set(terrain, m = new Map());
  let c = m.get(id); if (!c) m.set(id, c = build(terrain, id));
  return c;
}

function build(terrain: Terrain, id: CourseId): Course {
  useMap(terrain.map);
  const spec: CourseSpec = COURSES[id], fine = closedCurve(spec.bends, 60), far: number[] = [0];
  fine.forEach((p, i) => { const q = fine[(i + 1) % fine.length]; far.push(far[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const length = far[fine.length], n = Math.round(length / STEP), begin = fine.reduce((best, p, i) => { const d = Math.hypot(p[0] - spec.start[0], p[1] - spec.start[1]); return d < best.d ? { d, i } : best; }, { d: Infinity, i: 0 }).i;
  // Evenly spaced points, from the start line on.
  let even: number[][] = [], k = 0;
  for (let i = 0; i < n; i++) {
    const at = (far[begin] + (i / n) * length) % length; if (at < far[k]) k = 0; while (far[k + 1] <= at) k++;
    const t = (at - far[k]) / (far[k + 1] - far[k]), a = fine[k], b = fine[(k + 1) % fine.length]; even.push(a.map((v, j) => v + (b[j] - v) * t));
  }
  const around = <T>(list: T[], i: number): T => list[((i % n) + n) % n], mean = (f: (i: number) => number, i: number, r: number) => { let s = 0; for (let d = -r; d <= r; d++) s += f(((i + d) % n + n) % n); return s / (2 * r + 1); };
  // Take the sharpest corners off.
  for (let pass = 0; pass < 3; pass++) even = even.map((_, i) => [0, 1, 2, 3].map((j) => mean((q) => even[q][j], i, 6)));
  const ground = even.map(([x, z]) => terrain.surface(x, z)), high = ground.map((_, i) => { let m = 0; for (let d = -8; d <= 8; d++) m = Math.max(m, around(ground, i + d)); return m; });
  const facing = even.map((_, i) => { const a = around(even, i - 1), b = around(even, i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }; });
  const turn = facing.map((_, i) => { const a = around(facing, i - 2), b = around(facing, i + 2); return (Math.atan2(b.tx, b.tz) - Math.atan2(a.tx, a.tz) + Math.PI * 5) % (Math.PI * 2) - Math.PI; });
  const points = even.map(([x, z, half, ceiling], i) => { const low = mean((q) => high[q], i, 8); return { x, z, ...facing[i], turn: mean((q) => turn[q], i, 3) / (4 * (length / n)), half, low, top: low + ceiling }; });
  const count = Math.round(length / GATE_GAP), c: Course = { id, spec, length, points, gates: Array.from({ length: count }, (_, i) => (i * length) / count), batteries: [] };
  c.batteries = placeBatteries(terrain, c);
  return c;
}

/** Point `s` metres from the start line, on this lap or any other. */
export function courseAt(c: Course, s: number): Course['points'][number] {
  const n = c.points.length, f = (((s / c.length) % 1) + 1) % 1 * n, i = Math.floor(f) % n, t = f - Math.floor(f), a = c.points[i], b = c.points[(i + 1) % n], mix = (p: number, q: number) => p + (q - p) * t, tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz), l = Math.hypot(tx, tz);
  return { x: mix(a.x, b.x), z: mix(a.z, b.z), tx: tx / l, tz: tz / l, turn: mix(a.turn, b.turn), half: mix(a.half, b.half), low: mix(a.low, b.low), top: mix(a.top, b.top) };
}
/** A place beside the course: metres along it, to the right of it, and above sea level. */
export function beside(c: Course, s: number, side: number, y: number): Vec3 { const p = courseAt(c, s); return v3(p.x + p.tz * side, y, p.z - p.tx * side); }

export interface Place { /** Metres along the course, counting on from lap to lap. */ s: number; /** Metres to the right of its middle. */ side: number; /** Metres outside the limits. Negative inside. */ wide: number; high: number }
/** Where a jet is on the course, looking only near where it was, so that a loop passing close to itself does not confuse it. */
export function locate(c: Course, pos: Vec3, near: number, reach = 320): Place {
  const n = c.points.length, step = c.length / n; let best = Infinity, at = 0; const from = Math.floor((near - reach) / step), to = Math.ceil((near + reach) / step);
  for (let i = from; i <= to; i++) { const p = c.points[((i % n) + n) % n], d = (pos.x - p.x) ** 2 + (pos.z - p.z) ** 2; if (d < best) { best = d; at = i; } }
  const p = c.points[((at % n) + n) % n], dx = pos.x - p.x, dz = pos.z - p.z, s = at * step + clamp(dx * p.tx + dz * p.tz, -step, step), q = courseAt(c, s), side = (pos.x - q.x) * q.tz - (pos.z - q.z) * q.tx;
  return { s, side, wide: Math.abs(side) - q.half, high: pos.y - q.top };
}

/** Launchers stand well outside the limits, on alternate sides, where they can see what flies above the course. */
function placeBatteries(terrain: Terrain, c: Course): Battery[] {
  const out: Battery[] = [], count = Math.round(c.length / BATTERY_GAP), clear = (x: number, z: number) => c.points.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > (p.half + 170) ** 2) && CARRIERS.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > 900 ** 2) && out.every((b) => (b.pos.x - x) ** 2 + (b.pos.z - z) ** 2 > 500 ** 2);
  for (let i = 0; i < count; i++) {
    const s = ((i + 0.5) * c.length) / count; let best: (Battery & { score: number }) | null = null;
    for (const sign of i % 2 ? [1, -1] : [-1, 1]) for (let off = 380; off <= 980; off += 60) for (const along of [-240, -120, 0, 120, 240]) {
      const p = courseAt(c, s + along), spot = beside(c, s + along, sign * off, 0), { x, z } = spot; if (!clear(x, z)) continue;
      const y = terrain.surface(x, z), h = [[14, 0], [-14, 0], [0, 14], [0, -14]].map(([a, b]) => terrain.height(x + a, z + b)), afloat = y < 4, tilt = Math.max(...h) - Math.min(...h);
      if (!afloat && tilt > 11) continue;
      const seen = [-500, 0, 500].filter((d) => { const q = courseAt(c, s + d); return terrain.clear(x, y + 9, z, q.x, q.top + 60, q.z); }).length;
      const score = seen * 300 - off * 0.3 - (sign === (i % 2 ? 1 : -1) ? 0 : 130) - (afloat ? 90 : tilt * 6); if (!best || score > best.score) best = { pos: v3(x, afloat ? 0 : Math.min(...h), z), heading: Math.atan2(p.x - x, p.z - z), afloat, score };
    }
    if (best) out.push({ pos: best.pos, heading: best.heading, afloat: best.afloat });
  }
  return out;
}
