import { describe, expect, it } from 'vitest';
import {
  COURSES, COURSE_IDS, type CourseId, type Cut, DT, type JetId, type Jet, type PlayerInput, RACE, Terrain, World, alongCut, beside, courseAt, courseOn, decodeSnapshot, encodeSnapshot, flownSpec, gateAt, locate,
  lookRotation, neutralPlayerInput, onward, pointOn, scale, skimming, v3, wayAt,
} from '../src/index.ts';

const lands = new Map<string, Terrain>(), land = (id: CourseId): Terrain => { const m = COURSES[id].map; if (!lands.has(m)) lands.set(m, new Terrain(m)); return lands.get(m)!; };
const ready = (): PlayerInput => ({ ...neutralPlayerInput(), launch: true, throttle: 0.6 });
/** A race with one person in it just after "Go", and all rivals far away. */
function alone(id: CourseId, jet: JetId = 'falcon') {
  const w = new World(land(id), 5, 1, false, 'race', 'day', { course: id }), me = w.addPlayer('Me', jet); me.input = ready(); while (!w.race!.started) w.step(); w.takeEvents(); return { w, me, c: w.race!.course };
}
const away = (w: World, me: Jet) => { for (const j of w.jets.values()) if (j !== me) j.flight.pos = v3(-7000, 3000 + j.id * 50, 7000); };
const inCut = (k: Cut, along: number, y: number) => { const p = pointOn(k.line, along); return v3(p.x, y, p.z); };

describe.each(COURSE_IDS)('shortcuts of %s', (id) => {
  const t = land(id), c = courseOn(t, id);
  it('are two, shorter than the course, with room to fly through', () => {
    expect(c.cuts.length).toBe(2);
    for (const k of c.cuts) {
      expect(k.to - k.from - k.line.length).toBeGreaterThan(150);
      for (let a = k.mouth; a <= k.exit; a += 10) for (const side of [-25, 0, 25]) for (const y of [12, 26, 38]) { const p = pointOn(k.line, a), q = v3(p.x + p.tz * side, y, p.z - p.tx * side); expect(t.height(q.x, q.z), `ground ${Math.round(a)} m in, ${side} m beside`).toBeLessThan(y); expect(t.inRock(q), `rock ${Math.round(a)} m in, ${side} m beside, ${y} m up`).toBe(false); }
      expect(k.line.spec.covers.length).toBeGreaterThan(0); for (const [, from, to] of k.line.spec.covers) expect(t.inRock(inCut(k, (from + to) / 2, 66)), 'solid overhead').toBe(true);
    }
  });
  it('count as part of the course, without a jump in distance', () => {
    c.cuts.forEach((k, i) => {
      let s = k.from + c.length; for (let a = 0; a <= k.line.length; a += 5) { const at = locate(c, inCut(k, a, 30), s); expect(Math.max(at.wide, at.high), `${a} m in`).toBeLessThan(0); expect(at.s).toBeGreaterThan(s - 12); expect(at.s - s).toBeLessThan(60); s = at.s; }
      expect(s).toBeCloseTo(k.to + c.length, -2); const mid = (k.mouth + k.exit) / 2, at = locate(c, inCut(k, mid, 30), k.from + (k.to - k.from) / 2, 2000); expect(at.cut).toBe(i); expect(alongCut(c, k, at.s)).toBeCloseTo(mid, -1);
      const p = pointOn(k.line, mid), q = wayAt(c, at.s, i); expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(15); expect(alongCut(c, k, onward(c, at.s, 100, i))).toBeCloseTo(mid + 100, -1);
      expect(locate(c, inCut(k, mid, k.top + 20), at.s).high).toBeGreaterThan(0);
    });
  });
});

describe('boost', () => {
  it('burns down, and no longer lasts for ever', () => {
    const { w, me } = alone('lagoon'); away(w, me); expect(me.flight.boost).toBeCloseTo(RACE.boost.start, 1); me.input = { ...neutralPlayerInput(), throttle: 1, burner: true }; me.flight.pos.y = 260; const from = me.flight.boost; for (let i = 0; i < 150; i++) { me.flight.pos.y = 260; w.step(); } expect(from - me.flight.boost).toBeGreaterThan(0.12);
  });
  it('fills when flying low, and only when moving', () => {
    const t = land('lagoon'), c = courseOn(t, 'lagoon'), p = beside(c, 100, 0, 0); p.y = t.surface(p.x, p.z);
    expect(skimming(t, { ...p, y: p.y + 12 }, v3(0, 0, 250)).low).toBe(1); expect(skimming(t, { ...p, y: p.y + 60 }, v3(0, 0, 250)).low).toBe(0); expect(skimming(t, { ...p, y: p.y + 12 }, v3(0, 0, 60)).low).toBe(0);
    const fill = (y: number) => { const { w, me, c } = alone('lagoon'); away(w, me); me.flight.boost = 0.2; for (let i = 0; i < 90; i++) { const q = courseAt(c, 150 + i * 4); me.flight.pos = beside(c, 150 + i * 4, 0, q.low + y); me.flight.vel = scale(v3(q.tx, 0, q.tz), 240); me.flight.rot = lookRotation(v3(q.tx, 0, q.tz)); me.input = { ...neutralPlayerInput(), throttle: 0.6 }; w.step(); } return me.flight.boost; };
    expect(fill(13)).toBeGreaterThan(fill(90) + 0.1);
  });
  it('sees walls to the side', () => { const t = land('grand'), k = courseOn(t, 'grand').cuts[0], p = pointOn(k.line, 1500), at = (side: number) => skimming(t, v3(p.x + p.tz * side, 20, p.z - p.tx * side), v3(p.tx * 250, 0, p.tz * 250)).wall; expect(at(28)).toBeGreaterThan(at(0)); });
});

describe('rivals', () => {
  /** One rival `gap` metres ahead on a straight, and the jet behind it. */
  const pair = (gap: number, side = 0) => {
    const { w, me, c } = alone('lagoon'), o = [...w.jets.values()].find((j) => j !== me)!; away(w, me); const q = courseAt(c, 100), dir = v3(q.tx, 0, q.tz), set = (j: Jet, s: number, x: number, tell = true) => { j.flight.pos = v3(q.x + q.tx * (s - 100) + q.tz * x, q.low + 60, q.z + q.tz * (s - 100) - q.tx * x); j.flight.vel = scale(dir, 240); j.flight.rot = lookRotation(dir); j.protectUntil = 0; if (tell) Object.assign(w.race!.racer(j.id), { s, passed: 1 }); };
    return { w, me, o, set, gap, side };
  };
  it('leave a slipstream that makes the jet behind faster', () => {
    const run = (gap: number, side: number) => { const { w, me, o, set } = pair(gap, side); for (let i = 0; i < 45; i++) { set(o, 200 + i * 4, 0); set(me, 200 + i * 4 - gap, side); o.history.length = 0; w.step(); } return me.flight.draft; };
    expect(run(80, 0)).toBeGreaterThan(0.8); expect(run(80, 70)).toBeLessThan(0.05); expect(run(400, 0)).toBeLessThan(0.05);
  });
  it('fill the boost of whoever passes close by, and say so', () => {
    const pass = (side: number) => { const { w, me, o, set } = pair(0); me.flight.boost = 0.2; set(o, 200, 0); set(me, 190, side); w.step(); set(o, 204, 0, false); set(me, 207, side, false); w.takeEvents(); w.step(); return { n: w.takeEvents().filter((e) => e.t === 'passed' && e.id === me.id).length, boost: me.flight.boost }; };
    const near = pass(30), far = pass(120); expect(near.n).toBe(1); expect(far.n).toBe(0); expect(near.boost - far.boost).toBeGreaterThan(0.08);
  });
});

it('lets a jet fly through a tunnel but not through its roof', () => {
  const run = (y: number) => {
    const { w, me, c } = alone('grand'), k = c.cuts[0]; away(w, me); let died = false; const r = w.race!.racer(me.id); const from = k.line.spec.covers[0][1];
    for (let a = from - 60; a < from + 200 && !died; a += 4) { const p = pointOn(k.line, a); if (!me.alive) break; me.flight.pos = v3(p.x, y, p.z); me.flight.vel = v3(p.tx * 4 / DT, 0, p.tz * 4 / DT); me.flight.rot = lookRotation(v3(p.tx, 0, p.tz)); me.protectUntil = 0; r.s = locate(c, me.flight.pos, k.from + (k.to - k.from) * (a / k.line.length), 1500).s; while (gateAt(c, r.passed) < r.s) r.passed++; w.step(); died = w.takeEvents().some((e) => e.t === 'kill' && e.victim === me.id); }
    return died;
  };
  expect(run(25)).toBe(false); expect(run(72)).toBe(true);
});
it('gives the gates that a shortcut leaves out', () => {
  const { w, me, c } = alone('grand'), k = c.cuts[0], r = w.race!.racer(me.id); away(w, me); while (gateAt(c, r.passed) < k.from) r.passed++; r.s = k.from; r.out = 0; const before = r.passed, gates = c.gates.filter((s) => s > k.from && s < k.to).length; expect(gates).toBeGreaterThan(0);
  for (let a = 0; a < k.line.length; a += 4) { const p = pointOn(k.line, a); me.flight.pos = v3(p.x, 28, p.z); me.flight.vel = v3(p.tx * 4 / DT, 0, p.tz * 4 / DT); me.flight.rot = lookRotation(v3(p.tx, 0, p.tz)); w.step(); } expect(me.alive).toBe(true); expect(r.out).toBe(0); expect(r.passed - before).toBe(gates);
});
it('sends the slipstream to the browser, which needs it to fly the jet ahead of time', () => {
  const { w, me } = alone('lagoon'); me.flight.draft = 0.6; const { self } = decodeSnapshot(encodeSnapshot(w.snapshot(), w.selfState(me, 1))); expect(self!.flight.draft).toBeCloseTo(0.6, 1);
  const f = flownSpec('race', 'falcon', me.loadout); expect(f.boost).toEqual({ burn: RACE.boost.burn, refill: RACE.boost.refill });
});
