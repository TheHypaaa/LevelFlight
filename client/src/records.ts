/** Your fastest laps and races, kept in this browser. */
import type { CourseId } from '@levelflight/shared';

type Best = { lap?: number; race?: number };
const KEY = 'levelflight-races';
const all = (): Partial<Record<CourseId, Best>> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<CourseId, Best>>; } catch { return {}; } };
export const bestOn = (id: CourseId): Best => { const b = all()[id]; return b && typeof b === 'object' ? b : {}; };
/** Returns whether it is a new best, and what it beat. */
export function record(id: CourseId, what: keyof Best, time: number): { best: boolean; was?: number } {
  const was = bestOn(id)[what]; if (was !== undefined && was <= time) return { best: false, was };
  try { localStorage.setItem(KEY, JSON.stringify({ ...all(), [id]: { ...bestOn(id), [what]: time } })); } catch { /* private browsing */ } return { best: true, was };
}
