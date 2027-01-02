/**
 * Thousands of soft camera-facing quads in one draw call. Smoke, fire, sparks, tracers,
 * vapour and clouds are all puffs with different numbers.
 */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '@levelflight/shared';
import { HEAT_GLSL } from './heat.ts';
import { AIR_GLSL, AIR_UNIFORMS, light } from './palette.ts';

ShaderStore.ShadersStore.puffVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 view; uniform mat4 viewProjection; uniform vec3 eye; ${AIR_GLSL}
varying vec2 vUv; varying vec4 vColor; varying vec4 vMisc; varying float vFog; varying float vUp; varying vec3 vHaze;
void main() {
  vec3 centre = world0.xyz; float size = world0.w;
  vec3 camRight = vec3(view[0][0], view[1][0], view[2][0]);
  vec3 camUp = vec3(view[0][1], view[1][1], view[2][1]);
  vec3 toEye = eye - centre; float d = length(toEye);
  #ifdef LAMP
    size = max(size, d * 0.0021); // Still a point of light from far away
  #endif
  vec3 stretch = world2.xyz; float sl = length(stretch);
  vec3 p;
  if (sl > 0.001) {
    vec3 along = stretch / sl;
    vec3 side = normalize(cross(along, toEye / max(d, 0.001)) + camRight * 0.0001);
    p = centre + along * position.y * (sl + size) + side * position.x * size;
  } else {
    float c = cos(world2.w), s = sin(world2.w);
    vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
    p = centre + (camRight * q.x + camUp * q.y) * size;
  }
  vUv = position.xy; vColor = world1; vMisc = world3;
  vUp = dot(normalize(p - centre + vec3(0.0, 0.0001, 0.0)), normalize(aDir + vec3(0.0, 0.6, 0.0)));
  vFog = clearTo(d); vHaze = hazeAt(-toEye);
  // Fade before the quad cuts through the camera.
  vColor.a *= smoothstep(size * 0.15 + 0.5, size * 0.7 + 3.0, d);
  gl_Position = viewProjection * vec4(p, 1.0);
}`;
ShaderStore.ShadersStore.puffFragmentShader = `
precision highp float; ${AIR_GLSL} ${HEAT_GLSL}
varying vec2 vUv; varying vec4 vColor; varying vec4 vMisc; varying float vFog; varying float vUp; varying vec3 vHaze;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vUv);
  float a = 1.0 - smoothstep(0.0, 1.0, r);
  // vMisc.x = how ragged, vMisc.y = seed, vMisc.z = how much sunlight shapes it, vMisc.w = how hot
  float k = 0.0, hot = 0.0;
  if (vMisc.x > 0.0) {
    k = n(vUv * 2.6 + vMisc.y) * 0.6 + n(vUv * 6.0 - vMisc.y) * 0.4;
    a = clamp(a * 1.7 - k * vMisc.x, 0.0, 1.0);
  }
  if (a * vColor.a < 0.004) discard;
  #ifdef ADDITIVE
    vec3 c = vColor.rgb;
    #ifdef LAMP
      c *= aLamps;
    #endif
  #else
    vec3 c = vColor.rgb * (aSmoke + aSmokeSun * 0.5 * vUp * r * vMisc.z + aFlash * 0.2);
  #endif
  if (vMisc.w > 0.0) { // Burning: white-yellow where it is hottest, deep red in the folds, then soot.
    float q = vMisc.w * clamp(1.25 - r * 0.75 - k * 0.85, 0.0, 1.0);
    hot = min(q * 1.6, 1.6); c = c * (1.0 - min(q, 1.0) * 0.8) + vec3(3.4, 1.35, 0.32) * q * q + vec3(1.5, 0.24, 0.02) * q;
  }
  #ifdef ADDITIVE
    c *= a * vColor.a * vFog; gl_FragColor = vec4(seen(c, dot(c, vec3(0.4))), 1.0);
  #else
    gl_FragColor = vec4(seen(mix(vHaze, c, vFog), 0.2 + hot), a * vColor.a * (1.0 - heatHere() * 0.6 * (1.0 - min(hot, 1.0)))); // Cold smoke hides little in infrared
  #endif
}`;

export interface Puff {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; grow: number; life: number; age: number;
  r: number; g: number; b: number; a: number;
  /** Colour at the end of its life. */
  r2: number; g2: number; b2: number;
  /** Length of the streak along (sx, sy, sz); zero for round puffs. */
  sx: number; sy: number; sz: number;
  rot: number; spin: number; drag: number; ragged: number; seed: number; lit: number;
  /** How brightly it burns at first, and the seconds until the fire has gone out of it. */
  heat: number; burn: number;
}
export type PuffInit = Partial<Puff> & Pick<Puff, 'x' | 'y' | 'z' | 'size' | 'life'>;

export class PuffSystem {
  readonly items: Puff[] = [];
  private data: Float32Array;
  private mesh: Mesh;
  private capacity: number; private sorted: boolean; private mat: ShaderMaterial;

  constructor(name: string, scene: Scene, capacity: number, additive: boolean, order = 0, lamp = false) {
    this.capacity = capacity; this.sorted = !additive;
    const m = (this.mesh = new Mesh(name, scene)), vd = new VertexData();
    vd.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]; vd.indices = [0, 1, 2, 0, 2, 3]; vd.applyToMesh(m);
    const mat = (this.mat = new ShaderMaterial(name, scene, 'puff', {
      attributes: ['position', 'world0', 'world1', 'world2', 'world3'], uniforms: ['view', 'viewProjection', 'eye', ...AIR_UNIFORMS],
      needAlphaBlending: true, defines: [...(additive ? ['#define ADDITIVE'] : []), ...(lamp ? ['#define LAMP'] : [])],
    }));
    mat.backFaceCulling = false; mat.alphaMode = additive ? Constants.ALPHA_ONEONE : Constants.ALPHA_COMBINE; mat.disableDepthWrite = true;
    mat.onBindObservable.add(() => mat.getEffect()?.setVector3('eye', scene.activeCamera!.globalPosition));
    m.material = mat; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.alphaIndex = order; m.doNotSyncBoundingInfo = true;
    this.data = new Float32Array(capacity * 16);
    m.thinInstanceSetBuffer('matrix', this.data, 16, false);
    m.thinInstanceCount = 0;
  }

  add(p: PuffInit): Puff {
    const q: Puff = {
      vx: 0, vy: 0, vz: 0, grow: 0, age: 0, r: 1, g: 1, b: 1, a: 1, r2: p.r ?? 1, g2: p.g ?? 1, b2: p.b ?? 1,
      sx: 0, sy: 0, sz: 0, rot: Math.random() * 6.28, spin: 0, drag: 0, ragged: 0, seed: Math.random() * 40, lit: 0, heat: 0, burn: 1, ...p,
    };
    if (this.items.length >= this.capacity) this.items.shift();
    this.items.push(q);
    return q;
  }

  light(): void { light(this.mat); }
  show(on: boolean): void { this.mesh.setEnabled(on && this.items.length > 0); }
  update(dt: number, eye: Vec3): void {
    this.light(); const it = this.items; let n = 0;
    for (let i = 0; i < it.length; i++) {
      const p = it[i]; p.age += dt; if (p.age >= p.life) continue;
      const k = p.drag ? Math.exp(-p.drag * dt) : 1;
      p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt; p.rot += p.spin * dt; it[n++] = p;
    }
    it.length = n;
    if (this.sorted && dt >= 0) {
      const d = (p: Puff) => (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
      it.sort((a, b) => d(b) - d(a));
    }
    const o = this.data;
    for (let i = 0; i < n; i++) {
      const p = it[i], t = p.life === Infinity ? 0 : p.age / p.life, j = i * 16, fade = p.life === Infinity ? 1 : Math.min(1, p.heat ? p.age * 30 : t * 12) * (1 - t) ** 1.2;
      o[j] = p.x; o[j + 1] = p.y; o[j + 2] = p.z; o[j + 3] = p.size;
      o[j + 4] = p.r + (p.r2 - p.r) * t; o[j + 5] = p.g + (p.g2 - p.g) * t; o[j + 6] = p.b + (p.b2 - p.b) * t; o[j + 7] = p.a * fade;
      o[j + 8] = p.sx; o[j + 9] = p.sy; o[j + 10] = p.sz; o[j + 11] = p.rot;
      o[j + 12] = p.ragged; o[j + 13] = p.seed; o[j + 14] = p.lit; o[j + 15] = p.heat ? p.heat * Math.max(0, 1 - p.age / p.burn) : 0;
    }
    this.mesh.thinInstanceCount = n;
    if (n) this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.setEnabled(n > 0);
  }
  clear(): void { this.items.length = 0; }
}
