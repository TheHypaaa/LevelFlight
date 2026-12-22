/**
 * Small vector and quaternion helpers used by both the browser and the server.
 * Left-handed, Y up, +Z forward, +X right (the same convention as Babylon.js).
 */
export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const DEG = Math.PI / 180;

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const copy = (o: Vec3, a: Vec3): Vec3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s);
/** o += a * s, in place. */
export const addScaled = (o: Vec3, a: Vec3, s: number): Vec3 => { o.x += a.x * s; o.y += a.y * s; o.z += a.z * s; return o; };
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a: Vec3): number => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const norm = (a: Vec3): Vec3 => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : v3(0, 0, 1); };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const smoothstep = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angleBetween = (a: Vec3, b: Vec3): number => Math.acos(clamp(dot(norm(a), norm(b)), -1, 1));

export const qIdentity = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 });
export const qCopy = (o: Quat, a: Quat): Quat => { o.x = a.x; o.y = a.y; o.z = a.z; o.w = a.w; return o; };
export function qMul(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
export function qNorm(q: Quat): Quat {
  const l = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w) || 1;
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}
export function qAxis(axis: Vec3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}
/** Rotate a body-space vector into world space. */
export function rotate(q: Quat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return v3(
    v.x + q.w * tx + q.y * tz - q.z * ty,
    v.y + q.w * ty + q.z * tx - q.x * tz,
    v.z + q.w * tz + q.x * ty - q.y * tx,
  );
}
/** Rotate a world-space vector into body space. */
export const unrotate = (q: Quat, v: Vec3): Vec3 => rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, v);
export const forward = (q: Quat): Vec3 => rotate(q, v3(0, 0, 1));
export const up = (q: Quat): Vec3 => rotate(q, v3(0, 1, 0));
export const right = (q: Quat): Vec3 => rotate(q, v3(1, 0, 0));

export function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const s = d < 0 ? -1 : 1; d *= s;
  let ka = 1 - t, kb = t;
  if (d < 0.9995) {
    const th = Math.acos(d), sn = Math.sin(th);
    ka = Math.sin((1 - t) * th) / sn; kb = Math.sin(t * th) / sn;
  }
  kb *= s;
  return qNorm({ x: a.x * ka + b.x * kb, y: a.y * ka + b.y * kb, z: a.z * ka + b.z * kb, w: a.w * ka + b.w * kb });
}

/** Orientation whose nose points along `dir`, wings level where possible. */
export function lookRotation(dir: Vec3, upHint: Vec3 = v3(0, 1, 0)): Quat {
  const f = norm(dir);
  let r = cross(upHint, f);
  if (len(r) < 1e-4) r = cross(v3(0, 0, 1), f);
  if (len(r) < 1e-4) r = v3(1, 0, 0);
  r = norm(r);
  const u = cross(f, r);
  // Rotation matrix columns are r, u, f.
  const t = r.x + u.y + f.z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return qNorm({ w: s / 4, x: (u.z - f.y) / s, y: (f.x - r.z) / s, z: (r.y - u.x) / s }); }
  if (r.x > u.y && r.x > f.z) { const s = Math.sqrt(1 + r.x - u.y - f.z) * 2; return qNorm({ w: (u.z - f.y) / s, x: s / 4, y: (u.x + r.y) / s, z: (f.x + r.z) / s }); }
  if (u.y > f.z) { const s = Math.sqrt(1 + u.y - r.x - f.z) * 2; return qNorm({ w: (f.x - r.z) / s, x: (u.x + r.y) / s, y: s / 4, z: (f.y + u.z) / s }); }
  const s = Math.sqrt(1 + f.z - r.x - u.y) * 2;
  return qNorm({ w: (r.y - u.x) / s, x: (f.x + r.z) / s, y: (f.y + u.z) / s, z: s / 4 });
}

/** Turn unit vector `a` toward unit vector `b` by at most `maxAngle` radians. */
export function turnToward(a: Vec3, b: Vec3, maxAngle: number): Vec3 {
  const ang = angleBetween(a, b);
  if (ang <= maxAngle || ang < 1e-5) return copy(v3(), b);
  let axis = cross(a, b);
  if (len(axis) < 1e-6) axis = Math.abs(a.y) < 0.9 ? cross(a, v3(0, 1, 0)) : cross(a, v3(1, 0, 0));
  return norm(rotate(qAxis(norm(axis), maxAngle), a));
}

/** Shortest distance from point p to segment ab, and where along it (0..1). */
export function segmentDistance(p: Vec3, a: Vec3, b: Vec3): { d: number; t: number } {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 > 0 ? clamp(dot(sub(p, a), ab) / l2, 0, 1) : 0;
  return { d: dist(p, add(a, scale(ab, t))), t };
}

/** Small seeded generator (mulberry32) so both sides can build identical worlds. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Inverse of a unit quaternion. */
export const qInv = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
