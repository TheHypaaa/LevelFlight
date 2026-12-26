/** What marks a race course: gates, arrows on the water, the walls that show when a jet strays, and the launchers beyond them. */
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { type Course, type Cut, GRAVITY, type JetSnap, type RacerSnap, type Vec3, beside, besideLine, courseAt, gatesLeft, len, pointOn } from '@levelflight/shared';
import type { Bases } from './bases.ts';

const VERTEX = `precision highp float; attribute vec3 position; attribute vec2 uv; attribute vec2 uv2; uniform mat4 viewProjection; varying vec3 vAt; varying vec2 vUV; varying vec2 vMore;
void main() { vAt = position; vUV = uv; vMore = uv2; gl_Position = viewProjection * vec4(position, 1.0); }`;
ShaderStore.ShadersStore.limitVertexShader = ShaderStore.ShadersStore.arrowsVertexShader = VERTEX;
// The walls: a grid that shows near the jet, all of it once the jet is outside, and a thin line along the upper edges from afar. vMore.x is metres from the nearest upper edge.
ShaderStore.ShadersStore.limitFragmentShader = `precision highp float; varying vec3 vAt; varying vec2 vUV; varying vec2 vMore; uniform vec3 jet; uniform vec3 eye; uniform float alarm; uniform float glow;
float grid(float x) { float w = fwidth(x), d = abs(fract(x - 0.5) - 0.5); return (1.0 - smoothstep(0.014, 0.014 + w * 1.5, d)) * clamp(0.6 / max(w, 0.001) * 0.2, 0.0, 1.0); }
void main() {
  float d = distance(vAt, jet), e = distance(vAt, eye), near = max(smoothstep(105.0, 25.0, d), alarm * smoothstep(650.0, 120.0, d)), lines = max(grid(vUV.x), grid(vUV.y));
  float edge = smoothstep(2.2 + e * 0.0016, 0.6, vMore.x) * smoothstep(2600.0, 500.0, e) * 0.5, a = max(near * (0.09 + 0.62 * lines), edge);
  if (a < 0.012) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.74, 0.5), vec3(1.6, 0.16, 0.08), clamp(near * 1.6 + alarm, 0.0, 1.0)) * glow, a);
}`;
// Arrows along the middle. vMore.x is the speed at which the curve ahead can still be flown.
ShaderStore.ShadersStore.arrowsFragmentShader = `precision highp float; varying vec3 vAt; varying vec2 vUV; varying vec2 vMore; uniform vec3 eye; uniform float speed; uniform float glow;
void main() {
  float e = distance(vAt, eye), x = abs(vUV.y), p = fract(vUV.x + x * 0.42), w = fwidth(vUV.x) + 0.01, a = smoothstep(0.0, w, p) * smoothstep(0.30 + w, 0.30, p) * smoothstep(1.0, 0.94, x) * smoothstep(2300.0, 900.0, e) * smoothstep(30.0, 130.0, e) * 0.8;
  if (a < 0.012) discard; float hot = smoothstep(1.02, 1.22, speed / max(vMore.x, 1.0)); gl_FragColor = vec4(mix(mix(vec3(0.75, 0.95, 1.2), vec3(1.6, 1.0, 0.08), min(1.0, hot * 2.0)), vec3(1.7, 0.13, 0.05), max(0.0, hot * 2.0 - 1.0)) * glow, a);
}`;

/** Metres along a shortcut where its own gate stands: just outside the limits of the course, where the cleft begins. */
const doorAt = (k: Cut): number => k.mouth + 70;
/** Fastest speed at each point that still leaves room to brake for what comes. */
function paces(c: Course): number[] {
  const n = c.points.length, step = c.length / n, v = c.points.map((p) => Math.min(480, Math.sqrt((6.6 * GRAVITY) / Math.max(1e-5, Math.abs(p.turn)))));
  for (let i = n * 2 - 1; i >= 0; i--) { const k = i % n, next = v[(k + 1) % n]; v[k] = Math.min(v[k], Math.sqrt(next * next + 2 * 42 * step)); } return v;
}

export class CourseView {
  private gates: Mesh[]; private plain: PBRMaterial; private next: PBRMaterial; private limit: ShaderMaterial; private arrows: ShaderMaterial; private meshes: Mesh[] = []; private guards: TransformNode[]; private lit = -1; private alarm = 0;
  readonly course: Course;
  constructor(scene: Scene, course: Course, bases: Bases, glow = 1) {
    this.course = course; const c = course, n = c.points.length;
    const paint = (name: string, r: number, g: number, b: number) => { const m = new PBRMaterial(name, scene); m.albedoColor = new Color3(r * 0.6, g * 0.6, b * 0.6); m.emissiveColor = new Color3(r, g, b).scale(0.75 * glow); m.metallic = 0; m.roughness = 0.6; return m; };
    this.plain = paint('gate', 0.72, 0.86, 0.95); this.next = paint('nextgate', 1.25, 0.72, 0.03); const flag = paint('flag', 1, 1, 1), size = 32, px = new Uint8Array(size * 4 * 4); for (let i = 0; i < size * 4; i++) { const on = (((i % size) + Math.floor(i / size)) % 2) * 235 + 10; px.set([on, on, on, 255], i * 4); }
    flag.albedoTexture = flag.emissiveTexture = RawTexture.CreateRGBATexture(px, size, 4, scene, false, false, Texture.NEAREST_SAMPLINGMODE); flag.backFaceCulling = false; flag.emissiveColor = Color3.White().scale(0.8 * glow);
    // A gate of two posts and a beam across `p`, the course or a shortcut.
    const gate = (name: string, p: { x: number; z: number; tx: number; tz: number }, half: number, foot: number, top: number, thick: number, look: PBRMaterial): Mesh => {
      const pos: number[] = [], idx: number[] = [], nor: number[] = [];
      const box = (side: number, y: number, w: number, h: number, d: number) => {
        const b = pos.length / 3, corner = (x: number, u: number, z: number) => { pos.push(p.x + p.tz * (side + x * w) + p.tx * z * d, y + u * h, p.z - p.tx * (side + x * w) + p.tz * z * d); };
        for (const u of [-0.5, 0.5]) for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) corner(x, u, z);
        for (const [q, r, t, v] of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]]) idx.push(b + q, b + r, b + t, b + q, b + t, b + v);
      };
      const tall = top - foot; for (const s of [-1, 1]) { box(s * half, foot + tall / 2, thick, tall, thick); box(s * half * 0.82, top, half * 0.32, thick * 1.4, thick); } box(0, top, half * 2, thick / 2, thick / 2);
      const m = new Mesh(name, scene), d = new VertexData(); VertexData.ComputeNormals(pos, idx, nor); Object.assign(d, { positions: pos, indices: idx, normals: nor }); d.applyToMesh(m); m.material = look; look.backFaceCulling = false; this.keep(m, false); return m;
    };
    this.gates = c.gates.map((s, i) => { const p = courseAt(c, s); return gate(`gate${i}`, p, p.half, Math.max(-2, p.low - 25), p.top, 5, this.plain);
    }); this.next.backFaceCulling = false;
    { // The start and finish line hangs from its gate
      const p = courseAt(c, 0), q = (side: number, y: number) => [p.x + p.tz * side, y, p.z - p.tx * side], m = new Mesh('flag', scene), d = new VertexData(), h = (p.half * 2) / 8; d.positions = [...q(-p.half, p.top - h), ...q(p.half, p.top - h), ...q(p.half, p.top), ...q(-p.half, p.top)]; d.indices = [0, 1, 2, 0, 2, 3]; d.uvs = [0, 0, 1, 0, 1, 1, 0, 1]; d.normals = [0, 1, 2, 3].flatMap(() => [-p.tx, 0, -p.tz]); d.applyToMesh(m); m.material = flag; this.keep(m, false);
    }
    const veil = (name: string, uniforms: string[]) => { const m = new ShaderMaterial(name, scene, name, { attributes: ['position', 'uv', 'uv2'], uniforms: ['viewProjection', 'glow', 'eye', ...uniforms], needAlphaBlending: true }); m.backFaceCulling = false; m.disableDepthWrite = true; m.setFloat('glow', glow); return m; };
    this.limit = veil('limit', ['jet', 'alarm']); this.arrows = veil('arrows', ['speed']);
    const strip = (name: string, mat: ShaderMaterial, rows: (i: number) => { at: Vec3; v: number; more: number }[], along: number, last = n, gap = (_: number) => false) => {
      const pos: number[] = [], uv: number[] = [], uv2: number[] = [], idx: number[] = []; let w = 0;
      for (let i = 0; i <= last; i++) { const r = rows(i); w = r.length; for (const { at, v, more } of r) { pos.push(at.x, at.y, at.z); uv.push(i / along, v); uv2.push(more, 0); } } for (let i = 0; i < last; i++) if (!gap(i)) for (let k = 0; k + 1 < w; k++) { const a = i * w + k, b = a + w; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      const m = new Mesh(name, scene), d = new VertexData(); Object.assign(d, { positions: pos, uvs: uv, uvs2: uv2, indices: idx }); d.applyToMesh(m); m.material = mat; this.keep(m, true);
    };
    const step = c.length / n, row = (i: number, side: number, y: number) => beside(c, i * step, side, y);
    // The walls are open where a shortcut goes through them.
    const open = (p: Vec3) => c.cuts.some((k) => { const on = besideLine(k.line, p.x, p.z); return on.along > 0 && on.along < k.line.length && Math.abs(on.side) < k.half; });
    for (const s of [-1, 1]) strip('wall', this.limit, (i) => { const p = c.points[i % n], h = p.top - p.low + 20; return [{ at: row(i, s * p.half, p.low - 20), v: h / 20, more: h }, { at: row(i, s * p.half, p.top), v: 0, more: 0 }]; }, 1, n, (i) => open(row(i, s * c.points[i % n].half, 0)));
    strip('roof', this.limit, (i) => { const p = c.points[i % n]; return [-1, 0, 1].map((x) => ({ at: row(i, x * p.half, p.top), v: (x * p.half) / 20, more: x ? 0 : p.half })); }, 1);
    const pace = paces(c); strip('arrows', this.arrows, (i) => { const p = c.points[i % n]; return [-1, 0, 1].map((x) => ({ at: row(i, x * 21, p.low + 4), v: x, more: pace[i % n] })); }, 4);
    // Shortcuts have a gate and narrower arrows of their own. Rock is their limit to the sides, so only their ceiling shows.
    const door = paint('door', 0.1, 1.05, 0.85); for (const k of c.cuts) {
      const p = pointOn(k.line, doorAt(k)); gate('door', p, 34, -2, 74, 4, door); const long = k.exit - k.mouth, count = Math.round(long / step), spot = (i: number, side: number, y: number): Vec3 => { const q = pointOn(k.line, k.mouth + (long * i) / count); return { x: q.x + q.tz * side, y, z: q.z - q.tx * side }; };
      strip('cutroof', this.limit, (i) => [-1, 0, 1].map((x) => ({ at: spot(i, x * k.half, k.top), v: (x * k.half) / 20, more: x ? 0 : k.half })), 1, count);
      strip('cutarrows', this.arrows, (i) => { const turn = Math.abs(k.turns[Math.round(((k.mouth + (long * i) / count) / k.line.length) * (k.turns.length - 1))]); return [-1, 0, 1].map((x) => ({ at: spot(i, x * 12, 4), v: x, more: Math.min(300, Math.sqrt((6.6 * GRAVITY) / Math.max(1e-5, turn))) })); }, 4, count);
    }
    this.guards = c.batteries.map((b) => bases.launcher(b.pos, b.heading, b.afloat)); this.show(false);
  }
  private keep(m: Mesh, always: boolean): void { m.isPickable = false; m.applyFog = false; m.alwaysSelectAsActiveMesh = always; m.freezeWorldMatrix(); this.meshes.push(m); }
  show(on: boolean): void { for (const m of [...this.meshes, ...this.guards]) m.setEnabled(on); }
  /** `me` is the jet whose walls to show, `mine` how its race goes. */
  update(eye: Vec3, me: JetSnap | undefined, mine: RacerSnap | undefined, dt: number, trial = false, /** How red the limits glow, 0 to 1. */ alarm = mine && mine.out > 0 ? 1 : 0): void {
    const c = this.course, next = mine && !mine.finish && gatesLeft(c, { trial }, mine) > 0 ? mine.passed % c.gates.length : -1; if (next !== this.lit) { if (this.gates[this.lit]) this.gates[this.lit].material = this.plain; if (this.gates[next]) this.gates[next].material = this.next; this.lit = next; }
    this.alarm += (alarm - this.alarm) * (1 - Math.exp(-dt * 6)); const at = me?.alive && !mine?.finish ? me.pos : { x: 0, y: -9999, z: 0 };
    this.limit.setVector3('jet', at as never); this.limit.setVector3('eye', eye as never); this.limit.setFloat('alarm', this.alarm); this.arrows.setVector3('eye', eye as never); this.arrows.setFloat('speed', me ? len(me.vel) : 0);
  }
}
