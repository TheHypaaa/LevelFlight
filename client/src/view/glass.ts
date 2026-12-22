/**
 * Liquid Glass: the material behind every panel, drawn as part of the 3D picture.
 *
 * CSS can only blur what is behind an element, and bending it works in Chromium alone. So the last step of
 * the picture does it: inside each panel the view is blurred and toned down enough to read white text on,
 * and along the rim it is bent like the edge of a lens and catches the light of the game's own sun.
 *
 * Any element with the class `glass` gets it; the HUD canvas adds its shapes to `overlay`. The shapes are
 * painted into a map only when one of them changes, so every frame costs the same however many there are.
 */
import { Effect } from '@babylonjs/core/Materials/effect';
import { EffectRenderer, EffectWrapper } from '@babylonjs/core/Materials/effectRenderer';
import { ThinTexture } from '@babylonjs/core/Materials/Textures/thinTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { RenderTargetWrapper } from '@babylonjs/core/Engines/renderTargetWrapper';
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { Scene } from '@babylonjs/core/scene';
import { SUN_DIR } from './palette.ts';

/** In CSS pixels. `r` is the corner radius. */
export interface Panel { x: number; y: number; w: number; h: number; r: number }

const MAX = 28;
/** Seconds a new panel takes to form. */
const FORM = 0.28;
/** The strongest bend, in CSS pixels, that the map can hold. */
const BEND = 64;

// Red and green: which way the rim faces, longer toward the edge. Blue: how much glass. Alpha: how far it bends.
const MAP = `precision highp float; varying vec2 vUV; uniform vec2 size; uniform float count; uniform vec4 rects[${MAX}]; uniform vec4 looks[${MAX}];
void main() {
  vec2 p = vec2(vUV.x, 1. - vUV.y) * size; vec4 o = vec4(.5, .5, 0., 0.);
  for (int i = 0; i < ${MAX}; i++) {
    if (float(i) >= count) break; vec4 b = rects[i], s = looks[i]; vec2 q = p - b.xy, a = abs(q) - b.zw + s.x;
    if (max(a.x, a.y) > s.x + 1.) continue;
    float d = length(max(a, 0.)) + min(max(a.x, a.y), 0.) - s.x, cover = clamp(.5 - d, 0., 1.); if (cover <= 0.) continue;
    vec2 n = a.x > 0. && a.y > 0. ? normalize(a) : a.x > a.y ? vec2(1., 0.) : vec2(0., 1.); n *= vec2(q.x < 0. ? -1. : 1., q.y < 0. ? 1. : -1.);
    o = vec4(n * clamp(1. + d / s.y, 0., 1.) * .5 + .5, cover * s.z, s.w);
  }
  gl_FragColor = o;
}`;
const SHRINK = `varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 texel;
void main() { gl_FragColor = .25 * (texture2D(textureSampler, vUV + texel) + texture2D(textureSampler, vUV - texel) + texture2D(textureSampler, vUV + vec2(texel.x, -texel.y)) + texture2D(textureSampler, vUV + vec2(-texel.x, texel.y))); }`;
// Thirteen samples from seven reads, by reading between pixels.
const BLUR = `varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 texel;
void main() {
  vec3 c = texture2D(textureSampler, vUV).rgb * .1370;
  c += (texture2D(textureSampler, vUV + texel * 1.459).rgb + texture2D(textureSampler, vUV - texel * 1.459).rgb) * .2393;
  c += (texture2D(textureSampler, vUV + texel * 3.404).rgb + texture2D(textureSampler, vUV - texel * 3.404).rgb) * .1405;
  c += (texture2D(textureSampler, vUV + texel * 5.352).rgb + texture2D(textureSampler, vUV - texel * 5.352).rgb) * .0517;
  gl_FragColor = vec4(c, 1.);
}`;
const GLASS = `varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D sharp; uniform sampler2D map; uniform vec2 px; uniform vec2 sun; uniform float solid;
void main() {
  vec3 plain = texture2D(sharp, vUV).rgb; vec4 m = texture2D(map, vUV); if (m.b < .004) { gl_FragColor = vec4(plain, 1.); return; }
  vec2 e = m.rg * 2. - 1.; float k = min(length(e), 1.); vec2 n = k > .02 ? e / k : vec2(0.);
  vec2 bend = -n * (1. - sqrt(1. - k * k * .98)) * m.a * ${BEND}. * px;
  vec3 c = texture2D(textureSampler, vUV + bend).rgb;
  float edge = smoothstep(.12, .75, k) * .72;
  if (edge > 0.) c = mix(c, vec3(texture2D(sharp, vUV + bend * 1.07).r, texture2D(sharp, vUV + bend).g, texture2D(sharp, vUV + bend * .93).b), edge);
  float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, 1.6), 0.) * (.52 / (l + .52)) + .025; // Bright sky is toned down most, so white text always reads
  c = mix(c, vec3(.13, .15, .17), solid);
  float facing = dot(n, sun), rim = smoothstep(.86, .97, k), glow = k * k * k;
  c += (rim * (.1 + .62 * pow(max(facing, 0.), 1.6) + .34 * pow(max(-facing, 0.), 2.2)) + glow * .13 * max(facing, 0.)) * vec3(1., .985, .95);
  gl_FragColor = vec4(mix(plain, c, m.b), 1.);
}`;

export class Glass {
  /** Shapes drawn by the HUD canvas this frame. */
  overlay: Panel[] = [];
  /** Shapes of the page elements, as last measured. */
  elements: Panel[] = [];
  private scene: Scene; private renderer: EffectRenderer; private painter: EffectWrapper; private target: RenderTargetWrapper | null = null; private map = new ThinTexture(null);
  private live = document.getElementsByClassName('glass') as HTMLCollectionOf<HTMLElement>; private formed = new Map<string, number>(); private radii = new WeakMap<HTMLElement, { key: string; r: number }>();
  private rects = new Float32Array(MAX * 4); private looks = new Float32Array(MAX * 4); private count = 0; private painted = '';
  private calm = matchMedia('(prefers-reduced-motion: reduce)'); private opaque = matchMedia('(prefers-reduced-transparency: reduce)'); private contrast = matchMedia('(prefers-contrast: more)');

  constructor(scene: Scene, camera: FreeCamera) {
    const engine = scene.getEngine(), store = Effect.ShadersStore; this.scene = scene; store.glassShrinkFragmentShader = SHRINK; store.glassBlurFragmentShader = BLUR; store.glassFragmentShader = GLASS;
    this.renderer = new EffectRenderer(engine);
    this.painter = new EffectWrapper({ engine, name: 'glassMap', fragmentShader: MAP, uniformNames: ['size', 'count', 'rects', 'looks'] });
    this.painter.onApplyObservable.add(() => { const e = this.painter.effect; e.setFloat2('size', innerWidth, innerHeight); e.setFloat('count', this.count); e.setFloatArray4('rects', this.rects); e.setFloatArray4('looks', this.looks); });
    // The size of a step is the size of the picture it reads, so all but the first work on a sixteenth of the pixels.
    const step = (name: string, shader: string, uniforms: string[], samplers: string[], ratio: number) => new PostProcess(name, shader, uniforms, samplers, ratio, camera, Texture.BILINEAR_SAMPLINGMODE, engine);
    const shrink = step('glassShrink', 'glassShrink', ['texel'], [], 1); shrink.onApply = (e) => e.setFloat2('texel', 1 / shrink.width, 1 / shrink.height);
    const across = step('glassAcross', 'glassBlur', ['texel'], [], 0.25); across.onApply = (e) => e.setFloat2('texel', 1 / across.width, 0);
    const down = step('glassDown', 'glassBlur', ['texel'], [], 0.25); down.onApply = (e) => e.setFloat2('texel', 0, 1 / down.height);
    const last = step('glass', 'glass', ['px', 'sun', 'solid'], ['sharp', 'map'], 0.25), light = new Vector3();
    last.onApply = (e) => {
      e.setTextureFromPostProcess('sharp', shrink); e.setTexture('map', this.map); e.setFloat2('px', 1 / innerWidth, 1 / innerHeight); e.setFloat('solid', this.opaque.matches ? 0.94 : this.contrast.matches ? 0.7 : 0);
      Vector3.TransformNormalFromFloatsToRef(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z, camera.getViewMatrix(), light); const l = Math.max(0.4, Math.hypot(light.x, light.y)); e.setFloat2('sun', light.x / l, light.y / l);
    };
  }

  private measure(e: HTMLElement): Panel {
    const b = e.getBoundingClientRect(), key = `${e.offsetWidth},${e.offsetHeight}`; let c = this.radii.get(e);
    if (c?.key !== key) this.radii.set(e, (c = { key, r: parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0 }));
    return { x: b.left, y: b.top, w: b.width, h: b.height, r: c.r };
  }
  private add(p: Panel, strength: number): void {
    if (this.count >= MAX) return; const i = this.count++ * 4, small = Math.min(p.w, p.h), rim = Math.min(26, Math.max(7, small * 0.3));
    this.rects.set([p.x + p.w / 2, p.y + p.h / 2, p.w / 2, p.h / 2], i); this.looks.set([Math.min(p.r, small / 2), rim, strength, Math.min(1, (rim * 2) / BEND)], i);
  }

  /** Repaint the map if a panel moved, came or went. Call before drawing the scene. */
  update(dt: number): void {
    this.count = 0; this.elements = []; for (const p of this.overlay) this.add(p, 1);
    const seen = new Set<string>();
    for (const e of this.live) {
      const p = this.measure(e); if (p.w < 1 || p.h < 1) continue; this.elements.push(p);
      // By name, so a card that is rebuilt with new text doesn't form again.
      const name = e.dataset.glass ?? e.className, f = this.calm.matches ? 1 : Math.min(1, (this.formed.get(name) ?? 0) + dt / FORM); seen.add(name); this.formed.set(name, f); this.add(p, f * f * (3 - 2 * f));
    }
    for (const n of this.formed.keys()) if (!seen.has(n)) this.formed.delete(n);

    const engine = this.scene.getEngine(), width = engine.getRenderWidth(), height = engine.getRenderHeight(), n = this.count * 4, key = `${width},${height},${innerWidth},${innerHeight}|${this.rects.subarray(0, n).join()}|${this.looks.subarray(0, n).join()}`;
    if (key === this.painted || !this.painter.effect.isReady()) return;
    if (this.target?.width !== width || this.target.height !== height) {
      this.target?.dispose(); this.target = engine.createRenderTargetTexture({ width, height }, { generateDepthBuffer: false, generateMipMaps: false, samplingMode: Texture.BILINEAR_SAMPLINGMODE }); this.map = new ThinTexture(this.target.texture);
    }
    this.renderer.render(this.painter, this.target); this.painted = key;
  }
}
