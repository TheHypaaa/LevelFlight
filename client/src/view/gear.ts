/** Tail hooks for every jet, and simple landing gear for the ones whose model has none. */
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { GEAR_HEIGHT, type JetId } from '@levelflight/shared';

interface Layout { nose: number; main: [number, number]; top: number; hook: [number, number] }
/** Nose leg z, main leg x and z, height where the legs leave the body, and the hook's hinge y and z. */
const LAYOUT: Record<JetId, Layout> = {
  falcon: { nose: 3, main: [1.18, -0.8], top: -0.7, hook: [-1.04, -2.8] }, eagle: { nose: 4.1, main: [1.33, -1.3], top: -0.7, hook: [-0.44, -5.7] },
  flanker: { nose: 4.7, main: [2.25, -1.15], top: -0.5, hook: [-0.02, -5.6] }, raptor: { nose: 5.4, main: [1.6, -1.2], top: -0.7, hook: [-0.3, -7.1] },
  lightning: { nose: 5.1, main: [1.95, -0.7], top: -0.4, hook: [-0.5, -3] },
  harrier: { nose: 2.3, main: [0.2, -1.1], top: -0.6, hook: [-0.5, -3] },
  widow: { nose: 7.6, main: [1.9, -1.1], top: -0.45, hook: [-0.32, -6.2] },
  hornet: { nose: 5.5, main: [1.6, -1.1], top: -0.6, hook: [-0.55, -5.4] },
  typhoon: { nose: 4.4, main: [1.9, -1.2], top: -0.6, hook: [-0.42, -3.85] },
  rafale: { nose: 3.7, main: [1.23, -0.93], top: -0.6, hook: [-0.72, -3.4] },
  rafalec: { nose: 3.7, main: [1.23, -0.93], top: -0.6, hook: [-0.72, -3.4] },
  gripen: { nose: 3.95, main: [1.09, -0.94], top: -0.6, hook: [-0.9, -4.4] },
  shenyang: { nose: 5.6, main: [2.45, -1.6], top: -0.3, hook: [0.04, -5.6] },
  felon: { nose: 5.3, main: [1.9, -1], top: -0.6, hook: [-0.2, -6.3] },
  apache: { nose: 3, main: [1, 1], top: -1, hook: [-0.5, -4] }, alligator: { nose: 3, main: [1.2, -1], top: -1, hook: [-0.5, -4] },
  comanche: { nose: -5.6, main: [1, 1.5], top: -0.5, hook: [-0.5, -4] },
  b21: { nose: 7.2, main: [4.62, -0.74], top: -0.5, hook: [-0.5, -4] }, // It has no hook
  raider: { nose: 7.2, main: [4.62, -0.74], top: -0.5, hook: [-0.5, -4] },
  osprey: { nose: 5.7, main: [2, -1.97], top: -0.7, hook: [-0.5, -4] },
  // These never land
  sentry: { nose: 17, main: [3.6, -0.5], top: -2, hook: [0, -10] },
  pegasus: { nose: 17, main: [4.6, -2], top: -2.4, hook: [0, -10] },
  fury: { nose: 2, main: [0.6, -0.8], top: -0.3, hook: [0, -2] }, hunter: { nose: 3, main: [1.6, -1], top: -0.4, hook: [0, -3] }, shahed: { nose: 1, main: [0.4, -1], top: 0, hook: [0, -1] },
};
const HOOK_LENGTH = 3;

export class GearKit {
  private masters: Record<'leg' | 'tyre' | 'hub' | 'bar' | 'point', Mesh>; private scene: Scene;
  constructor(scene: Scene) {
    this.scene = scene;
    const mat = (name: string, c: [number, number, number], rough: number, metal: number) => { const m = new PBRMaterial(name, scene); m.albedoColor = new Color3(...c); m.roughness = rough; m.metallic = metal; return m; };
    const white = mat('gearleg', [0.62, 0.64, 0.65], 0.45, 0.2), rubber = mat('tyre', [0.022, 0.022, 0.024], 0.9, 0), steel = mat('hook', [0.09, 0.09, 0.095], 0.5, 0.6), stripe = mat('hookend', [0.75, 0.75, 0.72], 0.6, 0.1);
    const cyl = (name: string, m: PBRMaterial, height: number, diameter: number, tessellation = 14) => { const c = CreateCylinder(name, { height, diameter, tessellation }, scene); c.material = m; c.isVisible = false; c.isPickable = false; return c; };
    this.masters = { leg: cyl('leg', white, 1, 0.16), tyre: cyl('tyre', rubber, 0.26, 1, 24), hub: cyl('hub', white, 0.28, 0.5, 16), bar: cyl('bar', steel, 1, 0.13), point: cyl('point', stripe, 1, 0.17) };
  }
  private piece(kind: keyof GearKit['masters'], parent: TransformNode, out: AbstractMesh[]): AbstractMesh { const i = this.masters[kind].createInstance(kind); i.parent = parent; i.isPickable = false; out.push(i); return i; }

  /** `legs` is false for models that bring their own gear. */
  fit(id: JetId, root: TransformNode, legs: boolean): { meshes: AbstractMesh[]; update(gear: number, hook: boolean): void } {
    const l = LAYOUT[id], meshes: AbstractMesh[] = [], folding: TransformNode[] = [], node = (x: number, y: number, z: number) => { const n = new TransformNode('gear', this.scene); n.parent = root; n.position.set(x, y, z); return n; };
    if (legs) for (const [x, z, r] of [[0, l.nose, 0.3], [l.main[0], l.main[1], 0.4], [-l.main[0], l.main[1], 0.4]]) {
      const n = node(x, l.top, z), axle = -GEAR_HEIGHT - l.top + r, leg = this.piece('leg', n, meshes); leg.scaling.y = -axle + 0.1; leg.position.y = axle / 2 + 0.05;
      const brace = this.piece('leg', n, meshes), run = -axle * 0.75; brace.scaling.set(0.6, Math.hypot(run, run), 0.6); brace.rotation.x = Math.PI / 4; brace.position.set(0, -run / 2, -run / 2 * (z > 0 ? 1 : -1)); if (z <= 0) brace.rotation.x = -Math.PI / 4;
      for (const side of x === 0 ? [-0.2, 0.2] : [Math.sign(x) * 0.24]) for (const kind of ['tyre', 'hub'] as const) { const w = this.piece(kind, n, meshes); w.rotation.z = Math.PI / 2; w.scaling.set(r * 2, x === 0 ? 0.7 : 1, r * 2); w.position.set(side, axle, 0); }
      folding.push(n);
    }
    const hinge = node(0, l.hook[0], l.hook[1]), bar = this.piece('bar', hinge, meshes), end = this.piece('point', hinge, meshes);
    bar.rotation.x = end.rotation.x = Math.PI / 2; bar.scaling.y = HOOK_LENGTH; bar.position.z = -HOOK_LENGTH / 2; end.scaling.y = 0.5; end.position.z = -HOOK_LENGTH + 0.1;
    const lowered = -Math.asin((GEAR_HEIGHT + l.hook[0] - 0.1) / HOOK_LENGTH); let at = 0, shown = -1;
    hinge.setEnabled(false);
    return {
      meshes,
      update: (gear, hook) => {
        if (gear !== shown) { shown = gear; const a = (1 - gear) * 1.65; for (const n of folding) { n.setEnabled(gear > 0.03); n.rotation.x = -a; } }
        at += ((hook ? 1 : 0) - at) * 0.08; const out = at > 0.02; if (hinge.isEnabled(false) !== out) hinge.setEnabled(out); hinge.rotation.x = lowered * at;
      },
    };
  }
}
