/**
 * Shortcuts of the race courses: narrow flooded clefts through the land, with tunnels and rock arches over them.
 * They are part of the map in every mode. The land itself is a grid of heights, which cannot have a roof, so a cleft is
 * cut into the grid and the rock above it is a shape of its own. `courses.ts` makes them count as part of a course.
 */
import { closedCurve } from './canyon.ts';
import type { CourseId } from './courses.ts';
import { type Vec3, clamp } from './math.ts';
import { fbm, noise } from './noise.ts';
import type { MapId } from './terrain.ts';

/** Rock over a cleft: a stretch of tunnel under the land as it was, or a free arch. In metres along the line. */
type Cover = [kind: 'tunnel' | 'arch', from: number, to: number];
interface Cleft { course: CourseId; map: MapId; /** Corners of the line, in the direction of the race. The first and the last lie on the course. */ bends: [x: number, z: number][]; covers: Cover[] }

const CLEFTS: Cleft[] = [
  { course: 'grand', map: 'canyon', bends: [[2720, -2150], [2740, -1400], [2800, -500], [2700, 350], [2350, 1080], [1900, 1480]], covers: [['tunnel', 1250, 1900], ['arch', 2150, 2190], ['tunnel', 2450, 3050]] },
  { course: 'grand', map: 'canyon', bends: [[-560, 985], [-1200, 1030], [-1900, 860], [-2480, 340], [-2720, -350], [-2670, -1000]], covers: [['tunnel', 850, 1350], ['arch', 1560, 1600], ['tunnel', 1850, 2250]] },
  { course: 'narrows', map: 'canyon', bends: [[1500, 5400], [800, 5400], [-100, 5440], [-1000, 5400], [-1750, 5335]], covers: [['arch', 950, 990], ['tunnel', 1200, 1800], ['arch', 2050, 2090]] },
  { course: 'narrows', map: 'canyon', bends: [[-2500, 3400], [-1800, 3440], [-1000, 3420], [-200, 3330], [550, 3250]], covers: [['arch', 850, 890], ['tunnel', 1080, 1500], ['arch', 1750, 1790]] },
  { course: 'divide', map: 'isles', bends: [[1150, 602], [1600, 450], [1900, 50], [2000, -500], [1960, -1200], [1865, -2150]], covers: [['tunnel', 650, 1000], ['arch', 1350, 1385]] },
  { course: 'divide', map: 'isles', bends: [[1800, -3500], [1500, -4180], [900, -4650], [100, -4950], [-700, -5150], [-1500, -5180]], covers: [['arch', 1560, 1595], ['tunnel', 2250, 2900]] },
  { course: 'lagoon', map: 'reef', bends: [[2250, -800], [2620, -430], [2840, 30], [2900, 540], [2760, 980], [2250, 1395]], covers: [['tunnel', 780, 1110], ['arch', 1550, 1585]] },
  { course: 'lagoon', map: 'reef', bends: [[-900, 1545], [-1300, 1080], [-1510, 450], [-1545, -200], [-1600, -800], [-1470, -1390]], covers: [['arch', 1000, 1035], ['tunnel', 1680, 2080], ['arch', 2600, 2635]] },
];

export const CLEFT = {
  /** Metres from the middle to where the walls begin, how steeply they rise, and how deep the water is. */
  half: 36, lean: 4.2, floor: -9,
  /** The opening under rock: metres from the middle to its sides at the water, and height of its crown. */
  open: 45, crown: 52,
  /** Thickness of an arch, above and beside the opening. */
  arch: 20,
};

export interface LinePoint { x: number; z: number; tx: number; tz: number }
export interface Line { spec: Cleft; /** Metres. */ length: number; /** Evenly spaced, both ends included. */ points: LinePoint[] }
const GAP = 10;
function draw(spec: Cleft): Line {
  // An open curve is a closed one without its last segment. Mirrored neighbours keep the ends straight.
  const b = spec.bends, n = b.length, mirror = (p: number[], q: number[]) => [2 * p[0] - q[0], 2 * p[1] - q[1]], raw = closedCurve([...b, mirror(b[n - 1], b[n - 2]), mirror(b[0], b[1])], 40).slice(0, (n - 1) * 40 + 1);
  const far = [0]; for (let i = 1; i < raw.length; i++) far.push(far[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const length = far.at(-1)!, count = Math.round(length / GAP); let even: number[][] = [];
  for (let i = 0, k = 0; i <= count; i++) { const at = Math.min(length - 1e-6, (i / count) * length); while (far[k + 1] <= at) k++; const t = (at - far[k]) / (far[k + 1] - far[k]); even.push([0, 1].map((j) => raw[k][j] + (raw[k + 1][j] - raw[k][j]) * t)); }
  for (let pass = 0; pass < 3; pass++) even = even.map((p, i) => { const r = Math.min(8, i, count - i); if (!r) return p; const s = [0, 0]; for (let d = -r; d <= r; d++) { s[0] += even[i + d][0]; s[1] += even[i + d][1]; } return [s[0] / (2 * r + 1), s[1] / (2 * r + 1)]; });
  return { spec, length, points: even.map(([x, z], i) => { const p = even[Math.max(0, i - 1)], q = even[Math.min(count, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { x, z, tx: (q[0] - p[0]) / l, tz: (q[1] - p[1]) / l }; }) };
}
let lines: Line[] | null = null;
/** Every line, worked out once. */
export const cleftLines = (): Line[] => (lines ??= CLEFTS.map(draw));

export interface OnLine { /** Metres from the start of the line. */ along: number; /** Metres to the right of it. */ side: number }
/** Where a place is beside a line. Places before its start and after its end get `along` beyond 0 and its length. */
export function besideLine(l: Line, x: number, z: number): OnLine {
  let best = Infinity, at = 0; for (let i = 0; i < l.points.length; i++) { const p = l.points[i], d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < best) { best = d; at = i; } }
  const p = l.points[at], dx = x - p.x, dz = z - p.z; return { along: (at / (l.points.length - 1)) * l.length + dx * p.tx + dz * p.tz, side: dx * p.tz - dz * p.tx };
}
/** Point of a line, `along` metres from its start. */
export function pointOn(l: Line, along: number): LinePoint {
  const n = l.points.length - 1, f = clamp(along / l.length, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, a = l.points[i], b = l.points[i + 1], mix = (p: number, q: number) => p + (q - p) * t, tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz), k = Math.hypot(tx, tz);
  return { x: mix(a.x, b.x), z: mix(a.z, b.z), tx: tx / k, tz: tz / k };
}

/** Cut the clefts of a map into its grid of heights. Returns the heights that were there before, by place in the grid. */
export function carve(map: MapId, heights: Float32Array, grid: number, cell: number, half: number): Map<number, number> {
  const was = new Map<number, number>(), reach = 230;
  for (const l of cleftLines()) if (l.spec.map === map) {
    const near = new Map<number, number>(), r = Math.ceil(reach / cell);
    for (const p of l.points) {
      const ci = Math.round((p.x + half) / cell), cj = Math.round((p.z + half) / cell);
      for (let j = Math.max(0, cj - r); j <= Math.min(grid - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(grid - 1, ci + r); i++) { const d = Math.hypot(i * cell - half - p.x, j * cell - half - p.z), k = j * grid + i; if (d < reach && d < (near.get(k) ?? Infinity)) near.set(k, d); }
    }
    for (const [k, d] of near) {
      const x = (k % grid) * cell - half, z = Math.floor(k / grid) * cell - half, ledge = Math.max(0, fbm(x / 70, z / 70, 3, 811) - 0.35) * 40, h = CLEFT.floor + Math.max(0, d - CLEFT.half - ledge) * CLEFT.lean;
      if (h < heights[k]) { if (!was.has(k)) was.set(k, heights[k]); heights[k] = h; }
    }
  }
  return was;
}

/** Solid rock above a cleft. */
export interface Rock { line: Line; kind: Cover[0]; from: number; to: number; /** Metres to either side that it reaches. */ wide: number; /** Around all of it. */ box: { x0: number; x1: number; z0: number; z1: number } }
/** The rocks of a map. `natural` is the height of the land before it was cut. */
export function rocksOn(map: MapId, natural: (x: number, z: number) => number): Rock[] {
  return cleftLines().filter((l) => l.spec.map === map).flatMap((line) => line.spec.covers.map(([kind, from, to]) => {
    let high = 0; const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }, seen = line.points.filter((_, i) => { const a = (i / (line.points.length - 1)) * line.length; return a > from - GAP && a < to + GAP; });
    for (const p of seen) for (const s of [-90, -45, 0, 45, 90]) high = Math.max(high, natural(p.x + p.tz * s, p.z - p.tx * s));
    const wide = kind === 'arch' ? CLEFT.open + CLEFT.arch + 6 : Math.min(215, CLEFT.half + 26 + (high - CLEFT.floor) / CLEFT.lean + 14);
    for (const p of seen) { box.x0 = Math.min(box.x0, p.x - wide); box.x1 = Math.max(box.x1, p.x + wide); box.z0 = Math.min(box.z0, p.z - wide); box.z1 = Math.max(box.z1, p.z + wide); }
    return { line, kind, from, to, wide, box };
  }));
}
/** Height of a rounded vault `side` metres from its middle, below the water at its feet. */
const vault = (side: number, half: number, crown: number): number => { const k = Math.abs(side) / half; return k >= 1 ? CLEFT.floor - 3 : CLEFT.floor - 3 + (crown - CLEFT.floor + 3) * Math.sqrt(1 - k * k * k); };
/** Where the rock begins and ends above a place. */
export function rockSpan(r: Rock, natural: (x: number, z: number) => number, along: number, side: number, x: number, z: number): { under: number; top: number } {
  const bump = noise(along / 34, side / 26, 821) * 7, crown = CLEFT.crown + noise(along / 60, 0.5, 823) * 8, under = vault(side, CLEFT.open + noise(along / 45, side > 0 ? 3.5 : 9.5, 825) * 5, crown + bump * 0.6);
  const arch = vault(side, CLEFT.open + CLEFT.arch + bump * 0.8, crown + CLEFT.arch + bump * 1.4); return { under, top: Math.max(under + 1, r.kind === 'arch' ? arch : Math.max(arch, natural(x, z) - 1.5)) };
}
/** Whether a place is inside a rock, or closer to it than `margin` metres up or down. */
export function insideRock(rocks: readonly Rock[], natural: (x: number, z: number) => number, p: Vec3, margin = 0): boolean {
  for (const r of rocks) {
    if (p.x < r.box.x0 || p.x > r.box.x1 || p.z < r.box.z0 || p.z > r.box.z1) continue; const { along, side } = besideLine(r.line, p.x, p.z); if (along < r.from || along > r.to || Math.abs(side) > r.wide) continue;
    const s = rockSpan(r, natural, along, side, p.x, p.z); if (p.y > s.under - margin && p.y < s.top + margin) return true;
  }
  return false;
}
