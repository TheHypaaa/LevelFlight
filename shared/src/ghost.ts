/**
 * A pilot's best lap, flown again beside them. This file records laps, tells how far ahead or behind the pilot is at every
 * point of the course, and says where the ghost is. Keeping it between visits is up to the browser.
 */
import { type Course, locate } from './courses.ts';
import type { PilotJet } from './jets.ts';
import { addScaled, clamp, len, lerp } from './math.ts';
import type { RaceSnap, RacerSnap } from './race.ts';
import { type Pose, Track } from './track.ts';

export interface Ghost {
  jet: PilotJet; /** Seconds for the lap. */ time: number; /** Starts at 0, when the jet crossed the line. */ track: Track;
  /** Seconds from the line to every `EVERY` metres of the course. */
  splits: number[];
}
const EVERY = 25;
/** Seconds that the ends of a recording may be away from the start and the finish. */
const SLACK = 0.15;
/** Seconds before the line, on the run-up, when the ghost appears beside the pilot. */
const LEAD = 2;

/** A lap as a ghost, or null if the recording is not one whole lap of this course. */
export function ghostOf(c: Course, jet: PilotJet, time: number, track: Track): Ghost | null {
  if (!(time > 0) || track.start > SLACK || Math.abs(track.end - time) > SLACK) return null;
  const n = Math.floor(c.length / EVERY), splits = [0]; let s = 0, t = track.start;
  for (let next = t; next <= track.end; next += 0.05) {
    const p = track.at(next); if (!p?.alive) return null; const at = locate(c, p.pos, s).s; if (Math.abs(at - s) > 200) return null;
    while (splits.length <= n && at >= splits.length * EVERY) splits.push(lerp(t, next, clamp((splits.length * EVERY - s) / Math.max(1e-6, at - s), 0, 1)));
    if (at > s) { s = at; t = next; }
  }
  if (c.length - s > 60) return null; while (splits.length <= n) splits.push(time);
  return { jet, time, track, splits };
}
/** Seconds that the ghost took to get this far from the line. */
export function splitAt(c: Course, g: Ghost, s: number): number {
  const last = g.splits.length - 1, i = clamp(s / EVERY, 0, last), k = Math.floor(i); if (k < last) return lerp(g.splits[k], g.splits[k + 1], i - k);
  const from = last * EVERY; return c.length - from < 1 ? g.time : lerp(g.splits[last], g.time, clamp((s - from) / (c.length - from), 0, 1));
}

/** One pilot's laps in one match. Call `frame` for every picture, and `lap` when the match says that one is complete. */
export class GhostRun {
  readonly course: Course; ghost: Ghost | null;
  /** Where the ghost is right now, or null while there is none to see. */
  pose: Pose | null = null;
  /** Seconds behind the ghost at this point of the course. Negative is ahead. */
  delta: number | null = null;
  /** Every completed lap, oldest first. */
  readonly laps: { time: number; clean: boolean }[] = [];
  private from = 0; private track: Track | null = null; private done: Track | null = null;
  constructor(course: Course, ghost: Ghost | null) { this.course = course; this.ghost = ghost; }

  frame(q: RaceSnap, mine: RacerSnap | undefined, me: Pose | undefined): void {
    this.pose = this.delta = null; if (!mine || !me || q.held) return;
    const t = q.clock - mine.lapFrom, on = mine.passed > 0 && !mine.finish;
    if (!on || mine.lapFrom !== this.from) { // Over the line, or back to the run-up
      this.done = null; if (this.track && mine.lapFrom > this.from) { this.track.add(q.clock - this.from, me, true); this.done = this.track; }
      this.track = null; this.from = mine.lapFrom; if (on) this.track = new Track();
    }
    if (!mine.clean) this.track = null; if (t >= 0) this.track?.add(t, me);
    const g = this.ghost; if (!g || !me.alive) return; const s = locate(this.course, me.pos, mine.s).s;
    if (on) { const lap = Math.floor((mine.passed - 1) / this.course.gates.length); this.delta = Math.max(0, t) - splitAt(this.course, g, s - lap * this.course.length); this.pose = this.at(g, Math.max(0, t)); }
    else if (!mine.finish) { const to = -s / Math.max(80, len(me.vel)); if (to > 0 && to < LEAD) this.pose = this.at(g, -to); }
  }
  /** The ghost at a time since the line. Before it, it comes in on a straight line. */
  private at(g: Ghost, t: number): Pose | null { const k = g.track, p = k.at(Math.max(k.start, t)); return p && t < k.start ? { ...p, pos: addScaled({ ...p.pos }, p.vel, t - k.start) } : p; }

  /** A lap is complete. `by` is how much slower than the ghost it was, and `ghost` is set when it becomes the new one. */
  lap(time: number, clean: boolean, jet: PilotJet): { by: number | null; ghost: Ghost | null } {
    const was = this.ghost, by = was ? time - was.time : null, track = this.done; this.done = null; this.laps.push({ time, clean }); if (!clean || !track || (by !== null && by >= 0)) return { by, ghost: null };
    const g = ghostOf(this.course, jet, time, track); if (g) this.ghost = g; return { by, ghost: g };
  }
}
