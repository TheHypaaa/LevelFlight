/** How a bomb falls. The browser uses the same steps to show where one would land. */
import { MISSILES, BOMB } from './combat.ts';
import { DT } from './flight.ts';
import { type Vec3, add, addScaled, len, scale } from './math.ts';
import type { Terrain } from './terrain.ts';

export const BOMBING = {
  /** Heavier than life, so a bomb lands before the jet is far past, m/s². */
  gravity: 15.7,
  /** A bomb let go without a lock still finds an enemy target this near to where it would fall, in metres. */
  catch: 130,
  /** Steering reaches this much further than falling does. */
  stretch: 1.15,
};
/** One step of falling with nothing to steer for. */
export function fall(b: { dir: Vec3; speed: number }, dt: number): void {
  const v = scale(b.dir, b.speed); v.y -= BOMBING.gravity * dt; const s = len(v) || 1; b.dir = scale(v, 1 / s); b.speed = Math.min(s, MISSILES[BOMB].maxSpeed);
}
/** Where a bomb let go now would come down, or null when that is too far off to say. */
export function fallPoint(terrain: Terrain, pos: Vec3, vel: Vec3): Vec3 | null {
  const speed = len(vel); if (speed < 1) return null; const b = { dir: scale(vel, 1 / speed), speed }, p = { ...pos }, dt = DT * 4;
  for (let t = 0; t < MISSILES[BOMB].life; t += dt) {
    fall(b, dt); const from = { ...p }; addScaled(p, b.dir, b.speed * dt); const ground = terrain.surface(p.x, p.z); if (ground < p.y) continue;
    const a = from.y - terrain.surface(from.x, from.z), c = ground - p.y, at = add(from, scale({ x: p.x - from.x, y: 0, z: p.z - from.z }, a > 0 ? a / (a + c) : 0)); at.y = terrain.surface(at.x, at.z); return at;
  }
  return null;
}
/** How far ahead over the ground a guided bomb can get, from `height` metres above its target. */
export function bombReach(vel: Vec3, height: number): number {
  if (height <= 0) return 0; const g = BOMBING.gravity, t = (vel.y + Math.sqrt(vel.y * vel.y + 2 * g * height)) / g;
  return Math.max(height * (MISSILES[BOMB].glide ?? 0), Math.hypot(vel.x, vel.z) * t * BOMBING.stretch);
}
