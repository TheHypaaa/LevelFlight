/**
 * Harbour City: two coasts with a strait between them, a skyline on either shore, bridges across, and wooded hills behind.
 * Streets run on one grid through the whole map. Turned half a circle about the middle it falls onto itself, so both sides get the same town.
 */
import { rng, smoothstep } from './math.ts';
import { HALF, fbm, ridged } from './noise.ts';
import { type Block, type BlockKind, Skyline } from './skyline.ts';
import { AIRFIELDS, CLEARINGS, CLEARING_RADIUS, type Terrain, useMap } from './terrain.ts';

/** How far the grid is turned, in radians, and its blocks with half a street all round. Every fourth street is an avenue. */
export const STREETS = { turn: 0.2, x: 124, z: 92, street: 16, avenue: 32, every: 4 };
const C = Math.cos(STREETS.turn), S = Math.sin(STREETS.turn);
/** Along and across the grid. The strait runs roughly along the second axis. */
export const toStreets = (x: number, z: number): [u: number, v: number] => [x * C - z * S, x * S + z * C];
export const fromStreets = (u: number, v: number): [x: number, z: number] => [u * C + v * S, v * C - u * S];

/** Middle of the strait and half its width, at a place along it. */
const strait = (v: number): { mid: number; half: number } => ({ mid: 380 * Math.sin(v / 1500), half: 430 + 500 * smoothstep(3300, 6800, Math.abs(v)) });
/** Metres from the shore of the strait, inland. */
const inland = (u: number, v: number): number => { const s = strait(v); return Math.abs(u - s.mid) - s.half; };

/** Half of the land, as circles that melt into each other, and the hills on it. The other half is the same turned half a circle. */
const LAND: [x: number, z: number, r: number][] = [[-1500, 900, 2700], [-2100, -2700, 2150], [-2300, 4200, 2250], [-4300, 1100, 1900], [-900, -4200, 1500]];
const HILLS: [x: number, z: number, r: number, peak: number][] = [[-3150, 2050, 1250, 620], [-2950, -1900, 1150, 500], [-2050, 5000, 1000, 380], [-4500, -250, 900, 230]];

/** The red side of the strait. Its land is the blue side's turned half a circle, and the two meet in the middle of the water. */
export const acrossStrait = (x: number, z: number): boolean => { const [u, v] = toStreets(x, z); return u > strait(v).mid; };

export function cityHeight(x: number, z: number): number {
  const wx = x + (fbm(x / 1100, z / 1100, 3, 605) - 0.5) * 900, wz = z + (fbm(x / 1100 + 40, z / 1100 - 9, 3, 606) - 0.5) * 900, roll = fbm(x / 420, z / 420, 4, 623);
  let shore = -9999, hill = 0;
  for (const [cx, cz, r] of LAND) for (const k of [1, -1]) shore = Math.max(shore, r - Math.sqrt((wx - cx * k) ** 2 + (wz - cz * k) ** 2));
  for (const [cx, cz, r, peak] of HILLS) for (const k of [1, -1]) { const d = Math.sqrt((wx - cx * k) ** 2 + (wz - cz * k) ** 2) / r; if (d < 1) hill = Math.max(hill, smoothstep(1, 0.05, d) * peak); }
  const [u, v] = toStreets(x, z), quay = inland(u, v), land = smoothstep(-260, 160, shore);
  // A sandy coast outside, a straight quay along the strait, and a plain that rises a little towards the hills.
  let h = -62 + land * 68 + smoothstep(100, 1300, shore) * (4 + roll * 14);
  h += hill * (0.45 + 0.85 * ridged((x * 0.9 + z * 0.4) / 900, (z * 0.9 - x * 0.4) / 900, 5, 641)) * smoothstep(0, 500, Math.min(shore, quay - 250));
  return quay < 45 ? Math.min(h, -34 + smoothstep(-95, 25, quay) * 40.5) : h;
}

/** What stands on each block of the grid. */
export const PLOT = { none: 0, park: 1, homes: 2, mid: 3, centre: 4, port: 5 };
/** The plan covers blocks -SPAN to SPAN - 1 on both axes of the grid. */
export const PLAN = { span: 100, size: 200 };
export const plotAt = (plan: Uint8Array, i: number, j: number): number => (i < -PLAN.span || j < -PLAN.span || i >= PLAN.span || j >= PLAN.span ? 0 : plan[(j + PLAN.span) * PLAN.size + i + PLAN.span]);

/** Bridges run along the grid. `half` is from the middle to the shore, and `ramp` from there to where the road touches the ground. */
export interface Bridge { u: number; v: number; half: number; ramp: number; /** Of the road above the sea. */ height: number; pylon: { at: number; height: number } }
export const BRIDGES: Bridge[] = [0, 36, -36].map((row) => { const v = row * STREETS.z, s = strait(v); return { u: s.mid, v, half: s.half + 25, ramp: 520, height: 60, pylon: { at: s.half - 95, height: 178 } }; });
export const BRIDGE = { width: 27, thick: 6, leg: 9, pylonWidth: 40 };
/** Height of a bridge's road at a distance from its middle. It arches a little between the shores. */
export const roadHeight = (b: Bridge, along: number): number => { const a = Math.abs(along); return a < b.half ? b.height + 7 * (1 - (a / b.half) ** 2) : b.height - (b.height - 6) * smoothstep(-0.12, 1, (a - b.half) / b.ramp); };

const DOWNTOWN: [v: number, back: number, r: number, tall: number][] = [[330, 560, 900, 300], [2650, 430, 560, 165], [-1500, 520, 420, 120]];

export function buildCity(t: Terrain): Skyline {
  useMap(t.map); const plan = new Uint8Array(PLAN.size * PLAN.size), blocks: Block[] = [], { x: X, z: Z } = STREETS;
  const busy = (x: number, z: number) => AIRFIELDS.some((a) => Math.abs(x - a.x) < 1150 && Math.abs(z - a.z) < 560) || CLEARINGS[t.map].some((c) => Math.hypot(x - c.x, z - c.z) < CLEARING_RADIUS + 150);
  /** Lowest and highest ground under a rectangle in the grid. */
  const ground = (u: number, v: number, w: number, l: number): [number, number] => { let lo = Infinity, hi = -Infinity; for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) { const y = t.height(...fromStreets(u + a * w, v + b * l)); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; };
  const add = (kind: BlockKind, u: number, v: number, w: number, l: number, base: number, top: number, seed: number) => { const [x, z] = fromStreets(u, v); blocks.push({ kind, x, z, w, l, turn: STREETS.turn, base, top, seed }); };

  // Work out one side, and put the same on the other. A plot must be dry and level on both.
  for (let j = -PLAN.span; j < PLAN.span; j++) for (let i = -PLAN.span; i < PLAN.span; i++) {
    const u = (i + 0.5) * X, v = (j + 0.5) * Z, [x, z] = fromStreets(u, v); if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 900 || u > strait(v).mid) continue;
    const back = inland(u, v); if (back < 70 || back > 2300 || busy(x, z)) continue; const a = ground(u, v, X, Z), b = ground(-u, -v, X, Z), lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]), tilt = Math.max(a[1] - a[0], b[1] - b[0]);
    if (lo < 4 || hi > 110 || tilt > 17) continue;
    const r = rng((i + 500) * 7919 + (j + 500) * 104729); r(); let core = 0, tall = 0;
    for (const [cv, cb, cr, ct] of DOWNTOWN) { const k = 1 - Math.hypot(v - cv, back - cb) / cr; if (k > core) { core = k; tall = ct; } }
    const reach = fbm(x / 700, z / 700, 3, 661), port = v > -3000 && v < -1960 && back < 420;
    const kind = port ? PLOT.port : core > 0 && tilt < 9 ? (r() < 0.05 ? PLOT.park : core > 0.24 ? PLOT.centre : PLOT.mid) : back < 380 + reach * 700 && tilt < 9 ? (r() < 0.1 ? PLOT.park : PLOT.mid) : back < 900 + reach * 1700 ? (r() < 0.07 ? PLOT.park : PLOT.homes) : PLOT.none;
    if (kind === PLOT.none) continue; plan[(j + PLAN.span) * PLAN.size + i + PLAN.span] = plan[(PLAN.span - 1 - j) * PLAN.size + PLAN.span - 1 - i] = kind;
    /** Metres of pavement and street on each side of the block, wider along avenues. */
    const edge = (n: number) => (n % STREETS.every === 0 ? STREETS.avenue : STREETS.street) / 2 + 5, u0 = i * X + edge(i), u1 = (i + 1) * X - edge(i + 1), v0 = j * Z + edge(j), v1 = (j + 1) * Z - edge(j + 1);
    const put = (what: BlockKind, cu: number, cv: number, w: number, l: number, h: number, steps = 1) => {
      const seed = r(), shrink = 0.62 + r() * 0.2;
      for (const k of [1, -1]) {
        const [low, high] = ground(cu * k, cv * k, w, l); let base = low - 2; // Each step is narrower and begins on the roof below
        for (let n = 0; n < steps; n++) { const f = shrink ** n, end = high + h * (steps === 1 ? 1 : n === steps - 1 ? 1 : steps === 2 ? 0.3 + seed * 0.3 : [0.35, 0.72][n]); add(what, cu * k, cv * k, w * f, l * f, base, end, seed); base = end; }
      }
    };
    const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, W = u1 - u0, L = v1 - v0, look = (): BlockKind => { const q = r(); return q < 0.3 + core * 0.4 ? 'glass' : q < 0.72 ? 'concrete' : 'stone'; };
    if (kind === PLOT.centre) {
      const h = () => 34 + tall * Math.max(0.12, core) ** 1.15 * (0.45 + r() * 0.75);
      if (r() < 0.42) put(look(), mu, mv, Math.min(W, 46 + r() * 22), Math.min(L, 40 + r() * 16), h() * 1.12, r() < 0.55 ? 3 : 2);
      else { const cut = u0 + W * (0.42 + r() * 0.16); put(look(), (u0 + cut - 7) / 2, mv, cut - 7 - u0, L * (0.6 + r() * 0.4), h(), r() < 0.4 ? 2 : 1); put(look(), (cut + 7 + u1) / 2, mv, u1 - cut - 7, L * (0.6 + r() * 0.4), h() * 0.8, r() < 0.3 ? 2 : 1); }
    } else if (kind === PLOT.mid) {
      const n = r() < 0.5 ? 2 : 3, w = W / n, h = 15 + r() * 14 + Math.max(0, core) * 60; for (let a = 0; a < n; a++) { if (r() < 0.12) continue; const deep = r() < 0.4 ? L : L * 0.44, side = r() < 0.5 ? -1 : 1, tower = r() < 0.09 ? 1.9 : 1; put(look() === 'glass' && r() < 0.6 ? 'concrete' : look(), u0 + (a + 0.5) * w, mv + side * (L - deep) / 2, w - 5, deep, h * (0.7 + r() * 0.6) * tower); if (deep < L && r() < 0.7) put('stone', u0 + (a + 0.5) * w, mv - side * (L - deep) / 2, w - 5, deep, h * (0.5 + r() * 0.5)); }
    } else if (kind === PLOT.homes) { if (r() < 0.14) put('concrete', mu, mv, W * 0.5, L * 0.32, 16 + r() * 20); }
    else if (kind === PLOT.port) {
      if (r() < 0.4) put('shed', mu, mv, W, L * 0.8, 11 + r() * 5);
      else for (let a = 0; a < 6; a++) for (const s of [-1, 1]) if (r() < 0.8) put('crates', u0 + (a + 0.5) * (W / 6), mv + s * L * 0.26, W / 6 - 4, L * 0.42, 2.6 * (2 + Math.floor(r() * 4)));
    }
  }

  for (const b of BRIDGES) {
    const end = b.half + b.ramp, n = Math.round((end * 2) / 34), step = (end * 2) / n;
    for (let i = 0; i < n; i++) { const a = -end + (i + 0.5) * step, y = roadHeight(b, a); add('deck', b.u + a, b.v, step, BRIDGE.width, y - BRIDGE.thick, y + 1, 0); }
    for (const s of [-1, 1]) add('pylon', b.u + s * b.pylon.at, b.v, 13, BRIDGE.pylonWidth, -20, b.pylon.height, 0);
  }
  return new Skyline(blocks, plan);
}
