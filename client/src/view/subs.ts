/** The submarines where they can be seen: on the surface, coming up and going down. And the sonar that helicopters lower to find them. */
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type JetSnap, SUB_LENGTH, type SeenSub, type Team, type Vec3, add, rotate, v3 } from '@levelflight/shared';
import type { Effects } from './effects.ts';
import { RANGE, type Ships } from './ships.ts';

const FILES: Record<Team, string> = { 0: 'virginia.glb', 1: 'yasen.glb' };
/** Deeper than this nothing of it shows, not even the masts. */
const HIDDEN = -16;
/** m/s at which the sonar goes down and comes up. */
const WINCH = 16;
interface Boat { root: TransformNode; prop: TransformNode | null; parts: { mesh: AbstractMesh; range: number }[]; was: number; owed: number }
interface Line { cable: AbstractMesh; ball: AbstractMesh; out: number }

export class Subs {
  private boats = new Map<Team, Boat>(); private lines = new Map<number, Line>(); private scene: Scene; private ships: Ships; private cable: Mesh; private ball: Mesh;
  constructor(scene: Scene, ships: Ships) {
    this.scene = scene; this.ships = ships; const m = new PBRMaterial('sonar', scene); m.albedoColor = new Color3(0.03, 0.032, 0.035); m.metallic = 0.2; m.roughness = 0.5;
    this.cable = CreateCylinder('cable', { diameter: 0.09, height: 1, tessellation: 5 }, scene); this.ball = CreateSphere('sonar', { diameter: 1, segments: 10 }, scene); this.ball.scaling.set(0.55, 1.3, 0.55); this.ball.bakeCurrentTransformIntoVertices();
    for (const x of [this.cable, this.ball]) { x.material = m; x.isPickable = false; x.setEnabled(false); }
  }
  /** Bring in the model of one team's boat. Returns what casts shadows. */
  async load(team: Team): Promise<AbstractMesh[]> {
    const masters = await this.ships.parts(FILES[team]), casters: AbstractMesh[] = []; if (!masters) return casters;
    const b: Boat = { root: new TransformNode(`sub-${team}`, this.scene), prop: null, parts: [], was: HIDDEN, owed: 0 };
    for (const { m, name, moving, pivot } of masters) {
      let parent = b.root; if (moving) { if (!b.prop) { b.prop = new TransformNode(name, this.scene); b.prop.parent = b.root; b.prop.position.copyFrom(pivot); } parent = b.prop; }
      const c = m.createInstance(name); c.parent = parent; c.isPickable = false; b.parts.push({ mesh: c, range: RANGE[name] ?? Infinity }); if (name !== 'Fine') casters.push(c);
    }
    b.root.setEnabled(false); this.boats.set(team, b); return casters;
  }
  sync(list: SeenSub[], dt: number, eye: Vec3, effects: Effects): void {
    for (const [team, b] of this.boats) {
      const s = list.find((o) => o.team === team), show = !!s && s.pos.y > HIDDEN; if (b.root.isEnabled(false) !== show) b.root.setEnabled(show); if (!s || !show) { b.was = HIDDEN; continue; }
      b.root.position.set(s.pos.x, s.pos.y, s.pos.z); b.root.rotation.set(-s.pitch, s.heading, 0); if (b.prop) b.prop.rotation.z += dt * (s.sunkFor < 0 ? 5 : 0);
      const far = Math.hypot(s.pos.x - eye.x, s.pos.y - eye.y, s.pos.z - eye.z) - SUB_LENGTH / 2; for (const p of b.parts) if (p.range < Infinity && p.mesh.isEnabled(false) !== far < p.range) p.mesh.setEnabled(far < p.range);
      // White water while the hull breaks through the surface, and when it sinks.
      const move = Math.abs(s.pos.y - b.was) / Math.max(1e-3, dt), wet = s.pos.y < -2 && s.pos.y > -13; if (dt > 0 && b.was > HIDDEN && wet) { b.owed += dt * Math.min(1, move / 2.5) * 46; while (b.owed >= 1) { b.owed--; const z = (Math.random() - 0.5) * SUB_LENGTH * 0.85, x = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3); effects.froth(v3(s.pos.x + Math.sin(s.heading) * z + Math.cos(s.heading) * x, 0, s.pos.z + Math.cos(s.heading) * z - Math.sin(s.heading) * x), 1); } }
      if (s.sunkFor > 0.5 && s.sunkFor < 34 && s.pos.y > -12) effects.shipFire(add(s.pos, v3(0, 5, 0)), 0.7, dt); b.was = s.pos.y;
    }
  }
  /** The sonar under one helicopter, on its way down or up. */
  dip(j: JetSnap, dt: number): void {
    let l = this.lines.get(j.id); const on = !!j.dipping && j.alive; if (!l) { if (!on) return; l = { cable: this.copy(this.cable), ball: this.copy(this.ball), out: 0 }; this.lines.set(j.id, l); }
    const from = add(j.pos, rotate(j.rot, v3(0, -1.5, -0.4))), full = from.y + 3; l.out = Math.max(0, Math.min(full, l.out + (on ? WINCH : -WINCH * 1.6) * dt)); const show = l.out > 0.3; l.cable.setEnabled(show); l.ball.setEnabled(show); if (!show) { if (!on) this.reel(j.id); return; }
    l.cable.position.set(from.x, from.y - l.out / 2, from.z); l.cable.scaling.y = l.out; l.ball.position.set(from.x, from.y - l.out, from.z);
  }
  private copy(m: Mesh): AbstractMesh { const c = m.createInstance(m.name); c.isPickable = false; return c; }
  private reel(id: number): void { const l = this.lines.get(id); if (!l) return; l.cable.dispose(); l.ball.dispose(); this.lines.delete(id); }
  /** Takes in the sonar of helicopters that are gone. */
  keep(ids: Set<number>): void { for (const id of [...this.lines.keys()]) if (!ids.has(id)) this.reel(id); }
  /** Show both boats and a sonar at a place, so that the graphics card gets ready for them. */
  preview(at: Vec3): void { for (const [t, b] of this.boats) { b.root.setEnabled(true); b.root.position.set(at.x + t * 30, at.y, at.z); for (const p of b.parts) p.mesh.setEnabled(true); } const l = { cable: this.copy(this.cable), ball: this.copy(this.ball), out: 1 }; for (const m of [l.cable, l.ball]) { m.setEnabled(true); m.position.set(at.x, at.y + 12, at.z); } this.lines.set(-1, l); }
  clear(): void { for (const id of [...this.lines.keys()]) this.reel(id); for (const b of this.boats.values()) { b.root.setEnabled(false); b.was = HIDDEN; b.owed = 0; } }
}
