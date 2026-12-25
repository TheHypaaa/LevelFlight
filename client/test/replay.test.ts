import { beforeAll, describe, expect, it } from 'vitest';
import { type GameEvent, type Snapshot, Terrain, World, dist, v3 } from '@levelflight/shared';
import { Film, Recorder, WINDOW, missileAt, shotIn } from '../src/replay/film.ts';
import { planTakes } from '../src/replay/killcam.ts';
import { type Clip, Moments } from '../src/replay/moments.ts';

const terrain = new Terrain();
type Kill = GameEvent & { t: 'kill' };
/** A match between bots, recorded as a browser would. Stops `after` seconds after `until` is true. */
function watch(seed: number, until: (e: GameEvent) => boolean, after: number, each: (w: World, rec: Recorder, s: Snapshot, e: GameEvent[]) => void = () => {}) {
  const w = new World(terrain, 5, seed), rec = new Recorder(), truth: Snapshot[] = []; let hit: { t: number; e: GameEvent } | null = null; w.takeEvents();
  for (let i = 0; i < 60 * 200 && !(hit && rec.time > hit.t + after); i++) { w.step(); const s = w.snapshot(), e = w.takeEvents(); rec.add(1 / 60, s, e); each(w, rec, s, e); truth.push(s); const k = e.find(until); if (k && !hit) hit = { t: rec.time, e: k }; }
  return { w, rec, truth, hit: hit! };
}
const byMissile = (e: GameEvent) => e.t === 'kill' && (e.weapon === 'heat' || e.weapon === 'radar') && e.killer < 40 && e.victim < 40;

describe('film', () => {
  let m: ReturnType<typeof watch>, film: Film; beforeAll(() => { m = watch(7, byMissile, 2); film = m.rec.film(m.hit.t - 10, m.hit.t + 1.5, 1, [2, 2], m.w.roster()); });
  it('shows the match as it was', () => {
    for (let t = film.from; t < film.to; t += 0.37) {
      const was = m.truth[Math.round(t * 60) - 1], now = film.at(Math.round(t * 60) / 60); expect(now.jets.length).toBe(was.jets.length);
      for (const j of now.jets) { const o = was.jets.find((x) => x.id === j.id)!; expect(j.alive).toBe(o.alive); if (j.alive) expect(dist(j.pos, o.pos)).toBeLessThan(0.6); }
      for (const j of now.missiles) { const o = was.missiles.find((x) => x.id === j.id); if (o) expect(dist(j.pos, o.pos)).toBeLessThan(4); }
    }
  });
  it('finds the missile that did it, right up to the hit', () => {
    const k = m.hit.e as Kill, shot = shotIn(film.missiles, k.killer, k.victim, m.hit.t, film.where(k.victim, m.hit.t))!; expect(shot).not.toBeNull(); expect(shot.owner).toBe(k.killer);
    expect(m.hit.t - shot.steps.at(-1)!.t).toBeLessThan(0.05); expect(dist(shot.steps.at(-1)!.pos, film.where(k.victim, m.hit.t)!)).toBeLessThan(60); expect(missileAt(shot, m.hit.t + 1)).toBeNull();
  });
  it('gives every event once', () => { const all: GameEvent[] = []; for (let t = film.from; t < film.to; t += 0.05) all.push(...film.between(t, Math.min(film.to, t + 0.05))); expect(all).toEqual(film.between(film.from, film.to)); expect(all.some((e) => e === m.hit.e)).toBe(true); });
  it('survives being stored', () => { const back = Film.read(structuredClone(film.data()))!, t = m.hit.t - 0.4, a = film.at(t), b = back.at(t); expect(b.jets.length).toBe(a.jets.length); a.jets.forEach((j, i) => expect(dist(j.pos, b.jets[i].pos)).toBeLessThan(0.02)); expect(b.score).toEqual(a.score); });
  it('refuses damaged data', () => { const d = structuredClone(film.data()); d.jets[0][1] = d.jets[0][1].slice(0, 30); expect(Film.read(d)).toBeNull(); expect(Film.read({} as never)).toBeNull(); });
  it('forgets what is too old', () => { const long = watch(3, () => false, 0); expect(long.rec.time).toBeGreaterThan(100); expect(long.rec.start).toBeGreaterThan(long.rec.time - WINDOW - 1.2); const f = long.rec.film(0, 1e9, 1, [], []); expect(f.from).toBe(long.rec.start); expect(f.events.length).toBeLessThan(3000); });
});

describe('kill cam', () => {
  const flight = (from: number, to: number) => ({ id: 1, type: 0 as const, owner: 2, steps: [{ t: from, pos: v3(), dir: v3(0, 0, 1), target: 1 }, { t: to, pos: v3(0, 0, 900), dir: v3(0, 0, 1), target: 1 }] }), length = (l: ReturnType<typeof planTakes>) => l.reduce((n, k) => n + (k.to - k.from) / k.speed, 0);
  it('shows who fired, then rides the missile', () => { const l = planTakes({ from: 0, to: 21 }, 20, flight(14, 20)); expect(l.map((k) => k.view)).toEqual(['shooter', 'missile', 'missile', 'missile']); expect(l[0].from).toBeLessThan(14); expect(length(l)).toBeLessThan(4.8); });
  it('stays with a missile fired from close by', () => { const l = planTakes({ from: 0, to: 21 }, 20, flight(18.8, 20)); expect(l.every((k) => k.view === 'missile')).toBe(true); expect(l[0].from).toBeGreaterThan(18.8); });
  it('stays with the shooter for guns, and never leaves the film', () => { for (const from of [0, 19, 19.95]) for (const k of planTakes({ from, to: 20.5 }, 20, null)) { expect(k.view).toBe('shooter'); expect(k.from).toBeGreaterThanOrEqual(from); expect(k.to).toBeLessThanOrEqual(20.5); } });
});

describe('moments', () => {
  /** The bot with the most kills, seen as the player. */
  const play = (seed: number) => {
    const kills = new Map<number, number>(), first = new World(terrain, 5, seed); for (let i = 0; i < 60 * 200; i++) { first.step(); for (const e of first.takeEvents()) if (e.t === 'kill') kills.set(e.killer, (kills.get(e.killer) ?? 0) + 1); }
    const me = [...kills].filter(([id]) => id < 40).sort((a, b) => b[1] - a[1])[0][0], moments = new Moments(), made: Clip[] = []; moments.onClip = (c) => made.push(c); let n = 0, deaths = 0;
    const m = watch(seed, () => false, 0, (w, rec, s, e) => { for (const x of e) if (x.t === 'kill') { if (x.killer === me) n++; if (x.victim === me && x.weapon !== 'ground' && x.weapon !== 'bounds') deaths++; /* Crashes make no clip */ } const roster = w.roster(); moments.note(e, s, rec, me, roster); moments.update(rec, { me, ammo: [], roster, map: 'isles', sky: 'day', mode: 'dogfight' }); });
    moments.update(m.rec, { me, ammo: [], roster: m.w.roster(), map: 'isles', sky: 'day', mode: 'dogfight' }, true); return { made, moments, n, deaths };
  };
  it('makes a clip of every kill, with the time before and after it', () => {
    const { made, moments, n, deaths } = play(11), good = made.filter((c) => !c.lost); expect(n).toBeGreaterThan(1); expect(good.reduce((k, c) => k + c.marks.length, 0)).toBe(n); expect(moments.clips.filter((c) => c.lost).length).toBe(Math.min(1, deaths)); expect(new Set(made.map((c) => c.id)).size).toBe(made.length);
    for (const c of good) { const f = Film.read(c.film)!; expect(f).not.toBeNull(); expect(c.title).toMatch(/^(Shot down|\d kills in)/); expect(c.marks[0] - f.from).toBeGreaterThan(5); expect(f.to - f.from).toBeLessThan(WINDOW); for (const id of c.stars) expect(f.where(id, c.marks[0])).not.toBeNull(); }
  });
});
