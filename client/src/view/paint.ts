/**
 * Paint schemes. The pattern is worked out in the shader from where a point sits on the jet at rest, so it runs across
 * every panel and moving part, on any model. Panel lines and dirt come from the model's wear sheet: red is dirt on plain
 * grey, where half is clean paint, and green is bare metal. The sheets come from the paint.py scripts in assets/models.
 */
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { PaintId } from '@levelflight/shared';

const PATTERN = { patches: 0, splinter: 1, squares: 2, bands: 3, dazzle: 4, tiger: 5, edges: 6, plain: 7 } as const;
export interface Scheme {
  pattern: keyof typeof PATTERN;
  /** Main colour, second, third, and the underside. */
  colours: [string, string, string, string];
  /** Finish: 0 paint to 1 bare metal, and how rough. */
  metal?: number; rough?: number;
}
export const SCHEMES: Record<Exclude<PaintId, 'factory'>, Scheme> = {
  desert: { pattern: 'patches', colours: ['#b79a70', '#7d5f42', '#94794f', '#a9b0b3'] },
  forest: { pattern: 'patches', colours: ['#5b6a41', '#2f3d2b', '#6b553b', '#8f979a'] },
  arctic: { pattern: 'splinter', colours: ['#dfe4e6', '#a3b0ba', '#6d7f8e', '#cfd6da'] },
  aggressor: { pattern: 'patches', colours: ['#7f9fb8', '#3a5a7d', '#a9bccb', '#a9bccb'] },
  splinter: { pattern: 'splinter', colours: ['#55683f', '#27331f', '#87905a', '#7d878b'] },
  digital: { pattern: 'squares', colours: ['#2b3138', '#14181d', '#4a545e', '#39414a'] },
  racer: { pattern: 'bands', colours: ['#e6e7e4', '#b3161b', '#1b2b4a', '#e6e7e4'], rough: 0.3 },
  dazzle: { pattern: 'dazzle', colours: ['#dcdedb', '#15181b', '#5f7787', '#dcdedb'] },
  tiger: { pattern: 'tiger', colours: ['#e07a12', '#17120e', '#f0a53a', '#ead9b8'] },
  midnight: { pattern: 'edges', colours: ['#121417', '#d9a02c', '#1b1f24', '#121417'], rough: 0.34 },
  chrome: { pattern: 'plain', colours: ['#dfe3e6', '#dfe3e6', '#c4cacf', '#dfe3e6'], metal: 1, rough: 0.14 },
  gold: { pattern: 'plain', colours: ['#ff9c33', '#ff9c33', '#f08020', '#ff9c33'], metal: 0.72, rough: 0.2 },
};
/** The scheme with this id, if there is one. Ids can come from other players. */
export const schemeOf = (id: string | undefined): Scheme | null => (id && Object.hasOwn(SCHEMES, id) ? SCHEMES[id as keyof typeof SCHEMES] : null);

/** Where a point sits on the jet at rest, in metres, and how much its surface faces up. */
const REST = 'restPos';
/** Store the rest position of a mesh. Call while the model stands at the origin, untouched. Copies of a mesh share it. */
export function markRest(m: Mesh): void {
  if (m.isVerticesDataPresent(REST)) return; const pos = m.getVerticesData(VertexBuffer.PositionKind), nor = m.getVerticesData(VertexBuffer.NormalKind); if (!pos) return;
  const w = m.computeWorldMatrix(true), n = pos.length / 3, out = new Float32Array(n * 4), p = new Vector3();
  for (let i = 0; i < n; i++) {
    Vector3.TransformCoordinatesFromFloatsToRef(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], w, p); out.set([p.x, p.y, p.z], i * 4);
    if (nor) { Vector3.TransformNormalFromFloatsToRef(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], w, p); out[i * 4 + 3] = p.y / Math.max(1e-6, p.length()); }
  }
  m.setVerticesData(REST, out, false, 4);
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const UNIFORMS = ['paintA', 'paintB', 'paintC', 'paintD', 'paintSize'];

const HELPERS = `
varying vec4 vRest; float paintBare = 0.;
float pHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float pNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1, 0, 0)), f.x), mix(pHash(i + vec3(0, 1, 0)), pHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0, 0, 1)), pHash(i + vec3(1, 0, 1)), f.x), mix(pHash(i + vec3(0, 1, 1)), pHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float pBlot(vec3 p) { return pNoise(p) * .72 + pNoise(p * 2.7 + 7.) * .28; }
float pOver(float v, float at) { float w = max(fwidth(v), .002); return smoothstep(at - w, at + w, v); }
vec3 paintAt(vec3 p, float up) {
  vec3 a = paintA.rgb, b = paintB.rgb, c = paintC.rgb, col = a; int kind = int(paintA.w + .5); float x = abs(p.x), under = 1. - pOver(up, -.6);
  if (kind == 0) {
    col = mix(col, c, pOver(pBlot(p * .5 + 31.), .56)); col = mix(col, b, pOver(pBlot(p * .46), .55)); col = mix(col, paintD.rgb, under);
  } else if (kind == 1) {
    vec3 q = vec3(dot(p, vec3(.42, .2, .3)), dot(p, vec3(-.5, .25, .22)), dot(p, vec3(.12, -.3, .52))) + 40.; float h = pHash(floor(q) + 3.);
    col = h < .4 ? a : h < .72 ? b : c; col = mix(col, paintD.rgb, under);
  } else if (kind == 2) {
    vec3 q = floor(p / .24) * .24; float n = pBlot(q * .55 + 11.); col = n > .57 ? b : n < .41 ? c : a; col = mix(col, paintD.rgb, under * .7);
  } else if (kind == 3) {
    float nose = p.z / paintSize.x, tail = -p.z / paintSize.y;
    col = mix(col, b, pOver(nose, .66)); col = mix(col, b, pOver(x / paintSize.z, .84)); col = mix(col, b, pOver(tail, .60) * (1. - pOver(tail, .82)));
    col = mix(col, c, pOver(tail, .52) * (1. - pOver(tail, .57))); col = mix(col, c, pOver(x / paintSize.z, .77) * (1. - pOver(x / paintSize.z, .81)));
    col = mix(col, b, (1. - pOver(x, .34)) * pOver(up, .35) * (1. - pOver(nose, .66)));
  } else if (kind == 4) {
    vec3 q = vec3(dot(p, vec3(.21, .1, .2)), dot(p, vec3(-.24, .12, .17)), p.y * .2) + 20.; float h = pHash(floor(q)), t = h * 6.283;
    float s = sin(dot(p, vec3(cos(t), .5, sin(t))) * (3.2 + 2. * h)); col = mix(h > .8 ? c : a, b, pOver(s, 0.));
  } else if (kind == 5) {
    float w = pNoise(p * .8) * 2.6 + pNoise(p * 2.4) * .7, s = sin(p.z * 2.9 + w * 1.9 + x * 1.3), belly = under * .9;
    col = mix(a, c, pNoise(p * .5 + 3.) * .8); col = mix(col, paintD.rgb, belly); col = mix(col, b, pOver(s + (pNoise(p * 1.7 + 9.) - .5) * 1.1, .42 + belly * .35));
  } else if (kind == 6) {
    col = mix(a, c, pOver(pBlot(p * .5), .5)); float v = p.z + x * .75, gold = 0.; // Chevrons that sweep back along the wings
    for (int i = 0; i < 3; i++) { float at = paintSize.x * .62 - float(i) * .34; gold = max(gold, pOver(v, at) * (1. - pOver(v, at + .13 - float(i) * .035))); }
    gold = max(gold, pOver(x / paintSize.z, .93)); gold = max(gold, pOver(-p.z / paintSize.y, .7) * (1. - pOver(-p.z / paintSize.y, .73))); col = mix(col, b, gold);
  } else col = mix(a, c, (pNoise(vec3(p.x * 3., p.y * 3., p.z * .9)) - .3) * .5);
  return col;
}
`;

export class Paint extends MaterialPluginBase {
  private s: Scheme; private size: [number, number, number];
  /** `size` is nose, tail and wing tip, in metres from the centre. */
  constructor(m: PBRMaterial, s: Scheme, size: [number, number, number]) { super(m, 'JetPaint', 200, { JETPAINT: false }); this.s = s; this.size = size; this._enable(true); }
  override getClassName(): string { return 'JetPaint'; }
  override prepareDefines(d: Record<string, unknown>): void { d.JETPAINT = true; }
  override getAttributes(list: string[]): void { list.push(REST); }
  override getUniforms() { return { ubo: UNIFORMS.map((name) => ({ name, size: 4, type: 'vec4' })), fragment: UNIFORMS.map((n) => `uniform vec4 ${n};`).join('\n') }; }
  override bindForSubMesh(u: UniformBuffer): void {
    const [a, b, c, d] = this.s.colours.map(rgb), [nose, tail, tip] = this.size;
    u.updateFloat4('paintA', ...a, PATTERN[this.s.pattern]); u.updateFloat4('paintB', ...b, this.s.metal ?? 0); u.updateFloat4('paintC', ...c, this.s.rough ?? 0.5); u.updateFloat4('paintD', ...d, 0); u.updateFloat4('paintSize', nose, tail, tip, 0);
  }
  override getCustomCode(type: string): Record<string, string> {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: `attribute vec4 ${REST}; varying vec4 vRest;`, CUSTOM_VERTEX_MAIN_END: `vRest = ${REST};` };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: HELPERS,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: 'paintBare = surfaceAlbedo.g; surfaceAlbedo = pow(clamp(mix(paintAt(vRest.xyz, vRest.w), vec3(.38, .365, .355), paintBare * (1. - paintB.w)) * surfaceAlbedo.r * 2., 0., 1.), vec3(2.2));',
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: 'metallicRoughness = mix(vec2(paintB.w, clamp(paintC.w + (metallicRoughness.g - .5) * .35, .06, 1.)), metallicRoughness, paintBare * (1. - paintB.w));',
    };
  }
}
