/** Everything you fly over and through: sky, light, terrain, sea, trees and clouds. */
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering';
import { ToHalfFloat } from '@babylonjs/core/Misc/halfFloat';
import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, BRIDGES, CELL, CLEARINGS, CLEARING_RADIUS, GRID, HALF, ICE, type MapId, PLAN, PLOT, STREETS, type SkyId, type Terrain, fromStreets, plotAt, roadHeight, toStreets, type Vec3, Weather, clamp, fbm, noise, smoothstep, v3 } from '@levelflight/shared';
import { CloudField } from './clouds.ts';
import { HEAT_GLSL } from './heat.ts';
import { Lamps } from './lamps.ts';
import { AIR, AIR_GLSL, AIR_UNIFORMS, LOOKS, type Rgb, light, mixAir, setSky } from './palette.ts';
import { plantForest } from './forest.ts';
import { type Foaming, Ocean } from './ocean.ts';
import { Rain } from './rain.ts';
import { buildTowers } from './city.ts';
import { type Land, groundMaterial, plainLand } from './terrainMaterial.ts';
import { StandIn } from './standin.ts';
import { buildRocks, underRocks, withRocks } from './rocks.ts';
import { type Surfaces, groundArray } from './textures.ts';

ShaderStore.ShadersStore.skyVertexShader = `
precision highp float; attribute vec3 position; uniform mat4 view; uniform mat4 projection; varying vec3 vDir;
void main() { vDir = position; vec4 p = projection * vec4(mat3(view) * position, 1.0); gl_Position = p.xyww * vec4(1.0, 1.0, 0.99999, 1.0); }`;
ShaderStore.ShadersStore.skyFragmentShader = `
precision highp float; varying vec3 vDir; uniform float time; uniform float clouds; ${AIR_GLSL} ${HEAT_GLSL}
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
// One star at most in each cell of a grid on the six sides of a cube.
float stars(vec3 d) {
  vec3 a = abs(d); vec2 q = a.x > a.y && a.x > a.z ? d.yz / a.x : a.y > a.z ? d.xz / a.y + 7.0 : d.xy / a.z + 19.0; q *= 64.0; vec2 c = floor(q); float k = h(c);
  if (k < 0.72) return 0.0; vec2 at = vec2(h(c + 3.1), h(c + 9.7)) * 0.7 + 0.15; float r = length(fract(q) - at), big = pow((k - 0.72) / 0.28, 7.0); return smoothstep(0.075 + big * 0.07, 0.0, r) * (0.1 + big * 1.5);
}
void main() {
  vec3 d = normalize(vDir); float up = max(d.y, 0.0), c = max(dot(d, aDir), 0.0);
  vec3 sky = mix(hazeAt(d), aZenith, 1.0 - pow(1.0 - up, 3.2));
  sky += aSun * (pow(c, 6.0) * 0.10 + pow(c, 48.0) * 0.22 + pow(c, 900.0) * 1.2) * aDisc;
  if (aStars > 0.0 && clouds > 0.0) sky += vec3(0.85, 0.92, 1.0) * stars(d) * aStars * smoothstep(0.03, 0.3, d.y);
  // Thin high cirrus, stretched by the wind.
  if (d.y > 0.02 && clouds > 0.0 && aCirrus > 0.0) {
    vec2 p = d.xz / (d.y + 0.12) * vec2(0.9, 2.2) + time * 0.004;
    float w = fb(p + fb(p * 1.7) * 1.3), a = smoothstep(0.5, 0.95, w) * smoothstep(0.02, 0.3, d.y) * 0.5 * aCirrus;
    sky = mix(sky, aShade * 0.55 + aGlow * 0.92 + aSun * pow(c, 8.0) * 0.5 * aDisc, a);
  }
  sky += aSun * smoothstep(0.99985, 0.99995, dot(d, aDir)) * 30.0 * clouds * aDisc;
  // Below the horizon only reflections look here.
  if (d.y < 0.0) sky = mix(hazeAt(d), vec3(0.05, 0.10, 0.14) * aAmbient, smoothstep(0.0, -0.25, d.y));
  float warm = mix(0.03 + 0.14 * pow(1.0 - up, 5.0) + 1.6 * smoothstep(0.9998, 0.99995, dot(d, aDir)) * aDisc, 0.17, aVeil);
  gl_FragColor = vec4(seen(mix(sky, aVeilColour, aVeil), warm), 1.0);
}`;

/** What the ground of each map is like. */
const LANDS: Record<MapId, Land> = { isles: 'green', reef: 'green', city: 'city', fjords: 'snow', canyon: 'desert' };

export interface Quality { trees: number; /** Small houses around a city, which are only for show. */ houses: number; /** Cards for each round part of a cloud. */ clouds: number; /** Raindrops. */ rain: number; shadows: boolean; mirror: boolean; /** How far out the land keeps its shape: 1 is normal, less is coarser. */ land: number }

export class Environment {
  readonly sun: DirectionalLight;
  readonly env: BaseTexture;
  /** Bird's-eye picture of the map, reused by the radar and the menu. */
  mapImage!: HTMLCanvasElement;
  private sky: Mesh; private skyMat: ShaderMaterial; private ocean!: Ocean;
  private clouds: CloudField; private rain: Rain | null = null; private lamps: Lamps | null = null; private time = 0; private fill: HemisphericLight; private scene: Scene; private strikeIn = 4; private flashAge = 9; private calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** The clouds that are drawn. A match decides with its own copy, which is the same. */
  readonly weather: Weather;
  /** Lightning has struck: its path from the cloud to the ground. */
  onStrike: ((path: Vec3[]) => void) | null = null;

  constructor(scene: Scene, terrain: Terrain, q: Quality, surfaces: Surfaces, sky: SkyId = 'day') {
    setSky(sky); this.scene = scene; this.terrain = terrain; scene.clearColor.set(...AIR.horizon, 1); scene.fogMode = Scene.FOGMODE_EXP2;

    const mkSky = (clouds: number) => {
      const m = new ShaderMaterial('sky', scene, 'sky', { attributes: ['position'], uniforms: ['view', 'projection', 'time', 'clouds', ...AIR_UNIFORMS] }); light(m);
      m.backFaceCulling = false; m.disableDepthWrite = true; m.setFloat('time', 0); m.setFloat('clouds', clouds); return m;
    };
    this.skyMat = mkSky(1);
    const dome = (this.sky = CreateSphere('sky', { diameter: 2, segments: 24 }, scene));
    dome.material = this.skyMat; dome.infiniteDistance = true; dome.applyFog = false; dome.isPickable = false; dome.alwaysSelectAsActiveMesh = true;

    // Reflections come from the same sky, rendered once into a cube and blurred for rough surfaces.
    const probeSky = CreateSphere('probe', { diameter: 2, segments: 24 }, scene);
    probeSky.material = mkSky(0); probeSky.applyFog = false; probeSky.alwaysSelectAsActiveMesh = true; probeSky.layerMask = 0;
    const probe = new ReflectionProbe('env', 128, scene, true, true, true);
    probe.renderList!.push(probeSky); probe.refreshRate = 0; probe.cubeTexture.gammaSpace = false;
    probe.cubeTexture.onAfterUnbindObservable.addOnce(() => {
      setTimeout(() => { void new HDRFiltering(scene.getEngine(), { hdrScale: 1 }).prefilter(probe.cubeTexture); }, 0);
    });
    this.env = probe.cubeTexture; scene.environmentTexture = this.env; scene.environmentIntensity = AIR.env;

    this.sun = new DirectionalLight('sun', AIR.dir.scale(-1), scene);
    const fill = (this.fill = new HemisphericLight('fill', new Vector3(0, 1, 0), scene)); fill.specular = Color3.Black(); this.relight();

    this.buildLand(scene, terrain, q, surfaces);

    this.weather = new Weather(terrain, sky); this.clouds = new CloudField(scene, this.weather, q.clouds);
    if (this.weather.deck) this.rain = new Rain(scene, q.rain, terrain.map === 'fjords');
    if (LOOKS[sky].below.lamps || LOOKS[sky].storm) this.lamps = new Lamps(scene, (terrain.skyline?.blocks ?? []).filter((b) => b.kind === 'pylon' || (b.top > 175 && terrain.skyline!.roof(b.x, b.z) <= b.top)).slice(0, 150).map((b) => v3(b.x, b.top + 3, b.z)), terrain.skyline ? BRIDGES.flatMap((b) => Array.from({ length: 58 }, (_, i) => { const along = (Math.floor(i / 2) - 14) * 48, [x, z] = fromStreets(b.u + along, b.v + (i % 2 ? 11 : -11)); return v3(x, roadHeight(b, along) + 8, z); })) : []);
  }

  private terrain: Terrain; private lit = ''; private standIns: StandIn[] = [];
  private buildLand(scene: Scene, terrain: Terrain, q: Quality, surfaces: Surfaces): void {
    const h = terrain.heights, N = GRID, normals = new Float32Array(N * N * 3);
    const H = (i: number, j: number) => h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const dx = (H(i - 1, j) - H(i + 1, j)) / (2 * CELL), dz = (H(i, j - 1) - H(i, j + 1)) / (2 * CELL), l = 1 / Math.sqrt(dx * dx + dz * dz + 1), o = (j * N + i) * 3;
      normals[o] = dx * l; normals[o + 1] = l; normals[o + 2] = dz * l;
    }
    // Towers throw shadows and are mirrored in the water like hills.
    const sky = terrain.skyline, tall = sky ? h.map((y, o) => (y > 0 ? Math.max(y, sky.roof(-HALF + (o % N) * CELL, -HALF + Math.floor(o / N) * CELL)) : y)) : h;
    const light = this.bakeLight(h, withRocks(terrain, tall), underRocks(terrain));
    const map = (data: Uint8Array, size: number) => { const t = RawTexture.CreateRGBATexture(data, size, size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; return t; };
    const land = LANDS[terrain.map], desert = land === 'desert', snowy = land === 'snow';
    // How wooded, and how dry, the land is. The ground shader and the trees use the same numbers.
    const wood = (x: number, z: number, y: number) => (desert ? 0 : sky && this.plot(terrain, x, z) ? (this.plot(terrain, x, z) === PLOT.park ? 0.75 : 0) : smoothstep(0.42, 0.56, fbm(x / 260, z / 260, 3, 201)) * smoothstep(800, 460, y) * smoothstep(8, 22, y));
    const shape = new Uint8Array(N * N * 4), W = (N - 1) / 2 + 1, shade = new Uint8Array(W * W * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * N + i, x = -HALF + i * CELL, z = -HALF + j * CELL; let field = 0;
      for (const a of AIRFIELDS) { const d = Math.hypot(Math.max(0, Math.abs(x - a.x) - 830), Math.max(0, Math.abs(z - a.z) - 330)); field = Math.max(field, smoothstep(70, 0, d)); }
      for (const c of CLEARINGS[terrain.map]) field = Math.max(field, 0.5 * smoothstep(60, 0, Math.hypot(x - c.x, z - c.z) - CLEARING_RADIUS));
      shape[o * 4] = normals[o * 3] * 127.5 + 127.5; shape[o * 4 + 1] = normals[o * 3 + 2] * 127.5 + 127.5; shape[o * 4 + 2] = h[o] > 0 ? wood(x, z, h[o]) * (1 - field) * 255 : 0; shape[o * 4 + 3] = 255 * (field > 0 ? 0.6 + field * 0.4 : 0.6 * smoothstep(0.72, 0.4, noise(x / 900, z / 900, 209)));
    }
    for (let o = 0; o < W * W; o++) { shade[o * 4] = light.sun[o] * 255; shade[o * 4 + 1] = light.open[o] * 255; shade[o * 4 + 3] = 255; }
    const mat = groundMaterial(scene, { colour: groundArray(scene, surfaces.colour, surfaces.size), normal: groundArray(scene, surfaces.normal, surfaces.size), shape: map(shape, N), light: map(shade, W), land, plan: sky ? this.planTexture(scene, sky.plan) : undefined });
    const half = new Uint16Array(N * N); for (let o = 0; o < N * N; o++) half[o] = ToHalfFloat(tall[o]);
    const heights = RawTexture.CreateRTexture(half, N, N, scene, false, false, Texture.BILINEAR_SAMPLINGMODE, Constants.TEXTURETYPE_HALF_FLOAT); heights.wrapU = heights.wrapV = Texture.CLAMP_ADDRESSMODE;
    const picture = map(this.paintMap(terrain, normals, light), 1024); this.ocean = new Ocean(scene, heights, picture, q.mirror, snowy); const ground: Mesh[] = [];
    const sunAt = (x: number, z: number) => light.sun[clamp(Math.round((z / HALF + 1) / 2 * (W - 1)), 0, W - 1) * W + clamp(Math.round((x / HALF + 1) / 2 * (W - 1)), 0, W - 1)];
    if (q.trees && !desert) plantForest(scene, terrain, q.trees, wood, sunAt, snowy); const towers = buildTowers(scene, terrain, q.houses, sunAt);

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
        m.isPickable = false; m.applyFog = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; ground.push(m); return m;
      };
      const m = build(1); m.addLODLevel(1900 * q.land, build(2)); m.addLODLevel(4200 * q.land, build(4)); m.addLODLevel(8000 * q.land, build(8));
    }
    const rocks = buildRocks(scene, terrain); this.standIns = [new StandIn(mat, plainLand(scene, picture), ground), ...(rocks.length ? [new StandIn(mat, plainLand(scene, picture), rocks)] : []), ...(towers ? [towers] : [])];
  }

  /** What the block of streets at a place is used for, as in `PLOT`. */
  private plot(terrain: Terrain, x: number, z: number): number { const [u, v] = toStreets(x, z); return plotAt(terrain.skyline!.plan, Math.floor(u / STREETS.x), Math.floor(v / STREETS.z)); }
  private planTexture(scene: Scene, plan: Uint8Array): RawTexture {
    const d = new Uint8Array(plan.length * 4); plan.forEach((p, i) => { d[i * 4] = p; d[i * 4 + 3] = 255; }); return RawTexture.CreateRGBATexture(d, PLAN.size, PLAN.size, scene, false, false, Texture.NEAREST_SAMPLINGMODE);
  }

  /** Sun shadows and a soft occlusion term, marched over the height grid once at start-up. */
  private bakeLight(ground: Float32Array, h: Float32Array, /** What rock overhead leaves of the sky's light. */ roof: Float32Array | null): { sun: Float32Array; open: Float32Array } {
    const N = GRID, S = 2, W = (N - 1) / S + 1, sun = new Float32Array(W * W), open = new Float32Array(W * W), flat = Math.hypot(AIR.dir.x, AIR.dir.z);
    const sx = AIR.dir.x / flat, sz = AIR.dir.z / flat, rise = AIR.dir.y / flat, grow = rise < 0.3 ? 1.19 : 1.13; // A low sun throws longer shadows
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const h0 = Math.max(0, ground[j * S * N + i * S]) + 3; let lit = 1;
      for (let d = 1.6, k = 0; k < 34; k++, d *= grow) {
        const gi = Math.round(i * S + sx * d), gj = Math.round(j * S + sz * d); if (gi < 0 || gj < 0 || gi >= N || gj >= N) break;
        const gap = h0 + rise * d * CELL - h[gj * N + gi]; lit = Math.min(lit, 0.5 + (gap / (d * CELL)) * 9); if (lit <= 0) { lit = 0; break; }
      }
      let occ = 0; const c = ground[j * S * N + i * S];
      for (const [a, b] of [[8, 0], [-8, 0], [0, 8], [0, -8], [20, 0], [-20, 0], [0, 20], [0, -20]]) {
        const gi = clamp(i * S + a, 0, N - 1), gj = clamp(j * S + b, 0, N - 1); occ += Math.max(0, Math.max(0, h[gj * N + gi]) - Math.max(0, c)) / (Math.hypot(a, b) * CELL);
      }
      sun[j * W + i] = lit; open[j * W + i] = roof && roof[j * S * N + i * S] < 1 ? roof[j * S * N + i * S] : 1 - Math.min(0.55, occ * 0.1);
    }
    return { sun, open };
  }

  /** The lit map seen from above, for the radar, the menu and reflections in the sea. Alpha is sunlight. */
  private paintMap(terrain: Terrain, normals: Float32Array, light: { sun: Float32Array; open: Float32Array }): Uint8Array {
    const size = 1024, data = new Uint8Array(size * size * 4), N = GRID, W = (N - 1) / 2 + 1;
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
        if (terrain.map === 'canyon') { const l = y / 41 + n1 * 0.7, t = Math.abs(Math.sin(Math.floor(l) * 12.7) * 437.5) % 1; c = [206, 150, 108]; mix(c, [178, 112, 76], n3); mix(c, t < 0.35 ? [138, 66, 46] : t < 0.72 ? [186, 108, 72] : [204, 154, 116], smoothstep(0.86, 0.68, ny + (n2 - 0.5) * 0.12)); }
        else if (terrain.map === 'fjords') { c = [...SNOW]; mix(c, FOREST, smoothstep(0.42, 0.56, n1) * smoothstep(620, 380, y) * 0.7); mix(c, [96, 94, 98], smoothstep(0.80, 0.62, ny + (n2 - 0.5) * 0.14)); if (y < ICE + 0.2) c = y > ICE - 0.2 ? [176, 206, 218] : [104, 108, 112]; }
        else { c = [...GRASS]; mix(c, DRY, smoothstep(0.45, 0.7, n3)); mix(c, FOREST, smoothstep(0.42, 0.56, n1) * smoothstep(760, 420, y) * 0.92);
        mix(c, ROCK, smoothstep(520, 900, y + n1 * 260) * 0.8);
        const steep = smoothstep(0.86, 0.68, ny + (n2 - 0.5) * 0.12); const rock = [...ROCK]; mix(rock, DARK, n2 * 0.7 + (Math.sin(y / 17 + n1 * 9) > 0.35 ? 0.25 : 0)); mix(c, rock, steep);
        mix(c, SNOW, smoothstep(980, 1160, y + (n1 - 0.5) * 420) * smoothstep(0.6, 0.78, ny));
        mix(c, SAND, smoothstep(11, 4, y + n2 * 5) * smoothstep(0.6, 0.85, ny)); }
        if (terrain.skyline) {
          const p = this.plot(terrain, x, z), [gu, gv] = toStreets(x, z), near = (q: number, size: number) => { const k = Math.round(q / size); return Math.abs(q - k * size) < (k % STREETS.every === 0 ? 17 : 6); };
          if (p) { c = p === PLOT.park ? [84, 110, 58] : p === PLOT.homes ? [142, 134, 112] : p === PLOT.port ? [136, 132, 126] : [152, 148, 140]; if (near(gu, STREETS.x) || near(gv, STREETS.z)) c = [92, 94, 98]; } const roof = terrain.skyline.roof(x, z); if (roof) c = roof > 90 ? [150, 160, 170] : [172, 164, 152];
        }
        for (const a of AIRFIELDS) { const dx = Math.max(0, Math.abs(x - a.x) - 830), dz = Math.max(0, Math.abs(z - a.z) - 330), d = Math.hypot(dx, dz); if (d < 60) mix(c, terrain.map === 'fjords' ? [206, 210, 206] : FIELD, smoothstep(60, 0, d) * 0.85); }
        for (const a of CLEARINGS[terrain.map]) { const d = Math.hypot(x - a.x, z - a.z) - CLEARING_RADIUS; if (d < 60) mix(c, FIELD, smoothstep(60, 0, d) * 0.7); }
        const k = 0.9 + n2 * 0.2; c = [c[0] * k, c[1] * k, c[2] * k];
      }
      const sun = sample(light.sun, W, u, v), l = Math.pow((0.34 + 0.66 * sun) * sample(light.open, W, u, v), 1 / 2.2);
      data[o] = Math.min(255, c[0] * l); data[o + 1] = Math.min(255, c[1] * l); data[o + 2] = Math.min(255, c[2] * (l * 0.92 + 0.08)); data[o + 3] = Math.max(sun * 255, 26 * smoothstep(0.1, 0.42, sample(light.open, W, u, v))); // Below 26 there is rock overhead, and the water is dark
    }
    // Radar and menu map
    const M = 512, cv = (this.mapImage = document.createElement('canvas')); cv.width = cv.height = M;
    const cx = cv.getContext('2d')!, im = cx.createImageData(M, M), st = size / M;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const s = ((((M - 1 - j) * st) | 0) * size + ((i * st) | 0)) * 4, d = (j * M + i) * 4, y = terrain.height((i / M - 0.5) * 2 * HALF, (0.5 - j / M) * 2 * HALF);
      const deep = smoothstep(-60, 0, y); for (let c = 0; c < 3; c++) im.data[d + c] = y > 0 ? data[s + c] : [24, 58, 82][c] * (0.75 + deep * 0.6); im.data[d + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    return data;
  }

  update(dt: number, eye: Vector3): void {
    this.time += dt; this.air(dt, eye); for (const s of this.standIns) s.update(eye); this.sky.setEnabled(!this.clouds.covers(eye.y)); light(this.skyMat); this.skyMat.setFloat('time', this.time);
    this.ocean.update(dt, eye); this.clouds.update(dt, eye); this.lamps?.update();
    this.rain?.update(dt, eye, this.raining(eye.y));
  }
  /** How hard it rains or snows at a height, 0 to 1. */
  raining(y: number): number { const { deck, storm } = this.weather; return deck ? smoothstep(deck[0] + 60, deck[0] - 350, y) * smoothstep(0.45, 0.9, storm) : 0; }
  /** The light where the camera is: above or below the clouds, inside one, or lit by lightning. */
  private air(dt: number, eye: Vector3): void {
    const { deck, storm, rough } = this.weather;
    const thick = this.weather.density(eye); AIR.veil += (thick - AIR.veil) * (dt > 0 ? 1 - Math.exp(-dt * 7) : 1); if (AIR.veil < 0.002) AIR.veil = 0;
    mixAir(deck ? smoothstep(deck[0], deck[1], eye.y) : 0, storm, rough); if (this.terrain.map === 'fjords') AIR.sea = Math.min(AIR.sea, 1.75); // Or waves would wash over the ice
    AIR.veilColour = AIR.shade.map((v, i) => v * 1.02 + AIR.glow[i] * 0.42) as typeof AIR.veilColour;
    if (deck && storm > 0.6 && eye.y < deck[1] && dt > 0) {
      if ((this.strikeIn -= dt) < 0) { this.strikeIn = 5 + Math.random() * 11; this.strike(eye); } this.flashAge += dt;
      // Two or three quick pulses, then a fading glow
      const t = this.flashAge, on = this.calm.matches ? 0 : Math.max(Math.exp(-t * 16), t > 0.13 ? 0.75 * Math.exp(-(t - 0.13) * 13) : 0, t > 0.3 ? 0.4 * Math.exp(-(t - 0.3) * 6) : 0); AIR.flash = on < 0.01 ? 0 : on * 0.85;
    } else if (dt > 0) AIR.flash = 0;
    this.relight();
  }
  private relight(): void {
    const s = this.scene, f = this.fill, k = 1 - AIR.veil * 0.55, haze = AIR.horizon.map((v, i) => (v * 0.72 + AIR.warm[i] * 0.28 + AIR.flash * 0.12) * (1 - AIR.veil) + AIR.veilColour[i] * AIR.veil) as Rgb; s.clearColor.set(...haze, 1); s.fogDensity = AIR.density; s.fogColor = new Color3(...haze).toGammaSpace(); // PBR materials convert it back to linear
    this.sun.diffuse.set(...AIR.sun); this.sun.intensity = AIR.sunPower * k; f.diffuse.set(...AIR.fill); f.groundColor.set(AIR.fill[0] * 0.4, AIR.fill[1] * 0.33, AIR.fill[2] * 0.19); f.intensity = AIR.fillPower + AIR.veil * 0.5 * AIR.glow[1] + AIR.flash * 1.6; s.environmentIntensity = AIR.env;
  }
  /** Lightning, a few kilometres off. */
  strike(eye: Vector3, bearing = Math.random() * 6.283, far = 2200 + Math.random() * 3800): void {
    const x = clamp(eye.x + Math.sin(bearing) * far, -HALF, HALF), z = clamp(eye.z + Math.cos(bearing) * far, -HALF, HALF), top = this.weather.deck![0] + 60, low = this.terrain.surface(x, z), path: Vec3[] = [], n = 17; AIR.flashAt = [x, z]; this.flashAge = 0;
    let dx = (Math.random() - 0.5) * 700, dz = (Math.random() - 0.5) * 700; for (let i = 0; i <= n; i++) { path.push(v3(x + dx, top + (low - top) * (i / n), z + dz)); const pull = 1 - (i + 1) / n; dx = dx * 0.8 + (Math.random() - 0.5) * 190 * Math.min(1, pull * 5); dz = dz * 0.8 + (Math.random() - 0.5) * 190 * Math.min(1, pull * 5); }
    this.onStrike?.(path);
  }
  /** Foam around the submarines. */
  boats(list: Foaming[]): void { this.ocean.boats = list; }
  wakes(on: boolean[]): void { this.ocean.wakes(on); const key = on.join(); if (key !== this.lit) { this.lit = key; this.lamps?.place(on); } }
  get skyMesh(): Mesh { return this.sky; }
  /** Turn off the costliest part of the sea. */
  simplify(on = true): void { this.simple = on; this.ocean.mirror = !on && !this.thermal; }
  private simple = false; private thermal = false;
  /** Infrared shows no mountains in the water. */
  set heat(on: boolean) { if (on !== this.thermal) { this.thermal = on; this.simplify(this.simple); } }
  get seaMesh(): Mesh { return this.ocean.mesh; }
}
