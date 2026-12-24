/** Shot-down jets: they tumble out of the sky on fire, shed pieces, and hit the ground. */
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type JetSnap, type Quat, type Terrain, type Vec3, add, addScaled, qAxis, qMul, qNorm, rotate, scale, v3 } from '@levelflight/shared';
import type { Effects } from './effects.ts';
import { type P3, solid } from './geometry.ts';

const rnd = (s: number) => (Math.random() - 0.5) * 2 * s;
/** Shorter than the wait for the next jet, because the wreck borrows the pilot's own model. */
const LIFE = 3.6;
const PIECES = 7;

interface Wreck { root: TransformNode; pos: Vec3; vel: Vec3; rot: Quat; spin: Vec3; left: number }
interface Piece { mesh: InstancedMesh; vel: Vec3; axis: Vec3; rate: number; turn: number; left: number }
export type Impact = (kind: 'missile' | 'ground' | 'splash', at: Vec3) => void;

export class Wrecks {
  /** Called when a wreck blows up in the air or hits something. */
  onImpact: Impact = () => {};
  private live = new Map<number, Wreck>(); private pieces: Piece[] = []; private master: Mesh; private terrain: Terrain; private effects: Effects;

  constructor(scene: Scene, terrain: Terrain, effects: Effects) {
    this.terrain = terrain; this.effects = effects;
    // A torn panel, bent along the middle.
    const a: P3 = [-1, 0, -0.7], b: P3 = [0.1, 0.22, -1], c: P3 = [1, -0.05, -0.2], d: P3 = [0.7, 0, 0.9], e: P3 = [-0.2, 0.25, 0.6], f: P3 = [-0.8, 0.02, 0.3];
    this.master = solid('piece', scene, [[a, b, e], [a, e, f], [b, c, d], [b, d, e]]);
    const m = new PBRMaterial('piece', scene); m.albedoColor = new Color3(0.13, 0.13, 0.14); m.metallic = 0.4; m.roughness = 0.6; m.backFaceCulling = false; m.twoSidedLighting = true; this.master.material = m; this.master.isVisible = false; this.master.isPickable = false;
  }

  has(id: number): boolean { return this.live.has(id); }
  where(id: number): Vec3 | null { return this.live.get(id)?.pos ?? null; }

  /** Take over a jet's model from where it was last seen flying. */
  start(id: number, j: JetSnap, root: TransformNode): void {
    this.live.set(id, { root, pos: { ...j.pos }, vel: scale(j.vel, 0.8), rot: { ...j.rot }, spin: v3(rnd(1.6), rnd(0.8), (Math.random() < 0.5 ? -1 : 1) * (2.4 + Math.random() * 3)), left: LIFE * (0.75 + Math.random() * 0.25) });
    for (let i = 0; i < PIECES; i++) {
      const mesh = this.master.createInstance('piece'), at = add(j.pos, rotate(j.rot, v3(rnd(4), rnd(0.6), rnd(5)))); mesh.isPickable = false; mesh.position.set(at.x, at.y, at.z); mesh.scaling.setAll(0.5 + Math.random() * 1.1); mesh.rotationQuaternion = Quaternion.Identity();
      const l = Math.random() * 6.283; this.pieces.push({ mesh, vel: add(scale(j.vel, 0.55 + Math.random() * 0.4), v3(rnd(24), rnd(20) + 6, rnd(24))), axis: v3(Math.cos(l), 0, Math.sin(l)), rate: 5 + Math.random() * 11, turn: 0, left: 2 + Math.random() * 1.4 });
    }
  }
  /** Give the model back. */
  stop(id: number): void { const w = this.live.get(id); if (!w) return; this.live.delete(id); if (!w.root.isDisposed()) w.root.setEnabled(false); }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const [id, w] of this.live) {
      w.left -= dt; w.vel.y -= 13 * dt; w.vel = scale(w.vel, Math.exp(-dt * 0.22)); addScaled(w.pos, w.vel, dt);
      // Nose-up is negative about +X and roll-right is negative about +Z, as in the flight model.
      const h = dt / 2; w.rot = qNorm(qMul(w.rot, { x: -w.spin.x * h, y: w.spin.y * h, z: -w.spin.z * h, w: 1 }));
      w.root.setEnabled(true); w.root.position.set(w.pos.x, w.pos.y, w.pos.z); w.root.rotationQuaternion!.set(w.rot.x, w.rot.y, w.rot.z, w.rot.w); this.effects.burning(w.pos, w.vel, dt);
      const ground = this.terrain.surface(w.pos.x, w.pos.z), down = w.pos.y < ground + 1;
      if (!down && w.left > 0) continue;
      this.stop(id); this.onImpact(!down ? 'missile' : this.terrain.height(w.pos.x, w.pos.z) < 0 ? 'splash' : 'ground', down ? v3(w.pos.x, ground + 1, w.pos.z) : w.pos);
    }
    for (const p of this.pieces) {
      const at = p.mesh.position; p.left -= dt; p.vel.y -= 11 * dt; p.vel = scale(p.vel, Math.exp(-dt * 0.7)); at.set(at.x + p.vel.x * dt, at.y + p.vel.y * dt, at.z + p.vel.z * dt); p.turn += p.rate * dt;
      const q = qAxis(p.axis, p.turn); p.mesh.rotationQuaternion!.set(q.x, q.y, q.z, q.w); if (at.y < this.terrain.surface(at.x, at.z)) p.left = 0;
    }
    if (this.pieces.some((p) => p.left <= 0)) this.pieces = this.pieces.filter((p) => { if (p.left <= 0) p.mesh.dispose(); return p.left > 0; });
  }
  clear(): void { for (const id of [...this.live.keys()]) this.stop(id); for (const p of this.pieces) p.mesh.dispose(); this.pieces = []; }
}
