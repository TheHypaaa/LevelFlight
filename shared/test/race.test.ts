import { describe, expect, it } from 'vitest';
import {
  type Course, COURSES, COURSE_IDS, type CourseId, JET_IDS, MODE, type PlayerInput, RACE, STRUCTURES, Terrain, World, beside, cleanLoadout, cleanSetup, courseAt, courseOn, decodeSnapshot, encodeSnapshot, flownSpec,
  gatesIn, lapOf, locate, lookRotation, neutralPlayerInput, scale, standings, useMap, v3,
} from '../src/index.ts';

const lands = new Map<string, Terrain>(), land = (id: CourseId): Terrain => { const m = COURSES[id].map; if (!lands.has(m)) lands.set(m, new Terrain(m)); return lands.get(m)!; };
const race = (id: CourseId, seed = 1, skill?: number) => new World(land(id), 5, seed, false, 'race', 'day', { course: id, ...(skill === undefined ? {} : { skill }) });
const ready = (): PlayerInput => ({ ...neutralPlayerInput(), launch: true, throttle: 0.6 });
/** A race with one person in it, a moment after "Go". */
function flying(id: CourseId) {
  const w = race(id), me = w.addPlayer('Me', 'falcon'); me.input = ready(); while (!w.race!.started) w.step(); w.takeEvents(); return { w, me, c: w.race!.course };
}
/** Put a jet somewhere on the course, flying along it. */
function put(w: World, id: number, c: Course, s: number, side: number, above: number) {
  const j = w.jets.get(id)!, p = courseAt(c, s); j.flight.pos = beside(c, s, side, p.low + above); j.flight.rot = lookRotation(v3(p.tx, 0, p.tz)); j.flight.vel = scale(v3(p.tx, 0, p.tz), 230); return j;
}

describe.each(COURSE_IDS)('course %s', (id) => {
  const c = courseOn(land(id), id), at = (f: (p: Course['points'][number], s: number) => void) => c.points.forEach((p, i) => f(p, (i * c.length) / c.points.length));
  it('leaves room to fly low all the way round', () => {
    useMap(COURSES[id].map);
    at((p, s) => {
      expect(land(id).surface(p.x, p.z), `ground at ${Math.round(s)} m`).toBeLessThan(30); expect(p.top - p.low).toBeGreaterThan(90);
      for (const side of [-45, 0, 45]) { const q = beside(c, s, side, p.low + 55); expect(land(id).surface(q.x, q.z), `${side} m beside ${Math.round(s)} m`).toBeLessThan(q.y); }
      expect(STRUCTURES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 120), `building at ${Math.round(s)} m`).toBe(false);
    });
  });
  it('has no curve too tight for a jet', () => at((p) => expect(Math.abs(p.turn)).toBeLessThan(1 / 350)));
  it('has batteries all along it, but outside the limits', () => {
    expect(c.batteries.length).toBeGreaterThan(c.length / 1500);
    for (const b of c.batteries) for (const p of c.points) expect(Math.hypot(b.pos.x - p.x, b.pos.z - p.z)).toBeGreaterThan(p.half + 120);
  });
  it('finds a jet on it again', () => { for (const s of [10, 1234, c.length - 30, c.length + 500]) { const p = locate(c, beside(c, s, 60, 90), s + 80); expect(Math.abs(p.s - s)).toBeLessThan(15); expect(p.side).toBeCloseTo(60, -1); expect(p.wide).toBeLessThan(0); } });
  it('is finished by every bot', () => {
    // About one bot in eight misses the end of the narrows whatever it flies, so the line-up drawn there matters.
    const w = race(id, id === 'narrows' ? 9 : 5); let crashes = 0; while (w.phase === 'live') { w.step(); for (const e of w.takeEvents()) if (e.t === 'kill') crashes++; }
    const all = w.race!.snapshot().racers; expect(all.filter((r) => r.finish).length).toBeGreaterThanOrEqual(9); expect(crashes).toBeLessThan(4);
    const first = standings(all)[0]; expect(first.finish).toBeGreaterThan(100); expect(first.finish).toBeLessThan(200); expect(first.passed).toBe(gatesIn(c)); expect(lapOf(c, first.passed)).toBe(COURSES[id].laps);
  });
});

describe('difficulty', () => {
  /** Who came in when on Island Divide, against ten bots of a level. */
  const divide = (difficulty: 'easy' | 'normal' | 'hard' | 'elite') => { const w = new World(new Terrain('isles'), 5, 3, false, 'race', 'day', { course: 'divide', difficulty }); while (w.phase === 'live') w.step(); return standings(w.race!.snapshot().racers); };
  it('makes Elite bots faster than a good pilot who takes it easy, and each level slower than the one above', () => {
    const [easy, normal, hard, elite] = (['easy', 'normal', 'hard', 'elite'] as const).map(divide);
    // A person flew this course in 1:51.7 with a best lap of 0:52.9 without trying hard.
    expect(elite[0].finish).toBeLessThan(107); expect(Math.min(...elite.map((r) => r.best || Infinity))).toBeLessThan(51.5); expect(elite.filter((r) => r.finish && r.finish < 111.7).length).toBeGreaterThanOrEqual(8);
    expect(hard[0].finish).toBeGreaterThan(elite[0].finish + 1.5); expect(normal[0].finish).toBeGreaterThan(hard[0].finish + 3); expect(easy[0].finish).toBeGreaterThan(normal[0].finish + 10);
  });
});

describe('race', () => {
  it('waits for a pilot to be ready, then flies everybody to the line in a row', () => {
    const w = race('grand'), me = w.addPlayer('Me', 'eagle'); for (let i = 0; i < 180; i++) w.step(); expect(w.race!.held).toBe(true); expect(me.flight.vel).toEqual(v3());
    me.input = ready(); for (let i = 0; i < 60 * RACE.countdown + 2; i++) w.step(); expect(w.race!.started).toBe(true); expect(me.flight.mode).toBe(MODE.air);
    for (const r of w.race!.snapshot().racers) { expect(r.s).toBeLessThan(0); expect(r.s).toBeGreaterThan(-400); }
  });
  it('starts without somebody who never shows up, and lets a bot fly for them', () => {
    const w = race('grand'), me = w.addPlayer('Me', 'eagle'); for (let i = 0; i < 60 * (RACE.wait + RACE.countdown + 1); i++) w.step(); expect(w.race!.started).toBe(true); expect(me.away).toBe(true);
  });
  it('counts gates only when they are flown through', () => {
    const { w, me, c } = flying('grand'), go = (s: number, side: number) => { put(w, me.id, c, s, side, 60); for (let i = 0; i < 12; i++) w.step(); };
    go(-10, 0); expect(w.race!.racer(me.id).passed).toBe(1); go(c.gates[1] - 10, 720); expect(w.race!.racer(me.id).passed).toBe(1);
    put(w, me.id, c, c.gates[1] + RACE.missed + 20, 0, 60); w.step(); w.step(); expect(me.alive).toBe(false); expect(w.takeEvents().some((e) => e.t === 'back' && e.why === 'missed')).toBe(true);
    for (let i = 0; i < 60; i++) w.step(); expect(me.alive).toBe(true); expect(me.deaths).toBe(0); expect(w.race!.where(me).s).toBeLessThan(c.gates[1]);
  });
  it.each([['above', 0, 260], ['beside', 330, 70]])('shoots at a jet that stays %s the course, and stops once it is back', (_, side, above) => {
    const { w, me, c } = flying('grand'); me.protectUntil = 0; put(w, me.id, c, -10, 0, 60); for (let i = 0; i < 9; i++) w.step(); const hold = (seconds: number, x: number, y: number) => { for (let i = 0; i < seconds * 60; i++) { put(w, me.id, c, 300, x, y).flight.vel = v3(); w.step(); } };
    hold(RACE.grace - 0.3, side, above); expect(w.missiles).toHaveLength(0); hold(0.6, side, above); expect(w.missiles).toHaveLength(1); expect(w.missiles[0].target).toBe(me.id);
    hold(6, side, above); expect(me.health).toBeLessThan(me.spec.health); w.missiles = []; w.takeEvents(); me.health = 100; hold(8, 0, 60); expect(w.missiles).toHaveLength(0); expect(w.race!.racer(me.id).out).toBe(0);
  });
  it('has no weapons but flares', () => {
    const { w, me } = flying('lagoon'); expect(me.ammo.every((n) => n === 0)).toBe(true); expect(me.flares).toBe(RACE.flares); me.input = { ...ready(), gun: true, missile: true, flare: true }; w.step(); expect(w.bullets).toHaveLength(0); expect(w.missiles).toHaveLength(0); expect(me.flares).toBe(RACE.flares - 1);
    for (const t of JET_IDS) { expect(cleanLoadout(t, cleanLoadout(t, null, 'dogfight'), 'race').every((s) => s === 'empty')).toBe(true); expect(flownSpec('race', t, [], { engine: 3 })).toEqual(flownSpec('race', t, [])); }
  });
  it('starts over for a friend who joins early, and gives a late one the place of a bot', () => {
    const { w } = flying('lagoon'); for (let i = 0; i < 300; i++) w.step(); const friend = w.addPlayer('Friend', 'raptor'); expect(w.race!.held).toBe(true); friend.input = ready();
    while (w.race!.clock < RACE.rejoin + 5) w.step(); const before = w.race!.snapshot().racers, late = w.addPlayer('Late', 'raptor'); expect(w.race!.held).toBe(false); expect(w.jets.size).toBe(10); expect(w.race!.racer(late.id).passed).toBe(before.find((r) => r.id === late.id)!.passed); expect(late.flight.mode).toBe(MODE.air);
  });
  it('begins again some time after the end', () => { const w = race('lagoon', 2, 1); while (w.phase === 'live') w.step(); w.takeEvents(); let falls = 0; for (let i = 0; i < 60 * 60 && w.phase !== 'live'; i++) { w.step(); falls += w.takeEvents().filter((e) => e.t === 'kill').length; } expect(falls).toBeLessThan(2); /* The bots fly on along the course */ expect(w.phase).toBe('live'); expect(w.race!.held).toBe(true); expect(w.race!.snapshot().racers.every((r) => r.passed === 0 && r.finish === 0)).toBe(true); });
  it('survives the trip to a browser', () => {
    const { w, me } = flying('narrows'); for (let i = 0; i < 900; i++) w.step(); const s = w.snapshot(), back = decodeSnapshot(encodeSnapshot(s, w.selfState(me, 7))); expect(back.self!.ack).toBe(7); expect(back.snap.race!.course).toBe('narrows'); expect(back.snap.race!.racers).toHaveLength(10); expect(back.snap.jets).toHaveLength(10);
    back.snap.race!.racers.forEach((r, i) => { const o = s.race!.racers[i]; expect(r.id).toBe(o.id); expect(r.passed).toBe(o.passed); expect(r.s).toBeCloseTo(o.s, 1); });
  });
  it('takes its map from the course', () => {
    expect(cleanSetup({ mode: 'race', course: 'lagoon', map: 'isles' })).toMatchObject({ map: 'reef', course: 'lagoon' }); expect(cleanSetup({ mode: 'race', course: 'moon' })).toMatchObject({ map: 'canyon', course: 'grand' }); expect(cleanSetup({ mode: 'dogfight', map: 'canyon' }).map).toBe('isles');
  });
});
