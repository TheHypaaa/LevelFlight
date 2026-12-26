/** Rain or snow around the camera. The drops hang in the world and wrap around, so flying through them looks fast. */
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { rng } from '@levelflight/shared';
import { HEAT_GLSL } from './heat.ts';
import { AIR_GLSL, AIR_UNIFORMS, light } from './palette.ts';

ShaderStore.ShadersStore.rainVertexShader = `
precision highp float; attribute vec3 position; attribute vec2 uv; uniform mat4 viewProjection; uniform vec3 eye; uniform vec3 drift; uniform vec3 streak; uniform float size; varying vec2 vUv; varying float vA;
const float BOX = 44.0;
void main() {
  vec3 p = mod(position * BOX + drift - eye, BOX) - BOX * 0.5; float d = length(p); vec3 side = normalize(cross(streak, p) + vec3(1e-4)) * (0.006 + d * 0.0009) * size;
  vUv = uv; vA = smoothstep(BOX * 0.5, BOX * 0.3, d) * smoothstep(1.5, 5.0, d); gl_Position = viewProjection * vec4(eye + p + streak * uv.y + side * uv.x, 1.0);
}`;
ShaderStore.ShadersStore.rainFragmentShader = `
precision highp float; varying vec2 vUv; varying float vA; uniform float strength; ${AIR_GLSL} ${HEAT_GLSL}
void main() { gl_FragColor = vec4(aHorizon * 1.9 + vec3(0.8, 0.9, 1.0) * aFlash * 0.4, (1.0 - abs(vUv.x)) * (1.0 - vUv.y * vUv.y) * vA * strength * (1.0 - 0.85 * heatHere())); }`;

const RAIN = new Vector3(7, -26, 3), SNOW = new Vector3(5, -3.4, 2);
export class Rain {
  private mesh: Mesh; private mat: ShaderMaterial; private drift = new Vector3(); private last: Vector3 | null = null; private streak = new Vector3(0, -1, 0);
  private fall: Vector3; private snow: boolean;
  constructor(scene: Scene, drops: number, snow = false) {
    this.snow = snow; this.fall = snow ? SNOW : RAIN;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], r = rng(31);
    for (let i = 0; i < drops; i++) { const p = [r(), r(), r()], b = i * 4; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(...p); uv.push(x, y); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const m = (this.mesh = new Mesh('rain', scene)), d = new VertexData(); d.positions = pos; d.uvs = uv; d.indices = idx; d.applyToMesh(m);
    const mat = (this.mat = new ShaderMaterial('rain', scene, 'rain', { attributes: ['position', 'uv'], uniforms: ['viewProjection', 'eye', 'drift', 'streak', 'strength', 'size', ...AIR_UNIFORMS], needAlphaBlending: true })); mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.alphaMode = Constants.ALPHA_COMBINE;
    m.material = mat; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.alphaIndex = 40; m.freezeWorldMatrix();
  }
  update(dt: number, eye: Vector3, strength: number): void {
    this.mesh.setEnabled(strength > 0.01); if (strength <= 0.01) { this.last = null; return; }
    if (dt > 0) {
      // Smear each drop along the way it moves past the camera. A jump of the camera is not speed.
      const v = this.last ? eye.subtract(this.last).scale(-1 / dt) : Vector3.Zero(); if (v.length() > 700) v.setAll(0); v.addInPlace(this.fall); const l = v.length(), want = v.scale(Math.min(this.snow ? 1.3 : 2.2, Math.max(l * (this.snow ? 0.006 : 0.011), this.snow ? 0.06 : 0)) / l / 2);
      this.streak = this.last ? Vector3.Lerp(this.streak, want, 1 - Math.exp(-dt * 12)) : want; this.last = eye.clone(); this.drift.addInPlace(this.fall.scale(dt)); for (const k of ['x', 'y', 'z'] as const) this.drift[k] %= 44;
    }
    light(this.mat); this.mat.setVector3('eye', eye); this.mat.setVector3('drift', this.drift); this.mat.setVector3('streak', this.streak); this.mat.setFloat('strength', strength * (this.snow ? 0.8 : 0.55)); this.mat.setFloat('size', this.snow ? 4 : 1);
  }
}
