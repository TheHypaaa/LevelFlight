/** The moving parts of a carrier's deck: arresting wires, blast deflectors, catapult shuttles and the landing light. */
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import {
  ANGLE, APPROACHES, CARRIERS, CATAPULTS, type Carrier, DECK_ANGLE, DECK_HEIGHT, GEAR_HEIGHT, type JetSnap, MODE, SHIPS, type Vec3, WIRES, add, deckLift, forward, fromAngle, fromShip, guide, qAxis, rotate, scale, toShip, v3,
} from '@levelflight/shared';
import type { Effects } from './effects.ts';

interface Wire { left: Vector3; right: Vector3; rest: Vector3; at: Vector3; halves: [Mesh, Mesh] }
interface Ship { carrier: Carrier; wires: Wire[]; shields: { node: TransformNode; up: number }[]; shuttles: { mesh: Mesh; at: number }[]; ball: Mesh }
const REACH = 1.7 * (Math.PI / 180);

/** Turn a cable along the line between two points, both in its parent's axes. */
function aim(m: Mesh, a: Vector3, b: Vector3): void { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z; m.rotation.set(-Math.atan2(y, Math.hypot(x, z)), Math.atan2(x, z), 0); }

export class FlightDeck {
  readonly casters: Mesh[] = []; private ships: Ship[]; private wireMaster: Mesh;
  /** `roots` holds the node of each ship, by ship id. Everything here moves with it. */
  constructor(scene: Scene, roots: Map<number, TransformNode>) {
    const mat = (name: string, c: [number, number, number], rough: number, metal: number, glow?: [number, number, number]) => { const m = new PBRMaterial(name, scene); m.albedoColor = new Color3(...c); m.roughness = rough; m.metallic = metal; if (glow) m.emissiveColor = new Color3(...glow); return m; };
    const cable = mat('cable', [0.03, 0.03, 0.032], 0.5, 0.5), plate = mat('deflector', [0.2, 0.19, 0.18], 0.7, 0.3), red = mat('deflectoredge', [0.55, 0.06, 0.04], 0.6, 0), dark = mat('landinglight', [0.03, 0.035, 0.04], 0.7, 0.1), green = mat('datum', [0, 0.2, 0.05], 1, 0, [0.1, 3.4, 0.9]), amber = mat('ball', [0.3, 0.2, 0], 1, 0, [5, 2.6, 0.3]);
    this.wireMaster = CreateCylinder('wire', { height: 1, diameter: 0.11, tessellation: 6 }, scene); this.wireMaster.rotation.x = Math.PI / 2; this.wireMaster.bakeCurrentTransformIntoVertices(); this.wireMaster.material = cable; this.wireMaster.isVisible = false;
    this.ships = CARRIERS.map((carrier) => {
      const root = new TransformNode('flightdeck', scene); root.parent = roots.get(SHIPS.find((o) => o.kind === 'carrier' && o.team === carrier.team)!.id)!; root.position.y = DECK_HEIGHT;
      const put = (m: Mesh, mt: PBRMaterial, parent: TransformNode, x: number, y: number, z: number) => { m.material = mt; m.parent = parent; m.position.set(x, y, z); m.isPickable = false; m.receiveShadows = true; return m; };
      const box = (w: number, h: number, l: number, mt: PBRMaterial, parent: TransformNode, x: number, y: number, z: number) => put(CreateBox('box', { width: w, height: h, depth: l }, scene), mt, parent, x, y, z);
      const spot = (x: number, along: number) => { const p = fromAngle(v3(x, 0.1, along)); return new Vector3(p.x, p.y, p.z); };
      const wires = WIRES.map((w): Wire => { const make = () => { const m = this.wireMaster.clone('wire'); m.isVisible = true; m.isPickable = false; m.parent = root; return m; }; const rest = spot(0, w); return { left: spot(-ANGLE.halfWidth, w), right: spot(ANGLE.halfWidth, w), rest, at: rest.clone(), halves: [make(), make()] }; });
      for (const w of wires) this.string(w);
      // Each track has a node of its own, turned along it.
      const tracks = CATAPULTS.map((k) => { const n = new TransformNode('track', scene); n.parent = root; n.position.set(k.x, 0, k.z); n.rotation.y = k.turn; return n; });
      const shields = tracks.map((track) => {
        const node = new TransformNode('deflector', scene); node.parent = track; node.position.set(0, 0.05, -17.5);
        this.casters.push(box(11, 0.22, 4.6, plate, node, 0, 0, -2.3), box(11, 0.24, 0.3, red, node, 0, 0, -4.6)); for (const x of [-3.6, 0, 3.6]) this.casters.push(box(0.3, 0.3, 3.4, dark, node, x, -0.25, -2.1)); return { node, up: 0 };
      });
      const shuttles = tracks.map((track) => ({ mesh: box(0.7, 0.35, 2, plate, track, 0, 0.17, 5), at: 5 }));
      const light = new TransformNode('landinglight', scene); light.parent = root; light.position.set(-42, -2.6, -28); light.rotation.y = DECK_ANGLE;
      this.casters.push(box(1.5, 5, 0.5, dark, light, 0, 3, 0)); for (const x of [-3.6, -2.7, -1.8, 1.8, 2.7, 3.6]) put(CreateSphere('datum', { diameter: 0.6, segments: 8 }, scene), green, light, x, 3, -0.3);
      const ball = put(CreateSphere('ball', { diameter: 1.1, segments: 10 }, scene), amber, light, 0, 3, -0.35);
      return { carrier, wires, shields, shuttles, ball };
    });
  }
  private string(w: Wire): void {
    w.halves.forEach((m, i) => { const a = i ? w.right : w.left; Vector3.LerpToRef(a, w.at, 0.5, m.position); m.scaling.z = Vector3.Distance(a, w.at); aim(m, a, w.at); });
  }

  update(jets: JetSnap[], dt: number, eye: Vec3, effects: Effects): void {
    for (const s of this.ships) {
      const here = jets.filter((j) => j.alive && j.mode !== MODE.air && Math.abs(j.pos.x - s.carrier.x) < 200 && Math.abs(j.pos.z - s.carrier.z) < 200);
      s.wires.forEach((w, i) => {
        const j = here.find((o) => o.wire === i + 1);
        if (j) { const p = toShip(s.carrier, add(j.pos, rotate(j.rot, v3(0, 0.15 - GEAR_HEIGHT, -9)))); w.at.set(p.x, w.rest.y, p.z); }
        else if (Vector3.DistanceSquared(w.at, w.rest) > 1e-4) Vector3.LerpToRef(w.at, w.rest, 1 - Math.exp(-dt * 1.8), w.at); else return;
        this.string(w);
      });
      const near = here.filter((j) => j.mode === MODE.catapult || j.mode === MODE.stroke).map((j) => ({ j, l: toShip(s.carrier, j.pos) }));
      CATAPULTS.forEach((k, i) => {
        const along = (l: Vec3) => rotate(qAxis(v3(0, 1, 0), -k.turn), v3(l.x - k.x, 0, l.z - k.z)), on = near.map(({ j, l }) => ({ j, p: along(l) })).find(({ p }) => Math.abs(p.x) < 2.5 && p.z > -5 && p.z < k.length + 5), shield = s.shields[i];
        shield.up += Math.max(-dt * 0.5, Math.min(dt * 0.9, (on ? 1 : 0) - shield.up)); shield.node.rotation.x = shield.up * 0.95;
        const m = s.shuttles[i]; m.at += ((on ? on.p.z + 5 : 5) - m.at) * (on ? 1 : 1 - Math.exp(-dt * 1.5)); m.mesh.position.z = m.at;
        if (!on || dt <= 0) return; const riding = on.j.mode === MODE.stroke, p = rotate(qAxis(v3(0, 1, 0), k.turn), v3(0, 0.3, riding ? on.p.z - 4 - Math.random() * 14 : Math.random() * 60));
        effects.steam(fromShip(s.carrier, v3(k.x + p.x, p.y + deckLift(k.x + p.x, k.z + p.z).lift, k.z + p.z)), riding ? 1 : 0.35, scale(forward(on.j.rot), riding ? 6 : 0));
      });
      // The amber light sits above the green row when the viewer is above the glide path.
      const a = APPROACHES.find((o) => o.kind === 'carrier' && o.team === s.carrier.team)!, g = guide(a, eye);
      s.ball.position.y = 3 + Math.max(-1, Math.min(1, g.highAngle / REACH)) * 2.1;
    }
  }
}
