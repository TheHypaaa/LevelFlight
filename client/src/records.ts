/** Your fastest laps and races, and the ghost of your best lap on each course, kept in this browser. */
import { type Course, type CourseId, type Ghost, JET_IDS, Track, ghostOf } from '@levelflight/shared';

type Best = { lap?: number; race?: number };
const KEY = 'levelflight-races';
const all = (): Partial<Record<CourseId, Best>> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<CourseId, Best>>; } catch { return {}; } };
export const bestOn = (id: CourseId): Best => { const b = all()[id]; return b && typeof b === 'object' ? b : {}; };
/** Returns whether it is a new best, and what it beat. */
export function record(id: CourseId, what: keyof Best, time: number): { best: boolean; was?: number } {
  const was = bestOn(id)[what]; if (was !== undefined && was <= time) return { best: false, was };
  try { localStorage.setItem(KEY, JSON.stringify({ ...all(), [id]: { ...bestOn(id), [what]: time } })); } catch { /* private browsing */ } return { best: true, was };
}

const ghostKey = (id: CourseId) => `levelflight-ghost:${id}`;
/** Ghosts that would not fit into the browser's storage last until the page is closed. */
const unsaved = new Map<CourseId, Ghost>();
interface Stored { jet: Ghost['jet']; time: number; /** Metres in a lap, so that a course that has changed is noticed. */ length: number; track: string }
const stored = (id: CourseId): Stored | null => { try { const o = JSON.parse(localStorage.getItem(ghostKey(id)) ?? 'null') as Stored | null; return o && JET_IDS.includes(o.jet) && o.time > 0 && typeof o.track === 'string' ? o : null; } catch { return null; } };
export function loadGhost(c: Course): Ghost | null {
  const kept = unsaved.get(c.id); if (kept) return kept; const o = stored(c.id); if (!o || Math.abs(o.length - c.length) > 1) return null;
  try { const t = Track.unpack(Uint8Array.from(atob(o.track), (x) => x.charCodeAt(0))); return t && ghostOf(c, o.jet, o.time, t); } catch { return null; }
}
export function saveGhost(c: Course, g: Ghost): void {
  let track = ''; for (const b of g.track.pack()) track += String.fromCharCode(b);
  try { localStorage.setItem(ghostKey(c.id), JSON.stringify({ jet: g.jet, time: g.time, length: c.length, track: btoa(track) } satisfies Stored)); unsaved.delete(c.id); } catch { unsaved.set(c.id, g); }
}
/** Time and jet of the ghost on a course, without reading its whole path. */
export const ghostOn = (id: CourseId): Pick<Ghost, 'jet' | 'time'> | null => unsaved.get(id) ?? stored(id);
