/** Carriers and airfields, built in code and placed from the shared map data. */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, CARRIERS, DECK_HEIGHT, RUNWAY_LENGTH, STRUCTURES, rng } from '@levelflight/shared';
import { type P3, loft, solid } from './geometry.ts';
import { TEAM_COLOURS } from './palette.ts';
import { type Surface, type Surfaces, grain, surface } from './textures.ts';

export class Structures {
  /** Meshes that should cast and receive shadows when the player is close. */
  readonly casters: Mesh[] = [];
  private spinners: { node: TransformNode; speed: number }[] = [];
  private mats = new Map<string, PBRMaterial>();
  private tiles = new Map<PBRMaterial, number>(); private scene: Scene; private surfaces: Surfaces;

  constructor(scene: Scene, surfaces: Surfaces) {
    this.scene = scene; this.surfaces = surfaces;
    for (const a of AIRFIELDS) { const from = this.casters.length; this.airfield(a); this.merge(this.casters.splice(from)); }
  }
  /** Join everything of one airfield that stands still and has the same surface. A hundred small boxes cost a phone far more than one mesh. */
  private merge(parts: Mesh[]): void {
    const still = new Map<PBRMaterial, Mesh[]>(); for (const m of parts) { if (this.spinners.some((s) => m.parent === s.node)) { this.casters.push(m); continue; } const k = m.material as PBRMaterial; still.set(k, [...(still.get(k) ?? []), m]); }
    for (const [mat, list] of still) {
      for (const m of list) if (!m.isVerticesDataPresent('uv')) m.setVerticesData('uv', new Float32Array(m.getTotalVertices() * 2)); // Only parts with the same data can be joined
      const m = list.length > 1 ? Mesh.MergeMeshes(list, true, true)! : list[0]; m.name = 'airfield'; m.material = mat; m.isPickable = false; m.receiveShadows = true; m.freezeWorldMatrix(); this.casters.push(m);
    }
  }
  update(dt: number): void { for (const s of this.spinners) s.node.rotation.y += s.speed * dt; }

  private mat(name: string, c: [number, number, number], rough = 0.8, metal = 0, glow?: [number, number, number], skin?: { name: Surface; metres: number }): PBRMaterial {
    let m = this.mats.get(name); if (m) return m;
    m = new PBRMaterial(name, this.scene); m.albedoColor = new Color3(...c); m.roughness = rough; m.metallic = metal; m.backFaceCulling = false; m.twoSidedLighting = true;
    if (glow) m.emissiveColor = new Color3(...glow);
    if (skin?.name === 'plate') { // Painted steel: the paint is even, only the seams and a little grime show
      const g = grain(this.scene, this.surfaces, 'plate', 1.7); if (g) { m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.8; m.detailMap.bumpLevel = 0.9; m.detailMap.roughnessBlendLevel = 0; } this.tiles.set(m, skin.metres);
    } else if (skin) { m.albedoTexture = surface(this.scene, skin.name); m.bumpTexture = surface(this.scene, `${skin.name}_n`, false); this.tiles.set(m, skin.metres); }
    this.mats.set(name, m); return m;
  }
  /** Lay textures out in metres, facing whichever way each point of the mesh faces. */
  private wrap(m: Mesh, tile: number): void {
    const p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, uv: number[] = [];
    for (let i = 0; i < p.length; i += 3) { const x = Math.abs(n[i]), y = Math.abs(n[i + 1]), z = Math.abs(n[i + 2]); if (y > x && y > z) uv.push(p[i] / tile, p[i + 2] / tile); else if (x > z) uv.push(p[i + 2] / tile, p[i + 1] / tile); else uv.push(p[i] / tile, p[i + 1] / tile); }
    m.setVerticesData('uv', uv);
  }
  private add(m: Mesh, mat: PBRMaterial, parent: TransformNode, x = 0, y = 0, z = 0): Mesh {
    const tile = this.tiles.get(mat); if (tile) this.wrap(m, tile); m.material = mat; m.parent = parent; m.position.set(x, y, z); m.isPickable = false; m.receiveShadows = true; this.casters.push(m); return m;
  }
  private box(w: number, h: number, l: number, mat: PBRMaterial, parent: TransformNode, x: number, y: number, z: number): Mesh {
    return this.add(CreateBox('box', { width: w, height: h, depth: l }, this.scene), mat, parent, x, y + h / 2, z);
  }
  private canvasMat(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, rough: number, skin: Surface, repeat: [number, number]): PBRMaterial {
    const t = new DynamicTexture(name, { width: w, height: h }, this.scene, true); draw(t.getContext() as unknown as CanvasRenderingContext2D); t.update(true); t.anisotropicFilteringLevel = 16;
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    const m = new PBRMaterial(name, this.scene); m.albedoTexture = t; m.metallic = 0; m.roughness = rough; m.backFaceCulling = false; m.twoSidedLighting = true; m.zOffset = -1;
    const g = grain(this.scene, this.surfaces, skin); if (g) { g.uScale = repeat[0]; g.vScale = repeat[1]; m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.55; m.detailMap.bumpLevel = 0.8; m.detailMap.roughnessBlendLevel = 0; }
    return m;
  }

  private airfield(a: (typeof AIRFIELDS)[number]): void {
    const s = this.scene, root = new TransformNode('airfield', s); root.position.set(a.x, a.elevation, a.z); root.rotation.y = a.heading;
    const L = RUNWAY_LENGTH;
    const strip = this.canvasMat(`runway${a.team}`, 512, 4096, (c) => {
      const W = 512, H = 4096, r = rng(9); c.fillStyle = '#46484a'; c.fillRect(0, 0, W, H); for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '20,20,22' : '110,110,108'},${r() * 0.09})`; c.fillRect(r() * W, r() * H, 10 + r() * 90, 10 + r() * 160); }
      for (const e of [0, 1]) for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(12,12,14,0.10)'; c.fillRect(150 + r() * 200, e ? 260 + r() * 500 : H - 760 + r() * 500, 9, 160); }
      c.fillStyle = '#e6e4dc'; c.fillRect(18, 0, 9, H); c.fillRect(W - 27, 0, 9, H); for (let y = 330; y < H - 330; y += 130) c.fillRect(W / 2 - 5, y, 10, 74);
      for (const e of [30, H - 190]) for (let i = 0; i < 8; i++) c.fillRect(56 + i * 52, e, 28, 160);
      for (const e of [560, 760, H - 640, H - 840]) { c.fillRect(120, e, 40, 80); c.fillRect(W - 160, e, 40, 80); }
      c.font = '700 150px "Big Shoulders Stencil", sans-serif'; c.textAlign = 'center'; c.save(); c.scale(1, 0.7); c.fillText(a.team ? '27' : '09', W / 2, (H - 230) / 0.7); c.restore();
    }, 0.88, 'asphalt', [62 / 6, RUNWAY_LENGTH / 6]);
    const g = CreateGround('runway', { width: 62, height: L, subdivisions: 1 }, s); this.add(g, strip, root, 0, 0.35, 0);
    const con = this.mat('apron', [0.78, 0.78, 0.75], 0.9, 0, undefined, { name: 'concrete', metres: 14 }), tar = this.mat('taxi', [0.85, 0.86, 0.88], 0.92, 0, undefined, { name: 'asphalt', metres: 7 });
    const slab = (w: number, l: number, m: PBRMaterial, x: number, z: number, y = 0.2) => this.add(CreateGround('slab', { width: w, height: l }, s), m, root, x, y, z);
    slab(24, L - 120, tar, 90, 0); for (const z of [-L / 2 + 75, -280, 120, L / 2 - 75]) slab(60, 24, tar, 60, z, 0.24); slab(110, 560, con, 155, -230, 0.22); slab(80, 130, con, 180, 130, 0.22); slab(130, 170, con, 232, 370, 0.22); slab(90, 24, tar, -70, -90, 0.24); slab(60, 460, con, -165, -90, 0.22);

    const wall = this.mat('hangarwall', [0.95, 0.98, 0.93], 0.7, 0.1, undefined, { name: 'iron', metres: 5 }), roof = this.mat('hangarroof', [0.62, 0.72, 0.68], 0.5, 0.3, undefined, { name: 'iron', metres: 6 }), door = this.mat('hangardoor', [0.1, 0.11, 0.12], 0.7), conc = this.mat('bunker', [0.85, 0.84, 0.78], 0.93, 0, undefined, { name: 'concrete', metres: 9 }), light = this.mat('super', [0, 0, 0]), glass = this.mat('glass', [0, 0, 0]), dark = this.mat('darkmetal', [0, 0, 0]), accent = this.mat(`team${a.team}`, TEAM_COLOURS[a.team], 0.6);
    for (const b of STRUCTURES) {
      if (b.team !== a.team || b.kind === 'hull' || b.kind === 'island') continue;
      const n = new TransformNode(b.kind, s); n.position.set(b.pos.x, b.pos.y, b.pos.z); n.rotation.y = b.heading; const { x: w, y: h, z: l } = b.size;
      if (b.kind === 'hangar') {
        const arch: P3[] = Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * Math.PI; return [Math.cos(t) * w / 2, Math.sin(t) ** 0.8 * h * 0.55 + h * 0.45, 0]; }); const sec: P3[] = [...arch, [-w / 2, 0, 0], [w / 2, 0, 0]];
        this.add(loft('hangar', s, [sec.map(([p, q]) => [p, q, -l / 2] as P3), sec.map(([p, q]) => [p, q, l / 2] as P3)], false), roof, n);
        for (const e of [-1, 1]) this.add(solid('gable', s, sec.map((p, i) => { const q = sec[(i + 1) % sec.length]; return [[0, h * 0.4, e * l / 2], [p[0], p[1], e * l / 2], [q[0], q[1], e * l / 2]] as P3[]; })), wall, n);
        this.box(w * 0.78, h * 0.62, 0.6, door, n, 0, 0, l / 2); this.box(w * 0.8, 1.4, 1, accent, n, 0, h * 0.63, l / 2);
      } else if (b.kind === 'tower') {
        this.box(9, h * 0.72, 9, conc, n, 0, 0, 0); this.add(CreateCylinder('cab', { height: 7, diameterTop: 17, diameterBottom: 12, tessellation: 8 }, s), glass, n, 0, h * 0.72 + 3.5, 0); this.add(CreateCylinder('cap', { height: 1.6, diameter: 18, tessellation: 8 }, s), light, n, 0, h * 0.72 + 7.8, 0); this.box(10, 2, 10, accent, n, 0, h * 0.6, 0); this.box(0.4, 9, 0.4, dark, n, 0, h * 0.72 + 8, 0); this.box(24, 8, 30, conc, n, -2, 0, -16);
      } else if (b.kind === 'radar') {
        this.box(14, 12, 14, conc, n, 0, 0, 0); const d = new TransformNode('dish', s); d.parent = n; d.position.y = 13; this.box(1.4, 6, 1.4, dark, d, 0, 0, 0);
        const rings: P3[][] = [0, 0.4, 0.7, 1].map((t) => Array.from({ length: 18 }, (_, i) => { const q = (i / 18) * 6.283; return [Math.cos(q) * (0.1 + t * 10), 8 + Math.sin(q) * (0.1 + t * 6), t * t * 3.5] as P3; })); this.add(loft('dish', s, rings, false), light, d); this.spinners.push({ node: d, speed: 0.7 });
      } else if (b.kind === 'tank') {
        this.add(CreateCylinder('tank', { height: h * 0.8, diameter: w * 0.9, tessellation: 28 }, s), light, n, 0, h * 0.4, 0); this.add(CreateSphere('dome', { diameterX: w * 0.9, diameterZ: w * 0.9, diameterY: h * 0.36, segments: 10, slice: 0.5 }, s), light, n, 0, h * 0.8, 0);
      } else if (b.kind === 'bunker') { const sec: P3[] = [[w / 2, 0, 0], [w / 2 * 0.72, h, 0], [-w / 2 * 0.72, h, 0], [-w / 2, 0, 0]]; this.add(loft('bunker', s, [sec.map(([p, q]) => [p, q, -l / 2] as P3), sec.map(([p, q]) => [p, q, l / 2] as P3)]), conc, n); this.box(w * 0.5, h * 0.7, 0.8, dark, n, 0, 0, l / 2); }
    }
    // Runway edge lights
    const lampW = this.mat('lamp', [1, 0.9, 0.6], 1, 0, [3.2, 2.4, 1.2]);
    for (let z = -L / 2; z <= L / 2; z += 75) for (const x of [-33, 33]) this.box(0.7, 0.7, 0.7, lampW, root, x, 0.2, z);
  }
  /** World position of a point in a carrier's own axes, for the menu shot. */
  static onDeck(team: 0 | 1, x: number, y: number, z: number): Vector3 {
    const c = CARRIERS[team], cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    return new Vector3(c.x + x * cs + z * sn, DECK_HEIGHT + y, c.z - x * sn + z * cs);
  }
}
