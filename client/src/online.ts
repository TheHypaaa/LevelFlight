/** The sheets for playing online: starting a match for friends, joining one, and the invite itself. */
import { DIFFICULTY, SKIES, canFly, type JetId, winged, type RosterEntry, type Sides, readCode } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import { direct, exchange, inviteLink, linkIsLocal } from './net.ts';
import { type Door, REASONS, Refused, wait } from './wire.ts';
import type { Ticket } from './session.ts';
import { MODES, type Ui, el, placeOf, setupOf, flyOptions } from './ui.ts';

const SIDES: Record<Sides, { name: string; about: string }> = {
  together: { name: 'On my team', about: 'Up to five of you against bots.' },
  against: { name: 'On both teams', about: 'Up to ten of you, spread evenly over the two teams.' },
};
export interface OnlineActions { join(ticket: Ticket, status: (text: string) => void, signal: AbortSignal): Promise<void>; back(): void; changed(): void }

const button = (cls: string, text: string, onclick: () => void) => el('button', { cls, type: 'button', onclick }, text);
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export class OnlineUi {
  private ui: Ui; private settings: Settings; private act: OnlineActions; private stop = new AbortController(); private known: Map<number, string> | null = null; private door: Door | null = null;
  constructor(ui: Ui, settings: Settings, act: OnlineActions) { this.ui = ui; this.settings = settings; this.act = act; }

  close(): void { this.stop.abort(); this.door?.close(); this.door = null; this.ui.set('online', null); }
  private show(title: string, back: string, ...kids: HTMLElement[]): void {
    this.close(); this.stop = new AbortController(); this.ui.menu(false);
    const quit = button('second', back, () => { this.close(); this.act.back(); }); quit.dataset.back = '1'; // The gamepad's B button looks for this
    this.ui.set('online', el('div', { cls: 'sheet' }, el('div', { cls: 'glass' }, el('div', { cls: 'scroll online' }, el('h2', {}, title), ...kids, quit))));
  }
  private callsign(): HTMLElement {
    const s = this.settings, name = el('input', { type: 'text', value: s.name, placeholder: 'Your name', maxLength: 16, autocomplete: 'off', spellcheck: false }); name.oninput = () => { s.name = name.value; this.act.changed(); };
    return el('label', { cls: 'field' }, el('span', {}, 'Callsign'), name);
  }
  /** Runs one attempt to join, with the buttons locked and the outcome written into `status`. */
  private async go(ticket: Ticket, status: HTMLElement): Promise<void> {
    const signal = this.stop.signal, buttons = [...document.querySelectorAll<HTMLButtonElement>('.online button:not([data-back])')]; for (const b of buttons) b.disabled = true;
    const say = (text: string, bad = false) => { if (!signal.aborted) { status.textContent = text; status.classList.toggle('error', bad); } }; say('Joining');
    try { await this.act.join(ticket, say, signal); if (!signal.aborted) this.close(); }
    catch (e) { if (signal.aborted) return; if (!(e instanceof Refused)) console.error(e); say(e instanceof Refused ? e.message : REASONS.failed, true); for (const b of buttons) b.disabled = false; }
  }

  /** Start a match for friends, type a code, or meet strangers. */
  open(): void {
    const s = this.settings, status = el('p', { cls: 'status', role: 'status' }), about = el('p'), sides = el('div', { cls: 'pick two', role: 'group', ariaLabel: 'Where friends fly' });
    const paint = () => { about.textContent = SIDES[s.sides].about; for (const b of sides.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === s.sides)); sides.style.setProperty('--at', s.sides === 'together' ? '0' : '1'); };
    for (const id of ['together', 'against'] as const) { const b = button('', SIDES[id].name, () => { s.sides = id; paint(); this.act.changed(); }); b.dataset.id = id; sides.append(b); } paint();
    const setup = setupOf(s), code = el('input', { type: 'text', placeholder: 'Code or link', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false });
    const enter = () => { const c = readCode(code.value); if (c) void this.go({ code: c }, status); else { status.textContent = 'A match code has five letters and digits. You can also paste the whole link.'; status.classList.add('error'); } };
    code.onkeydown = (e) => { if (e.key === 'Enter') enter(); };
    this.show('Play online', 'Back',
      el('p', {}, `${MODES[s.mode].name} on ${placeOf(s)}, ${SKIES[s.sky].name.toLowerCase()}. Bots fill the empty seats, on ${DIFFICULTY[s.difficulty].name}.`), this.callsign(),
      s.mode === 'race' ? el('p', {}, 'Up to ten of you, all racing each other. Friends who join in the first moments start with you. Later ones take over from a bot.') : el('div', { cls: 'methods' }, el('span', { cls: 'cap' }, 'Friends fly'), sides, about),
      button('primary', 'Start a match and invite friends', () => void this.go({ friends: s.sides, setup }, status)),
      el('div', { cls: 'field code' }, el('span', {}, 'Have a code?'), code, button('join', 'Join', enter)),
      ...(direct ? [] : [button('second', 'Join a public match', () => void this.go({ open: setup }, status))]), status);
    // Find out early, so that a sleeping match server is up by the time a button is pressed.
    const signal = this.stop.signal, say = (text: string, bad = false) => { if (!signal.aborted && !document.querySelector('.online button:disabled')) { status.textContent = text; status.classList.toggle('error', bad); } };
    exchange().then((x) => x.greet(say, signal)).then((text) => say(text), (e: unknown) => say(e instanceof Refused ? e.message : '', true));
  }

  /** The host reloaded the page, which stopped the match. Friends come back by themselves once it runs again. */
  reopen(code: string): void {
    const s = this.settings, status = el('p', { cls: 'status', role: 'status' });
    this.show('You were hosting a match', 'Go to the menu', el('p', {}, 'It stopped when this page closed. Open it again under the same link, and friends who are still waiting come back by themselves. The score starts over.'),
      button('primary', 'Open the match again', () => void this.go({ friends: s.sides, setup: setupOf(s), code }, status)), status);
  }

  /** Someone followed an invite link, or `lost` the match they were in and may go back. */
  invited(code: string, lost = '', early?: Promise<Door>): void {
    const s = this.settings, about = el('p', { role: 'status' }, 'Looking for the match'), status = el('p', { cls: 'status', role: 'status' });
    const jet = el('select', {}, ...flyOptions(null, s.jet)); jet.onchange = () => { s.jet = jet.value; this.act.changed(); };
    let signal: AbortSignal; const join = button('primary', lost ? 'Go back in' : 'Join the match', () => { const door = this.door; if (door) void this.go({ door }, status).then(() => { if (!signal.aborted) this.invited(code, lost || status.textContent!); }); }); join.disabled = true;
    const again = button('second', 'Try again', () => this.invited(code, lost)); again.hidden = true;
    this.show(lost ? 'You are out of the match' : 'You are invited to a match', 'Go to the menu', ...(lost ? [el('p', {}, lost)] : []), about, this.callsign(), el('div', { cls: 'opts' }, el('label', {}, 'Jet', jet)), join, again, status);
    signal = this.stop.signal; const fail = (e: unknown) => { if (signal.aborted) return; about.textContent = e instanceof Refused ? e.message : REASONS.failed; join.hidden = true; again.hidden = false; };
    void (async () => {
      const say = (text: string) => { if (!signal.aborted) about.textContent = text; }, x = await exchange(); let door: Door | null = null;
      while (!door) { // The host may just have the game in the background, to send the link
        try { door = await (early ?? x.knock(code, say, signal)); } catch (e) { if (signal.aborted || !(e instanceof Refused) || !e.again) throw e; say(`${e.message} Still trying.`); await wait(3000); if (signal.aborted) return; } early = undefined;
      }
      if (signal.aborted) { door.close(); return; } this.door = door; const m = door.card;
      const who = m.pilots.length ? ` ${listed(m.pilots)} ${m.pilots.length > 1 ? 'are' : 'is'} flying.` : ''; if (!m.seats) throw new Refused(REASONS.seats);
      if (!canFly(s.jet as JetId, m.mode)) { s.jet = winged(s.jet as JetId); this.act.changed(); } jet.replaceChildren(...flyOptions(m.mode, s.jet)); about.textContent = `${MODES[m.mode].name} on ${placeOf(m)}${m.sides === 'together' && m.mode !== 'race' ? ', on the same team' : ''}.${who}`; join.disabled = false; join.focus();
    })().catch(fail);
  }

  /** The code and link of the match you are in, for the pause screen. */
  invite(code: string): HTMLElement {
    const link = inviteLink(code), status = el('p', { cls: 'status', role: 'status' }, linkIsLocal ? 'This link works only on this computer. Open the game at its network address to invite others.' : ''), box = el('input', { type: 'text', readOnly: true, value: link, ariaLabel: 'Invite link' }); box.onfocus = () => box.select();
    const copy = button('second', 'Copy invite link', () => { navigator.clipboard.writeText(link).then(() => { status.textContent = 'Link copied. Send it to your friends.'; }, () => { box.focus(); box.select(); status.textContent = 'Copy the marked link and send it to your friends.'; }); });
    const share = button('second', 'Share', () => { navigator.share({ title: 'LevelFlight', text: 'Fly with me in LevelFlight', url: link }).catch(() => { /* closed without sharing */ }); });
    return el('div', { cls: 'invite' }, el('div', { cls: 'field' }, el('span', {}, 'Match code'), el('strong', {}, code)), el('div', { cls: 'field link' }, box), el('div', { cls: 'go' }, copy, ...('share' in navigator ? [share] : [])), status);
  }

  /** Say who joined and who left. Call with null when the match is over for you. */
  crew(roster: RosterEntry[] | null, myId = -1): void {
    if (!roster) { this.known = null; return; }
    const was = this.known, now = new Map(roster.filter((r) => r.id !== myId && (!r.bot || was?.get(r.id) === r.name)).map((r) => [r.id, r.name])); this.known = now;
    if (!was) { if (now.size) this.ui.toast(`Flying with ${listed([...now.values()])}`); return; }
    const came = [...now].filter(([id, n]) => was.get(id) !== n).map(([, n]) => n), left = [...was].filter(([id, n]) => now.get(id) !== n).map(([, n]) => n);
    if (came.length) this.ui.toast(`${listed(came)} joined the match`); else if (left.length) this.ui.toast(`${listed(left)} left the match`);
  }
}
