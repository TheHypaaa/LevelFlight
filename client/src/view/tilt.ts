/** The Thunder's moving parts: engine pods that tilt with their rotors, wheels, and the weapon bay with its nose tubes. All turn about their own x axis in the model file. */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Motion } from './jets.ts';

const DEG = Math.PI / 180;
/** Rotor speed in the air, in radians per second. The two turn against each other. */
const SPIN = 34;
/** With the wheels down the pods stay at least this far up, or the blades would reach the ground. */
const CLEAR = 0.65;
/** How far the launchers slide out through the open doors, in metres. */
const OUT = 0.72;

/** Where the parts are right now. The bay goes from 0, shut, to 1, open. */
interface Pose { tilt: number; spin: number; pace: number; gear: number; bay: number }
interface Level { turning: { node: TransformNode; rest: Quaternion; angle: (p: Pose) => number }[]; sliding: { node: TransformNode; rest: Vector3; along: Vector3 }[]; blur: TransformNode[]; legs: TransformNode[] }

const share = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));
const TURNING: [string, Level['turning'][number]['angle']][] = [
  ['Nacelle_L', (p) => p.tilt * 90 * DEG], ['Nacelle_R', (p) => p.tilt * 90 * DEG], ['Rotor_L', (p) => p.spin], ['Rotor_R', (p) => -p.spin],
  ['Leg_L', (p) => (1 - p.gear) * -105 * DEG], ['Leg_R', (p) => (1 - p.gear) * -105 * DEG], ['Leg_Nose', (p) => (1 - p.gear) * -90 * DEG],
  // The doors are open before the launchers move, and shut after them
  ['MissileDoor_L', (p) => share(p.bay, 0, 0.5) * 72 * DEG], ['MissileDoor_R', (p) => share(p.bay, 0, 0.5) * -72 * DEG], ['NoseHatch', (p) => share(p.bay, 0, 0.5) * -28 * DEG],
];

/** Null for anything but a tiltrotor. `levels` are the nodes of each version of the model, and `show` moves the one in sight. */
export function tiltParts(levels: Map<string, TransformNode>[]): ((m: Motion, show: number) => void) | null {
  if (!levels[0].has('Nacelle_L')) return null;
  const parts = levels.map((nodes): Level => {
    const found = (names: string[]) => names.flatMap((n) => nodes.get(n) ?? []);
    return {
      turning: TURNING.flatMap(([name, angle]) => { const node = nodes.get(name); return node ? [{ node, angle, rest: node.rotationQuaternion?.clone() ?? Quaternion.Identity() }] : []; }),
      sliding: found(['Rack_L', 'Rack_R']).map((node) => ({ node, rest: node.position.clone(), along: Vector3.Right().applyRotationQuaternion(node.rotationQuaternion ?? Quaternion.Identity()) })),
      blur: found(['LeftDisc', 'RightDisc']), legs: found(['Leg_L', 'Leg_R', 'Leg_Nose']),
    };
  });
  const pose: Pose = { tilt: -1, spin: 0, pace: 0, gear: 1, bay: 0 }, turn = new Quaternion(); let clock = 0;
  return (m, show) => {
    const now = m.clock ?? 0, dt = Math.max(0, Math.min(0.1, now - clock)), up = Math.max(m.vtol, m.gear * CLEAR); clock = now;
    pose.tilt = pose.tilt < 0 ? up : pose.tilt + (up - pose.tilt) * (1 - Math.exp(-dt * 7)); pose.gear = m.gear; pose.bay += Math.max(-dt * 1.6, Math.min(dt * 3.5, (m.bay ?? 0) - pose.bay));
    pose.pace += (Math.min(1, m.engine * 4) - pose.pace) * (1 - Math.exp(-dt * 1.5)); pose.spin = (pose.spin + SPIN * pose.pace * dt) % (Math.PI * 2);
    const l = parts[show];
    for (const p of l.turning) { const a = p.angle(pose) / 2; turn.set(Math.sin(a), 0, 0, Math.cos(a)); p.rest.multiplyToRef(turn, (p.node.rotationQuaternion ??= new Quaternion())); }
    for (const s of l.sliding) s.rest.addToRef(s.along.scale(share(pose.bay, 0.4, 1) * OUT), s.node.position);
    const quick = pose.pace > 0.3; for (const b of l.blur) if (b.isEnabled(false) !== quick) b.setEnabled(quick);
    for (const g of l.legs) if (g.isEnabled(false) !== m.gear > 0) g.setEnabled(m.gear > 0); // Nobody sees them behind closed doors
  };
}
