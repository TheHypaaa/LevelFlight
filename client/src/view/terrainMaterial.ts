/**
 * Ground surface: blends six photo-scanned layers by slope, height and forest cover, on top of
 * Babylon's normal lighting. Cliffs are projected from the side so rock never stretches.
 */
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { Material } from '@babylonjs/core/Materials/material';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import { type SkyId, HALF, ICE, PLAN, PLOT, STREETS } from '@levelflight/shared';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { HEAT_GLSL } from './heat.ts';
import { AIR, AIR_GLSL, AIR_UNIFORMS } from './palette.ts';

/** The light and air of the moment, for materials that extend Babylon's own. `gSunDir.w` is how brightly lamps burn. */
export const AIR_BLOCK = ['gAmbient', 'gHorizon', 'gWarm', 'gVeil', 'gSunDir', 'gFlash'].map((name) => ({ name, size: 4, type: 'vec4' }));
/** How brightly street lamps, windows and runway lights burn under each sky. */
export const LAMPS: Record<SkyId, number> = { day: 0, sunset: 0.55, night: 1, storm: 0.8 };
export function bindAir(u: UniformBuffer, land = 0): void {
  const put = (n: string, c: readonly number[], w = 0) => u.updateFloat4(n, c[0], c[1], c[2], w), d = AIR.dir, l = Math.hypot(d.x, d.z);
  put('gAmbient', AIR.ambient, land); put('gHorizon', AIR.horizon); put('gWarm', AIR.warm); put('gVeil', AIR.veilColour, AIR.veil); put('gSunDir', [d.x / l, d.z / l, AIR.density], LAMPS[AIR.sky]); put('gFlash', [AIR.flash, ...AIR.flashAt]);
}
export const HAZE_GLSL = `{ vec3 D = vPositionW - vEyePosition.xyz; float m = length(D) * gSunDir.z, s = 0.5 + 0.5 * dot(normalize(D.xz + vec2(1e-4)), gSunDir.xy); vec3 haze = mix(mix(gHorizon.rgb, gWarm.rgb, s * s * s) + vec3(0.5, 0.55, 0.7) * gFlash.x * 0.22, gVeil.rgb, gVeil.w); finalColor.rgb = mix(haze, finalColor.rgb, exp(-m * m)); }`;

export interface GroundMaps {
  colour: BaseTexture; normal: BaseTexture;
  /** Red, green: ground normal x and z. Blue: forest. Alpha: 0 dry, 0.5 lush, 1 mown airfield. */
  shape: BaseTexture;
  /** Red: sunlight. Green: open sky. */
  light: BaseTexture;
  /** Green land, red rock and sand, snow down to the sea, or green land with streets. */
  land: Land;
  /** With streets: what each block of the grid is used for. */
  plan?: BaseTexture;
}

export type Land = 'green' | 'desert' | 'snow' | 'city';
const n = (v: number) => v.toFixed(5);

class GroundPlugin extends MaterialPluginBase {
  private maps: GroundMaps;
  constructor(material: Material, maps: GroundMaps) { super(material, 'Ground', 200, { GROUND: true, SNOWFIELD: maps.land === 'snow', STREETS: maps.land === 'city' }); this.maps = maps; this._enable(true); }
  override getClassName(): string { return 'GroundPlugin'; }
  override isReadyForSubMesh(): boolean { const m = this.maps; return m.colour.isReady() && m.normal.isReady() && m.shape.isReady() && m.light.isReady() && (m.plan?.isReady() ?? true); }
  override getSamplers(samplers: string[]): void { samplers.push('gColour', 'gNormal', 'gShape', 'gLight', 'gPlan'); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[] } { return { ubo: AIR_BLOCK }; }
  override bindForSubMesh(u: UniformBuffer): void {
    bindAir(u, this.maps.land === 'desert' ? 1 : 0); if (this.maps.plan) u.setTexture('gPlan', this.maps.plan);
    u.setTexture('gColour', this.maps.colour); u.setTexture('gNormal', this.maps.normal); u.setTexture('gShape', this.maps.shape); u.setTexture('gLight', this.maps.light); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        uniform highp sampler2DArray gColour; uniform highp sampler2DArray gNormal; uniform sampler2D gShape; uniform sampler2D gLight;
        #ifdef STREETS
        uniform highp sampler2D gPlan;
        #endif
        vec3 gGlow = vec3(0.0); float gSun = 1.0, gOpen = 1.0; vec3 gC, gN; vec2 gDx, gDz;
        // Adds one layer seen from above. The second, larger and turned copy hides the tiling.
        void gFlat(float layer, vec2 p, float tile, float w, float bump, float far) {
          if (w < 0.004) return; const mat2 T = mat2(0.81, 0.59, -0.59, 0.81); vec2 a = p / tile, b = T * p / (tile * 5.3), ax = gDx / tile, az = gDz / tile, bx = T * gDx / (tile * 5.3), bz = T * gDz / (tile * 5.3);
          vec3 c1 = vec3(0.0), n1 = vec3(0.0); if (far < 0.985) { c1 = textureGrad(gColour, vec3(a, layer), ax, az).rgb; n1 = textureGrad(gNormal, vec3(a, layer), ax, az).rgb * 2.0 - 1.0; }
          vec3 c2 = textureGrad(gColour, vec3(b, layer), bx, bz).rgb, n2 = textureGrad(gNormal, vec3(b, layer), bx, bz).rgb * 2.0 - 1.0;
          gC += w * mix(c1, c2, far); vec2 n = mix(n1.xy, n2.xy * T, far) * bump; gN += w * vec3(n.x, 0.0, n.y);
        }
        vec3 gSide(vec2 uv, vec2 dx, vec2 dy, float layer, float far, out vec2 n) {
          vec2 a = uv / 46.0, b = uv.yx / vec2(-233.0, 233.0) + 0.21; vec2 bx = dx.yx / 233.0, by = dy.yx / 233.0;
          vec3 d = textureGrad(gColour, vec3(b, layer), bx, by).rgb, c = vec3(0.49, 0.47, 0.44); vec2 n1 = vec2(0.0), n2 = textureGrad(gNormal, vec3(b, layer), bx, by).rg * 2.0 - 1.0;
          if (far < 0.985) { c = mix(textureGrad(gColour, vec3(a, layer), dx / 46.0, dy / 46.0).rgb, c, far); n1 = (textureGrad(gNormal, vec3(a, layer), dx / 46.0, dy / 46.0).rg * 2.0 - 1.0) * (1.0 - far); }
          n = n1 * 0.9 + vec2(n2.y, -n2.x) * 1.5; c *= 0.2 + d * 1.95; return mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), 0.55);
        }`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
        {
          vec3 P = vPositionW; vec2 mu = P.xz / ${(2 * HALF).toFixed(1)} + 0.5; vec4 sh = texture(gShape, mu); vec2 li = texture(gLight, mu).rg; gSun = smoothstep(0.02, 0.95, li.r); gOpen = li.g;
          vec3 G = vec3(sh.r * 2.0 - 1.0, 0.0, sh.g * 2.0 - 1.0); G.y = sqrt(max(0.01, 1.0 - dot(G.xz, G.xz)));
          #ifdef VERTEXCOLOR
          G = normalize(vNormalW); gSun = vColor.r; gOpen = vColor.g; // Rock over a shortcut
          #endif
          vec3 dPx = dFdx(P), dPy = dFdy(P); gDx = dPx.xz; gDz = dPy.xz; gC = vec3(0.0); gN = vec3(0.0);
          float dist = length(vEyePosition.xyz - P), far = min(1.0, smoothstep(80.0, 1700.0, dist) * 0.9 + 0.12);
          // Broken edges between layers come from the photos themselves.
          float n1 = texture(gColour, vec3(P.xz / 640.0, 1.0)).g, n2 = texture(gColour, vec3(P.zx / 91.0, 2.0)).g, n = clamp((n1 + n2 - 0.86) * 1.6 + 0.5, 0.0, 1.0), steep = G.y + (n - 0.5) * 0.16;
          float rock = smoothstep(0.80, 0.66, steep), scree = smoothstep(0.93, 0.82, steep) + smoothstep(420.0, 820.0, P.y + (n - 0.5) * 300.0) * 0.8, snow = smoothstep(900.0, 1080.0, P.y + (n - 0.5) * 420.0) * smoothstep(0.60, 0.74, steep), sand = smoothstep(9.0, 4.5, P.y + (n - 0.5) * 7.0) * smoothstep(0.70, 0.86, steep);
          float field = smoothstep(0.75, 1.0, sh.a), dry = smoothstep(0.5, 0.0, sh.a + (n - 0.5) * 0.3);
          float wSnow = snow, left = 1.0 - snow, wRock = left * rock; left -= wRock; float wSand = left * sand; left -= wSand; float wScree = left * clamp(scree, 0.0, 1.0) * (1.0 - field); left -= wScree; float wHeath = left * dry * (1.0 - field), wGrass = left - wHeath;
          if (gAmbient.w > 0.5) { wRock += wScree; wScree = 0.0; float open = wGrass + wHeath + wSnow; wSand += open * mix(0.25, 0.8, n); wScree = open * mix(0.75, 0.2, n); wGrass = wHeath = wSnow = 0.0; }
          #ifdef SNOWFIELD
          // Snow lies wherever it can hold on. Bare ground shows low down and on ledges, and the shore is dark stones. Level ice is swept half clean.
          float ice = step(abs(P.y - ${n(ICE)}), 0.4) * smoothstep(0.992, 0.999, G.y), hold = smoothstep(0.50, 0.63, steep + (n1 - 0.44) * 0.35 + smoothstep(100.0, 1200.0, P.y) * 0.07), drift = texture(gColour, vec3(P.zx / 1700.0, 2.0)).g * 0.5 + texture(gColour, vec3(P.xz / 4300.0, 1.0)).g * 0.5, low = smoothstep(150.0, 20.0, P.y) * smoothstep(0.52, 0.80, n) * 0.55; wSand *= 1.0 - ice;
          wSnow = hold * (1.0 - low) * smoothstep(2.0, 5.0, P.y + n * 2.0); wSnow = max(wSnow * (1.0 - field * (0.06 + 0.26 * n)), ice * smoothstep(0.34, 0.47, drift + (n - 0.5) * 0.06) * 0.9); left = 1.0 - wSnow; wSand = min(wSand, left) * (1.0 - ice); left -= wSand; wRock = min(rock, left); left -= wRock; wScree = left * 0.6 * (1.0 - field) * (1.0 - ice); left -= wScree; wGrass = left * field; wHeath = (left - wGrass) * (1.0 - ice); 
          #endif
          gFlat(0.0, P.xz, mix(74.0, 23.0, field), wGrass, 0.9 - field * 0.4, far); gFlat(1.0, P.xz, 26.0, wHeath, 0.8, far); gFlat(2.0, P.xz, 58.0, wScree, 1.2, far); gFlat(4.0, P.xz, 19.0, wSand, 0.6, far); gFlat(5.0, P.xz, 37.0, wSnow, 0.8, far);
          float lush = gAmbient.w > 0.5 ? 0.0 : wGrass + wHeath * 0.6 + wScree * 0.3; gC *= mix(vec3(1.0), vec3(0.50, 0.60, 0.46), smoothstep(0.3, 0.8, sh.b + (n - 0.5) * 0.3) * lush); gC *= mix(1.0, 0.97 + 0.06 * step(0.5, fract(dot(P.xz, vec2(0.94, 0.34)) / 34.0)), field * wGrass);
          gC = mix(gC, vec3(dot(gC, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.98, 0.84), 0.32 * field * wGrass);
          if (gAmbient.w > 0.5) gC *= mix(vec3(1.12, 0.74, 0.52), vec3(1.16, 0.90, 0.68), smoothstep(0.30, 0.52, n1));
          #ifdef SNOWFIELD
          gC *= mix(vec3(1.0), vec3(0.50, 0.52, 0.56), wSand); gC = mix(gC, gC * vec3(0.80, 0.84, 0.92), wHeath + wGrass); gC = mix(gC, vec3(dot(gC, vec3(0.3, 0.59, 0.11))) * vec3(1.45, 1.38, 1.22), 0.75 * field * wGrass); // Frozen, straw-coloured grass on the airfields
          if (ice > 0.0) { float crack = smoothstep(0.06, 0.0, abs(fract(drift * 23.0 + n2 * 0.8) - 0.5)) * (1.0 - far); gC += ice * (1.0 - wSnow) * (mix(vec3(0.55, 0.68, 0.74), vec3(0.78, 0.87, 0.91), smoothstep(0.30, 0.55, drift)) + crack * 0.22); }
          #endif
          #ifdef STREETS
          {
            const vec2 B = vec2(${n(STREETS.x)}, ${n(STREETS.z)}); vec2 q = vec2(P.x * ${n(Math.cos(STREETS.turn))} - P.z * ${n(Math.sin(STREETS.turn))}, P.x * ${n(Math.sin(STREETS.turn))} + P.z * ${n(Math.cos(STREETS.turn))}), cell = floor(q / B), f = q - cell * B; float px = max(length(vec2(dPx.x, dPx.z)), length(vec2(dPy.x, dPy.z)));
            int plot = any(greaterThanEqual(abs(cell + 0.5), vec2(${n(PLAN.span)}))) ? 0 : int(texelFetch(gPlan, ivec2(cell) + ${PLAN.span}, 0).r * 255.0 + 0.5);
            if (plot > 0) {
              vec2 lo = mix(vec2(${n(STREETS.street / 2)}), vec2(${n(STREETS.avenue / 2)}), vec2(lessThan(abs(mod(cell, ${n(STREETS.every)})), vec2(0.5)))), hi = mix(vec2(${n(STREETS.street / 2)}), vec2(${n(STREETS.avenue / 2)}), vec2(lessThan(abs(mod(cell + 1.0, ${n(STREETS.every)})), vec2(0.5))));
              vec2 a = f - lo, b = B - f - hi; float inside = min(min(a.x, a.y), min(b.x, b.y)), road = smoothstep(px, -px, inside), walk = (1.0 - road) * smoothstep(5.0 + px, 5.0 - px, inside), grit = 0.75 + 0.5 * n2;
              vec3 yard = plot == ${PLOT.park} ? gC * vec3(0.92, 1.04, 0.80) : plot == ${PLOT.homes} ? mix(gC * vec3(0.95, 1.02, 0.85), vec3(0.50, 0.48, 0.44), smoothstep(0.56, 0.70, n) * 0.5) : plot == ${PLOT.port} ? vec3(0.43, 0.42, 0.40) * grit : vec3(0.50, 0.49, 0.46) * grit;
              gC = mix(mix(yard, vec3(0.60, 0.59, 0.56) * (0.86 + 0.28 * n2), walk), vec3(0.265, 0.27, 0.28) * grit, road); gN *= plot == ${PLOT.park} || plot == ${PLOT.homes} ? mix(1.0, 0.2, max(road, walk)) : 0.2; wRock *= 1.0 - max(road, walk);
              // Dashes along the middle of each street, away from the crossings, and the pools of light under its lamps
              vec2 mid = min(f, B - f); float marks = 0.0, along = 0.0, across = 0.0; bool ns = a.x < 0.0 || b.x < 0.0, ew = a.y < 0.0 || b.y < 0.0; if (ns != ew) { across = ns ? mid.x : mid.y; along = ns ? f.y : f.x; marks = smoothstep(0.28 + px, 0.28, across) * step(0.45, fract(along / 9.0)) * smoothstep(1.6, 0.3, px); }
              gC = mix(gC, vec3(0.80), marks * 0.75); float k = fract((ns ? f.y : f.x) / 30.6) - 0.5, e = (abs(inside) - 1.0) / 9.0, pool = exp(-e * e - k * k * 9.0); gGlow = vec3(1.0, 0.56, 0.22) * mix(pool, 0.42 * exp(-max(inside, 0.0) / 14.0), smoothstep(6.0, 22.0, px)) * (plot >= ${PLOT.centre} ? 1.25 : plot == ${PLOT.park} ? 0.4 : 0.85);
            }
          }
          #endif
          if (wRock > 0.004) {
            vec2 na, nb; float wx = pow(abs(G.x), 3.0), wz = pow(abs(G.z), 3.0); wx /= max(wx + wz, 1e-4); vec3 c = vec3(0.0), nn = vec3(0.0);
            if (wx > 0.03) { c += wx * gSide(vec2(P.z, -P.y), vec2(dPx.z, -dPx.y), vec2(dPy.z, -dPy.y), 3.0, far, na); nn += wx * vec3(0.0, -na.y, na.x); }
            if (wx < 0.97) { c += (1.0 - wx) * gSide(vec2(P.x, -P.y), vec2(dPx.x, -dPx.y), vec2(dPy.x, -dPy.y), 3.0, far, nb); nn += (1.0 - wx) * vec3(nb.x, -nb.y, 0.0); }
            #ifdef VERTEXCOLOR
            float roof = smoothstep(0.35, 0.75, -G.y); if (roof > 0.0) { vec2 nr; vec3 cr = gSide(P.xz, dPx.xz, dPy.xz, 3.0, far, nr); c = mix(c, cr, roof); nn = mix(nn, vec3(nr.x, 0.0, nr.y), roof); }
            #endif
            float band = sin(P.y / 23.0 + n1 * 14.0) * 0.5 + sin(P.y / 7.3 + n1 * 21.0) * 0.25; float warm = smoothstep(0.32, 0.46, texture(gColour, vec3(P.xz / 1900.0 + P.y / 2600.0, 1.0)).g); c *= mix(vec3(0.74, 0.79, 0.86), vec3(0.98, 0.93, 0.86), warm) * (0.96 + band * 0.16); 
            // Layers of red, rust and cream sandstone, level across the whole land
            if (gAmbient.w > 0.5) { float l = P.y / 41.0 + n1 * 0.7 + n2 * 0.16, k = fract(l), id = floor(l), t = fract(sin(id * 12.7) * 437.5), e = smoothstep(0.0, 0.07, k) * smoothstep(1.0, 0.9, k); vec3 stone = mix(vec3(1.12, 0.52, 0.32), t < 0.35 ? vec3(0.86, 0.38, 0.26) : t < 0.72 ? vec3(1.24, 0.70, 0.44) : vec3(1.34, 1.0, 0.74), e * 0.85); c = vec3(dot(c, vec3(0.3, 0.59, 0.11))) * stone * (0.94 + 0.12 * sin(P.y / 2.9 + n2 * 7.0)); }
            #ifdef SNOWFIELD
            c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.3) * vec3(0.80, 0.84, 0.92); float dust = smoothstep(0.54, 0.74, n + G.y * 0.42 - 0.12 + band * 0.10); c = mix(c, vec3(0.86, 0.90, 0.96), dust * 0.72); // Snow clings to ledges
            #endif
            gC += wRock * c; gN += wRock * nn;
          }
          gC *= 1.0 - 0.45 * smoothstep(2.6, 0.4, P.y + (n - 0.5) * 1.2); // Wet at the waterline
          surfaceAlbedo = pow(max(gC, 0.0), vec3(2.2)); normalW = normalize(G + gN * mix(1.0, 0.75, smoothstep(300.0, 4000.0, dist)));
        }`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalEmissive += surfaceAlbedo * gGlow * gSunDir.w * 2.4; finalDiffuse *= mix(0.2, 1.0, gSun) * mix(0.7, 1.0, gOpen); finalIrradiance = (finalIrradiance + surfaceAlbedo * (gAmbient.rgb * mix(vec3(0.30, 0.35, 0.42), vec3(0.06, 0.07, 0.09), gSun) + vec3(0.75, 0.82, 1.0) * gFlash.x * exp(-dot(vPositionW.xz - gFlash.yz, vPositionW.xz - gFlash.yz) / 1.0e7))) * gOpen;',
      // Haze like that of the sky behind, which is warmer toward a low sun
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: HAZE_GLSL,
    };
  }
}

export function groundMaterial(scene: Scene, maps: GroundMaps): PBRMaterial {
  const m = new PBRMaterial('terrain', scene); m.metallic = 0; m.roughness = 0.96; m.specularIntensity = 0.25; m.environmentIntensity = 0.95; m.albedoColor = Color3.White(); m.backFaceCulling = false;
  new GroundPlugin(m, maps); return m;
}

ShaderStore.ShadersStore.plainlandVertexShader = `
precision highp float; attribute vec3 position; attribute vec3 normal; uniform mat4 viewProjection; varying vec3 vP; varying vec3 vN;
void main() { vP = position; vN = normal; gl_Position = viewProjection * vec4(position, 1.0); }`;
ShaderStore.ShadersStore.plainlandFragmentShader = `
precision highp float; varying vec3 vP; varying vec3 vN; ${AIR_GLSL} ${HEAT_GLSL} uniform vec3 eye; uniform sampler2D land;
void main() {
  vec4 c = texture2D(land, vP.xz / ${(2 * HALF).toFixed(1)} + 0.5); vec3 N = normalize(vN), D = vP - eye;
  vec3 col = pow(c.rgb, vec3(2.2)) * (aAmbient * mix(1.9, 1.05, N.y) + aSun * 0.45 * max(dot(N, aDir), 0.0) * smoothstep(0.1, 0.9, c.a) + flashFrom(vP.xz) * 0.4);
  gl_FragColor = vec4(seen(mix(hazeAt(normalize(D)), col, clearTo(length(D))), heatFar(0.4 - 0.2 * c.g + 0.1 * max(dot(N, aDir), 0.0), length(D), aDensity)), 1.0);
}`;
/** The land from the map picture alone. Its shader is tiny, so it draws at once while a graphics card is still busy with the full one. */
export function plainLand(scene: Scene, land: BaseTexture): ShaderMaterial {
  const m = new ShaderMaterial('plainland', scene, 'plainland', { attributes: ['position', 'normal'], uniforms: ['viewProjection', 'eye', ...AIR_UNIFORMS], samplers: ['land'] }); m.backFaceCulling = false; m.setTexture('land', land); return m;
}
