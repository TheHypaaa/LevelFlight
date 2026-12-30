import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Quat, type Vec3, add, qAxis, qMul, rotate, v3 } from '@levelflight/shared';
import type { Motion } from '../src/view/jets.ts';
import { BAY_PARTS, LIFT_PARTS, SHELF_PARTS, SIDE_BAY_PARTS, SIDE_NOZZLES, TWIN_BAY_PARTS, nozzleAngle, nozzleExit, sideNozzleAngle } from '../src/view/swivel.ts';

interface Node { name: string; children?: number[]; rotation?: number[]; translation?: number[] }
const nodesOf = (file: string): Node[] => { const d = readFileSync(new URL(`../public/models/${file}`, import.meta.url)); return JSON.parse(d.toString('utf8', 20, 20 + d.readUInt32LE(12))).nodes; };

/** Where a node is and which way it points, with the lift parts turned the way the game turns them. */
function place(nodes: Node[], name: string, vtol: number): { pos: Vec3; rot: Quat } {
  const turns = new Map([...LIFT_PARTS, ...SIDE_NOZZLES]); let i = nodes.findIndex((n) => n.name === name), pos = v3(), rot: Quat = { x: 0, y: 0, z: 0, w: 1 };
  while (i >= 0) {
    const n = nodes[i], [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], t = n.translation ?? [0, 0, 0], by = turns.get(n.name);
    const own = qMul({ x, y, z, w }, qAxis(v3(1, 0, 0), ((by?.({ vtol } as Motion) ?? 0) * Math.PI) / 180));
    pos = add(rotate(own, pos), v3(t[0], t[1], t[2])); rot = qMul(own, rot); i = nodes.findIndex((p) => p.children?.includes(i));
  }
  return { pos, rot };
}

describe.each(['f35b.glb', 'f35b_lod1.glb'])('the nozzle in %s', (file) => {
  const nodes = nodesOf(file), rest = place(nodes, 'Exhaust', 0);
  // The game's table has eleven steps with straight lines between them, which is up to 5 cm off the real curve.
  it.each([0, 0.3, 0.5, 0.75, 1])('swings down, never sideways, with the lift %f open', (vtol) => {
    const { pos } = place(nodes, 'Exhaust', vtol), out = nozzleExit(nozzleAngle(vtol));
    expect(Math.abs(pos.x)).toBeLessThan(0.02); expect(Math.abs(pos.y - out.y)).toBeLessThan(0.06); expect(Math.abs(pos.z - out.z)).toBeLessThan(0.06);
  });
  it('ends well below where it started', () => { expect(place(nodes, 'Exhaust', 1).pos.y).toBeLessThan(rest.pos.y - 1.4); });
});

describe.each(['av8b.glb', 'av8b_lod1.glb'])('the four nozzles in %s', (file) => {
  const nodes = nodesOf(file);
  it.each(SIDE_NOZZLES.map(([name]) => name))('%s swings straight down about its hinge', (name) => {
    const exit = name.replace('JetNozzle', 'Exhaust'), hinge = place(nodes, `${name}_hinge`, 0).pos;
    const rest = place(nodes, exit, 0).pos, down = place(nodes, exit, 1).pos, reach = Math.hypot(rest.y - hinge.y, rest.z - hinge.z);
    expect(sideNozzleAngle(1)).toBe(90); expect(rest.z).toBeLessThan(hinge.z - 0.4); expect(Math.abs(rest.y - hinge.y)).toBeLessThan(0.02);
    expect(down.x).toBeCloseTo(rest.x, 2); expect(down.y).toBeCloseTo(hinge.y - reach, 2); expect(down.z).toBeCloseTo(hinge.z, 1);
  });
});

describe.each(['f35b.glb', 'j50.glb'])('the weapon bay doors in %s', (file) => {
  const nodes = nodesOf(file);
  it.each(BAY_PARTS.map(([name, by]) => [name, by({ bay: 1 } as Motion)] as const))('%s is in the model and opens to its own side', (name, turn) => {
    expect(nodes.some((n) => n.name === name)).toBe(true); expect(Math.abs(turn)).toBeGreaterThan(90);
    const [, , inner, side] = /^(WeaponDoor)_(Inner|Outer)_([LR])$/.exec(name)!; expect(Math.sign(turn)).toBe((inner === 'Inner' ? 1 : -1) * (side === 'L' ? 1 : -1));
  });
});

describe("the J-50's side bay doors", () => {
  const nodes = nodesOf('j50.glb');
  it.each(SIDE_BAY_PARTS.map(([name, by]) => [name, by({ bay: 1 } as Motion)] as const))('%s is in the model and opens to its own side', (name, turn) => {
    expect(nodes.some((n) => n.name === name)).toBe(true); expect(Math.abs(turn)).toBeGreaterThan(70); expect(Math.sign(turn)).toBe(name.endsWith('L') ? -1 : 1);
  });
});

describe("the YF-23's weapon bay doors", () => {
  const nodes = nodesOf('yf23.glb');
  it.each(TWIN_BAY_PARTS.map(([name, by]) => [name, by({ bay: 1 } as Motion)] as const))('%s is in the model and opens to its own side', (name, turn) => {
    expect(nodes.some((n) => n.name === name)).toBe(true); expect(Math.abs(turn)).toBeGreaterThan(90); expect(Math.sign(turn)).toBe(name.endsWith('L') ? -1 : 1);
  });
});

describe.each(['b21.glb', 'b21_lod1.glb'])('the bomb bay in %s', (file) => {
  const nodes = nodesOf(file);
  it.each(SHELF_PARTS.map(([name, by]) => [name, by({ bay: 1 } as Motion)] as const))('%s is hinged on its own side and hangs below the hull when open', (name, turn) => {
    const hinge = place(nodes, `${name}_hinge`, 0), left = name.endsWith('L') ? 1 : -1; expect(nodes.some((n) => n.name === name)).toBe(true); expect(Math.sign(hinge.pos.x)).toBe(left);
    // A point on the door, a metre in from its hinge
    const inward = rotate({ x: -hinge.rot.x, y: -hinge.rot.y, z: -hinge.rot.z, w: hinge.rot.w }, v3(-left, 0, 0)), at = rotate(qMul(hinge.rot, qAxis(v3(1, 0, 0), (turn * Math.PI) / 180)), inward);
    expect(at.y).toBeLessThan(-0.9);
  });
  it('has its bombs in it', () => { expect(nodes.some((n) => n.name === 'Missiles')).toBe(true); });
});
