import { describe, expect, it } from 'vitest';
import { AWARDS, type Award, CHALLENGES, CHALLENGE_IDS, type Challenge, type ChallengeId, DAILY, DailyWatch, type GameEvent, JETS, NO_TARGET, type RosterEntry, SHIPS, type Setting, Tally, bonusFor, canFly, challengesOn, cleanDaily, dayOf, doneToday, newDaily, progressOf, runNow, turn } from '../src/index.ts';

const pilot = (id: number, team: 0 | 1, o: Partial<RosterEntry> = {}): RosterEntry => ({ id, name: `P${id}`, team, type: 'falcon', loadout: [], bot: false, kills: 0, deaths: 0, razed: 0, ...o });
const roster = [pilot(0, 0), pilot(1, 0), pilot(5, 1), pilot(6, 1, { ace: 'cobra' }), pilot(7, 1, { type: 'fury' })], at: Setting = { mode: 'dogfight', map: 'isles', sky: 'day', ladder: false };
/** The first day with this challenge. */
const dayWith = (id: ChallengeId): [number, Challenge] => { for (let d = 20000; d < 20100; d++) { const c = challengesOn(d).find((o) => o.id === id); if (c) return [d, c]; } throw new Error(`${id} never comes up`); };
/** How far a challenge gets with these events. */
function fly(id: ChallengeId, events: GameEvent[], where: Partial<Setting> = {}, me: Partial<RosterEntry> = {}): number {
  const [day] = dayWith(id), d = newDaily(), w = new DailyWatch({ ...at, ...where }), t = new Tally(), r = [pilot(0, 0, me), ...roster.slice(1)]; turn(d, day); for (const e of events) w.on(d, e, 0, r, t.on(e, 0, r)); return d.done[id] ?? 0;
}
const kill = (victim: number, weapon: 'gun' | 'heat' = 'gun', killer = 0): GameEvent => ({ t: 'kill', killer, victim, weapon });

describe('challenges of the day', () => {
  it('are one of each kind, the same for everybody, and change every day', () => {
    for (let d = 20000; d < 20200; d++) { const now = challengesOn(d); expect(now.map((c) => c.tier)).toEqual([0, 1, 2]); expect(now).toEqual(challengesOn(d)); challengesOn(d + 1).forEach((c, i) => expect(c.id).not.toBe(now[i].id)); }
  });
  it('all come up, and can be done where they say', () => { for (const id of CHALLENGE_IDS) { const [, c] = dayWith(id); expect(c.goal).toBeGreaterThan(0); if (c.suits.jet) { expect(canFly(c.suits.jet, c.suits.mode!)).toBe(true); expect(JETS[c.suits.jet].uncrewed).toBeUndefined(); } expect(CHALLENGES[id].tier).toBe(c.tier); } });
  it('follow the calendar where the pilot is', () => { expect(dayOf(new Date(2027, 0, 2, 0, 5)) - dayOf(new Date(2027, 0, 1, 23, 55))).toBe(1); expect(dayOf(new Date(2027, 2, 29)) - dayOf(new Date(2027, 2, 27))).toBe(2); });
});

describe('what counts', () => {
  it('counts only enemy pilots shot down by yourself', () => { expect(fly('gun', [kill(5), kill(5, 'heat'), kill(1), kill(7), kill(5, 'gun', 1), kill(0, 'gun', NO_TARGET)])).toBe(1); });
  it('knows the jet, the sky and the map', () => {
    expect(fly('falcon', [kill(5)])).toBe(1); expect(fly('falcon', [kill(5)], {}, { type: 'eagle' })).toBe(0); expect(fly('night', [kill(5)], { sky: 'night' })).toBe(1); expect(fly('night', [kill(5)])).toBe(0); expect(fly('city', [kill(5)], { map: 'city' })).toBe(1); expect(fly('rotor', [kill(5)], {}, { type: 'comanche' })).toBe(1);
  });
  it('knows an ace', () => { expect(fly('ace', [kill(5)])).toBe(0); expect(fly('ace', [kill(6)])).toBe(1); });
  it('starts over when the jet is lost, and keeps the best', () => { expect(fly('life', [kill(5), kill(5), kill(0, 'gun', 5), kill(5)])).toBe(2); });
  it('adds up damage to enemy ships only', () => { const ship = (team: 0 | 1) => SHIPS.find((s) => s.team === team)!.id, hit = (victim: number, by = 0): GameEvent => ({ t: 'hit', by, victim, damage: 200, weapon: 'antiship' }); expect(fly('hull', [hit(ship(1)), hit(ship(1)), hit(ship(0)), hit(ship(1), 1)], { mode: 'carriers' })).toBe(400); });
  it('counts a race and its place', () => { expect(fly('podium', [{ t: 'finished', id: 0, place: 3, time: 90 }])).toBe(1); expect(fly('podium', [{ t: 'finished', id: 0, place: 4, time: 90 }, { t: 'finished', id: 1, place: 1, time: 80 }])).toBe(0); });
  it('counts wins of the right mode, after a fair part of the match', () => {
    const [day] = dayWith('escort'), d = newDaily(); turn(d, day); new DailyWatch({ ...at, mode: 'ground' }).won(d, 300); new DailyWatch({ ...at, mode: 'escort' }).won(d, DAILY.share - 1); expect(d.done.escort).toBeUndefined(); new DailyWatch({ ...at, mode: 'escort' }).won(d, 300); expect(d.done.escort).toBe(1);
  });
  it('uses labels that the tally really gives', () => { const t = new Tally(), label = (e: GameEvent): Award[] => t.on(e, 0, roster); expect(label(kill(5))).toEqual([{ label: 'Kills', points: AWARDS.kill }]); expect(label({ t: 'trap', id: 0, wire: 1 })[0].label).toBe('Carrier landings'); expect(label({ t: 'refuelled', id: 0, amount: 1, full: true })[0].label).toBe('Refuelled in the air'); expect(label({ t: 'lap', id: 0, lap: 1, time: 50, clean: true })[0].label).toBe('Clean laps'); });
});

describe('finishing', () => {
  /** A day on which shooting down one enemy is all that is missing. */
  const [day, last] = dayWith('kills'), ready = (d = newDaily(), on = day) => { turn(d, on); for (const c of challengesOn(on)) d.done[c.id] = c.id === last.id ? c.goal - 1 : c.goal; return d; }, shoot = (d: ReturnType<typeof newDaily>) => new DailyWatch(at).on(d, kill(5), 0, roster, [{ label: 'Kills', points: 100 }]);
  it('pays once, and for all three', () => { const d = ready(); expect(doneToday(d)).toBe(2); expect(shoot(d).map((f) => f.points)).toEqual([DAILY.points[0], DAILY.all]); expect(doneToday(d)).toBe(3); expect(shoot(d)).toEqual([]); expect(d).toMatchObject({ run: 1, last: day }); });
  it('counts days in a row, and starts over after a gap', () => {
    const d = ready(); d.last = day - 1; d.run = 4; expect(runNow(d)).toBe(4); expect(shoot(d)[1]).toMatchObject({ run: 5, points: bonusFor(5) }); turn(d, day + 1); expect(runNow(d)).toBe(5); turn(d, day + 2); expect(runNow(d)).toBe(0);
    const gap = ready(); gap.last = day - 2; gap.run = 9; expect(shoot(gap)[1].run).toBe(1); expect(bonusFor(99)).toBe(DAILY.most);
  });
  it('turns the page at midnight, but not for a clock that goes back a little', () => { const d = ready(); turn(d, day - 1); expect(d.day).toBe(day); turn(d, day + 1); expect(d).toMatchObject({ day: day + 1, done: {} }); d.day = day + 500; turn(d, day); expect(d.day).toBe(day); });
  it('survives storage, and damage to it', () => { const d = ready(); expect(cleanDaily(JSON.parse(JSON.stringify(d)))).toEqual(d); for (const v of [null, 'x', [], { day: 'a', done: 4, run: -1 }]) expect(cleanDaily(v)).toEqual(newDaily()); expect(progressOf(cleanDaily({ day, done: { kills: 1e9, hack: 4 } }), last)).toBe(last.goal); });
});
