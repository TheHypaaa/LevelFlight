/** Menus and the scoreboard, as ordinary HTML. */
import { JETS, JET_IDS, type JetId, type RosterEntry, TEAM_NAMES, type Team } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import { MODEL_FILES } from './view/jets.ts';

type Child = Node | string;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { cls?: string } = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag), { cls, ...rest } = props; if (cls) e.className = cls; Object.assign(e, rest); e.append(...kids); return e;
}
const KEYS: [string, string][] = [
  ['Mouse', 'Aim. The jet flies toward the circle'], ['W / S', 'Throttle. Hold W at full for afterburner, S at zero to brake'], ['Shift', 'Afterburner'], ['Left click', 'Gun. Put the nose on the yellow circle'],
  ['Right click or Space', 'Fire a missile once the target is locked'], ['1 / 2 or wheel', 'Heat seeker or radar missile'], ['F', 'Flares. Wait until the missile is close'], ['T', 'Next target'], ['A / D, Q / E', 'Roll, rudder'],
  ['Arrow keys', 'Fly by stick instead of mouse'], ['G', 'Landing gear up or down'], ['H', 'Tail hook, for landing on the carrier'], ['L', 'Fire the catapult. After stopping on deck, go back to it'], ['V, C', 'Nose camera, look back'], ['Tab', 'Scores'], ['Esc', 'Pause'], ['Gamepad', 'Left stick flies, triggers are throttle and brake, A missile, B flares, RB gun, X swap, Y target, d-pad down gear, left hook, up launch'],
];
const keyList = () => el('dl', { cls: 'keys' }, ...KEYS.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));

export interface UiActions { solo(): void; online(code: string): void; jet(id: JetId): void; changed(): void; resume(): void; quit(): void; click(): void }

export class Ui {
  private root = document.getElementById('ui')!; private layers = new Map<string, HTMLElement>(); private settings: Settings; private act: UiActions; private boardKey = '';
  constructor(settings: Settings, act: UiActions) { this.settings = settings; this.act = act; this.root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) this.act.click(); }); }
  private set(name: string, e: HTMLElement | null): void { this.layers.get(name)?.remove(); if (e) { this.layers.set(name, e); this.root.append(e); } else this.layers.delete(name); }
  has(name: string): boolean { return this.layers.has(name); }

  loading(text: string | null): void { this.set('loading', text === null ? null : el('div', { cls: 'loading' }, el('div', { cls: 'wordmark' }, 'LevelFlight'), el('div', { role: 'status' }, text))); }
  toast(text: string, ms = 4500): void { const t = el('div', { cls: 'toast', role: 'status' }, text); this.set('toast', t); setTimeout(() => { if (this.layers.get('toast') === t) this.set('toast', null); }, ms); }

  private options(): HTMLElement {
    const s = this.settings, ch = () => this.act.changed(), range = (label: string, min: number, max: number, key: 'sensitivity' | 'volume') => { const i = el('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(s[key]) }); i.oninput = () => { s[key] = Number(i.value); ch(); }; return el('label', {}, label, i); };
    const inv = el('input', { type: 'checkbox', checked: s.invert }); inv.onchange = () => { s.invert = inv.checked; ch(); };
    const q = el('select', {}, ...(['low', 'medium', 'high'] as const).map((v) => el('option', { value: v, selected: v === s.quality }, v[0].toUpperCase() + v.slice(1)))); q.onchange = () => { s.quality = q.value as Settings['quality']; ch(); this.toast('Graphics quality changes the next time you load the page.'); };
    const off = el('select', {}, ...(['manual', 'automatic'] as const).map((v) => el('option', { value: v, selected: v === s.takeoff }, v[0].toUpperCase() + v.slice(1)))); off.onchange = () => { s.takeoff = off.value as Settings['takeoff']; ch(); };
    return el('div', { cls: 'opts' }, el('label', {}, 'Takeoff', off), range('Mouse speed', 0.3, 2.5, 'sensitivity'), range('Volume', 0, 1, 'volume'), el('label', {}, 'Invert pitch', inv), el('label', {}, 'Graphics', q));
  }

  menu(show: boolean, onlineAvailable = true): void {
    if (!show) { this.set('menu', null); return; }
    const s = this.settings, name = el('input', { type: 'text', value: s.name, maxLength: 16, autocomplete: 'off', spellcheck: false }); name.oninput = () => { s.name = name.value; this.act.changed(); };
    const jets = el('div', { cls: 'jets', role: 'group', ariaLabel: 'Jet' }), pick = (id: JetId) => { s.jet = id; for (const b of jets.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === id)); this.act.jet(id); this.act.changed(); };
    for (const id of JET_IDS) { const j = JETS[id], b = el('button', { type: 'button' }, el('strong', {}, j.name), el('span', {}, `${j.heatMissiles + j.radarMissiles} missiles`), el('small', {}, j.role)); b.dataset.id = id; b.setAttribute('aria-pressed', String(s.jet === id)); b.onclick = () => pick(id); jets.append(b); }
    const solo = el('button', { cls: 'primary', type: 'button' }, 'Fly against bots'), net = el('button', { cls: 'second', type: 'button' }, 'Join online match'), code = el('input', { type: 'text', placeholder: 'Optional', autocomplete: 'off', spellcheck: false }), err = el('p', { cls: 'error', id: 'join-error', role: 'alert' });
    solo.onclick = () => this.act.solo(); net.onclick = () => this.act.online(code.value.trim());
    const credits = Object.values(MODEL_FILES).filter((m) => m).map((m) => `${m!.credit} (${m!.licence})`);
    this.set('menu', el('div', { cls: 'menu' }, el('div', {}, el('h1', { cls: 'wordmark' }, 'Level', el('br'), 'Flight'), el('p', {}, 'Five against five. Six minutes. First to 25 kills.')),
      el('label', { cls: 'field' }, el('span', {}, 'Callsign'), name), jets, el('div', { cls: 'go' }, solo, ...(onlineAvailable ? [net] : [])),
      ...(onlineAvailable ? [el('label', { cls: 'field code' }, el('span', {}, 'Match code'), code), err] : [el('p', {}, 'This copy plays against bots only.')]),
      el('details', {}, el('summary', {}, 'Controls'), keyList()), el('details', {}, el('summary', {}, 'Settings'), this.options()), ...(credits.length ? [el('p', { cls: 'credits' }, `Jet models: ${credits.join(', ')}`)] : [])));
  }
  joining(on: boolean, error = ''): void { const m = this.layers.get('menu'); if (!m) return; for (const b of m.querySelectorAll<HTMLButtonElement>('.go button')) b.disabled = on; const e = m.querySelector('#join-error'); if (e) e.textContent = on ? 'Finding a match' : error; }

  pause(show: boolean, info?: { online: boolean; code: string | null; jet: JetId }): void {
    if (!show) { this.set('pause', null); return; }
    const go = el('button', { cls: 'primary', type: 'button' }, 'Resume'), quit = el('button', { cls: 'second', type: 'button' }, 'Leave match'); go.onclick = () => this.act.resume(); quit.onclick = () => this.act.quit();
    const sel = el('select', {}, ...JET_IDS.map((id) => el('option', { value: id, selected: id === info?.jet }, JETS[id].name))); sel.onchange = () => { this.settings.jet = sel.value; this.act.jet(sel.value as JetId); this.act.changed(); };
    this.set('pause', el('div', { cls: 'pause' }, el('div', {}, el('h2', {}, 'Paused'), ...(info?.online ? [el('p', {}, `The match keeps going while you are here. Friends can join with match code ${info.code}.`)] : []), el('div', { cls: 'go' }, go, quit), el('div', { cls: 'opts' }, el('label', {}, 'Next jet', sel)), this.options(), el('details', { open: true }, el('summary', {}, 'Controls'), keyList())))); go.focus();
  }

  board(show: boolean, roster: RosterEntry[] = [], myId = -1, score: [number, number] = [0, 0], title = 'Scores'): void {
    if (!show) { if (this.boardKey) { this.set('board', null); this.boardKey = ''; } return; }
    const key = JSON.stringify([roster, score, title]); if (key === this.boardKey) return; this.boardKey = key;
    const mine = roster.find((r) => r.id === myId)?.team ?? 0;
    const table = (t: Team) => el('table', { cls: t === mine ? 'blue' : 'red' }, el('caption', {}, `${TEAM_NAMES[t]}  ${score[t]}`), el('thead', {}, el('tr', {}, el('th', {}, 'Pilot'), el('th', {}, 'Kills'), el('th', {}, 'Deaths'))),
      el('tbody', {}, ...roster.filter((r) => r.team === t).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).map((r) => el('tr', { cls: r.id === myId ? 'you' : '' }, el('td', {}, `${r.name} `, el('span', { cls: 'jet' }, JETS[r.type].name + (r.bot ? ', bot' : ''))), el('td', {}, String(r.kills)), el('td', {}, String(r.deaths))))));
    this.set('board', el('div', { cls: 'board' }, el('h2', {}, title), el('div', { cls: 'teams' }, table(mine), table(mine ? 0 : 1))));
  }
}
