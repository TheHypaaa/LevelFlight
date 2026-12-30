/**
 * What the B-21's helmet throws on the visor: the picture of cameras outside, as light on top of the cockpit the pilot
 * really sees. It is a video picture and looks like one: softer than the eye, with a narrower range of light, grain,
 * and a small error in where things are, since the cameras sit elsewhere on the plane than the pilot's head. Each camera
 * covers one side of the plane and is a little brighter or darker than its neighbours.
 *
 * It is the first step after the world is drawn, so that glow and exposure treat its light like any other.
 */
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { HEAT } from './heat.ts';

const SHADER = `
precision highp float; varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D cockpit;
/** Seconds, how far it is switched on, which picture (0 thermal, 1 night, 2 clear), and how much night vision brightens. */
uniform vec4 state;
/** Width and height in pixels, and the slope of the view at its right and upper edge. */
uniform vec4 frame; uniform mat4 toPlane; uniform float bright;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float luma(vec3 c) { return dot(c, vec3(0.32, 0.56, 0.12)); }
void main() {
  float unit = frame.y / 1080.0, thermal = step(state.z, 0.5), clear = step(1.5, state.z), night = 1.0 - thermal - clear;
  vec4 c = texture2D(cockpit, vUV); float a = min(c.a, 1.0); vec3 real = texture2D(textureSampler, vUV).rgb, plain = c.rgb + real * (1.0 - a);

  // Which camera looks this way, and how close its picture is to the next one's.
  vec3 d = normalize((toPlane * vec4((vUV * 2.0 - 1.0) * frame.zw, 1.0, 0.0)).xyz), m = abs(d); float big = max(m.x, max(m.y, m.z)), next = m.x + m.y + m.z - big - min(m.x, min(m.y, m.z));
  float id = m.x == big ? 1.0 + step(0.0, d.x) : m.y == big ? 3.0 + step(0.0, d.y) : 5.0 + step(0.0, d.z); vec2 own = vec2(hash(vec2(id, 3.7)), hash(vec2(id, 9.1))) - 0.5;
  float seam = smoothstep(0.975, 0.998, next / big), tick = floor(state.x * 24.0);

  // Beside the real thing by a few pixels, trembling a little with the airframe, and soft.
  vec2 px = unit / frame.xy, at = 0.5 + (vUV - 0.5) * 0.994 + own * 0.007 + px * vec2(sin(state.x * 31.0) + sin(state.x * 47.0), sin(state.x * 37.0 + 1.0) + sin(state.x * 53.0)) * 0.45;
  float r = 1.7 + 0.9 * night; vec3 s = texture2D(textureSampler, at).rgb * 0.22;
  for (int i = 0; i < 6; i++) { float w = float(i) * 1.0472; s += texture2D(textureSampler, at + px * r * vec2(cos(w), sin(w))).rgb * 0.115; }
  s += texture2D(textureSampler, at + px * vec2(7.0, 1.5)).rgb * 0.09; // Two eyes, two pictures, never quite in line

  float l = luma(s), tube = pow(max(l * state.w, 0.0), 0.85); tube = 1.15 * tube / (0.5 + tube);
  vec3 day = mix(vec3(l), s, 0.6) * vec3(0.96, 1.0, 1.02) * bright; day = 0.05 + 0.95 * day / (1.0 + 0.75 * luma(day)); // A small camera: pale colours, milky shadows, washed out sky
  s = day * clear / bright + s * 1.5 * thermal + vec3(0.13 * tube + 0.2 * tube * tube * tube, tube, 0.22 * tube) * night / bright;

  // Grain in dots a little larger than a pixel, new in every picture, and streaks that stay where they are.
  vec2 dot2 = floor(gl_FragCoord.xy / max(1.0, 1.6 * unit)); float g = hash(dot2 + tick * vec2(17.3, 41.9)) + hash(dot2 + tick * vec2(29.7, 11.3) + 71.0) - 1.0, level = max(luma(s) * bright, 0.0);
  float streak = (hash(vec2(dot2.x, 5.0)) - 0.5) * (0.016 * thermal + 0.010), row = 1.0 - 0.05 * mod(dot2.y, 2.0);
  s *= row * (1.0 + own.x * 0.24) * (1.0 - 0.22 * seam) * (1.0 + 0.02 * sin(vUV.y * 9.0 - state.x * 2.3));
  vec3 tint = mix(vec3(1.0), vec3(0.18, 1.0, 0.28), night); float weak = night * clamp(log2(max(state.w, 1.0)) * 0.35, 0.0, 1.0); // Little light, much noise
  s += tint * (g * (0.035 + (0.06 + 0.16 * weak) * sqrt(level)) + streak + step(0.9988, hash(dot2 * 1.7 + tick * 7.7)) * 0.5 * weak) / bright;
  s = max(s, 0.0) + tint * 0.010 / bright; // The display is never quite black

  // Light on a visor fades toward its rim. What the cockpit is made of still shows through it, and bright displays win.
  float fade = mix(1.0, 0.30, smoothstep(0.30, 0.74, length((vUV - vec2(0.5, 0.52)) * vec2(1.15, 1.0)))), lit = luma(c.rgb) * bright;
  float shade = mix(0.62, 1.12, smoothstep(-7.5, -3.0, log2(lit + 0.002))) * (1.0 - 0.72 * smoothstep(0.12, 0.6, lit));
  float over = mix(1.0, 0.78 * shade, a) * fade;
  vec3 view = clear > 0.5 ? plain + s * over * a : night > 0.5 ? c.rgb + real * (1.0 - a) + s * over * mix(0.8, 1.0, a) : c.rgb + s * mix(over, 1.0, (1.0 - a) * 0.6);
  gl_FragColor = vec4(mix(plain, view, state.y), 1.0);
}`;

export class Projection {
  private camera: FreeCamera; private step: PostProcess; private inside: TransformNode | null = null; private picture: RenderTargetTexture | null = null; private time = 0; private attached = false;
  private toPlane = Matrix.Identity(); private back = Matrix.Identity(); private calm = matchMedia('(prefers-reduced-motion: reduce)');
  constructor(camera: FreeCamera, samples: number) {
    this.camera = camera; const engine = camera.getEngine(), caps = engine.getCaps(); ShaderStore.ShadersStore.projectionFragmentShader = SHADER;
    const half = caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering;
    const p = (this.step = new PostProcess('projection', 'projection', ['state', 'frame', 'toPlane', 'bright'], ['cockpit'], 1, null, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, half ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE)); p.samples = samples;
    p.onApply = (e) => {
      const up = Math.tan(camera.fov / 2); if (this.inside) { this.inside.getWorldMatrix().invertToRef(this.back); camera.getWorldMatrix().multiplyToRef(this.back, this.toPlane); }
      e.setTexture('cockpit', this.picture); e.setFloat4('state', this.time, HEAT.on, HEAT.mode, HEAT.gain); e.setFloat4('frame', HEAT.w, HEAT.h, (up * HEAT.w) / HEAT.h, up); e.setMatrix('toPlane', this.toPlane); e.setFloat('bright', 1 / HEAT.dim);
    };
  }
  /** Whether the shader is compiled. */
  get ready(): boolean { return this.step.isReady(); }
  /** The cockpit's own picture and the plane it belongs to, or null while nothing is thrown on the visor. */
  show(picture: RenderTargetTexture | null, inside: TransformNode | null, dt: number): void {
    this.picture = picture; this.inside = inside; if (!this.calm.matches) this.time = (this.time + dt) % 600;
    if (!!picture === this.attached) return; this.attached = !!picture; if (picture) this.camera.attachPostProcess(this.step, 0); else this.camera.detachPostProcess(this.step);
  }
}
