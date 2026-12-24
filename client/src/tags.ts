/** Keeps the names over targets apart from each other and from the readouts. */
export interface Box { x0: number; y0: number; x1: number; y1: number }

const GAP = 2;
/**
 * The nearest free place for a name `w` by `h` centred on x, y: there, above, or to either side, never below, where its mark is.
 * Null when nothing within `reach` is free.
 */
export function placeTag(taken: readonly Box[], x: number, y: number, w: number, h: number, reach: number): { x: number; y: number } | null {
  const free = (cx: number, cy: number) => taken.every((t) => cx + w / 2 <= t.x0 || cx - w / 2 >= t.x1 || cy + h / 2 <= t.y0 || cy - h / 2 >= t.y1);
  if (free(x, y)) return { x, y };
  const near = (from: number, v: number) => Math.abs(v - from) <= reach;
  const xs = [x, ...taken.flatMap((t) => [t.x0 - w / 2 - GAP, t.x1 + w / 2 + GAP]).filter((v) => near(x, v))], ys = [y, ...taken.map((t) => t.y0 - h / 2 - GAP).filter((v) => v < y && near(y, v))];
  let best: { x: number; y: number } | null = null, least = reach;
  for (const cy of ys) for (const cx of xs) { const d = Math.hypot(cx - x, cy - y); if (d <= least && free(cx, cy)) { least = d; best = { x: cx, y: cy }; } }
  return best;
}
