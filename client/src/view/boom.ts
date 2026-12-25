/** The tanker's boom: a beam that turns about its root under the tail, with a tube that slides out to the jet behind. */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { type JetSnap, TANKER, type Vec3, add, offContact, scale, sub, unrotate, up, v3 } from '@levelflight/shared';

/** Length with the tube all the way in and out, in metres. */
const SHORT = 12, LONG = 22;
/** Waiting for a jet: pointed at where one belongs, but not all the way there. */
const READY = add(TANKER.contact, v3(0, 3.4, 5));
/** How close a jet has to be, in metres, for the boom to come down. */
const NEAR = 260;

/** Where the boom should point, seen from the tanker, or null to fold it away. The jet that is being refuelled comes first. */
export function boomGoal(tanker: Pick<JetSnap, 'pos' | 'rot'>, jets: JetSnap[]): Vec3 | null {
  let ready = false;
  for (const j of jets) {
    if (!j.alive) continue; const off = offContact(tanker, j.pos); if (Math.abs(off.x) > NEAR || Math.abs(off.y) > NEAR || off.z < -NEAR || off.z > 30) continue;
    if (j.fuelling) return unrotate(tanker.rot, sub(add(j.pos, scale(up(j.rot), 1.1)), tanker.pos)); // Just behind the canopy
    ready ||= j.gear === 0 && Math.hypot(off.x, off.y) < 60;
  }
  return ready ? READY : null;
}

/** Null for anything without a boom. The result moves it a little closer to its goal on every call. */
export function boomParts(nodes: Map<string, TransformNode>): ((goal: Vec3 | null) => void) | null {
  const boom = nodes.get('Boom'), tube = nodes.get('BoomTube'); if (!boom || !tube) return null;
  const root = boom.position.clone(), rest = new Vector3(0, 0, -1), folded = new Vector3(0, 0, -SHORT), tip = folded.clone(), want = new Vector3(), dir = new Vector3(), turn = new Quaternion();
  return (goal) => {
    if (goal) want.set(-goal.x, goal.y, goal.z).subtractInPlace(root); else want.copyFrom(folded); // In the file x points left
    Vector3.LerpToRef(tip, want, goal ? 0.09 : 0.04, tip); const reach = tip.length(); tip.scaleToRef(1 / reach, dir); Quaternion.FromUnitVectorsToRef(rest, dir, turn);
    for (const n of [boom, tube]) (n.rotationQuaternion ??= new Quaternion()).copyFrom(turn);
    dir.scaleToRef(Math.max(0, Math.min(LONG, reach) - SHORT), tube.position).addInPlace(root);
  };
}
