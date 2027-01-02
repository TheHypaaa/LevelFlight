/** The ranked ladder's screens: where the pilot stands, the match that comes next, and what the last one changed. */
import { type JetId, MAPS, RANKED, RANKS, RIVALS, SKIES, type Settled, canFly, flownWell, forfeit, nextMatch, opponents, placeAt, played, rankIndex, rankOf, settle, winged, type Result } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import { points } from './hangar.ts';
import type { ProfileStore } from './profile.ts';
import { nth } from './racehud.ts';
import { type Board, newKey, send, shared, top, withdraw } from './standings.ts';
import { MODES, type Ui, el, flyOptions } from './ui.ts';

const num = (n: number): string => n.toLocaleString('en-US');
const some = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const RESULT: Record<Result, string> = { win: 'Won', draw: 'Drawn', loss: 'Lost' };
/** How far a rating is on the way to the next rank. */
function way(rating: number): HTMLElement {
  const i = rankIndex(rating), next = RANKS[i + 1], from = Math.max(RANKS[i].from, (RANKS[1].from) - 200), fill = el('i'); fill.style.width = `${next ? Math.max(0, Math.min(100, ((rating - from) / (next.from - from)) * 100)) : 100}%`;
  return el('div', { cls: 'way' }, el('div', { cls: 'bar' }, fill), el('small', {}, next ? `${num(next.from - rating)} to ${next.name}` : 'The highest rank'));
}

export class LadderUi {
  private ui: Ui; private s: Settings; private store: ProfileStore; private act: { changed(): void; closed(): void; fly(): void };
  /** The match being flown: whether it counts already, what it came to, and seconds since it ended. */
  private match: { sure: boolean; end: Settled | null; over: number } | null = null; /** Lets go of the lock that other tabs look at. */ private release: (() => void) | null = null;
  /** Which pilots the list shows. */ private people = false;
  constructor(ui: Ui, settings: Settings, store: ProfileStore, act: { changed(): void; closed(): void; fly(): void }) { this.ui = ui; this.s = settings; this.store = store; this.act = act; }
  get open(): boolean { return this.ui.has('ladder'); }
  get flying(): boolean { return !!this.match; }
  /** Whether leaving now counts as a defeat. */
  get sure(): boolean { return !!this.match?.sure && !this.match.end; }
  get next() { return nextMatch(this.store.data.ladder); }
  /** For the menu. */
  get standing(): string { const l = this.store.data.ladder; return played(l) ? `${rankOf(l.rating).name}, ${num(l.rating)}` : 'Ranked matches'; }

  enter(): void {
    this.reckon(); const d = this.store.data; if (!d.ladder.seed) { d.ladder.seed = 1 + Math.floor(Math.random() * 1e9); this.store.save(); }
    const l = d.ladder, n = this.next, rank = rankOf(l.rating), place = placeAt(l.rating); if (!canFly(this.s.jet as JetId, n.mode)) { this.s.jet = winged(this.s.jet as JetId); this.act.changed(); }
    const load = this.ui.loadoutRow(() => this.s.jet as JetId), jet = el('select', {}, ...flyOptions(n.mode, this.s.jet)); jet.onchange = () => { this.s.jet = jet.value; this.act.changed(); load.show(); };
    const fly = el('button', { cls: 'primary', type: 'button' }, 'Fly this match'), done = el('button', { cls: 'second', type: 'button' }, 'Back'); fly.onclick = () => { fly.disabled = true; this.act.fly(); }; done.dataset.key = 'done'; done.onclick = () => this.leave();
    const foes = opponents(l.rating), form = l.form.length ? el('p', {}, `Last ${l.form.length === 1 ? 'match' : 'matches'}: ${l.form.map((r, i) => (i ? RESULT[r].toLowerCase() : RESULT[r])).join(', ')}`) : '';
    this.ui.set('ladder', el('div', { cls: 'menu glass hangar ladder' }, el('header', {}, el('h2', {}, 'Ladder'), el('span', {}, `${nth(place)} of ${RIVALS.length + 1}`)), el('div', { cls: 'scroll' },
      el('div', { cls: 'rank' }, el('strong', {}, rank.name), el('b', {}, num(l.rating)), way(l.rating), ...(played(l) ? [el('p', {}, `${some(l.won, 'win')}, ${some(l.lost, 'defeat')}${l.drawn ? `, ${some(l.drawn, 'draw')}` : ''}. Best rating ${num(l.best)}.`), form] : [el('p', {}, 'Win to climb. The better you get, the better your enemies are.')])),
      el('section', { cls: 'nextup' }, el('h3', {}, 'Your next match'), el('strong', {}, MODES[n.mode].name), el('small', {}, `${MAPS[n.map].name}, ${SKIES[n.sky].name.toLowerCase()}${n.sky === 'changing' ? ' weather' : ''}`), el('p', {}, `Against ${foes.slice(0, -1).join(', ')} and ${foes.at(-1)}`)),
      el('div', { cls: 'opts' }, el('label', {}, 'Jet', jet)), load.row, shared ? this.boards() : this.table(l.rating),
      el('p', { cls: 'credits' }, `${shared ? 'The ladder\'s own' : 'The other'} pilots are flown by the computer. Once a match has run for ${RANKED.commit} seconds, leaving it or closing the game counts as a defeat. Your rating is kept in this browser.`)), el('div', { cls: 'foot' }, el('div', { cls: 'go' }, fly, done))));
    load.show(); fly.focus({ preventScroll: true });
  }
  close(): void { this.ui.set('ladder', null); }
  leave(): void { this.close(); this.act.closed(); }

  /** The top of the ladder, and the pilots around this one. */
  private table(rating: number): HTMLElement {
    const all = [...RIVALS.map((r) => ({ ...r, me: false })), { name: this.s.name.trim() || 'You', rating, me: true, ace: false }].sort((a, b) => b.rating - a.rating || Number(b.me) - Number(a.me)), at = all.findIndex((r) => r.me), rows: HTMLElement[] = []; let last = -1;
    all.forEach((r, i) => { if (i > 2 && Math.abs(i - at) > 2) return; if (i > last + 1) rows.push(el('li', { cls: 'gap', ariaHidden: 'true' }, '···')); last = i; rows.push(el('li', { cls: r.me ? 'me' : '' }, el('span', {}, String(i + 1)), el('strong', {}, r.name, r.ace ? el('small', {}, 'Ace') : ''), el('b', {}, num(r.rating)))); });
    return el('ol', { cls: 'standings', ariaLabel: 'The ladder' }, ...rows);
  }

  // --- Other people ---------------------------------------------------------------
  /** Lets the shared ladder know, if the pilot has joined it. What does not get through goes along the next time. */
  private report(): void { const l = this.store.data.ladder; if (shared && l.key) void send(l, this.s.name.trim()).catch(() => {}); }
  /** The computer's pilots or the people, whichever is picked. */
  private boards(): HTMLElement {
    const pick = el('div', { cls: 'pick two', role: 'group', ariaLabel: 'Pilots on the list' }), body = el('div', { cls: 'stack' }), show = () => { [...pick.children].forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === this.people))); pick.style.setProperty('--at', this.people ? '1' : '0'); if (this.people) void this.meet(body); else body.replaceChildren(this.table(this.store.data.ladder.rating)); };
    for (const [i, text] of ['Computer pilots', 'Real players'].entries()) { const b = el('button', { type: 'button' }, text); b.onclick = () => { this.people = i === 1; show(); }; pick.append(b); } show(); return el('div', { cls: 'stack' }, pick, body);
  }
  private async meet(body: HTMLElement): Promise<void> {
    const l = this.store.data.ladder, joined = l.key; body.replaceChildren(el('p', { role: 'status' }, 'Asking the shared ladder')); let b: Board | null = null;
    try { b = await (joined ? send(l, this.s.name.trim()) : top()); } catch { /* said below */ } if (!this.people || !body.isConnected || this.store.data.ladder.key !== joined) return;
    if (!b) { const again = el('button', { cls: 'second', type: 'button' }, 'Try again'); again.onclick = () => void this.meet(body); body.replaceChildren(el('p', {}, `The shared ladder cannot be reached right now.${joined ? ' Your rating is safe and is sent the next time.' : ''}`), again); return; }
    const go = el('button', { cls: 'second', type: 'button' }, joined ? 'Leave the shared ladder' : 'Join'), rows: HTMLElement[] = []; let last = 0;
    for (const r of b.rows) { if (r.place > last + 1) rows.push(el('li', { cls: 'gap', ariaHidden: 'true' }, '···')); last = r.place; rows.push(el('li', { cls: r.me ? 'me' : '' }, el('span', {}, String(r.place)), el('strong', {}, r.name), el('b', {}, num(r.rating)))); }
    const list = rows.length ? [el('ol', { cls: 'standings', ariaLabel: 'Real players' }, ...rows)] : [el('p', {}, 'Nobody has joined yet. Be the first.')];
    if (joined) { go.onclick = () => { go.disabled = true; withdraw(joined).then(() => { this.store.data.ladder.key = ''; this.store.save(); void this.meet(body); }, () => { go.disabled = false; this.ui.toast('The shared ladder cannot be reached right now. You are still on it.'); }); }; body.replaceChildren(el('p', {}, `You are ${nth(b.place!)} of ${num(b.total)}.${b.rating! < l.rating ? ` The shared ladder lets ratings rise only step by step. Yours shows as ${num(b.rating!)} for now.` : ''}`), ...list, go); return; }
    const name = el('input', { type: 'text', value: this.s.name, placeholder: 'Your name', maxLength: 16, autocomplete: 'off', spellcheck: false }); name.oninput = () => { this.s.name = name.value; this.act.changed(); };
    go.onclick = () => { if (!this.s.name.trim()) { name.focus(); this.ui.toast('Enter a callsign first.'); return; } this.store.data.ladder.key = newKey(); this.store.save(); void this.meet(body); };
    body.replaceChildren(...list, el('p', {}, 'Join to be ranked with everyone who plays. Your callsign, rating and number of matches are sent to the shared ladder, and everyone can see your callsign and rating. You can leave at any time.'), el('label', { cls: 'field' }, el('span', {}, 'Callsign'), name), go);
  }

  // --- The match ----------------------------------------------------------------
  /** Takes the match for this tab. Returns false if another tab is flying one. */
  async claim(): Promise<boolean> {
    if (!navigator.locks) return true; this.free();
    return new Promise((done) => { void navigator.locks.request('levelflight-ladder', { ifAvailable: true }, (lock) => { if (!lock) { done(false); return; } return new Promise<void>((free) => { this.release = free; done(true); }); }).catch(() => done(true)); });
  }
  free(): void { this.release?.(); this.release = null; }
  begin(): void { this.match = { sure: false, end: null, over: 0 }; }
  /** Called every frame with the seconds that have passed in the match. Writes down early that it is on, in case the game is closed. */
  live(time: number): void { const m = this.match; if (m && !m.sure && !m.end && time >= RANKED.commit) { m.sure = true; this.store.data.ladder.flying = true; this.store.save(); } }
  /** The match is decided. `earned` is what the pilot made in it, without the points for the result. */
  decide(result: Result, earned: number): void { const m = this.match; if (!m || m.end) return; m.end = settle(this.store.data.ladder, result, flownWell(this.next.mode, earned)); this.store.earn(m.end.points); this.store.save(); this.report(); }
  /** True once the scores have been up for long enough. */
  due(dt: number): boolean { const m = this.match; return !!m?.end && (m.over += dt) > 6; }
  /** The pilot leaves the match. Returns what it cost them, in words. */
  quit(): string { const m = this.match, lost = this.sure; this.match = null; const text = lost ? this.lose() : ''; if (m) this.free(); return text; }
  private lose(): string { const r = forfeit(this.store.data.ladder); this.store.save(); this.report(); return `The ladder match counts as a defeat. Your rating is ${num(r.now)}, ${num(r.was - r.now)} less.`; }
  /** A match from before the game was closed counts as left, unless another tab is still flying it. */
  reckon(): void { if (this.match || !this.store.data.ladder.flying) return; void this.claim().then((mine) => { if (!mine) return; this.free(); if (this.match || !this.store.data.ladder.flying) return; const text = this.lose(); this.ui.toast(`You left your last match. ${text}`, 9000); if (this.open) this.enter(); else if (this.ui.has('menu')) this.act.closed(); }); }

  /** What the match changed. */
  debrief(earned: number, parts: string, go: { next(): void; leave(): void }): void {
    const r = this.match!.end!, by = r.now - r.was, moved = r.placeWas - r.place, next = el('button', { cls: 'primary', type: 'button' }, 'Next match'), back = el('button', { cls: 'second', type: 'button' }, 'Back to the menu'); next.onclick = () => go.next(); back.onclick = () => go.leave(); const total = earned + r.points; this.ui.set('toast', null);
    this.ui.set('debrief', el('div', { cls: 'sheet' }, el('div', { cls: 'glass' }, el('div', { cls: 'scroll debrief ladder' }, el('h2', {}, { win: 'Victory', draw: 'A draw', loss: 'Defeat' }[r.result]),
      el('div', { cls: 'rank' }, el('strong', {}, rankOf(r.now).name), el('b', {}, num(r.now), el('span', { cls: by < 0 ? 'down' : 'up' }, `${by < 0 ? '−' : '+'}${Math.abs(by)}`)), way(r.now), el('p', {}, r.promoted ? `You are promoted to ${r.promoted.name}.` : rankIndex(r.now) < rankIndex(r.was) ? `You are back to ${rankOf(r.now).name}.` : ''), el('p', {}, moved ? `You ${moved > 0 ? 'climb' : 'drop'} ${some(Math.abs(moved), 'place')} to ${nth(r.place)}.` : `You stay ${nth(r.place)} on the ladder.`)),
      ...(total ? [el('p', { cls: 'earned' }, el('strong', {}, `${points(total)} earned `), el('span', {}, [...(r.points ? [`New rank: ${num(r.points)}`] : []), ...(parts ? [parts] : [])].join(', ')))] : []), el('div', { cls: 'go' }, next, back)))));
    next.focus();
  }
}
