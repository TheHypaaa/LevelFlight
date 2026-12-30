/**
 * The thermal view of the jets whose pilots have a helmet display, after the F-35, whose cameras all round the jet
 * put an infrared picture on the visor. Inside the visor everything is drawn by how warm it is, day and night, and
 * the cockpit turns into a faint outline, so the pilot looks down through the floor. Around it the view stays as it is.
 *
 * The B-21's helmet has two more pictures, see `MODES`: the plain world through the walls, and night vision.
 * They are blended with the cockpit over the whole view instead of an oval, see `blend`.
 *
 * No second picture of the world is drawn: every material works out its warmth at the end of its own shader and uses
 * it inside the visor. Our own shaders call `seen`; Babylon's get the same from a plugin. Only the cockpit is drawn
 * apart while this is on, so that it can be faded over the world.
 */
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { RegisterMaterialPlugin } from '@babylonjs/core/Materials/materialPluginManager';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Scene } from '@babylonjs/core/scene';

/** The visor on the screen: how far down its middle is and half its height, against the height of the screen; half its width against that; and the most of the screen's width it takes. */
const SHAPE = { y: 0.46, half: 0.4, wide: 1.75, most: 0.475 };
export function visor(W: number, H: number): { x: number; y: number; rx: number; ry: number } { const ry = H * SHAPE.half; return { x: W / 2, y: H * SHAPE.y, rx: Math.min(W * SHAPE.most, ry * SHAPE.wide), ry }; }

/** Pictures the visor can show. `clear` leaves the world as it is and only fades the cockpit. */
export const MODES = { thermal: 0, night: 1, clear: 2 } as const;
/** The picture in the visor right now. `on` runs from 0 to 1. One game shows one picture, so there is one of these. */
export const HEAT = { on: 0, w: 1, h: 1, /** Undoes the brightness of the picture under this sky. For night vision, how far it brightens. */ dim: 1, mode: 0 as number, /** The picture fills the whole view and the cockpit stays in it, half see-through, instead of an oval without the cockpit. */ blend: false };
const now = { x: 0, y: 1, z: 1, w: 1 };
/** `on` and the mode in one number: 0 to 1 for the first mode, 2 to 3 for the next, and 6 more when blended. Nothing at all while it is off. */
const packed = () => (HEAT.on > 0 ? HEAT.on + (HEAT.mode + (HEAT.blend ? 3 : 0)) * 2 : 0);
/** For a uniform named `aHeat`. */
export const heatNow = () => { now.x = packed(); now.y = HEAT.w; now.z = HEAT.h; now.w = HEAT.dim; return now; };

const f = (v: number) => v.toFixed(4);
/** For fragment shaders. 0 is as cold as the sky overhead, 0.17 the air at the horizon, 0.3 to 0.5 land, 1 and more is burning. */
const glsl = (heat: string): string => `
bool heatBlend() { return ${heat}.x >= 6.0; }
float heatMode() { return floor(${heat}.x * 0.5) - (heatBlend() ? 3.0 : 0.0); }
/** How much of the visor's picture there is here, whichever it is. */
float visorHere() {
  if (${heat}.x <= 0.0) return 0.0; if (heatBlend()) return ${heat}.x - 2.0 * floor(${heat}.x * 0.5); vec2 q = (gl_FragCoord.xy / ${heat}.yz - vec2(0.5, ${f(1 - SHAPE.y)})) / vec2(min(${f(SHAPE.most)}, ${f(SHAPE.half * SHAPE.wide)} * ${heat}.z / ${heat}.y), ${f(SHAPE.half)});
  q *= q; q *= q; return (${heat}.x - 2.0 * heatMode()) * smoothstep(1.0, 0.76, q.x + q.y);
}
float heatHere() { return heatMode() < 0.5 ? visorHere() : 0.0; }
/** White is hot, black is cold. */
vec3 heatColour(float v) { v = max(v, 0.0); return vec3(0.42 * v * (0.35 + v) + 0.9 * max(v - 0.7, 0.0)) * ${heat}.w; }
/** What light there is, made much brighter, on a green screen. */
vec3 nightColour(vec3 c) { float l = max(dot(c, vec3(0.32, 0.56, 0.12)), 0.0) * ${heat}.w; l = pow(l, 0.85); l = 1.25 * l / (0.55 + l); return vec3(0.10 * l + 0.35 * l * l * l, l, 0.20 * l + 0.25 * l * l * l); }
vec3 seen(vec3 c, float v) { float m = visorHere(), k = heatMode(); return m <= 0.0 || k > 1.5 ? c : mix(c, k > 0.5 ? nightColour(c) : heatColour(v), m); }
/** Warmth from \`dist\` metres away through air this thick. Infrared goes through haze better than light, but not through cloud. */
float heatFar(float v, float dist, float density) { float k = dist * density * 0.45; return mix(0.17, v, exp(-k * k)); }`;
export const HEAT_GLSL = glsl('aHeat');

/** How warm things are by themselves: the ground and what stands on it, the skin of a jet, and its engines. */
const WARM = { ground: 0.13, skin: 0.7, engine: 1.1 };
const warmth = new WeakMap<Material, number>();
/** The materials of something with an engine. Its nozzles are the hottest. */
export function warm(materials: Iterable<Material | null>): void { for (const m of materials) if (m) warmth.set(m, /nozzle|exhaust|burner|engine/i.test(m.name) ? WARM.engine : WARM.skin); }

/** Light of the moment, handed over by the stage, since every material reads it. */
export const SUN = { x: 0, y: 1, z: 0, power: 0, density: 0 };
class HeatPlugin extends MaterialPluginBase {
  constructor(m: Material) { super(m, 'Heat', 500, { HEATVIEW: false }); this._enable(true); }
  override getClassName(): string { return 'HeatPlugin'; }
  override prepareDefines(d: Record<string, unknown>): void { d.HEATVIEW = true; }
  override getUniforms() { return { ubo: ['heatNow', 'heatSun', 'heatOwn'].map((name) => ({ name, size: 4, type: 'vec4' })), fragment: 'uniform vec4 heatNow; uniform vec4 heatSun; uniform vec4 heatOwn;' }; }
  override bindForSubMesh(u: UniformBuffer, _scene: Scene, _engine: unknown, sub: SubMesh): void {
    const own = (sub?.getMesh().renderingGroupId ?? 0) > 0; // The pilot's own jet is around the camera, not in its picture
    u.updateFloat4('heatNow', own ? 0 : packed(), HEAT.w, HEAT.h, HEAT.dim); u.updateFloat4('heatSun', SUN.x, SUN.y, SUN.z, SUN.density); u.updateFloat4('heatOwn', warmth.get(this._material) ?? WARM.ground, SUN.power, 0, 0);
  }
  override getCustomCode(type: string): Record<string, string> | null {
    return type !== 'fragment' ? null : {
      CUSTOM_FRAGMENT_DEFINITIONS: glsl('heatNow'),
      // Dark things soak up more sun than bright ones, and snow stays cold.
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
        if (heatNow.x > 0.0) {
          float heatSoak = 1.0 - sqrt(clamp(dot(surfaceAlbedo, vec3(0.3, 0.59, 0.11)), 0.0, 1.0)), heatLit = max(dot(normalW, heatSun.xyz), 0.0);
          #ifdef GROUND
          heatLit *= gSun;
          #endif
          float heatV = heatOwn.x + heatSoak * 0.30 + heatLit * heatOwn.y * (0.4 + heatSoak) + normalW.y * 0.05 + min(dot(finalEmissive, vec3(0.33)), 1.0) * 0.5;
          finalColor.rgb = seen(finalColor.rgb, heatFar(heatV, length(vPositionW - vEyePosition.xyz), heatSun.w));
        }`,
    };
  }
}
/** Must run before the first material is made. */
export function teachHeat(): void { RegisterMaterialPlugin('Heat', (m) => (m.getClassName() === 'PBRMaterial' ? new HeatPlugin(m) : null)); }

ShaderStore.ShadersStore.visorVertexShader = 'precision highp float; attribute vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
ShaderStore.ShadersStore.visorFragmentShader = `
precision highp float; uniform vec4 aHeat; uniform sampler2D cockpit; ${HEAT_GLSL}
#define LIT 1.7
/** Brightness and cover in steps the eye would see as equal. */
float tone(vec2 at) { vec4 c = texture2D(cockpit, at); return log2(0.02 + dot(c.rgb, vec3(0.3, 0.59, 0.11))) * 0.25 + c.a; }
void main() {
  vec4 c = texture2D(cockpit, gl_FragCoord.xy / aHeat.yz);
  if (heatBlend()) {
    // Walls and floor turn to smoked glass, what is lit stays solid, and thin lines along the edges keep its shape readable.
    vec2 px = max(1.0, aHeat.z / 900.0) / aHeat.yz, at = gl_FragCoord.xy / aHeat.yz; float k = visorHere();
    float e = length(vec2(tone(at + vec2(px.x, 0.0)) - tone(at - vec2(px.x, 0.0)), tone(at + vec2(0.0, px.y)) - tone(at - vec2(0.0, px.y))));
    float a = min(c.a, 1.0), solid = mix(0.50, 0.94, smoothstep(0.10, 0.42, dot(c.rgb, vec3(0.3, 0.59, 0.11)) * LIT)), line = smoothstep(0.08, 0.50, e) * 0.36;
    float s = mix(1.0, max(solid, line), k); gl_FragColor = vec4(c.rgb * s * (1.0 + 0.9 * k * (1.0 - smoothstep(0.0, 0.2, c.g))) + vec3(0.30, 0.36, 0.40) / LIT * line * k, a * s); return;
  }
  float m = visorHere(), l = dot(c.rgb, vec3(0.3, 0.59, 0.11));
  // Inside the visor the cockpit keeps a little shade and the glow of its displays.
  gl_FragColor = vec4(mix(c.rgb, vec3(l * 0.08), m), min(c.a, 1.0) * mix(1.0, 0.26, m));
}`;

/** Draws the cockpit into a picture of its own, and that over the world. */
export class SeeThrough {
  private scene: Scene; private samples: number; private target: RenderTargetTexture | null = null; private sheet: Mesh; private mat: ShaderMaterial; private hidden: AbstractMesh[] = [];
  constructor(scene: Scene, samples: number) {
    this.scene = scene; this.samples = samples; const m = (this.sheet = new Mesh('visor', scene)), d = new VertexData(); d.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]; d.indices = [0, 1, 2, 0, 2, 3]; d.applyToMesh(m);
    const mat = (this.mat = new ShaderMaterial('visor', scene, 'visor', { attributes: ['position'], uniforms: ['aHeat'], samplers: ['cockpit'], needAlphaBlending: true })); mat.backFaceCulling = false; mat.disableDepthWrite = true; mat.depthFunction = Constants.ALWAYS; mat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
    m.material = mat; m.renderingGroupId = 2; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.applyFog = false; m.setEnabled(false); void this.ready;
  }
  /** Whether its shader is compiled, which the first question starts. Babylon leaves out what isn't, and the cockpit would blink. */
  get ready(): boolean { return this.mat.isReady(this.sheet); }
  /** The meshes of the cockpit to look through this frame, or null to draw it as usual. `drawn` are those of them that stay as a shade. */
  update(meshes: AbstractMesh[] | null, drawn = meshes): void {
    for (const m of this.hidden) m.layerMask = 0x0fffffff; this.hidden = meshes ?? []; const list = this.scene.customRenderTargets, at = this.target ? list.indexOf(this.target) : -1; this.sheet.setEnabled(!!meshes);
    if (!meshes) { if (at >= 0) list.splice(at, 1); return; }
    const w = HEAT.w, h = HEAT.h, size = this.target?.getSize();
    if (!this.target || size!.width !== w || size!.height !== h) {
      if (at >= 0) list.splice(at, 1); this.target?.dispose(); const caps = this.scene.getEngine().getCaps();
      const t = (this.target = new RenderTargetTexture('cockpit', { width: w, height: h }, this.scene, { generateMipMaps: false, type: caps.textureHalfFloatRender ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE, generateDepthBuffer: true }));
      t.clearColor = new Color4(0, 0, 0, 0); t.samples = this.samples; t.renderParticles = t.renderSprites = false; this.mat.setTexture('cockpit', t);
    }
    if (!list.includes(this.target)) list.push(this.target);
    for (const m of meshes) m.layerMask = 0; this.target.renderList = drawn; this.mat.setVector4('aHeat', heatNow() as never);
  }
}
