/** The hangar: spend points on paint schemes and upgrades. The jet on deck shows what is picked, bought or not. */
import { AGAIN_POINTS, AWARDS, GROUND_ATTACK, HEAVY_IDS, JETS, JET_IDS, isCrewed, type JetId, PAINTS, PAINT_IDS, type PaintId, UPGRADES, UPGRADE_IDS, UPGRADE_LEVELS, STAR_POINTS, STORES, WEAPON_PRICES, WEAPON_UNLOCKS, buyPaint, buyUpgrade, buyWeapon, canCarry, ownsWeapon, upgradePrice, winged } from '@levelflight/shared';
import type { Settings } from './controls.ts';
import type { ProfileStore } from './profile.ts';
import { type Ui, el } from './ui.ts';
import { SCHEMES } from './view/paint.ts';

export const points = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'point' : 'points'}`;
const TABS = { paint: 'Paint', weapons: 'Weapons', upgrades: 'Upgrades' };
const WORTH = Object.values(GROUND_ATTACK.targets).map((t) => t.points * AWARDS.razed);
const EARN: [string, string][] = [
  ['Kill', `${AWARDS.kill}`], ['Assist', `${AWARDS.assist}`], ['B-21 shot down', `${AWARDS.bomber}`], ['B-21 escorted or stopped', `${AWARDS.round}`], ['Destroyer sunk', `${AWARDS.destroyer}`], ['Carrier sunk', `${AWARDS.carrier}`], ['CCA shot down', `${AWARDS.cca}`], ['Kamikaze drone shot down', `${AWARDS.drone}`], ['Kill by one of your CCAs', `${AWARDS.wingKill}`], ['Ship damage', `1 for every ${1 / AWARDS.shipDamage}`],
  ['Ground target destroyed', `${Math.min(...WORTH)} to ${Math.max(...WORTH)}`], ['Ground damage', `${AWARDS.groundDamage * 100} for every 100`],
  ['Carrier landing', `${AWARDS.trap}, up to ${AWARDS.trapLimit} a match`], ['Refuelled in the air', `${AWARDS.refuel}, up to ${AWARDS.refuelLimit} a match`], ['Match finished', `${AWARDS.finish}`], ['Win', `${AWARDS.win} more`], ['Flying lessons', `${AWARDS.lessons}, once`], ['Campaign star', `${STAR_POINTS}, once each`], ['Mission flown again', `${AGAIN_POINTS}`],
];
const swatch = (id: PaintId): HTMLElement => { const i = el('i', { cls: 'swatch' }), c = id === 'factory' ? ['#8d979e', '#5d6870', '#747f87'] : SCHEMES[id].colours; i.style.background = `linear-gradient(115deg, ${c[0]} 42%, ${c[1]} 42% 72%, ${c[2]} 72%)`; return i; };

export class Hangar {
  private tab: keyof typeof TABS = 'paint'; /** Looked at, but not owned. */ private tried: PaintId | null = null; private body: HTMLElement | null = null; private foot!: HTMLElement; private purse!: HTMLElement;
  private ui: Ui; private s: Settings; private store: ProfileStore; private act: { changed(): void; closed(): void };
  constructor(ui: Ui, settings: Settings, store: ProfileStore, act: { changed(): void; closed(): void }) { this.ui = ui; this.s = settings; this.store = store; this.act = act; store.onChange = () => { if (this.open) this.show(); }; }
  get open(): boolean { return this.ui.has('hangar'); }
  private get jet(): JetId { return this.s.jet as JetId; }
  private get worn(): PaintId { return this.store.data.worn[this.jet] ?? 'factory'; }
  /** The scheme to show on the jet in the menu. */
  get paint(): PaintId { return (this.open && this.tried) || this.worn; }

  enter(): void {
    if (!isCrewed(this.s.jet as JetId)) this.s.jet = winged(this.s.jet as JetId); this.tried = null; this.purse = el('span', { role: 'status' }); this.body = el('div', { cls: 'stack' }); this.foot = el('div', { cls: 'go' });
    const jet = el('select', {}, ...[...JET_IDS, ...HEAVY_IDS].map((id) => el('option', { value: id, selected: id === this.jet }, JETS[id].name))); jet.onchange = () => { this.s.jet = jet.value; this.tried = null; this.act.changed(); this.show(); };
    const tabs = el('div', { cls: 'pick three', role: 'group', ariaLabel: 'What to change' });
    for (const id of Object.keys(TABS) as (keyof typeof TABS)[]) { const b = el('button', { type: 'button' }, TABS[id]); b.dataset.id = id; b.onclick = () => { this.tab = id; this.tried = null; this.show(); scroll.scrollTop = 0; }; tabs.append(b); }
    const scroll = el('div', { cls: 'scroll' }, el('header', {}, el('h2', {}, 'Hangar'), this.purse), el('div', { cls: 'opts' }, el('label', {}, 'Jet', jet)), tabs, this.body,
      el('details', {}, el('summary', {}, 'How to earn points'), el('dl', { cls: 'keys' }, ...EARN.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))), el('p', { cls: 'credits' }, 'Points and purchases are kept in this browser. Clearing its data removes them.'));
    this.ui.set('hangar', el('div', { cls: 'menu glass hangar' }, scroll, el('div', { cls: 'foot' }, this.foot))); this.show(); tabs.querySelector('button')!.focus();
  }
  leave(): void { this.tried = null; this.body = null; this.ui.set('hangar', null); this.act.closed(); }

  private show(): void {
    if (!this.body) return; const root = this.body.closest('.menu')!, at = (document.activeElement as HTMLElement | null)?.dataset.key, d = this.store.data; this.purse.textContent = points(d.points);
    root.querySelectorAll<HTMLElement>('.pick button').forEach((b, i) => { const on = b.dataset.id === this.tab; b.setAttribute('aria-pressed', String(on)); if (on) (b.parentElement as HTMLElement).style.setProperty('--at', String(i)); });
    const buttons: HTMLButtonElement[] = [];
    if (this.tab === 'paint') { this.body.replaceChildren(this.paints()); const t = this.tried, price = t ? PAINTS[t].price : 0; if (t) { const short = price - d.points, b = el('button', { cls: 'primary', type: 'button', disabled: short > 0 }, short > 0 ? `${points(short)} short` : `Buy for ${points(price)}`); b.dataset.key = 'buy'; b.onclick = () => this.buyPaint(t); buttons.push(b); } }
    else this.body.replaceChildren(this.tab === 'weapons' ? this.weapons() : this.upgrades());
    const done = el('button', { cls: buttons.length ? 'second' : 'primary', type: 'button' }, 'Done'); done.dataset.key = 'done'; done.onclick = () => this.leave(); this.foot.replaceChildren(...buttons, done);
    if (at) (root.querySelector<HTMLElement>(`[data-key="${at}"]:not(:disabled)`) ?? done).focus({ preventScroll: true });
  }
  private paints(): HTMLElement {
    const d = this.store.data, list = el('div', { cls: 'jets paints', role: 'group', ariaLabel: 'Paint scheme' });
    for (const id of PAINT_IDS) {
      const p = PAINTS[id], has = d.paints.includes(id), b = el('button', { type: 'button' }, swatch(id), el('strong', {}, p.name), el('span', {}, id === this.worn ? 'On this jet' : has ? 'Owned' : p.price.toLocaleString('en-US')), el('small', {}, p.about));
      b.dataset.key = id; b.setAttribute('aria-pressed', String(id === this.paint)); b.onclick = () => { if (has) this.wear(id); else { this.tried = id; this.show(); } }; list.append(b);
    }
    return list;
  }
  private wear(id: PaintId): void { this.tried = null; if (id === 'factory') delete this.store.data.worn[this.jet]; else this.store.data.worn[this.jet] = id; this.store.save(); this.show(); }
  private buyPaint(id: PaintId): void { if (this.store.buy((p) => buyPaint(p, id))) this.wear(id); }

  private weapons(): HTMLElement {
    const d = this.store.data, list = el('div', { cls: 'tracks' });
    for (const id of WEAPON_UNLOCKS) {
      const s = STORES[id], has = ownsWeapon(d, id), price = WEAPON_PRICES[id], b = el('button', { cls: 'second', type: 'button', disabled: has || price > d.points, ariaLabel: has ? `${s.name}, owned` : `Unlock ${s.name} for ${points(price)}` }, has ? 'Owned' : price.toLocaleString('en-US')); b.dataset.key = id;
      b.onclick = () => { if (this.store.buy((p) => buyWeapon(p, id))) this.show(); };
      list.append(el('div', {}, el('strong', {}, s.name), el('small', {}, canCarry(this.jet, id) ? s.about : `${s.about} The ${JETS[this.jet].name} cannot carry it.`), b));
    }
    return el('div', { cls: 'stack' }, el('p', {}, 'Unlock a weapon once to carry it on any jet that fits it, in every mode. A mode that needs it lends it to you for free.'), list);
  }
  private upgrades(): HTMLElement {
    const d = this.store.data, list = el('div', { cls: 'tracks' });
    for (const id of UPGRADE_IDS) {
      const u = UPGRADES[id], n = d.upgrades[this.jet]?.[id] ?? 0, price = upgradePrice(d, this.jet, id), pct = (k: number) => `${Math.round(u.step * k * 100)}%`;
      const b = el('button', { cls: 'second', type: 'button', disabled: price === null || price > d.points, ariaLabel: price === null ? `${u.name} is complete` : `Upgrade ${u.name} for ${points(price)}` }, price === null ? 'Complete' : price.toLocaleString('en-US')); b.dataset.key = id;
      b.onclick = () => { if (this.store.buy((p) => buyUpgrade(p, this.jet, id))) this.show(); };
      const pips = el('span', { cls: 'pips', role: 'img', ariaLabel: `Level ${n} of ${UPGRADE_LEVELS}` }, ...Array.from({ length: UPGRADE_LEVELS }, (_, i) => el('i', { cls: i < n ? 'on' : '' })));
      list.append(el('div', {}, el('strong', {}, u.name), pips, el('small', {}, price === null ? `${pct(n)} ${u.about}` : `${n ? `${pct(n)}, then ` : ''}${pct(n + 1)} ${u.about}`), b));
    }
    return el('div', { cls: 'stack' }, el('p', {}, `For the ${JETS[this.jet].name} only.`), list);
  }
}
