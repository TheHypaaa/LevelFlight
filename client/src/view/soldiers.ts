/**
 * Soldiers on foot, and the rifle in the player's own hands. There are no recorded movements: every pose is worked out from how fast
 * somebody walks, where they aim and whether they kneel. Body parts are drawn as instances, so a crowd costs little more than one.
 */
import '@babylonjs/loaders/glTF/2.0';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { type Quat, type Team, type Vec3, add, clamp, cross, dot, len, lerp, lerp3, norm, rotate, scale, smoothstep, sub, v3 } from '@levelflight/shared';
import { asset } from './assets.ts';

/** How somebody stands right now. `speed` in m/s, `crouch` 0 to 1, where 1 is kneeling, `pitch` up or down in radians, `down` seconds since they were shot, left out while they stand. */
export interface SoldierPose { speed: number; crouch: number; pitch: number; firing: boolean; down?: number }
/** `pos` is between the feet, in the world. `heading` is radians about +Y with 0 along +Z. */
export interface SoldierLook { id: number; team: Team; pos: Vec3; heading: number; pose: SoldierPose }

/** Uniforms: the cloth is grey in the file and takes its team's colour here. */
const TINT: [number, number, number][] = [[0.62, 0.78, 0.98], [1.05, 0.8, 0.58]];
/** Metres within which the full figure is drawn, and beyond which nobody is. */
const NEAR = 26, FAR = 1100;
const THIGH = 0.43, SHIN = 0.42, ANKLE = 0.08, UPPER = 0.285, FORE = 0.262;
/** Where the wrists are on the rifle, whose origin is the top of its grip, and the middle of its sight. */
const WRIST_R = v3(0.03, -0.085, -0.14), WRIST_L = v3(-0.055, -0.055, 0.225), SIGHT = 0.116;

/** A turned and moved set of axes. */
interface Frame { x: Vec3; y: Vec3; z: Vec3; o: Vec3 }
const WORLD: Frame = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1), o: v3() };
const turn = (f: Frame, p: Vec3): Vec3 => v3(f.x.x * p.x + f.y.x * p.y + f.z.x * p.z, f.x.y * p.x + f.y.y * p.y + f.z.y * p.z, f.x.z * p.x + f.y.z * p.y + f.z.z * p.z);
const put = (f: Frame, p: Vec3): Vec3 => add(f.o, turn(f, p));
/** A frame inside another one: turned right by `yaw`, up by `pitch`, and leaning over to the right by `roll`. */
function frame(f: Frame, o: Vec3, yaw = 0, pitch = 0, roll = 0): Frame {
  const z0 = v3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), x0 = v3(Math.cos(yaw), 0, -Math.sin(yaw)), y0 = cross(z0, x0), c = Math.cos(roll), s = Math.sin(roll);
  return { x: turn(f, sub(scale(x0, c), scale(y0, s))), y: turn(f, add(scale(y0, c), scale(x0, s))), z: turn(f, z0), o: put(f, o) };
}
/** A limb that hangs from `a` to `b`, with its front toward `front`. */
function hang(a: Vec3, b: Vec3, front: Vec3): Frame { const y = norm(sub(a, b)), x = norm(cross(y, front)); return { x, y, z: cross(x, y), o: a }; }
/** The middle joint of an arm or leg from `a` toward `b`, bent toward `way`, and where its end really comes to. */
function bend(a: Vec3, b: Vec3, l1: number, l2: number, way: Vec3): { mid: Vec3; end: Vec3 } {
  const d = sub(b, a), full = len(d), l = clamp(full, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998), u = scale(d, 1 / Math.max(1e-6, full)), k = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), side = norm(sub(way, scale(u, dot(way, u))));
  return { mid: add(a, add(scale(u, k), scale(side, h))), end: add(a, scale(u, l)) };
}

const PARTS = ['Torso', 'Hips', 'Head', 'UpperArm', 'Forearm', 'Thigh', 'Shin', 'Boot', 'HandR', 'HandL', 'Rifle'] as const;
type PartName = (typeof PARTS)[number];
/** Parts that are there twice, and come from the file for the right side only. */
const PAIRED = new Set<PartName>(['UpperArm', 'Forearm', 'Thigh', 'Shin', 'Boot']);
type Key = `${PartName}${'' | '-'}`;
type Body = [Key, Frame][];

/** What an animation has to remember about somebody. */
interface Gait { at: Vec3; speed: number; /** Which way they walk, seen from the way they face. */ way: Vec3; phase: number; raised: number; shot: number; kick: number; seen: number }

/** Everybody's limbs. `g` is null for a figure that only stands there. */
function pose(s: SoldierLook, g: Gait, time: number): Body {
  const out: Body = [], c = smoothstep(0, 1, s.pose.crouch), down = s.pose.down, fall = down === undefined ? 0 : smoothstep(0, 1, Math.min(1, down / 0.75)), v = fall ? 0 : g.speed, run = clamp((v - 3.9) / 1.3, 0, 1), go = clamp(v / 0.9, 0, 1) * (1 - fall), up = g.raised * (1 - fall), t = g.phase * Math.PI * 2;
  let root = frame(WORLD, s.pos, s.heading); if (fall) { const side = s.id % 2 ? 1 : -1, a = fall * 1.5; root = s.id % 3 ? frame(root, v3(0, 0.13 * fall, 0), side * 0.5 * fall, a) : frame(frame(root, v3(0, 0.24 * fall, 0), side * 0.6 * fall, -a * 0.98), v3()); if (down! > 20) root.o.y -= (down! - 20) * 0.12; }
  const breath = Math.sin(time * 1.7 + s.id) * 0.004, high = lerp(0.965, 0.56, c) - 0.05 * go - 0.03 * run + Math.abs(Math.sin(t)) * (0.025 + 0.035 * run) * go - 0.25 * Math.sin(fall * Math.PI) * 0.6;
  const lean = 0.05 + 0.1 * go + 0.17 * run + 0.13 * c * (1 - go) + 0.05 * up, sway = Math.sin(t) * 0.1 * go, hips = frame(root, v3(Math.cos(t) * 0.015 * go, high, 0), 0.25 * up * (1 - go) + sway * 0.8, -lean * 0.4, 0); out.push(['Hips', hips]);
  const chest = frame(hips, v3(0, 0.03 + breath, 0), -sway * 1.5 - 0.1 * up, -lean * 0.7 + s.pose.pitch * 0.45 * (1 - fall), 0); out.push(['Torso', chest]);
  const face = frame(root, v3(), 0, 0), neck = put(chest, v3(0, 0.47, 0)), look = frame({ ...face, o: neck }, v3(), 0.05 * up, fall ? -0.3 : s.pose.pitch * 0.85 - 0.06 * up, 0.1 * up); out.push(['Head', fall ? frame(chest, v3(0, 0.47, 0), 0.5, -0.1) : look]);

  // Legs: a shooter's stance, one knee down, or a step that fits the speed.
  const rate = 0.8 + 0.125 * v, duty = lerp(0.6, 0.38, clamp((v - 1.5) / 3.5, 0, 1)), reach = (0.5 * v * duty) / rate; for (const k of [1, -1] as const) {
    const hip = put(hips, v3(k * 0.088, -0.05, 0)), still = v3(k * 0.125, 0, k > 0 ? lerp(-0.14, -0.42, c) : lerp(0.14, 0.26, c)), p = (((g.phase + (k > 0 ? 0 : 0.5)) % 1) + 1) % 1, air = p > duty, q = air ? (p - duty) / (1 - duty) : p / duty, along = air ? lerp(-reach, reach, smoothstep(0, 1, q)) : lerp(reach, -reach, q), lift = air ? Math.sin(q * Math.PI) * (0.07 + 0.045 * v) : 0;
    const step = v3(k * 0.085 + g.way.x * along, lift, g.way.z * along), foot = lerp3(still, step, go), heel = c * (1 - go) * (k > 0 ? 1 : 0), kick = (air ? -(1 - q) * 0.9 * clamp(v / 4, 0.3, 1.1) : q > 0.7 ? -(q - 0.7) * 1.4 : 0) * go * (g.way.z < -0.3 ? 0.3 : 1);
    if (fall) { foot.x = lerp(foot.x, k * 0.17, fall); foot.z = lerp(foot.z, k > 0 ? 0.05 : 0.22, fall); foot.y = fall * 0.03; }
    const ankle = put(root, v3(foot.x, foot.y + ANKLE + heel * 0.08, foot.z)), leg = bend(hip, ankle, THIGH, SHIN, turn(root, v3(k * lerp(0.12, 0.3, c), heel ? -0.6 : 0, 1))), m = k > 0 ? '' : '-'; out.push([`Thigh${m}`, hang(hip, leg.mid, turn(root, v3(0, 0.3, 1)))], [`Shin${m}`, hang(leg.mid, leg.end, turn(root, v3(0, 0.3, 1)))], [`Boot${m}`, frame({ ...root, o: leg.end }, v3(), k * 0.15 * (1 - go), heel ? -1.15 * heel : kick)]);
  }
  // The rifle: at the shoulder, or carried low across the body. The hands go where it is.
  const shoulders = ([1, -1] as const).map((k) => put(chest, v3(k * 0.185, 0.385, -0.01))), top = put(chest, v3(0, 0.385, 0)), aim: Frame = { ...look, o: v3() };
  const gun = fall ? frame({ ...WORLD, o: s.pos }, v3(Math.cos(s.heading + 0.4) * 0.75, lerp(1.2, 0.04, fall) - (down! > 20 ? (down! - 20) * 0.1 : 0), -Math.sin(s.heading + 0.4) * 0.75), s.heading + 0.7, 0, 1.5 * fall) : ((): Frame => {
    const hi = frame({ ...frame(face, v3(), 0, s.pose.pitch), o: add(top, turn(aim, v3(0.085, 0.1 - SIGHT + 0.085, 0.315 - g.kick * 0.03))) }, v3(), 0, g.kick * 0.03), lo = frame({ ...chest, o: put(chest, v3(0.1, 0.13 + Math.sin(t * 2) * 0.012 * go, 0.235)) }, v3(), lerp(-0.75, -1.05, run), lerp(-0.5, 0.15, run), 0.2), b = smoothstep(0, 1, up);
    const z = norm(lerp3(lo.z, hi.z, b)), x = norm(cross(lerp3(lo.y, hi.y, b), z)); return { z, x, y: cross(z, x), o: lerp3(lo.o, hi.o, b) };
  })(); out.push(['Rifle', gun]);
  ([['', WRIST_R, 'HandR'], ['-', WRIST_L, 'HandL']] as const).forEach(([m, wrist, hand], i) => {
    const k = i ? -1 : 1, from = shoulders[i], to = fall ? put(chest, v3(k * lerp(0.25, 0.5, fall), lerp(0.1, 0.25 + k * 0.2, fall), lerp(0.25, 0, fall))) : put(gun, wrist), arm = bend(from, to, UPPER, FORE, turn(face, v3(k * 0.95, -1, -0.15))); out.push([`UpperArm${m}`, hang(from, arm.mid, turn(face, v3(0, 0.2, 1)))], [`Forearm${m}`, hang(arm.mid, arm.end, turn(face, v3(0, 1, 0.3)))]);
    if (!fall) out.push([hand, { ...gun, o: add(gun.o, sub(arm.end, to)) }]);
  }); return out;
}

/** The parts of the file, ready to draw, for the right and the left side, near and far. */
class Kit {
  readonly parts = new Map<string, Mesh>(); cloth: PBRMaterial; metal: PBRMaterial; private scene: Scene;
  constructor(scene: Scene) {
    this.scene = scene; const mat = (name: string, rough: number, metal: number) => { const m = new PBRMaterial(name, scene); m.albedoColor = Color3.White(); m.roughness = rough; m.metallic = metal; return m; }; this.cloth = mat('soldier', 0.86, 0); this.metal = mat('rifle', 0.46, 0.35);
  }
  async load(): Promise<void> {
    const box = await LoadAssetContainerAsync(asset('models/soldier.glb'), this.scene); if (this.scene.isDisposed) { box.dispose(); return; }
    for (const m of box.meshes) {
      if (!(m instanceof Mesh) || !m.getTotalVertices()) continue; m.computeWorldMatrix(true); const world = m.getWorldMatrix().clone(), name = m.name.replace(/_primitive\d+$/, ''), base = name.replace('_far', '') as PartName; m.parent = null; m.rotationQuaternion = null; m.position.setAll(0); m.rotation.setAll(0); m.scaling.setAll(1); m.bakeTransformIntoVertices(world);
      const p = Float32Array.from(m.getVerticesData('position')!), n = Float32Array.from(m.getVerticesData('normal')!), c = m.getVerticesData('color')!, rgba = new Float32Array((p.length / 3) * 4), k = c.length / (p.length / 3); for (let i = 0; i < p.length / 3; i++) for (let j = 0; j < 4; j++) rgba[i * 4 + j] = j < 3 ? c[i * k + j] : 1;
      const at = [...m.getIndices()!]; this.parts.set(name, this.build(name, p, n, rgba, at.slice().reverse(), base === 'Rifle'));
      if (PAIRED.has(base)) { const q = p.slice(), o = n.slice(); for (let i = 0; i < q.length; i += 3) { q[i] *= -1; o[i] *= -1; } this.parts.set(name.replace(base, `${base}-`), this.build(`${name}-`, q, o, rgba, at, false)); }
    }
    box.dispose();
  }
  private build(name: string, positions: Float32Array, normals: Float32Array, colors: Float32Array, indices: number[], metal: boolean): Mesh {
    const d = new VertexData(), m = new Mesh(`soldier-${name}`, this.scene); d.positions = positions; d.normals = normals; d.colors = colors; d.indices = indices; d.applyToMesh(m); m.hasVertexAlpha = false; m.sideOrientation = Material.CounterClockWiseSideOrientation; m.material = metal ? this.metal : this.cloth; m.isPickable = false; m.setEnabled(false); return m;
  }
}
const kits = new WeakMap<Scene, Kit>(), kitOf = (s: Scene): Kit => { let k = kits.get(s); if (!k) kits.set(s, (k = new Kit(s))); return k; };
const loading = new WeakMap<Kit, Promise<void>>(), fetched = (k: Kit): Promise<void> => { let p = loading.get(k); if (!p) loading.set(k, (p = k.load())); return p; };

const write = (to: Float32Array, i: number, f: Frame): void => { to.set([f.x.x, f.x.y, f.x.z, 0, f.y.x, f.y.y, f.y.z, 0, f.z.x, f.z.y, f.z.z, 0, f.o.x, f.o.y, f.o.z, 1], i * 16); };
interface Crowd { mesh: Mesh; matrices: Float32Array; colours: Float32Array; count: number }

/** Draws any number of soldiers. Call `load` once, and `draw` every frame with everybody who should be there. */
export class Soldiers {
  private crowds = new Map<string, Crowd>(); private gaits = new Map<number, Gait>(); private time = 0; private room: number; private scene: Scene; /** What throws shadows. Filled by `load`. */ readonly casters: AbstractMesh[] = [];
  constructor(scene: Scene, room = 48) { this.scene = scene; this.room = room; }
  get ready(): boolean { return this.crowds.size > 0; }
  async load(): Promise<void> {
    const kit = kitOf(this.scene); await fetched(kit); if (this.scene.isDisposed || this.ready) return;
    for (const [name, part] of kit.parts) {
      const mesh = part.clone(`${part.name}-crowd`, null)!; mesh.makeGeometryUnique(); mesh.setEnabled(true); mesh.receiveShadows = true; mesh.isPickable = false; const matrices = new Float32Array(this.room * 16), colours = new Float32Array(this.room * 4);
      mesh.thinInstanceSetBuffer('matrix', matrices, 16, false); mesh.thinInstanceSetBuffer('color', colours, 4, false); mesh.thinInstanceCount = 1; mesh.isVisible = false; /* Hidden, but never empty: a shader that is prepared while there are none leaves out the team colours for good. */ this.crowds.set(name, { mesh, matrices, colours, count: 0 }); this.casters.push(mesh);
    }
  }
  /** `eye` is where the camera is. */
  draw(list: readonly SoldierLook[], eye: Vec3, dt: number): void {
    if (!this.ready) return; this.time += dt; for (const c of this.crowds.values()) c.count = 0; let low = v3(Infinity, Infinity, Infinity), high = v3(-Infinity, -Infinity, -Infinity);
    for (const s of list) {
      const g = this.step(s, dt), d = len(sub(s.pos, eye)); if (d > FAR || (s.pose.down ?? 0) > 24) continue; const tail = d < NEAR ? '' : '_far'; low = v3(Math.min(low.x, s.pos.x), Math.min(low.y, s.pos.y), Math.min(low.z, s.pos.z)); high = v3(Math.max(high.x, s.pos.x), Math.max(high.y, s.pos.y), Math.max(high.z, s.pos.z));
      for (const [name, f] of pose(s, g, this.time)) { const c = this.crowds.get(name + tail); if (!c || c.count >= this.room) continue; write(c.matrices, c.count, f); const t = name === 'Rifle' ? [1, 1, 1] : TINT[s.team]; c.colours.set([t[0], t[1], t[2], 1], c.count * 4); c.count++; }
    }
    for (const [id, g] of this.gaits) if (this.time - g.seen > 1) this.gaits.delete(id);
    const min = new Vector3(low.x - 2, low.y - 1, low.z - 2), max = new Vector3(high.x + 2, high.y + 2.5, high.z + 2);
    for (const c of this.crowds.values()) { c.mesh.isVisible = c.count > 0; if (!c.count) continue; c.mesh.thinInstanceCount = c.count; c.mesh.thinInstanceBufferUpdated('matrix'); c.mesh.thinInstanceBufferUpdated('color'); c.mesh.getBoundingInfo().reConstruct(min, max, Matrix.IdentityReadOnly); }
  }
  /** Keep up with how somebody moves. */
  private step(s: SoldierLook, dt: number): Gait {
    let g = this.gaits.get(s.id); if (!g) this.gaits.set(s.id, (g = { at: { ...s.pos }, speed: s.pose.speed, way: v3(0, 0, 1), phase: (s.id * 0.37) % 1, raised: 0, shot: -99, kick: 0, seen: 0 })); g.seen = this.time; if (dt <= 0) return g;
    const dx = s.pos.x - g.at.x, dz = s.pos.z - g.at.z, l = Math.hypot(dx, dz), ease = 1 - Math.exp(-dt * 9); g.at = { ...s.pos }; g.speed += (s.pose.speed - g.speed) * ease; if (l > 0.002) { const c = Math.cos(s.heading), n = Math.sin(s.heading); g.way = norm(lerp3(g.way, v3((dx * c - dz * n) / l, 0, (dx * n + dz * c) / l), ease)); }
    g.phase += dt * (0.8 + 0.125 * g.speed) * clamp(g.speed / 0.5, 0, 1); if (s.pose.firing) { g.shot = this.time; g.kick = 1; } g.kick *= Math.exp(-dt * 14);
    const want = g.speed > 4.3 ? 0 : this.time - g.shot < 3.5 || s.pose.crouch > 0.4 || Math.abs(s.pose.pitch) > 0.12 ? 1 : 0; g.raised += clamp(want - g.raised, -dt * 3, dt * 5); return g;
  }
  clear(): void { this.gaits.clear(); this.draw([], v3(), 0); }
}

/** What the player's own hands are doing. `aim` is how far the sight is at the eye, `reload` how far the reload is, 0 when there is none. */
export interface Hands { aim: number; reload: number; sprint: boolean; speed: number; air: boolean; /** How far the view has turned since the last frame, in radians. */ turnX: number; turnY: number; fired: boolean; /** Setting a charge, so the rifle is out of the way. */ busy: boolean; team: Team }
/** Everything is drawn this much bigger and further away, which looks the same and keeps it clear of the camera's near limit. */
const GROW = 5;

/** The rifle and arms in front of the camera. */
export class FirstPerson {
  private meshes = new Map<string, Mesh>(); private cloth: PBRMaterial | null = null; private scene: Scene; private sway = { x: 0, y: 0 }; private bob = 0; private kick = 0; private low = 0; private sprint = 0; private drop = 0; /** Where the muzzle is, in the world. */ muzzle = v3();
  constructor(scene: Scene) { this.scene = scene; }
  async load(): Promise<void> {
    const kit = kitOf(this.scene); await fetched(kit); if (this.scene.isDisposed || this.meshes.size) return;
    for (const n of ['Rifle', 'HandR', 'HandL', 'Forearm', 'Forearm-', 'UpperArm', 'UpperArm-']) { const m = kit.parts.get(n)!.clone(`own-${n}`, null)!; m.renderingGroupId = 1; m.applyFog = false; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.receiveShadows = false; m.setEnabled(false); this.meshes.set(n, m); }
  }
  get all(): AbstractMesh[] { return [...this.meshes.values()]; }
  /** The sleeves and gloves take the team's colour. */
  private dress(team: Team): void { if (!this.cloth) { this.cloth = kitOf(this.scene).cloth.clone('own-cloth'); for (const [n, m] of this.meshes) if (n !== 'Rifle') m.material = this.cloth; } this.cloth.albedoColor.set(...TINT[team]); }
  show(on: boolean): void { for (const m of this.meshes.values()) if (m.isEnabled(false) !== on) m.setEnabled(on); }
  update(eye: Vec3, rot: Quat, h: Hands, dt: number): void {
    if (!this.meshes.size) return; this.show(true); this.dress(h.team); const ease = (k: number) => 1 - Math.exp(-dt * k), a = smoothstep(0, 1, h.aim);
    this.sway.x += (clamp(h.turnX / Math.max(dt, 0.004), -4, 4) * 0.011 - this.sway.x) * ease(9); this.sway.y += (clamp(h.turnY / Math.max(dt, 0.004), -4, 4) * 0.009 - this.sway.y) * ease(9); this.bob += dt * (h.air ? 0 : h.speed) * 1.55; if (h.fired) this.kick = Math.min(1.5, this.kick + 1); this.kick *= Math.exp(-dt * 15);
    this.sprint += ((h.sprint ? 1 : 0) - this.sprint) * ease(10); const r = h.reload > 0 ? Math.min(1, Math.sin(Math.min(1, h.reload) * Math.PI) * 1.7) : 0; this.low += (r - this.low) * ease(14); this.drop += ((h.busy ? 1 : 0) - this.drop) * ease(8);
    const q = this.sprint, move = clamp(h.speed / 4, 0, 1.3) * (1 - a * 0.85) * (h.air ? 0.2 : 1), bx = Math.sin(this.bob) * 0.011 * move * (1 + q), by = -Math.abs(Math.cos(this.bob)) * 0.012 * move * (1 + q), view: Frame = { x: rotate(rot, v3(1, 0, 0)), y: rotate(rot, v3(0, 1, 0)), z: rotate(rot, v3(0, 0, 1)), o: v3() };
    const hip = v3(0.12, -0.2, 0.3), eyeing = v3(0, -SIGHT, 0.15), at = lerp3(hip, eyeing, a); at.x += bx - this.sway.x * (1 - a * 0.7) + q * -0.02; at.y += by + this.sway.y * (1 - a * 0.7) - q * 0.05 - this.low * 0.06 - this.drop * 0.3; at.z -= this.kick * lerp(0.03, 0.018, a) + this.low * 0.03;
    const gun = frame(view, at, lerp(-0.02, 0, a) - q * 0.85 - this.sway.x * 1.5 - this.low * 0.12, lerp(0.01, 0, a) + this.kick * lerp(0.028, 0.006, a) - q * 0.28 + this.low * 0.42 - this.drop * 0.5, this.low * 0.55 + q * 0.25 + this.sway.x * 2 * (1 - a));
    const set = (n: string, f: Frame) => { const m = this.meshes.get(n)!, k = GROW; m.freezeWorldMatrix(Matrix.FromValues(f.x.x * k, f.x.y * k, f.x.z * k, 0, f.y.x * k, f.y.y * k, f.y.z * k, 0, f.z.x * k, f.z.y * k, f.z.z * k, 0, eye.x + f.o.x * k, eye.y + f.o.y * k, eye.z + f.o.z * k, 1)); };
    set('Rifle', gun); set('HandR', gun); const fetch = h.reload > 0 ? smoothstep(0.1, 0.35, h.reload) * (1 - smoothstep(0.6, 0.85, h.reload)) : 0, left: Frame = { ...gun, o: add(gun.o, turn(gun, v3(0.01 * fetch, -0.3 * fetch, -0.2 * fetch))) }; set('HandL', left);
    for (const [m, k, wrist] of [['', 1, put(gun, WRIST_R)], ['-', -1, put(left, WRIST_L)]] as const) { const from = turn(view, v3(k * 0.2, -0.3, -0.06)), arm = bend(from, wrist, UPPER, FORE, turn(view, v3(k * 0.8, -1, 0))); set(`UpperArm${m}`, hang(from, arm.mid, turn(view, v3(0, 0.2, 1)))); set(`Forearm${m}`, hang(add(wrist, scale(norm(sub(arm.mid, wrist)), FORE)), wrist, turn(view, v3(0, 1, 0.3)))); }
    this.muzzle = add(eye, put(gun, v3(0, 0.052, 0.68)));
  }
}
