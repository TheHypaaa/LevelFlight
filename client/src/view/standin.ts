/**
 * Babylon leaves out whatever isn't ready to draw, and a graphics card can take a long time to prepare a large
 * shader. Meshes that must never be missing are drawn with a small material until their full one can be used.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { light } from './palette.ts';

export class StandIn {
  private ask: Mesh | null; private plain: ShaderMaterial; private full: Material; private meshes: Mesh[];
  /** `plain` uses `AIR_GLSL` and a uniform named `eye`. All meshes need the same kinds of vertex data. */
  constructor(full: Material, plain: ShaderMaterial, meshes: Mesh[]) {
    this.full = full; this.plain = plain; this.meshes = meshes; for (const m of meshes) m.material = plain;
    // An unseen copy asks for the full material, so the real ones can go on using the plain one.
    const ask = (this.ask = meshes[0].clone(`${full.name}probe`)); for (const l of [...ask.getLODLevels()]) ask.removeLODLevel(l.mesh); ask.material = full; ask.isVisible = false;
  }
  update(eye: Vector3): void {
    if (!this.ask) return; if (!this.ask.isReady(true)) { light(this.plain); this.plain.setVector3('eye', eye); return; }
    for (const m of this.meshes) m.material = this.full; this.ask.dispose(); this.ask = null; this.plain.dispose();
  }
}
