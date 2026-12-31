/** The moving parts of the helicopters and the tiltrotor: rotors that spin and the gun turret. The parts turn about their own x axis in the model file. */
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Turret } from '@levelflight/shared';

/** Radians per second. Positive is anticlockwise from above, or from the side the tail rotor sits on. */
const SPIN: Record<string, number> = { Rotor_Main: 30, Rotor_Tail: 67, Rotor_Lower: 29, Rotor_Upper: -29, Rotor_R: 25, Rotor_L: -25 };
/** The Ka-52's gun hangs on its right side, so the hull stops it from being drawn any further to the left, in radians. */
const HULL = -0.12;

interface Part { node: TransformNode; rest: Quaternion; angle: (clock: number, t: Turret) => number }
/** Null for anything without a rotor. `clock` counts seconds and may start anywhere. */
export function rotorParts(nodes: Map<string, TransformNode>): ((clock: number, turret: Turret) => void) | null {
  const parts: Part[] = [], add = (name: string, angle: Part['angle']) => { const node = nodes.get(name); if (node) parts.push({ node, rest: node.rotationQuaternion?.clone() ?? Quaternion.Identity(), angle }); };
  for (const [name, rate] of Object.entries(SPIN)) add(name, (clock) => (clock * rate) % (Math.PI * 2));
  if (!parts.length) return null;
  const onSide = nodes.has('Rotor_Lower'); add('GunTurret', (_, t) => -(onSide ? Math.max(HULL, t.yaw) : t.yaw)); add('GunMount', (_, t) => -t.pitch);
  const turn = new Quaternion();
  return (clock, turret) => { for (const p of parts) { const a = p.angle(clock, turret) / 2; turn.set(Math.sin(a), 0, 0, Math.cos(a)); p.rest.multiplyToRef(turn, (p.node.rotationQuaternion ??= new Quaternion())); } };
}
