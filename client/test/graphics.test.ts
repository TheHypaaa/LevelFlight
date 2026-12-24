import { readFileSync } from 'node:fs';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { packModel } from '../pack.ts';
import { automatic, guess, slower } from '../src/device.ts';
import { Adapt, STEPS, type Step } from '../src/view/adapt.ts';

/** Runs a made-up device for a while. `cost` says how long a frame takes with these steps taken. */
function run(cost: (on: Record<Step, number>) => number, seconds = 60): { on: Record<Step, number>; struggled: number } {
  const on = { scale: 0, mirror: 0, shadows: 0 }; let struggled = 0, now = 1000; const a = new Adapt(STEPS, (s, yes) => { on[s] += yes ? 1 : -1; }, () => { struggled++; });
  for (const end = now + seconds * 1000; now < end; now += cost(on)) a.frame(now); return { on, struggled };
}

describe('keeping the game smooth', () => {
  it('leaves a fast device alone', () => expect(run(() => 16.7)).toEqual({ on: { scale: 0, mirror: 0, shadows: 0 }, struggled: 0 }));
  it('stops as soon as it is smooth', () => { const r = run((o) => 28 / 1.3 ** o.scale); expect(r.on).toEqual({ scale: 2, mirror: 0, shadows: 0 }); expect(r.struggled).toBe(0); });
  it('takes everything back on a 30 Hz screen, and does not call it slow', () => expect(run(() => 33.3)).toEqual({ on: { scale: 0, mirror: 0, shadows: 0 }, struggled: 0 }));
  it('drops shadows when the processor is the limit, and keeps the picture sharp', () => expect(run((o) => (o.shadows ? 18 : 30)).on).toEqual({ scale: 0, mirror: 0, shadows: 1 }));
  it('says so once when nothing is enough', () => expect(run((o) => 90 * 0.85 ** (o.scale + o.mirror + o.shadows), 200)).toEqual({ on: { scale: 4, mirror: 1, shadows: 1 }, struggled: 1 }));
  it('ignores pauses', () => { let steps = 0, now = 0; const a = new Adapt(STEPS, () => { steps++; }); for (let i = 0; i < 1000; i++) a.frame((now += i % 50 ? 16 : 2000)); expect(steps).toBe(0); });
});

describe('automatic graphics', () => {
  const phone = { phone: true, cores: 8, memory: 8 };
  it('knows phones', () => {
    expect(guess({ ...phone, gpu: 'Adreno (TM) 740' })).toBe('medium'); expect(guess({ ...phone, gpu: 'Apple GPU', cores: 4, memory: undefined })).toBe('medium');
    for (const gpu of ['Adreno (TM) 506', 'Adreno (TM) 610', 'Mali-G52', 'Mali-T830', 'PowerVR Rogue GE8320']) expect(guess({ ...phone, gpu })).toBe('low'); expect(guess({ ...phone, gpu: '', memory: 2 })).toBe('low');
  });
  it('knows computers', () => {
    const pc = { phone: false, cores: 8, memory: 8 }; expect(guess({ ...pc, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)' })).toBe('high'); expect(guess({ ...pc, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620)' })).toBe('medium');
    expect(guess({ ...pc, gpu: 'ANGLE (Intel, Intel(R) HD Graphics 520)' })).toBe('low'); expect(guess({ ...pc, gpu: '' })).toBe('medium'); expect(guess({ ...pc, gpu: 'Google SwiftShader' })).toBe('low');
  });
  it('remembers a device that was too slow, for two weeks', () => {
    const d = { ...phone, gpu: 'Adreno (TM) 740' }, note = slower('medium', 1000)!; expect(automatic(d, note, 2000)).toBe('low'); expect(automatic(d, note, 1000 + 15 * 864e5)).toBe('medium'); expect(slower('low', 0)).toBeNull();
    expect(automatic({ ...d, gpu: 'Mali-G52' }, { level: 'medium', at: 1000 }, 2000)).toBe('low');
  });
});

describe('packed models', () => {
  const read = async (b: Uint8Array) => { await MeshoptDecoder.ready; return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(b); };
  /** Triangles, and the corners of the box around everything, without the weapons that are left out. */
  const measure = (d: Document) => {
    let triangles = 0; const box = [9, 9, 9, -9, -9, -9].map((v) => v * 1e3);
    for (const n of d.getRoot().listNodes()) if (!/^AIM\d/.test(n.getName())) for (const p of n.getMesh()?.listPrimitives() ?? []) {
      triangles += p.getIndices()!.getCount() / 3; const a = p.getAttribute('POSITION')!, m = n.getWorldMatrix(), v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { const w = m[k] * v[0] + m[k + 4] * v[1] + m[k + 8] * v[2] + m[k + 12]; box[k] = Math.min(box[k], w); box[k + 3] = Math.max(box[k + 3], w); } }
    }
    return { triangles, box };
  };
  it('keep the shape and every part the game moves', async () => {
    const from = new Uint8Array(readFileSync(new URL('../public/models/f22.glb', import.meta.url))), to = await packModel('f22.glb', from, true), a = await read(from), b = await read(to), x = measure(a), y = measure(b);
    expect(to.length).toBeLessThan(from.length / 3); expect(y.triangles).toBe(x.triangles); y.box.forEach((v, i) => expect(v).toBeCloseTo(x.box[i], 2));
    const names = (d: Document) => d.getRoot().listNodes().map((n) => n.getName()).sort(); expect(names(b)).toEqual(names(a)); expect(b.getRoot().listAnimations().map((c) => c.getName())).toContain('Gear');
    const meshed = b.getRoot().listNodes().filter((n) => n.getMesh()).map((n) => n.getName()); for (const n of ['Rudder_L', 'Flaperon_R', 'Nozzle_Upper_L', 'Gear_Nose', 'GearDoor_Main_L', 'CanopyGlass', 'Cockpit']) expect(meshed).toContain(n); expect(meshed).not.toContain('Wing_L');
  });
});
