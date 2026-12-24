/**
 * The bases of ground attack: radar, launchers, flak guns, fuel, ammunition, bunker and trucks, whole or burnt out.
 * They stand on the map in every mode. Each kind is built once and drawn many times.
 */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type Base, type BaseKind, CLEARING_RADIUS, GROUND_BASES, GROUND_ID, GROUND_SITES, GUN, type GameEvent, type GroundSite, type JetSnap, MUZZLE, TARGET_SIZE, type SiteKind, type Team, type Vec3, addScaled, gunAim, rng, scale, v3 } from '@levelflight/shared';
import { Kit, type Skin } from './basekit.ts';
import type { Effects } from './effects.ts';
import type { P3 } from './geometry.ts';
import { TEAM_COLOURS } from './palette.ts';
import { type Surfaces, grain, surface } from './textures.ts';

const OLIVE: P3 = [0.13, 0.15, 0.075], DRAB: P3 = [0.2, 0.2, 0.12], CANVAS: P3 = [0.21, 0.2, 0.125], TYRE: P3 = [0.018, 0.018, 0.02], STEEL: P3 = [0.27, 0.28, 0.29], DARK: P3 = [0.035, 0.038, 0.04], WHITE: P3 = [0.74, 0.74, 0.7], PALE: P3 = [0.92, 0.9, 0.84], STONE: P3 = [0.72, 0.7, 0.63], GLASS: P3 = [0.02, 0.03, 0.04], WOOD: P3 = [0.3, 0.2, 0.1];

function wheels(k: Kit, half: number, r: number, along: number[]): void { for (const z of along) for (const s of [-1, 1]) { k.rod('paint', [s * (half - 0.34), r, z], [s * half, r, z], r, r, TYRE, 14); k.rod('paint', [s * half, r, z], [s * (half + 0.03), r, z], r * 0.5, r * 0.45, DRAB, 10); } }
function cab(k: Kit, z: number, y: number, w: number, col: P3): void {
  k.box('paint', 0, y, z, w, 1.15, 1.9, col); k.box('paint', 0, y + 1.15, z - 0.1, w, 0.95, 1.7, col, [0.92, 0.78]); k.box('paint', 0, y + 1.24, z + 0.7, w * 0.84, 0.66, 0.16, GLASS, [0.95, 1]); for (const s of [-1, 1]) { k.box('paint', s * w * 0.48, y + 1.26, z - 0.05, 0.1, 0.6, 1, GLASS, [1, 0.86]); k.box('paint', s * w * 0.36, y + 0.3, z + 0.97, 0.34, 0.3, 0.08, PALE); k.box('paint', s * (w / 2 + 0.16), y + 1.25, z + 0.75, 0.1, 0.5, 0.26, DARK); } k.box('paint', 0, y + 0.25, z + 0.96, w * 0.4, 0.55, 0.07, DARK);
}
type Build = (k: Kit) => void;
/** What stands still. */
const FIXED: Record<SiteKind, Build> = {
  truck(k) {
    k.box('paint', 0, 0.75, -0.2, 0.9, 0.32, 8.6, DARK); wheels(k, 1.35, 0.62, [3, -1.6, -3]); cab(k, 3.35, 0.85, 2.5, OLIVE); k.box('paint', 0, 1.05, -1.55, 2.6, 0.24, 5.9, OLIVE); for (const s of [-1, 1]) k.box('paint', s * 1.27, 1.29, -1.55, 0.08, 0.62, 5.9, OLIVE);
    k.arch('paint', 0, 1.9, -1.55, 2.6, 1.45, 5.9, CANVAS, 12, 5); k.box('paint', 0, 1.3, 1.42, 2.5, 0.62, 0.08, OLIVE); k.box('team', 0, 2.28, 4.24, 0.5, 0.18, 0.05, [1, 1, 1]);
  },
  flak(k) { k.sandbags(3.6, 1.35, 0.75, 4); k.rod('concrete', [0, 0, 0], [0, 0.18, 0], 3, 3, STONE, 20); k.rod('paint', [0, 0.18, 0], [0, 1.1, 0], 1.15, 0.85, OLIVE, 14); for (const a of [0.8, 2.4, 4, 5.5]) k.place(0, 0, 0, a, () => k.box('paint', 0, 0.2, 1.7, 0.34, 0.24, 2.2, OLIVE)); for (const [x, z] of [[1.9, -2], [2.3, -1.4], [-2, -1.9]]) k.box('paint', x, 0.18, z, 0.9, 0.5, 0.5, DRAB); },
  sam(k) {
    k.box('paint', 0, 1, 0, 1.5, 0.5, 12, DARK); wheels(k, 1.55, 0.72, [4.4, 2.7, -2.4, -4.1]); cab(k, 5.05, 1.05, 2.9, OLIVE); k.box('paint', 0, 1.35, -1.2, 3, 0.4, 9.4, OLIVE); k.box('paint', 0, 1.75, 2.7, 2.7, 1.2, 1.7, DRAB); for (let i = 0; i < 4; i++) k.box('paint', 1.36, 1.95 + i * 0.22, 2.7, 0.06, 0.08, 1.3, DARK);
    for (const s of [-1, 1]) for (const z of [0.9, -5.4]) { k.box('paint', s * 2, 1.35, z, 1.4, 0.26, 0.34, OLIVE); k.rod('paint', [s * 2.6, 0.08, z], [s * 2.6, 1.4, z], 0.13, 0.13, STEEL, 8); k.rod('paint', [s * 2.6, 0, z], [s * 2.6, 0.1, z], 0.45, 0.4, STEEL, 10); }
    k.box('team', 0, 1.45, 6.03, 1.1, 0.2, 0.05, [1, 1, 1]);
    for (let i = 0; i < 26; i++) for (const s of [-1, 1]) for (let r = 0; r < 3; r++) k.box('concrete', s * (4.7 - r * 0.08), r * 0.4, -7 + i * 0.56 * 1.0 + (r % 2) * 0.28, 0.72, 0.42, 0.54, [0.5, 0.42, 0.28], [0.74, 0.86]);
  },
  fuel(k) {
    k.rod('concrete', [0, 0, 0], [0, 0.35, 0], 10.4, 10.4, STONE, 36); k.rod('paint', [0, 0.35, 0], [0, 10.6, 0], 9, 9, WHITE, 40, false); k.rod('paint', [0, 10.6, 0], [0, 12.1, 0], 9, 1.2, [0.66, 0.67, 0.65], 40); k.rod('team', [0, 7.6, 0], [0, 8.7, 0], 9.03, 9.03, [1, 1, 1], 40, false);
    for (const y of [2.9, 5.4]) k.rod('paint', [0, y, 0], [0, y + 0.12, 0], 9.07, 9.07, [0.55, 0.55, 0.52], 40, false); k.rod('paint', [0, 12, 0], [0, 12.9, 0], 0.5, 0.5, STEEL, 10);
    for (let i = 0; i < 30; i++) { const a = 0.3 + i * 0.075, y = 0.5 + i * 0.34; k.place(Math.sin(a) * 9.6, y, Math.cos(a) * 9.6, a, () => { k.box('paint', 0, 0, 0, 0.74, 0.07, 1.1, STEEL); k.box('paint', 0, 0, 0.5, 0.05, 1.1, 0.05, STEEL); }); }
    for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283, b = ((i + 1) / 28) * 6.283, p = (q: number, y: number): P3 => [Math.sin(q) * 8.8, y, Math.cos(q) * 8.8]; k.rod('paint', p(a, 10.6), p(a, 11.7), 0.04, 0.04, STEEL, 4, false); k.rod('paint', p(a, 11.7), p(b, 11.7), 0.04, 0.04, STEEL, 4, false); }
    k.rod('paint', [7, 0.9, -7], [12.5, 0.9, -7], 0.32, 0.32, STEEL, 10); k.rod('paint', [9.4, 0.9, -7], [9.4, 1.9, -7], 0.1, 0.1, STEEL, 8); k.rod('paint', [9.4, 1.9, -7], [9.4, 1.98, -7], 0.5, 0.5, [0.5, 0.06, 0.04], 12);
  },
  depot(k) {
    k.box('concrete', 0, 0, 0, 27, 0.4, 43, STONE); k.arch('iron', 0, 0.4, 0, 24, 11.2, 38, [0.36, 0.42, 0.34], 22, 9);
    for (const e of [-1, 1]) { k.box('concrete', 0, 0.4, e * 19.6, 26, 8.2, 1.4, PALE); k.box('concrete', 0, 8.6, e * 19.6, 17, 3.4, 1.4, PALE, [0.5, 1]); k.box('paint', 0, 0.4, e * 20.4, 9, 6.4, 0.3, OLIVE); k.box('paint', 0, 0.4, e * 20.58, 0.16, 6.4, 0.06, DARK); k.box('team', 0, 7.2, e * 20.36, 10, 0.7, 0.16, [1, 1, 1]); for (const s of [-1, 1]) k.box('paint', s * 6.4, 5.6, e * 20.5, 0.7, 0.4, 0.5, PALE); }
    const r = rng(8); for (const [x, z] of [[-10, 17], [-10.4, 13.5], [10.5, -14], [10.2, -17.4]]) for (let i = 0; i < 5; i++) k.box('paint', x * 1.32 + (r() - 0.5), 0 + (i > 2 ? 1 : 0), z + (i % 3) * 1.25 - 1.2, 2, 1, 1.15, i % 2 ? WOOD : OLIVE);
  },
  bunker(k) {
    k.box('concrete', 0, 0, 0, 46, 7, 36, STONE, [0.8, 0.74]); k.box('concrete', 0, 7, -1, 25, 4.2, 17, PALE, [0.9, 0.86]); k.box('concrete', 0, 11.2, -1, 26, 0.9, 18, STONE); for (const z of [7.4, -9.4]) k.box('paint', 0, 9, z - (z > 0 ? 0.35 : -0.35), 19, 0.9, 0.7, GLASS);
    for (const s of [-1, 1]) k.box('paint', s * 11.7, 9, -1, 0.7, 0.9, 11, GLASS);
    k.box('concrete', 0, 0, 17.4, 13, 6.2, 5, PALE, [0.94, 0.8]); k.box('paint', 0, 0, 19.7, 6.4, 4.7, 0.6, [0.2, 0.21, 0.2]); k.box('paint', 0, 0, 20.05, 0.14, 4.7, 0.1, DARK); k.box('team', 0, 5, 19.55, 7.4, 0.6, 0.5, [1, 1, 1]); for (const s of [-1, 1]) { k.box('concrete', s * 7.6, 0, 20.5, 1.2, 3.4, 9, STONE, [0.8, 0.9]); k.box('paint', s * 15, 5.6, 4, 3, 2.2, 3, STEEL); k.rod('paint', [s * 15, 7.8, 4], [s * 15, 8.2, 4], 1, 1, DARK, 14); }
    // Aerials on the roof.
    k.rod('paint', [-9, 12, -5], [-9, 26, -5], 0.2, 0.08, STEEL, 8); for (const y of [16, 20, 23.5]) { k.rod('paint', [-10.6, y, -5], [-7.4, y, -5], 0.06, 0.06, STEEL, 6); k.rod('paint', [-9, y, -6.6], [-9, y, -3.4], 0.06, 0.06, STEEL, 6); }
    for (const [x, z, a] of [[6, -4, 0.7], [9, 2, -0.5]]) k.place(x, 12.1, z, a, () => { k.rod('paint', [0, 0, 0], [0, 1.6, 0], 0.22, 0.22, STEEL, 8); k.rod('paint', [0, 1.7, 0.2], [0, 2.5, 1.1], 0.2, 1.7, WHITE, 20); k.rod('paint', [0, 2, 0.6], [0, 3.1, 1.9], 0.05, 0.05, STEEL, 5); });
    const r = rng(5); for (let i = 0; i < 40; i++) { const s = i % 2 ? 1 : -1, x = 9 + (i >> 1) * 0.62; k.box('concrete', s * x, 0, 22.4 + (r() - 0.5) * 0.2, 0.62, 0.42 + (i % 3) * 0.4, 1.1, [0.5, 0.42, 0.28], [0.85, 0.75]); }
  },
  radar(k) {
    k.box('concrete', 0, 0, 0, 15, 5.4, 15, PALE, [0.97, 0.97]); k.box('concrete', 0, 5.4, 0, 15.8, 0.6, 15.8, STONE); k.box('paint', 0, 0, 7.5, 3, 3.3, 0.3, OLIVE); k.box('team', 0, 3.7, 7.5, 4, 0.4, 0.4, [1, 1, 1]); for (const s of [-1, 1]) { k.box('paint', s * 4.8, 2.4, 7.5, 2.2, 1.1, 0.2, GLASS); k.box('paint', s * 7.6, 0.8, -2, 0.9, 2.4, 3.6, STEEL); }
    // Lattice tower.
    const leg = (s: number, t: number, y: number): P3 => { const q = 4.6 - (y - 6) * 0.22; return [s * q, y, t * q]; }, levels = [6, 9.2, 12.4, 15.6];
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.rod('paint', leg(s, t, 6), leg(s, t, 15.6), 0.24, 0.2, STEEL, 8);
    for (let i = 0; i < 3; i++) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) { k.rod('paint', leg(a[0], a[1], levels[i]), leg(b[0], b[1], levels[i + 1]), 0.1, 0.1, STEEL, 5, false); k.rod('paint', leg(b[0], b[1], levels[i]), leg(a[0], a[1], levels[i + 1]), 0.1, 0.1, STEEL, 5, false); k.rod('paint', leg(a[0], a[1], levels[i + 1]), leg(b[0], b[1], levels[i + 1]), 0.11, 0.11, STEEL, 5, false); }
    k.box('paint', 0, 15.6, 0, 6.6, 0.4, 6.6, STEEL); k.rod('paint', [0, 16, 0], [0, 17.6, 0], 1.3, 1, OLIVE, 16); for (const s of [-1, 1]) for (const [w, l, x, z] of [[6.6, 0.07, 0, s * 3.25], [0.07, 6.6, s * 3.25, 0]]) for (const y of [16.5, 17]) k.box('paint', x, y, z, w, 0.07, l, STEEL);
  },
};
/** The part that turns, built around its own pivot, which sits this high above the ground. */
const TURNING: Partial<Record<SiteKind, { y: number; z: number; build: Build }>> = {
  radar: { y: 17.6, z: 0, build(k) {
    k.box('paint', 0, 0, 0, 2.2, 1, 2.2, OLIVE); k.box('paint', 0, 0.9, -0.4, 1, 3.4, 1, OLIVE); const at = (x: number, y: number): P3 => [x, 4.9 + y, 1.1 - (x / 8) ** 2 * 1.9 - (y / 4.4) ** 2 * 0.7], n: P3 = [0, 0, -1];
    // A curved reflector made of slats, on a frame.
    for (let r = 0; r < 15; r++) { const y0 = -4 + r * 0.57, y1 = y0 + 0.34; for (let i = 0; i < 14; i++) { const x0 = -7.8 + (i * 15.6) / 14, x1 = x0 + 15.6 / 14; k.quad('paint', at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), n, WHITE); } }
    for (let i = 0; i <= 7; i++) { const x = -7.8 + (i * 15.6) / 7; for (let r = 0; r < 6; r++) { const a = at(x, -4.1 + r * 1.42), b = at(x, -4.1 + (r + 1) * 1.42); a[2] -= 0.12; b[2] -= 0.12; k.rod('paint', a, b, 0.11, 0.11, STEEL, 5, false); } }
    for (const s of [-1, 1]) k.rod('paint', [0, 1.2, 0], at(s * 5.4, -1), 0.13, 0.13, STEEL, 6); k.rod('paint', [0, 0.8, 0.6], [0, 3.4, 6.4], 0.16, 0.12, STEEL, 6); k.box('paint', 0, 3.2, 6.2, 2.6, 0.7, 0.7, DRAB); k.box('team', 0, 0.35, 1.13, 1.6, 0.3, 0.06, [1, 1, 1]);
  } },
  sam: { y: 1.75, z: -3, build(k) {
    k.rod('paint', [0, 0, 0], [0, 0.6, 0], 1.25, 1.15, OLIVE, 18); for (const s of [-1, 1]) k.box('paint', s * 1.05, 0.5, 0, 0.3, 1.5, 1.4, OLIVE, [1, 0.5]);
    k.place(0, 1.7, 0, 0, () => { k.box('paint', 0, -0.35, 1.2, 1.8, 0.25, 5.6, DRAB); for (const x of [-0.62, 0.62]) for (const y of [0.45, 1.65]) { k.rod('paint', [x, y, -2.6], [x, y, 5], 0.55, 0.55, OLIVE, 16); k.rod('paint', [x, y, 5], [x, y, 5.12], 0.6, 0.6, DARK, 16); for (const z of [-1.6, 1.2, 3.9]) k.rod('paint', [x, y, z], [x, y, z + 0.16], 0.6, 0.6, DRAB, 16, false); } }, -0.95);
  } },
  flak: { y: 1.1, z: 0, build(k) {
    k.rod('paint', [0, 0, 0], [0, 0.3, 0], 1.15, 1.05, OLIVE, 16); k.box('paint', 0, 0.3, -0.3, 1.1, 1.1, 1.9, OLIVE, [0.8, 0.8]); for (const s of [-1, 1]) { k.box('paint', s * 1.05, 0.35, 0.45, 0.9, 1.5, 0.08, DRAB, [0.8, 1]); k.rod('paint', [s * 0.32, 1, 0.3], [s * 0.32, 1, 1.5], 0.14, 0.12, DARK, 10); k.rod('paint', [s * 0.32, 1, 1.5], [s * 0.32, 1, 4.1], 0.075, 0.06, STEEL, 10); k.rod('paint', [s * 0.32, 1, 4.1], [s * 0.32, 1, 4.5], 0.11, 0.13, DARK, 10); k.box('paint', s * 0.78, 0.7, -0.3, 0.5, 0.55, 0.9, DRAB); }
    k.box('paint', 0, 0.3, -1.7, 0.6, 0.12, 0.6, DARK); k.box('paint', 0, 0.42, -1.95, 0.6, 0.6, 0.1, DARK);
  } },
};

interface Piece { site: GroundSite; whole: TransformNode; wreck: TransformNode; turret: TransformNode | null; /** Seconds since it was destroyed, or -1. */ gone: number }
interface Drawn { base: Base; root: TransformNode; pieces: Piece[] }
interface Burst { piece: Piece; target: number; at: Vec3; vel: Vec3; left: number; owed: number }

export class Bases {
  readonly casters: AbstractMesh[] = [];
  private scene: Scene; private drawn: Drawn[] = []; private bursts: Burst[] = []; private sam!: { still: { skin: Skin; mesh: Mesh[] }[]; top: { skin: Skin; mesh: Mesh[] }[] }; private raft: { skin: Skin; mesh: Mesh[] }[] | null = null; private skins: Record<Exclude<Skin, 'team'>, PBRMaterial>; private teams: PBRMaterial[];

  constructor(scene: Scene, surfaces: Surfaces) {
    this.scene = scene; const mat = (name: string, rough: number, metal: number) => { const m = new PBRMaterial(name, scene); m.albedoColor = Color3.White(); m.roughness = rough; m.metallic = metal; m.backFaceCulling = false; m.twoSidedLighting = true; return m; };
    const paint = mat('basepaint', 0.68, 0.05), concrete = mat('baseconcrete', 0.92, 0), iron = mat('baseiron', 0.6, 0.2); const g = grain(scene, surfaces, 'plate', 1.5); if (g) { const d = paint.detailMap; d.isEnabled = true; d.texture = g; d.diffuseBlendLevel = 0.6; d.bumpLevel = 0.6; d.roughnessBlendLevel = 0; }
    concrete.albedoTexture = surface(scene, 'concrete'); concrete.bumpTexture = surface(scene, 'concrete_n', false); iron.albedoTexture = surface(scene, 'iron'); iron.bumpTexture = surface(scene, 'iron_n', false); this.skins = { paint, concrete, iron };
    this.teams = TEAM_COLOURS.map((c, i) => { const m = mat(`baseteam${i}`, 0.55, 0); m.albedoColor = new Color3(...c); return m; });

    const kinds = Object.keys(FIXED) as SiteKind[], build = (f: Build) => { const k = new Kit(); f(k); return k; };
    const shapes = new Map(kinds.map((kind, i) => { const turn = TURNING[kind]; return [kind, { still: this.masters(build(FIXED[kind]), kind), turning: turn ? this.masters(build(turn.build), `${kind}-top`) : null, wreck: this.masters(build((k) => { FIXED[kind](k); if (turn) k.place(0.6, turn.y, turn.z, 0.7, () => turn.build(k), 0.35); }).burnt(TARGET_SIZE[kind], 20 + i), `${kind}-wreck`) }] as const; }));
    this.sam = { still: shapes.get('sam')!.still, top: shapes.get('sam')!.turning! };
    const scorch = this.scorch(), grounds = new Map<BaseKind, PBRMaterial>();
    for (const base of GROUND_BASES) {
      const root = new TransformNode(`base-${base.index}`, scene); root.position.set(base.pos.x, base.pos.y, base.pos.z); root.rotation.y = base.heading; const d: Drawn = { base, root, pieces: [] }; this.drawn.push(d);
      const own = GROUND_SITES.filter((s) => s.base === base.index); let floor = grounds.get(base.kind); if (!floor) grounds.set(base.kind, (floor = this.floor(base, own, surfaces)));
      const slab = CreateGround('basefloor', { width: FLOOR, height: FLOOR, subdivisions: 1 }, scene); slab.material = floor; slab.parent = root; slab.position.y = 0.12; slab.isPickable = false; slab.receiveShadows = true;
      const extras = build((k) => furnish(k, base.kind)); for (const { mesh, skin } of extras.meshes(`base${base.index}`, scene)) { mesh.material = this.skin(skin, base.team); mesh.parent = root; mesh.isPickable = false; mesh.receiveShadows = true; mesh.freezeWorldMatrix(); this.casters.push(mesh); }
      for (const site of own) {
        const s = shapes.get(site.kind)!, whole = new TransformNode(`target-${site.id}`, scene), wreck = new TransformNode(`wreck-${site.id}`, scene), turn = TURNING[site.kind]; let turret: TransformNode | null = null;
        for (const n of [whole, wreck]) { n.position.set(site.pos.x, site.pos.y + 0.1, site.pos.z); n.rotation.y = site.heading; } wreck.setEnabled(false);
        this.copy(s.still, whole, base.team); this.copy(s.wreck, wreck, base.team); if (turn && s.turning) { turret = new TransformNode('turret', scene); turret.parent = whole; turret.position.set(0, turn.y, turn.z); this.copy(s.turning, turret, base.team); }
        const size = TARGET_SIZE[site.kind], burn = scorch.createInstance('scorch'), w = Math.max(size.w, size.l) * 1.3 + 14; burn.parent = wreck; burn.position.y = 0.1; burn.scaling.set(w, 1, w); burn.isPickable = false;
        d.pieces.push({ site, whole, wreck, turret, gone: -1 });
      }
    }
  }
  /** A launcher that belongs to no base, for a race course. `afloat` puts it on a platform in the sea. */
  launcher(pos: Vec3, heading: number, afloat: boolean): TransformNode {
    const n = new TransformNode('battery', this.scene), top = new TransformNode('turret', this.scene), turn = TURNING.sam!; n.position.set(pos.x, pos.y + (afloat ? 5 : 0.1), pos.z); n.rotation.y = heading; this.copy(this.sam.still, n, 1); top.parent = n; top.position.set(0, turn.y, turn.z); this.copy(this.sam.top, top, 1);
    if (afloat) { if (!this.raft) { const k = new Kit(); k.box('concrete', 0, -3, 0, 17, 3, 25, STONE); for (const x of [-6.5, 6.5]) for (const z of [-10, 10]) k.rod('paint', [x, -16, z], [x, -2.9, z], 1.3, 1.3, [0.55, 0.3, 0.12], 14); k.box('paint', 0, -3.4, 0, 18, 0.5, 26, [0.8, 0.5, 0.05]); this.raft = this.masters(k, 'raft'); } this.copy(this.raft, n, 1); }
    return n;
  }
  private skin(s: Skin, team: Team): PBRMaterial { return s === 'team' ? this.teams[team] : this.skins[s]; }
  /** Hidden originals to copy from. A part in team colours needs one for each team. */
  private masters(k: Kit, name: string): { skin: Skin; mesh: Mesh[] }[] {
    return k.meshes(name, this.scene).map(({ skin, mesh }) => { mesh.isVisible = false; mesh.material = this.skin(skin, 0); mesh.receiveShadows = true; const all = [mesh]; if (skin === 'team') { const red = mesh.clone(`${name}-red`); red.makeGeometryUnique(); red.isVisible = false; red.material = this.teams[1]; red.receiveShadows = true; all.push(red); } return { skin, mesh: all }; });
  }
  private copy(from: { skin: Skin; mesh: Mesh[] }[], parent: TransformNode, team: Team): void { for (const { skin, mesh } of from) { const c = mesh[skin === 'team' ? team : 0].createInstance(parent.name); c.parent = parent; c.isPickable = false; if (parent.name !== 'turret') c.freezeWorldMatrix(); this.casters.push(c); } }

  private scorch(): Mesh {
    const S = 256, t = new DynamicTexture('scorch', { width: S, height: S }, this.scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D, r = rng(6); c.clearRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) { const a = r() * 6.283, d = r() ** 1.3 * S * 0.4, s = (S * 0.12 + r() * S * 0.1) * (1 - d / S); const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, 'rgba(14,12,10,0.16)'); g.addColorStop(1, 'rgba(14,12,10,0)'); c.fillStyle = g; c.fillRect(x - s, y - s, s * 2, s * 2); }
    t.hasAlpha = true; t.update(true); const m = new PBRMaterial('scorch', this.scene); m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.metallic = 0; m.roughness = 1; m.zOffset = -3; const g = CreateGround('scorch', { width: 1, height: 1 }, this.scene); g.material = m; g.isVisible = false; return g;
  }
  /** Gravel, roads and hard standings, painted from the layout. Fades out toward the edge into whatever the map has there. */
  private floor(base: Base, sites: GroundSite[], surfaces: Surfaces): PBRMaterial {
    const S = 1024, t = new DynamicTexture(`floor-${base.kind}`, { width: S, height: S }, this.scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D, r = rng(30 + base.kind.length), k = S / FLOOR; c.clearRect(0, 0, S, S); c.translate(S / 2, S / 2); c.scale(k, -k); // Metres from here on, z upward
    const local = (s: GroundSite): [number, number] => { const x = s.pos.x - base.pos.x, z = s.pos.z - base.pos.z, cs = Math.cos(base.heading), sn = Math.sin(base.heading); return [x * cs - z * sn, x * sn + z * cs]; };
    const blob = (x: number, z: number, s: number, col: string, a: number) => { const g = c.createRadialGradient(x, z, 0, x, z, s); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.6, `rgba(${col},${a * 0.75})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - s, z - s, s * 2, s * 2); };
    for (let i = 0; i < 900; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 112; blob(Math.cos(a) * d, Math.sin(a) * d, 9 + r() * 14, r() < 0.5 ? '142,130,106' : '122,112,92', 0.2); }
    c.lineCap = 'round'; const road = (x0: number, z0: number, x1: number, z1: number) => { for (const [w, col] of [[9, 'rgba(118,108,90,0.55)'], [7, 'rgba(96,90,78,0.9)']] as [number, string][]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, z0); c.quadraticCurveTo((x0 + x1) / 2, z0, x1, z1); c.stroke(); } c.strokeStyle = 'rgba(58,54,48,0.4)'; c.lineWidth = 0.8; for (const o of [-1.5, 1.5]) { c.beginPath(); c.moveTo(x0, z0 + o); c.quadraticCurveTo((x0 + x1) / 2 + o, z0 + o, x1 + o, z1); c.stroke(); } };
    road(0, -128, 0, 42); for (const s of sites) { const [x, z] = local(s); road(0, z > 40 ? 40 : z < -40 ? -40 : 0, x, z); }
    for (const s of sites) { const [x, z] = local(s), size = TARGET_SIZE[s.kind], w = size.w + 9, l = size.l + 9; c.save(); c.translate(x, z); c.rotate(-(s.heading - base.heading)); c.fillStyle = 'rgb(134,130,120)'; c.fillRect(-w / 2, -l / 2, w, l); c.strokeStyle = 'rgba(70,68,62,0.55)'; c.lineWidth = 0.22; for (let q = -w / 2; q <= w / 2; q += 4.5) { c.beginPath(); c.moveTo(q, -l / 2); c.lineTo(q, l / 2); c.stroke(); } for (let q = -l / 2; q <= l / 2; q += 4.5) { c.beginPath(); c.moveTo(-w / 2, q); c.lineTo(w / 2, q); c.stroke(); } for (let i = 0; i < 26; i++) blob((r() - 0.5) * w, (r() - 0.5) * l, 0.8 + r() * 2.6, '40,38,34', 0.22); c.restore(); }
    c.setTransform(1, 0, 0, 1, 0, 0); t.hasAlpha = true; t.update(true); t.anisotropicFilteringLevel = 16; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    const m = new PBRMaterial(`floor-${base.kind}`, this.scene); m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.metallic = 0; m.roughness = 0.95; m.zOffset = -2;
    const g = grain(this.scene, surfaces, 'asphalt', 2); if (g) { g.uScale = g.vScale = FLOOR / 6; m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.7; m.detailMap.bumpLevel = 0.9; m.detailMap.roughnessBlendLevel = 0; } return m;
  }

  /** Something the match reports: a burst from a flak gun, or a missile leaving a launcher. */
  event(e: GameEvent, effects: Effects): void {
    if (e.t !== 'shipGun' && e.t !== 'shipLaunch') return; const piece = this.piece(e.ship); if (!piece) return;
    if (e.t === 'shipLaunch') effects.shipLaunch(e.pos); else this.bursts.push({ piece, target: e.target, at: { ...e.at }, vel: { ...e.vel }, left: e.time, owed: 0 });
  }
  private piece(id: number): Piece | undefined { const s = GROUND_SITES[id - GROUND_ID]; return s && this.drawn[s.base]?.pieces.find((p) => p.site.id === id); }
  /** Show each target as it is now. Pass none to make everything whole again. */
  sync(targets: { id: number; health: number }[], effects: Effects, dt: number): void {
    for (const d of this.drawn) for (const p of d.pieces) {
      const health = targets[p.site.id - GROUND_ID]?.health ?? 1, down = health <= 0; if (down !== p.gone >= 0) { p.gone = down ? 0 : -1; p.whole.setEnabled(!down); p.wreck.setEnabled(down); } if (dt <= 0) continue;
      const { x, y, z } = p.site.pos, big = BIG[p.site.kind] ?? 0.35, size = TARGET_SIZE[p.site.kind];
      // A blaze that dies down, so that a whole base alight does not use up all the smoke there is.
      if (down) { p.gone += dt; const k = Math.max(p.gone < 30 ? 1 : 1 - (p.gone - 30) / 25, big > 0.8 ? 0.3 : 0); if (k > 0) effects.shipFire(v3(x, y + size.h * 0.12, z), big * k, dt * (0.25 + 0.6 * k)); }
      else if (health < 0.5) effects.shipFire(v3(x, y + size.h * 0.75, z), big * 0.4, dt * 0.5);
    }
  }
  update(dt: number, eye: Vec3, jets: JetSnap[], effects: Effects): void {
    for (const d of this.drawn) {
      const on = Math.hypot(d.base.pos.x - eye.x, d.base.pos.z - eye.z) < 12500; if (d.root.isEnabled(false) !== on) { d.root.setEnabled(on); for (const p of d.pieces) { p.whole.setEnabled(on && p.gone < 0); p.wreck.setEnabled(on && p.gone >= 0); } }
      for (const p of d.pieces) if (p.site.kind === 'radar' && p.turret) p.turret.rotation.y += dt * 1.1;
    }
    for (const b of this.bursts) {
      b.left -= dt; const { site, turret, gone } = b.piece; if (gone >= 0) { b.left = 0; continue; } const j = jets.find((o) => o.id === b.target && o.alive); if (j) { b.at = { ...j.pos }; b.vel = { ...j.vel }; } else addScaled(b.at, b.vel, dt);
      const from = v3(site.pos.x, site.pos.y + MUZZLE.flak - 1, site.pos.z), aim = gunAim(from, b.at, b.vel, GUN.speed); if (turret) { const yaw = Math.atan2(aim.x, aim.z) - site.heading, turn = Math.atan2(Math.sin(yaw - turret.rotation.y), Math.cos(yaw - turret.rotation.y)); turret.rotation.y += turn * (1 - Math.exp(-dt * 16)); turret.rotation.x = -Math.asin(aim.y) * 0.8; }
      b.owed += dt * 30; while (b.owed >= 1) { b.owed--; effects.shipTracer(addScaled({ ...from }, aim, 4.6), scale(aim, GUN.speed)); }
    }
    if (this.bursts.length) this.bursts = this.bursts.filter((b) => b.left > 0);
  }
  /** Guns that are firing now, for the sound. */
  firing(): Vec3[] { return this.bursts.map((b) => b.piece.site.pos); }
  /** Lets the loading screen draw what only shows once something has burned. */
  wreckAll(on: boolean, effects: Effects): void { this.sync(on ? GROUND_SITES.map((s) => ({ id: s.id, health: 0 })) : [], effects, 0); }
  /** Hold all fire. */
  still(): void { this.bursts = []; }
  clear(effects: Effects): void { this.bursts = []; this.sync([], effects, 0); }
}
/** Size of the fire on a wreck. Kinds that are not listed get a small one. */
const BIG: Partial<Record<SiteKind, number>> = { fuel: 1.5, depot: 1.3, bunker: 1.2, radar: 0.9 };
/** Metres across of the painted ground. */
const FLOOR = CLEARING_RADIUS * 1.8;

/** Fence, lights, containers and stores: things that make a base look lived in and cannot be hit. */
function furnish(k: Kit, kind: BaseKind): void {
  const E = 118, r = rng(kind.length * 7), post = (x: number, z: number) => k.rod('paint', [x, 0, z], [x, 2.6, z], 0.06, 0.06, STEEL, 5, false);
  for (const [ax, az, bx, bz] of [[-E, -E, -9, -E], [9, -E, E, -E], [E, -E, E, E], [E, E, -E, E], [-E, E, -E, -E]]) { const n = Math.round(Math.hypot(bx - ax, bz - az) / 7); for (let i = 0; i <= n; i++) post(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n); for (const y of [0.5, 1.3, 2.1, 2.5]) k.rod('paint', [ax, y, az], [bx, y, bz], 0.03, 0.03, STEEL, 3, false); }
  k.box('concrete', 13, 0, -E + 5, 5, 3, 5, PALE); k.box('concrete', 13, 3, -E + 5, 6, 0.3, 6, STONE); k.box('paint', 10.48, 1.3, -E + 5, 0.1, 1, 3.4, GLASS); k.box('paint', 0, 1, -E, 17, 0.16, 0.16, [0.6, 0.08, 0.05]);
  for (const [x, z] of [[-100, -96], [100, -96], [100, 100], [-100, 100]]) { k.rod('paint', [x, 0, z], [x, 14, z], 0.22, 0.12, STEEL, 8); k.box('paint', x, 14, z, 2.6, 0.5, 0.6, PALE); }
  const spots: Record<BaseKind, [number, number][]> = { radar: [[-58, -40], [-52, -72]], fuel: [[-70, -30], [40, 66]], command: [[52, -30], [40, 74]] };
  for (const [x, z] of spots[kind]) { for (let i = 0; i < 3; i++) { const col = ([[0.18, 0.2, 0.11], [0.3, 0.14, 0.08], [0.16, 0.2, 0.24]] as P3[])[Math.floor(r() * 3)]; k.box('iron', x + i * 3, 0, z, 2.5, 2.6, 6.1, col); if (i < 2 && r() < 0.6) k.box('iron', x + i * 3, 2.6, z, 2.5, 2.6, 6.1, OLIVE); } for (let i = 0; i < 7; i++) k.box('paint', x - 4 - (i % 3) * 1.4, i > 4 ? 0.9 : 0, z + Math.floor((i % 5) / 3) * 1.4, 1.2, 0.9, 1.2, i % 2 ? WOOD : OLIVE); }
  for (let i = 0; i < 9; i++) k.rod('paint', [-20 + (i % 5) * 0.9, 0, -88 - Math.floor(i / 5) * 0.9], [-20 + (i % 5) * 0.9, 1, -88 - Math.floor(i / 5) * 0.9], 0.34, 0.34, i % 3 ? OLIVE : [0.35, 0.1, 0.05], 10);
}
