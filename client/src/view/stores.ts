/** The weapons themselves: hung under a jet as its loadout says, and in flight. Shapes are made in code, in metres. */
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type JetId, type Loadout, MISSILES, type MissileType, type PilotJet, isCrewed, STORES, type StoreId, stationsOf } from '@levelflight/shared';
import { type P3, loft, ring, solid } from './geometry.ts';
import { warm } from './heat.ts';

/**
 * Where each station is on the model, in the order of `STATIONS`, on the right side: x right, y up, z forward from the centre.
 * `at` is where the top of the store sits, or its middle on a wingtip or side rail (`tip`). `pylon` is how far it hangs below the wing, when the model has no pylon of its own.
 * `arm` is how far a rail reaches in to the side of the body, for one that hangs beside it.
 * `inside` is a place in a weapon bay whose doors open, so its stores are drawn only then. A station inside a bay that never opens is null.
 */
interface Point { at: P3; pylon?: number; tip?: boolean; inside?: boolean; arm?: number }
export const POINTS: Record<PilotJet, (Point | null)[]> = {
  falcon: [{ at: [4.83, -0.19, -1.48], tip: true }, { at: [3.915, -0.53, -1.68] }, { at: [2.985, -0.53, -1.06] }, { at: [1.95, -0.56, -0.75], pylon: 0.36 }, { at: [0, -1.22, -0.6], pylon: 0.2 }],
  eagle: [{ at: [3.33, 0.015, 0], tip: true }, { at: [2.49, 0.015, 0], tip: true }, { at: [1.17, -0.65, 2.32] }, { at: [1.07, -0.785, -3.78] }, { at: [2.945, -0.23, -1.5] }, { at: [0, -0.65, -0.3], pylon: 0.12 }],
  flanker: [{ at: [7.49, 0.455, -2.6], tip: true }, { at: [6.255, 0.222, -2.77] }, { at: [4.675, 0.222, -1.54] }, { at: [1.215, -0.85, -0.6], pylon: 0.12 }, { at: [0, 0.06, -0.6], pylon: 0.2 }],
  raptor: [null, null, { at: [3.2, -0.4, -1], pylon: 0.42 }, { at: [4.75, -0.39, -1.5], pylon: 0.38 }],
  felon: [null, null, null, { at: [3.9, -0.5, -2.1], pylon: 0.4 }, { at: [5.3, -0.46, -2.9], pylon: 0.36 }],
  widow: [{ at: [0.27, -0.12, 5.2], inside: true }, { at: [0.32, 0.03, 1.65], inside: true }, { at: [3.4, -0.52, -0.75], pylon: 0.42 }, { at: [4.9, -0.42, -0.95], pylon: 0.38 }],
  // The missiles in its side bays are drawn outside, on the rails that swing them out
  shenyang: [{ at: [2.22, -0.18, 1.95], inside: true }, { at: [0.92, -0.215, 0], inside: true }, { at: [4.1, -0.04, -1.5], pylon: 0.42 }, { at: [5.6, 0.03, -2], pylon: 0.38 }],
  hornet: [{ at: [6.56, 0.11, -1.42], tip: true }, { at: [4.49, -0.11, -1.3] }, { at: [3.51, -0.325, -0.9] }, { at: [2.34, -0.285, -0.5] }, { at: [1.285, -0.917, -1.08] }, { at: [0, -0.655, 1.5] }],
  lightning: [{ at: [0.6, -0.6, 1.35], inside: true }, { at: [0.95, -0.36, 1], inside: true }, { at: [2.45, -0.42, -0.5], pylon: 0.44 }, { at: [3.9, -0.31, -0.7], pylon: 0.38 }],
  typhoon: [{ at: [4.69, -0.6, -2.9] }, { at: [3.79, -0.735, -1.93] }, { at: [2.89, -0.66, -1.05] }, { at: [1.55, -0.95, 1.62] }, { at: [0.945, -0.57, -3.28] }, { at: [0, -1.07, -0.95] }],
  rafale: [{ at: [5.46, -0.69, -2.9], tip: true }, { at: [4.375, -0.64, -2.55] }, { at: [3.315, -0.66, -2] }, { at: [2.2, -0.535, -1.22] }, { at: [1.46, -0.645, -2.7] }, { at: [0, -0.835, 0.3] }],
  rafalec: [{ at: [5.46, -0.69, -2.9], tip: true }, { at: [4.375, -0.64, -2.55] }, { at: [3.315, -0.66, -2] }, { at: [2.2, -0.535, -1.22] }, { at: [1.46, -0.645, -2.7] }, { at: [0, -0.835, 0.3] }],
  gripen: [{ at: [4.395, -0.41, -2.9], tip: true }, { at: [2.955, -0.655, -1.95] }, { at: [2, -0.645, -1.13] }, { at: [0.46, -1.055, -0.75] }, { at: [0, -1.085, -0.65] }],
  // Two launchers one behind the other in the bay, each with two weapons on either side
  b21: [{ at: [0.62, 0.05, 1.7], inside: true }, { at: [0.62, 0.05, -1.6], inside: true }],
  harrier: [{ at: [3.96, -0.96, -1.4], pylon: 0.34 }, { at: [3.2, -0.82, -1], pylon: 0.38 }, { at: [1.9, -0.6, -0.4], pylon: 0.42 }],
  osprey: [{ at: [1.86, -0.42, 1.66], arm: 0.55 }, { at: [2.02, -0.4, -4.95], arm: 0.55 }, { at: [0.36, -0.86, -6.2], inside: true }],
};

type Tone = [number, number, number];
const WHITE: Tone = [0.62, 0.63, 0.64], GREY: Tone = [0.36, 0.38, 0.4], DARK: Tone = [0.045, 0.047, 0.05], OLIVE: Tone = [0.13, 0.15, 0.085], GLASS: Tone = [0.02, 0.022, 0.03], BAND: Tone = [0.55, 0.38, 0.03];
type Kind = Exclude<StoreId, 'empty'> | 'rocket' | 'torpedo';
/** Radius of each, for hanging it by its top. */
const GIRTH: Record<Kind, number> = { heat: 0.07, radar: 0.09, antiship: 0.18, agm: 0.155, bomb: 0.17, rockets: 0.2, flares: 0.16, rocket: 0.05, torpedo: 0.17 };
/** Drawn this much larger in flight, so it can be seen. */
const IN_FLIGHT = 1.5;

/** Everything hung on one jet. */
export interface Rack { meshes: AbstractMesh[]; /** Leave only this many of each weapon in place. */ left(ammo: number[]): void; show(on: boolean): void; /** Show what hangs in the weapon bays, while their doors are open. */ bay(open: boolean): void; dispose(): void }

export class Armoury {
  private masters = new Map<string, Mesh>(); private paint: PBRMaterial; private scene: Scene;
  constructor(scene: Scene) {
    this.scene = scene; const m = (this.paint = new PBRMaterial('stores', scene)); warm([m]); m.metallic = 0.15; m.roughness = 0.5; m.backFaceCulling = false; m.twoSidedLighting = true; // Colours are in the points of the mesh
  }

  /** One weapon in flight. */
  fly(type: MissileType): InstancedMesh {
    const i = this.master(MISSILES[type].class === 'rocket' ? 'rocket' : MISSILES[type].key).createInstance('weapon'); i.isPickable = false; i.scaling.setAll(type === 5 ? 2.2 : IN_FLIGHT); return i;
  }
  /** Hang a loadout on a jet. `own` gives it meshes of its own, for the view from the cockpit. */
  hang(jet: JetId, loadout: Loadout, onto: TransformNode, own = false): Rack {
    const holder = new TransformNode('stores', this.scene), meshes: AbstractMesh[] = [], hung: { w: MissileType; mesh: AbstractMesh; share: number }[] = []; holder.parent = onto; const bay = new TransformNode('bay', this.scene); bay.parent = holder; bay.setEnabled(false); let into = holder;
    const put = (kind: string, x: number, y: number, z: number): AbstractMesh => { const master = this.master(kind), m = own ? master.clone('store', into) : master.createInstance('store'); m.parent = into; m.position.set(x, y, z); m.isVisible = true; m.isPickable = false; meshes.push(m); return m; };
    if (isCrewed(jet)) stationsOf(jet).forEach((s, i) => {
      const p = POINTS[jet][i], id = loadout[i], n = s.fits[id] ?? 0; if (!p || id === 'empty' || !n) return;
      into = p.inside ? bay : holder; const [x, y, z] = p.at, r = GIRTH[id], pods = id === 'rockets' || id === 'flares', sides = x ? [1, -1] : [1], weapon = STORES[id].weapon;
      for (const side of sides) {
        const each = pods ? 1 : Math.floor(n / sides.length) + (side > 0 ? n % sides.length : 0); if (!each) continue;
        if (p.arm) put(`arm${p.arm}`, (x - p.arm / 2) * side, y + 0.05, z);
        if (p.pylon) put(`pylon${p.pylon}`, x * side, y, z);
        for (let k = 0; k < each; k++) {
          const off = each > 1 ? (k - (each - 1) / 2) * (r * 2 + 0.16) : 0, m = put(id, x * side + off + (p.tip ? r * 0.6 * side : 0), p.tip ? y : y - r, z); if (!p.tip && id === 'heat') m.rotation.z = Math.PI / 4;
          if (weapon !== null) hung.push({ w: weapon, mesh: m, share: pods ? n / sides.length : 1 });
        }
      }
    });
    return {
      meshes, show: (on) => holder.setEnabled(on), bay: (open) => { if (bay.isEnabled(false) !== open) bay.setEnabled(open); }, dispose: () => holder.dispose(),
      left: (ammo) => { const used = new Map<MissileType, number>(); for (const h of hung) { const at = used.get(h.w) ?? 0; h.mesh.setEnabled(h.share > 1 || at < (ammo[h.w] ?? 0)); used.set(h.w, at + h.share); } }, // Pods stay on when they are empty
    };
  }

  private master(kind: string): Mesh {
    let m = this.masters.get(kind); if (m) return m; const s = this.scene, parts: Mesh[] = [];
    const tint = (mesh: Mesh, c: Tone) => { const n = mesh.getTotalVertices(), col = new Float32Array(n * 4); for (let i = 0; i < n; i++) col.set([...c, 1], i * 4); mesh.setVerticesData('color', col); parts.push(mesh); return mesh; };
    /** Round body from a list of [z, radius], nose first. */
    const body = (line: [number, number][], c: Tone) => tint(loft('body', s, line.slice().reverse().map(([z, r]) => ring(z, 0, 0, r, r, 2, 16))), c);
    /** Four fins in a cross, turned by `turn`. Root and tip are [front, back]. */
    const fins = (r: number, out: number, root: [number, number], tip: [number, number], c: Tone, turn = Math.PI / 4, count = 4) => {
      for (let i = 0; i < count; i++) {
        const a = turn + (i / count) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), t = 0.012, at = (d: number, z: number, k: number): P3 => [x * d - y * t * k, y * d + x * t * k, z], e = r + out;
        tint(solid('fin', s, [1, -1].flatMap((k) => [[at(r * 0.8, root[0], k), at(e, tip[0], k), at(e, tip[1], k)], [at(r * 0.8, root[0], k), at(e, tip[1], k), at(r * 0.8, root[1], k)]] as P3[][])), c);
      }
    };
    const box = (w: number, h: number, l: number, x: number, y: number, z: number, c: Tone) => { const b = CreateBox('part', { width: w, height: h, depth: l }, s); b.position.set(x, y, z); b.bakeCurrentTransformIntoVertices(); tint(b, c); };
    if (kind === 'heat') {
      body([[1.5, 0.02], [1.47, 0.045], [1.4, 0.062]], GLASS); body([[1.4, 0.064], [1.05, 0.064]], DARK); body([[1.05, 0.064], [-1.5, 0.064]], WHITE); body([[0.42, 0.066], [0.34, 0.066]], BAND);
      fins(0.064, 0.12, [1.12, 0.95], [1.0, 0.94], DARK); fins(0.064, 0.2, [-0.95, -1.48], [-1.2, -1.5], GREY);
    } else if (kind === 'radar') {
      body([[1.83, 0.008], [1.72, 0.03], [1.55, 0.06], [1.33, 0.085]], WHITE); body([[1.33, 0.089], [-1.83, 0.089]], WHITE); body([[0.95, 0.091], [0.87, 0.091]], BAND); fins(0.089, 0.2, [0.05, -0.35], [-0.28, -0.35], GREY); fins(0.089, 0.24, [-1.35, -1.72], [-1.5, -1.68], GREY);
    } else if (kind === 'antiship') {
      body([[2.2, 0.03], [2.16, 0.08], [2.05, 0.13], [1.85, 0.165]], DARK); body([[1.85, 0.172], [-1.3, 0.172], [-2.05, 0.14], [-2.2, 0.12]], WHITE); body([[1.2, 0.175], [1.1, 0.175]], BAND); body([[0.75, 0.175], [0.7, 0.175]], DARK);
      fins(0.172, 0.3, [0.35, -0.45], [0.02, -0.32], WHITE); fins(0.15, 0.24, [-1.62, -2.05], [-1.82, -2.05], GREY); box(0.18, 0.12, 0.8, 0, -0.19, -0.55, GREY);
    } else if (kind === 'agm') {
      body([[1.25, 0.04], [1.21, 0.09], [1.12, 0.128]], GLASS); body([[1.12, 0.15], [-1.2, 0.15], [-1.25, 0.11]], OLIVE); body([[0.8, 0.153], [0.72, 0.153]], BAND); fins(0.15, 0.2, [0.05, -1.0], [-0.72, -1.0], OLIVE); fins(0.15, 0.2, [-1.04, -1.24], [-1.04, -1.24], DARK);
    } else if (kind === 'bomb') {
      body([[1.68, 0.02], [1.66, 0.05], [1.58, 0.052]], GLASS); body([[1.58, 0.05], [1.2, 0.06], [1.15, 0.09], [0.95, 0.09]], GREY); body([[0.95, 0.09], [0.7, 0.135], [0.35, 0.165], [-0.2, 0.17], [-0.7, 0.14], [-1.0, 0.1]], OLIVE); body([[-1.0, 0.1], [-1.65, 0.1]], GREY);
      body([[0.62, 0.147], [0.55, 0.153]], BAND); fins(0.08, 0.2, [1.12, 0.98], [1.06, 0.98], GREY); fins(0.1, 0.28, [-1.15, -1.62], [-1.38, -1.66], GREY);
    } else if (kind === 'rockets') {
      body([[0.95, 0.17], [0.9, 0.197], [-0.85, 0.197], [-0.95, 0.17]], GREY); body([[0.956, 0.16], [0.95, 0.165]], DARK); body([[-0.95, 0.165], [-0.956, 0.16]], DARK);
      for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI * 2, d = i === 6 ? 0 : 0.105, b = loft('tip', s, [ring(0.95, Math.cos(a) * d, Math.sin(a) * d, 0.034, 0.034, 2, 8), ring(1.03, Math.cos(a) * d, Math.sin(a) * d, 0.006, 0.006, 2, 8)]); tint(b, OLIVE); }
    } else if (kind === 'flares') {
      body([[1.0, 0.03], [0.85, 0.11], [0.6, 0.155]], GREY); body([[0.6, 0.155], [-0.6, 0.155], [-0.95, 0.09]], GREY); for (let i = 0; i < 5; i++) for (const x of [-0.05, 0.05]) box(0.075, 0.03, 0.14, x, -0.145, 0.42 - i * 0.2, DARK);
    } else if (kind === 'rocket') { body([[0.7, 0.006], [0.55, 0.035]], OLIVE); body([[0.55, 0.036], [-0.7, 0.036]], GREY); fins(0.036, 0.09, [-0.52, -0.68], [-0.62, -0.7], DARK); }
    else if (kind === 'torpedo') { // With the small parachute that slows its fall
      body([[1.36, 0.06], [1.33, 0.12], [1.26, 0.16]], DARK); body([[1.26, 0.165], [-0.9, 0.165], [-1.25, 0.09]], OLIVE); body([[0.7, 0.168], [0.6, 0.168]], BAND); body([[0.1, 0.168], [0.04, 0.168]], DARK); fins(0.1, 0.15, [-0.95, -1.28], [-1.05, -1.28], GREY);
      body([[-1.3, 0.14], [-1.42, 0.14]], DARK); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); tint(solid('cord', s, [[[x * 0.1, y * 0.1, -1.35], [x * 0.39, y * 0.39, -3.2], [x * 0.39 + y * 0.02, y * 0.39 - x * 0.02, -3.2]]]), WHITE); } body([[-3.75, 0.04], [-3.71, 0.2], [-3.58, 0.34], [-3.38, 0.41], [-3.2, 0.4]].reverse() as [number, number][], WHITE);
    } else if (kind.startsWith('arm')) { box(Number(kind.slice(3)) + 0.7, 0.1, 0.5, 0, 0, 0, GREY); }
    else { // A pylon: `kind` carries how far it reaches up
      const h = Number(kind.slice(5)) + 0.03, side = (z: number, y: number, x: number): P3 => [x, y, z], f: [number, number, number][] = [[0.75, 0, 0], [0.95, h, 0], [0.45, h, 0.05], [-0.75, h, 0.04], [-1.0, h, 0], [-0.8, 0, 0], [0.3, 0, 0.05], [-0.4, 0, 0.05]];
      const tri = (k: number): P3[][] => ([[0, 1, 2], [0, 2, 6], [6, 2, 3], [6, 3, 7], [7, 3, 4], [7, 4, 5]] as const).map((t) => t.map((i) => side(f[i][0], f[i][1], f[i][2] * k))); tint(solid('pylon', s, [...tri(1), ...tri(-1)]), GREY); box(0.07, 0.05, 1.5, 0, 0, -0.02, DARK);
    }
    m = Mesh.MergeMeshes(parts, true, true)!; m.name = `store-${kind}`; m.material = this.paint; m.isVisible = false; m.isPickable = false; this.masters.set(kind, m); return m;
  }
}
