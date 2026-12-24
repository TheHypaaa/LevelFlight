/** A see-through jet: the ghost in a time trial. It casts no shadow, and fades out where it would hide the pilot's own jet. */
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import { type JetId, type Pose, type Quat, type Vec3, dist, qInv, qMul, smoothstep } from '@levelflight/shared';
import type { JetLibrary, JetModel, Motion } from './jets.ts';

ShaderStore.ShadersStore.phantomVertexShader = `precision highp float; attribute vec3 position; attribute vec3 normal; uniform mat4 world; uniform mat4 viewProjection; varying vec3 vAt; varying vec3 vNormal;
void main() { vec4 p = world * vec4(position, 1.0); vAt = p.xyz; vNormal = mat3(world) * normal; gl_Position = viewProjection * p; }`;
// Bright along the outline and faint in the middle, so that it reads as a jet from any side and against any ground.
ShaderStore.ShadersStore.phantomFragmentShader = `precision highp float; varying vec3 vAt; varying vec3 vNormal; uniform vec3 eye; uniform float fade; uniform float glow;
void main() {
  float rim = 1.0 - abs(dot(normalize(vNormal), normalize(eye - vAt))); rim = rim * rim; float far = smoothstep(150.0, 900.0, distance(vAt, eye));
  gl_FragColor = vec4(mix(vec3(0.16, 0.62, 0.95), vec3(0.75, 1.1, 1.3), rim) * glow, mix(0.3 + 0.62 * rim, 0.95, far) * fade);
}`;

export class Phantom {
  private scene: Scene; private library: JetLibrary; private paint: ShaderMaterial; private model: JetModel | null = null; private type: JetId | null = null; private detail = 0; private last: Quat | null = null;
  private motion: Motion = { pitch: 0, roll: 0, yaw: 0, engine: 0, gear: 0, hook: false, vtol: 0, bay: 0 };
  constructor(scene: Scene, library: JetLibrary, glow: number) {
    this.scene = scene; this.library = library; const m = (this.paint = new ShaderMaterial('phantom', scene, 'phantom', { attributes: ['position', 'normal'], uniforms: ['world', 'viewProjection', 'eye', 'fade', 'glow'], needAlphaBlending: true }));
    m.backFaceCulling = false; m.needDepthPrePass = true; m.setFloat('glow', glow); m.setFloat('fade', 1);
  }
  /** Get the model of a jet ready, so that it does not hold up the first picture it is in. */
  ready(type: JetId): void {
    const detail = this.library.detail(type); if (this.type === type && this.detail === detail) return; const last = this.last; this.clear(); this.last = last; this.type = type; this.detail = detail; /* Better models may still be arriving */ const v = (this.model = this.library.create(type, 0, true));
    for (const m of v.meshes) { m.material = this.paint; m.isPickable = false; m.receiveShadows = false; } v.root.setEnabled(false);
  }
  /** Show it, or hide it with null. `own` is where the pilot's jet is. */
  show(type: JetId, p: Pose | null, own: Vec3, dt: number): void {
    if (!p) { this.model?.root.setEnabled(false); this.last = null; return; } this.ready(type); const { root } = this.model!, eye = this.scene.activeCamera!.globalPosition, m = this.motion, d = dist(p.pos, eye as Vec3);
    const fade = smoothstep(9, 34, Math.min(d, dist(p.pos, own))); root.setEnabled(fade > 0.01); root.position.set(p.pos.x, p.pos.y, p.pos.z); root.rotationQuaternion!.set(p.rot.x, p.rot.y, p.rot.z, p.rot.w);
    if (this.last && dt > 0) { const r = qMul(qInv(this.last), p.rot), k = (r.w < 0 ? -2 : 2) / dt; m.pitch = -r.x * k; m.yaw = r.y * k; m.roll = -r.z * k; }
    this.last = { ...p.rot }; m.engine = p.engine; m.gear = p.gear; m.vtol = p.vtol; this.model!.update(0, m); this.paint.setVector3('eye', eye); this.paint.setFloat('fade', fade);
  }
  clear(): void { this.model?.dispose(); this.model = null; this.type = null; this.last = null; }
}
