/**
 * The warships: their models, the painted flight deck, aircraft parked on it, and their close-in guns at work.
 * The deck surface comes from the same outline the wheels use. Everything of a ship hangs under one node, so it can list and sink.
 */
import '@babylonjs/loaders/glTF/2.0';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import { asset } from './assets.ts';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Material } from '@babylonjs/core/Materials/material';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import {
  ANGLE, CATAPULTS, DECK_ANGLE, DECK_HEIGHT, DECK_OUTLINE, type GameEvent, GUN, type JetSnap, SHIPS, SHIP_ARMS, type ShipKind, type ShipSite, type Vec3, WIRES, addScaled, gunAim, onShip, rng, scale, v3,
} from '@levelflight/shared';
import type { Effects } from './effects.ts';
import { type P3, solid } from './geometry.ts';
import type { JetLibrary, JetModel } from './jets.ts';
import { TEAM_COLOURS } from './palette.ts';
import { type Surfaces, grain } from './textures.ts';

const FILES: Record<ShipKind, string> = { carrier: 'ford.glb', destroyer: 'zumwalt.glb' };
/** Small parts are drawn within this many metres. */
export const RANGE: Record<string, number> = { Fine: 420, Detail: 2600, Gun: 1800, Radar: 2600 };
/** Painted numbers, one per ship in the order of `SHIPS`. */
const NUMBERS = ['14', '1014', '1015', '27', '1027', '1028'];
/** Jets chained down out of everyone's way: x, z and heading in ship axes. */
const PARKED: [number, number, number][] = [[27.5, -40, -1.45], [27.5, -28, -1.45], [27.5, -16, -1.45], [27, 34, -1.3], [26, 45.5, -1.3], [27.5, -141, -1.35], [27.5, -153, -1.35]];

interface Part { mesh: AbstractMesh; range: number }
interface Drawn { site: ShipSite; root: TransformNode; parts: Part[]; radar: TransformNode[]; guns: TransformNode[]; parked: JetModel[] }
interface Burst { ship: number; gun: number; target: number; at: Vec3; vel: Vec3; left: number; owed: number }

export class Ships {
  /** The node that carries each ship, by ship id. */
  readonly roots = new Map<number, TransformNode>();
  readonly casters: AbstractMesh[] = [];
  private drawn: Drawn[] = []; private bursts: Burst[] = []; private scene: Scene;
  private paint: PBRMaterial; private glass: PBRMaterial; private radome: PBRMaterial;

  constructor(scene: Scene, surfaces: Surfaces, sharp: number) {
    this.scene = scene;
    const mat = (name: string, rough: number, metal: number) => { const m = new PBRMaterial(name, scene); m.albedoColor = Color3.White(); m.roughness = rough; m.metallic = metal; return m; };
    this.paint = mat('shippaint', 0.62, 0.05); this.glass = mat('shipglass', 0.08, 0.1); this.radome = mat('radome', 0.45, 0);
    const g = grain(scene, surfaces, 'plate', 1.5); if (g) { const d = this.paint.detailMap; d.isEnabled = true; d.texture = g; d.diffuseBlendLevel = 0.7; d.bumpLevel = 0.8; d.roughnessBlendLevel = 0; }
    const deck = this.deckMaterial(surfaces, sharp);
    SHIPS.forEach((site, i) => {
      const root = new TransformNode(`ship-${site.id}`, scene); root.position.set(site.x, 0, site.z); root.rotation.y = site.heading; this.roots.set(site.id, root);
      const d: Drawn = { site, root, parts: [], radar: [], guns: [], parked: [] }; this.drawn.push(d); const accent = this.accent(site.team);
      if (site.kind === 'carrier') {
        const Y = DECK_HEIGHT, top: P3[][] = [], o = DECK_OUTLINE; for (let k = 0; k < o.length - 1; k++) { const [z0, l0, r0] = o[k], [z1, l1, r1] = o[k + 1]; top.push([[l0, Y, z0], [l1, Y, z1], [r1, Y, z1]], [[l0, Y, z0], [r1, Y, z1], [r0, Y, z0]]); }
        this.put(solid('deck', scene, top, ([x, , z]) => [(x + 42) / 84, (z + 168) / 336]), deck, root);
        this.sign(NUMBERS[i], root, [[-8.6, Y + 0.03, 141], [7, Y + 0.03, 141], [7, Y + 0.03, 157], [-8.6, Y + 0.03, 157]], 1);
        // On the front of the island and on its other side, for whoever comes from ahead or astern.
        this.sign(NUMBERS[i], root, [[27.6, 25.2, -77.92], [19.4, 25.2, -77.92], [19.4, 31.6, -77.92], [27.6, 31.6, -77.92]], 1.25);
        this.band(accent, root, 12.75, 22.15, 1.22, v3(23.5, 32.1, -89), 1);
      } else {
        const a: P3 = [4.6, 3.6, 62], b: P3 = [2.82, 3.6, 73], c: P3 = [1.95, 6.8, 73], e: P3 = [3.65, 6.8, 62], flip = (p: P3): P3 => [-p[0], p[1], p[2]];
        this.sign(NUMBERS[i], root, [a, b, c, e], 2.6, 0.06); this.sign(NUMBERS[i], root, [flip(b), flip(a), flip(e), flip(c)], 2.6, 0.06);
        this.band(accent, root, 15.1, 18.7, 0.2, v3(0, 15.9, -43.2), 0.7);
      }
    });
  }
  private put(m: Mesh, mat: PBRMaterial, parent: TransformNode): Mesh { m.material = mat; m.parent = parent; m.isPickable = false; m.receiveShadows = true; this.casters.push(m); return m; }
  private accents = new Map<number, PBRMaterial>();
  private accent(team: 0 | 1): PBRMaterial {
    let m = this.accents.get(team); if (m) return m; m = new PBRMaterial(`shipteam${team}`, this.scene); m.albedoColor = new Color3(...TEAM_COLOURS[team]); m.roughness = 0.6; m.metallic = 0; m.backFaceCulling = false; m.twoSidedLighting = true; this.accents.set(team, m); return m;
  }
  /** A stripe in the team's colour round a block whose corners are cut off. */
  private band(mat: PBRMaterial, root: TransformNode, w: number, l: number, cut: number, at: Vec3, h: number): void {
    const x = w / 2, z = l / 2, o = [[-x, -z + cut], [-x, z - cut], [-x + cut, z], [x - cut, z], [x, z - cut], [x, -z + cut], [x - cut, -z], [-x + cut, -z]].map(([a, b]) => [a + at.x, b + at.z]);
    this.put(solid('band', this.scene, o.flatMap(([a, b], i) => { const [c, d] = o[(i + 1) % 8]; return [[[a, at.y, b], [c, at.y, d], [c, at.y + h, d]], [[a, at.y, b], [c, at.y + h, d], [a, at.y + h, b]]] as P3[][]; })), mat, root);
  }
  /** Painted figures on a four-cornered patch: left bottom, right bottom, right top, left top as the reader sees it. `out` lifts it off the surface. */
  private sign(text: string, root: TransformNode, c: P3[], aspect: number, out = 0): void {
    const h = 256, w = Math.round(h * aspect), t = new DynamicTexture(`sign${text}`, { width: w, height: h }, this.scene, true), x = t.getContext() as unknown as CanvasRenderingContext2D;
    x.clearRect(0, 0, w, h); x.fillStyle = '#e4e4de'; x.strokeStyle = '#1b1e20'; x.lineWidth = 10; x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; let size = 270; do { size -= 6; x.font = `700 ${size}px "Big Shoulders Stencil", sans-serif`; } while (x.measureText(text).width > w * 0.94);
    x.strokeText(text, w / 2, h * 0.53); x.fillText(text, w / 2, h * 0.53); t.hasAlpha = true; t.update(true); t.anisotropicFilteringLevel = 8;
    const m = new PBRMaterial(`sign${text}`, this.scene); m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = 0.4; m.roughness = 0.75; m.metallic = 0; m.backFaceCulling = false; m.twoSidedLighting = true; m.zOffset = -2;
    const side = Math.sign(c[0][0] + c[1][0]) || 1, q = c.map(([a, b, d]) => [a + out * side, b, d] as P3), uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]], at = [0, 1, 2, 0, 2, 3]; let i = 0;
    const s = solid('sign', this.scene, [[q[0], q[1], q[2]], [q[0], q[2], q[3]]], () => uv[at[i++]]); s.material = m; s.parent = root; s.isPickable = false; s.receiveShadows = true;
  }

  /** The pieces of a model file, unseen, ready to be copied. Null without the file. */
  async parts(file: string): Promise<{ m: Mesh; name: string; moving: boolean; pivot: Vector3 }[] | null> {
    const box = await LoadAssetContainerAsync(asset(`models/${file}`), this.scene).catch((e) => { if (!this.scene.isDisposed) console.warn(`Could not load ${file}`, e); return null; }); if (!box) return null; if (this.scene.isDisposed) { box.dispose(); return null; }
    const masters = box.meshes.filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0).map((m) => {
      const name = m.name.replace(/_primitive\d+$/, ''), look = m.material?.name; m.computeWorldMatrix(true); const holder = m.name === name ? m : (m.parent as TransformNode); holder.computeWorldMatrix(true);
      const pivot = holder.getAbsolutePosition().clone(), world = m.getWorldMatrix().clone(); m.parent = null; m.rotationQuaternion = null; m.position.setAll(0); m.rotation.setAll(0); m.scaling.setAll(1); m.bakeTransformIntoVertices(world);
      // Colours with four parts make Babylon treat a mesh as see-through, which stops it hiding what is behind.
      m.hasVertexAlpha = false;
      // The file's triangles turn the other way from Babylon's own.
      m.setIndices([...m.getIndices()!].reverse()); m.sideOrientation = Material.CounterClockWiseSideOrientation;
      const p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, uv: number[] = [], tile = 14;
      for (let i = 0; i < p.length; i += 3) { const x = Math.abs(n[i]), y = Math.abs(n[i + 1]), z = Math.abs(n[i + 2]); if (y > x && y > z) uv.push(p[i] / tile, p[i + 2] / tile); else if (x > z) uv.push(p[i + 2] / tile, p[i + 1] / tile); else uv.push(p[i] / tile, p[i + 1] / tile); }
      m.setVerticesData('uv', uv);
      const moving = /^(Gun_|Radar|Prop)/.test(name); if (moving) { for (let i = 0; i < p.length; i += 3) { p[i] -= pivot.x; p[i + 1] -= pivot.y; p[i + 2] -= pivot.z; } m.setVerticesData('position', p); }
      m.material = look === 'Glass' ? this.glass : look === 'Radome' ? this.radome : this.paint; m.isPickable = false; m.receiveShadows = true;
      return { m, name, moving, pivot };
    });
    for (const { m } of masters) { m.isVisible = false; this.scene.addMesh(m); }
    return masters;
  }
  /** Bring in the model of one kind. Without the file, the decks are still there to fly from. Returns what casts shadows. */
  async load(kind: ShipKind): Promise<AbstractMesh[]> {
      const casters: AbstractMesh[] = [], masters = await this.parts(FILES[kind]); if (!masters) return casters;
      for (const d of this.drawn) if (d.site.kind === kind) {
        const nodes = new Map<string, TransformNode>();
        for (const { m, name, moving, pivot } of masters) {
          let parent = d.root;
          if (moving) { parent = nodes.get(name) ?? new TransformNode(name, this.scene); if (!nodes.has(name)) { nodes.set(name, parent); parent.parent = d.root; parent.position.copyFrom(pivot); if (name === 'Radar') d.radar.push(parent); else d.guns[+name.slice(4)] = parent; } }
          const c = m.createInstance(name); c.parent = parent; c.isPickable = false; d.parts.push({ mesh: c, range: RANGE[name.replace(/_\d+$/, '')] ?? Infinity }); if (name !== 'Fine') casters.push(c);
        }
        d.guns.forEach((g, i) => { g.rotation.y = SHIP_ARMS[kind].guns[i].facing; });
      }
      return casters;
  }
  private parkedOf = 0;
  /** Park jets on the carriers, or replace them once better models have arrived. Null when nothing changed. */
  park(library: JetLibrary): { gone: AbstractMesh[]; casters: AbstractMesh[] } | null {
    const of = library.detail('flanker') + library.detail('raptor') + library.detail('falcon'); if (of === this.parkedOf) return null; this.parkedOf = of; const gone: AbstractMesh[] = [], casters: AbstractMesh[] = [];
    for (const d of this.drawn) { for (const j of d.parked) { gone.push(...j.meshes); j.dispose(); } d.parked = []; }
    for (const d of this.drawn) if (d.site.kind === 'carrier') for (const [i, [x, z, turn]] of PARKED.entries()) {
      const type = d.site.team ? 'flanker' : i % 3 === 1 ? 'raptor' : 'falcon', j = library.create(type, d.site.team, false, '', false, true); j.root.parent = d.root; j.root.position.set(x, DECK_HEIGHT + 1.98, z); j.root.rotationQuaternion!.set(0, Math.sin(turn / 2), 0, Math.cos(turn / 2)); d.parked.push(j); casters.push(...j.meshes);
    }
    return { gone, casters };
  }

  /** Something the match reports: a burst from a gun, or a missile leaving its hatch. */
  event(e: GameEvent, effects: Effects): void {
    if (e.t === 'shipGun') this.bursts.push({ ship: e.ship, gun: e.gun, target: e.target, at: { ...e.at }, vel: { ...e.vel }, left: e.time, owed: 0 });
    else if (e.t === 'shipLaunch') effects.shipLaunch(e.pos);
  }
  update(dt: number, eye: Vec3, jets: JetSnap[], effects: Effects): void {
    for (const d of this.drawn) {
      const far = Math.hypot(d.site.x - eye.x, d.site.z - eye.z, eye.y) - (d.site.kind === 'carrier' ? 160 : 90); for (const p of d.parts) if (p.range < Infinity && p.mesh.isEnabled(false) !== far < p.range) p.mesh.setEnabled(far < p.range);
      for (const r of d.radar) r.rotation.y += dt * 1.6;
      d.parked.forEach((j) => { const on = far < 3000; if (j.root.isEnabled(false) !== on) j.root.setEnabled(on); if (on) j.update(Math.max(90, far), { pitch: 0, roll: 0, yaw: 0, engine: 0, gear: 1, hook: false, vtol: 0 }); });
    }
    for (const b of this.bursts) {
      const d = this.drawn.find((o) => o.site.id === b.ship), mount = d && SHIP_ARMS[d.site.kind].guns[b.gun]; b.left -= dt; if (!d || !mount || !d.root.isEnabled()) { b.left = 0; continue; }
      const j = jets.find((o) => o.id === b.target && o.alive); if (j) { b.at = { ...j.pos }; b.vel = { ...j.vel }; } else addScaled(b.at, b.vel, dt);
      const from = onShip(d.site, v3(mount.x, mount.y + d.root.position.y, mount.z)), aim = gunAim(from, b.at, b.vel, GUN.speed), turret = d.guns[b.gun], yaw = Math.atan2(aim.x, aim.z) - d.site.heading;
      if (turret) { const turn = Math.atan2(Math.sin(yaw - turret.rotation.y), Math.cos(yaw - turret.rotation.y)); turret.rotation.y += turn * (1 - Math.exp(-dt * 16)); turret.rotation.x = -Math.asin(aim.y) * 0.55; }
      b.owed += dt * 36; while (b.owed >= 1) { b.owed--; effects.shipTracer(addScaled({ ...from }, aim, 3.4), scale(aim, GUN.speed)); }
    }
    this.bursts = this.bursts.filter((b) => b.left > 0);
  }
  /** Guns that are firing now, for the sound. */
  firing(): Vec3[] { return this.bursts.flatMap((b) => { const s = SHIPS.find((o) => o.id === b.ship); return s ? [onShip(s, SHIP_ARMS[s.kind].guns[b.gun])] : []; }); }
  clear(): void { this.bursts = []; }

  private deckMaterial(surfaces: Surfaces, sharp: number): PBRMaterial {
    const cap = this.scene.getEngine().getCaps().maxTextureSize, H = Math.min(cap, sharp > 4 ? 8192 : sharp > 2 ? 6144 : 4096), W = H / 4;
    const t = new DynamicTexture('deck', { width: W, height: H }, this.scene, true); paintDeck(t.getContext() as unknown as CanvasRenderingContext2D, W, H); t.update(true); t.anisotropicFilteringLevel = 16; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    const m = new PBRMaterial('deck', this.scene); m.albedoTexture = t; m.metallic = 0; m.roughness = 0.88; m.backFaceCulling = false; m.twoSidedLighting = true;
    const g = grain(this.scene, surfaces, 'asphalt'); if (g) { g.uScale = 84 / 5; g.vScale = 336 / 5; m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.5; m.detailMap.bumpLevel = 0.8; m.detailMap.roughnessBlendLevel = 0; }
    return m;
  }
}

/** Flight deck paint and wear, after overhead photos of the real ship. The canvas covers 84 by 336 m with the bow at the top. */
function paintDeck(c: CanvasRenderingContext2D, W: number, H: number): void {
  const r = rng(3), WHITE = '#d9d8d0', YELLOW = '#d9a02a', RED = '#b04a38';
  c.fillStyle = '#4a4e52'; c.fillRect(0, 0, W, H);
  c.setTransform(W / 84, 0, 0, -H / 336, W / 2, H / 2); // From here on in metres, x to starboard and y to the bow
  const line = (x0: number, z0: number, x1: number, z1: number, w: number, col: string, dash: number[] = []) => { c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); c.moveTo(x0, z0); c.lineTo(x1, z1); c.stroke(); c.setLineDash([]); };
  const rect = (x: number, z: number, w: number, l: number, col: string) => { c.fillStyle = col; c.fillRect(x - w / 2, z - l / 2, w, l); };
  // Patches where the coating was renewed, stains and tyre marks.
  for (let i = 0; i < 420; i++) { c.fillStyle = `rgba(${r() < 0.6 ? '22,24,26' : '122,126,128'},${0.02 + r() * 0.07})`; c.fillRect(-42 + r() * 84, -168 + r() * 336, 1 + r() * 9, 1.5 + r() * 16); }
  for (let i = 0; i < 1500; i++) { c.fillStyle = `rgba(16,17,18,${r() * 0.13})`; c.beginPath(); c.ellipse(-42 + r() * 84, -168 + r() * 336, 0.1 + r() * 0.7, 0.2 + r() * 1.8, r() * 3, 0, 7); c.fill(); }
  for (let x = -40; x < 38; x += 12) line(x, -168, x, 168, 0.05, 'rgba(20,22,24,0.35)'); for (let z = -165; z < 168; z += 9) line(-42, z, 42, z, 0.05, 'rgba(20,22,24,0.35)');
  // Tie-down points.
  c.fillStyle = 'rgba(14,15,16,0.55)'; for (let x = -40; x < 36; x += 1.9) for (let z = -163; z < 166; z += 1.9) c.fillRect(x - 0.09, z - 0.09, 0.18, 0.18);

  // --- The angled deck, in its own axes: x across, z along from the stern end.
  const L = Math.hypot(ANGLE.to.x - ANGLE.from.x, ANGLE.to.z - ANGLE.from.z); c.save(); c.translate(ANGLE.from.x, ANGLE.from.z); c.rotate(-DECK_ANGLE);
  const glow = c.createLinearGradient(0, 30, 0, L); glow.addColorStop(0, 'rgba(14,15,17,0)'); glow.addColorStop(0.18, 'rgba(14,15,17,0.42)'); glow.addColorStop(0.55, 'rgba(14,15,17,0.22)'); glow.addColorStop(1, 'rgba(14,15,17,0.05)'); c.fillStyle = glow; c.fillRect(-6.5, 30, 13, L - 30);
  for (let i = 0; i < 90; i++) { const x = (r() < 0.5 ? -1.5 : 1.5) + (r() - 0.5) * 5, z = 44 + r() * 30; line(x, z, x + (r() - 0.5) * 3, z + 25 + r() * 80, 0.12 + r() * 0.3, `rgba(10,11,12,${0.08 + r() * 0.12})`); }
  for (const s of [-1, 1]) {
    line(s * 8.4, 0, s * 8.4, L + 4, 0.85, WHITE); line(s * 10.9, 4, s * 10.9, L - 4, 0.3, WHITE); for (let z = 20; z < L; z += 22) rect(s * 9.65, z, 2.4, 2.8, WHITE);
  }
  for (let z = 2, i = 0; z < L + 8; z += 13.5, i++) line(0, z, 0, z + 13, 0.75, i % 2 ? YELLOW : WHITE);
  for (const w of WIRES) { line(-ANGLE.halfWidth, w, ANGLE.halfWidth, w, 1.1, 'rgba(12,13,14,0.4)'); for (const s of [-1, 1]) rect(s * (ANGLE.halfWidth + 0.6), w, 1.6, 1.5, '#2b2e30'); }
  c.restore(); c.fillStyle = WHITE; c.fillRect(-14.4, -164, 34.8, 3.4); for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(30,32,34,0.35)'; c.fillRect(-14 + r() * 33, -164, 0.5 + r() * 2, 3.4); }

  // --- Catapults, each along its own line.
  for (const k of CATAPULTS) {
    c.save(); c.translate(k.x, k.z); c.rotate(-k.turn);
    rect(0, 48, 5.2, 108, 'rgba(18,19,21,0.28)'); rect(0, 50, 2.1, 106, '#7b7d7a'); for (let z = -2; z < 103; z += 1.7) line(-1.9, z, 1.9, z, 0.16, 'rgba(196,196,188,0.55)'); rect(0, 50, 0.85, 106, '#a9aaa4'); rect(0, 50, 0.16, 106, '#0d0e0f');
    rect(0, -19.8, 11.6, 5.4, '#8d7a5c'); for (let i = 0; i < 24; i++) rect(-5 + r() * 10, -20 + (r() - 0.5) * 4, 0.5 + r() * 2, 0.4 + r(), 'rgba(40,32,24,0.25)'); line(-6, -17, 6, -17, 0.25, RED); line(-6, -22.7, 6, -22.7, 0.25, RED);
    const soot = c.createLinearGradient(0, -48, 0, -20); soot.addColorStop(0, 'rgba(12,12,13,0)'); soot.addColorStop(1, 'rgba(12,12,13,0.35)'); c.fillStyle = soot; c.fillRect(-4, -48, 8, 25);
    c.restore();
  }
  for (const x of [2.6, 7.6]) line(x, 62, x + (x > 5 ? -4 : -3), 146, 0.14, 'rgba(217,216,208,0.7)', [1.6, 1.6]);

  // --- Lifts, weapon lifts, foul line, helicopter spots.
  const lift = (x0: number, x1: number, z0: number, z1: number) => { c.fillStyle = 'rgba(28,30,32,0.35)'; c.fillRect(x0, z0, x1 - x0, z1 - z0); c.strokeStyle = '#17191a'; c.lineWidth = 0.22; c.strokeRect(x0, z0, x1 - x0, z1 - z0); c.strokeStyle = RED; c.lineWidth = 0.32; c.setLineDash([1.3, 0.7]); c.strokeRect(x0 - 0.8, z0 - 0.8, x1 - x0 + 1.6, z1 - z0 + 1.6); c.setLineDash([]); };
  lift(20.4, 35, 0, 25); lift(20.4, 35, -75, -49); lift(-39, -20.4, -117, -93);
  for (const [x, z] of [[17.5, -44], [17.5, -8], [15.5, 31], [31, -120]]) { c.strokeStyle = WHITE; c.lineWidth = 0.22; c.strokeRect(x - 1.5, z - 3.4, 3, 6.8); line(x, z - 3.4, x, z + 3.4, 0.2, WHITE); }
  line(12.2, -160, 12.2, -108, 0.3, RED, [2.4, 1.2]); line(12.2, -108, 14, -74, 0.3, RED, [2.4, 1.2]); line(14, -74, 14, 30, 0.3, RED, [2.4, 1.2]);
  c.lineWidth = 0.28; c.strokeStyle = 'rgba(217,216,208,0.65)'; for (const [x, z] of [[-26.5, -122], [5.5, 92], [5, 122], [-29, 22]]) { c.beginPath(); c.arc(x, z, 4.4, 0, 6.3); c.stroke(); rect(x, z, 0.5, 2, 'rgba(217,216,208,0.65)'); rect(x, z, 2, 0.5, 'rgba(217,216,208,0.65)'); }
  // Grime along the island's foot and a pale line round the edge.
  const foot = c.createRadialGradient(23.5, -90, 9, 23.5, -90, 24); foot.addColorStop(0, 'rgba(8,9,10,0.5)'); foot.addColorStop(1, 'rgba(8,9,10,0)'); c.fillStyle = foot; c.fillRect(0, -116, 42, 52);
  c.strokeStyle = 'rgba(205,204,196,0.75)'; c.lineWidth = 0.35; c.beginPath(); DECK_OUTLINE.forEach(([z, l], i) => (i ? c.lineTo(l + 0.6, z) : c.moveTo(l + 0.6, z))); [...DECK_OUTLINE].reverse().forEach(([z, , e]) => c.lineTo(e - 0.6, z)); c.closePath(); c.stroke();
  c.setTransform(1, 0, 0, 1, 0, 0);
}
