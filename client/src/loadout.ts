/** The loadout screen: what hangs on each station of a jet, for one game mode. */
import { type GameMode, JETS, type JetId, type Loadout, PRESET_NAMES, type PresetId, STORES, type StoreId, defaultLoadout, loadedSpec, loadoutStats, preset, stationsOf, WEAPONS } from '@levelflight/shared';
import { el } from './ui.ts';

export interface LoadoutScreen {
  jet: JetId; mode: GameMode; modeName: string; now: Loadout;
  /** Short text such as a price when a store is not available, or null when it is. */
  locked?: (jet: JetId, store: StoreId, mode: GameMode) => string | null;
  changed(l: Loadout): void; done(): void;
}
/** What a number of each is called in a sentence. */
const PLURAL = ['heat seekers', 'radar missiles', 'anti-ship missiles', 'ground-attack missiles', 'guided bombs', 'rocket salvos', 'torpedoes'];
/** "2 heat seekers, 1 guided bomb", or what to say when there is nothing. */
export function summary(jet: JetId, l: Loadout): string {
  const { caps } = loadoutStats(jet, l), parts = WEAPONS.filter((w) => caps[w]).map((w) => `${caps[w]} ${caps[w] === 1 ? PLURAL[w].replace(/(?<=o)es$|s$/, '') : PLURAL[w]}`); return parts.length ? parts.join(', ') : JETS[jet].noGun ? 'Nothing' : 'Gun only';
}

export function loadoutScreen(o: LoadoutScreen): HTMLElement {
  const stations = stationsOf(o.jet), shut = (id: StoreId) => o.locked?.(o.jet, id, o.mode) ?? null; let now = [...o.now];
  const back = el('button', { cls: 'second back', type: 'button' }, 'Back'), done = el('button', { cls: 'primary', type: 'button' }, 'Done'); back.onclick = done.onclick = () => o.done();

  // How this loadout changes the jet, against how it flies in air combat.
  const base = JETS[o.jet], effects = el('dl', { cls: 'effects', role: 'status' });
  const paint = () => {
    const spec = loadedSpec(o.jet, now), row = (name: string, share: number, words: string): Node[] => { const bar = el('i'); bar.style.width = `${Math.round(Math.min(1, share / 1.05) * 100)}%`; return [el('dt', {}, name), el('dd', {}, el('span', { cls: 'meter' }, bar), el('b', {}, words))]; };
    const change = (share: number) => { const p = Math.round((share - 1) * 100); return p === 0 ? 'Normal' : `${p > 0 ? '+' : '\u2212'}${Math.abs(p)}%`; }, of = (key: 'burnerThrust' | 'topSpeed' | 'maxG') => spec[key] / base[key];
    effects.replaceChildren(...row('Climb', of('burnerThrust'), change(of('burnerThrust'))), ...row('Top speed', of('topSpeed'), change(of('topSpeed'))), ...row('Turning', of('maxG'), change(of('maxG'))), ...(base.stealth ? row('Stealth', loadoutStats(o.jet, now).stealthKept, `${Math.round(loadoutStats(o.jet, now).stealthKept * 100)}%`) : []));
    total.textContent = summary(o.jet, now).replace(/^./, (c) => c.toUpperCase());
    for (const b of sets.children) { const id = (b as HTMLElement).dataset.id as PresetId; b.setAttribute('aria-pressed', String(preset(o.jet, id).join() === now.join())); }
    groups.forEach((g, i) => { for (const b of g.row.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === now[i])); g.about.textContent = STORES[now[i]].about; });
  };
  const set = (l: Loadout) => { now = l; paint(); o.changed([...l]); };

  const total = el('p', { cls: 'total' }), sets = el('div', { cls: 'chips', role: 'group', ariaLabel: 'Ready-made loadouts' });
  for (const id of Object.keys(PRESET_NAMES) as PresetId[]) { const l = preset(o.jet, id), shutOut = l.some((s) => shut(s) !== null), b = el('button', { type: 'button', disabled: shutOut }, el('span', {}, PRESET_NAMES[id]), ...(shutOut ? [el('small', {}, 'Locked')] : [])); b.dataset.id = id; b.onclick = () => set(l); sets.append(b); }
  const groups = stations.map((s, i) => {
    const row = el('div', { cls: 'chips stores', role: 'group', ariaLabel: s.name }), about = el('p');
    for (const id of [...(Object.keys(s.fits) as StoreId[]), 'empty' as StoreId]) {
      const price = shut(id), n = s.fits[id] ?? 0, b = el('button', { type: 'button', disabled: price !== null }, el('span', {}, STORES[id].name), el('small', {}, price ?? (n ? `\u00d7${n}` : ''))); b.dataset.id = id;
      b.onclick = () => set(now.map((k, at) => (at === i ? id : k))); row.append(b);
    }
    return { row, about, box: el('section', {}, el('h3', {}, s.name, ...(base.stealth ? [el('span', {}, s.inside ? 'Inside, keeps stealth' : 'Outside, costs stealth')] : [])), row, about) };
  });
  const reset = el('button', { cls: 'second', type: 'button' }, 'Reset'); reset.onclick = () => set(defaultLoadout(o.jet, o.mode)); paint();
  return el('div', { cls: 'menu glass loadout', role: 'dialog', ariaLabel: 'Loadout' },
    el('div', { cls: 'scroll' }, el('header', {}, back, el('div', {}, el('h2', {}, base.name), el('p', {}, `Loadout for ${o.modeName}`))), sets, ...(stations.some((t) => (Object.keys(t.fits) as StoreId[]).some((id) => shut(id) !== null)) ? [el('p', { cls: 'buy' }, 'Weapons that show a price can be bought in the hangar.')] : []), total, effects, ...groups.map((g) => g.box)),
    el('div', { cls: 'foot' }, el('div', { cls: 'go' }, done, reset)));
}
