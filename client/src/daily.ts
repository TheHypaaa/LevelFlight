/** The daily challenges: the screen with all three, the short list for the pause sheet, and the watch kept during a match. */
import { type Challenge, DIFFICULTIES, DailyWatch, type Finished, type GameEvent, type JetId, JETS, MAPS, type RosterEntry, SKIES, type Award, type Setting, bonusFor, canFly, challengesOn, doneToday, progressOf, runNow, winged } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import { points } from './hangar.ts';
import type { ProfileStore } from './profile.ts';
import { MODES, type Ui, el } from './ui.ts';

const num = (n: number): string => n.toLocaleString('en-US');
const days = (n: number): string => `${n} ${n === 1 ? 'day' : 'days'} in a row`;
/** Until midnight, in words. */
function left(now = new Date()): string { const m = Math.max(1, Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 6e4)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; }

export class DailyUi {
  private ui: Ui; private s: Settings; private store: ProfileStore; private act: { changed(): void; closed(): void; solo(): void; ladder(): void }; private body: HTMLElement | null = null; private timer = 0; private watch: DailyWatch | null = null;
  constructor(ui: Ui, settings: Settings, store: ProfileStore, act: { changed(): void; closed(): void; solo(): void; ladder(): void }) { this.ui = ui; this.s = settings; this.store = store; this.act = act; }
  get open(): boolean { return this.ui.has('daily'); }
  /** For the menu. */
  get progress(): string { const d = this.store.today(), run = runNow(d); return `${doneToday(d)} of 3 done${run > 1 ? `, ${days(run)}` : ''}`; }

  enter(): void {
    this.body = el('div', { cls: 'stack' }); const done = el('button', { cls: 'second', type: 'button' }, 'Back'); done.dataset.key = 'done'; done.onclick = () => this.leave();
    this.ui.set('daily', el('div', { cls: 'menu glass hangar daily' }, el('div', { cls: 'scroll' }, el('header', {}, el('h2', {}, 'Daily challenges')), this.body), el('div', { cls: 'foot' }, el('div', { cls: 'go' }, done)))); this.show(); this.timer = window.setInterval(() => this.show(), 20_000); done.focus({ preventScroll: true });
  }
  close(): void { clearInterval(this.timer); this.body = null; this.ui.set('daily', null); }
  leave(): void { this.close(); this.act.closed(); }

  private show(): void {
    if (!this.body) return; const d = this.store.today(), run = runNow(d), all = doneToday(d) === 3, at = (document.activeElement as HTMLElement | null)?.dataset.key, worth = bonusFor(all ? run : run + 1);
    this.body.replaceChildren(el('div', { cls: 'tasks' }, ...challengesOn(d.day).map((c) => this.row(c, true))),
      el('div', { cls: `allthree${all ? ' ok' : ''}` }, el('strong', {}, all ? 'All three done' : 'Do all three'), el('b', {}, all ? `+${num(worth)}` : num(worth)), el('small', {}, all ? `${days(run)}. Tomorrow all three are worth ${num(bonusFor(run + 1))}.` : run ? `You have done that ${days(run)}. Each day adds to the bonus, up to ${num(bonusFor(99))}.` : `Do it day after day and the bonus grows, up to ${num(bonusFor(99))}.`)),
      el('p', {}, `New challenges in ${left()}. They count in every mode, online and in the campaign, but not in the flying lessons.`));
    if (at) this.body.querySelector<HTMLElement>(`[data-key="${at}"]`)?.focus({ preventScroll: true });
  }
  private row(c: Challenge, fly: boolean): HTMLElement {
    const n = progressOf(this.store.today(), c), ok = n >= c.goal, fill = el('i'), go = el('button', { cls: 'second', type: 'button', ariaLabel: `Fly for this challenge: ${c.text}` }, 'Fly'); fill.style.width = `${(n / c.goal) * 100}%`; go.dataset.key = c.id; go.onclick = () => this.fly(c);
    return el('div', { cls: ok ? 'ok' : '' }, el('strong', {}, c.text.replace(/(\w)-(\w)/g, '$1\u2011$2')), el('div', { cls: 'bar', role: 'img', ariaLabel: `${n} of ${c.goal}` }, fill), el('small', {}, ok ? `Done, ${points(c.points)}` : `${num(n)} of ${num(c.goal)}, for ${points(c.points)}`), ...(fly && !ok ? [go] : []));
  }
  /** Sets the menu up for a challenge and starts. */
  private fly(c: Challenge): void {
    const s = this.s, w = c.suits; this.close(); if (w.ladder) { this.act.ladder(); return; } if (w.mode) s.mode = w.mode; if (w.map) s.map = w.map; if (w.sky) s.sky = w.sky; if (w.jet) s.jet = w.jet; if (!canFly(s.jet as JetId, s.mode)) s.jet = winged(s.jet as JetId); s.trial = false;
    if (w.difficulty && DIFFICULTIES.indexOf(s.difficulty) < DIFFICULTIES.indexOf(w.difficulty)) s.difficulty = w.difficulty; this.act.changed(); this.act.solo();
    this.ui.toast(`${MODES[s.mode].name}${s.mode === 'race' ? '' : `, ${MAPS[s.map].name}, ${SKIES[s.sky].name.toLowerCase()}${s.sky === 'changing' ? ' weather' : ''}`}, in the ${JETS[s.jet as JetId].name}`, 5000);
  }
  /** For the pause sheet. */
  brief(): HTMLElement { const d = this.store.today(); return el('details', {}, el('summary', {}, `Daily challenges: ${doneToday(d)} of 3 done`), el('div', { cls: 'tasks' }, ...challengesOn(d.day).map((c) => this.row(c, false)))); }

  // --- During a match -------------------------------------------------------------
  begin(at: Setting | null): void { this.watch = at && new DailyWatch(at); }
  on(e: GameEvent, me: number, roster: RosterEntry[], awards: readonly Award[]): Finished[] { return this.take(this.watch?.on(this.store.today(), e, me, roster, awards)); }
  won(time: number): Finished[] { return this.take(this.watch?.won(this.store.today(), time)); }
  private take(f: Finished[] = []): Finished[] { if (this.watch?.changed) { this.watch.changed = false; this.store.later(); } for (const x of f) this.store.earn(x.points); return f; }
}
/** What to say when challenges are done. */
export const praise = (f: Finished[]): string => f.map((x) => `${x.run ? `All three challenges done${x.run > 1 ? `, ${days(x.run)}` : ''}` : `Challenge done: ${x.text}`}. +${points(x.points)}`).join('\n');
