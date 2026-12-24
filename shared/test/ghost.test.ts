import { describe, expect, it } from 'vitest';
import { type Ghost, GhostRun, MODE, type PlayerInput, RACE, Terrain, Track, World, courseOn, decodeSnapshot, encodeSnapshot, ghostOf, len, neutralPlayerInput, raceThink, splitAt } from '../src/index.ts';

const land = new Terrain('reef'), course = courseOn(land, 'lagoon'), ready = (): PlayerInput => ({ ...neutralPlayerInput(), launch: true });
/** A time trial flown by the race bots' own pilot, at a skill. */
function trial(ghost: Ghost | null = null, skill = 1) {
  const w = new World(land, 0, 3, false, 'race', 'day', { course: 'lagoon', trial: true }), me = w.addPlayer('Me', 'falcon', 0), run = new GhostRun(course, ghost), laps: { time: number; clean: boolean; lap: number }[] = [], news: ReturnType<GhostRun['lap']>[] = [], mind = { skill, talent: 0.4, drone: 0 };
  me.input = ready();
  const step = (fly = true) => {
    if (fly && w.race!.started && me.alive) { me.bot = mind as never; raceThink(w, w.race!, me); me.bot = null; me.input.launch = true; } w.step();
    const s = w.snapshot(), q = s.race!; run.frame(q, q.racers[0], s.jets[0]); for (const e of w.takeEvents()) if (e.t === 'lap') { laps.push(e); news.push(run.lap(e.time, e.clean, 'falcon')); }
  };
  return { w, me, run, laps, news, step, fly: (n: number) => { for (let i = 0; laps.length < n && i < 60 * 400; i++) step(); }, race: w.race! };
}
const first = trial(); first.fly(2); const best = first.run.ghost!;

describe('time trial', () => {
  it('has one jet, waits for the pilot, and gives a flying start', () => {
    const { w, me, race } = trial(); expect(w.jets.size).toBe(1); me.input = neutralPlayerInput(); for (let i = 0; i < 180; i++) w.step(); expect(race.held).toBe(true); expect(len(me.flight.vel)).toBe(0);
    me.input = ready(); w.step(); expect(race.held).toBe(false); w.step(); expect(me.flight.mode).toBe(MODE.air); expect(len(me.flight.vel)).toBeGreaterThan(RACE.relaunch * 0.95); expect(race.racer(me.id).s).toBeLessThan(-RACE.runUp + 20);
  });
  it('goes on for as long as the pilot likes', () => { const t = trial(); t.fly(5); expect(t.laps.map((l) => l.lap)).toEqual([1, 2, 3, 4, 5]); expect(t.w.phase).toBe('live'); expect(t.race.racer(t.me.id).finish).toBe(0); });
  it('times laps from line to line', () => { const [a, b] = first.laps; expect(a.time).toBeGreaterThan(35); expect(a.time).toBeLessThan(100); expect(Math.abs(a.time - b.time)).toBeLessThan(6); expect(a.clean && b.clean).toBe(true); });
  it('starts over from the run-up with a fresh jet', () => {
    const t = trial(); t.fly(1); for (let i = 0; i < 600; i++) t.step(); t.me.health = 10; t.me.flares = 0; expect(t.race.racer(t.me.id).passed).toBeGreaterThan(course.gates.length); t.race.again(t.w, t.me);
    const r = t.race.racer(t.me.id); expect(r.passed).toBe(0); expect(r.clean).toBe(true); expect(r.s).toBe(-RACE.runUp); expect(t.me.health).toBe(t.me.spec.health); expect(t.me.flares).toBe(RACE.flares); t.fly(2); expect(t.laps[1].clean).toBe(true); expect(Math.abs(t.laps[1].time - t.laps[0].time)).toBeLessThan(3);
  });
  it('does not start over in a race', () => { const w = new World(land, 5, 1, false, 'race', 'day', { course: 'lagoon' }), me = w.addPlayer('Me', 'falcon'); me.input = ready(); for (let i = 0; i < 60 * 12; i++) w.step(); const at = me.flight.pos; w.race!.again(w, me); expect(me.flight.pos).toBe(at); });
  it('survives the trip to a browser', () => { const s = first.w.snapshot(), q = decodeSnapshot(encodeSnapshot(s, null)).snap.race!; expect(q.trial).toBe(true); expect(q.course).toBe('lagoon'); expect(q.racers[0]).toMatchObject({ passed: s.race!.racers[0].passed, clean: s.race!.racers[0].clean }); });
});

describe('ghost', () => {
  it('is the best clean lap', () => { expect(best.time).toBe(Math.min(...first.laps.map((l) => l.time))); expect(best.jet).toBe('falcon'); expect(best.track.start).toBeLessThan(0.02); expect(best.track.end).toBeCloseTo(best.time, 1); });
  it('knows how far it had come at any time', () => {
    for (let i = 1; i < best.splits.length; i++) expect(best.splits[i]).toBeGreaterThanOrEqual(best.splits[i - 1]); expect(splitAt(course, best, 0)).toBe(0); expect(splitAt(course, best, course.length)).toBeCloseTo(best.time, 1); expect(splitAt(course, best, course.length / 2)).toBeGreaterThan(best.time * 0.35);
  });
  it('flies beside a pilot who does exactly the same, and leaves a slower one behind', () => {
    const same = trial(best); let most = 0, seen = 0; while (!same.laps.length) { same.step(); if (same.run.pose) seen++; if (same.run.delta !== null && best.time === first.laps[0].time) most = Math.max(most, Math.abs(same.run.delta)); } expect(most).toBeLessThan(0.05); expect(seen).toBeGreaterThan(best.time * 58);
    const slow = trial(best, 0.1); slow.fly(1); expect(slow.news[0].by).toBeGreaterThan(1); expect(slow.news[0].ghost).toBeNull(); expect(slow.run.ghost).toBe(best); for (let i = 0; i < 5; i++) slow.step(); expect(slow.run.delta).toBeLessThan(0.3);
  });
  it('comes in smoothly on the run-up', () => {
    const t = trial(best); let was: { x: number; y: number; z: number } | null = null, jump = 0, before = 0; for (let i = 0; i < 60 * 12; i++) { t.step(); const p = t.run.pose?.pos; if (p && was) jump = Math.max(jump, Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)); if (p && t.run.delta === null) before++; was = p ? { ...p } : null; }
    expect(before).toBeGreaterThan(60); expect(jump).toBeLessThan(14);
  });
  it('is not made from a lap that left the limits or started over', () => {
    const t = trial(); while (t.race.racer(t.me.id).passed < 3) t.step(); t.me.flight.pos.y += 200; t.step(); expect(t.race.racer(t.me.id).clean).toBe(false); t.fly(1); expect(t.laps[0].clean).toBe(false); expect(t.run.ghost).toBeNull(); t.fly(2); expect(t.laps[1].clean).toBe(true); expect(t.run.ghost?.time).toBe(t.laps[1].time);
    const u = trial(); while (u.race.racer(u.me.id).passed < 3) u.step(); u.race.again(u.w, u.me); u.fly(1); expect(u.run.ghost!.track.end).toBeCloseTo(u.laps[0].time, 1);
  });
  it('comes back from storage, but not onto another course', () => {
    const track = Track.unpack(best.track.pack())!, g = ghostOf(course, 'falcon', best.time, track)!; expect(g.splits.length).toBe(best.splits.length); g.splits.forEach((v, i) => expect(v).toBeCloseTo(best.splits[i], 1)); expect(ghostOf(courseOn(new Terrain('isles'), 'divide'), 'falcon', best.time, track)).toBeNull(); expect(ghostOf(course, 'falcon', best.time - 5, track)).toBeNull();
  });
});
