/**
 * Towers, bridges and houses of Harbour City. What jets can hit comes from `Skyline` in the shared rules and is always drawn,
 * merged into a few large meshes. Fronts, windows and their lights are worked out in the shader, so nothing is downloaded.
 * Houses, aerials and bridge cables are only for show.
 */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { BRIDGE, BRIDGES, type Block, type BlockKind, HALF, PLAN, PLOT, STREETS, type Terrain, fromStreets, plotAt, rng, roadHeight } from '@levelflight/shared';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { HEAT_GLSL } from './heat.ts';
import { AIR_GLSL, AIR_UNIFORMS } from './palette.ts';
import { StandIn } from './standin.ts';
import { AIR_BLOCK, HAZE_GLSL, bindAir } from './terrainMaterial.ts';

/** Numbers of the fronts in the shader. */
const STYLE: Record<BlockKind | 'road' | 'roof', number> = { glass: 0, concrete: 1, stone: 2, shed: 3, crates: 4, pylon: 5, deck: 5, road: 6, roof: 7 };

class FacadePlugin extends MaterialPluginBase {
  constructor(material: PBRMaterial) { super(material, 'Facade', 200, { FACADE: true }); this._enable(true); }
  override getClassName(): string { return 'FacadePlugin'; }
  override getAttributes(attributes: string[]): void { attributes.push('facade', 'look'); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[] } { return { ubo: AIR_BLOCK }; }
  override bindForSubMesh(u: UniformBuffer): void { bindAir(u); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'attribute vec4 facade; attribute vec2 look; varying vec4 vFacade; varying vec2 vLook;', CUSTOM_VERTEX_MAIN_END: 'vFacade = facade; vLook = look;' };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        varying vec4 vFacade; varying vec2 vLook; float fRough = 0.9, fMetal = 0.0; vec3 fGlow = vec3(0.0);
        float fHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
        // Share of a pixel, \`w\` wide, that lies in the stretch a to b of a pattern that repeats every 1. Far fronts turn into an even tone and never flicker.
        float fSum(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a); }
        float fBand(float x, float a, float b, float w) { w = max(w, 1e-4); return clamp((fSum(x + w * 0.5, a, b) - fSum(x - w * 0.5, a, b)) / w, 0.0, 1.0); }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
        {
          vec3 P = vPositionW; int style = int(vLook.x + 0.5); float seed = vLook.y, s2 = fract(seed * 17.31), s3 = fract(seed * 51.7); vec3 c = vec3(0.4); vec2 m = vFacade.xz; // Metres along the wall and up from its foot
          if (style <= 2) {
            vec2 size = style == 0 ? vec2(2.4 + s2 * 1.6, 3.9) : style == 1 ? vec2(3.2 + s2 * 2.0, 3.4) : vec2(2.7 + s2 * 0.8, 3.5), n = max(vec2(1.0), floor(vFacade.yw / size)), q = m / vFacade.yw * n, w = fwidth(q), id = floor(q) + floor(seed * 911.0); float blur = smoothstep(0.35, 1.1, max(w.x, w.y));
            vec4 frame = style == 0 ? vec4(0.03, 0.97, 0.10 + s3 * 0.16, 0.985) : style == 1 ? (s3 < 0.5 ? vec4(-0.01, 1.01, 0.32, 0.86) : vec4(0.12, 0.88, 0.24, 0.88)) : vec4(0.27, 0.73, 0.24, 0.80);
            float win = fBand(q.x, max(frame.x, 0.0), min(frame.y, 1.0), w.x) * fBand(q.y, frame.z, frame.w, w.y), one = mix(fHash(id), 0.5, blur); if (vFacade.z < 4.5 && vFacade.w > 30.0) win *= 0.9;
            vec3 wall = style == 0 ? mix(vec3(0.10, 0.12, 0.14), vec3(0.42, 0.44, 0.45), s3) : style == 1 ? mix(vec3(0.62, 0.60, 0.56), vec3(0.44, 0.42, 0.40), s2) * (s3 > 0.86 ? vec3(0.97, 0.86, 0.77) : vec3(1.0)) : (s2 < 0.38 ? mix(vec3(0.47, 0.35, 0.29), vec3(0.40, 0.31, 0.28), s3) : mix(vec3(0.66, 0.62, 0.55), vec3(0.54, 0.51, 0.47), s3));
            vec3 tint = style == 0 ? (s2 < 0.35 ? vec3(0.36, 0.42, 0.46) : s2 < 0.6 ? vec3(0.33, 0.39, 0.38) : s2 < 0.85 ? vec3(0.40, 0.40, 0.41) : vec3(0.42, 0.38, 0.33)) : vec3(0.10, 0.12, 0.14);
            wall *= 0.92 + 0.16 * fHash(vec2(floor(m.y / 3.5), seed * 77.0)) * (1.0 - blur) + 0.08 * blur; c = mix(wall, tint * (0.7 + 0.6 * one), win); fMetal = win * (style == 0 ? 0.62 : 0.25); fRough = mix(0.85, style == 0 ? 0.10 : 0.22, win);
            // Each pane hangs a little out of true, which breaks up the reflection of the sky.
            if (blur < 0.99 && win > 0.0) { vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), normalW)); normalW = normalize(normalW + (along * (fHash(id + 3.7) - 0.5) + vec3(0.0, fHash(id + 9.1) - 0.5, 0.0)) * 0.035 * (1.0 - blur) * win); }
            float busy = style == 0 ? 0.20 + 0.26 * s3 : 0.20 + 0.14 * s2, floorOn = step(0.80, fHash(vec2(id.y, seed * 313.0))) * float(style == 0), on = max(step(1.0 - busy, fHash(id + 21.0)), floorOn * 0.8);
            // From afar, rooms that share a light melt into larger patches, and those into an even glow.
            vec2 patchAt = q / vec2(5.0, 4.0); float even = smoothstep(0.35, 1.1, max(w.x / 5.0, w.y / 4.0)), group = fHash(floor(patchAt) + floor(seed * 577.0)); on = mix(on, mix(group * group * 2.4, 0.8, even) * busy * 0.72, blur);
            vec3 lamp = mix(vec3(1.0, 0.62, 0.28), vec3(0.82, 0.92, 1.0), mix(step(0.62, fHash(id.yy + 5.0)), 0.35, blur) * (style == 0 ? 1.0 : 0.35)); fGlow = lamp * win * on * (0.55 + 0.9 * one) * 0.62;
          } else if (style == 3) { float r = sin(m.x * 6.2832 / 1.1), k = 1.0 - smoothstep(0.2, 0.6, fwidth(m.x)); c = (s2 < 0.5 ? vec3(0.50, 0.54, 0.56) : s2 < 0.8 ? vec3(0.58, 0.55, 0.48) : vec3(0.26, 0.36, 0.42)) * (1.0 + 0.14 * r * k); fRough = 0.6; }
          else if (style == 4) { // Shipping containers: 2.6 m high, in the colours of a few lines
            vec2 q = vec2(m.x / (vFacade.y > 20.0 ? 12.2 : 2.5), m.y / 2.6), w = fwidth(q); float k = fHash(floor(q) + floor(seed * 331.0)); c = k < 0.24 ? vec3(0.42, 0.12, 0.07) : k < 0.45 ? vec3(0.07, 0.19, 0.34) : k < 0.6 ? vec3(0.52, 0.26, 0.06) : k < 0.74 ? vec3(0.10, 0.27, 0.20) : k < 0.88 ? vec3(0.52, 0.52, 0.50) : vec3(0.30, 0.32, 0.35); c *= 0.45 + 0.55 * fBand(q.x, 0.02, 0.98, w.x) * fBand(q.y, 0.04, 0.97, w.y); fRough = 0.7;
          } else if (style == 5) { c = vec3(0.47, 0.105, 0.05) * (0.86 + 0.14 * step(0.5, fract(P.y / 9.0))); fRough = 0.55; }
          else if (style == 6) { // The road on a bridge: x across, z along
            vec2 w = fwidth(m); c = vec3(0.115, 0.118, 0.122); float line = max(fBand((abs(m.x) - 0.15) / 100.0, 0.0, 0.003, w.x / 100.0), fBand(abs(m.x) / 100.0, 0.106, 0.109, w.x / 100.0)); line = max(line, fBand(abs(m.x) / 3.55, 0.985, 1.0, w.x / 3.55) * step(abs(m.x), 10.0) * fBand(m.y / 12.0, 0.0, 0.4, w.y / 12.0)); c = mix(c, vec3(0.75), line * 0.8); if (abs(m.x) > 11.2) c = vec3(0.34, 0.33, 0.32);
            vec2 lampAt = vec2(abs(m.x) - 10.0, (fract(m.y / 40.0) - 0.5) * 40.0); fGlow = vec3(1.0, 0.60, 0.26) * c * 3.0 * mix(exp(-dot(lampAt, lampAt) / 130.0), 0.35, smoothstep(10.0, 40.0, w.y));
          } else { vec2 g = P.xz / 2.7, w = fwidth(g); c = mix(vec3(0.30, 0.29, 0.28), vec3(0.47, 0.46, 0.44), s2) * (0.93 + 0.1 * mix(fHash(floor(g)), 0.5, smoothstep(0.3, 1.0, max(w.x, w.y)))); vec2 e = min(m, vFacade.yw - m); c *= mix(1.25, 0.94, smoothstep(0.5, 1.1, min(e.x, e.y))); }
          surfaceAlbedo = pow(max(c, 0.0), vec3(1.9)) * (style <= 4 ? mix(0.62, 1.0, smoothstep(4.0, 60.0, P.y)) : 1.0); // Darker down in the streets
        }`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: 'metallicRoughness = vec2(fMetal, fRough);',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalIrradiance += surfaceAlbedo * gAmbient.rgb * vec3(0.10, 0.115, 0.13); finalEmissive += fGlow * gSunDir.w;',
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: HAZE_GLSL,
    };
  }
}

/** Collects boxes and panels that end up in one mesh. */
class Sheet {
  private pos: number[] = []; private nor: number[] = []; private facade: number[] = []; private look: number[] = []; private idx: number[] = [];
  /** A flat panel. `size` is its width and height for the shader, and `at` each corner's place on it. */
  panel(corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number], style: number, seed: number, size: [number, number], at: readonly (readonly [number, number])[]): void {
    const b = this.pos.length / 3; corners.forEach((c, i) => { this.pos.push(...c); this.nor.push(...normal); this.facade.push(at[i][0], size[0], at[i][1], size[1]); this.look.push(style, seed); }); this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** A box turned about the vertical, without its underside unless asked for. */
  box(x: number, z: number, w: number, l: number, turn: number, base: number, top: number, side: number, roof: number, seed: number, under = false): void {
    const c = Math.cos(turn), s = Math.sin(turn), at = (a: number, y: number, b: number): [number, number, number] => [x + a * c + b * s, y, z - a * s + b * c], h = top - base, W = w / 2, L = l / 2;
    for (const [nx, nz, half, off] of [[1, 0, L, W], [-1, 0, L, W], [0, 1, W, L], [0, -1, W, L]] as const) {
      const p = (k: number, y: number) => (nx ? at(nx * off, y, k * half) : at(k * half, y, nz * off)); this.panel([p(-1, base), p(1, base), p(1, top), p(-1, top)], [nx * c + nz * s, 0, nz * c - nx * s], side, seed, [half * 2, h], [[0, 0], [half * 2, 0], [half * 2, h], [0, h]]);
    }
    const lid = (y: number, up: 1 | -1) => this.panel([at(-W, y, -L), at(W, y, -L), at(W, y, L), at(-W, y, L)], [0, up, 0], up > 0 ? roof : side, seed, [w, l], [[0, 0], [w, 0], [w, l], [0, l]]); lid(top, 1); if (under) lid(base, -1);
  }
  mesh(name: string, scene: Scene, material: PBRMaterial): Mesh {
    const m = new Mesh(name, scene), d = new VertexData(); d.positions = this.pos; d.normals = this.nor; d.indices = this.idx; d.applyToMesh(m); m.setVerticesData('facade', this.facade, false, 4); m.setVerticesData('look', this.look, false, 2); m.material = material; m.isPickable = false; m.applyFog = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true; return m;
  }
}

ShaderStore.ShadersStore.plaincityVertexShader = `
precision highp float; attribute vec3 position; attribute vec3 normal; attribute vec2 look; uniform mat4 viewProjection; varying vec3 vP; varying vec3 vN; varying vec2 vL;
void main() { vP = position; vN = normal; vL = look; gl_Position = viewProjection * vec4(position, 1.0); }`;
ShaderStore.ShadersStore.plaincityFragmentShader = `
precision highp float; varying vec3 vP; varying vec3 vN; varying vec2 vL; ${AIR_GLSL} ${HEAT_GLSL} uniform vec3 eye;
void main() {
  float s = floor(vL.x + 0.5); vec3 c = s < 0.5 ? vec3(0.33, 0.38, 0.41) : s < 2.5 ? mix(vec3(0.47, 0.42, 0.38), vec3(0.58, 0.56, 0.52), vL.y) : s < 4.5 ? vec3(0.46) : s < 5.5 ? vec3(0.47, 0.11, 0.05) : s < 6.5 ? vec3(0.12) : vec3(0.40); vec3 N = normalize(vN), D = vP - eye;
  vec3 col = pow(c, vec3(2.0)) * 0.5 * (aAmbient * mix(1.5, 1.05, max(N.y, 0.0)) + aSun * 0.4 * max(dot(N, aDir), 0.0) + flashFrom(vP.xz) * 0.4);
  gl_FragColor = vec4(seen(mix(hazeAt(normalize(D)), col, clearTo(length(D))), heatFar(0.36 + 0.1 * max(dot(N, aDir), 0.0), length(D), aDensity)), 1.0);
}`;
/** Towers and bridges without windows. Its shader is tiny, so they show at once: a jet must never hit a tower that isn't drawn. */
function plainCity(scene: Scene): ShaderMaterial { const m = new ShaderMaterial('plaincity', scene, 'plaincity', { attributes: ['position', 'normal', 'look'], uniforms: ['viewProjection', 'eye', ...AIR_UNIFORMS] }); m.backFaceCulling = false; return m; }

/** Metres of map in one mesh of towers, and in one of houses. */
const TILE = 2000, HOUSE_TILE = 1600;

export function buildTowers(scene: Scene, terrain: Terrain, houses: number, sunAt: (x: number, z: number) => number): StandIn | null {
  const sky = terrain.skyline; if (!sky) return null; const solid: Mesh[] = [];
  const mat = new PBRMaterial('city', scene); mat.metallic = 0; mat.roughness = 0.9; mat.albedoColor = Color3.White(); mat.backFaceCulling = false; mat.environmentIntensity = 0.95; new FacadePlugin(mat);
  const tiles = new Map<string, Sheet>(), sheet = (x: number, z: number): Sheet => { const k = `${Math.floor((x + HALF) / TILE)}_${Math.floor((z + HALF) / TILE)}`; let s = tiles.get(k); if (!s) tiles.set(k, (s = new Sheet())); return s; };
  const crown = (b: Block, s: Sheet) => { // Plant rooms and aerials on top
    const h = b.top - b.base; if (b.w < 17 || b.l < 17 || b.kind === 'shed' || b.kind === 'crates' || sky.roof(b.x, b.z) > b.top + 1) return; const f = 0.3 + b.seed * 0.3; s.box(b.x, b.z, b.w * f, b.l * f, b.turn, b.top, b.top + 3.4 + b.seed * 2, STYLE.shed, STYLE.roof, 0.2);
    if (b.top > 150 && h > 20) { s.box(b.x, b.z, 2.4, 2.4, b.turn, b.top, b.top + 22, STYLE.shed, STYLE.roof, 0.1); s.box(b.x, b.z, 0.9, 0.9, b.turn, b.top + 22, b.top + 34 + b.seed * 20, STYLE.shed, STYLE.roof, 0.1); }
  };
  for (const b of sky.blocks) {
    if (b.kind === 'deck' || b.kind === 'pylon') continue; const s = sheet(b.x, b.z); s.box(b.x, b.z, b.w, b.l, b.turn, b.base, b.top, STYLE[b.kind], b.kind === 'crates' ? STYLE.crates : STYLE.roof, b.seed); crown(b, s);
  }
  BRIDGES.forEach((b, i) => {
    const s = new Sheet(), turn = STREETS.turn, W = BRIDGE.width / 2, red = STYLE.deck, end = b.half + b.ramp, at = (along: number, y: number, across: number): [number, number, number] => { const [x, z] = fromStreets(b.u + along, b.v + across); return [x, y, z]; };
    const side = (along: number, across: number): [number, number, number] => { const [x, z] = fromStreets(along, across); return [x, 0, z]; }, flat: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]], step = 17;
    for (let a = -end; a < end - 0.1; a += step) {
      const c = Math.min(a + step, end), y0 = roadHeight(b, a), y1 = roadHeight(b, c), T = BRIDGE.thick;
      s.panel([at(a, y0, -W), at(c, y1, -W), at(c, y1, W), at(a, y0, W)], [0, 1, 0], STYLE.road, 0, [BRIDGE.width, 1e4], [[-W, a + 2000], [-W, c + 2000], [W, c + 2000], [W, a + 2000]]); s.panel([at(a, y0 - T, -W), at(c, y1 - T, -W), at(c, y1 - T, W), at(a, y0 - T, W)], [0, -1, 0], red, 0, [1, 1], flat);
      for (const k of [-1, 1]) s.panel([at(a, y0 - T, k * W), at(c, y1 - T, k * W), at(c, y1 + 1.2, k * W), at(a, y0 + 1.2, k * W)], side(0, k), red, 0, [1, 1], flat);
      if (Math.abs(a) > b.half + 20 && Math.round((a + end) / step) % 3 === 0) { const [x, , z] = at(a, 0, 0), foot = terrain.height(x, z); if (y0 - T > foot + 1) s.box(x, z, 4, 16, turn, foot - 2, y0 - T, STYLE.roof, STYLE.roof, 0.5); }
    }
    const P = b.pylon, legs = BRIDGE.pylonWidth / 2 - BRIDGE.leg / 2 + 1.5, top = P.height - 3, sag = roadHeight(b, 0) + 9;
    for (const k of [-1, 1]) {
      const [px, , pz] = at(k * P.at, 0, 0); for (const q of [-1, 1]) { const [x, , z] = at(k * P.at, 0, q * legs); s.box(x, z, 11, BRIDGE.leg - 2, turn, -40, P.height, red, red, 0); }
      for (const y of [roadHeight(b, P.at) - 13, 96, 134, P.height - 11]) s.box(px, pz, 8, legs * 2, turn, y, y + 8, red, red, 0, true); const [bx, , bz] = at(k * P.at, 0, 0); s.box(bx, bz, 26, 56, turn, -40, 5, STYLE.roof, STYLE.roof, 0.4);
    }
    // Main cables hang between the towers and run down to the shore. Two thin strips across each other look round from everywhere.
    const cable = (a: number) => { const d = Math.abs(a); return d <= P.at ? sag + (top - sag) * (d / P.at) ** 2 : top - (top - roadHeight(b, b.half + 210)) * ((d - P.at) / (b.half + 210 - P.at)) ** 0.92; }, reach = b.half + 210, n = 72;
    for (const q of [-1, 1]) for (let j = 0; j < n; j++) {
      const a = -reach + (2 * reach * j) / n, c = -reach + (2 * reach * (j + 1)) / n, ya = cable(a), yc = cable(c), z = q * legs, r = 0.75;
      s.panel([at(a, ya - r, z), at(c, yc - r, z), at(c, yc + r, z), at(a, ya + r, z)], side(0, 1), red, 0, [1, 1], flat); s.panel([at(a, ya, z - r), at(c, yc, z - r), at(c, yc, z + r), at(a, ya, z + r)], [0, 1, 0], red, 0, [1, 1], flat);
      const road = roadHeight(b, a), h = 0.22; if (ya > road + 4 && Math.abs(Math.abs(a) - P.at) > 8) { s.panel([at(a - h, road, z), at(a + h, road, z), at(a + h, ya, z), at(a - h, ya, z)], side(0, 1), red, 0, [1, 1], flat); s.panel([at(a, road, z - h), at(a, road, z + h), at(a, ya, z + h), at(a, ya, z - h)], side(1, 0), red, 0, [1, 1], flat); }
    }
    solid.push(s.mesh(`bridge${i}`, scene, mat));
  });
  for (const [k, s] of tiles) solid.push(s.mesh(`towers${k}`, scene, mat));
  if (houses) plantHouses(scene, terrain, houses, sunAt);
  return new StandIn(mat, plainCity(scene), solid);
}

/** Small houses along the streets of the suburbs. */
function plantHouses(scene: Scene, terrain: Terrain, count: number, sunAt: (x: number, z: number) => number): void {
  const plan = terrain.skyline!.plan, r = rng(515), spots: [number, number, number][] = [];
  for (let j = -PLAN.span; j < PLAN.span; j++) for (let i = -PLAN.span; i < PLAN.span; i++) {
    if (plotAt(plan, i, j) !== PLOT.homes) continue; const u = i * STREETS.x, v = j * STREETS.z, [cx, cz] = fromStreets(u + STREETS.x / 2, v + STREETS.z / 2); if (terrain.skyline!.roof(cx, cz) > 0) continue;
    for (const side of [0, 1]) for (let k = 0; k < 5; k++) spots.push([u + 25 + k * 18.5 + (r() - 0.5) * 3, v + (side ? STREETS.z - 27 : 27) + (r() - 0.5) * 3, side ? 0 : Math.PI]);
  }
  for (let i = spots.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [spots[i], spots[k]] = [spots[k], spots[i]]; }
  const mat = new PBRMaterial('houses', scene); mat.metallic = 0; mat.roughness = 0.85; mat.backFaceCulling = false; mat.albedoColor = Color3.White();
  const make = (): Mesh => { // Walls and a gabled roof, in vertex colours
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], W = 5.4, L = 4.2, H = 5.2, R = 8.4, wall = [0.78, 0.74, 0.68], roof = [0.27, 0.13, 0.095], put = (p: number[][], n: number[], c: number[]) => { const b = pos.length / 3; for (const q of p) { pos.push(...q); nor.push(...n); col.push(...c, 1); } idx.push(b, b + 1, b + 2); if (p.length > 3) idx.push(b, b + 2, b + 3); };
    for (const s of [-1, 1]) { put([[-W, -1.5, s * L], [W, -1.5, s * L], [W, H, s * L], [-W, H, s * L]], [0, 0, s], wall); put([[s * W, -1.5, -L], [s * W, -1.5, L], [s * W, H, L], [s * W, H, -L]], [s, 0, 0], wall); put([[s * W, H, -L], [s * W, H, L], [s * W, R, 0]], [s, 0, 0], wall); put([[-W - 0.5, H - 0.4, s * (L + 0.6)], [W + 0.5, H - 0.4, s * (L + 0.6)], [W + 0.5, R, 0], [-W - 0.5, R, 0]], [0, 0.8, s * 0.6], roof); for (const x of [-3, 0.4, 3]) put([[x - 0.7, 1, s * (L + 0.04)], [x + 0.7, 1, s * (L + 0.04)], [x + 0.7, 2.6, s * (L + 0.04)], [x - 0.7, 2.6, s * (L + 0.04)]], [0, 0, s], [0.05, 0.06, 0.08]); }
    const m = new Mesh('houses', scene), d = new VertexData(); d.positions = pos; d.normals = nor; d.colors = col; d.indices = idx; d.applyToMesh(m); m.material = mat; m.isPickable = false; return m;
  };
  const cells = new Map<string, { m: number[]; c: number[] }>(), M = Matrix.Identity(), Q = new Quaternion();
  for (const [u, v, face] of spots.slice(0, count)) {
    const [x, z] = fromStreets(u, v), key = `${Math.floor((x + HALF) / HOUSE_TILE)}_${Math.floor((z + HALF) / HOUSE_TILE)}`; let cell = cells.get(key); if (!cell) cells.set(key, (cell = { m: [], c: [] }));
    const s = 0.9 + r() * 0.35, l = (0.75 + r() * 0.4) * (0.45 + 0.55 * sunAt(x, z)), warm = (r() - 0.4) * 0.25; Matrix.ComposeToRef(new Vector3(s, s * (0.85 + r() * 0.4), s), Quaternion.RotationYawPitchRollToRef(STREETS.turn + face, 0, 0, Q), new Vector3(x, terrain.height(x, z), z), M); M.copyToArray(cell.m, cell.m.length); cell.c.push(l * (1 + warm), l, l * (1 - warm), 1);
  }
  for (const c of cells.values()) { const m = make(); m.thinInstanceSetBuffer('matrix', new Float32Array(c.m), 16, true); m.thinInstanceSetBuffer('color', new Float32Array(c.c), 4, true); m.thinInstanceRefreshBoundingInfo(); m.addLODLevel(5200, null); }
}
