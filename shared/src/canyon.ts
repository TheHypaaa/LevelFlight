/** The land of Red Canyon: a desert plateau in the sea, cut by rivers. Two race courses follow those rivers. */
import { clamp, smoothstep } from './math.ts';
import { HALF, fbm, noise } from './noise.ts';

/** Bends of the rivers that courses follow, as closed loops. `courses.ts` races along the same points. */
export const RIVERS: Record<'grand' | 'narrows', [x: number, z: number][]> = {
  grand: [[-2600, -5750], [-900, -5800], [900, -5650], [2500, -4850], [3300, -3400], [2700, -1900], [3500, -400], [2800, 1150], [1200, 1700], [-300, 950], [-1800, 1450], [-2950, 600], [-2650, -1050], [-3500, -2400], [-3950, -3900], [-3700, -5200]],
  narrows: [[-2600, 3400], [-1050, 3850], [550, 3250], [2150, 3600], [3480, 4450], [2850, 5480], [1350, 5400], [-250, 5950], [-1750, 5330], [-3150, 5480], [-3700, 4380]],
};
/** Side valleys that nobody races through, as open lines. Their floors are dry. */
const VALLEYS: [x: number, z: number][][] = [
  [[1250, 1700], [1500, 2300], [900, 2800], [560, 3250]], [[3400, -400], [4300, -700], [5000, -200]], [[-3050, 500], [-3900, 900], [-4700, 600]], [[2700, -1900], [1700, -2300], [900, -1900], [300, -2500], [-500, -2300]],
  [[-2650, -1050], [-1700, -1200], [-1100, -700]], [[-3500, -2400], [-2500, -2900], [-1900, -2500]], [[3300, -3400], [4300, -3600], [4900, -3100]], [[-1050, 3850], [-1300, 4400], [-700, 4750]], [[2150, 3600], [2300, 4300], [1700, 4600]],
];

/** A smooth closed curve through points, as `n` corners a segment. */
export function closedCurve(points: readonly (readonly number[])[], n: number): number[][] {
  const c = points.length, out: number[][] = [];
  for (let i = 0; i < c; i++) {
    const [a, b, d, e] = [points[(i + c - 1) % c], points[i], points[(i + 1) % c], points[(i + 2) % c]];
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push(b.map((v, j) => 0.5 * (2 * v + (d[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * d[j] - e[j]) * t2 + (3 * v - a[j] - 3 * d[j] + e[j]) * t3))); }
  }
  return out;
}

/** Distances to the nearest line on a coarse grid, which is far quicker than measuring for every point. */
const STEP = 40, W = 401, FAR = 1400;
export type Distances = Float32Array;
/** Metres to the nearest of some lines, up to 1,400. A closed one ends where it starts. */
export function distancesTo(lines: readonly (readonly number[])[][]): Distances {
  const f = new Float32Array(W * W).fill(FAR), part = (a: readonly number[], b: readonly number[]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, lo = (p: number, q: number) => Math.max(0, Math.floor((Math.min(p, q) - FAR + HALF) / STEP)), hi = (p: number, q: number) => Math.min(W - 1, Math.ceil((Math.max(p, q) + FAR + HALF) / STEP));
    for (let j = lo(a[1], b[1]); j <= hi(a[1], b[1]); j++) for (let i = lo(a[0], b[0]); i <= hi(a[0], b[0]); i++) {
      const x = i * STEP - HALF - a[0], z = j * STEP - HALF - a[1], t = clamp((x * dx + z * dz) / l2, 0, 1), d = Math.sqrt((x - dx * t) ** 2 + (z - dz * t) ** 2), k = j * W + i; if (d < f[k]) f[k] = d;
    }
  };
  for (const l of lines) for (let i = 1; i < l.length; i++) part(l[i - 1], l[i]);
  return f;
}
export function distanceAt(f: Distances, x: number, z: number): number {
  const gx = clamp((x + HALF) / STEP, 0, W - 1.001), gz = clamp((z + HALF) / STEP, 0, W - 1.001), i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, k = j * W + i;
  return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + W] * (1 - u) + f[k + W + 1] * u) * v;
}
let near: { river: Distances; valley: Distances } | null = null;
const measure = () => ({ river: distancesTo(Object.values(RIVERS).map((r) => { const c = closedCurve(r, 12); return [...c, c[0]]; })), valley: distancesTo(VALLEYS) });

/** Metres from the middle of a river to where its walls may begin. */
export const RIVER_HALF = 118;
/** Height of one layer of rock. */
const LAYER = 74;

export function canyonHeight(x: number, z: number): number {
  near ??= measure();
  const wx = x + (fbm(x / 1500, z / 1500, 3, 505) - 0.5) * 1300, wz = z + (fbm(x / 1500 + 40, z / 1500 - 9, 3, 506) - 0.5) * 1300, roll = fbm(x / 520, z / 520, 4, 523), rough = fbm(x / 170, z / 170, 3, 541);
  // The plateau: a rounded slab with a ragged coast, higher in the middle, with table mountains on top.
  const edge = Math.max(Math.abs(wx) / 5000, Math.abs(wz - 700) / 6250), oval = (Math.abs(wx) / 5000) ** 4 + (Math.abs(wz - 700) / 6250) ** 4, land = smoothstep(1.12, 0.72, Math.max(edge, oval ** 0.25));
  const table = smoothstep(0.55, 0.63, fbm(x / 1250, z / 1250, 3, 561)) * 190;
  let h = -75 + land * (90 + smoothstep(0.05, 0.75, land) * (250 + roll * 170)) + table * smoothstep(0.75, 1, land);
  // Rivers and valleys. Their walls bulge and recede, but never into the river itself.
  const wall = (d: number, half: number, floor: number, lean: number) => floor + Math.max(0, d - half - Math.max(0, roll - 0.36) * 330 - Math.max(0, rough - 0.4) * 110) * lean;
  const river = distanceAt(near.river, x, z), valley = distanceAt(near.valley, x, z);
  h = Math.min(h, wall(river, RIVER_HALF, -26 + smoothstep(40, RIVER_HALF + 40, river) * 34, 1.75), wall(valley, 30, 34, 1.5));
  // Layers: every so often the slope becomes a cliff with a ledge on top.
  if (h > 12) {
    const y = h + (noise(x / 700, z / 700, 577) - 0.5) * 46, t = y / LAYER, n = Math.floor(t), step = LAYER * (n + smoothstep(0.38, 0.86, t - n)) - y;
    h += step * 0.86 * smoothstep(12, 50, h) + (rough - 0.5) * 16 * smoothstep(20, 90, h);
  }
  return h;
}
