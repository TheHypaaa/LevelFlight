/** The list of moments to watch again, and the player with its cameras. */
import { MAPS, SKIES, type Terrain, type Vec3, clamp, len, lerp3, norm, v3 } from '@levelflight/shared';
import type { Sound } from '../audio.ts';
import { type Ui, el } from '../ui.ts';
import type { Stage } from '../view/stage.ts';
import { type Orbit, Rover, type Shot, above, aboveGround, apply, flyBy, follow } from './cameras.ts';
import { Film, missileAt } from './film.ts';
import type { Clip } from './moments.ts';
import { Reel } from './reel.ts';
import type { Shelf } from './shelf.ts';

const VIEWS = { follow: 'Follow', flyby: 'Fly-by', free: 'Free' } as const;
type View = keyof typeof VIEWS;
const SPEEDS = [0.1, 0.25, 0.5, 1];
/** Follow the missile instead of an aircraft. */
const MISSILE = -1;
const REST: Orbit = { yaw: 0.35, pitch: 0.2, range: 34 };
const hint = (view: View, touch: boolean): string => view === 'flyby' ? 'The camera waits beside the flight path' : view === 'follow' ? (touch ? 'Drag to look from another side, pinch to zoom' : 'Drag to look from another side, scroll to zoom') : touch ? 'Drag to look, pinch to fly ahead or back' : 'Drag to look, W A S D to fly, E and Q for up and down, Shift for faster';
const clock = (t: number): string => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export interface TheatreActions {
  /** From this match, or the last one. */
  recent(): Clip[]; shelf: Shelf; stage(): Stage; terrain(): Terrain;
  /** Whether a match is waiting behind the list, so that its map has to stay. */
  playing(): boolean; travel(c: Clip): Promise<void>; failed(e: unknown): void;
  /** The list was closed. */
  closed(): void;
}

export class Theatre {
  private ui: Ui; private sound: Sound; private act: TheatreActions; private calm = matchMedia('(prefers-reduced-motion: reduce)');
  private clips: Clip[] = []; private clip: Clip | null = null; private reel: Reel | null = null;
  private view: View = 'follow'; private star = 0; private speed = 1; private running = true; private orbit = { ...REST }; private rover = new Rover(); private heading = v3(0, 0, 1); private seekTo: number | null = null; private settle = 0; private shot: Shot | null = null; private shown = '';
  private keys = new Set<string>(); private fingers = new Map<number, { x: number; y: number }>();
  private parts: { play: HTMLButtonElement; bar: HTMLInputElement; time: HTMLElement; hint: HTMLElement; star: HTMLSelectElement; views: HTMLElement } | null = null;

  constructor(canvas: HTMLElement, ui: Ui, sound: Sound, act: TheatreActions) {
    this.ui = ui; this.sound = sound; this.act = act;
    canvas.addEventListener('pointerdown', (e) => { if (!this.on) return; this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch { /* already gone */ } });
    canvas.addEventListener('pointermove', (e) => this.drag(e)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(n, (e) => { this.fingers.delete(e.pointerId); });
    canvas.addEventListener('wheel', (e) => { if (!this.on) return; e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -200, 200) * 0.0016)); }, { passive: false });
    addEventListener('keydown', (e) => this.key(e)); addEventListener('keyup', (e) => { this.keys.delete(e.code); }); addEventListener('blur', () => { this.keys.clear(); this.fingers.clear(); });
  }
  /** A film is playing, so nothing else should draw. */
  get on(): boolean { return !!this.reel; }
  /** The list or a film is open. */
  get open(): boolean { return this.ui.has('replays') || this.on; }
  get snap() { return this.reel?.snap ?? null; }
  /** For the engine and gun sounds: silent while the film stands still. */
  get moving(): boolean { return this.running && this.seekTo === null; }

  async enter(): Promise<void> {
    this.ui.veil(true); const list = el('div', { cls: 'jets takes' }, el('p', { role: 'status' }, 'Looking for your moments')); this.frameList(list);
    const kept = await this.act.shelf.all(), here = this.act.playing(), recent = this.act.recent(); this.clips = here ? recent : [...recent, ...kept.filter((k) => !recent.some((r) => r.id === k.id))].sort((a, b) => b.id - a.id); if (this.ui.has('replays')) this.fill(list);
  }
  private frameList(list: HTMLElement): void {
    const done = el('button', { cls: 'primary', type: 'button' }, 'Done'), here = this.act.playing(); done.dataset.key = 'done'; done.onclick = () => this.leave();
    this.ui.set('replays', el('div', { cls: 'menu glass replays' }, el('div', { cls: 'scroll' }, el('header', {}, el('h2', {}, 'Replays')), el('p', {}, here ? 'Your best moments of this match. You find them in the menu later.' : 'Your best moments, kept in this browser.'), list), el('div', { cls: 'foot' }, el('div', { cls: 'go' }, done)))); done.focus({ preventScroll: true });
  }
  private fill(list: HTMLElement): void {
    if (!this.clips.length) { list.replaceChildren(el('p', {}, this.act.playing() ? 'Nothing yet. Shoot something down, sink a ship or land on the carrier.' : 'Nothing yet. Fly a match, and your kills, sinkings and carrier landings show up here.')); return; }
    list.replaceChildren(...this.clips.map((c) => {
      const play = el('button', { type: 'button' }, el('strong', {}, c.title), el('span', {}, clock(c.film.to - c.film.from)), el('small', {}, `${c.about}. ${MAPS[c.map].name}${c.sky === 'day' ? '' : `, ${SKIES[c.sky].name.toLowerCase()}`}`)); play.onclick = () => void this.watch(c);
      const gone = el('button', { type: 'button', cls: 'gone', ariaLabel: `Delete ${c.title}` }, 'Delete'); gone.onclick = () => { this.clips = this.clips.filter((o) => o !== c); const r = this.act.recent(), i = r.indexOf(c); if (i >= 0) r.splice(i, 1); void this.act.shelf.remove(c.id); this.fill(list); };
      return el('div', { cls: 'take' }, play, gone);
    }));
  }
  /** Back to the menu or the pause screen. */
  leave(): void { this.stop(); this.ui.set('replays', null); this.ui.veil(false); this.act.closed(); }
  /** Drop everything at once, because the match is over or the connection is lost. */
  close(): void { this.stop(); this.ui.set('replays', null); this.ui.veil(false); }

  async watch(c: Clip): Promise<void> {
    const film = Film.read(c.film); if (!film) { this.ui.toast('This replay comes from another version of the game and can no longer be shown.'); return; }
    if (!this.act.playing()) { try { await this.act.travel(c); } catch (e) { this.close(); this.act.failed(e); return; } }
    const list = this.ui.veil(true, 'replays'); if (!list) return; if (c.front !== undefined) this.act.stage().environment.weather.plan(c.front); this.act.stage().clearJets(); this.clip = c; this.running = true; this.speed = 1; this.orbit = { ...REST }; this.view = 'follow'; this.star = film.jets.has(film.me) ? film.me : c.stars[0] ?? MISSILE; this.shot = null; this.seekTo = null; this.shown = '';
    this.reel = new Reel(this.act.stage(), this.sound, film); this.panel(film, c);
  }
  private stop(): void { if (!this.reel) return; this.reel = null; this.clip = null; this.parts = null; this.keys.clear(); this.fingers.clear(); this.ui.set('replay', null); this.ui.veil(false, 'replays'); this.act.stage().clearJets(); }

  private panel(film: Film, c: Clip): void {
    const touch = matchMedia('(pointer: coarse)').matches, play = el('button', { cls: 'second', type: 'button' }, 'Pause'); play.onclick = () => this.toggle();
    const bar = el('input', { type: 'range', min: '0', max: String(film.to - film.from), step: '0.01', value: '0', ariaLabel: 'Position' }); bar.oninput = () => { this.seekTo = film.from + Number(bar.value); this.settle = 0.16; };
    const marks = el('div', { cls: 'marks' }, ...c.marks.map((t) => { const i = el('i'); i.style.setProperty('--x', String((t - film.from) / (film.to - film.from))); return i; }));
    const speed = el('select', { ariaLabel: 'Speed' }, ...SPEEDS.map((s) => el('option', { value: String(s), selected: s === this.speed }, s === 1 ? 'Full speed' : `${s}x`))); speed.onchange = () => { this.speed = Number(speed.value); };
    const ids = [film.me, ...c.stars.filter((s) => s !== film.me)].filter((id) => film.where(id, film.from)), shots = film.missiles.some((m) => m.owner === film.me || c.stars.includes(m.owner));
    const star = el('select', { ariaLabel: 'Follow' }, ...ids.map((id) => el('option', { value: String(id) }, id === film.me ? 'Your jet' : film.cast.get(id)?.name ?? 'The target')), ...(shots ? [el('option', { value: String(MISSILE) }, 'The missile')] : [])); star.value = String(this.star); star.onchange = () => { this.star = Number(star.value); this.orbit = { ...REST, range: this.star === MISSILE ? 12 : REST.range }; if (this.view === 'free') this.look('follow'); };
    const views = el('div', { cls: 'pick three', role: 'group', ariaLabel: 'Camera' }); for (const v of Object.keys(VIEWS) as View[]) { const b = el('button', { type: 'button' }, VIEWS[v]); b.dataset.id = v; b.onclick = () => this.look(v); views.append(b); }
    const back = el('button', { cls: 'second back', type: 'button' }, 'Close'), about = el('small', {}, ''), time = el('span', { cls: 'time' }); back.dataset.key = 'done'; back.onclick = () => this.stop();
    this.parts = { play, bar, time, hint: about, star, views };
    this.ui.set('replay', el('div', { cls: `replay glass${touch ? ' thumbs' : ''}` }, el('header', {}, el('strong', {}, c.title), about, back), el('div', { cls: 'line' }, play, el('div', { cls: 'track' }, marks, bar), time), el('div', { cls: 'line' }, views, star, speed))); this.look(this.view); play.focus({ preventScroll: true });
  }
  private look(v: View): void {
    if (v === 'free' && this.shot) this.rover.take(this.shot); this.view = v; const p = this.parts; if (!p) return; for (const b of p.views.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === v)); p.views.style.setProperty('--at', String(Object.keys(VIEWS).indexOf(v))); p.hint.textContent = hint(v, matchMedia('(pointer: coarse)').matches);
  }
  private toggle(): void { const r = this.reel; if (!r) return; if (!this.running && r.over) this.seekTo = r.film.from; this.running = !this.running; }

  private drag(e: PointerEvent): void {
    const was = this.fingers.get(e.pointerId); if (!this.on || !was) return; const others = [...this.fingers].filter(([id]) => id !== e.pointerId).map(([, p]) => p), x = e.clientX - was.x, y = e.clientY - was.y;
    if (others.length) { const o = others[0], a = Math.hypot(was.x - o.x, was.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); if (a > 10 && b > 10) this.zoom(a / b); }
    else this.turn(x * 0.006, y * 0.005); this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  private turn(x: number, y: number): void { if (this.view === 'free') { this.rover.turn(-x * 0.6, -y * 0.6); return; } if (this.view === 'flyby') this.look('follow'); this.orbit.yaw += x; this.orbit.pitch = clamp(this.orbit.pitch + y, -1.45, 1.45); }
  /** More than 1 backs off. */
  private zoom(k: number): void { if (this.view === 'free') { this.rover.move(0, 0, -Math.log(k) * 160); return; } if (this.view === 'flyby') this.look('follow'); this.orbit.range = clamp(this.orbit.range * k, 7, 900); }
  private key(e: KeyboardEvent): void {
    if (!this.open || e.ctrlKey || e.metaKey) return; if (e.code === 'Escape') { e.preventDefault(); if (this.on) this.stop(); else this.leave(); return; } if (!this.on) return;
    const at = e.target as HTMLElement; if (/^(Key[WASDQE]|Shift)/.test(e.code) && at.tagName !== 'SELECT') { this.keys.add(e.code); if (this.view !== 'free' && e.code.startsWith('Key')) this.look('free'); return; }
    if (at.closest?.('button, select, input') && !(e.code === 'Space' && at instanceof HTMLInputElement)) return;
    if (e.code === 'Space') { e.preventDefault(); this.toggle(); } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') this.seekTo = this.reel!.time + (e.code === 'ArrowLeft' ? -1 : 1);
  }
  private steer(dt: number): void {
    const k = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0), fast = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 5 : 1; if (this.view === 'free') { const v = 70 * fast * dt; this.rover.move(k('KeyD', 'KeyA') * v, k('KeyE', 'KeyQ') * v, k('KeyW', 'KeyS') * v); }
    const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected); if (!g) return; const z = (v = 0) => (Math.abs(v) < 0.14 ? 0 : v), x = z(g.axes[2]), y = z(g.axes[3]), t = (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0);
    if (x || y) this.turn(-x * dt * 2.4, y * dt * 1.8); if (Math.abs(t) > 0.05) this.zoom(Math.exp(-t * dt * 1.6));
  }

  /** What the camera follows: a place, and the way it moves. */
  private subject(r: Reel): { at: Vec3; way: Vec3 } | null {
    const t = r.time, f = r.film; let id = this.star;
    if (id === MISSILE) {
      const mine = f.missiles.filter((m) => m.owner === f.me || this.clip!.stars.includes(m.owner)), flying = mine.filter((m) => m.steps[0].t <= t && m.steps.at(-1)!.t >= t).sort((a, b) => b.steps.at(-1)!.t - a.steps.at(-1)!.t)[0], s = flying && missileAt(flying, t); if (s) return { at: s.pos, way: s.dir };
      const gone = mine.filter((m) => m.steps.at(-1)!.t < t).at(-1); id = gone ? this.clip!.stars.find((x) => x === gone.steps.at(-1)!.target) ?? gone.owner : mine[0]?.owner ?? f.me;
    }
    const at = r.where(id); if (!at) return null; const j = r.snap.jets.find((o) => o.id === id && o.alive); return { at, way: j && len(j.vel) > 8 ? j.vel : this.heading };
  }
  private camera(r: Reel, terrain: Terrain, dt: number): Shot | null {
    if (this.view === 'free') return this.rover.shot(terrain); const s = this.subject(r); if (!s) return null;
    if (this.view === 'flyby') return flyBy(r.film, this.star === MISSILE ? r.film.me : this.star, this.star === MISSILE ? r.where(r.film.me) ?? s.at : s.at, r.time, terrain);
    this.heading = norm(lerp3(this.heading, norm(s.way), this.shot ? 1 - Math.exp(-dt * 3.5) : 1)); const shot = follow(s.at, this.heading, this.orbit), pos = aboveGround(shot.pos, terrain); return pos.y === shot.pos.y ? shot : follow(s.at, this.heading, { ...this.orbit, pitch: Math.asin(clamp((pos.y - s.at.y) / this.orbit.range, -1, 1)) });
  }
  /** The part of the picture that the controls hide. */
  private get hidden(): number { const p = this.parts?.views.closest('.replay'); return p && this.view !== 'free' ? clamp((innerHeight - p.getBoundingClientRect().top) / innerHeight, 0, 0.5) : 0; }
  frame(dt: number): void {
    const r = this.reel; if (!r) return; const st = this.act.stage(), terrain = this.act.terrain(); this.steer(dt);
    if (this.seekTo !== null) { r.seek(this.seekTo, this.settle > 0); if (this.settle <= 0) this.seekTo = null; else { this.settle -= dt; if (this.settle <= 0) this.settle = 0; } }
    const go = this.running && this.seekTo === null ? dt * this.speed : 0, before = this.camera(r, terrain, 0); const low = this.hidden; if (before) apply(st.camera, above(before, low));
    r.step(go); const s = this.camera(r, terrain, dt * this.speed); if (s) { this.shot = above(s, low); apply(st.camera, this.shot, this.calm.matches || !go ? 0 : st.effects.shake * 0.35); } if (r.over && this.running && this.seekTo === null) this.running = false;
    st.render(go, this.subject(r)?.at ?? r.eye); const p = this.parts; if (!p) return;
    const at = r.time - r.film.from, all = r.film.to - r.film.from, label = `${clock(at)} / ${clock(all)}|${this.running}`; if (label === this.shown) return; this.shown = label;
    p.time.textContent = label.split('|')[0]; p.play.textContent = this.running ? 'Pause' : r.over ? 'Again' : 'Play'; if (this.seekTo === null) p.bar.value = String(at); p.bar.style.setProperty('--at', `${(at / all) * 100}%`);
  }
}
