/** The cockpits as the pilot sees them: the model, working displays and instruments, and the head-up display of the jets that have one. The others show it on the pilot's visor, see helmet.ts. */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, type Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { asset } from './assets.ts';
import { Dials, SHEET } from './dials.ts';
import type { JetLibrary, JetModel, Motion } from './jets.ts';
import type { Armoury, Rack } from './stores.ts';
import { nozzleAngle } from './swivel.ts';
import {
  HALF, JETS, type JetId, type JetSnap, MISSILES, type MissileType, type Quat, WEAPONS, loadoutStats, preset, type RosterEntry, type SelfState, type Snapshot, type Vec3, WORLD_POINTS, GROUND_ATTACK, groundIn, siteCentre, SITE_PLACES, soldiersIn,
  clamp, dist, forward, len, qAxis, qMul, right, rotate, scale, sub, unrotate, up, v3,
} from '@levelflight/shared';

/** What the helmet shows of the world behind the walls: as the eye sees it, brightened, or by its warmth. */
export type Sight = 'clear' | 'night' | 'thermal';
export const SIGHT_NAMES: Record<Sight, string> = { clear: 'See-through', night: 'Night vision', thermal: 'Thermal' };
const THERMAL_ONLY: readonly Sight[] = ['thermal'];
export const sightsOf = (id: JetId): readonly Sight[] => (SEATS[id]?.helmet ? SEATS[id]!.sights ?? THERMAL_ONLY : []);

interface Seat {
  file: string;
  /** Where the pilot's eyes are, in metres from the jet's centre. The cockpit model is built around this point. */
  eye: Vec3;
  /** The pilot has a helmet display and a thermal view instead of a fixed sight. */
  helmet?: true;
  /** The pictures the helmet can lay over the inside of the plane, in the order the button goes through them. Thermal only where this is left out. */
  sights?: readonly Sight[];
  /** The pilot looks past the bow between windscreen and canopy, as in the real jet. */
  bow?: true;
  /** The combiner glass of the others, from the eye: middle of its lower edge, middle of its upper edge, half its width. Matches the script that built the model. */
  glass?: { y0: number; z0: number; y1: number; z1: number; half: number };
}
/** The jets with a cockpit to sit in. Scripts: assets/models/f22/source/build_cockpit.py and assets/models/fighters/source/cockpit.py. */
export const SEATS: Partial<Record<JetId, Seat>> = {
  raptor: { file: 'f22_cockpit.glb', eye: v3(0, 1.12, 7.08), helmet: true },
  falcon: { file: 'f16_cockpit.glb', eye: v3(0, 0.8, 3.9), glass: { y0: -0.215, z0: 0.98, y1: 0.088, z1: 0.765, half: 0.138 } },
  eagle: { file: 'f15_cockpit.glb', eye: v3(0, 1.33, 5.78), glass: { y0: -0.215, z0: 0.98, y1: 0.088, z1: 0.765, half: 0.138 } },
  flanker: { file: 'su35_cockpit.glb', eye: v3(0, 1.655, 7.65), glass: { y0: -0.215, z0: 0.86, y1: 0.085, z1: 0.66, half: 0.165 } },
  lightning: { file: 'f35b_cockpit.glb', eye: v3(0, 1.02, 5.75), helmet: true },
  harrier: { file: 'av8b_cockpit.glb', eye: v3(0, 0.8, 3.82), glass: { y0: -0.205, z0: 0.86, y1: 0.07, z1: 0.665, half: 0.12 } },
  widow: { file: 'yf23_cockpit.glb', eye: v3(0, 1, 6.75), helmet: true },
  shenyang: { file: 'j50_cockpit.glb', eye: v3(0, 1.485, 7.93), helmet: true },
  hornet: { file: 'fa18f_cockpit.glb', eye: v3(0, 1.25, 5.5), glass: { y0: -0.205, z0: 0.7, y1: 0.04, z1: 0.5, half: 0.125 } },
  typhoon: { file: 'typhoon_cockpit.glb', eye: v3(0, 1.215, 4.48), glass: { y0: -0.205, z0: 0.78, y1: 0.078, z1: 0.575, half: 0.155 }, bow: true },
  rafale: { file: 'rafale_cockpit.glb', eye: v3(0, 0.965, 4.64), glass: { y0: -0.215, z0: 0.78, y1: 0.072, z1: 0.575, half: 0.165 }, bow: true },
  rafalec: { file: 'rafalec_cockpit.glb', eye: v3(0, 0.905, 4.64), glass: { y0: -0.215, z0: 0.78, y1: 0.072, z1: 0.575, half: 0.165 }, bow: true },
  gripen: { file: 'gripen_cockpit.glb', eye: v3(0, 0.7, 3.85), glass: { y0: -0.215, z0: 0.78, y1: 0.072, z1: 0.575, half: 0.165 }, bow: true },
  felon: { file: 'su57_cockpit.glb', eye: v3(0, 1.15, 7.13), helmet: true },
  // The left one of two seats
  b21: { file: 'b21_cockpit.glb', eye: v3(-0.56, 0.92, 5.88), helmet: true, sights: ['clear', 'night', 'thermal'] },
  // The right one of two seats, where the commander of an Osprey sits
  osprey: { file: 'v22_cockpit.glb', eye: v3(0.56, 0.22, 4.58), helmet: true },
  comanche: { file: 'comanche_cockpit.glb', eye: v3(0, 1.1, 2.41), helmet: true },
};
/**
 * The camera clips everything closer than 2 m, to keep the far coastline steady. In the cockpit view the jet is drawn this
 * many times larger around the pilot's eye. That looks the same from there and moves the panel past the clipping distance.
 */
const SCALE = 12;
/** Drawn after the world, with a fresh depth buffer. */
const GROUP = 1;
/** Parts of the jet's outside model that this cockpit replaces. */
const REPLACED = ['Cockpit', 'Pilot', 'CanopyGlass', 'Windscreen', 'WindscreenFrame'];

export interface Flight { me: JetSnap; self: SelfState; snap: Snapshot; roster: Map<number, RosterEntry>; target: number; weapon: MissileType; throttle: number; /** Enemies known only from teammates, for a jet with a datalink. */ relayed: ReadonlySet<number> }

const GREEN = '#5dff9b', WHITE = '#dfeef2', CYAN = '#58c8ff', RED = '#ff5546', AMBER = '#ffc23d', DIM = '#2c6f58', BLUE = '#3f52e0', BACK = '#03080a';
const MONO = '"B612 Mono", monospace';
type Pen = CanvasRenderingContext2D;
interface Screen { pen: Pen; texture: DynamicTexture; w: number; h: number; draw: (c: Pen, f: Flight, w: number, h: number) => void }
type Pane = [draw: Screen['draw'], w: number, h: number];

export class Cockpit {
  private root: TransformNode; private scene: Scene; private map: HTMLCanvasElement;
  private screens: Screen[] = []; private hud: Screen | null = null; private turn = 0;
  private throttle: TransformNode | null = null; private stick: TransformNode | null = null; private rest = { throttle: Quaternion.Identity(), stick: Quaternion.Identity() };
  /** The jet's own nose, wings and tail, as seen from inside. */
  private shell: JetModel | null = null; private rack: Rack | null = null; private hung = ''; /** Paint scheme on the shell. */ private coat = ''; private type: JetId; private seat: Seat;
  meshes: AbstractMesh[] = [];

  constructor(scene: Scene, map: HTMLCanvasElement, type: JetId) { this.type = type; this.seat = SEATS[type]!; this.scene = scene; this.map = map; this.root = new TransformNode('cockpit', scene); this.root.rotationQuaternion = Quaternion.Identity(); this.root.scaling.setAll(SCALE); this.root.setEnabled(false); }
  /** Several pictures in the helmet: they are thrown as light over the whole cockpit, see projection.ts. */
  get blends(): boolean { return sightsOf(this.type).length > 1; }
  get ready(): boolean { return this.meshes.length > 0; }

  async load(): Promise<void> {
    const file = await LoadAssetContainerAsync(asset(`models/${this.seat.file}`), this.scene); file.addAllToScene();
    for (const n of file.rootNodes) n.parent = this.root;
    this.meshes = this.root.getChildMeshes(); for (const m of this.meshes) { m.renderingGroupId = GROUP; m.isPickable = false; m.applyFog = false; m.alwaysSelectAsActiveMesh = true; }
    const body = file.materials.find((m) => m.name === 'Cockpit') as PBRMaterial | undefined; if (body) { body.ambientTextureImpactOnAnalyticalLights = 0.7; body.environmentIntensity = 1.8; } // The sun casts no shadows in here
    const find = (name: string) => file.transformNodes.find((n) => n.name === name) ?? null;
    this.throttle = find('Throttle'); this.stick = find('Stick'); if (this.throttle?.rotationQuaternion) this.rest.throttle = this.throttle.rotationQuaternion.clone(); if (this.stick?.rotationQuaternion) this.rest.stick = this.stick.rotationQuaternion.clone();

    const on = (material: string, w: number, h: number, draw: Screen['draw']): Screen | null => {
      const meshes = this.meshes.filter((m) => m.material?.name === material); if (!meshes.length) return null;
      const texture = new DynamicTexture(material, { width: w, height: h }, this.scene, true); texture.anisotropicFilteringLevel = 8; texture.update(false); /* Until its first update it counts as still loading, and the start screen waits for it */ const pen = texture.getContext() as unknown as Pen;
      const screen = { pen, texture, w, h, draw };
      if (material === 'HudGlass') {
        const m = new StandardMaterial('hud', this.scene); m.disableLighting = true; m.emissiveTexture = m.opacityTexture = texture; texture.hasAlpha = true; texture.level = 1.5; // Bright enough to read against the sky
        m.backFaceCulling = false; for (const x of meshes) x.material = m;
      } else {
        const m = new PBRMaterial(material, this.scene); m.albedoColor = new Color3(0.004, 0.005, 0.006); m.metallic = 0; m.roughness = 0.28; m.emissiveTexture = texture; m.emissiveColor = Color3.White(); m.emissiveIntensity = 1.1; for (const x of meshes) x.material = m;
      }
      return screen;
    };
    const g = this.seat.glass; if (!g) for (const m of this.meshes) if (m.material?.name === 'HudGlass') m.setEnabled(false);
    const dials = new Dials();
    if (this.type === 'felon' || this.type === 'flanker') this.screens = [ // Two wide displays, each a picture with smaller ones beside it
      on('ScreenLeft', 672, 527, this.panes([this.attack, 512, 512], [[this.standby, 342, 256], [this.engines, 342, 256], [this.data, 448, 200]])),
      on('ScreenRight', 672, 527, this.panes([this.situation, 512, 512], [[this.defence, 512, 512]])),
      on('ScreenLow', 512, 512, this.stores), on('ScreenData', 448, 200, this.data),
    ].filter((s) => s !== null);
    else this.screens = [
      on('ScreenMain', 512, 512, this.situation), on('ScreenLeft', 512, 512, this.attack), this.type === 'raptor' || this.type === 'lightning' || this.type === 'widow' || this.type === 'shenyang' || this.type === 'hornet' || this.type === 'typhoon' || this.type === 'rafale' || this.type === 'rafalec' || this.type === 'gripen' || this.type === 'comanche' || this.type === 'b21' || this.type === 'osprey' ? on('ScreenRight', 512, 512, this.defence) : on('ScreenRight', 512, 512, this.situation),
      on('ScreenLow', 512, 512, this.stores), on('ScreenUpLeft', 342, 256, this.engines), on('ScreenUpRight', 342, 256, this.standby),
      on('ScreenData', 448, 200, this.data), on('ScreenTop', 1024, 64, this.strip), on('ScreenLift', 1024, 80, this.lift), on('Dials', SHEET.w, SHEET.h, (c, f) => dials.draw(c, f)),
    ].filter((s) => s !== null);
    if (g) this.hud = on('HudGlass', 512, Math.round((256 * Math.hypot(g.y1 - g.y0, g.z1 - g.z0)) / g.half), this.headUp);
    // It may arrive in the middle of a flight, so get its shaders ready before anyone sits in it.
    const all = this.meshes; this.meshes = []; await Promise.all(all.filter((m) => m.material && m.getTotalVertices() > 0).map((m) => m.material!.forceCompilationAsync(m).catch(() => { /* It gets its shader when it is first drawn */ }))); this.meshes = all;
  }

  /** One wide picture made of a large square one and a column of small ones. Each is given as its drawing and the size it is laid out for. */
  private panes(main: Pane, side: Pane[]): Screen['draw'] {
    return (c, f, w, h) => {
      c.fillStyle = BACK; c.fillRect(0, 0, w, h); const gap = 8, column = w - h - gap;
      const put = ([draw, pw, ph]: Pane, x: number, y: number, k: number) => { c.save(); c.translate(x, y); c.scale(k, k); c.beginPath(); c.rect(0, 0, pw, ph); c.clip(); draw(c, f, pw, ph); c.restore(); };
      put(main, 0, 0, h / main[2]); c.fillStyle = DIM; c.fillRect(h + 2, 0, 3, h);
      const heights = side.map(([, pw, ph]) => (ph * column) / pw), space = (h - heights.reduce((a, b) => a + b, 0)) / (side.length + 1); let y = space;
      side.forEach((p, i) => { put(p, h + gap, y, column / p[1]); y += heights[i] + space; });
    };
  }

  /** Everything the pilot sees of their own jet. */
  get parts(): AbstractMesh[] { return [...this.meshes, ...(this.shell?.meshes ?? []), ...(this.rack?.meshes ?? [])]; }
  show(on: boolean): void { this.root.setEnabled(on); this.shell?.root.setEnabled(on); }

  /** Put the cockpit around the eye and refresh the displays. */
  update(eye: Vector3, rot: Quat, f: Flight, motion: Motion, jets: JetLibrary, armoury: Armoury): void {
    const wants = f.roster.get(f.me.id)?.paint, paint = wants && jets.painted(this.type, wants) ? wants : '';
    if (this.shell && this.coat !== paint) { this.rack?.dispose(); this.rack = null; this.hung = ''; this.shell.dispose(); this.shell = null; }
    if (!this.shell) {
      const model = this.shell = jets.create(this.type, f.roster.get(f.me.id)?.team ?? 0, true, this.coat = paint); model.root.scaling.setAll(SCALE);
      for (const m of model.meshes) { m.renderingGroupId = GROUP; m.applyFog = false; } for (const n of model.root.getDescendants()) if (REPLACED.includes(n.name) && !(this.seat.bow && n.name === 'WindscreenFrame')) n.setEnabled(false);
    }
    const mine = f.roster.get(f.me.id); if (mine && `${mine.loadout}` !== this.hung) { this.hung = `${mine.loadout}`; this.rack?.dispose(); this.rack = armoury.hang(this.type, mine.loadout, this.shell.root, true); for (const m of this.rack.meshes) { m.renderingGroupId = GROUP; m.applyFog = false; } }
    this.rack?.left(f.self.ammo);
    const model = this.shell, o = rotate(rot, scale(this.seat.eye, -SCALE)); model.root.position.set(eye.x + o.x, eye.y + o.y, eye.z + o.z); model.root.rotationQuaternion!.set(rot.x, rot.y, rot.z, rot.w); model.update(0, motion);
    this.root.position.copyFrom(eye); this.root.rotationQuaternion!.set(rot.x, rot.y, rot.z, rot.w);
    const tilt = (n: TransformNode | null, rest: Quaternion, x: number, z = 0) => { if (n) (n.rotationQuaternion ??= new Quaternion()).copyFrom(rest.multiply(Quaternion.RotationYawPitchRoll(0, x, z))); };
    tilt(this.throttle, this.rest.throttle, (f.me.engine / 2 - 0.5) * 0.75); tilt(this.stick, this.rest.stick, clamp(-motion.pitch * 0.12, -0.12, 0.12), clamp(motion.roll * 0.04, -0.12, 0.12));
    const refresh = (s: Screen | null | undefined) => { if (!s) return; s.pen.setTransform(1, 0, 0, 1, 0, 0); s.draw(s.pen, f, s.w, s.h); s.texture.update(false); };
    refresh(this.hud); refresh(this.screens[this.turn = (this.turn + 1) % Math.max(1, this.screens.length)]); // One display each frame, so each shows about ten pictures a second
  }

  // ------------------------------------------------------------------ drawing helpers
  private clear(c: Pen, w: number, h: number, title: string): void { c.fillStyle = BACK; c.fillRect(0, 0, w, h); this.text(c, title, 12, 28, 38, WHITE); }
  private text(c: Pen, s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'left'): void { c.font = `700 ${size}px ${MONO}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = colour; c.fillText(s, x, y); }
  private path(c: Pen, pts: [number, number][], colour: string, width = 2, fill = false): void { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (fill) { c.closePath(); c.fillStyle = colour; c.fill(); } else { c.strokeStyle = colour; c.lineWidth = width; c.stroke(); } }
  private ring(c: Pen, x: number, y: number, r: number, colour: string, width = 2): void { c.beginPath(); c.arc(x, y, r, 0, 7); c.strokeStyle = colour; c.lineWidth = width; c.stroke(); }
  private heading = (q: Quat): number => { const f = forward(q); return Math.atan2(f.x, f.z); };
  private degrees = (a: number): string => String(((Math.round((a * 180) / Math.PI) % 360) + 360) % 360).padStart(3, '0');
  /** Enemies as red triangles and friends as green circles, with a stalk showing where each is going. */
  private contact(c: Pen, x: number, y: number, course: number, foe: boolean, solid: boolean, relayed = false): void {
    if (relayed) { c.save(); c.setLineDash([9, 7]); this.contact(c, x, y, course, foe, solid); c.restore(); return; }
    const col = foe ? RED : GREEN, sx = Math.sin(course), sy = -Math.cos(course); this.path(c, [[x + sx * 14, y + sy * 14], [x + sx * 36, y + sy * 36]], col, 5);
    if (foe) { const p: [number, number][] = [[x, y - 17], [x + 16, y + 12], [x - 16, y + 12]]; if (solid) this.path(c, p, col, 1, true); else this.path(c, [...p, p[0], p[1]], col, 5); } else this.ring(c, x, y, 13, col, 5);
  }
  private others(f: Flight): { j: JetSnap; r: RosterEntry; foe: boolean }[] {
    const team = f.roster.get(f.me.id)?.team ?? 0; return f.snap.jets.flatMap((j) => { const r = f.roster.get(j.id); return r && j.alive && j.id !== f.me.id ? [{ j, r, foe: r.team !== team }] : []; });
  }

  // ------------------------------------------------------------------ the displays
  /** Middle: map with the nose up. */
  private situation = (c: Pen, f: Flight, w: number, h: number): void => {
    const me = f.me, head = this.heading(me.rot), cx = w / 2, cy = h * 0.62, span = 5200, k = (h * 0.56) / span; c.fillStyle = BACK; c.fillRect(0, 0, w, h);
    c.save(); c.translate(cx, cy); c.rotate(-head); const m = HALF * 2 * k; c.globalAlpha = 0.5; c.drawImage(this.map, -me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m); c.globalAlpha = 1; c.strokeStyle = RED; c.lineWidth = 3; c.strokeRect(-me.pos.x * k - m / 2, me.pos.z * k - m / 2, m, m);
    const team = f.roster.get(me.id)?.team ?? 0;
    for (const p of WORLD_POINTS) { c.save(); c.translate((p.x - me.pos.x) * k, -(p.z - me.pos.z) * k); c.rotate(p.heading); c.fillStyle = p.team === team ? CYAN : RED; c.fillRect(-4, -14, 8, 28); c.restore(); }
    (f.snap.sites ?? []).forEach((s, i) => { const p = SITE_PLACES[i]; if (!p) return; const x = (p.pos.x - me.pos.x) * k, y = -(p.pos.z - me.pos.z) * k; this.ring(c, x, y, 12, s.owner === null ? WHITE : s.owner === team ? CYAN : RED, 4); });
    for (const s of groundIn(f.snap)) if (s.health > 0) { const x = (s.pos.x - me.pos.x) * k, y = -(s.pos.z - me.pos.z) * k; c.fillStyle = s.team === team ? CYAN : RED; c.fillRect(x - 4, y - 4, 8, 8); if (s.id === f.target) this.ring(c, x, y, 22, AMBER, 5); }
    c.restore();
    for (const r of [0.33, 0.66, 1]) this.ring(c, cx, cy, h * 0.56 * r, BLUE, 3);
    const at = (p: Vec3): [number, number] => { const dx = (p.x - me.pos.x) * k, dy = -(p.z - me.pos.z) * k, s = Math.sin(-head), o = Math.cos(-head); return [cx + dx * o - dy * s, cy + dx * s + dy * o]; };
    for (const { j, foe } of this.others(f)) { const [x, y] = at(j.pos); this.contact(c, x, y, this.heading(j.rot) - head, foe, f.self.lockTarget === j.id && f.self.lock >= 1, f.relayed.has(j.id)); if (j.id === f.target) this.ring(c, x, y, 29, AMBER, 5); }
    for (const mi of f.snap.missiles) { const [x, y] = at(mi.pos); c.fillStyle = mi.target === me.id ? AMBER : WHITE; c.fillRect(x - 6, y - 6, 12, 12); }
    this.path(c, [[cx, cy - 26], [cx + 8, cy - 3], [cx + 22, cy + 10], [cx + 8, cy + 13], [cx + 10, cy + 24], [cx - 10, cy + 24], [cx - 8, cy + 13], [cx - 22, cy + 10], [cx - 8, cy - 3]], CYAN, 1, true);
    c.fillStyle = BACK; c.fillRect(0, 0, w, 58); this.text(c, this.degrees(head), w / 2, 30, 50, WHITE, 'center'); this.text(c, 'MAP', 12, 30, 38, GREEN); if (JETS[this.type].datalink) this.text(c, `LINK ${f.relayed.size}`, 12, h - 24, 34, f.relayed.size ? CYAN : DIM); this.text(c, `${(span / 1000).toFixed(0)} KM`, w - 12, 30, 38, GREEN, 'right');
  };

  /** Left: radar picture ahead, and the target's data. */
  private attack = (c: Pen, f: Flight, w: number, h: number): void => {
    this.clear(c, w, h, 'ATTACK'); const me = f.me, spec = MISSILES[f.weapon], reach = spec.lockRange * 1.5, x0 = 24, y0 = 58, W = w - 48, H = 282;
    c.strokeStyle = DIM; c.lineWidth = 2; c.strokeRect(x0, y0, W, H); for (let i = 1; i < 4; i++) { this.path(c, [[x0 + (W * i) / 4, y0], [x0 + (W * i) / 4, y0 + H]], '#20307a'); this.path(c, [[x0, y0 + (H * i) / 4], [x0 + W, y0 + (H * i) / 4]], '#20307a'); }
    const lockY = y0 + H * (1 - spec.lockRange / reach); this.path(c, [[x0, lockY], [x0 + W, lockY]], AMBER, 2); this.text(c, spec.code, w - 12, 28, 38, AMBER, 'right');
    for (const { j, foe } of this.others(f)) {
      const d = unrotate(me.rot, sub(j.pos, me.pos)), az = Math.atan2(d.x, d.z), r = len(d); if (Math.abs(az) > 1.05 || r > reach) continue;
      const x = x0 + W * (0.5 + az / 2.1), y = y0 + H * (1 - r / reach); this.contact(c, x, y, this.heading(j.rot) - this.heading(me.rot), foe, f.self.lockTarget === j.id && f.self.lock >= 1, f.relayed.has(j.id)); if (j.id === f.target) this.ring(c, x, y, 29, AMBER, 5);
    }
    const t = this.others(f).find((o) => o.j.id === f.target); const site = groundIn(f.snap).find((s) => s.id === f.target && s.health > 0);
    const troop = soldiersIn(f.snap, f.roster.get(me.id)?.team ?? 0, me.pos).find((s) => s.id === f.target); if (troop) { this.text(c, 'SOLDIERS', 24, 370, 46, RED); this.text(c, `${(dist(troop.pos, me.pos) / 1000).toFixed(1)} KM`, w - 24, 370, 46, WHITE, 'right'); this.text(c, `ALT ${Math.round(troop.pos.y)}`, 24, 418, 34, GREEN); this.lockBar(c, f, w, W); return; }
    if (!t && !site) { this.text(c, 'NO TARGET', w / 2, 420, 48, DIM, 'center'); return; }
    if (!t) { this.text(c, GROUND_ATTACK.targets[site!.kind].name.split(' ').at(-1)!.toUpperCase(), 24, 370, 46, RED); this.text(c, `${(dist(site!.pos, me.pos) / 1000).toFixed(1)} KM`, w - 24, 370, 46, WHITE, 'right'); this.text(c, `ALT ${Math.round(site!.pos.y)}`, 24, 418, 34, GREEN); this.text(c, `${Math.ceil(site!.health * 100)}%`, w - 24, 418, 34, GREEN, 'right'); this.lockBar(c, f, w, W); return; }
    const closing = -((t.j.vel.x - me.vel.x) * (t.j.pos.x - me.pos.x) + (t.j.vel.y - me.vel.y) * (t.j.pos.y - me.pos.y) + (t.j.vel.z - me.vel.z) * (t.j.pos.z - me.pos.z)) / Math.max(1, dist(t.j.pos, me.pos));
    this.text(c, JETS[t.r.type].name.split(' ')[0].toUpperCase(), 24, 370, 46, RED); this.text(c, `${(dist(t.j.pos, me.pos) / 1000).toFixed(1)} KM`, w - 24, 370, 46, WHITE, 'right');
    this.text(c, `ALT ${Math.round(t.j.pos.y)}`, 24, 418, 34, GREEN); this.text(c, `${closing >= 0 ? '+' : '-'}${Math.round(Math.abs(closing) * 3.6)}`, w - 24, 418, 34, GREEN, 'right');
    this.lockBar(c, f, w, W);
  };
  private lockBar(c: Pen, f: Flight, w: number, W: number): void {
    const lock = f.self.lockTarget === f.target ? f.self.lock : 0; c.strokeStyle = DIM; c.strokeRect(24, 446, W, 52); c.fillStyle = lock >= 1 ? AMBER : GREEN; c.fillRect(27, 449, (W - 6) * lock, 46); this.text(c, lock >= 1 ? 'LOCKED' : 'LOCK', w / 2, 474, 40, lock >= 1 ? '#1a1300' : WHITE, 'center');
  }

  /** Right: what is coming for this jet. */
  private defence = (c: Pen, f: Flight, w: number, h: number): void => {
    this.clear(c, w, h, 'DEF'); const me = f.me, cx = w / 2, cy = 232, R = 164, head = this.heading(me.rot), span = 3000;
    for (const r of [1, 0.66, 0.33]) this.ring(c, cx, cy, R * r, BLUE, 3); for (let a = 0; a < 12; a++) { const s = Math.sin((a * Math.PI) / 6), o = Math.cos((a * Math.PI) / 6); this.path(c, [[cx + s * R, cy - o * R], [cx + s * (R - 12), cy - o * (R - 12)]], GREEN, 3); }
    const spot = (p: Vec3): [number, number] => { const a = Math.atan2(p.x - me.pos.x, p.z - me.pos.z) - head, d = Math.min(1, dist(p, me.pos) / span) * R; return [cx + Math.sin(a) * d, cy - Math.cos(a) * d]; };
    for (const { j, foe } of this.others(f)) if (foe) { const [x, y] = spot(j.pos); this.contact(c, x, y, this.heading(j.rot) - head, true, false); }
    const inbound = f.snap.missiles.filter((m) => m.target === me.id); for (const m of inbound) { const [x, y] = spot(m.pos); this.path(c, [[cx, cy], [x, y]], AMBER, 6); this.path(c, [[x, y - 20], [x + 20, y], [x, y + 20], [x - 20, y]], AMBER, 1, true); }
    this.path(c, [[cx, cy - 22], [cx + 17, cy + 17], [cx, cy + 8], [cx - 17, cy + 17]], CYAN, 1, true);
    if (inbound.length) { c.fillStyle = RED; c.fillRect(90, 402, w - 180, 52); this.text(c, 'MISSILE', w / 2, 430, 46, '#fff', 'center'); }
    this.text(c, `FLR ${f.self.flares}`, 12, 484, 42, f.self.flares ? GREEN : RED); this.text(c, `HULL ${Math.ceil(me.health * 100)}`, w - 12, 484, 42, me.health < 0.35 ? RED : GREEN, 'right');
  };

  /** Between the knees: the jet from above with what is left in each bay. */
  private stores = (c: Pen, f: Flight, w: number, h: number): void => {
    if (this.type === 'b21') { this.bay(c, f, w, h); return; }
    this.clear(c, w, h, ''); const type = f.roster.get(f.me.id)?.type ?? 'raptor', cx = w / 2, own = type === 'lightning', s = own || type === 'harrier' || type === 'typhoon' || type === 'rafale' || type === 'rafalec' || type === 'gripen' ? 26.5 : 22.5, y = (z: number) => 44 + z * s;
    const half: [number, number][] = own ? [[0, 0], [0.9, 3.5], [1.45, 4.4], [1.7, 6.8], [5.33, 9.2], [5.33, 10.8], [1.7, 11.6], [1.4, 12.4], [3.33, 13.7], [3.33, 15.2], [1.9, 15.6], [1.4, 14.5], [0.5, 14.4], [0, 14.5]] : type === 'eagle' ? [[0, 0], [0.51, 2], [0.62, 4], [0.63, 5.5], [1.5, 5.5], [1.75, 7.7], [2.05, 9.4], [5.9, 13.1], [6.48, 13.9], [6.48, 14.1], [3.9, 14.95], [2.05, 14.95], [1.9, 16.2], [4.28, 18.4], [4.28, 18.75], [1.8, 18.9], [1.75, 17.4], [1.05, 17], [0.95, 17.8], [0, 17.8]] : type === 'falcon' ? [[0, 0], [0.39, 1], [0.56, 2], [0.84, 4], [1.06, 5], [1.44, 6.5], [4.7, 9.3], [4.7, 10.3], [1.44, 10.3], [1.1, 11.5], [2.9, 13.2], [2.9, 13.7], [1.1, 13.9], [0.5, 13.8], [0, 13.8]] : type === 'widow' ? [[0, 0], [0.62, 1.5], [0.8, 4], [1, 6], [2.05, 7.5], [2.4, 8.2], [6.65, 11.6], [6.65, 12.6], [2.5, 15.8], [4.3, 18.6], [4.3, 19.2], [2.6, 20.4], [2, 19], [1.4, 20], [0, 19.3]] : type === 'shenyang' ? [[0, 0], [1.05, 2.4], [2.15, 7.6], [2.35, 8.9], [8.28, 15.8], [9.3, 17.3], [9.3, 18.2], [8.3, 18.8], [4.72, 17.6], [2.95, 19.5], [1.65, 21], [1.35, 19], [0.6, 19], [0, 20.4]] : type === 'hornet' ? [[0, 0], [0.5, 1.6], [0.62, 3.8], [1.05, 5.4], [1.5, 7.2], [1.6, 8.2], [6.4, 11.2], [6.4, 13], [1.6, 13.5], [1.75, 14.6], [3.55, 16.6], [3.55, 17.8], [1.6, 17.5], [0.9, 17.2], [0, 17.2]] : type === 'rafale' || type === 'rafalec' ? [[0, 0], [0.45, 1.8], [0.85, 3.6], [1.25, 5.25], [2.68, 6.72], [2.68, 7.04], [1.4, 6.4], [1.74, 7.37], [5.27, 10.9], [5.27, 12.6], [1.36, 12.9], [1.1, 14.2], [0, 14.5]] : type === 'gripen' ? [[0, 0], [0.32, 1], [0.46, 2.4], [0.46, 3.9], [0.88, 4.1], [1, 4.8], [2.2, 6.6], [2.2, 7], [0.95, 6.3], [1.2, 6.9], [4.05, 9.6], [4.05, 11.3], [0.95, 11.8], [0.45, 13.7], [0.27, 14.4], [0, 14.4]] : type === 'typhoon' ? [[0, 0], [0.42, 1.6], [0.6, 3], [0.62, 4], [1.95, 5.2], [1.95, 5.7], [0.95, 5.3], [1.2, 6.2], [5.3, 11.6], [5.3, 12.9], [1.25, 13.5], [1, 14.9], [0, 14.8]] : type === 'harrier' ? [[0, 0], [0.45, 1.6], [0.6, 3], [1.15, 4], [1.2, 5.4], [4.3, 8.6], [4.62, 9.5], [4.5, 10], [1.1, 9.4], [0.55, 11.6], [2.1, 13.5], [2.1, 14], [0.3, 13.7], [0, 14.6]] : type === 'felon' ? [[0, 0], [0.7, 2.3], [1, 4.6], [1.05, 5.7], [2.08, 7.4], [2.45, 8.4], [7.05, 13.9], [7.05, 14.5], [2.6, 15.8], [5.1, 18.8], [5.1, 19.4], [2.6, 19.8], [2.1, 18.8], [0.6, 18.4], [0, 20.1]] : [[0, 0], [1, 2.6], [1.1, 4.6], [2.05, 7], [2.2, 8.3], [6.78, 13.4], [6.78, 14.4], [2.6, 14.9], [4.4, 17], [4.4, 17.6], [2.6, 18.9], [1.9, 18], [1.6, 17.6], [0, 17.8]];
    this.path(c, [...half.map(([a, b]): [number, number] => [cx + a * s, y(b)]), ...half.slice().reverse().map(([a, b]): [number, number] => [cx - a * s, y(b)])], '#7f969c', 3);
    const missile = (x: number, z: number, l: number, full: boolean, sel: boolean) => { const col = full ? (sel ? AMBER : GREEN) : '#24423a', X = cx + x * s; this.path(c, [[X, y(z)], [X + 5, y(z + 0.5)], [X + 5, y(z + l)], [X - 5, y(z + l)], [X - 5, y(z + 0.5)]], col, 2.5, full); if (!full) this.path(c, [[X - 6, y(z + l / 2) - 6], [X + 6, y(z + l / 2) + 6]], '#5a2a26', 3); };
    // Everything it took off with, side by side under the wings. What is used up is dimmed.
    const { caps } = loadoutStats(type, f.roster.get(f.me.id)?.loadout ?? preset(type, 'air')), carried = WEAPONS.filter((k) => caps[k] > 0), all = carried.flatMap((k) => Array.from({ length: caps[k] }, (_, i) => ({ k, full: i < f.self.ammo[k] })));
    all.forEach((o, i) => { const x = (i % 2 ? -1 : 1) * (0.45 + (i >> 1) * 0.78); missile(x, 7.4 + Math.abs(x) * 0.75, MISSILES[o.k].class === 'rocket' ? 1.7 : o.k > 1 ? 3.6 : 2.9, o.full, f.weapon === o.k); });
    carried.forEach((k, i) => { const right = i % 2, x = right ? w - 12 : 12, y0 = 28 + (i >> 1) * 88, col = f.weapon === k ? AMBER : GREEN; this.text(c, MISSILES[k].code, x, y0, 36, col, right ? 'right' : 'left'); this.text(c, String(f.self.ammo[k]), x, y0 + 44, 46, col, right ? 'right' : 'left'); });
    this.text(c, 'GUN', 12, 440, 34, f.self.jammed ? RED : GREEN); this.text(c, f.self.jammed ? 'HOT' : String(Math.round((1 - f.self.gunHeat) * 100)), 12, 482, 42, f.self.jammed ? RED : GREEN); this.text(c, 'FLR', w - 12, 440, 34, GREEN, 'right'); this.text(c, String(f.self.flares), w - 12, 482, 42, GREEN, 'right');
  };

  /** B-21, between the pilots: the wing from above, and below it what is left on the two launchers in the bay. */
  private bay = (c: Pen, f: Flight, w: number, h: number): void => {
    this.clear(c, w, h, 'BAY'); const cx = w / 2, s = 9.6;
    const edge: [number, number][] = [[0, 0], [23.1, 16.8], [22, 18.2], [12.4, 11.4], [5, 16.2], [2.4, 14.3], [0, 16.4]];
    this.path(c, [...edge.map(([x, z]): [number, number] => [cx + x * s, 46 + z * s]), ...edge.slice().reverse().map(([x, z]): [number, number] => [cx - x * s, 46 + z * s])], '#7f969c', 3);
    const r = f.roster.get(f.me.id), { caps } = loadoutStats(this.type, r?.loadout ?? preset(this.type, 'air')), carried = WEAPONS.filter((k) => caps[k] > 0), all = carried.flatMap((k) => Array.from({ length: caps[k] }, (_, i) => ({ k, full: i < f.self.ammo[k] })));
    const gap = 44, x0 = cx - ((all.length - 1) * gap) / 2; all.forEach((o, i) => { const x = x0 + i * gap, col = o.full ? (f.weapon === o.k ? AMBER : GREEN) : '#24423a'; this.path(c, [[x, 238], [x + 9, 254], [x + 9, 306], [x + 15, 322], [x - 15, 322], [x - 9, 306], [x - 9, 254], [x, 238]], col, 3, o.full); if (!o.full) this.path(c, [[x - 12, 270], [x + 12, 294]], '#5a2a26', 4); });
    carried.forEach((k, i) => { const right = i % 2, x = right ? w - 14 : 14, col = f.weapon === k ? AMBER : GREEN; this.text(c, `${MISSILES[k].code} ${f.self.ammo[k]}`, x, 368, 50, col, right ? 'right' : 'left'); });
    this.text(c, 'HULL', 14, 440, 34, GREEN); this.text(c, String(Math.ceil(f.me.health * 100)), 14, 482, 42, f.me.health < 0.35 ? RED : GREEN); this.text(c, 'FLR', w - 14, 440, 34, GREEN, 'right'); this.text(c, String(f.self.flares), w - 14, 482, 42, GREEN, 'right');
  };

  /** F-35B, along the top of its one wide display. */
  private strip = (c: Pen, f: Flight, w: number, h: number): void => {
    c.fillStyle = BACK; c.fillRect(0, 0, w, h); const me = f.me, e = me.engine, y = h / 2 + 2, box = (x: number, l: number, s: string, on: boolean, colour = GREEN) => { c.fillStyle = on ? colour : '#0c211c'; c.fillRect(x, 8, l, h - 16); this.text(c, s, x + l / 2, y, 34, on ? '#03140c' : DIM, 'center'); };
    this.text(c, `ENG ${Math.round(62 + Math.min(1, e) * 37)}%`, 14, y, 40, e > 1.02 ? AMBER : GREEN); if (this.type !== 'b21' && this.type !== 'osprey') box(270, 130, 'BURN', e > 1.02, AMBER); box(412, 130, 'GEAR', me.gear >= 1, me.gear > 0 && me.gear < 1 ? AMBER : GREEN); if (JETS[this.type].hovers) box(554, 130, 'HOVER', me.vtol > 0, me.vtol < 1 ? AMBER : GREEN); else if (this.type === 'b21') box(554, 130, 'BAY', f.self.ammo.some((n) => n > 0), GREEN); else box(554, 130, 'HOOK', me.hook, GREEN);
    this.text(c, `HULL ${Math.ceil(me.health * 100)}`, 700, y, 34, me.health < 0.35 ? RED : GREEN); this.text(c, `${me.g.toFixed(1)}G`, w - 14, y, 40, WHITE, 'right');
  };
  /** F-35B, along the bottom: speed, height, climb, and which way the nozzle points. */
  private lift = (c: Pen, f: Flight, w: number, h: number): void => {
    c.fillStyle = BACK; c.fillRect(0, 0, w, h); const me = f.me, y = h / 2 + 2, vy = me.vel.y; this.text(c, 'KM/H', 14, y, 28, DIM); this.text(c, String(Math.round(len(me.vel) * 3.6)), 100, y, 50, WHITE); this.text(c, 'M', 262, y, 28, DIM); this.text(c, String(Math.round(me.pos.y)), 294, y, 50, WHITE);
    this.text(c, `${vy >= 0 ? '+' : '-'}${Math.abs(vy).toFixed(Math.abs(vy) < 10 ? 1 : 0)} M/S`, 470, y, 42, vy < -7 && me.gear > 0 ? RED : GREEN);
    // Side view: fan at the front, nozzle at the back, green once both carry the jet.
    const col = me.vtol >= 1 ? GREEN : me.vtol > 0 ? AMBER : DIM, a = (nozzleAngle(me.vtol) * Math.PI) / 180, x = 800; this.path(c, [[x - 80, 34], [x + 70, 34]], '#7f969c', 7); this.path(c, [[x + 70, 34], [x + 70 + Math.cos(a) * 32, 34 + Math.sin(a) * 32]], col, 11); if (me.vtol > 0.3) for (const k of [-46, -32, -18]) this.path(c, [[x + k, 42], [x + k, 42 + 26 * me.vtol]], col, 5);
    this.text(c, `${Math.round((a * 180) / Math.PI)}`, w - 14, y, 44, col, 'right');
  };

  /** Upper left: engines. */
  private engines = (c: Pen, f: Flight, w: number, h: number): void => {
    c.fillStyle = BACK; c.fillRect(0, 0, w, h); const e = f.me.engine, dry = Math.min(1, e), hot = e > 1.02;
    for (const [i, x] of [w * 0.27, w * 0.73].entries()) {
      const y = 96, R = 70, a0 = Math.PI * 0.75, a1 = a0 + Math.PI * 1.5; c.lineWidth = 15; c.strokeStyle = '#123229'; c.beginPath(); c.arc(x, y, R, a0, a1); c.stroke(); c.strokeStyle = hot ? AMBER : GREEN; c.beginPath(); c.arc(x, y, R, a0, a0 + (a1 - a0) * (0.25 + 0.75 * dry)); c.stroke();
      this.text(c, String(Math.round(62 + dry * 37 + i * 0.4)), x, y, 58, WHITE, 'center');
    }
    if (hot) { c.fillStyle = AMBER; c.fillRect(56, 190, w - 112, 54); this.text(c, 'BURNER', w / 2, 219, 46, '#1a1300', 'center'); } else this.text(c, `THR ${Math.round(f.throttle * 100)}`, w / 2, 219, 46, GREEN, 'center');
  };

  /** Upper right: standby attitude. */
  private standby = (c: Pen, f: Flight, w: number, h: number): void => {
    const q = f.me.rot, n = forward(q), bank = Math.atan2(right(q).y, up(q).y), pitch = Math.asin(clamp(n.y, -1, 1)), k = 170; c.save(); c.translate(w / 2, h / 2); c.rotate(bank); c.translate(0, pitch * k);
    c.fillStyle = '#1b5f9e'; c.fillRect(-500, -900, 1000, 900); c.fillStyle = '#5d4327'; c.fillRect(-500, 0, 1000, 900); this.path(c, [[-500, 0], [500, 0]], WHITE, 3); for (let i = -8; i <= 8; i++) if (i) { const l = i % 2 ? 18 : 36; this.path(c, [[-l, (-i * k * Math.PI) / 18], [l, (-i * k * Math.PI) / 18]], WHITE, 2); } c.restore();
    this.path(c, [[w / 2 - 70, h / 2], [w / 2 - 26, h / 2], [w / 2 - 14, h / 2 + 12]], AMBER, 5); this.path(c, [[w / 2 + 70, h / 2], [w / 2 + 26, h / 2], [w / 2 + 14, h / 2 + 12]], AMBER, 5);
    c.fillStyle = 'rgba(3,8,10,0.75)'; c.fillRect(0, h - 54, w, 54); this.text(c, String(Math.round(len(f.me.vel) * 3.6)), 10, h - 25, 46, WHITE); this.text(c, String(Math.round(f.me.pos.y)), w - 10, h - 25, 46, WHITE, 'right');
  };

  /** F-16, beside the control panel: weapons and flares in green letters. */
  private data = (c: Pen, f: Flight, w: number, h: number): void => {
    c.fillStyle = BACK; c.fillRect(0, 0, w, h); const line = (y: number, a: string, b: string, col = GREEN) => { this.text(c, a, 14, y, 46, col); this.text(c, b, w - 14, y, 46, col, 'right'); };
    const caps = loadoutStats(f.roster.get(f.me.id)?.type ?? this.type, f.roster.get(f.me.id)?.loadout ?? preset(this.type, 'air')).caps, arms = WEAPONS.filter((k) => caps[k] > 0), other = arms[(arms.indexOf(f.weapon) + 1) % Math.max(1, arms.length)];
    line(38, arms.length ? `>${MISSILES[f.weapon].code} ${f.self.ammo[f.weapon]}` : ' EMPTY', arms.length > 1 ? `${MISSILES[other].code} ${f.self.ammo[other]}` : ''); line(100, this.type === 'b21' ? ` THR ${Math.round(f.throttle * 100)}` : ` GUN ${f.self.jammed ? 'HOT' : Math.round((1 - f.self.gunHeat) * 100)}`, `FLR ${f.self.flares}`, f.self.jammed && this.type !== 'b21' ? RED : GREEN); line(162, ' HULL', `${Math.ceil(f.me.health * 100)}%`, f.me.health < 0.35 ? RED : GREEN);
  };

  /** Where a direction seen from the eye crosses the combiner glass, in texture pixels. */
  private onGlass(d: Vec3, w: number, h: number): [number, number] | null {
    const g = this.seat.glass!, uy = g.y1 - g.y0, uz = g.z1 - g.z0, t = (g.y0 * uz - g.z0 * uy) / (d.y * uz - d.z * uy); if (!(t > 0) || t > 40) return null;
    return [(0.5 + (t * d.x) / (2 * g.half)) * w, (1 - (t * d.y - g.y0) / uy) * h];
  }
  /** The head-up display. Its horizon, flight path marker and target box line up with the world outside. */
  private headUp = (c: Pen, f: Flight, w: number, h: number): void => {
    c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(60,170,100,0.012)'; c.fillRect(0, 0, w, h); c.lineCap = 'round';
    const me = f.me, head = this.heading(me.rot), G = '#28ff6a', speed = len(me.vel), at = (d: Vec3) => this.onGlass(unrotate(me.rot, d), w, h);
    const sky = (az: number, el: number) => at(v3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))), D = Math.PI / 180;
    for (let p = -80; p <= 80; p += 5) {
      const o = (p ? 4.4 : 9) * D, a = sky(head - o, p * D), b = sky(head - 1.6 * D, p * D), e = sky(head + 1.6 * D, p * D), g = sky(head + o, p * D); if (!a || !b || !e || !g) continue;
      if (Math.min(a[1], g[1]) < 150 && Math.abs(g[0] - a[0]) > Math.abs(g[1] - a[1]) || Math.max(a[1], g[1]) < -40 || Math.min(a[1], g[1]) > h + 40) continue; c.setLineDash(p < 0 ? [14, 12] : []); this.path(c, [a, b], G, 5); this.path(c, [e, g], G, 5); c.setLineDash([]); if (p) this.text(c, String(Math.abs(p)), g[0] + 8, g[1], 32, G);
    }
    const gun = this.onGlass(v3(0, 0, 1), w, h)!; this.path(c, [[gun[0] - 24, gun[1]], [gun[0] - 8, gun[1]]], G, 6); this.path(c, [[gun[0] + 8, gun[1]], [gun[0] + 24, gun[1]]], G, 6); this.path(c, [[gun[0], gun[1] - 22], [gun[0], gun[1] - 8]], G, 6);
    const path = speed > 20 ? at(me.vel) : null; if (path) { this.ring(c, path[0], path[1], 16, G, 5); this.path(c, [[path[0] - 40, path[1]], [path[0] - 16, path[1]]], G, 5); this.path(c, [[path[0] + 16, path[1]], [path[0] + 40, path[1]]], G, 5); this.path(c, [[path[0], path[1] - 32], [path[0], path[1] - 16]], G, 5); }
    const t = f.snap.jets.find((j) => j.id === f.target && j.alive), site = t ? undefined : groundIn(f.snap).find((s) => s.id === f.target && s.health > 0), spot = t?.pos ?? (site && siteCentre(site)) ?? soldiersIn(f.snap, f.roster.get(me.id)?.team ?? 0, me.pos).find((s) => s.id === f.target)?.pos, box = spot ? at(sub(spot, me.pos)) : null; if (box) { const s = 36; c.strokeStyle = G; c.lineWidth = 5; c.strokeRect(box[0] - s, box[1] - s, s * 2, s * 2); if (f.self.lockTarget === f.target && f.self.lock >= 1) this.path(c, [[box[0], box[1] - s * 1.5], [box[0] + s * 1.5, box[1]], [box[0], box[1] + s * 1.5], [box[0] - s * 1.5, box[1]], [box[0], box[1] - s * 1.5]], G, 5); }
    // Speed and height near the top corners, clear of the target; heading along the bottom.
    this.text(c, String(Math.round(speed * 3.6)), 14, 60, 62, G); this.text(c, String(Math.round(me.pos.y)), w - 14, 60, 62, G, 'right'); this.text(c, `${me.g.toFixed(1)}G`, 14, 116, 40, G); this.text(c, `${MISSILES[f.weapon].code} ${f.self.ammo[f.weapon]}`, w - 14, 116, 40, G, 'right');
    const hy = h - 78, step = w / 26; for (let i = -14; i <= 14; i++) { const deg = Math.round(head / D) + i; if (deg % 5) continue; const x = w / 2 + (deg - head / D) * step; if (x < 40 || x > w - 40) continue; this.path(c, [[x, hy], [x, hy - (deg % 10 ? 12 : 22)]], G, 5); if (!(deg % 10)) this.text(c, String((((deg % 360) + 360) % 360) / 10).padStart(2, '0'), x, hy + 30, 40, G, 'center'); }
    this.path(c, [[w / 2, hy - 28], [w / 2 - 12, hy - 46], [w / 2 + 12, hy - 46], [w / 2, hy - 28]], G, 5);
  };
}
/** Turn the pilot's head toward the point being steered for, within what a neck can do. Returns the view's rotation. */
export function headTurn(rot: Quat, look: Vec3): Quat {
  const d = unrotate(rot, look), yaw = clamp(Math.atan2(d.x, d.z) * 0.8, -2.5, 2.5), pitch = clamp(Math.asin(clamp(d.y / Math.max(1e-6, len(d)), -1, 1)) * 0.8, -0.7, 1.35) - 0.16;
  return qMul(qMul(rot, qAxis(v3(0, 1, 0), yaw)), qAxis(v3(1, 0, 0), -pitch));
}
