/** After you are shot down: the shot that got you, seen from the other side. */
import { BATTERY_ID, isSite, type GameEvent, GROUND_ID, GROUND_SITES, JETS, MODE, type Mode, NO_TARGET, SHIPS, SHIP_ID, type RosterEntry, type Terrain, type Vec3, dist, isGround, GROUND_ATTACK } from '@levelflight/shared';
import type { Sound } from '../audio.ts';
import { el } from '../ui.ts';
import type { Stage } from '../view/stage.ts';
import { type Shot, aboveGround, apply, onMissile, overShoulder } from './cameras.ts';
import { type Film, type Flown, type Recorder, shotIn } from './film.ts';
import { weaponName } from './moments.ts';
import { Reel } from './reel.ts';

/** Seconds to watch your own wreck first. What happens meanwhile is also the end of the film. */
const WAIT = 1.1;
/** A piece of film, from one camera at one speed. */
export interface Take { from: number; to: number; speed: number; view: 'shooter' | 'missile' }

/** Short enough to end soon after the next jet is ready. `hit` is when the jet went down. */
export function planTakes(film: { from: number; to: number }, hit: number, missile: Flown | null): Take[] {
  const at = (t: number) => Math.max(film.from, Math.min(film.to, t)), takes: Take[] = [], end: Take[] = [];
  if (!missile) end.push({ from: at(hit - 2.3), to: at(hit - 0.25), speed: 1, view: 'shooter' }, { from: at(hit - 0.25), to: at(hit + 0.12), speed: 0.4, view: 'shooter' }, { from: at(hit + 0.12), to: at(hit + 0.9), speed: 1, view: 'shooter' });
  else {
    const left = Math.max(film.from, missile.steps[0].t), long = hit - left > 2.6; if (long) takes.push({ from: at(left - 0.3), to: at(left + 0.75), speed: 1, view: 'shooter' });
    end.push({ from: at(Math.max(left + 0.1, hit - 1.7)), to: at(hit - 0.3), speed: 1, view: 'missile' }, { from: at(hit - 0.3), to: at(hit + 0.12), speed: 0.4, view: 'missile' }, { from: at(hit + 0.12), to: at(hit + 0.9), speed: 1, view: 'missile' });
  }
  return [...takes, ...end].filter((k) => k.to - k.from > 0.02);
}

export class KillCam {
  private due: { at: number; hit: number; killer: number; weapon: string } | null = null; private reel: Reel | null = null; private takes: Take[] = []; private missile: Flown | null = null; private hit = 0; private killer = NO_TARGET;
  private rec: Recorder; private sound: Sound; private ui: { set(name: string, e: HTMLElement | null): void };
  constructor(rec: Recorder, sound: Sound, ui: { set(name: string, e: HTMLElement | null): void }) { this.rec = rec; this.sound = sound; this.ui = ui; }
  get on(): boolean { return !!this.reel; }
  /** What it shows right now. */
  get snap() { return this.reel?.snap ?? null; }

  /** You were shot down. Crashes, and defences of a race, have nothing to show. */
  note(e: GameEvent & { t: 'kill' }): void { if (e.killer === NO_TARGET || e.killer === BATTERY_ID || e.killer === e.victim || e.weapon === 'ground' || e.weapon === 'bounds') return; this.due = { at: this.rec.time + WAIT, hit: this.rec.time, killer: e.killer, weapon: e.weapon }; }
  /** Whether the pilot is needed: flying again, or about to. */
  static busy(alive: boolean, mode: Mode): boolean { return alive && mode !== MODE.tow && mode !== MODE.catapult && mode !== MODE.roll; }

  /** Once per frame before drawing. Starts the film when it is time. */
  update(stage: Stage, me: number, ammo: number[], roster: RosterEntry[], skip: { key: string; press: (() => void) | null }): void {
    const d = this.due; if (!d || this.reel || this.rec.time < d.at) return; this.due = null; this.hit = d.hit; this.killer = d.killer;
    const whole = this.rec.film(this.rec.start, this.rec.time, me, ammo, roster), place = whole.where(me, d.hit), m = d.weapon === 'gun' ? null : shotIn(whole.missiles, d.killer, me, d.hit, place); if (!whole.where(d.killer, d.hit) && !m) return;
    this.missile = m; this.takes = planTakes(whole, d.hit, m); if (!this.takes.length) return; this.reel = new Reel(stage, this.sound, whole, this.takes[0].from); this.ui.set('killcam', this.card(whole, d, skip));
  }
  private card(film: Film, d: { hit: number; killer: number; weapon: string }, skip: { key: string; press: (() => void) | null }): HTMLElement {
    const k = film.cast.get(d.killer), ship = SHIPS.find((s) => s.id === d.killer), site = isGround(d.killer) ? GROUND_SITES[d.killer - GROUND_ID] : undefined, name = k?.name ?? ship?.name ?? (isSite(d.killer) ? 'soldiers' : undefined) ?? (site ? GROUND_ATTACK.targets[site.kind].name : '');
    const from = film.where(d.killer, this.missile?.steps[0].t ?? d.hit), to = film.where(film.me, this.missile?.steps[0].t ?? d.hit), range = from && to ? dist(from, to) : 0, by = d.killer >= SHIP_ID && d.weapon === 'radar' ? 'missile' : weaponName(d.weapon);
    const how = [k ? JETS[k.type].name : '', `${by}${range ? ` from ${range < 950 ? `${Math.max(1, Math.round(range / 50)) * 50} m` : `${(range / 1000).toFixed(1)} km`}` : ''}`].filter(Boolean).join(', '), said = `${how.charAt(0).toUpperCase()}${how.slice(1)}`;
    const out = skip.press ? el('button', { cls: 'second', type: 'button' }, 'Skip') : el('small', {}, `${skip.key} skips`); if (skip.press) (out as HTMLButtonElement).onclick = skip.press;
    return el('div', { cls: 'killcam glass', role: 'status' }, el('div', {}, el('strong', {}, `Shot down by ${name}`), el('span', {}, said)), out);
  }
  private view(stage: Stage, terrain: Terrain, take: Take): Shot | null {
    const r = this.reel!, t = r.time, me = stage.wrecks.where(r.film.me) ?? r.film.where(r.film.me, t); if (!me) return null; let s: Shot;
    if (take.view === 'missile' && this.missile) s = onMissile(this.missile, t, me);
    else { const from: Vec3 | null = r.film.where(this.killer, t) ?? this.missile?.steps[0].pos ?? null; if (!from) return null; s = overShoulder(from, me, this.killer >= SHIP_ID ? 44 : 28); }
    s.pos = aboveGround(s.pos, terrain); return s;
  }
  /** Draw the next picture. Ends itself after the last take. */
  frame(stage: Stage, terrain: Terrain, dt: number, calm: boolean): void {
    const r = this.reel; if (!r) return; const take = this.takes[0], first = this.view(stage, terrain, take); if (first) apply(stage.camera, first);
    r.step(Math.min(dt * take.speed, take.to - r.time)); const s = this.view(stage, terrain, take); if (s) apply(stage.camera, s, calm ? 0 : stage.effects.shake * 0.5);
    stage.render(dt * take.speed, r.where(r.film.me) ?? r.eye);
    if (r.time < take.to - 1e-4) return; this.takes.shift(); const next = this.takes[0]; if (!next) this.stop(stage); else if (Math.abs(next.from - r.time) > 0.01) r.seek(next.from);
  }
  /** Where to write that this is you: only until the hit, and while the jet is a mere dot. */
  get you(): Vec3 | null { const r = this.reel; if (!r || r.time >= this.hit) return null; const p = r.film.where(r.film.me, r.time); return p && dist(p, r.eye) > 130 ? p : null; }
  stop(stage: Stage): void { this.due = null; if (!this.reel) return; this.reel = null; this.missile = null; this.takes = []; this.ui.set('killcam', null); stage.camera.fov = 1; stage.cut(); }
}
