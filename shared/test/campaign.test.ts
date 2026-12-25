import { describe, expect, it } from 'vitest';
import { ACES, AGAIN_POINTS, MISSIONS, MISSION_IDS, type MissionId, STAR_POINTS, STORY, Terrain, World, allStars, award, blend, cleanProfile, cleanStars, dist, isOpen, missionJets, newProfile, nextMission, starCount, v3 } from '../src/index.ts';
import { flyMission } from './help/copilot.ts';

describe('the campaign', () => {
  it('has ten missions in order, with each ace as a boss once', () => {
    expect(Object.keys(MISSIONS)).toEqual([...MISSION_IDS]); expect(MISSION_IDS).toHaveLength(10); expect(MISSION_IDS.flatMap((id) => MISSIONS[id].ace ?? []).sort()).toEqual(Object.keys(ACES).sort());
    for (const id of MISSION_IDS) { const m = MISSIONS[id]; expect(m.brief.length).toBeGreaterThan(40); expect(m.tasks.length).toBeGreaterThan(0); expect(m.bonus).toHaveLength(2); expect(m.stages().length).toBeGreaterThan(1); }
  });
  it('opens missions one after the other', () => {
    const s = {}; expect(MISSION_IDS.filter((id) => isOpen(s, id))).toEqual(['launch']); expect(nextMission(s)).toBe('launch'); award(s, 'launch', true, [false, false]);
    expect(MISSION_IDS.filter((id) => isOpen(s, id))).toEqual(['launch', 'patrol']); expect(nextMission(s)).toBe('patrol');
  });
  it('pays for new stars, and keeps those from earlier flights', () => {
    const s: Partial<Record<MissionId, number>> = {}; expect(award(s, 'patrol', false, [true, true])).toEqual({ fresh: 0, points: 0 }); expect(s).toEqual({});
    expect(award(s, 'patrol', true, [true, false])).toEqual({ fresh: 2, points: 2 * STAR_POINTS }); expect(award(s, 'patrol', true, [false, true])).toEqual({ fresh: 1, points: STAR_POINTS }); expect(starCount(s.patrol)).toBe(3); expect(allStars(s)).toBe(3);
    expect(award(s, 'patrol', true, [true, true])).toEqual({ fresh: 0, points: AGAIN_POINTS });
  });
  it('reads damaged saves', () => {
    expect(cleanStars({ launch: 7, patrol: 2, reaper: 'x', nonsense: 3, haul: 9 })).toEqual({ launch: 7, haul: 1 }); expect(cleanStars(null)).toEqual({}); expect(cleanStars('x')).toEqual({});
    const p = newProfile(); expect(p.stars).toEqual({}); p.stars.launch = 5; expect(cleanProfile(JSON.parse(JSON.stringify(p))).stars).toEqual({ launch: 5 }); const old = JSON.parse(JSON.stringify(newProfile())); delete old.stars; expect(cleanProfile(old).stars).toEqual({});
  });
});

describe('a mission', () => {
  it('is over after the last jet, and earns nothing', () => {
    const f = flyMission('patrol', { idle: true, limit: 500 }), m = f.w.mission!; expect(m.state).toBe('lost'); expect(m.why).toBe('You are out of jets'); expect(m.stars).toBe(0); expect(m.tally.losses).toBe(missionJets()); expect(f.w.phase).toBe('ended'); expect(m.snapshot().jets).toBe(0);
  }, 30000);
  it('fails when the bomber is lost', () => { const f = flyMission('escort', { idle: true, limit: 400 }); expect(f.w.mission!.state).toBe('lost'); expect(f.w.mission!.why).toMatch(/Anvil|jets/); }, 30000);
  it('gives more jets on Easy, and better pilots on Hard', () => {
    expect(missionJets('easy')).toBeGreaterThan(missionJets('hard')); const skill = (d: 'easy' | 'hard') => { const w = new World(new Terrain('reef'), 0, 1, false, 'dogfight', 'day', { mission: 'reaper', difficulty: d }); w.addPlayer('Me', 'raptor', 0); w.step(); return w.mission!.bring('x', { jet: 'falcon', at: v3(0, 2000, 0), skill: 0.5 }).bot!.cast!.skill; }; expect(skill('easy')).toBeLessThan(skill('hard'));
  });
  it('starts again near where a jet was lost, never at the beginning', () => {
    let fell: { x: number; y: number; z: number } | null = null, back = Infinity;
    flyMission('blackout', { idle: true, limit: 200, each: (w) => { const j = w.mission!.lead; if (!j.alive) fell ??= { ...j.flight.pos }; else if (fell && back === Infinity) { const inside = (n: number) => Math.max(-6700, Math.min(6700, n)); back = dist(j.flight.pos, v3(inside(fell.x), fell.y, inside(fell.z))); } } }); expect(fell).not.toBeNull(); expect(back).toBeLessThan(4500);
  }, 30000);
  it('goes from the match to the screen', () => {
    const w = new World(new Terrain('isles'), 0, 1, false, 'dogfight', 'day', { mission: 'launch' }); w.addPlayer('Me', 'falcon', 0); w.step(); const a = w.snapshot(); w.step(); const m = blend(a, w.snapshot(), 0.5).mission!; expect(m.id).toBe('launch'); expect(m.goal).toBe('Take off'); expect(m.jets).toBe(missionJets());
    expect(new World(new Terrain('isles'), 0, 1).snapshot().mission ?? null).toBeNull();
  });
});

it('uses every line of the story', async () => {
  const { readFileSync } = await import('node:fs'), code = ['campaign', 'mission'].map((f) => readFileSync(new URL(`../src/${f}.ts`, import.meta.url), 'utf8')).join(''); for (const id of Object.keys(STORY)) expect(code, id).toContain(`'${id}'`);
});
