import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hookStep } from '../src/view/hook.ts';

interface Gltf { nodes: { name: string }[]; animations: { name: string; channels: { target: { node: number } }[] }[] }
const d = readFileSync(new URL('../public/models/j50.glb', import.meta.url)), model = JSON.parse(d.toString('utf8', 20, 20 + d.readUInt32LE(12))) as Gltf;

describe("the J-50's arrestor hook", () => {
  it('has a clip that moves the hook and both halves of its fairing', () => {
    const clip = model.animations.find((a) => a.name === 'Hook')!;
    expect(clip.channels.map((c) => model.nodes[c.target.node].name).sort()).toEqual(['HookDoor_L', 'HookDoor_R', 'TailHook']);
  });
  it('takes over a second to come down, and stops at both ends', () => {
    let at = 0, frames = 0; while (at < 1) { at = hookStep(at, true); frames++; }
    expect(frames).toBeGreaterThan(60); expect(frames).toBeLessThan(120); expect(hookStep(1, true)).toBe(1); expect(hookStep(0, false)).toBe(0);
  });
});
