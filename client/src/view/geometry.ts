/** Small mesh builders for the shapes Babylon has no primitive for. */
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

export type P3 = [number, number, number];

/** Triangles with hard edges. Winding is chosen by the caller; both sides are drawn by the materials. */
export function solid(name: string, scene: Scene, tris: P3[][], uv?: (p: P3) => [number, number]): Mesh {
  const positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
  for (const t of tris) for (const p of t) { indices.push(positions.length / 3); positions.push(...p); if (uv) uvs.push(...uv(p)); else uvs.push(0, 0); }
  VertexData.ComputeNormals(positions, indices, normals);
  const d = new VertexData(); d.positions = positions; d.indices = indices; d.normals = normals; d.uvs = uvs;
  const m = new Mesh(name, scene); d.applyToMesh(m); return m;
}
const quad = (a: P3, b: P3, c: P3, d: P3): P3[][] => [[a, b, c], [a, c, d]];

/**
 * Skin over rings of points spaced along Z. Rings must have the same number of points, listed
 * anticlockwise seen from +Z. Smooth-shaded around and along.
 */
export function loft(name: string, scene: Scene, rings: P3[][], caps = true): Mesh {
  const n = rings[0].length, positions: number[] = [], indices: number[] = [], normals: number[] = [], uvs: number[] = [];
  rings.forEach((r, i) => { for (let k = 0; k <= n; k++) { positions.push(...r[k % n]); uvs.push(k / n, i / (rings.length - 1)); } });
  const w = n + 1;
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
    const a = i * w + k, b = a + 1, c = a + w, d = c + 1; indices.push(a, c, b, b, c, d);
  }
  VertexData.ComputeNormals(positions, indices, normals);
  // Close the seam in the normals.
  for (let i = 0; i < rings.length; i++) for (let c = 0; c < 3; c++) {
    const a = (i * w) * 3 + c, b = (i * w + n) * 3 + c, s = (normals[a] + normals[b]) / 2; normals[a] = s; normals[b] = s;
  }
  if (caps) for (const [ri, flip] of [[0, false], [rings.length - 1, true]] as const) {
    const r = rings[ri], base = positions.length / 3; const mid: P3 = [0, 0, 0];
    r.forEach((p) => { mid[0] += p[0] / n; mid[1] += p[1] / n; mid[2] += p[2] / n; });
    positions.push(...mid); normals.push(0, 0, flip ? 1 : -1); uvs.push(0, 0);
    r.forEach((p) => { positions.push(...p); normals.push(0, 0, flip ? 1 : -1); uvs.push(0, 0); });
    for (let k = 0; k < n; k++) { const a = base + 1 + k, b = base + 1 + ((k + 1) % n); if (flip) indices.push(base, b, a); else indices.push(base, a, b); }
  }
  const d = new VertexData(); d.positions = positions; d.indices = indices; d.normals = normals; d.uvs = uvs;
  const m = new Mesh(name, scene); d.applyToMesh(m); return m;
}

/** Superellipse ring. `sq` 2 is an ellipse, higher is boxier. */
export function ring(z: number, cx: number, cy: number, rx: number, ry: number, sq = 2, n = 20): P3[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    return [cx + Math.sign(c) * Math.abs(c) ** (2 / sq) * rx, cy + Math.sign(s) * Math.abs(s) ** (2 / sq) * ry, z] as P3;
  });
}

/** Wing, tailplane or fin: a tapered slab between a root and a tip. */
export function panel(name: string, scene: Scene, root: { le: P3; te: P3 }, tip: { le: P3; te: P3 }, thickness: number, axis: P3): Mesh {
  const mid = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const off = (p: P3, s: number): P3 => [p[0] + axis[0] * s, p[1] + axis[1] * s, p[2] + axis[2] * s];
  const section = (s: { le: P3; te: P3 }, th: number) => { const c = mid(s.le, s.te, 0.4); return { le: s.le, te: s.te, u: off(c, th), l: off(c, -th) }; };
  const a = section(root, thickness), b = section(tip, thickness * 0.35);
  return solid(name, scene, [
    ...quad(a.le, a.u, b.u, b.le), ...quad(a.u, a.te, b.te, b.u), ...quad(a.te, a.l, b.l, b.te), ...quad(a.l, a.le, b.le, b.l),
    ...quad(b.le, b.u, b.te, b.l),
  ]);
}
