/**
 * The sea. A wind-wave spectrum is turned into a tiling texture of slopes, and three sizes of it
 * are layered. Each texel also stores the mean square slope, so when far waves blur together the
 * shader knows how rough the surface still is. That keeps the horizon and the sun's path steady
 * instead of sparkling or showing repeated stripes.
 */
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { SUB_BEAM, SUB_LENGTH, HALF, clamp, rng } from '@levelflight/shared';
import { SHIPS } from './fleet.ts';

/** Submarines that can leave foam, one for each team. */
const BOATS = 2;
export interface Foaming { x: number; z: number; heading: number; foam: number }
import { HEAT_GLSL } from './heat.ts';
import { AIR_GLSL, AIR_UNIFORMS, light } from './palette.ts';

const f = (v: number) => v.toFixed(7);

/** In-place radix-2 inverse FFT over `n` complex values starting at `o` with step `s`. */
function fft(re: Float32Array, im: Float32Array, o: number, s: number, n: number): void {
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const a = o + i * s, c = o + j * s; let t = re[a]; re[a] = re[c]; re[c] = t; t = im[a]; im[a] = im[c]; im[c] = t; } }
  for (let l = 2; l <= n; l <<= 1) {
    const h = l >> 1, wr = Math.cos((2 * Math.PI) / l), wi = Math.sin((2 * Math.PI) / l);
    for (let i = 0; i < n; i += l) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const a = o + (i + k) * s, b = a + h * s, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}

/** Red and green: slope. Blue: height. Alpha: squared slope. All scaled by the RMS slope so the shader sets the strength. */
function waveTexture(scene: Scene, N: number): RawTexture {
  const re = new Float32Array(N * N), im = new Float32Array(N * N), r = rng(4711), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2832 * r());
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const kx = i < N / 2 ? i : i - N, kz = j < N / 2 ? j : j - N, k = Math.hypot(kx, kz); if (k < 1 || k > N * 0.42) continue;
    const along = (kx * 0.8 + kz * 0.6) / k, spread = 0.12 + 0.88 * along * along, amp = Math.sqrt((Math.exp(-20 / (k * k)) / k ** 3.7) * spread); re[j * N + i] = gauss() * amp; im[j * N + i] = gauss() * amp;
  }
  for (let j = 0; j < N; j++) fft(re, im, j * N, 1, N); for (let i = 0; i < N; i++) fft(re, im, i, N, N);
  const sx = new Float32Array(N * N), sz = new Float32Array(N * N); let ss = 0, hh = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; sx[o] = re[j * N + ((i + 1) % N)] - re[j * N + ((i + N - 1) % N)]; sz[o] = re[((j + 1) % N) * N + i] - re[((j + N - 1) % N) * N + i]; ss += sx[o] ** 2 + sz[o] ** 2; hh += re[o] ** 2; }
  const ks = 1 / Math.sqrt(ss / (N * N)), kh = 1 / Math.sqrt(hh / (N * N)), d = new Uint8Array(N * N * 4), u8 = (v: number) => clamp(Math.round(v * 255), 0, 255);
  for (let o = 0; o < N * N; o++) { const a = sx[o] * ks, b = sz[o] * ks; d[o * 4] = u8(a / 6 + 0.5); d[o * 4 + 1] = u8(b / 6 + 0.5); d[o * 4 + 2] = u8((re[o] * kh) / 6 + 0.5); d[o * 4 + 3] = u8((a * a + b * b) / 9); }
  const t = RawTexture.CreateRGBATexture(d, N, N, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t;
}

/** Lacy bubble pattern: thin walls between scattered cells, at two sizes. */
function foamTexture(scene: Scene): RawTexture {
  const S = 256, d = new Uint8Array(S * S * 4), layer = (cells: number, seed: number) => {
    const r = rng(seed), px = Array.from({ length: cells * cells }, () => [r(), r()]);
    return (x: number, y: number) => { const cx = Math.floor(x * cells), cy = Math.floor(y * cells); let a = 9, b = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = px[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)], e = Math.hypot(cx + i + p[0] - x * cells, cy + j + p[1] - y * cells); if (e < a) { b = a; a = e; } else if (e < b) b = e; } return clamp(1 - (b - a) * 2.6, 0, 1); };
  }, big = layer(9, 5), small = layer(26, 6);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = i / S, y = j / S, v = big(x, y) * 0.6 + small(x, y) * 0.55, o = (j * S + i) * 4; d[o] = d[o + 1] = d[o + 2] = clamp(v * 230, 0, 255); d[o + 3] = 255; }
  const t = RawTexture.CreateRGBATexture(d, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; return t;
}

ShaderStore.ShadersStore.oceanVertexShader = `
precision highp float; attribute vec3 position; uniform mat4 viewProjection; uniform vec3 eye; uniform float time; uniform float aSea; uniform sampler2D waves; varying vec3 vP;
void main() {
  vec3 p = vec3(position.x + eye.x, 0.0, position.z + eye.z); float d = length(position.xz), near = 1.0 - smoothstep(300.0, 1400.0, d);
  if (near > 0.0) p.y = (textureLod(waves, p.xz / 733.0 + time * vec2(0.0071, 0.0052), 1.0).b - 0.5) * 6.0 * 0.55 * aSea * near;
  vP = p; gl_Position = viewProjection * vec4(p, 1.0);
}`;
ShaderStore.ShadersStore.oceanFragmentShader = `
precision highp float; varying vec3 vP; ${AIR_GLSL} ${HEAT_GLSL}
uniform vec3 eye; uniform float time; uniform float mirror; uniform vec3 bed; uniform sampler2D waves; uniform sampler2D foamTex; uniform sampler2D heights; uniform sampler2D land; uniform vec4 ships[${SHIPS.length + BOATS}]; uniform vec4 hulls[${SHIPS.length + BOATS}];
vec2 mapUv(vec2 p) { return p / ${f(2 * HALF)} + 0.5; }
float ground(vec2 p) { vec2 u = mapUv(p); return any(greaterThan(abs(u - 0.5), vec2(0.5))) ? -200.0 : texture2D(heights, u).r; }
vec3 sky(vec3 d) {
  float up = max(d.y, 0.0), c = max(dot(d, aDir), 0.0); vec3 s = mix(hazeAt(d), aZenith, 1.0 - pow(1.0 - up, 3.2)) + aSun * aDisc * (pow(c, 6.0) * 0.10 + pow(c, 48.0) * 0.22);
  float cl = texture2D(waves, d.xz / (up + 0.16) * 0.045 + 0.3).b; return mix(s, aShade * 0.5 + aGlow * 0.86, smoothstep(0.52, 0.72, cl) * smoothstep(0.03, 0.3, up) * 0.45);
}
// One wave size: two copies drift past each other so the pattern keeps changing. xy slope, z height, w lost roughness.
vec4 waveSet(vec2 p, float tile, mat2 turn, vec2 go) {
  vec2 q = turn * p / tile; vec4 a = texture2D(waves, q + go * time), b = texture2D(waves, q.yx * vec2(1.0, -1.0) * 0.83 + 0.37 - go.yx * time * 0.7);
  vec2 sa = (a.xy - 0.5) * 6.0, sb = (b.xy - 0.5) * 6.0; float lost = max(0.0, a.w * 9.0 - dot(sa, sa)) + max(0.0, b.w * 9.0 - dot(sb, sb));
  return vec4((sa * turn + vec2(-sb.y, sb.x) * turn) * 0.707, ((a.z + b.z) - 1.0) * 4.2, lost * 0.5);
}
void main() {
  vec3 V = eye - vP; float dist = length(V); V /= dist; vec2 p = vP.xz;
  vec4 w1 = waveSet(p, 733.0, mat2(1.0, 0.0, 0.0, 1.0), vec2(0.0071, 0.0052)), w2 = waveSet(p, 171.0, mat2(0.89, 0.45, -0.45, 0.89), vec2(0.021, 0.012)), w3 = waveSet(p, 29.0, mat2(0.62, -0.78, 0.78, 0.62), vec2(0.06, 0.045));
  float h = ground(p), depth = max(-h, 0.0), calm = mix(0.45, 1.0, smoothstep(0.0, 26.0, depth));
  vec3 k = vec3(0.075, 0.085, 0.10) * calm * aSea; vec2 slope = w1.xy * k.x + w2.xy * k.y + w3.xy * k.z;
  float rough = w1.w * k.x * k.x + w2.w * k.y * k.y + w3.w * k.z * k.z + 0.0009;

  // Ships: foam along the hull and a widening wake.
  float wake = 0.0, churn = 0.0;
  for (int i = 0; i < ${SHIPS.length + BOATS}; i++) {
    vec2 r = p - ships[i].xy, l = vec2(r.x * ships[i].z - r.y * ships[i].w, r.x * ships[i].w + r.y * ships[i].z); float hl = hulls[i].x, hw = hulls[i].y, back = -l.y - hl * 0.8;
    if (abs(l.x) > 420.0 || l.y > hl + 60.0 || back > 1500.0) continue; float force = hulls[i].z, foamed = wake, churned = churn;
    float taper = hw * (1.0 - 0.95 * smoothstep(0.55, 1.02, l.y / hl)), edge = length(max(vec2(abs(l.x) - taper, abs(l.y) - hl), 0.0)); wake += exp(-edge / (hw * 0.16)) * 0.9;
    if (back > 0.0) { float x = abs(l.x), wide = hw * 0.8 + back * 0.035; churn += exp(-x * x / (wide * wide)) * exp(-back / 520.0); float arm = hw + back * 0.24, aw = 4.0 + back * 0.022; wake += exp(-(x - arm) * (x - arm) / (aw * aw)) * exp(-back / 380.0) * 0.55; }
    else { float side = abs(l.x) - taper - (hl - l.y) * 0.16; wake += exp(-side * side / 26.0) * smoothstep(hl, hl * 0.7, l.y) * exp(-(hl - l.y) / (hl * 0.9)) * 0.6; }
    wake = mix(foamed, wake, force); churn = mix(churned, churn, force * force);
  }
  slope *= 1.0 - clamp(churn, 0.0, 1.0) * 0.45;

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y)); float nv = max(dot(N, V), 0.0), sv = sqrt(rough);
  // Average mirror strength of a rough sea (Bruneton et al. 2010).
  float F = clamp(0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sv)) / (1.0 + 22.7 * pow(sv, 1.5)), 0.0, 1.0);

  vec3 R = reflect(-V, normalize(vec3(-slope.x, 1.0 + sv * 1.2, -slope.y))); R.y = abs(R.y) + 0.015; R = normalize(R); vec3 refl = sky(R); vec4 here = texture2D(land, mapUv(p)); float lit = smoothstep(0.25, 0.9, here.a);
#ifdef MIRROR
  if (F > 0.03 && mirror > 0.5) { // Mountains reflect too: walk the mirrored ray over the height map.
    vec3 M = normalize(vec3(R.x, max(R.y * 0.75, 0.012), R.z)); float t = 24.0, last = 0.0, over = 0.0, lastOver = -1.0;
    for (int i = 0; i < 13; i++) { vec3 q = vec3(p.x, 0.0, p.y) + M * t; if (q.y > 1500.0) break; over = ground(q.xz) - q.y; if (over > 0.0) { t = mix(last, t, lastOver / (lastOver - over)); vec2 g = mapUv(p + M.xz * t); vec3 c = pow(textureLod(land, g, 1.0).rgb, vec3(2.2)) * 1.5 * aAmbient; float fg = t * aDensity; refl = mix(refl, mix(hazeAt(M), c, exp(-fg * fg)), 0.88); break; } last = t; lastOver = over; t *= 1.55; }
  }
#endif
  // Light coming back up out of the water: sand through clear shallows, deep blue-green further out.
  vec3 fade = exp(-depth * vec3(0.36, 0.085, 0.065)), sand = bed * (0.8 + 0.2 * w3.z), body = vec3(0.0035, 0.034, 0.052), glow = vec3(0.012, 0.115, 0.125) * exp(-depth * 0.045);
  float light = (0.35 + 0.95 * lit); vec3 deep = (body + glow) * (1.0 - fade.g) + sand * fade * 0.75;
  float crest = clamp(w1.z * 0.35 + w2.z * 0.25 + 0.25, 0.0, 1.0); deep += vec3(0.006, 0.055, 0.052) * crest * (0.35 + 0.9 * pow(max(dot(-V.xz, normalize(aDir.xz)), 0.0), 3.0)); deep += vec3(0.05, 0.16, 0.17) * clamp(churn, 0.0, 1.0);
  vec3 col = mix(deep * light * aAmbient + flashFrom(p) * 0.05, refl, F);

  // The sun's path, spread by the waves that are too small to see.
  vec3 H = normalize(V + aDir); float s2 = rough + 0.0011, c2 = max(H.y, 0.05); vec2 hs = -H.xz / H.y - slope; float glint = exp(-dot(hs, hs) / (2.0 * s2)) / (6.2832 * s2 * c2 * c2 * c2 * c2);
  float fs = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0); col += aSun * max(aDisc, 0.02) * min(glint * fs / (4.0 * max(V.y, 0.06)) * 1.5, 14.0) * lit;

  // Foam
  float f1 = texture2D(foamTex, p / 47.0 + time * vec2(0.006, 0.004) + slope * 0.12).r, f2 = texture2D(foamTex, p.yx / 13.0 - time * vec2(0.011, 0.007)).r, lace = f1 * 0.6 + f2 * 0.55;
  float swash = 0.5 + 0.5 * sin(depth * 1.25 + time * 0.85 + w1.z * 1.6 + f1 * 2.0), shore = exp(-depth / 2.6) * (0.62 + 0.6 * swash) + exp(-depth / 9.0) * smoothstep(0.86, 1.0, swash) * 0.4;
  float caps = smoothstep(1.5 / aSea, 3.3 / sqrt(aSea), w1.z * 0.55 + w2.z * 0.6 + w3.z * 0.42) * calm * 0.62;
  float foam = clamp(smoothstep(0.42, 1.0, shore + (lace - 0.42) * 0.75 * step(0.02, shore)) + smoothstep(0.25, 0.95, (caps + wake * 0.95 + churn * 0.55) * (0.45 + lace)), 0.0, 1.0);
  col = mix(col, vec3(0.78, 0.83, 0.86) * (0.42 + 0.72 * lit) * aAmbient, foam * 0.88);
  col *= mix(0.16, 1.0, smoothstep(0.03, 0.095, here.a)); // Rock overhead

  gl_FragColor = vec4(seen(mix(hazeAt(-V), col, clearTo(dist)), heatFar(mix(0.17 + crest * 0.05, 0.11, F) + foam * 0.05 + clamp(churn, 0.0, 1.0) * 0.05, dist, aDensity)), 1.0);
}`;

export class Ocean {
  readonly mesh: Mesh; private mat: ShaderMaterial; private time = 0; private wakeKey = '';
  /** `heights` is metres above the sea. `land` is the lit map picture, with sunlight in its alpha. `cold` water has dark stones on its bed instead of sand. */
  constructor(scene: Scene, heights: BaseTexture, land: BaseTexture, mirror: boolean, cold = false) {
    const mat = (this.mat = new ShaderMaterial('ocean', scene, 'ocean', { attributes: ['position'], uniforms: ['viewProjection', 'eye', 'time', 'mirror', 'bed', 'ships', 'hulls', ...AIR_UNIFORMS], samplers: ['waves', 'foamTex', 'heights', 'land'], defines: mirror ? ['#define MIRROR'] : [] }));
    mat.backFaceCulling = false; mat.setFloat('mirror', 1); mat.setColor3('bed', cold ? new Color3(0.13, 0.17, 0.18) : new Color3(0.50, 0.43, 0.29)); mat.setTexture('waves', waveTexture(scene, 512)); mat.setTexture('foamTex', foamTexture(scene)); mat.setTexture('heights', heights); mat.setTexture('land', land);
    this.wakes(SHIPS.map(() => true)); this.place();

    // Rings that follow the camera, fine underneath and huge at the horizon.
    const R = 150, S = 160, pos: number[] = [0, 0, 0], idx: number[] = [];
    for (let i = 0; i < R; i++) { const r = 3 * Math.pow(26000, i / (R - 1)); for (let k = 0; k < S; k++) { const a = (k / S) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
    for (let k = 0; k < S; k++) idx.push(0, 1 + k, 1 + ((k + 1) % S));
    for (let i = 0; i < R - 1; i++) for (let k = 0; k < S; k++) { const a = 1 + i * S + k, b = 1 + i * S + ((k + 1) % S); idx.push(a, a + S, b, b, a + S, b + S); }
    const m = (this.mesh = new Mesh('sea', scene)), d = new VertexData(); d.positions = pos; d.indices = idx; d.applyToMesh(m); m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.freezeWorldMatrix();
  }
  /** Mountains reflected in the water, where the quality setting has them. */
  set mirror(on: boolean) { this.mat.setFloat('mirror', on ? 1 : 0); }
  /** The submarines, which move: place, heading and how much foam there is around each, 0 to 1. */
  boats: Foaming[] = [];
  private place(): void {
    const all = [...this.hulls.map((s) => ({ ...s, foam: 1 })), ...Array.from({ length: BOATS }, (_, i) => { const b = this.boats[i]; return { x: b?.foam ? b.x : 1e7, z: b?.z ?? 0, heading: b?.heading ?? 0, length: SUB_LENGTH, beam: SUB_BEAM * 0.8, foam: b?.foam ?? 0 }; })];
    this.mat.setArray4('ships', all.flatMap((s) => [s.x, s.z, Math.cos(s.heading), Math.sin(s.heading)])); this.mat.setArray4('hulls', all.flatMap((s) => [s.length / 2, s.beam / 2, s.foam, 0]));
  }
  private hulls: { x: number; z: number; heading: number; length: number; beam: number }[] = []; private busy = false;
  /** Which ships still leave foam, in the order of `SHIPS`. A sunk one's is moved far away. */
  wakes(on: boolean[]): void {
    const key = on.join(); if (key === this.wakeKey) return; this.wakeKey = key;
    this.hulls = SHIPS.map((s, i) => ({ x: on[i] ? s.x : 1e7, z: s.z, heading: s.heading, length: s.length, beam: s.beam })); this.place();
  }
  update(dt: number, eye: Vector3): void { this.time += dt; const busy = this.boats.some((b) => b.foam > 0); if (busy || this.busy) this.place(); this.busy = busy; this.mat.setFloat('time', this.time); this.mat.setVector3('eye', eye); light(this.mat); }
}
