import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOZZLE_TURN } from '@levelflight/shared';

/** Corner points of a part, in metres from the point it turns about. X is the hinge line, Z points aft. */
function points(file: string, name: string): number[][] {
  const d = readFileSync(new URL(`../public/models/${file}`, import.meta.url)), size = d.readUInt32LE(12), g = JSON.parse(d.toString('utf8', 20, 20 + size)), bin = 28 + size;
  const part = g.nodes.find((n: { name: string }) => n.name === name), hinge = g.nodes.find((n: { name: string }) => n.name === `${name}_hinge`);
  expect(part.translation ?? [0, 0, 0]).toEqual([0, 0, 0]); expect(hinge.children).toContain(g.nodes.indexOf(part));
  return g.meshes[part.mesh].primitives.flatMap((p: { attributes: { POSITION: number } }) => {
    const a = g.accessors[p.attributes.POSITION], v = g.bufferViews[a.bufferView], from = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? 12;
    return Array.from({ length: a.count }, (_, i) => [0, 4, 8].map((k) => d.readFloatLE(from + i * step + k)));
  });
}

/** What lies ahead of the hinge slides inside the body. It only stays closed if it is round about the hinge and reaches further than the nozzle turns. */
describe.each([
  ['su57.glb', 'Nozzle_L', true], ['su57.glb', 'Nozzle_R', true],
  ['f22.glb', 'Nozzle_Upper_L', false], ['f22.glb', 'Nozzle_Upper_R', false], ['f22.glb', 'Nozzle_Lower_L', false], ['f22.glb', 'Nozzle_Lower_R', false],
  ['j50.glb', 'Nozzle_Upper_L', false], ['j50.glb', 'Nozzle_Upper_R', false], ['j50.glb', 'Nozzle_Lower_L', false], ['j50.glb', 'Nozzle_Lower_R', false],
] as const)('in %s, %s', (file, name, ball) => {
  const ahead = points(file, name).filter((p) => p[2] < -0.01), reach = (p: number[]) => Math.hypot(ball ? p[0] : 0, p[1], p[2]);
  it('is round about its hinge', () => {
    const rings = new Map<string, number[]>(); for (const p of ahead) { const key = ball ? '' : p[0].toFixed(2); rings.set(key, [...(rings.get(key) ?? []), reach(p)]); }
    for (const r of rings.values()) expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.005);
  });
  it('reaches far enough into the body', () => { expect(Math.max(...ahead.map((p) => Math.asin(-p[2] / reach(p)) * 180 / Math.PI))).toBeGreaterThan(NOZZLE_TURN); });
});
