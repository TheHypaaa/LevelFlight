/**
 * What the B-21's helmet throws on the visor: the world outside, as light on top of all the pilot really sees.
 *
 * The helmet knows nothing of the cockpit. Its picture is a layer of its own, equally strong over walls, dashboard,
 * displays and windows, and it is not cut out around any of them. The cameras sit elsewhere on the plane than the
 * pilot's eyes and the helmet follows the head a moment late, so in the windows the picture never quite meets the real
 * thing. Its soft edge belongs to the visor and crosses the cockpit wherever it happens to.
 *
 * It is the first step after the world is drawn, so that glow and exposure treat its light like any other.
 */
import type { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { HEAT, HEAT_UNPACK } from './heat.ts';

/** Seconds the picture trails the head, and the most it may slip, in parts of the screen. */
const LATE = 0.035, SLIP = 0.03;

const SHADER = `
precision highp float; varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D cockpit;
/** How far it is switched on, which picture (0 thermal, 1 night, 2 clear), how much night vision brightens, and what undoes the exposure. */
uniform vec4 state;
/** Width over height, and how far the picture trails the head. */
uniform vec3 frame;
${HEAT_UNPACK}
void main() {
  float thermal = step(state.y, 0.5), clear = step(1.5, state.y);
  vec4 c = texture2D(cockpit, vUV); vec3 raw = texture2D(textureSampler, vUV).rgb, plain = c.rgb + mix(raw, realFrom(raw), thermal) * (1.0 - min(c.a, 1.0));

  // Where the cameras see this spot: a little aside, turned and larger.
  vec2 q = (vUV - 0.5) * vec2(frame.x, 1.0); q = mat2(0.99996, 0.0087, -0.0087, 0.99996) * q * 0.975 + vec2(0.012, -0.016);
  vec3 s = texture2D(textureSampler, clamp(q / vec2(frame.x, 1.0) + 0.5 + frame.yz, 0.0, 1.0)).rgb;
  if (thermal > 0.5) s = vec3(s.g); else if (clear < 0.5) { float l = pow(max(dot(s, vec3(0.32, 0.56, 0.12)), 0.0) * state.z, 0.85); l = 1.25 * l / (0.55 + l); s = vec3(0.10 * l + 0.35 * l * l * l, l, 0.20 * l + 0.25 * l * l * l) * state.w; }

  vec2 e = (vUV - vec2(0.5, 0.53)) / vec2(0.53, 0.52); e *= e; float field = 1.0 - smoothstep(0.35, 1.05, dot(e, e) * 0.5 + dot(e, vec2(0.5)));
  gl_FragColor = vec4(mix(plain, plain * 0.72 + s * mix(0.8, 0.62, step(0.5, state.y)) * field, state.x), 1.0); // The visor is slightly dark glass
}`;

export class Projection {
  private camera: FreeCamera; private step: PostProcess; private picture: RenderTargetTexture | null = null; private attached = false;
  private late = new Vector3(); private seen = new Vector3(); private back = new Matrix(); private slip = { x: 0, y: 0 };
  constructor(camera: FreeCamera, samples: number) {
    this.camera = camera; const engine = camera.getEngine(), caps = engine.getCaps(); ShaderStore.ShadersStore.projectionFragmentShader = SHADER;
    const half = caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering;
    const p = (this.step = new PostProcess('projection', 'projection', ['state', 'frame'], ['cockpit'], 1, null, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, half ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE)); p.samples = samples;
    p.onApply = (e) => { e.setTexture('cockpit', this.picture); e.setFloat4('state', HEAT.on, HEAT.mode, HEAT.gain, HEAT.dim); e.setFloat3('frame', HEAT.w / HEAT.h, this.slip.x, this.slip.y); };
  }
  /** Whether the shader is compiled. */
  get ready(): boolean { return this.step.isReady(); }
  /** The cockpit's own picture, or null while nothing is thrown on the visor. */
  show(picture: RenderTargetTexture | null, dt: number): void {
    this.picture = picture; if (picture) this.trail(dt);
    if (!!picture === this.attached) return; this.attached = !!picture; if (picture) this.camera.attachPostProcess(this.step, 0); else this.camera.detachPostProcess(this.step);
  }
  /** Follows the way the head looks, a moment late, and works out how far that is from the middle of the view. */
  private trail(dt: number): void {
    const world = this.camera.computeWorldMatrix(), now = this.camera.getDirection(Vector3.Forward()); if (!this.attached) this.late.copyFrom(now);
    Vector3.LerpToRef(this.late, now, 1 - Math.exp(-dt / LATE), this.late); world.invertToRef(this.back); Vector3.TransformNormalToRef(this.late, this.back, this.seen);
    const up = Math.tan(this.camera.fov / 2) * 2, z = Math.max(this.seen.z, 0.2), limit = (v: number) => Math.max(-SLIP, Math.min(SLIP, v)); this.slip.x = limit((this.seen.x / z / up) * (HEAT.h / HEAT.w)); this.slip.y = limit(this.seen.y / z / up);
  }
}
