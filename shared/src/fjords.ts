/** The land of Frozen Fjords: snowy mountains down to the sea, cut by deep, narrow fjords whose inner ends are frozen over. */
import { type Distances, closedCurve, distanceAt, distancesTo } from './canyon.ts';
import { smoothstep } from './math.ts';
import { fbm, noise, ridged } from './noise.ts';

type Line = [x: number, z: number][];
/** Half of the fjords, from the sea inwards. The other half is the same turned half a circle, and the first runs right through, always eastwards. */
const FJORDS: Line[] = [
  [[-7600, -2700], [-5700, -2500], [-4300, -1750], [-3000, -1500], [-1900, -650], [-900, -550], [0, 0]],
  [[-900, 7600], [-1250, 6000], [-650, 4700], [-1250, 3500], [-1000, 2300]],
  [[-7600, 4300], [-5600, 4250], [-4450, 3700], [-3300, 3750]],
];
/** Glacier valleys that lead on from the ends of the fjords. Dry, with a wide floor. */
const VALLEYS: Line[] = [
  [[-1000, 2300], [-1500, 1300], [-1250, 400], [-900, -550]], [[-3300, 3750], [-2400, 3300], [-1250, 3500]], [[-3000, -1500], [-3300, -300], [-3100, 1000], [-3200, 1900]], [[-1900, -650], [-2100, -2000], [-2700, -3100], [-2900, -4300]],
];
const both = (l: Line[]): Line[] => [...l, ...l.map((p) => p.map(([x, z]): [number, number] => [-x, -z]))];
/** A smooth curve through points, open at both ends. */
const curve = (p: Line): number[][] => { const [a, b] = [p[0], p.at(-1)!]; return closedCurve([...p, b, a], 10).slice(0, (p.length - 1) * 10 + 1); };

/** The lower of two heights, rounded off where they meet. */
const blend = (a: number, b: number, soft: number): number => { const k = Math.max(0, soft - Math.abs(a - b)) / soft; return Math.min(a, b) - (k * k * soft) / 4; };

let middle: number[][] | null = null;
/** South of the fjord that runs right through. That land is the northern land turned half a circle, and the two meet in the middle of the water. */
export function acrossFjord(x: number, z: number): boolean {
  middle ??= ((l) => [...l, ...l.slice(0, -1).reverse().map(([a, b]) => [-a, -b])])(curve(FJORDS[0]));
  let i = middle.findIndex((p) => p[0] >= x); if (i < 0) return z < middle.at(-1)![1]; if (i === 0) i = 1; const [a, b] = [middle[i - 1], middle[i]]; return z < a[1] + (b[1] - a[1]) * Math.max(0, (x - a[0]) / (b[0] - a[0]));
}

let near: { water: Distances; valley: Distances } | null = null;

export function fjordHeight(x: number, z: number): number {
  near ??= { water: distancesTo(both(FJORDS).map(curve)), valley: distancesTo(both(VALLEYS).map(curve)) };
  const wx = x + (fbm(x / 1400, z / 1400, 3, 705) - 0.5) * 1500, wz = z + (fbm(x / 1400 + 40, z / 1400 - 9, 3, 706) - 0.5) * 1500, roll = fbm(x / 430, z / 430, 4, 723);
  const oval = ((Math.abs(wx) / 5200) ** 3 + (Math.abs(wz) / 6700) ** 3) ** (1 / 3), land = smoothstep(1.1, 0.8, oval), inner = smoothstep(1.02, 0.45, oval);
  const bx = (x * 0.8 - z * 0.6) + (fbm(x / 800, z / 800, 3, 771) - 0.5) * 900, bz = (x * 0.6 + z * 0.8) + (fbm(x / 800, z / 800, 3, 772) - 0.5) * 900;
  // Sharp crests, with peaks here and there that stand above the rest.
  const crest = ridged(bx / 2700, bz / 2700, 7, 711), tall = 0.72 + 0.5 * smoothstep(0.4, 0.72, fbm(x / 2300, z / 2300, 2, 731));
  let h = -75 + land * (95 + roll * 70) + inner * (190 + crest ** 1.25 * 2700 * tall);
  // Ice has ground the valleys into a U: a flat floor, then walls that steepen and lean back again.
  const wall = (d: number, half: number, floor: number): number => { const k = Math.max(0, d - half - (roll - 0.4) * 190); return floor + 760 * smoothstep(-90, 520, k) - 760 * smoothstep(-90, 520, 0) + Math.max(0, k - 330) * 1.7; };
  const water = distanceAt(near.water, x, z), valley = distanceAt(near.valley, x, z);
  h = blend(blend(h, wall(valley, 175, 48 + 34 * roll), 70), wall(water, 215, -34 - 20 * smoothstep(200, 0, water)), 70);
  const steep = smoothstep(60, 420, h); if (steep > 0) h += (ridged((x * 0.9 + z * 0.44) / 460, (z * 0.9 - x * 0.44) / 460, 4, 741) - 0.42) * (35 + 75 * steep) * steep * (1 - 0.5 * smoothstep(1100, 1700, h));
  // Sheltered water freezes: level ice with open leads towards the sea.
  const shelter = smoothstep(0.86, 0.6, oval) * smoothstep(1300, 2300, Math.hypot(x, z)), ice = shelter + (noise(x / 420, z / 420, 751) - 0.5) * 0.5 + (noise(x / 90, z / 90, 752) - 0.5) * 0.12;
  if (h < ICE && ice > 0.55 && water < 700) h = ICE;
  return h < 1300 ? Math.max(h, -80) : 1300 + 720 * (1 - Math.exp((1300 - h) / 720)); // Peaks stay below 2,020 m, under the closed clouds of a storm
}
/** Height of the ice above the sea. The highest waves of a storm stay below it. */
export const ICE = 3.2;
