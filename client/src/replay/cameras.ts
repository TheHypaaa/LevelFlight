/** Where the picture is taken from in the kill cam and in replays. */
import { type Quat, type Terrain, type Vec3, add, clamp, cross, dist, footing, forward, len, lerp3, lookRotation, norm, qAxis, qMul, right, rotate, scale, sub, up, v3 } from '@levelflight/shared';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { type Film, type Flown, missileAt } from './film.ts';

export interface Shot { pos: Vec3; rot: Quat; fov: number }
const LEVEL = v3(0, 1, 0);
const flat = (d: Vec3): Vec3 => (Math.hypot(d.x, d.z) > 0.05 ? norm(v3(d.x, 0, d.z)) : v3(0, 0, 1));
/** Look from one place at another. */
export const facing = (pos: Vec3, at: Vec3, fov: number): Shot => ({ pos, rot: lookRotation(sub(at, pos)), fov });
/** The field of view that shows something `size` metres across at a distance. */
const zoom = (d: number, size: number, most = 0.95): number => clamp(2 * Math.atan(size / Math.max(1, d)), 0.09, most);
/** Tilt down, so that what is in the middle shows above a panel that hides the lowest `share` of the picture. */
export const above = (s: Shot, share: number): Shot => ({ ...s, rot: qMul(s.rot, qAxis(v3(1, 0, 0), Math.atan(share * Math.tan(s.fov / 2)))) });
/** Never let hills or a deck swallow the camera. */
export function aboveGround(p: Vec3, terrain: Terrain): Vec3 { return v3(p.x, Math.max(p.y, terrain.surface(p.x, p.z) + 3, (footing(p)?.height ?? -9) + 1.5), p.z); }
export function apply(cam: FreeCamera, s: Shot, shake = 0): void { const j = () => (Math.random() - 0.5) * shake; cam.position.set(s.pos.x + j(), s.pos.y + j(), s.pos.z + j()); cam.rotationQuaternion!.set(s.rot.x, s.rot.y, s.rot.z, s.rot.w); cam.fov = s.fov; }

/** Behind whoever fires, with the one being shot at ahead. */
export function overShoulder(from: Vec3, to: Vec3, back: number): Shot {
  const d = norm(sub(to, from)), side = norm(cross(LEVEL, Math.abs(d.y) > 0.97 ? v3(0, 0, 1) : d)), pos = add(add(from, scale(d, -back)), add(scale(side, back * 0.16), v3(0, back * 0.24, 0)));
  // Aim between the two, closer to the far one, so that both stay in the picture.
  return facing(pos, add(from, scale(d, Math.max(back * 2, dist(from, to) * 0.5))), clamp(1 - dist(from, to) / 9000, 0.62, 0.95));
}
/** Riding just behind a missile. After it has gone off the camera flies on for a little, looking at what it did. */
export function onMissile(m: Flown, t: number, target: Vec3 | null): Shot {
  const first = m.steps[0].t, end = m.steps.at(-1)!.t, s = missileAt(m, clamp(t, first, end))!, late = Math.max(0, t - end), near = target ? dist(s.pos, target) : Infinity, d = s.dir;
  const u = norm(cross(d, norm(cross(LEVEL, Math.abs(d.y) > 0.97 ? v3(0, 0, 1) : d)))), pull = clamp((180 - near) / 150, 0, 1) * 16; // Backs off at the end, to have the whole jet in view
  const pos = add(add(s.pos, scale(d, -(14 + pull) + 30 * (1 - Math.exp(-late * 1.2)))), scale(u, 2.8 + pull * 0.3)), ahead = add(s.pos, scale(d, 60)); return facing(pos, target ? lerp3(ahead, target, near < 60 || late ? 1 : 0.5) : ahead, 0.85);
}

/** Turned, moved and zoomed by hand. */
export interface Orbit { yaw: number; pitch: number; range: number }
/** Around something that moves. At rest the camera sits behind it. */
export function follow(at: Vec3, heading: Vec3, o: Orbit): Shot {
  const back = scale(flat(heading), -1), dir = rotate(qAxis(LEVEL, o.yaw), back), c = Math.cos(o.pitch); return facing(add(at, v3(dir.x * c * o.range, Math.sin(o.pitch) * o.range, dir.z * c * o.range)), add(at, v3(0, o.range * 0.05, 0)), 0.85);
}
/** Fixed spots beside the path, each for a few seconds, as an onlooker with a long lens would see it. */
const SPOT = 3.2;
export function flyBy(film: Film, id: number, at: Vec3, t: number, terrain: Terrain): Shot {
  const n = Math.floor((t - film.from) / SPOT), t0 = film.from + n * SPOT, a = film.where(id, t0) ?? at, b = film.where(id, Math.min(film.to, t0 + SPOT * 0.62)) ?? at, way = sub(b, a), l = len(way), d = l > 5 ? scale(way, 1 / l) : v3(0, 0, 1), side = norm(cross(LEVEL, Math.abs(d.y) > 0.97 ? v3(0, 0, 1) : d));
  const pos = aboveGround(add(b, add(scale(side, (n % 2 ? -1 : 1) * 42), v3(0, n % 3 === 1 ? -14 : 12, 0))), terrain), away = dist(pos, at); return facing(pos, at, zoom(away, 22));
}

/** A camera that flies by itself. */
export class Rover {
  pos = v3(); yaw = 0; pitch = 0;
  /** Start from where the camera is now. */
  take(s: Shot): void { const f = forward(s.rot); this.pos = { ...s.pos }; this.yaw = Math.atan2(f.x, f.z); this.pitch = Math.asin(clamp(f.y, -1, 1)); }
  get rot(): Quat { return qMul(qAxis(LEVEL, this.yaw), qAxis(v3(1, 0, 0), -this.pitch)); }
  turn(x: number, y: number): void { this.yaw += x; this.pitch = clamp(this.pitch - y, -1.5, 1.5); }
  /** Metres to the right, up and ahead. */
  move(x: number, y: number, z: number): void { const q = this.rot; this.pos = add(this.pos, add(add(scale(right(q), x), scale(up(q), y)), scale(forward(q), z))); }
  shot(terrain: Terrain): Shot { this.pos = aboveGround(this.pos, terrain); return { pos: this.pos, rot: this.rot, fov: 0.85 }; }
}
