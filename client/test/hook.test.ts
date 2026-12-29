import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hookStep } from '../src/view/hook.ts';

interface Gltf { nodes: { name: string }[]; animations: { name: string; channels: { target: { node: number } }[] }[] }
const load = (file: string): Gltf => { const d = readFileSync(new URL(`../public/models/${file}`, import.meta.url)); return JSON.parse(d.toString('utf8', 20, 20 + d.readUInt32LE(12))); };
const moved = (model: Gltf): string[] => model.animations.find((a) => a.name === 'Hook')!.channels.map((c) => model.nodes[c.target.node].name).sort();

describe("the J-50's arrestor hook", () => {
  it('has a clip that moves the hook and both halves of its fairing', () => {
    expect(moved(load('j50.glb'))).toEqual(['HookDoor_L', 'HookDoor_R', 'TailHook']);
  });
  it('takes over a second to come down, and stops at both ends', () => {
    let at = 0, frames = 0; while (at < 1) { at = hookStep(at, true); frames++; }
    expect(frames).toBeGreaterThan(60); expect(frames).toBeLessThan(120); expect(hookStep(1, true)).toBe(1); expect(hookStep(0, false)).toBe(0);
  });
});

describe.each(['fa18f.glb', 'typhoon.glb', 'rafale.glb', 'rafalec.glb', 'gripen.glb'])('the arrestor hook in %s', (file) => {
  it('lies in the open, so its clip moves nothing else', () => { expect(moved(load(file))).toEqual(['TailHook']); });
});
