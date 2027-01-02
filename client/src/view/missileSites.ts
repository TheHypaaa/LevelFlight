/** The missile sites of carrier battle: the launcher with its missile, the bunker, pads and flag, and the soldiers who fight over them. */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { SITE, SITE_BOXES, SITE_PADS, SITE_PLACES, SITE_POSTS, type SitePlace, type MissileSiteSnap, type Team, type Vec3, add, rng, scale, smoothstep, v3 } from '@levelflight/shared';
import { Kit, type Skin } from './basekit.ts';
import type { Bases } from './bases.ts';
import type { Effects } from './effects.ts';
import type { P3 } from './geometry.ts';
import { Soldiers } from './soldiers.ts';

const OLIVE: P3 = [0.13, 0.15, 0.075], DRAB: P3 = [0.2, 0.2, 0.12], TYRE: P3 = [0.018, 0.018, 0.02], STEEL: P3 = [0.27, 0.28, 0.29], DARK: P3 = [0.035, 0.038, 0.04], WHITE: P3 = [0.74, 0.74, 0.7], PALE: P3 = [0.92, 0.9, 0.84], STONE: P3 = [0.72, 0.7, 0.63], GLASS: P3 = [0.02, 0.03, 0.04], NET: P3 = [0.17, 0.19, 0.09];
/** Metres across of the painted ground. */
const FLOOR = 230;
/** Length of the missile, and where the arm that raises it turns, from the middle of the launcher. */
const LONG = 11.4, HINGE = { y: 1.75, z: -6.6 };
/** Seconds before a launch at which the arm starts to rise, and at which it is up. After a launch it takes `down` seconds to come back. */
const ARM = { start: 15, up: 5, down: 9 };

/** The missile, along z with its middle at the origin. Also flown on its own. */
function rocket(k: Kit): void {
  const r = 0.52, tail = -LONG / 2, body: P3 = [0.36, 0.38, 0.28];
  k.rod('paint', [0, 0, tail + 0.3], [0, 0, 2.1], r, r, body, 20, false); k.rod('paint', [0, 0, 2.1], [0, 0, 3.1], r, r * 0.8, body, 20, false); k.rod('paint', [0, 0, 3.1], [0, 0, 4.9], r * 0.8, r * 0.38, WHITE, 20, false); k.rod('paint', [0, 0, 4.9], [0, 0, LONG / 2], r * 0.38, 0.03, DARK, 20);
  k.rod('paint', [0, 0, tail], [0, 0, tail + 0.3], r * 0.72, r, DARK, 20); for (const z of [-2.6, 1.9]) k.rod('paint', [0, 0, z], [0, 0, z + 0.22], r * 1.015, r * 1.015, [0.6, 0.09, 0.05], 20, false);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a), y = Math.sin(a), n: P3 = [-y, x, 0], at = (q: number, z: number, s: number): P3 => [x * q - y * s, y * q + x * s, z]; for (const s of [-0.03, 0.03]) k.quad('paint', at(r, tail + 0.1, s), at(r, tail + 1.7, s), at(r + 0.62, tail + 0.75, s), at(r + 0.62, tail + 0.1, s), s > 0 ? n : n.map((v) => -v) as P3, DRAB); }
}
/** Eight wheels, a cab on either side of the missile's nose, and jacks that carry the weight when it fires. */
function truck(k: Kit): void {
  k.box('paint', 0, 1.05, 0, 1.7, 0.55, 14.6, DARK); for (const z of [5.2, 3.4, -2.2, -4]) for (const s of [-1, 1]) { k.rod('paint', [s * 1.08, 0.8, z], [s * 1.6, 0.8, z], 0.8, 0.8, TYRE, 16); k.rod('paint', [s * 1.6, 0.8, z], [s * 1.64, 0.8, z], 0.4, 0.34, DRAB, 10); }
  for (const s of [-1, 1]) {
    k.box('paint', s * 1.12, 1.35, 6.15, 0.95, 1.15, 2.3, OLIVE); k.box('paint', s * 1.12, 2.5, 6, 0.95, 0.85, 1.9, OLIVE, [0.86, 0.76]); k.box('paint', s * 1.12, 2.6, 6.78, 0.76, 0.56, 0.2, GLASS, [0.9, 1]); k.box('paint', s * 1.58, 2.6, 6, 0.05, 0.5, 1.1, GLASS, [1, 0.8]); k.box('paint', s * 1.15, 1.6, 7.3, 0.34, 0.26, 0.06, PALE);
    k.box('paint', s * 1.25, 1.5, 0.3, 0.75, 1, 8.4, OLIVE); for (let i = 0; i < 5; i++) k.box('paint', s * 1.64, 1.65, -3 + i * 1.65, 0.04, 0.7, 1.3, DRAB); k.box('paint', s * 1.25, 1.5, -4.9, 0.75, 0.7, 1.6, DRAB);
    for (const z of [1.4, -6.4]) { k.box('paint', s * 1.9, 1.2, z, 0.9, 0.26, 0.36, OLIVE); k.rod('paint', [s * 2.2, 0.1, z], [s * 2.2, 1.35, z], 0.14, 0.14, STEEL, 8); k.rod('paint', [s * 2.2, 0, z], [s * 2.2, 0.12, z], 0.5, 0.42, STEEL, 12); }
  }
  k.box('paint', 0, 0.02, -8.4, 2.6, 0.14, 2.6, STEEL); k.box('paint', 0, 1.3, -7.2, 1.3, 0.3, 0.9, STEEL); k.box('team', 0, 1.18, 7.32, 1.1, 0.16, 0.05, [1, 1, 1]);
}
/** The arm under the missile, from its hinge forward along z. */
function arm(k: Kit): void {
  for (const s of [-1, 1]) k.box('paint', s * 0.46, -0.14, 5.2, 0.16, 0.3, 10.6, OLIVE); for (let i = 0; i < 9; i++) k.box('paint', 0, -0.1, 0.4 + i * 1.2, 0.84, 0.18, 0.16, DRAB);
  for (const z of [2.2, 7.6]) for (const s of [-1, 1]) { k.box('paint', s * 0.66, -0.1, z, 0.14, 0.95, 0.5, DRAB); k.box('paint', s * 0.56, 0.75, z, 0.3, 0.14, 0.5, DRAB); } k.box('paint', 0, -0.35, -0.5, 1.5, 0.4, 0.8, STEEL);
}
/** All that stands still and belongs to nobody in particular. */
function grounds(k: Kit): void {
  const { launcher: L, bunker: B, van: V } = SITE_BOXES, r = rng(31), crate = (x: number, z: number, a: number, col: P3) => k.place(x, 0, z, a, () => { k.box('paint', 0, 0, 0, 1.7, 0.8, 0.95, col); k.box('paint', 0, 0.8, 0, 1.76, 0.08, 1, DARK); });
  k.box('concrete', L.x, 0, L.z - 1, 12, 0.12, 24, STONE);
  // The bunker, half under earth, with its door toward the pads.
  k.box('concrete', B.x, 0, B.z, B.w + 8, 2.2, B.l + 7, [0.34, 0.36, 0.2], [0.72, 0.7]); k.box('concrete', B.x, 0, B.z, B.w, 3.9, B.l, PALE, [0.94, 0.92]); k.box('concrete', B.x, 3.9, B.z, B.w + 0.6, 0.5, B.l + 0.6, STONE); k.box('paint', B.x, 2.6, B.z - B.l / 2 - 0.02, 9, 0.5, 0.3, GLASS);
  k.box('concrete', B.x + 3, 0, B.z - B.l / 2 - 2, 4.4, 2.9, 4.4, PALE); k.box('paint', B.x + 3, 0, B.z - B.l / 2 - 4.25, 1.9, 2.2, 0.2, OLIVE); k.rod('paint', [B.x - 4, 4.3, B.z + 2], [B.x - 4, 13, B.z + 2], 0.1, 0.04, STEEL, 6); for (const y of [9, 11]) k.rod('paint', [B.x - 5.2, y, B.z + 2], [B.x - 2.8, y, B.z + 2], 0.04, 0.04, STEEL, 4);
  // The command truck, with its dish and a mast.
  k.place(V.x, 0, V.z, 0, () => {
    k.box('paint', 0, 0.8, 0, 1, 0.3, 9, DARK); for (const z of [3.1, -1.6, -3]) for (const s of [-1, 1]) { k.rod('paint', [s * 0.98, 0.62, z], [s * 1.32, 0.62, z], 0.62, 0.62, TYRE, 14); k.rod('paint', [s * 1.32, 0.62, z], [s * 1.35, 0.62, z], 0.3, 0.26, DRAB, 10); }
    k.box('paint', 0, 0.9, 3.5, 2.5, 1.15, 1.9, OLIVE); k.box('paint', 0, 2.05, 3.4, 2.5, 0.95, 1.7, OLIVE, [0.92, 0.78]); k.box('paint', 0, 2.14, 4.16, 2.1, 0.66, 0.16, GLASS, [0.95, 1]); k.box('paint', 0, 1.1, -1.4, 2.7, 2.5, 6.2, OLIVE, [0.97, 0.99]); k.box('paint', 1.38, 1.4, -2, 0.06, 1.9, 0.95, DRAB); k.box('paint', -1.38, 2.3, -1, 0.06, 0.6, 1.4, DARK); k.box('paint', 0, 3.6, 0.9, 1.4, 0.4, 1.2, DRAB);
    k.rod('paint', [0, 3.6, -2.6], [0, 5, -2.6], 0.12, 0.1, STEEL, 8); k.rod('paint', [0, 5, -2.5], [0, 5.5, -1.9], 0.14, 1.25, WHITE, 20); k.rod('paint', [0, 5.2, -2.2], [0, 6, -1.3], 0.04, 0.04, STEEL, 5);
  });
  for (const [i, p] of SITE_POSTS.entries()) k.place(p.x, 0, p.z, p.turn, () => k.sandbags(2.5, 1.2, 2.7, 11 + i));
  for (const [x, z, a] of [[-13, 42, 0.2], [-13.5, 40, 0.1], [-12, 44, 1.2], [36, 20, 0.5], [34, 21, 0.3], [-62, 22, 1.1]]) crate(x, z, a, r() < 0.5 ? OLIVE : DRAB);
  for (let i = 0; i < 9; i++) k.rod('paint', [56 + (i % 3) * 0.75, 0, 12 + Math.floor(i / 3) * 0.75], [56 + (i % 3) * 0.75, 0.95, 12 + Math.floor(i / 3) * 0.75], 0.32, 0.32, i % 4 ? [0.3, 0.07, 0.04] : OLIVE, 12);
  // Camouflage net over the fuel and the stores.
  const net = (i: number, j: number): P3 => [50 + i * 4, 3.1 + Math.sin(i * 1.7 + j) * 0.3 - (i === 0 || i === 4 || j === 0 || j === 3 ? 1 : 0), 6 + j * 4]; for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const c = NET.map((v) => v * (0.75 + r() * 0.6)) as P3; k.tri('paint', net(i, j), net(i + 1, j), net(i + 1, j + 1), [0, 1, 0], c); k.tri('paint', net(i, j), net(i + 1, j + 1), net(i, j + 1), [0, 1, 0], c.map((v) => v * 1.15) as P3); } for (const i of [0, 2, 4]) for (const j of [0, 3]) { const p = net(i, j); k.rod('paint', [p[0], 0, p[2]], p, 0.05, 0.05, STEEL, 5); }
  // Fence with a gate behind the pads, and lights.
  const E = 88, post = (x: number, z: number) => k.rod('paint', [x, 0, z], [x, 2.5, z], 0.06, 0.06, STEEL, 5, false), n = 44; for (let i = 0; i < n; i++) { if (i === 21 || i === 22) continue; const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; post(Math.sin(a) * E, Math.cos(a) * E); if (i !== 20) for (const y of [0.5, 1.3, 2.4]) k.rod('paint', [Math.sin(a) * E, y, Math.cos(a) * E], [Math.sin(b) * E, y, Math.cos(b) * E], 0.03, 0.03, STEEL, 3, false); }
  for (const [x, z] of [[-66, -52], [66, -52], [70, 48], [-72, 50]]) { k.rod('paint', [x, 0, z], [x, 12, z], 0.2, 0.11, STEEL, 8); k.box('paint', x, 12, z, 2.2, 0.45, 0.55, PALE); }
  k.rod('paint', [FLAG.x, 0, FLAG.z], [FLAG.x, 17, FLAG.z], 0.14, 0.08, WHITE, 8); k.rod('concrete', [FLAG.x, 0, FLAG.z], [FLAG.x, 0.5, FLAG.z], 1, 0.9, STONE, 14);
}
/** Whose place it is shows on a flag and on marks around the pads. */
const FLAG = { x: 0, z: 8 };
function colours(k: Kit): void {
  const at = (i: number, j: number): P3 => [FLAG.x + 0.1 + i * 0.95, 16.6 - j * 1.15 - i * 0.09, FLAG.z + Math.sin(i * 1.25) * 0.3 * Math.min(1, i / 2)]; for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const q = Math.cos(i * 1.25) * 0.35, n: P3 = [-q, 0, 1]; k.quad('team', at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), n, [1, 1, 1]); }
  for (const p of SITE_PADS) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.place(p.x + Math.sin(a) * 15.5, 0, p.z + Math.cos(a) * 15.5, a, () => k.box('team', 0, 0, 0, 1.5, 0.34, 0.5, [1, 1, 1], [0.8, 0.5])); }
  k.box('team', SITE_BOXES.bunker.x, 4.42, SITE_BOXES.bunker.z, 6, 0.05, 6, [1, 1, 1]); k.box('team', SITE_BOXES.van.x, 3.62, SITE_BOXES.van.z - 0.2, 1.6, 0.05, 1.4, [1, 1, 1]);
}

interface Drawn { place: SitePlace; root: TransformNode; arm: TransformNode; missile: TransformNode; /** In the colours of nobody, blue and red. */ marks: TransformNode[]; raised: number; /** Seconds since the last launch. */ fired: number }

export class MissileSites {
  readonly casters: AbstractMesh[] = [];
  private scene: Scene; private drawn: Drawn[] = []; private shown = false; private plain: PBRMaterial; private flying!: { skin: Skin; mesh: Mesh }[]; private troops: Soldiers; private now: MissileSiteSnap[] = []; private shots = new Map<string, number>();

  constructor(scene: Scene, bases: Bases) {
    this.scene = scene; this.troops = new Soldiers(scene, SITE_PLACES.length * SITE.most * 2); this.plain = bases.skin('paint', 0).clone('siteplain'); this.plain.albedoColor = new Color3(0.72, 0.72, 0.68);
    const build = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k; }, put = (f: (k: Kit) => void, name: string, parent: TransformNode, owner: number) => { for (const { skin, mesh } of build(f).meshes(name, scene)) { mesh.material = skin === 'team' ? (owner < 0 ? this.plain : bases.skin('team', owner as Team)) : bases.skin(skin, 0); mesh.parent = parent; mesh.isPickable = false; mesh.receiveShadows = true; this.casters.push(mesh); } };
    const floor = SITE_PLACES.length ? this.floor() : null;
    for (const place of SITE_PLACES) {
      const node = (name: string, parent: TransformNode | null) => { const n = new TransformNode(name, scene); n.parent = parent; return n; }, root = node(`site-${place.index}`, null); root.position.set(place.pos.x, place.pos.y, place.pos.z); root.rotation.y = place.heading;
      const slab = CreateGround('sitefloor', { width: FLOOR, height: FLOOR, subdivisions: 1 }, scene); slab.material = floor; slab.parent = root; slab.position.y = 0.1; slab.isPickable = false; slab.receiveShadows = true;
      put(grounds, 'site', root, -1); const lorry = node('launcher', root); lorry.position.set(SITE_BOXES.launcher.x, 0.12, SITE_BOXES.launcher.z); put(truck, 'launcher', lorry, -1);
      const lift = node('arm', lorry); lift.position.set(0, HINGE.y, HINGE.z); put(arm, 'arm', lift, -1); const missile = node('missile', lift); missile.position.set(0, 0.7, LONG / 2); put(rocket, 'missile', missile, -1);
      const marks = [-1, 0, 1].map((o) => { const n = node(`marks${o}`, root); put(colours, `marks${o}`, n, o); return n; }); this.drawn.push({ place, root, arm: lift, missile, marks, raised: 0, fired: 99 }); root.setEnabled(false);
    }
    this.flying = build(rocket).meshes('ballistic', scene).map(({ skin, mesh }) => { mesh.material = bases.skin(skin, 0); mesh.isVisible = false; return { skin, mesh }; });
  }
  /** The soldiers come from a file. Gives what of them throws shadows. */
  async load(): Promise<AbstractMesh[]> { if (this.drawn.length) await this.troops.load(); return this.troops.casters; }
  /** A missile on its way, drawn larger than it is so that it can be seen from a jet. */
  fly(): AbstractMesh { const i = this.flying[0].mesh.createInstance('ballistic'); i.isPickable = false; i.scaling.setAll(1.6); return i; }

  /** Gravel, a road, the pads with their marks, and a slab under the launcher. */
  private floor(): PBRMaterial {
    const S = 2048, t = new DynamicTexture('floor-site', { width: S, height: S }, this.scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D, r = rng(41), k = S / FLOOR; c.clearRect(0, 0, S, S); c.translate(S / 2, S / 2); c.scale(k, -k); // Metres from here on, z upward
    const blob = (x: number, z: number, s: number, col: string, a: number) => { const g = c.createRadialGradient(x, z, 0, x, z, s); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.6, `rgba(${col},${a * 0.75})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - s, z - s, s * 2, s * 2); };
    for (let i = 0; i < 900; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 90; blob(Math.cos(a) * d, Math.sin(a) * d, 8 + r() * 12, r() < 0.5 ? '142,130,106' : '122,112,92', 0.2); }
    c.lineCap = c.lineJoin = 'round'; for (const [w, col] of [[9, 'rgba(118,108,90,0.55)'], [6.5, 'rgba(96,90,78,0.9)']] as [number, string][]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(0, -98); c.lineTo(0, 16); c.moveTo(0, 2); c.lineTo(-43, 10); c.lineTo(-43, 20); c.moveTo(0, 2); c.lineTo(44, 10); c.lineTo(44, 28); c.stroke(); }
    for (const p of SITE_PADS) {
      const pad = (q: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(p.x, p.z, q, 0, 7); c.fill(); }; pad(17, '#6f6b62'); pad(16.4, '#4b4d4d'); for (let i = 0; i < 160; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 15; blob(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.8 + r() * 2.4, r() < 0.5 ? '30,30,30' : '120,118,110', 0.14); }
      c.strokeStyle = '#d9d6c8'; c.lineWidth = 0.7; c.beginPath(); c.arc(p.x, p.z, 13.4, 0, 7); c.stroke(); c.lineWidth = 1.5; c.lineCap = 'butt'; c.beginPath(); for (const s of [-1, 1]) { c.moveTo(p.x + s * 3, p.z - 5); c.lineTo(p.x + s * 3, p.z + 5); } c.moveTo(p.x - 3, p.z); c.lineTo(p.x + 3, p.z); c.stroke(); c.lineCap = 'round';
    }
    for (let i = 0; i < 500; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 92; blob(Math.cos(a) * d, Math.sin(a) * d, 0.4 + r() * 1.8, r() < 0.6 ? '70,62,48' : '176,166,142', 0.24); } blob(SITE_BOXES.launcher.x, SITE_BOXES.launcher.z - 9, 9, '20,18,16', 0.7);
    t.hasAlpha = true; t.update(true); const m = new PBRMaterial('sitefloor', this.scene); m.albedoTexture = t; m.useAlphaFromAlbedoTexture = true; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; m.metallic = 0; m.roughness = 0.95; m.zOffset = -2; return m;
  }

  /** Show the sites as they are now, or none of them. */
  sync(sites: MissileSiteSnap[], dt: number, effects: Effects, eye: Vec3): void {
    const on = sites.length > 0; this.now = sites; if (on !== this.shown) { this.shown = on; for (const d of this.drawn) { d.root.setEnabled(on); d.raised = 0; d.fired = 99; } if (!on) this.shots.clear(); }
    sites.forEach((s, i) => {
      const d = this.drawn[i]; if (!d) return; d.marks.forEach((m, k) => { const want = k === (s.owner === null ? 0 : s.owner + 1); if (m.isEnabled(false) !== want) m.setEnabled(want); }); d.fired += dt;
      const want = d.fired < 2.5 ? 1 : s.owner === null || s.reload > ARM.start ? 0 : 1, rate = want ? 1 / (ARM.start - ARM.up) : 1 / ARM.down; d.raised += Math.max(-dt * rate, Math.min(dt * rate, want - d.raised)); if (dt <= 0) d.raised = want; d.arm.rotation.x = -smoothstep(0, 1, d.raised) * (Math.PI / 2); const there = d.fired > ARM.down + 3; if (d.missile.isEnabled(false) !== there) d.missile.setEnabled(there);
      if (dt <= 0) return;
      for (const o of s.soldiers) { // A burst is three rounds, one after another
        const key = `${i}:${o.id}`, was = this.shots.get(key) ?? 0; if (!o.firing) { if (was) this.shots.delete(key); continue; } this.shots.set(key, was + dt); if (Math.hypot(o.pos.x - eye.x, o.pos.z - eye.z) > 3500) continue;
        const aim = v3(Math.sin(o.heading) * Math.cos(o.pitch), Math.sin(o.pitch), Math.cos(o.heading) * Math.cos(o.pitch)); for (const t of [0.03, 0.16, 0.29]) if (was < t && was + dt >= t) effects.shipTracer(add(o.pos, v3(aim.x * 1.1, 1.35 - o.crouch * 0.4, aim.z * 1.1)), scale(aim, 760));
      }
    });
    this.troops.draw(sites.flatMap((s, i) => s.soldiers.map(({ id, team, pos, heading, down, ...pose }) => ({ id: i * 256 + id, team, pos, heading, pose: down < 0 ? pose : { ...pose, down } }))), eye, dt);
  }
  /** A missile has just left. */
  launched(site: number, effects: Effects): void { const d = this.drawn[site]; if (!d) return; d.fired = 0; const r = rng(7), p = d.place.pos, back = add(p, v3(Math.sin(d.place.heading) * (SITE_BOXES.launcher.z - 8), 0.5, Math.cos(d.place.heading) * (SITE_BOXES.launcher.z - 8))); for (let i = 0; i < 4; i++) effects.shipLaunch(add(back, v3((r() - 0.5) * 7, i * 2.2, (r() - 0.5) * 7))); }
  /** Where somebody is shooting, for the sound. */
  firing(): Vec3[] { return this.now.flatMap((s) => { const o = s.soldiers.find((q) => q.firing); return o ? [o.pos] : []; }); }
  /** Lets the loading screen draw everything once. */
  show(on: boolean, eye: Vec3 = v3()): void { if (on) { for (const d of this.drawn) { d.root.setEnabled(true); for (const m of d.marks) m.setEnabled(true); } this.troops.draw([15, 60].map((z, id) => ({ id, team: 0, pos: add(eye, v3(-4, 0, z)), heading: 0, pose: { speed: 0, crouch: 0, pitch: 0, firing: false } })), eye, 0.02); } else { this.shown = true; this.sync([], 0, null as unknown as Effects, v3()); } }
}
