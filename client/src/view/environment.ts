/** Everything you fly over and through: sky, light, terrain, sea, trees and clouds. */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, CELL, GRID, HALF, STRUCTURES, type Terrain, clamp, fbm, insideStructure, noise, rng, smoothstep } from '@levelflight/shared';
import { FOG_DENSITY, HORIZON, SUN_COLOUR, SUN_DIR, ZENITH } from './palette.ts';
import { PuffSystem } from './puffs.ts';
import { solid, type P3 } from './geometry.ts';

const vec = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;

ShaderStore.ShadersStore.skyVertexShader = `
precision highp float; attribute vec3 position; uniform mat4 view; uniform mat4 projection; varying vec3 vDir;
void main() { vDir = position; vec4 p = projection * vec4(mat3(view) * position, 1.0); gl_Position = p.xyww * vec4(1.0, 1.0, 0.99999, 1.0); }`;
ShaderStore.ShadersStore.skyFragmentShader = `
precision highp float; varying vec3 vDir; uniform float time; uniform float clouds;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir), sun = normalize(${vec([SUN_DIR.x, SUN_DIR.y, SUN_DIR.z])});
  float up = max(d.y, 0.0), c = max(dot(d, sun), 0.0);
  vec3 sky = mix(${vec(HORIZON)}, ${vec(ZENITH)}, 1.0 - pow(1.0 - up, 3.2));
  sky += ${vec(SUN_COLOUR)} * (pow(c, 6.0) * 0.10 + pow(c, 48.0) * 0.22 + pow(c, 900.0) * 1.2) ;
  // Thin high cirrus, stretched by the wind.
  if (d.y > 0.02 && clouds > 0.0) {
    vec2 p = d.xz / (d.y + 0.12) * vec2(0.9, 2.2) + time * 0.004;
    float w = fb(p + fb(p * 1.7) * 1.3), a = smoothstep(0.5, 0.95, w) * smoothstep(0.02, 0.3, d.y) * 0.5;
    sky = mix(sky, vec3(0.86, 0.88, 0.92) + ${vec(SUN_COLOUR)} * pow(c, 8.0) * 0.5, a);
  }
  sky += ${vec(SUN_COLOUR)} * smoothstep(0.99985, 0.99995, dot(d, sun)) * 30.0 * clouds;
  // Below the horizon only reflections look here.
  if (d.y < 0.0) sky = mix(${vec(HORIZON)}, vec3(0.05, 0.10, 0.14), smoothstep(0.0, -0.25, d.y));
  gl_FragColor = vec4(sky, 1.0);
}`;

export interface Quality { trees: number; clouds: number; shadows: boolean; albedo: number }

export class Environment {
  readonly sun: DirectionalLight;
  readonly env: BaseTexture;
  /** Bird's-eye picture of the map, reused by the radar and the menu. */
  mapImage!: HTMLCanvasElement;
  private sky: Mesh; private skyMat: ShaderMaterial; private water!: Mesh; private waves: Texture[] = [];
  private clouds: PuffSystem; private cloudTick = 0; private time = 0;

  constructor(scene: Scene, terrain: Terrain, q: Quality) {
    scene.clearColor.set(...HORIZON, 1);
    scene.fogMode = Scene.FOGMODE_EXP2; scene.fogDensity = FOG_DENSITY; scene.fogColor = new Color3(...HORIZON).toGammaSpace(); // PBR materials convert it back to linear

    const mkSky = (clouds: number) => {
      const m = new ShaderMaterial('sky', scene, 'sky', { attributes: ['position'], uniforms: ['view', 'projection', 'time', 'clouds'] });
      m.backFaceCulling = false; m.disableDepthWrite = true; m.setFloat('time', 0); m.setFloat('clouds', clouds); return m;
    };
    this.skyMat = mkSky(1);
    const sky = (this.sky = CreateSphere('sky', { diameter: 2, segments: 24 }, scene));
    sky.material = this.skyMat; sky.infiniteDistance = true; sky.applyFog = false; sky.isPickable = false; sky.alwaysSelectAsActiveMesh = true;

    // Reflections come from the same sky, rendered once into a cube and blurred for rough surfaces.
    const probeSky = CreateSphere('probe', { diameter: 2, segments: 24 }, scene);
    probeSky.material = mkSky(0); probeSky.applyFog = false; probeSky.alwaysSelectAsActiveMesh = true; probeSky.layerMask = 0;
    const probe = new ReflectionProbe('env', 128, scene, true, true, true);
    probe.renderList!.push(probeSky); probe.refreshRate = 0; probe.cubeTexture.gammaSpace = false;
    probe.cubeTexture.onAfterUnbindObservable.addOnce(() => {
      setTimeout(() => { void new HDRFiltering(scene.getEngine(), { hdrScale: 1 }).prefilter(probe.cubeTexture); }, 0);
    });
    this.env = probe.cubeTexture; scene.environmentTexture = this.env; scene.environmentIntensity = 0.9;

    this.sun = new DirectionalLight('sun', new Vector3(-SUN_DIR.x, -SUN_DIR.y, -SUN_DIR.z), scene);
    this.sun.diffuse = new Color3(...SUN_COLOUR); this.sun.intensity = 4.2;
    const fill = new HemisphericLight('fill', new Vector3(0, 1, 0), scene);
    fill.diffuse = new Color3(0.45, 0.6, 0.85); fill.groundColor = new Color3(0.18, 0.2, 0.16); fill.intensity = 0.7; fill.specular = Color3.Black();

    this.buildTerrain(scene, terrain, q);
    this.buildWater(scene, terrain);
    if (q.trees) this.buildTrees(scene, terrain, q.trees);

    this.clouds = new PuffSystem('clouds', scene, 1400, false, 5);
    const r = rng(42);
    for (let i = 0; i < q.clouds; i++) {
      const cx = (r() - 0.5) * 24000, cz = (r() - 0.5) * 24000, cy = 1900 + r() * 900, big = 0.6 + r() * 1.1;
      for (let k = 0; k < 15; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * 620 * big, tall = (1 - d / (700 * big)) * 260 * big, shade = 0.86 + r() * 0.14;
        this.clouds.add({
          x: cx + Math.cos(a) * d, y: cy + r() * tall, z: cz + Math.sin(a) * d * 0.75, size: (170 + r() * 190) * big, life: Infinity,
          r: 0.92 * shade, g: 0.94 * shade, b: 0.98 * shade, a: 0.62, ragged: 0.95, lit: 1, seed: r() * 40,
        });
      }
    }
  }

  private buildTerrain(scene: Scene, terrain: Terrain, q: Quality): void {
    const h = terrain.heights, N = GRID, normals = new Float32Array(N * N * 3);
    const H = (i: number, j: number) => h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = (H(i - 1, j) - H(i + 1, j)) / (2 * CELL), dz = (H(i, j - 1) - H(i, j + 1)) / (2 * CELL), l = 1 / Math.sqrt(dx * dx + dz * dz + 1), o = (j * N + i) * 3;
      normals[o] = dx * l; normals[o + 1] = l; normals[o + 2] = dz * l;
    }
    const light = this.bakeLight(h);
    const mat = new PBRMaterial('terrain', scene);
    mat.metallic = 0; mat.roughness = 0.95; mat.specularIntensity = 0.35; mat.environmentIntensity = 0.55;
    mat.albedoTexture = this.bakeAlbedo(scene, terrain, normals, light, q.albedo);
    const detail = this.detailTexture(scene);
    mat.detailMap.isEnabled = true; mat.detailMap.texture = detail; mat.detailMap.diffuseBlendLevel = 0.42; mat.detailMap.bumpLevel = 0.9; mat.detailMap.roughnessBlendLevel = 0;

    // Chunks with four levels of detail. Skirts hide the seams between levels.
    const C = 64, per = (N - 1) / C;
    for (let cj = 0; cj < per; cj++) for (let ci = 0; ci < per; ci++) {
      let top = -1e9; for (let j = 0; j <= C; j += 4) for (let i = 0; i <= C; i += 4) top = Math.max(top, h[(cj * C + j) * N + ci * C + i]);
      if (top < -12) continue;
      const build = (step: number): Mesh => {
        const n = C / step, w = n + 1, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
        const put = (i: number, j: number, drop: number) => {
          const gi = ci * C + i * step, gj = cj * C + j * step, o = gj * N + gi;
          pos.push(-HALF + gi * CELL, h[o] - drop, -HALF + gj * CELL); nor.push(normals[o * 3], normals[o * 3 + 1], normals[o * 3 + 2]); uv.push(gi / (N - 1), gj / (N - 1));
        };
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(i, j, 0);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
        const edge: [number, number][] = [];
        for (let i = 0; i < n; i++) edge.push([i, 0]); for (let j = 0; j < n; j++) edge.push([n, j]);
        for (let i = n; i > 0; i--) edge.push([i, n]); for (let j = n; j > 0; j--) edge.push([0, j]);
        const base = pos.length / 3, E = edge.length; for (const [i, j] of edge) put(i, j, 12 * step);
        for (let k = 0; k < E; k++) { const a = edge[k][1] * w + edge[k][0], b = edge[(k + 1) % E][1] * w + edge[(k + 1) % E][0], c = base + k, d = base + ((k + 1) % E); idx.push(a, c, b, b, c, d); }
        const m = new Mesh(`ground${ci}_${cj}_${step}`, scene), vd = new VertexData();
        vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx; vd.applyToMesh(m);
        m.material = mat; m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; return m;
      };
      const m = build(1); m.addLODLevel(1900, build(2)); m.addLODLevel(4200, build(4)); m.addLODLevel(8000, build(8));
    }
    mat.backFaceCulling = false; mat.freeze();
  }

  /** Sun shadows and a soft occlusion term, marched over the height grid once at start-up. */
  private bakeLight(h: Float32Array): Float32Array {
    const N = GRID, S = 2, W = (N - 1) / S + 1, out = new Float32Array(W * W), flat = Math.hypot(SUN_DIR.x, SUN_DIR.z);
    const sx = SUN_DIR.x / flat, sz = SUN_DIR.z / flat, rise = SUN_DIR.y / flat;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const h0 = Math.max(0, h[j * S * N + i * S]) + 3; let lit = 1;
      for (let d = 1.6, k = 0; k < 34; k++, d *= 1.13) {
        const gi = Math.round(i * S + sx * d), gj = Math.round(j * S + sz * d); if (gi < 0 || gj < 0 || gi >= N || gj >= N) break;
        const gap = h0 + rise * d * CELL - h[gj * N + gi]; lit = Math.min(lit, 0.5 + (gap / (d * CELL)) * 9); if (lit <= 0) { lit = 0; break; }
      }
      let occ = 0; const c = h[j * S * N + i * S];
      for (const [a, b] of [[8, 0], [-8, 0], [0, 8], [0, -8], [20, 0], [-20, 0], [0, 20], [0, -20]]) {
        const gi = clamp(i * S + a, 0, N - 1), gj = clamp(j * S + b, 0, N - 1); occ += Math.max(0, Math.max(0, h[gj * N + gi]) - Math.max(0, c)) / (Math.hypot(a, b) * CELL);
      }
      out[j * W + i] = (0.34 + 0.66 * lit) * (1 - Math.min(0.45, occ * 0.09));
    }
    return out;
  }

  private bakeAlbedo(scene: Scene, terrain: Terrain, normals: Float32Array, light: Float32Array, size: number): Texture {
    const data = new Uint8Array(size * size * 4), N = GRID, W = (N - 1) / 2 + 1;
    const sample = (a: Float32Array, w: number, u: number, v: number, stride = 1, c = 0) => {
      const x = u * (w - 1.001), y = v * (w - 1.001), i = x | 0, j = y | 0, fx = x - i, fy = y - j, o = (j * w + i) * stride + c;
      return (a[o] * (1 - fx) + a[o + stride] * fx) * (1 - fy) + (a[o + w * stride] * (1 - fx) + a[o + (w + 1) * stride] * fx) * fy;
    };
    const mix = (a: number[], b: number[], t: number) => { a[0] += (b[0] - a[0]) * t; a[1] += (b[1] - a[1]) * t; a[2] += (b[2] - a[2]) * t; };
    // sRGB values
    const SAND = [196, 180, 142], GRASS = [92, 106, 62], DRY = [128, 124, 82], FOREST = [46, 66, 36], ROCK = [122, 112, 102], DARK = [84, 78, 74], SNOW = [240, 244, 250], FIELD = [112, 122, 74];
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const u = (i + 0.5) / size, v = (j + 0.5) / size, x = (u - 0.5) * 2 * HALF, z = (v - 0.5) * 2 * HALF, y = terrain.height(x, z), o = (j * size + i) * 4;
      let c = [60, 74, 70];
      if (y > -30) {
        const ny = sample(normals, N, u, v, 3, 1), n1 = fbm(x / 260, z / 260, 3, 201), n2 = noise(x / 34, z / 34, 207), n3 = noise(x / 900, z / 900, 209);
        c = [...GRASS]; mix(c, DRY, smoothstep(0.45, 0.7, n3)); mix(c, FOREST, smoothstep(0.42, 0.56, n1) * smoothstep(760, 420, y) * 0.92);
        mix(c, ROCK, smoothstep(520, 900, y + n1 * 260) * 0.8);
        const steep = smoothstep(0.86, 0.68, ny + (n2 - 0.5) * 0.12); const rock = [...ROCK]; mix(rock, DARK, n2 * 0.7 + (Math.sin(y / 17 + n1 * 9) > 0.35 ? 0.25 : 0)); mix(c, rock, steep);
        mix(c, SNOW, smoothstep(980, 1160, y + (n1 - 0.5) * 420) * smoothstep(0.6, 0.78, ny));
        mix(c, SAND, smoothstep(11, 4, y + n2 * 5) * smoothstep(0.6, 0.85, ny));
        for (const a of AIRFIELDS) { const dx = Math.max(0, Math.abs(x - a.x) - 830), dz = Math.max(0, Math.abs(z - a.z) - 330), d = Math.hypot(dx, dz); if (d < 60) mix(c, FIELD, smoothstep(60, 0, d) * 0.85); }
        const k = 0.9 + n2 * 0.2; c = [c[0] * k, c[1] * k, c[2] * k];
      }
      const l = Math.pow(sample(light, W, u, v), 1 / 2.2);
      data[o] = Math.min(255, c[0] * l); data[o + 1] = Math.min(255, c[1] * l); data[o + 2] = Math.min(255, c[2] * (l * 0.92 + 0.08)); data[o + 3] = 255;
    }
    // Radar and menu map
    const M = 512, cv = (this.mapImage = document.createElement('canvas')); cv.width = cv.height = M;
    const cx = cv.getContext('2d')!, im = cx.createImageData(M, M), st = size / M;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const s = ((((M - 1 - j) * st) | 0) * size + ((i * st) | 0)) * 4, d = (j * M + i) * 4, y = terrain.height((i / M - 0.5) * 2 * HALF, (0.5 - j / M) * 2 * HALF);
      const deep = smoothstep(-60, 0, y); for (let c = 0; c < 3; c++) im.data[d + c] = y > 0 ? data[s + c] : [24, 58, 82][c] * (0.75 + deep * 0.6); im.data[d + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    const t = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; t.gammaSpace = true;
    return t;
  }

  /** Tiling close-up grain: red is brightness, green and alpha are the normal, as Babylon's detail map expects. */
  private detailTexture(scene: Scene): Texture {
    const S = 512, hgt = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
    // Tileable noise: blend four offset copies.
    const f = (x: number, y: number) => fbm(x / 34, y / 34, 5, 301);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const u = i / S, v = j / S; hgt[j * S + i] = (f(i, j) * (1 - u) + f(i - S, j) * u) * (1 - v) + (f(i, j - S) * (1 - u) + f(i - S, j - S) * u) * v; }
    const at = (i: number, j: number) => hgt[((j + S) % S) * S + ((i + S) % S)];
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const o = (j * S + i) * 4; d[o] = clamp(128 + (at(i, j) - 0.5) * 420, 0, 255); d[o + 1] = clamp(128 + (at(i, j - 1) - at(i, j + 1)) * 900, 0, 255); d[o + 2] = 128; d[o + 3] = clamp(128 + (at(i - 1, j) - at(i + 1, j)) * 900, 0, 255);
    }
    const t = RawTexture.CreateRGBATexture(d, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.uScale = t.vScale = 130; t.anisotropicFilteringLevel = 8; return t;
  }

  private buildWater(scene: Scene, terrain: Terrain): void {
    const size = 120000, m = (this.water = CreateGround('sea', { width: size, height: size, subdivisions: 48 }, scene));
    const mat = new PBRMaterial('sea', scene); mat.metallic = 0; mat.roughness = 0.13; mat.indexOfRefraction = 1.33; mat.environmentIntensity = 1;
    // Depth colour: turquoise shallows, a broken foam line, dark open water.
    const S = 1024, d = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S - 0.5) * 2 * HALF, z = ((j + 0.5) / S - 0.5) * 2 * HALF, y = terrain.height(x, z), o = (j * S + i) * 4;
      const shallow = smoothstep(-34, -1, y), foam = smoothstep(-5.5, -1.5, y) * smoothstep(0.35, 0.7, noise(x / 40, z / 40, 401)), c = [6 + shallow * 40, 34 + shallow * 92, 58 + shallow * 78];
      for (let k = 0; k < 3; k++) d[o + k] = c[k] + (225 - c[k]) * foam * 0.75; d[o + 3] = 255;
    }
    const a = RawTexture.CreateRGBATexture(d, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
    a.wrapU = a.wrapV = Texture.CLAMP_ADDRESSMODE; a.uScale = a.vScale = size / (2 * HALF); a.gammaSpace = true;
    a.uRotationCenter = a.vRotationCenter = 0; a.uOffset = a.vOffset = -(size / (2 * HALF) - 1) / 2; mat.albedoTexture = a;

    const W = 512, hgt = new Float32Array(W * W), waves = Array.from({ length: 46 }, (_, i) => { const r = rng(900 + i), k = 2 + Math.floor(r() * r() * 34), an = (r() - 0.5) * 2.3, kx = Math.round(Math.cos(an) * k), kz = Math.round(Math.sin(an) * k); return { kx, kz, a: 1 / (1 + Math.hypot(kx, kz)) ** 1.05, p: r() * 6.28 }; });
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let s = 0; for (const w of waves) s += w.a * Math.sin(((w.kx * i + w.kz * j) / W) * Math.PI * 2 + w.p); hgt[j * W + i] = s; }
    const nm = (alpha: boolean) => {
      const o8 = new Uint8Array(W * W * 4), at = (i: number, j: number) => hgt[((j + W) % W) * W + ((i + W) % W)];
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
        const o = (j * W + i) * 4, nx = clamp(128 + (at(i - 1, j) - at(i + 1, j)) * 330, 0, 255), ny = clamp(128 + (at(i, j - 1) - at(i, j + 1)) * 330, 0, 255);
        if (alpha) { o8[o] = 128; o8[o + 1] = ny; o8[o + 2] = 128; o8[o + 3] = nx; } else { o8[o] = nx; o8[o + 1] = ny; o8[o + 2] = 240; o8[o + 3] = 255; }
      }
      const t = RawTexture.CreateRGBATexture(o8, W, W, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t;
    };
    const big = nm(false), small = nm(true); big.uScale = big.vScale = size / 620; big.level = 0.55; small.uScale = small.vScale = size / 97; small.wAng = 0.5;
    mat.bumpTexture = big; mat.detailMap.isEnabled = true; mat.detailMap.texture = small; mat.detailMap.diffuseBlendLevel = 0; mat.detailMap.bumpLevel = 0.6; this.waves = [big, small];
    m.material = mat; m.isPickable = false; m.receiveShadows = false; m.freezeWorldMatrix();
  }

  private buildTrees(scene: Scene, terrain: Terrain, count: number): void {
    const cone = (r: number, y0: number, y1: number): P3[][] => Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * 6.283, b = ((i + 1) / 5) * 6.283; return [[Math.cos(a) * r, y0, Math.sin(a) * r], [0, y1, 0], [Math.cos(b) * r, y0, Math.sin(b) * r]] as P3[]; });
    const mat = new PBRMaterial('trees', scene); mat.metallic = 0; mat.roughness = 1; mat.albedoColor = new Color3(0.045, 0.085, 0.03); mat.backFaceCulling = false; mat.environmentIntensity = 0.5;
    const r = rng(77), cells = new Map<number, number[]>(), Q = new Quaternion(), M = Matrix.Identity(); let made = 0;
    for (let i = 0; i < count * 9 && made < count; i++) {
      const x = (r() - 0.5) * 2 * (HALF - 300), z = (r() - 0.5) * 2 * (HALF - 300), y = terrain.height(x, z);
      if (y < 9 || y > 720 || fbm(x / 260, z / 260, 3, 201) < 0.47) continue;
      if (Math.hypot(terrain.height(x + 12, z) - y, terrain.height(x, z + 12) - y) > 12) continue;
      if (AIRFIELDS.some((a) => Math.abs(x - a.x) < 880 && Math.abs(z - a.z) < 330)) continue;
      if (STRUCTURES.some((s) => insideStructure(s, { x, y: s.pos.y + 1, z }, 12))) continue;
      const s = 0.8 + r() * 0.9, key = Math.floor((x + HALF) / 1600) * 100 + Math.floor((z + HALF) / 1600);
      Matrix.ComposeToRef(new Vector3(s, s * (0.9 + r() * 0.4), s), Quaternion.RotationYawPitchRollToRef(r() * 6.28, 0, 0, Q), new Vector3(x, y - 1, z), M);
      let list = cells.get(key); if (!list) cells.set(key, (list = [])); M.copyToArray(list, list.length); made++;
    }
    for (const list of cells.values()) {
      const m = solid('trees', scene, [...cone(5.5, 1, 10), ...cone(4, 7, 16)]); m.material = mat; m.isPickable = false;
      m.thinInstanceSetBuffer('matrix', new Float32Array(list), 16, true); m.thinInstanceRefreshBoundingInfo(); m.addLODLevel(5200, null);
    }
  }

  update(dt: number, eye: Vector3): void {
    this.time += dt; this.skyMat.setFloat('time', this.time);
    const [a, b] = this.waves; a.uOffset = this.time * 0.006; a.vOffset = this.time * 0.004; b.uOffset = -this.time * 0.021; b.vOffset = this.time * 0.017;
    // Clouds barely move; re-sorting them a few times a second is plenty.
    if (this.cloudTick-- <= 0) { this.cloudTick = 12; this.clouds.update(0, eye); }
  }
  get skyMesh(): Mesh { return this.sky; }
  get seaMesh(): Mesh { return this.water; }
}
