import { expect, it } from 'vitest';
import { MISSIONS, MISSION_IDS, type MissionId } from '../../src/index.ts';
import { flyMission } from './copilot.ts';

/** Flies every other mission from start to finish. Two files share them, so that they run side by side. */
export function winnable(half: 0 | 1): void {
  it.each(MISSION_IDS.filter((_, i) => i % 2 === half))('can win %s', (id: MissionId) => {
    // Luck decides a single flight. A mission that nobody wins in four has something wrong with it.
    for (const seed of [1, 2, 3, 4]) {
      const f = flyMission(id, { seed, skill: 0.75 }), m = f.w.mission!, told = f.events.flatMap((e) => (e.t === 'story' ? [e.line] : [])); if (m.state !== 'won') continue;
      expect(f.w.phase).toBe('ended'); expect(m.stars).toBeGreaterThan(0); expect(f.log).toHaveLength(MISSIONS[id].stages().length); expect(new Set(told).size).toBe(told.length); expect(told.length).toBeGreaterThan(2);
      expect(f.events.filter((e) => e.t === 'mission')).toEqual([{ t: 'mission', won: true }]); expect(f.events.filter((e) => e.t === 'stage')).toHaveLength(f.log.length - 1); return;
    }
    throw new Error(`Nobody finished ${id}`);
  }, 60000);
}
