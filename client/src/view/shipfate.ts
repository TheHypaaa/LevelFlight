/** What battle does to the ships: fires on deck as they are worn down, then a list, and the way to the bottom. */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { type ShipKind, type ShipSite, type ShipSnap, type Vec3, clamp, smoothstep, v3 } from '@levelflight/shared';
import type { Effects } from './effects.ts';

/** Where fires break out, in ship axes, and how far health has to fall for each. */
const FIRES: Record<ShipKind, { at: Vec3; below: number; size: number }[]> = {
  carrier: [{ at: v3(24, 21, 40), below: 0.7, size: 1 }, { at: v3(-24, 21, -70), below: 0.45, size: 1.3 }, { at: v3(8, 21, 95), below: 0.25, size: 1.7 }],
  destroyer: [{ at: v3(0, 11, -34), below: 0.55, size: 0.7 }, { at: v3(0, 14, 22), below: 0.25, size: 1 }],
};
const SINK: Record<ShipKind, { list: number; trim: number; time: number; depth: number }> = {
  carrier: { list: 0.5, trim: 0.11, time: 46, depth: 95 }, destroyer: { list: 0.75, trim: 0.3, time: 24, depth: 60 },
};
/** Height, list and trim of a ship, `t` seconds after it was sunk. */
export function sinking(kind: ShipKind, t: number): { y: number; list: number; trim: number; gone: boolean } {
  if (t < 0) return { y: 0, list: 0, trim: 0, gone: false };
  const s = SINK[kind], k = clamp(t / s.time, 0, 1); return { y: -s.depth * k ** 2.1, list: s.list * smoothstep(0, 0.75, k), trim: s.trim * smoothstep(0.1, 0.9, k), gone: k >= 1 };
}

export class ShipFates {
  private roots: Map<number, TransformNode>; private effects: Effects;
  /** `roots` holds the node that carries everything drawn for a ship, by ship id. */
  constructor(roots: Map<number, TransformNode>, effects: Effects) { this.roots = roots; this.effects = effects; }
  /** Ships as they are now. Pass none to put every ship back on the surface. */
  update(ships: (ShipSite & ShipSnap)[], dt: number): void {
    if (!ships.length) { for (const n of this.roots.values()) if (n.position.y !== 0 || !n.isEnabled()) { n.position.y = 0; n.rotation.x = n.rotation.z = 0; n.setEnabled(true); } return; }
    for (const s of ships) {
      const n = this.roots.get(s.id); if (!n) continue; const p = sinking(s.kind, s.sunkFor), side = s.id % 2 ? 1 : -1;
      n.setEnabled(!p.gone); n.position.y = p.y; n.rotation.z = p.list * side; n.rotation.x = -p.trim; if (p.gone) continue;
      const m = n.computeWorldMatrix(true);
      for (const f of FIRES[s.kind]) { const at = Vector3.TransformCoordinatesFromFloatsToRef(f.at.x, f.at.y, f.at.z, m, new Vector3()); if (s.health < f.below && at.y > 1) this.effects.shipFire(at, f.size * (s.sunkFor >= 0 ? 1.4 : 1), dt); }
    }
  }
}
