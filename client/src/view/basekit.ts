/** Shapes for the bases of ground attack: coloured solids collected into a few meshes, and the same shapes burnt out. */
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { clamp, noise, rng, smoothstep } from '@levelflight/shared';
import type { P3 } from './geometry.ts';

export type Skin = 'paint' | 'concrete' | 'iron' | 'team';
/** Metres that one repeat of a skin's texture covers. */
const TILE: Record<Skin, number> = { paint: 6, concrete: 9, iron: 5, team: 6 };
interface Pile { p: number[]; n: number[]; c: number[] }

export class Kit {
  private piles = new Map<Skin, Pile>(); private at: { x: number; y: number; z: number; yaw: number; pitch: number } = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  /** Everything built inside `build` is tipped by `pitch`, turned by `yaw` and then moved. */
  place(x: number, y: number, z: number, yaw: number, build: () => void, pitch = 0): void { const was = this.at; this.at = { x, y, z, yaw, pitch }; build(); this.at = was; }
  private out(p: P3, move: boolean): P3 {
    const a = this.at, cp = Math.cos(a.pitch), sp = Math.sin(a.pitch), y = p[1] * cp - p[2] * sp, z = p[1] * sp + p[2] * cp, c = Math.cos(a.yaw), s = Math.sin(a.yaw), k = move ? 1 : 0;
    return [p[0] * c + z * s + a.x * k, y + a.y * k, -p[0] * s + z * c + a.z * k];
  }
  /** One triangle. `n` holds a normal for the whole face or for each corner, and points outward. */
  tri(skin: Skin, a: P3, b: P3, c: P3, n: P3 | [P3, P3, P3], col: P3): void {
    let g = this.piles.get(skin); if (!g) this.piles.set(skin, (g = { p: [], n: [], c: [] })); const each = (Array.isArray(n[0]) ? n : [n, n, n]) as [P3, P3, P3];
    // Babylon wants the corners to run the way its own normals would point.
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const back = face[0] * each[0][0] + face[1] * each[0][1] + face[2] * each[0][2] > 0;
    for (const i of back ? [0, 2, 1] : [0, 1, 2]) { g.p.push(...this.out([a, b, c][i], true)); g.n.push(...this.out(each[i], false)); g.c.push(...col, 1); }
  }
  quad(skin: Skin, a: P3, b: P3, c: P3, d: P3, n: P3, col: P3): void { this.tri(skin, a, b, c, n, col); this.tri(skin, a, c, d, n, col); }
  /** A box standing on `y`. `top` narrows its upper face, for sloping walls. */
  box(skin: Skin, x: number, y: number, z: number, w: number, h: number, l: number, col: P3, top: [number, number] = [1, 1]): void {
    const X = w / 2, Z = l / 2, tx = X * top[0], tz = Z * top[1], lo = (sx: number, sz: number): P3 => [x + sx * X, y, z + sz * Z], hi = (sx: number, sz: number): P3 => [x + sx * tx, y + h, z + sz * tz];
    const lean = (run: number): [number, number] => { const d = Math.hypot(h, run); return [h / d, run / d]; }, [ax, bx] = lean(X - tx), [az, bz] = lean(Z - tz);
    this.quad(skin, hi(-1, -1), hi(1, -1), hi(1, 1), hi(-1, 1), [0, 1, 0], col); this.quad(skin, lo(-1, -1), lo(1, -1), lo(1, 1), lo(-1, 1), [0, -1, 0], col);
    for (const s of [-1, 1]) { this.quad(skin, lo(s, -1), lo(s, 1), hi(s, 1), hi(s, -1), [s * ax, bx, 0], col); this.quad(skin, lo(-1, s), lo(1, s), hi(1, s), hi(-1, s), [0, bz, s * az], col); }
  }
  /** A round bar between two points. Different radii make a cone. */
  rod(skin: Skin, a: P3, b: P3, r0: number, r1: number, col: P3, sides = 10, caps = true): void {
    const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), f = d.map((v) => v / l) as P3, k: P3 = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (u: P3, v: P3): P3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s0 = cross(k, f), sl = Math.hypot(...s0), s = s0.map((v) => v / sl) as P3, t = cross(f, s);
    const ray = (i: number): P3 => { const q = (i / sides) * Math.PI * 2; return [0, 1, 2].map((n) => Math.cos(q) * s[n] + Math.sin(q) * t[n]) as P3; }, on = (o: P3, n: P3, r: number): P3 => [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r];
    for (let i = 0; i < sides; i++) {
      const m = ray(i), n = ray(i + 1), A = on(a, m, r0), B = on(a, n, r0), C = on(b, n, r1), D = on(b, m, r1); this.tri(skin, A, B, C, [m, n, n], col); this.tri(skin, A, C, D, [m, n, m], col);
      if (caps) { this.tri(skin, a, A, B, f.map((v) => -v) as P3, col); this.tri(skin, b, D, C, f, col); }
    }
  }
  /** A half barrel lying along z, open below. */
  arch(skin: Skin, x: number, y: number, z: number, w: number, h: number, l: number, col: P3, sides = 16, ribs = 0): void {
    const at = (i: number, out = 0): [number, number, P3] => { const q = (i / sides) * Math.PI; return [x - Math.cos(q) * (w / 2 + out), y + Math.sin(q) * (h + out), [-Math.cos(q), Math.sin(q), 0]]; };
    const strip = (z0: number, z1: number, out: number, c: P3) => { for (let i = 0; i < sides; i++) { const [ax, ay, an] = at(i, out), [bx, by, bn] = at(i + 1, out); this.tri(skin, [ax, ay, z0], [bx, by, z0], [bx, by, z1], [an, bn, bn], c); this.tri(skin, [ax, ay, z0], [bx, by, z1], [ax, ay, z1], [an, bn, an], c); } };
    strip(z - l / 2, z + l / 2, 0, col); for (let i = 0; i < ribs; i++) { const m = z - l / 2 + ((i + 0.5) / ribs) * l; strip(m - 0.35, m + 0.35, 0.22, col.map((v) => v * 0.8) as P3); }
    for (const e of [-1, 1]) for (let i = 0; i < sides; i++) { const [ax, ay] = at(i), [bx, by] = at(i + 1); this.tri(skin, [x, y, z + (e * l) / 2], [ax, ay, z + (e * l) / 2], [bx, by, z + (e * l) / 2], [0, 0, e], col); }
  }
  /** A wall of sandbags around a circle, with a gap at the back. */
  sandbags(r: number, h: number, gap: number, seed: number): void {
    const next = rng(seed), rows = Math.round(h / 0.42); for (let k = 0; k < rows; k++) { const n = Math.floor((r * (Math.PI * 2 - gap)) / 1.05); for (let i = 0; i < n; i++) { const a = gap / 2 + ((i + (k % 2) / 2) / n) * (Math.PI * 2 - gap) + Math.PI, l = 0.85 + next() * 0.3, q = r - k * 0.07; this.place(Math.sin(a) * q, k * 0.4, Math.cos(a) * q, a + (next() - 0.5) * 0.16, () => this.box('concrete', 0, 0, 0, 1.02, 0.42, 0.72, [0.52 * l, 0.44 * l, 0.29 * l], [0.86, 0.72])); } }
  }
  /** The same shapes after a fire: sunk, bent and black, with rubble on and around them. */
  burnt(size: { w: number; h: number; l: number }, seed: number): Kit {
    const k = new Kit(), next = rng(seed), top = size.h;
    for (const [skin, g] of this.piles) {
      const p = [...g.p], c = [...g.c], n: number[] = [];
      for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = [p[i], p[i + 1], p[i + 2]], f = noise(x / 4.5 + seed, z / 4.5 - seed, 7), t = clamp(y / top, 0, 1.2), sag = 1 - smoothstep(0.05, 0.75, t) * (0.45 + f * 0.5);
        p[i + 1] = Math.max(0, y * sag); p[i] = x + (noise(y / 3, z / 5 + seed, 8) - 0.5) * t * 4; p[i + 2] = z + (noise(x / 5 + seed, y / 3, 9) - 0.5) * t * 4;
      }
      for (let i = 0; i < c.length; i += 4) { const s = 0.1 + noise(p[(i / 4) * 3] / 2, p[(i / 4) * 3 + 2] / 2, 5) * 0.2, grey = (c[i] + c[i + 1] + c[i + 2]) / 3; c[i] = (0.05 + grey * 0.3 + c[i] * 0.2) * s * 1.5; c[i + 1] = (0.045 + grey * 0.3 + c[i + 1] * 0.2) * s * 1.4; c[i + 2] = (0.04 + grey * 0.3 + c[i + 2] * 0.2) * s * 1.4; }
      VertexData.ComputeNormals(p, p.length ? Array.from({ length: p.length / 3 }, (_, i) => i) : [], n); k.piles.set(skin === 'team' ? 'paint' : skin, k.piles.get(skin === 'team' ? 'paint' : skin) ?? { p: [], n: [], c: [] }); const o = k.piles.get(skin === 'team' ? 'paint' : skin)!; for (let i = 0; i < p.length; i++) { o.p.push(p[i]); o.n.push(n[i]); } for (const v of c) o.c.push(v);
    }
    const count = Math.round(10 + Math.sqrt(size.w * size.l) * 1.4); for (let i = 0; i < count; i++) { const s = 0.5 + next() ** 2 * Math.min(3.4, size.w * 0.12 + 0.6), a = next() * 6.283, r = 0.35 + next() * 0.45, v = 0.035 + next() * 0.09; k.place(Math.sin(a) * size.w * r, -0.2, Math.cos(a) * size.l * r, next() * 3, () => k.box('concrete', 0, 0, 0, s * 1.6, s * 0.7, s, [v * 1.1, v, v * 0.92], [0.7 + next() * 0.3, 0.6 + next() * 0.4]), (next() - 0.5) * 0.8); }
    return k;
  }
  /** One mesh for each skin used. */
  meshes(name: string, scene: Scene): { skin: Skin; mesh: Mesh }[] {
    return [...this.piles].map(([skin, g]) => {
      const uv: number[] = [], tile = TILE[skin]; for (let i = 0; i < g.p.length; i += 3) { const x = Math.abs(g.n[i]), y = Math.abs(g.n[i + 1]), z = Math.abs(g.n[i + 2]); if (y > x && y > z) uv.push(g.p[i] / tile, g.p[i + 2] / tile); else if (x > z) uv.push(g.p[i + 2] / tile, g.p[i + 1] / tile); else uv.push(g.p[i] / tile, g.p[i + 1] / tile); }
      const d = new VertexData(); d.positions = g.p; d.normals = g.n; d.colors = g.c; d.uvs = uv; d.indices = Array.from({ length: g.p.length / 3 }, (_, i) => i); const mesh = new Mesh(`${name}-${skin}`, scene); d.applyToMesh(mesh); mesh.hasVertexAlpha = false; return { skin, mesh };
    });
  }
}
