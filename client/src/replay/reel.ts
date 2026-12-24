/** Plays a film on the stage: jets, missiles, smoke, explosions and falling wrecks. The cameras are somebody else's job. */
import { type RosterEntry, type Snapshot, type Vec3, v3 } from '@levelflight/shared';
import type { Sound } from '../audio.ts';
import { happen } from '../happen.ts';
import type { Stage } from '../view/stage.ts';
import type { Film } from './film.ts';

/** Seconds played unseen before a cut, so that smoke trails and wrecks are there. A wreck falls for less than this. */
const LEAD = 3.7;
const STEP = 1 / 20;

export class Reel {
  time: number; readonly film: Film; private stage: Stage; private sound: Sound; private last: Snapshot;
  constructor(stage: Stage, sound: Sound, film: Film, from = film.from) { this.stage = stage; this.sound = sound; this.film = film; this.time = from; this.last = film.at(from); this.seek(from); }
  get snap(): Snapshot { return this.last; }
  get over(): boolean { return this.time >= this.film.to - 1e-6; }

  /** Jump to a time. `rough` leaves the smoke out, for while a slider is being dragged. */
  seek(t: number, rough = false): void {
    const end = Math.max(this.film.from, Math.min(this.film.to, t)); this.stage.cut(); this.time = Math.max(this.film.from, end - (rough ? 0 : LEAD));
    this.stage.hushed = true; while (end - this.time > 1e-6) this.step(Math.min(STEP, end - this.time)); this.step(0); this.stage.hushed = false; this.stage.effects.shake = 0;
  }
  /** Move on, by seconds of the film. Place the camera first. */
  step(dt: number): void {
    const was = this.time, st = this.stage; this.time = Math.min(this.film.to, was + dt); const d = this.time - was, news = d > 0 ? this.film.between(was, this.time) : [], cast = this.film.cast; this.last = this.film.at(this.time);
    for (const e of news) if (e.t === 'kill' && e.weapon !== 'ground') st.shotDown(e.victim);
    st.sync(this.last, cast, -1, d, null, { id: this.film.me, ammo: this.film.ammo }); for (const e of news) happen(e, this.last, st, st.hushed ? null : this.sound); if (st.hushed) st.skim(d);
  }
  /** Where someone is, also as a falling wreck. */
  where(id: number): Vec3 | null { return this.stage.wrecks.where(id) ?? this.film.where(id, this.time); }
  who(id: number): RosterEntry | undefined { return this.film.cast.get(id); }
  get eye(): Vec3 { const p = this.stage.camera.position; return v3(p.x, p.y, p.z); }
}
