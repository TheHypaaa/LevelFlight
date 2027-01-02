/**
 * The clouds of a match, exactly where the rules have them, so what hides a jet on screen hides it from a heat
 * seeker too. Each cloud is a heap of soft cards facing the camera. How much sun gets through to a card is worked
 * out once, from the clouds in its way. A closed layer is one sheet with the same noise on it.
 */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { type Weather, addScaled, clamp, rng, v3 } from '@levelflight/shared';
import { HEAT_GLSL } from './heat.ts';
import { AIR, AIR_GLSL, AIR_UNIFORMS, light } from './palette.ts';

ShaderStore.ShadersStore.cloudVertexShader = `
precision highp float; attribute vec3 position; attribute vec4 world0; attribute vec4 world1; attribute vec4 world2; attribute vec4 world3;
uniform mat4 viewProjection; uniform vec3 eye; ${AIR_GLSL}
varying vec2 vUv; varying vec4 vCard; varying vec3 vSun; varying vec3 vHaze; varying vec3 vRim; varying float vFog;
void main() {
  vec3 toEye = eye - world0.xyz; float d = length(toEye), size = world0.w; toEye /= max(d, 0.01);
  // Upright whatever the camera does, or clouds would turn with the jet.
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toEye) + vec3(1e-4, 0.0, 0.0)), top = cross(toEye, side);
  float c = cos(world1.z), s = sin(world1.z); vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vec3 p = world0.xyz + (side * q.x + top * q.y) * size; vUv = position.xy;
  vec2 l = vec2(dot(aDir, side), dot(aDir, top)); vSun = vec3(l.x * c + l.y * s, l.y * c - l.x * s, dot(aDir, toEye));
  vCard = vec4(world1.x, world1.y, world1.w * smoothstep(size * 0.1, size * 0.75, d) * (1.0 - aVeil * 0.65), world2.x);
  vFog = clearTo(d); vHaze = hazeAt(-toEye); vRim = aGlow * pow(max(-vSun.z, 0.0), 6.0) * 1.3 + flashFrom(world0.xz) * 0.8; gl_Position = viewProjection * vec4(p, 1.0);
}`;
ShaderStore.ShadersStore.cloudFragmentShader = `
precision highp float; uniform sampler2D noise; ${AIR_GLSL} ${HEAT_GLSL}
varying vec2 vUv; varying vec4 vCard; varying vec3 vSun; varying vec3 vHaze; varying vec3 vRim; varying float vFog;
void main() {
  float r = dot(vUv, vUv); if (r > 1.0) discard; vec3 n = texture2D(noise, vUv * 0.29 + vec2(vCard.w, vCard.w * 7.31)).rgb;
  float a = smoothstep(0.02, 0.5, (1.0 - sqrt(r)) * 1.5 - n.r * 0.85) * vCard.z; if (a < 0.006) discard;
  vec3 N = normalize(vec3(vUv * 0.75 + (n.gb - 0.5) * 2.1, sqrt(1.0 - r) + 0.25));
  float sun = vCard.x * (0.62 + 0.55 * dot(N, vSun)); vec3 c = aShade * (0.72 + 0.5 * vCard.y + 0.22 * N.y) + aGlow * max(sun, 0.0) + vRim * (1.0 - a * 0.75) * (0.35 + 0.65 * vCard.x);
  gl_FragColor = vec4(seen(mix(vHaze, c, vFog), mix(0.17, 0.10 + 0.07 * N.y + 0.08 * max(sun, 0.0), vFog)), a);
}`;
ShaderStore.ShadersStore.deckVertexShader = `
precision highp float; attribute vec3 position; uniform mat4 viewProjection; uniform vec3 eye; uniform float height; varying vec3 vP;
void main() { vP = vec3(position.x + eye.x, height, position.z + eye.z); gl_Position = viewProjection * vec4(vP, 1.0); }`;
ShaderStore.ShadersStore.deckFragmentShader = `
precision highp float; varying vec3 vP; uniform vec3 eye; uniform float time; uniform float cover; uniform sampler2D noise; ${AIR_GLSL} ${HEAT_GLSL}
void main() {
  vec3 d = vP - eye; float dist = length(d); vec2 p = vP.xz; float under = step(eye.y, vP.y);
  vec3 a = texture2D(noise, p / 9100.0 + time * 0.0005).rgb, b = texture2D(noise, p.yx / 3300.0 - time * 0.0011).rgb, c = texture2D(noise, p / 1040.0 + time * 0.002).rgb;
  float h = a.r * 0.5 + b.r * 0.33 + c.r * 0.17; vec2 g = (a.gb - 0.5) * 0.9 + (b.bg - 0.5) * 0.9 + (c.gb - 0.5) * 0.6;
  // It closes from its thickest parts outward.
  float t = mix(0.8, -0.1, cover), alpha = cover < 1.0 ? smoothstep(t, t + 0.18, h) : 1.0; if (alpha < 0.01) discard;
  vec3 below = aShade * mix(0.42, 1.55, smoothstep(0.34, 0.68, h)) * (1.0 - g.x * 0.35), N = normalize(vec3(g.x * 1.7, 1.0, g.y * 1.7));
  vec3 above = aShade * (0.62 + h * 0.75) + aGlow * (0.25 + 0.75 * smoothstep(0.1, 0.8, dot(N, aDir))) * (0.6 + h * 0.75);
  vec3 col = mix(above, below, under) + flashFrom(p) * (0.5 + h);
  float f = clearTo(dist); gl_FragColor = vec4(seen(mix(hazeAt(d / dist), col, f), mix(0.17, mix(0.08, 0.13, under) + 0.12 * h, f)), alpha);
}`;

/** Tiling cauliflower noise. Red: height. Green and blue: which way it slopes. */
export function cloudNoise(scene: Scene): RawTexture {
  const S = 256, h = new Float32Array(S * S), r = rng(909);
  for (let cells = 5, amp = 0.5; cells <= 80; cells *= 2, amp *= 0.52) {
    const g = Float32Array.from({ length: cells * cells }, () => r()), e = (t: number) => t * t * (3 - 2 * t);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i / S) * cells, y = (j / S) * cells, a = Math.floor(x), b = Math.floor(y), u = e(x - a), v = e(y - b), a1 = (a + 1) % cells, b1 = (b + 1) % cells;
      const n = (g[b * cells + a] * (1 - u) + g[b * cells + a1] * u) * (1 - v) + (g[b1 * cells + a] * (1 - u) + g[b1 * cells + a1] * u) * v; h[j * S + i] += (1 - Math.abs(n * 2 - 1) ** 1.3) * amp;
    }
  }
  const lo = h.reduce((a, b) => Math.min(a, b)), hi = h.reduce((a, b) => Math.max(a, b)), d = new Uint8Array(S * S * 4), at = (i: number, j: number) => h[((j + S) % S) * S + ((i + S) % S)];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = (j * S + i) * 4; d[o] = (1 - (h[j * S + i] - lo) / (hi - lo)) * 255; d[o + 1] = clamp(128 + (at(i + 2, j) - at(i - 2, j)) * 620, 0, 255); d[o + 2] = clamp(128 + (at(i, j + 2) - at(i, j - 2)) * 620, 0, 255); d[o + 3] = 255; }
  const t = RawTexture.CreateRGBATexture(d, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; return t;
}

export class CloudField {
  private mats: ShaderMaterial[] = []; private cards: Float32Array; private data: Float32Array; private order: Uint16Array; private far: Float32Array; private mesh: Mesh; private deck: Mesh | null = null; private deckAt = 0; private weather: Weather; /** Which cloud each card belongs to. */ private of: Uint16Array; private wait = 0; private time = 0;
  /** `detail` is how many cards each round part of a cloud gets. */
  constructor(scene: Scene, weather: Weather, detail: number) {
    // Light falls through them as if all of them were there. Under a storm little of it is left anyway.
    this.weather = weather; const noise = cloudNoise(scene), r = rng(77), cards: number[] = [], none = v3(), of: number[] = []; if (weather.changes) for (const c of weather.clouds) c.here = 1;
    for (const [i, c] of weather.clouds.entries()) {
      const base = Math.min(...c.blobs.map((b) => b.y - b.r)), top = Math.max(...c.blobs.map((b) => b.y + b.r));
      for (const b of c.blobs) for (let k = 0; k < detail; k++) {
        const a = r() * 6.283, up = r() * 2 - 1, out = k ? 0.52 * b.r : 0.1 * b.r, p = v3(b.x + Math.cos(a) * out, b.y + up * out * 0.8, b.z + Math.sin(a) * out), size = b.r * (k ? 0.8 : 1.12) * (0.9 + r() * 0.25);
        const sun = weather.clear(p, addScaled({ ...p }, AIR.dir, 900));
        of.push(i); cards.push(p.x, p.y, p.z, size, 0.12 + 0.88 * sun, clamp((p.y - base) / (top - base), 0, 1), r() * 6.283, detail > 1 ? 0.86 : 0.95, r(), none.x, 0, 0, 0, 0, 0, 0);
      }
    }
    weather.become(weather.storm, weather.rough); this.of = Uint16Array.from(of); const n = cards.length / 16; this.cards = Float32Array.from(cards); this.data = new Float32Array(this.cards); this.order = Uint16Array.from({ length: n }, (_, i) => i); this.far = new Float32Array(n);
    const make = (name: string, uniforms: string[], blend: boolean) => { const m = new ShaderMaterial(name, scene, name, { attributes: ['position', ...(blend ? ['world0', 'world1', 'world2', 'world3'] : [])], uniforms: ['viewProjection', 'eye', ...uniforms, ...AIR_UNIFORMS], samplers: ['noise'], needAlphaBlending: blend }); m.backFaceCulling = false; m.setTexture('noise', noise); this.mats.push(m); return m; };
    const m = (this.mesh = new Mesh('clouds', scene)), vd = new VertexData(); vd.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]; vd.indices = [0, 1, 2, 0, 2, 3]; vd.applyToMesh(m);
    const mat = (m.material = make('cloud', [], true)); mat.alphaMode = Constants.ALPHA_COMBINE; mat.disableDepthWrite = true; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.alphaIndex = 5; m.doNotSyncBoundingInfo = true;
    m.thinInstanceSetBuffer('matrix', this.data, 16, false); m.thinInstanceCount = n; m.setEnabled(n > 0);
    if (weather.deck) {
      const d = (this.deck = new Mesh('deck', scene)), R = 14, S = 48, pos = [0, 0, 0], idx: number[] = []; this.deckAt = (weather.deck[0] + weather.deck[1]) / 2;
      for (let i = 0; i < R; i++) for (let k = 0; k < S; k++) { const q = 200 * 280 ** (i / (R - 1)), a = (k / S) * Math.PI * 2; pos.push(Math.cos(a) * q, 0, Math.sin(a) * q); }
      for (let k = 0; k < S; k++) { const k1 = (k + 1) % S; idx.push(0, 1 + k, 1 + k1); for (let i = 0; i < R - 1; i++) { const a = 1 + i * S + k, b = 1 + i * S + k1; idx.push(a, a + S, b, b, a + S, b + S); } }
      const v = new VertexData(); v.positions = pos; v.indices = idx; v.applyToMesh(d); const dm = make('deck', ['height', 'time', 'cover'], false); dm.alphaMode = Constants.ALPHA_COMBINE; dm.setFloat('height', this.deckAt); d.material = dm; d.alwaysSelectAsActiveMesh = true; d.isPickable = false; d.freezeWorldMatrix();
    }
  }
  /** Whether the closed layer hides the whole sky from here. */
  covers(y: number): boolean { return !!this.deck && this.weather.cover >= 1 && y < this.deckAt; }
  update(dt: number, eye: Vector3): void {
    this.time += dt; for (const m of this.mats) { light(m); m.setVector3('eye', eye); } 
    if (this.deck) {
      // While it closes or breaks up it is see-through, and has to be drawn in the right order with the clouds below it.
      const { cover } = this.weather, m = this.mats[1]; m.setFloat('time', this.time); m.setFloat('cover', cover); m.alpha = cover < 1 ? 0.99 : 1; this.deck.alphaIndex = eye.y < this.deckAt ? 1 : 10; this.deck.setEnabled(cover > 0.01);
    }
    // They stand still, so sorting them a few times a second is plenty.
    if (this.wait-- > 0) return; this.wait = 10; const c = this.cards, f = this.far, sight = AIR.veil > 0.9 ? 900 : 1e9; let n = 0;
    for (let i = 0; i < f.length; i++) { const j = i * 16, d = Math.hypot(c[j] - eye.x, c[j + 1] - eye.y, c[j + 2] - eye.z); f[i] = d; if (d < sight && this.weather.clouds[this.of[i]].here > 0.01) this.order[n++] = i; } // From inside a cloud nothing far off can be seen
    const o = this.order.subarray(0, n).sort((a, b) => f[b] - f[a]); for (let k = 0; k < n; k++) { this.data.set(c.subarray(o[k] * 16, o[k] * 16 + 9), k * 16); this.data[k * 16 + 7] *= this.weather.clouds[this.of[o[k]]].here; }
    this.mesh.thinInstanceCount = n; this.mesh.setEnabled(n > 0); if (n) this.mesh.thinInstanceBufferUpdated('matrix');
  }
}
