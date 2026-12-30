/** The campaign's screens: the missions with their briefings, the orders during a flight, and what it brought at the end. */
import { ACES, DIFFICULTIES, DIFFICULTY, JETS, JET_IDS, type JetId, MAPS, MISSIONS, MISSION_IDS, type MissionId, type MissionSnap, SKIES, STAR_POINTS, allStars, award, isOpen, missionJets, nextMission, winged, starCount } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import { points } from './hangar.ts';
import type { ProfileStore } from './profile.ts';
import { lapTime } from './racehud.ts';
import { type Ui, el } from './ui.ts';

const stars = (n: number): HTMLElement => el('span', { cls: 'stars', role: 'img', ariaLabel: `${n} of 3 stars` }, ...[0, 1, 2].map((i) => el('i', { cls: i < n ? 'on' : '' })));
/** What each star is for, with a mark on those that are won or lost. */
const goals = (id: MissionId, state: (i: number) => 'done' | 'gone' | 'open'): HTMLElement => {
  const words = { done: 'Done', gone: 'Missed', open: '' };
  return el('ul', { cls: 'goals' }, ...['Complete the mission', ...MISSIONS[id].bonus.map((b) => b.text)].map((text, i) => { const s = state(i); return el('li', { cls: s === 'open' ? '' : s }, el('i'), text, el('small', {}, words[s])); }));
};
/** The mission a pilot is in: what to do now, and how the stars stand. */
export function orders(m: MissionSnap): HTMLElement {
  return el('div', { cls: 'stack orders' }, el('p', {}, el('strong', {}, m.goal), ...(m.count ? [` ${m.count[0]} of ${m.count[1]}`] : []), ...(m.hint ? [el('br'), m.hint] : [])), goals(m.id, (i) => (i ? m.bonus[i - 1] : m.state === 'won' ? 'done' : m.state === 'lost' ? 'gone' : 'open')),
    el('p', {}, `Objective ${m.stage + 1} of ${m.stages}. ${m.jets === 1 ? 'This is your last jet.' : `${m.jets} jets left.`}`));
}

export class Campaign {
  /** The mission looked at in the list, or being flown. */
  id: MissionId; private body: HTMLElement | null = null; private fly!: HTMLButtonElement; private suits!: HTMLElement; private load!: { row: HTMLElement; show: () => void }; private boardKey = '';
  private ui: Ui; private s: Settings; private store: ProfileStore; private act: { changed(): void; closed(): void; fly(id: MissionId): void };
  constructor(ui: Ui, settings: Settings, store: ProfileStore, act: { changed(): void; closed(): void; fly(id: MissionId): void }) { this.ui = ui; this.s = settings; this.store = store; this.act = act; this.id = nextMission(store.data.stars); }
  get open(): boolean { return this.ui.has('campaign'); }
  /** For the menu: how far the pilot has come. */
  get progress(): string { const n = allStars(this.store.data.stars); return n ? `${n} of ${MISSION_IDS.length * 3} stars` : `${MISSION_IDS.length} missions`; }

  enter(id: MissionId = nextMission(this.store.data.stars)): void {
    this.s.jet = winged(this.s.jet as JetId); this.id = id; this.body = el('div', { cls: 'missions' }); this.suits = el('small'); this.load = this.ui.loadoutRow(() => this.s.jet as JetId);
    const jet = el('select', {}, ...JET_IDS.map((j) => el('option', { value: j, selected: j === this.s.jet }, JETS[j].name))); jet.onchange = () => { this.s.jet = jet.value; this.act.changed(); this.load.show(); this.show(); };
    const level = el('select', {}, ...DIFFICULTIES.map((d) => el('option', { value: d, selected: d === this.s.difficulty }, DIFFICULTY[d].name))); level.onchange = () => { this.s.difficulty = level.value as Settings['difficulty']; this.act.changed(); };
    this.fly = el('button', { cls: 'primary', type: 'button' }, 'Fly this mission'); this.fly.dataset.key = 'fly'; this.fly.onclick = () => this.act.fly(this.id); const done = el('button', { cls: 'second', type: 'button' }, 'Back'); done.dataset.key = 'done'; done.onclick = () => this.leave();
    this.ui.set('campaign', el('div', { cls: 'menu glass hangar campaign' }, el('header', {}, el('h2', {}, 'Campaign'), el('span', {}, this.progress)), el('div', { cls: 'scroll' }, this.body, el('div', { cls: 'opts' }, el('label', {}, el('span', {}, 'Jet', this.suits), jet), el('label', {}, 'Enemies', level)), this.load.row,
      el('p', { cls: 'credits' }, `Each new star is worth ${points(STAR_POINTS)}. You have ${missionJets()} jets for a mission, and ${missionJets('easy')} on Easy.`)), el('div', { cls: 'foot' }, el('div', { cls: 'go' }, this.fly, done))));
    this.show(); this.fly.focus({ preventScroll: true }); this.body.querySelector('.brief')?.previousElementSibling?.scrollIntoView({ block: MISSION_IDS.indexOf(id) > 2 ? 'start' : 'nearest' });
  }
  close(): void { this.body = null; this.ui.set('campaign', null); }
  leave(): void { this.close(); this.act.closed(); }

  private show(): void {
    if (!this.body) return; const won = this.store.data.stars, at = (document.activeElement as HTMLElement | null)?.dataset.key, rows: HTMLElement[] = [];
    MISSION_IDS.forEach((id, i) => {
      const m = MISSIONS[id], open = isOpen(won, id), on = id === this.id, b = el('button', { type: 'button', disabled: !open }, el('b', {}, String(i + 1)), el('strong', {}, m.name), open ? stars(starCount(won[id])) : el('span', {}, 'Locked')); b.dataset.key = id; b.setAttribute('aria-pressed', String(on)); b.onclick = () => { this.id = id; this.show(); }; rows.push(b);
      if (on) rows.push(el('div', { cls: 'brief' }, el('small', {}, `${MAPS[m.map].name}, ${SKIES[m.sky].name.toLowerCase()}${m.ace ? `. Enemy ace: ${ACES[m.ace].name}` : ''}`), el('p', {}, m.brief), el('ol', {}, ...m.tasks.map((t) => el('li', {}, t))), goals(id, (g) => ((won[id] ?? 0) & (1 << g) ? 'done' : 'open'))));
    });
    this.body.replaceChildren(...rows); const m = MISSIONS[this.id]; this.suits.textContent = this.s.jet === m.jet ? '' : `Suggested: ${JETS[m.jet].name}`; this.load.show();
    if (at) this.body.querySelector<HTMLElement>(`[data-key="${at}"]`)?.focus({ preventScroll: true });
  }

  /** The orders, for as long as the key for the scores is held. */
  board(m: MissionSnap | null): void {
    const key = m ? JSON.stringify([m.stage, m.count, m.jets, m.bonus]) : ''; if (key === this.boardKey) return; this.boardKey = key;
    this.ui.set('board', m && el('div', { cls: 'board race glass' }, el('h2', {}, MISSIONS[m.id].name), orders(m)));
  }

  /** Store what the flight has earned and show it. `earned` is what came in on the way, and `parts` what for. */
  debrief(m: MissionSnap, earned: number, parts: string, go: { next(id: MissionId): void; leave(): void }): void {
    const won = m.state === 'won', bonus = m.bonus.map((b) => b === 'done'), first = !this.store.data.stars[m.id], got = award(this.store.data.stars, m.id, won, bonus); this.store.earn(got.points); this.store.save();
    const i = MISSION_IDS.indexOf(m.id), next = MISSION_IDS[i + 1], last = won && !next, b = (cls: string, text: string, act: () => void) => { const e = el('button', { cls, type: 'button' }, text); e.onclick = act; return e; };
    const again = b(won ? 'second' : 'primary', won ? 'Fly it again' : 'Try again', () => this.act.fly(m.id)), on = won && next ? b('primary', 'Next mission', () => go.next(next)) : null, back = b(last ? 'primary' : 'second learn', last ? 'Finish' : 'Back to the menu', () => go.leave());
    const sheet = el('div', { cls: 'sheet' }, el('div', { cls: 'glass' }, el('div', { cls: 'scroll debrief' }, el('header', {}, el('h2', {}, won ? 'Mission complete' : 'Mission failed'), won ? stars(1 + bonus.filter(Boolean).length) : ''),
      el('p', {}, won ? (last && first ? 'The Vanguard is gone, and so are the four aces. You have finished the campaign.' : `${MISSIONS[m.id].name}, in ${lapTime(m.time).replace(/\..*/, '')}.`) : `${m.why}.`), goals(m.id, (g) => (g ? (bonus[g - 1] ? 'done' : 'gone') : won ? 'done' : 'gone')),
      ...(got.points + earned ? [el('p', { cls: 'earned' }, el('strong', {}, `${points(got.points + earned)} earned `), el('span', {}, [...(got.points ? [got.fresh ? `${got.fresh === 1 ? 'New star' : `${got.fresh} new stars`}: ${got.points}` : `Flown again: ${got.points}`] : []), ...(parts ? [parts] : [])].join(', ')))] : []),
      el('div', { cls: 'go' }, ...(last ? [back, again] : [...(on ? [on] : []), again, back])))));
    this.board(null); this.ui.set('debrief', sheet); sheet.querySelector<HTMLElement>('.primary')!.focus();
  }
}
