/** Menus and the scoreboard, as ordinary HTML. */
import { type CourseId, COURSES, COURSE_IDS, type MapId, type MatchSetup, type RaceSnap, standings, DIFFICULTIES, DIFFICULTY, type GameMode, type Loadout, type StoreId, loadoutStats, JETS, JET_IDS, FLYABLE, canFly, takesSeat, winged, type JetId, MAPS, MAP_IDS, type RosterEntry, SKIES, SKY_IDS, TEAM_NAMES, type Team } from '@levelflight/shared';
import { METHODS, type Method, footRows, keyRows, rotorRows } from './bindings.ts';
import { lapTime } from './racehud.ts';
import { bestOn, ghostOn } from './records.ts';
import type { Settings } from './controls.ts';
import { LEVELS, type Level } from './device.ts';
import { loadoutScreen, summary } from './loadout.ts';
import { MODEL_FILES } from './view/jets.ts';

type Child = Node | string;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { cls?: string } = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag), { cls, ...rest } = props; if (cls) e.className = cls; Object.assign(e, rest); e.append(...kids); return e;
}
export const MODES: Record<GameMode, { name: string; about: string }> = {
  dogfight: { name: 'Dogfight', about: 'Five against five. Six minutes. First to 25 kills.' },
  escort: { name: 'Bomber escort', about: 'Bring a B-21 to the enemy air base, then swap sides and hunt theirs. The team whose bomber does better wins.' },
  carriers: { name: 'Carrier battle', about: 'Sink the enemy aircraft carrier before they sink yours. Land a helicopter at a missile site and it fires for your team. Eight minutes.' },
  ground: { name: 'Ground attack', about: 'Level three enemy bases while your team guards its own. Launchers and flak guns defend them. Eight minutes.' },
  race: { name: 'Canyon race', about: 'Low through canyons and over water, without weapons. Skim the water, walls and rivals to fill your afterburner, and dare the shortcuts. Stray too high or too wide, and missile batteries fire at you.' },
};
const GHOSTS = { shown: { name: 'Shown', about: 'Your best lap flies along, see-through.' }, hidden: { name: 'Hidden', about: 'No ghost to see, but the clock still compares you with it.' } };
const RACES = {
  race: { name: 'Ten jets', about: 'Race nine others to the finish.' },
  trial: { name: 'Time trial', about: 'You alone, for as many laps as you like. Your best lap flies along as a ghost.' },
};
/** Where a match takes place, in words. */
export const placeOf = (s: { mode: GameMode; map: MapId; course: CourseId }): string => (s.mode === 'race' ? COURSES[s.course].name : MAPS[s.map].name);
export const setupOf = (s: Settings): MatchSetup => ({ mode: s.mode, map: s.map, sky: s.sky, difficulty: s.difficulty, course: s.course });
const keyTable = (rows: [string, string][]) => el('dl', { cls: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
/** What a pilot can pick in a mode, for a drop-down list. */
export const flyOptions = (mode: GameMode | null, now: string): HTMLOptionElement[] => FLYABLE.filter((id) => !mode || canFly(id, mode)).map((id) => el('option', { value: id, selected: id === now }, JETS[id].name));

/** One lesson, as shown on the card at the top of the screen. */
export interface Lesson { title: string; text: string; step: number; steps: number; progress: number; done: boolean; skip: string; tap: boolean }
export interface UiActions {
  /** What automatic graphics come to on this device, and what to do when the player picks something else. */
  automatic(): Level; graphics(): void; solo(): void; learn(): void; skip(): void; padName(): string | null; online(): void; jet(id: JetId): void; changed(): void; /** The mode being played, or picked in the menu. */ mode(): GameMode; /** What a jet carries in that mode. */ loadout(id: JetId): Loadout; /** Why a store cannot be hung, such as its price, or null. */ locked?: (jet: JetId, store: StoreId, mode: GameMode) => string | null; resume(): void; quit(): void; click(): void; hangar(): void; points(): number; replays(): void; campaign(): void; /** How far the pilot has come in it. */ progress(): string; ladder(): void; /** The pilot's rank. */ standing(): string; daily(): void; /** How many of today's challenges are done. */ today(): string }

export class Ui {
  private root = document.getElementById('ui')!; private layers = new Map<string, HTMLElement>(); private settings: Settings; private act: UiActions; private boardKey = ''; private coachKey = ''; private padWas: boolean[] = [];
  constructor(settings: Settings, act: UiActions) { this.settings = settings; this.act = act; this.root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) this.act.click(); }); }
  set(name: string, e: HTMLElement | null): void { this.layers.get(name)?.remove(); if (e) { (e.classList.contains('glass') ? e : e.querySelector<HTMLElement>('.glass'))?.setAttribute('data-glass', name); this.layers.set(name, e); this.root.append(e); } else this.layers.delete(name); }
  has(name: string): boolean { return this.layers.has(name); }

  loading(text: string | null): void { this.set('loading', text === null ? null : el('div', { cls: 'loading' }, el('div', { cls: 'wordmark' }, 'LevelFlight'), el('div', { role: 'status' }, text))); }
  toast(text: string, ms = 4500): void { const t = el('div', { cls: 'toast glass', role: 'status' }, text); this.set('toast', t); setTimeout(() => { if (this.layers.get('toast') === t) this.set('toast', null); }, ms); }

  /** Picks a control method and lists what does what. */
  private controls(open: boolean): HTMLElement {
    const s = this.settings, box = el('div', { cls: 'methods' }), about = el('p', { role: 'status' }), keys = el('div'), row = el('div', { cls: 'pick', role: 'group', ariaLabel: 'Control method' });
    const show = () => {
      for (const b of row.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === s.method)); row.style.setProperty('--at', String(Object.keys(METHODS).indexOf(s.method))); const pad = this.act.padName();
      about.textContent = `${METHODS[s.method].about}${s.method === 'gamepad' ? (pad ? ` Found: ${pad}.` : ' None found yet. Connect one and press any button on it. Until then the keyboard flies.') : ''}`; keys.replaceChildren(keyTable(keyRows(s.method)), el('h3', {}, 'In a helicopter'), keyTable(rotorRows(s.method)), el('h3', {}, 'On foot'), keyTable(footRows(s.method)));
    };
    for (const m of Object.keys(METHODS) as Method[]) { const b = el('button', { type: 'button' }, METHODS[m].name); b.dataset.id = m; b.onclick = () => { s.method = m; show(); this.act.changed(); }; row.append(b); }
    const onPad = () => { if (box.isConnected) show(); else { removeEventListener('gamepadconnected', onPad); removeEventListener('gamepaddisconnected', onPad); } }; addEventListener('gamepadconnected', onPad); addEventListener('gamepaddisconnected', onPad);
    show(); box.append(el('span', { cls: 'cap' }, 'Controls'), row, about, el('details', { open }, el('summary', {}, 'What each control does'), keys)); return box;
  }
  private options(): HTMLElement {
    const s = this.settings, ch = () => this.act.changed(), range = (label: string, min: number, max: number, key: 'sensitivity' | 'volume' | 'radio') => { const i = el('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(s[key]) }); const paint = () => i.style.setProperty('--at', `${((Number(i.value) - min) / (max - min)) * 100}%`); paint(); i.oninput = () => { s[key] = Number(i.value); paint(); ch(); }; return el('label', {}, label, i); };
    const inv = el('input', { type: 'checkbox', checked: s.invert }); inv.onchange = () => { s.invert = inv.checked; ch(); };
    const lev = el('input', { type: 'checkbox', checked: s.autoLevel }); lev.onchange = () => { s.autoLevel = lev.checked; ch(); };
    const aid = el('input', { type: 'checkbox', checked: s.aimHelp }); aid.onchange = () => { s.aimHelp = aid.checked; ch(); };
    const q = el('select', {}, ...(['auto', ...LEVELS] as const).map((v) => el('option', { value: v, selected: v === s.graphics }, v === 'auto' ? `Auto (${this.act.automatic()})` : v[0].toUpperCase() + v.slice(1)))); q.onchange = () => { s.graphics = q.value as Settings['graphics']; ch(); this.act.graphics(); };
    const cam = el('input', { type: 'checkbox', checked: s.killCam }); cam.onchange = () => { s.killCam = cam.checked; ch(); };
    const off = el('select', {}, ...(['manual', 'automatic'] as const).map((v) => el('option', { value: v, selected: v === s.takeoff }, v[0].toUpperCase() + v.slice(1)))); off.onchange = () => { s.takeoff = off.value as Settings['takeoff']; ch(); };
    return el('div', { cls: 'opts' }, el('label', {}, 'Takeoff', off), range('Aim speed', 0.3, 2.5, 'sensitivity'), range('Volume', 0, 1, 'volume'), range('Radio voices', 0, 1, 'radio'), el('label', {}, 'Flip up and down', inv), el('label', {}, 'Level out when I let go', lev), el('label', {}, 'Help aim the gun (not with a mouse)', aid), el('label', {}, 'Kill cam when I am shot down', cam), el('label', {}, 'Graphics', q));
  }

  /** A row that names what the jet carries and opens the loadout screen in place of the menu it is in. */
  loadoutRow(jet: () => JetId): { row: HTMLElement; show: () => void } {
    const about = el('small'), row = el('button', { cls: 'openload', type: 'button' }, el('strong', {}, 'Loadout'), about, el('span', {}, 'Change')), show = () => { const id = jet(); row.hidden = this.act.mode() === 'race' || !!JETS[id].helicopter; /* Its weapons are fixed */ if (!row.hidden) about.textContent = summary(id, this.act.loadout(id)); }; show();
    row.onclick = () => {
      const id = jet(), mode = this.act.mode(), under = this.layers.get('pause') ?? this.layers.get('campaign') ?? this.layers.get('ladder') ?? this.layers.get('menu'); if (!under) return; under.hidden = true;
      this.set('loadout', loadoutScreen({ jet: id, mode, modeName: MODES[mode].name.toLowerCase(), now: this.act.loadout(id), locked: this.act.locked, changed: (l) => { this.settings.loadouts[`${id}:${mode}`] = l; this.act.changed(); }, done: () => { this.closeLoadout(); this.act.jet(id); show(); row.focus(); } }));
      this.layers.get('loadout')!.querySelector<HTMLElement>('.primary')!.focus({ preventScroll: true });
    };
    return { row, show };
  }
  /** Hide what lies under a panel, or show it again. Returns false if there is nothing. */
  veil(on: boolean, ...names: string[]): boolean { const all = (names.length ? names : ['menu', 'pause']).flatMap((n) => this.layers.get(n) ?? []); for (const e of all) e.hidden = on; return all.length > 0; }
  /** After a match: a way to its best moments. `press` is for screens without keys. */
  encore(count: number, key: string, press: (() => void) | null): void {
    if (!count) { if (this.has('encore')) this.set('encore', null); return; } if (this.has('encore')) return; const what = `watch your best moment${count > 1 ? 's' : ''}`;
    if (press) { const b = el('button', { cls: 'encore glass', type: 'button' }, `Watch your best moment${count > 1 ? 's' : ''}`); b.onclick = press; this.set('encore', b); } else this.set('encore', el('div', { cls: 'encore glass' }, el('b', {}, key), ` to ${what}`));
  }
  private closeLoadout(): void { this.set('loadout', null); for (const n of ['menu', 'campaign', 'ladder', 'pause']) { const e = this.layers.get(n); if (e) e.hidden = false; } }
  /** How many things a jet has to fire, in a few words. */
  private armament(id: JetId): string { if (this.act.mode() === 'race') return 'Race trim'; const n = loadoutStats(id, this.act.loadout(id)).caps.reduce((a, b) => a + b, 0); return `${n} weapon${n === 1 ? '' : 's'}`; }

  menu(show: boolean): void {
    this.closeLoadout(); if (!show) { this.set('menu', null); return; }
    const s = this.settings, name = el('input', { type: 'text', value: s.name, placeholder: 'Your name', maxLength: 16, autocomplete: 'off', spellcheck: false }); name.oninput = () => { s.name = name.value; this.act.changed(); };
    const jets = el('div', { cls: 'jets', role: 'group', ariaLabel: 'Jet' }), pick = (id: JetId) => { s.jet = id; for (const b of jets.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === id)); this.act.jet(id); this.act.changed(); load.show(); }, load = this.loadoutRow(() => s.jet as JetId), arms = new Map<JetId, HTMLElement>();
    for (const id of FLYABLE) { const j = JETS[id], b = el('button', { type: 'button' }, el('strong', {}, j.name), (arms.set(id, el('span', {}, this.armament(id))), arms.get(id)!), el('small', {}, j.role)); b.dataset.id = id; b.setAttribute('aria-pressed', String(s.jet === id)); b.onclick = () => pick(id); jets.append(b); }
    const choice = <T extends string>(ids: T[], info: Record<T, { name: string; about: string }>, cls: string, ariaLabel: string, now: () => T, set: (id: T) => void): HTMLElement[] => {
      const about = el('p', { role: 'status' }), row = el('div', { cls: `pick ${cls}`, role: 'group', ariaLabel }), show = () => { about.textContent = info[now()].about; for (const b of row.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === now())); row.style.setProperty('--at', String(ids.indexOf(now()))); };
      for (const id of ids) { const b = el('button', { type: 'button' }, info[id].name); b.dataset.id = id; b.onclick = () => { set(id); show(); this.act.changed(); }; row.append(b); } show(); return [row, about];
    };
    const modes = choice(Object.keys(MODES) as GameMode[], MODES, 'modes', 'Game mode', () => s.mode, (m) => { s.mode = m; suit(); for (const [id, e] of arms) e.textContent = this.armament(id); }), told = el('p', { role: 'status' });
    const list = <T extends string>(label: string, ids: readonly T[], info: Record<T, { name: string; about: string }>, now: T, set: (id: T) => void): HTMLElement => { const e = el('select', {}, ...ids.map((id) => el('option', { value: id, selected: id === now }, info[id].name))); e.onchange = () => { const id = e.value as T; set(id); told.textContent = info[id].about; this.act.changed(); }; return el('label', {}, label, e); };
    const kinds = el('div', { cls: 'methods' }, ...choice(['race', 'trial'], RACES, 'two', 'Kind of race', () => (s.trial ? 'trial' : 'race'), (k) => { s.trial = k === 'trial'; suit(); })), rivals = el('label'), solo = el('button', { cls: 'primary', type: 'button' }, 'Fly against bots');
    const field = el('label'), courseInfo = Object.fromEntries(COURSE_IDS.map((id) => { const lap = bestOn(id).lap, ghost = ghostOn(id); return [id, { name: COURSES[id].name, about: `${COURSES[id].about}${lap ? ` Your best lap: ${lapTime(lap, 2)}.` : ''}${ghost ? ` Your ghost flies the ${JETS[ghost.jet].name}${ghost.time - (lap ?? 0) > 0.005 ? ` in ${lapTime(ghost.time, 2)}` : ''}.` : ''}` }]; })) as Record<CourseId, { name: string; about: string }>;
    // A race is flown on a course instead of a map, and without weapons.
    const suit = () => { const race = s.mode === 'race', now = race ? list('Course', COURSE_IDS, courseInfo, s.course, (c) => { s.course = c; }) : list('Map', MAP_IDS, MAPS, s.map, (m) => { s.map = m; }); field.replaceChildren(...now.childNodes); told.textContent = race ? courseInfo[s.course].about : ''; kinds.hidden = !race;
      // Helicopters and the bomber only fly where there is something for them to do.
      for (const b of jets.children) (b as HTMLElement).hidden = !canFly((b as HTMLElement).dataset.id as JetId, s.mode); if (!canFly(s.jet as JetId, s.mode)) pick(winged(s.jet as JetId)); load.show();
      // Nobody else flies in a time trial, so the choice of bots makes room for the ghost.
      const alone = race && s.trial; rivals.replaceChildren(...(alone ? list('Ghost', ['shown', 'hidden'] as const, GHOSTS, s.ghost ? 'shown' : 'hidden', (g) => { s.ghost = g === 'shown'; }) : list('Bots', DIFFICULTIES, DIFFICULTY, s.difficulty, (d) => { s.difficulty = d; })).childNodes); solo.textContent = alone ? 'Start time trial' : 'Fly against bots';
    };
    const where = [el('div', { cls: 'where' }, field, list('Sky', SKY_IDS, SKIES, s.sky, (k) => { s.sky = k; }), rivals), told]; suit();
    const hangar = el('button', { cls: 'second open', type: 'button' }, 'Hangar', el('span', {}, `${this.act.points().toLocaleString('en-US')} points`)); hangar.onclick = () => this.act.hangar(); const replays = el('button', { cls: 'second open', type: 'button' }, 'Replays', el('span', {}, 'Your best moments')); replays.onclick = () => this.act.replays();
    const story = el('button', { cls: 'second open', type: 'button' }, 'Campaign', el('span', {}, this.act.progress())); story.onclick = () => this.act.campaign();
    const ladder = el('button', { cls: 'second open', type: 'button' }, 'Ladder', el('span', {}, this.act.standing())); ladder.onclick = () => this.act.ladder(); const daily = el('button', { cls: 'second open', type: 'button' }, 'Daily challenges', el('span', {}, this.act.today())); daily.onclick = () => this.act.daily();
    const net = el('button', { cls: 'second', type: 'button' }, 'Play with friends');
    const learn = el('button', { cls: 'second learn', type: 'button' }, s.trained ? 'Flying lessons' : 'New here? Learn to fly'); learn.onclick = () => this.act.learn(); solo.onclick = () => this.act.solo(); net.onclick = () => this.act.online();
    const credits = Object.values(MODEL_FILES).filter((m) => m).map((m) => `${m!.credit} (${m!.licence})`);
    this.set('menu', el('div', { cls: 'menu glass' }, el('div', { cls: 'scroll' }, el('div', {}, el('h1', { cls: 'wordmark' }, 'Level', el('br'), 'Flight')), el('div', { cls: 'doors' }, daily, ladder, story), el('div', { cls: 'methods' }, ...modes, kinds, ...where),
      el('label', { cls: 'field' }, el('span', {}, 'Callsign'), name), hangar, replays, load.row, jets, this.controls(false),
      el('details', {}, el('summary', {}, 'Settings'), this.options()), ...(credits.length ? [el('p', { cls: 'credits' }, `Jet models: ${credits.join(', ')}`)] : [])), el('div', { cls: 'foot' }, el('div', { cls: 'go' }, solo, net, learn))));
  }
  pause(show: boolean, info?: { training: boolean; online: boolean; /** This device runs the match for everyone. */ hosting?: boolean; /** The match has only just been started. */ fresh?: boolean; invite: HTMLElement | null; jet: JetId; /** Today's challenges. */ daily?: HTMLElement; /** Leaving now counts as a defeat on the ladder. */ stakes?: boolean; /** In the campaign: the mission, its orders, and how to start it afresh. */ mission?: { name: string; orders: HTMLElement; again(): void } | null }): void {
    this.closeLoadout(); if (!show) { this.set('pause', null); return; }
    const go = el('button', { cls: 'primary', type: 'button' }, info?.fresh ? 'Start flying' : 'Resume'), quit = el('button', { cls: 'second', type: 'button' }, info?.training ? 'Leave lessons' : info?.mission ? 'Leave mission' : info?.stakes ? 'Leave and lose' : 'Leave match'); go.onclick = () => this.act.resume(); quit.onclick = () => this.act.quit(); const replays = el('button', { cls: 'second learn', type: 'button' }, 'Replays'); replays.onclick = () => this.act.replays();
    const task = info?.mission, again = el('button', { cls: 'second', type: 'button' }, 'Start again'); again.onclick = () => task?.again();
    const sel = el('select', {}, ...(info?.training || task ? JET_IDS.map((id) => el('option', { value: id, selected: id === info?.jet }, JETS[id].name)) : flyOptions(this.act.mode(), info?.jet ?? ''))), load = this.loadoutRow(() => sel.value as JetId); sel.onchange = () => { this.settings.jet = sel.value; this.act.jet(sel.value as JetId); this.act.changed(); load.show(); };
    this.set('pause', el('div', { cls: 'sheet' }, el('div', { cls: 'glass' }, el('div', { cls: 'scroll' }, el('h2', {}, info?.fresh ? 'Your match is ready' : task ? task.name : 'Paused'), ...(info?.online ? [el('p', {}, info.fresh ? 'Send your friends the link. They can join at any time, also while you fly.' : 'The match keeps going while you are here.'), ...(info.hosting ? [el('p', {}, 'Your device runs this match. Keep the game open: the match stops when you leave, and stands still while a phone shows another app.')] : [])] : []), ...(info?.invite ? [info.invite] : []), ...(task ? [task.orders] : []), el('div', { cls: `go${task ? ' task' : ''}` }, go, ...(task ? [again] : []), quit, ...(info?.training || info?.fresh ? [] : [replays])), ...(info?.stakes ? [el('p', {}, 'This is a ladder match. Leaving it now counts as a defeat.')] : []), ...(info?.daily ? [info.daily] : []), el('div', { cls: 'opts' }, el('label', {}, 'Next jet', sel)), ...(info?.training ? [] : [load.row]), this.controls(true), this.options())))); go.focus();
  }

  /** The lesson card. Only touches the page when something on it changed. */
  coach(l: Lesson | null): void {
    if (!l) { if (this.coachKey) { this.set('coach', null); this.coachKey = ''; } return; }
    const key = `${l.step}|${l.text}|${l.done}|${l.skip}|${l.tap}`, bar = this.layers.get('coach')?.querySelector<HTMLElement>('.bar i');
    if (key === this.coachKey) { if (bar) bar.style.width = `${Math.round(l.progress * 100)}%`; return; } this.coachKey = key;
    const skip = l.tap ? el('button', { cls: 'second', type: 'button' }, 'Skip step') : el('small', {}, `${l.skip} skips this step`); if (l.tap) (skip as HTMLButtonElement).onclick = () => this.act.skip();
    const fill = el('i'); fill.style.width = `${Math.round(l.progress * 100)}%`;
    this.set('coach', el('div', { cls: `coach glass${l.done ? ' ok' : ''}`, role: 'status' }, el('header', {}, el('strong', {}, l.done ? 'Well done' : l.title), el('span', {}, `${l.step} of ${l.steps}`)), el('p', {}, l.text), el('div', { cls: 'bar' }, fill), skip));
  }
  /** After the last lesson. */
  graduate(show: boolean, tips: string[] = []): void {
    if (!show) { this.set('graduate', null); return; }
    const go = el('button', { cls: 'primary', type: 'button' }, 'Fly against bots'), quit = el('button', { cls: 'second', type: 'button' }, 'Back to menu'); go.onclick = () => this.act.solo(); quit.onclick = () => this.act.quit();
    this.set('graduate', el('div', { cls: 'sheet' }, el('div', { cls: 'glass' }, el('div', { cls: 'scroll' }, el('h2', {}, 'You are ready to fight'), el('ul', {}, ...tips.map((t) => el('li', {}, t))), el('div', { cls: 'go' }, go, quit))))); go.focus();
  }

  /** Menus by gamepad: d-pad moves, A picks, B or Menu resumes. Call every frame while no jet is being flown. */
  padMenu(): void {
    const g = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected); if (!g) return; const down = g.buttons.map((b) => b.pressed), hit = (n: number) => down[n] && !this.padWas[n], was = this.padWas.length; const up = hit(12) || hit(14), next = hit(13) || hit(15), ok = hit(0), back = hit(1) || hit(9), side = hit(14) ? -1 : hit(15) ? 1 : 0; this.padWas = down; if (!was) return;
    const layer = this.layers.get('loadout') ?? this.layers.get('replay') ?? this.layers.get('replays') ?? this.layers.get('graduate') ?? this.layers.get('debrief') ?? this.layers.get('pause') ?? this.layers.get('online') ?? this.layers.get('campaign') ?? this.layers.get('ladder') ?? this.layers.get('daily') ?? this.layers.get('hangar') ?? this.layers.get('menu'); if (!layer) return;
    if (back && this.has('loadout')) { layer.querySelector<HTMLElement>('.back')!.click(); return; }
    if (back && (this.has('replay') || this.has('replays'))) { layer.querySelector<HTMLElement>('[data-key="done"]')?.click(); return; }
    if (back && this.has('pause')) { this.act.resume(); return; }
    if (back && this.has('online')) { layer.querySelector<HTMLElement>('[data-back]')?.click(); return; }
    if (back && ['hangar', 'campaign', 'ladder', 'daily'].some((n) => this.has(n))) { layer.querySelector<HTMLElement>('[data-key="done"]')?.click(); return; }
    const all = [...layer.querySelectorAll<HTMLElement>('button, input, select, summary')].filter((e) => e.offsetParent && !(e as HTMLButtonElement).disabled), at = all.indexOf(document.activeElement as HTMLElement), e = all[at];
    if (side && e instanceof HTMLInputElement && e.type === 'range') { if (side > 0) e.stepUp(); else e.stepDown(); e.dispatchEvent(new Event('input')); }
    else if (side && e instanceof HTMLSelectElement) { e.selectedIndex = Math.max(0, Math.min(e.options.length - 1, e.selectedIndex + side)); e.dispatchEvent(new Event('change')); }
    else if (up || next) all[at < 0 ? 0 : (at + (next ? 1 : -1) + all.length) % all.length]?.focus();
    else if (ok) e?.click();
  }
  /** Forget held buttons, so one that was down while flying does not count as a press in the menu. */
  padReset(): void { this.padWas = []; }

  /** The laps of a time trial, newest first. */
  trialBoard(show: boolean, course: CourseId, laps: readonly { time: number; clean: boolean }[], best: number | undefined, earned: { total: number; parts: string } | null): void {
    if (!show) { if (this.boardKey) { this.set('board', null); this.boardKey = ''; } return; }
    const key = JSON.stringify([course, laps.length, best, earned?.total]); if (key === this.boardKey) return; this.boardKey = key; const quickest = Math.min(...laps.filter((l) => l.clean).map((l) => l.time));
    const rows = laps.map((l, i) => el('tr', { cls: l.clean ? '' : 'void' }, el('td', {}, `Lap ${i + 1}`), el('td', { cls: l.clean && l.time === quickest ? 'quickest' : '' }, lapTime(l.time, 2)), el('td', {}, !l.clean ? 'Did not count' : best !== undefined && l.time <= best ? 'Best' : best !== undefined ? `+${(l.time - best).toFixed(2)}` : ''))).reverse().slice(0, 8);
    this.set('board', el('div', { cls: 'board race glass' }, el('h2', {}, 'Time trial'), el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, COURSES[course].name), el('th', {}, 'Time'), el('th', {}, best ? `Your best: ${lapTime(best, 2)}` : ''))), el('tbody', {}, ...(rows.length ? rows : [el('tr', {}, el('td', { colSpan: 3 }, 'No laps yet'))]))),
      ...(earned ? [el('p', { cls: 'earned' }, el('strong', {}, `${earned.total.toLocaleString('en-US')} points earned `), el('span', {}, earned.parts))] : [])));
  }
  /** Everybody in a race, from first to last. */
  raceBoard(show: boolean, roster: RosterEntry[], myId: number, q: RaceSnap, over: boolean, earned: { total: number; parts: string } | null): void {
    if (!show) { if (this.boardKey) { this.set('board', null); this.boardKey = ''; } return; }
    const order = standings(q.racers), first = order[0], key = JSON.stringify([order.map((r) => [r.id, r.finish, r.best]), over, earned?.total, roster.length]); if (key === this.boardKey) return; this.boardKey = key;
    const mine = order.findIndex((r) => r.id === myId), done = !!order[mine]?.finish, quickest = Math.min(...order.map((r) => r.best || Infinity));
    const rows = order.map((r, i) => { const p = roster.find((o) => o.id === r.id); return el('tr', { cls: r.id === myId ? 'you' : '' }, el('td', {}, `${i + 1}  ${p?.name ?? ''} `, el('span', { cls: 'jet' }, p ? `${JETS[p.type].name}${p.ace ? ', ace' : p.bot ? ', bot' : ''}` : '')), el('td', {}, r.finish ? (i ? `+${(r.finish - first.finish).toFixed(1)}` : lapTime(r.finish)) : over ? 'Not finished' : 'Racing'), el('td', { cls: r.best === quickest ? 'quickest' : '' }, r.best ? lapTime(r.best) : '')); });
    this.set('board', el('div', { cls: 'board race glass' }, el('h2', {}, done ? (mine ? `You finished ${mine + 1} of ${order.length}` : 'You won the race') : over ? 'The race is over' : 'Race'), el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, COURSES[q.course].name), el('th', {}, 'Time'), el('th', {}, 'Best lap'))), el('tbody', {}, ...rows)),
      ...(earned && done ? [el('p', { cls: 'earned' }, el('strong', {}, `${earned.total.toLocaleString('en-US')} points earned `), el('span', {}, earned.parts))] : [])));
  }
  board(show: boolean, roster: RosterEntry[] = [], myId = -1, score: [number, number] = [0, 0], title = 'Scores', earned: { total: number; parts: string } | null = null, ground = false): void {
    if (!show) { if (this.boardKey) { this.set('board', null); this.boardKey = ''; } return; }
    const key = JSON.stringify([roster, score, title, earned]); if (key === this.boardKey) return; this.boardKey = key;
    const mine = roster.find((r) => r.id === myId)?.team ?? 0;
    const table = (t: Team) => el('table', { cls: t === mine ? 'blue' : 'red' }, el('caption', {}, `${TEAM_NAMES[t]}  ${score[t]}`), el('thead', {}, el('tr', {}, el('th', {}, 'Pilot'), ground ? el('th', {}, 'Targets') : '', el('th', {}, 'Kills'), el('th', {}, 'Deaths'))),
      el('tbody', {}, ...roster.filter((r) => r.team === t && takesSeat(r)).sort((a, b) => b.razed - a.razed || b.kills - a.kills || a.deaths - b.deaths).map((r) => el('tr', { cls: r.id === myId ? 'you' : '' }, el('td', {}, `${r.name} `, el('span', { cls: 'jet' }, JETS[r.type].name + (r.ace ? ', ace' : r.wing === myId ? ', your wingman' : r.bot ? ', bot' : ''))), ground ? el('td', {}, String(r.razed)) : '', el('td', {}, String(r.kills)), el('td', {}, String(r.deaths))))));
    this.set('board', el('div', { cls: 'board glass' }, el('h2', {}, title), el('div', { cls: 'teams' }, table(mine), table(mine ? 0 : 1)), ...(earned ? [el('p', { cls: 'earned' }, el('strong', {}, `${earned.total.toLocaleString('en-US')} points earned `), el('span', {}, earned.parts))] : [])));
  }
}
