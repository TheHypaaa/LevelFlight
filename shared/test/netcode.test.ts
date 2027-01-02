import { expect, it } from 'vitest';
import {
  DT, Interpolator, JETS, type PlayerInput, Predictor, SNAPSHOT_EVERY, Terrain, World, decodeInputs, decodeSnapshot, dist, encodeInputs, encodeSnapshot, neutralPlayerInput, norm, quantizeInput, rng, steerToward, takeoffInput, v3,
} from '../src/index.ts';

const terrain = new Terrain();

it('snapshots survive the trip', () => {
  const w = new World(terrain, 5, 4); for (let i = 0; i < 60 * 70; i++) w.step(); const j = w.jets.get(3)!, a = w.snapshot(), bytes = encodeSnapshot(a, w.selfState(j, 77)), { snap: b, self } = decodeSnapshot(bytes);
  expect(b.tick).toBe(a.tick); expect(b.jets.length).toBe(14); // With a helicopter and a radar plane on each team
  expect(b.missiles.length).toBe(a.missiles.length); expect(self!.ack).toBe(77); expect(self!.ammo).toEqual(j.ammo); expect(self!.flares).toBe(j.flares); expect(bytes.length).toBeLessThan(1150);
  a.jets.forEach((x, i) => { expect(dist(x.pos, b.jets[i].pos)).toBeLessThan(0.01); expect(dist(x.vel, b.jets[i].vel)).toBeLessThan(0.05); expect(b.jets[i].health).toBeCloseTo(x.health, 1); expect(!!b.jets[i].turret).toBe(!!x.turret); if (x.turret) { expect(b.jets[i].turret!.yaw).toBeCloseTo(x.turret.yaw, 1); expect(b.jets[i].turret!.pitch).toBeCloseTo(x.turret.pitch, 1); } });
  expect(dist(self!.flight.pos, j.flight.pos)).toBeLessThan(0.01);
});
it('inputs survive the trip, and rounding is stable', () => {
  const i: PlayerInput = { ...neutralPlayerInput(), pitch: -0.337, roll: 0.91, yaw: 0.02, throttle: 0.6, burner: true, flare: true, weapon: 1, gear: true, launch: true, target: 6, order: 1, orderTarget: 212 }, q = quantizeInput(i), m = decodeInputs(encodeInputs(9, 12, [i, q]));
  expect(m.seq).toBe(9); expect(m.viewDelay).toBe(12); expect(m.inputs[0]).toEqual(m.inputs[1]); expect(m.inputs[0].pitch).toBeCloseTo(-0.337, 3); expect(m.inputs[0]).toMatchObject({ burner: true, brake: false, flare: true, weapon: 1, gear: true, hook: false, launch: true, target: 6, order: 1, orderTarget: 212 });
});

/** Runs a server and one browser joined by ordered messages that arrive late and unevenly, as over a WebSocket. */
function play(latency: number, jitter: number) {
  const rand = rng(5), w = new World(terrain, 0, 2), jet = w.addPlayer('A', 'falcon', 0), pre = new Predictor(), view = new Interpolator();
  const up: { at: number; b: Uint8Array }[] = [], down: { at: number; b: Uint8Array }[] = [], queue: { seq: number; input: PlayerInput }[] = []; let ack = 0, lastUp = 0, lastDown = 0, errors = 0, worst = 0, n = 0, jump = 0, lastShown: ReturnType<typeof view.sample> = null, out: { seq: number; input: PlayerInput }[] = [];
  const later = (now: number) => now + latency / 2 + rand() * jitter;
  for (let k = 0; k < 60 * 30; k++) {
    const now = k * DT * 1000, t = k * DT, aim = norm(v3(Math.sin(t * 0.18) * 0.9, 0.15, 1)), i = { ...neutralPlayerInput(), throttle: 1, ...(t > 7 ? steerToward(pre.state, aim) : takeoffInput(pre.state, JETS.falcon)) };
    out.push(pre.predict(i)); if (out.length >= 2) { lastUp = Math.max(lastUp, later(now)); up.push({ at: lastUp, b: encodeInputs(out[0].seq, 0, out.map((o) => o.input)) }); out = []; }
    while (up[0]?.at <= now) { const m = decodeInputs(up.shift()!.b); m.inputs.forEach((input, x) => queue.push({ seq: m.seq + x, input })); }
    const next = queue.shift(); if (next) { jet.input = next.input; ack = next.seq; } w.step();
    if (w.tick % SNAPSHOT_EVERY === 0) { lastDown = Math.max(lastDown, later(now)); down.push({ at: lastDown, b: encodeSnapshot(w.snapshot(), w.selfState(jet, ack)) }); }
    while (down[0]?.at <= now) { const { snap, self } = decodeSnapshot(down.shift()!.b); view.push(snap, now); pre.reconcile(self!); if (t > 4) { errors += pre.lastError; worst = Math.max(worst, pre.lastError); n++; } }
    const shown = view.sample(DT); if (shown && lastShown && t > 4) jump = Math.max(jump, dist(shown.jets[0].pos, lastShown.jets[0].pos)); lastShown = shown;
  }
  return { mean: errors / n, worst, jump, deaths: jet.deaths };
}
it('prediction matches the server on a steady connection', () => { const r = play(80, 0); expect(r.deaths).toBe(0); expect(r.mean).toBeLessThan(0.02); });
it('prediction holds up on an uneven connection', () => {
  const r = play(140, 45); expect(r.mean).toBeLessThan(0.6); expect(r.worst).toBeLessThan(12);
  expect(r.jump, 'other jets move without leaps').toBeLessThan(12); // At most about 7 m per frame at full speed.
});
