import { describe, expect, it } from 'vitest';
import { ACES, DIFFICULTY, LADDER_MODES, RANKED, RANKS, RIVALS, Terrain, World, change, cleanLadder, cleanProfile, flownWell, foesAt, forfeit, levelOf, newLadder, nextMatch, opponents, placeAt, rankOf, settle } from '../src/index.ts';

const at = (rating: number, won = 10) => ({ ...newLadder(), rating, best: rating, won });

describe('rating', () => {
  it('goes up with a win and down with a defeat, however well or badly it was flown', () => { for (const r of [0, 700, 1000, 1500, 1900, 2600]) for (const f of [-1, 0, 1]) { expect(change(at(r), 'win', f)).toBeGreaterThanOrEqual(RANKED.least); expect(change(at(r), 'loss', f)).toBeLessThan(0); } });
  it('rewards flying well in the same result', () => { expect(change(at(1300), 'win', 1)).toBeGreaterThan(change(at(1300), 'win', -1)); expect(change(at(1300), 'loss', 1)).toBeGreaterThan(change(at(1300), 'loss', -1)); });
  it('moves more in the first matches, and hardly above the best enemies', () => { expect(change(at(1000, 0), 'win', 0)).toBeGreaterThan(change(at(1000), 'win', 0)); expect(change(at(2400), 'win', 0)).toBeLessThan(change(at(1500), 'win', 0)); });
  it('settles where a pilot wins half of the time', () => { const l = at(1400); for (let i = 0; i < 40; i++) settle(l, i % 2 ? 'win' : 'loss', 0); expect(Math.abs(l.rating - 1400)).toBeLessThan(40); });
  it('never makes leaving better than losing', () => { const a = at(1300), b = at(1300); forfeit(a); settle(b, 'loss', -1); expect(a.rating).toBe(b.rating); expect(a).toMatchObject({ lost: 1, flying: false, form: ['loss'] }); });
  it('pays for a rank once', () => {
    const l = at(1090), up = settle(l, 'win', 1); expect(up.promoted?.name).toBe('Flight lead'); expect(up.points).toBe(RANKS[2].reward); settle(l, 'loss', -1); settle(l, 'loss', -1); expect(l.rating).toBeLessThan(1100);
    for (let i = 0; i < 4; i++) { const s = settle(l, 'win', 0); expect(s.points).toBe(0); expect(s.promoted).toBeNull(); }
  });
  it('measures a flight against the mode', () => { expect(flownWell('dogfight', 0)).toBe(-1); expect(flownWell('dogfight', 1e5)).toBe(1); });
});

describe('enemies on the ladder', () => {
  it('match the difficulties at four ratings and get better in between', () => {
    for (const [r, d] of [[800, 'easy'], [1100, 'normal'], [1500, 'hard'], [1900, 'elite'], [0, 'easy'], [3000, 'elite']] as const) expect(foesAt(r)).toMatchObject({ skill: DIFFICULTY[d].skill, aces: DIFFICULTY[d].aces });
    for (let r = 800; r < 1900; r += 50) expect(foesAt(r + 50).skill[0]).toBeGreaterThan(foesAt(r).skill[0]);
  });
  it('are the neighbours, by name, and the own team stays at normal', () => {
    const w = new World(new Terrain(), 5, 3, false, 'dogfight', 'day', { level: foesAt(1700), rivals: opponents(1700) }), me = w.addPlayer('Me', 'falcon', 0); expect(levelOf(w, 0)).toBe(DIFFICULTY.normal); expect(levelOf(w, 1).skill).toEqual(foesAt(1700).skill);
    const red = w.team(1).filter((j) => !j.bot!.ace).map((j) => j.name); expect(red.length).toBeGreaterThan(1); for (const n of red) expect(opponents(1700)).toContain(n); expect(w.team(0).filter((j) => j !== me).some((j) => RIVALS.some((r) => r.name === j.name))).toBe(false);
  });
});

describe('the ladder', () => {
  it('has everybody once, in order', () => { expect(new Set(RIVALS.map((r) => r.name)).size).toBe(RIVALS.length); for (let i = 1; i < RIVALS.length; i++) expect(RIVALS[i].rating).toBeLessThan(RIVALS[i - 1].rating); expect(RIVALS.filter((r) => r.ace).map((r) => r.name).sort()).toEqual(Object.values(ACES).map((a) => a.name).sort()); expect(placeAt(9999)).toBe(1); expect(placeAt(0)).toBe(RIVALS.length + 1); });
  it('draws each mode once in four, never twice in a row, and the same until it is flown', () => {
    for (let seed = 0; seed < 40; seed++) { const l = { ...newLadder(), seed }, modes = Array.from({ length: 40 }, (_, i) => { l.won = i; expect(nextMatch(l)).toEqual(nextMatch(l)); return nextMatch(l).mode; }); for (let i = 0; i < 40; i += 4) expect(new Set(modes.slice(i, i + 4)).size).toBe(LADDER_MODES.length); for (let i = 1; i < 40; i++) expect(modes[i]).not.toBe(modes[i - 1]); }
  });
  it('survives storage, and damage to it', () => {
    const l = at(1400); l.seed = 12345; l.key = 'a1'.repeat(16); settle(l, 'win', 0); expect(cleanLadder(JSON.parse(JSON.stringify(l)))).toEqual(l); expect(cleanProfile({ ladder: l }).ladder).toEqual(l);
    for (const v of [null, 4, [], { rating: 'x', form: 3, won: -2 }, { rating: NaN, form: ['hack'], key: 'short' }]) expect(cleanLadder(v)).toEqual(newLadder()); expect(rankOf(cleanLadder({ rating: 1e9 }).rating).name).toBe('Legend');
  });
});
