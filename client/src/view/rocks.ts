/** The rock over the shortcuts of race courses: roofs of tunnels and free arches. The ground is a grid of heights and cannot have them. */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { CELL, CLEFT, GRID, HALF, type Rock, type Terrain, type Vec3, clamp, noise, pointOn, besideLine, rockSpan } from '@levelflight/shared';
import { AIR } from './palette.ts';

/** How much of the sky lights a place under rock: dark in the middle of a tunnel, less so near its ends. */
const dusk = (r: Rock, along: number): number => 0.22 + 0.78 * Math.exp(-Math.max(0, Math.min(along - r.from, r.to - along)) / 60);
/** Goes through every point of the ground's grid that lies under rock. */
function eachUnder(t: Terrain, visit: (o: number, r: Rock, along: number, side: number, x: number, z: number) => void): void {
  for (const r of t.rocks) for (let j = Math.floor((r.box.z0 + HALF) / CELL); j <= (r.box.z1 + HALF) / CELL; j++) for (let i = Math.floor((r.box.x0 + HALF) / CELL); i <= (r.box.x1 + HALF) / CELL; i++) {
    const x = i * CELL - HALF, z = j * CELL - HALF, { along, side } = besideLine(r.line, x, z); if (along >= r.from && along <= r.to && Math.abs(side) <= r.wide) visit(j * GRID + i, r, along, side, x, z);
  }
}
/** The ground's heights with the tops of the rocks, to work out what they shade. */
export function withRocks(t: Terrain, heights: Float32Array): Float32Array {
  if (!t.rocks.length) return heights; const out = heights.slice(); eachUnder(t, (o, r, along, side, x, z) => { out[o] = Math.max(out[o], rockSpan(r, t.natural, along, side, x, z).top); }); return out;
}
/** For each point of the grid, how much of the sky's light the rock above it leaves. Null without rocks. */
export function underRocks(t: Terrain): Float32Array | null {
  if (!t.rocks.length) return null; const out = new Float32Array(GRID * GRID).fill(1); eachUnder(t, (o, r, along, side) => { if (r.kind === 'tunnel' && Math.abs(side) < CLEFT.open + CELL) out[o] = dusk(r, along); }); return out;
}

/** One mesh for each rock. Red in their vertex colours is sunlight and green is open sky, which the ground takes from a map instead. */
export function buildRocks(scene: Scene, t: Terrain): Mesh[] {
  const sun = AIR.dir, shone = (p: Vec3): number => { for (let d = 5; d < 900; d *= 1.35) { const q = { x: p.x + sun.x * d, y: p.y + sun.y * d, z: p.z + sun.z * d }; if (q.y > 1500) break; if (t.surface(q.x, q.z) > q.y || t.inRock(q)) return 0; } return 1; };
  return t.rocks.map((r, k) => {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], rows = Math.max(3, Math.round((r.to - r.from) / 7));
    const at = (along: number, side: number) => { const p = pointOn(r.line, along), x = p.x + p.tz * side, z = p.z - p.tx * side; return { x, z, ...rockSpan(r, t.natural, along, side, x, z) }; };
    /** A curved sheet of `n` by `m` pieces. `out` is roughly where its front looks. */
    const sheet = (n: number, m: number, point: (i: number, j: number) => Vec3, open: (i: number, j: number) => number, out: Vec3) => {
      const p: number[] = [], f: number[] = [], b = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const q = point(i, j); p.push(q.x, q.y, q.z); if (i < n && j < m) { const a = i * (m + 1) + j; f.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); } }
      const v: number[] = []; VertexData.ComputeNormals(p, f, v); let way = 0; for (let i = 0; i < v.length; i += 3) way += v[i] * out.x + v[i + 1] * out.y + v[i + 2] * out.z; const s = way < 0 ? -1 : 1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const o = (i * (m + 1) + j) * 3, N = { x: v[o] * s, y: v[o + 1] * s, z: v[o + 2] * s }; col.push(N.x * sun.x + N.y * sun.y + N.z * sun.z > 0 ? shone({ x: p[o] + N.x * 4, y: p[o + 1] + N.y * 4, z: p[o + 2] + N.z * 4 }) : 0, open(i, j), 0, 1); nor.push(N.x, N.y, N.z); }
      pos.push(...p); for (const i of f) idx.push(b + i);
    };
    const along = (i: number) => r.from + ((r.to - r.from) * i) / rows, inner = 28, reach = CLEFT.open + 7, under = (j: number) => reach * Math.sin(((j / inner) * 2 - 1) * (Math.PI / 2));
    sheet(rows, inner, (i, j) => { const q = at(along(i), under(j)); return { x: q.x, y: q.under, z: q.z }; }, (i) => dusk(r, along(i)), { x: 0, y: -1, z: 0 });
    const wide = Math.round((r.wide * 2) / 6), over = (j: number) => (r.kind === 'arch' ? r.wide * Math.sin(((j / wide) * 2 - 1) * (Math.PI / 2)) : ((j / wide) * 2 - 1) * r.wide);
    sheet(rows, wide, (i, j) => { const q = at(along(i), over(j)); return { x: q.x, y: q.top, z: q.z }; }, () => 1, { x: 0, y: 1, z: 0 });
    // The two faces, which bulge a little so that they are not flat
    const tall = r.kind === 'arch' ? 3 : 12; for (const end of [-1, 1]) {
      const a = end < 0 ? r.from : r.to, w = pointOn(r.line, a), span = Math.min(r.wide, 150), m = Math.round(span / 3), side = (j: number) => ((j / m) * 2 - 1) * span;
      sheet(tall, m, (i, j) => { const q = at(a, side(j)), v = i / tall, y = q.under + (q.top - q.under) * v, bulge = end * Math.sin(v * Math.PI) * (r.kind === 'arch' ? 3 : 9) * noise(side(j) / 21, y / 27, 831 + k); return { x: q.x + w.tx * bulge, y, z: q.z + w.tz * bulge }; }, (i) => 0.55 + 0.45 * clamp(i / 4, 0, 1), { x: w.tx * end, y: 0, z: w.tz * end });
    }
    const mesh = new Mesh(`rock${k}`, scene), d = new VertexData(); d.positions = pos; d.normals = nor; d.indices = idx; d.uvs = new Array((pos.length / 3) * 2).fill(0); d.applyToMesh(mesh); mesh.setVerticesData(VertexBuffer.ColorKind, col); mesh.hasVertexAlpha = false;
    mesh.isPickable = false; mesh.applyFog = false; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true; return mesh;
  });
}
