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
import { HALF } from '@levelflight/shared';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { AIR, AIR_GLSL, AIR_UNIFORMS } from './palette.ts';

export interface GroundMaps {
  colour: BaseTexture; normal: BaseTexture;
  /** Red, green: ground normal x and z. Blue: forest. Alpha: 0 dry, 0.5 lush, 1 mown airfield. */
  shape: BaseTexture;
  /** Red: sunlight. Green: open sky. */
  light: BaseTexture;
  /** Red rock and sand instead of grass and snow. */
  desert: boolean;
}

class GroundPlugin extends MaterialPluginBase {
  private maps: GroundMaps;
  constructor(material: Material, maps: GroundMaps) { super(material, 'Ground', 200, { GROUND: true }); this.maps = maps; this._enable(true); }
  override getClassName(): string { return 'GroundPlugin'; }
  override isReadyForSubMesh(): boolean { const m = this.maps; return m.colour.isReady() && m.normal.isReady() && m.shape.isReady() && m.light.isReady(); }
  override getSamplers(samplers: string[]): void { samplers.push('gColour', 'gNormal', 'gShape', 'gLight'); }
  override getUniforms(): { ubo: { name: string; size: number; type: string }[] } { return { ubo: [...['gAmbient', 'gHorizon', 'gWarm', 'gVeil', 'gSunDir', 'gFlash'].map((name) => ({ name, size: 4, type: 'vec4' }))] }; }
  override bindForSubMesh(u: UniformBuffer): void {
    const put = (n: string, c: readonly number[], w = 0) => u.updateFloat4(n, c[0], c[1], c[2], w), d = AIR.dir, l = Math.hypot(d.x, d.z);
    put('gAmbient', AIR.ambient, this.maps.desert ? 1 : 0); put('gHorizon', AIR.horizon); put('gWarm', AIR.warm); put('gVeil', AIR.veilColour, AIR.veil); put('gSunDir', [d.x / l, d.z / l, AIR.density]); put('gFlash', [AIR.flash, ...AIR.flashAt]);
     u.setTexture('gColour', this.maps.colour); u.setTexture('gNormal', this.maps.normal); u.setTexture('gShape', this.maps.shape); u.setTexture('gLight', this.maps.light); }
  override getCustomCode(type: string): Record<string, string> | null {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        uniform highp sampler2DArray gColour; uniform highp sampler2DArray gNormal; uniform sampler2D gShape; uniform sampler2D gLight;
        float gSun = 1.0, gOpen = 1.0; vec3 gC, gN; vec2 gDx, gDz;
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
          vec3 G = vec3(sh.r * 2.0 - 1.0, 0.0, sh.g * 2.0 - 1.0); G.y = sqrt(max(0.01, 1.0 - dot(G.xz, G.xz))); vec3 dPx = dFdx(P), dPy = dFdy(P); gDx = dPx.xz; gDz = dPy.xz; gC = vec3(0.0); gN = vec3(0.0);
          float dist = length(vEyePosition.xyz - P), far = min(1.0, smoothstep(80.0, 1700.0, dist) * 0.9 + 0.12);
          // Broken edges between layers come from the photos themselves.
          float n1 = texture(gColour, vec3(P.xz / 640.0, 1.0)).g, n2 = texture(gColour, vec3(P.zx / 91.0, 2.0)).g, n = clamp((n1 + n2 - 0.86) * 1.6 + 0.5, 0.0, 1.0), steep = G.y + (n - 0.5) * 0.16;
          float rock = smoothstep(0.80, 0.66, steep), scree = smoothstep(0.93, 0.82, steep) + smoothstep(420.0, 820.0, P.y + (n - 0.5) * 300.0) * 0.8, snow = smoothstep(900.0, 1080.0, P.y + (n - 0.5) * 420.0) * smoothstep(0.60, 0.74, steep), sand = smoothstep(9.0, 4.5, P.y + (n - 0.5) * 7.0) * smoothstep(0.70, 0.86, steep);
          float field = smoothstep(0.75, 1.0, sh.a), dry = smoothstep(0.5, 0.0, sh.a + (n - 0.5) * 0.3);
          float wSnow = snow, left = 1.0 - snow, wRock = left * rock; left -= wRock; float wSand = left * sand; left -= wSand; float wScree = left * clamp(scree, 0.0, 1.0) * (1.0 - field); left -= wScree; float wHeath = left * dry * (1.0 - field), wGrass = left - wHeath;
          if (gAmbient.w > 0.5) { wRock += wScree; wScree = 0.0; float open = wGrass + wHeath + wSnow; wSand += open * mix(0.25, 0.8, n); wScree = open * mix(0.75, 0.2, n); wGrass = wHeath = wSnow = 0.0; }
          gFlat(0.0, P.xz, mix(74.0, 23.0, field), wGrass, 0.9 - field * 0.4, far); gFlat(1.0, P.xz, 26.0, wHeath, 0.8, far); gFlat(2.0, P.xz, 58.0, wScree, 1.2, far); gFlat(4.0, P.xz, 19.0, wSand, 0.6, far); gFlat(5.0, P.xz, 37.0, wSnow, 0.8, far);
          float lush = gAmbient.w > 0.5 ? 0.0 : wGrass + wHeath * 0.6 + wScree * 0.3; gC *= mix(vec3(1.0), vec3(0.50, 0.60, 0.46), smoothstep(0.3, 0.8, sh.b + (n - 0.5) * 0.3) * lush); gC *= mix(1.0, 0.97 + 0.06 * step(0.5, fract(dot(P.xz, vec2(0.94, 0.34)) / 34.0)), field * wGrass);
          gC = mix(gC, vec3(dot(gC, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.98, 0.84), 0.32 * field * wGrass);
          if (gAmbient.w > 0.5) gC *= mix(vec3(1.12, 0.74, 0.52), vec3(1.16, 0.90, 0.68), smoothstep(0.30, 0.52, n1));
          if (wRock > 0.004) {
            vec2 na, nb; float wx = pow(abs(G.x), 3.0), wz = pow(abs(G.z), 3.0); wx /= max(wx + wz, 1e-4); vec3 c = vec3(0.0), nn = vec3(0.0);
            if (wx > 0.03) { c += wx * gSide(vec2(P.z, -P.y), vec2(dPx.z, -dPx.y), vec2(dPy.z, -dPy.y), 3.0, far, na); nn += wx * vec3(0.0, -na.y, na.x); }
            if (wx < 0.97) { c += (1.0 - wx) * gSide(vec2(P.x, -P.y), vec2(dPx.x, -dPx.y), vec2(dPy.x, -dPy.y), 3.0, far, nb); nn += (1.0 - wx) * vec3(nb.x, -nb.y, 0.0); }
            float band = sin(P.y / 23.0 + n1 * 14.0) * 0.5 + sin(P.y / 7.3 + n1 * 21.0) * 0.25; float warm = smoothstep(0.32, 0.46, texture(gColour, vec3(P.xz / 1900.0 + P.y / 2600.0, 1.0)).g); c *= mix(vec3(0.74, 0.79, 0.86), vec3(0.98, 0.93, 0.86), warm) * (0.96 + band * 0.16); 
            // Layers of red, rust and cream sandstone, level across the whole land
            if (gAmbient.w > 0.5) { float l = P.y / 41.0 + n1 * 0.7 + n2 * 0.16, k = fract(l), id = floor(l), t = fract(sin(id * 12.7) * 437.5), e = smoothstep(0.0, 0.07, k) * smoothstep(1.0, 0.9, k); vec3 stone = mix(vec3(1.12, 0.52, 0.32), t < 0.35 ? vec3(0.86, 0.38, 0.26) : t < 0.72 ? vec3(1.24, 0.70, 0.44) : vec3(1.34, 1.0, 0.74), e * 0.85); c = vec3(dot(c, vec3(0.3, 0.59, 0.11))) * stone * (0.94 + 0.12 * sin(P.y / 2.9 + n2 * 7.0)); }
            gC += wRock * c; gN += wRock * nn;
          }
          gC *= 1.0 - 0.45 * smoothstep(2.6, 0.4, P.y + (n - 0.5) * 1.2); // Wet at the waterline
          surfaceAlbedo = pow(max(gC, 0.0), vec3(2.2)); normalW = normalize(G + gN * mix(1.0, 0.75, smoothstep(300.0, 4000.0, dist)));
        }`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalDiffuse *= mix(0.2, 1.0, gSun) * mix(0.7, 1.0, gOpen); finalIrradiance = (finalIrradiance + surfaceAlbedo * (gAmbient.rgb * mix(vec3(0.30, 0.35, 0.42), vec3(0.06, 0.07, 0.09), gSun) + vec3(0.75, 0.82, 1.0) * gFlash.x * exp(-dot(vPositionW.xz - gFlash.yz, vPositionW.xz - gFlash.yz) / 1.0e7))) * gOpen;',
      // Haze like that of the sky behind, which is warmer toward a low sun
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `{ vec3 D = vPositionW - vEyePosition.xyz; float m = length(D) * gSunDir.z, s = 0.5 + 0.5 * dot(normalize(D.xz + vec2(1e-4)), gSunDir.xy); vec3 haze = mix(mix(gHorizon.rgb, gWarm.rgb, s * s * s) + vec3(0.5, 0.55, 0.7) * gFlash.x * 0.22, gVeil.rgb, gVeil.w); finalColor.rgb = mix(haze, finalColor.rgb, exp(-m * m)); }`,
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
precision highp float; varying vec3 vP; varying vec3 vN; ${AIR_GLSL} uniform vec3 eye; uniform sampler2D land;
void main() {
  vec4 c = texture2D(land, vP.xz / ${(2 * HALF).toFixed(1)} + 0.5); vec3 N = normalize(vN), D = vP - eye;
  vec3 col = pow(c.rgb, vec3(2.2)) * (aAmbient * mix(1.9, 1.05, N.y) + aSun * 0.45 * max(dot(N, aDir), 0.0) * smoothstep(0.1, 0.9, c.a) + flashFrom(vP.xz) * 0.4);
  gl_FragColor = vec4(mix(hazeAt(normalize(D)), col, clearTo(length(D))), 1.0);
}`;
/** The land from the map picture alone. Its shader is tiny, so it draws at once while a graphics card is still busy with the full one. */
export function plainLand(scene: Scene, land: BaseTexture): ShaderMaterial {
  const m = new ShaderMaterial('plainland', scene, 'plainland', { attributes: ['position', 'normal'], uniforms: ['viewProjection', 'eye', ...AIR_UNIFORMS], samplers: ['land'] }); m.backFaceCulling = false; m.setTexture('land', land); return m;
}
