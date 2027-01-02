/**
 * What each jet hangs where. Every number a designer would want to change about loadouts lives here.
 *
 * A jet has a few stations. A loadout names one store for each of them, in the order of `STATIONS`.
 */
import { MISSILES, type MissileType, WEAPONS, type WeaponKey } from './combat.ts';
import { JETS, type JetId, type JetSpec, type PilotJet, isCrewed } from './jets.ts';
import { clamp } from './math.ts';

/** Torpedoes come with the helicopters and hang on no jet. */
export type StoreId = 'empty' | Exclude<WeaponKey, 'torpedo'> | 'flares';
export interface Store {
  name: string; about: string;
  /** What it adds to: a weapon, or null for nothing or flares. */
  weapon: MissileType | null;
  /** Load of a single one. A heat seeker is 1. */
  load: number;
}
const weapon = (w: MissileType, load: number, about: string): Store => ({ name: MISSILES[w].name, about, weapon: w, load });
export const STORES: Record<StoreId, Store> = {
  empty: { name: 'Empty', about: 'Lighter, so the jet turns and climbs better.', weapon: null, load: 0 },
  heat: weapon(0, 1, 'Quick to lock, up close. Flares fool it.'),
  radar: weapon(1, 1.6, 'Locks jets from far away.'),
  antiship: weapon(2, 5, 'Skims the waves to a ship from beyond its guns. Ships only.'),
  agm: weapon(3, 2.4, 'Homes in on vehicles, buildings and ships.'),
  bomb: weapon(4, 3.6, 'The biggest blast. Falls where the ring on the ground is, and needs no lock.'),
  rockets: weapon(5, 0.9, 'Four at a time, straight ahead. No lock needed.'),
  flares: { name: 'Extra flares', about: 'More chances to fool a missile.', weapon: null, load: 0.5 },
};

export interface Station {
  name: string;
  /** Carried inside, where it does not spoil stealth. */
  inside?: boolean;
  /** What fits here, and how many. It can also always stay empty. For rockets, how many salvos. */
  fits: Partial<Record<StoreId, number>>;
}
export const STATIONS: Record<PilotJet, Station[]> = {
  falcon: [
    { name: 'Wingtips', fits: { radar: 2, heat: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 2 } },
    { name: 'Middle wings', fits: { heat: 2, radar: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { antiship: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Belly', fits: { bomb: 1, flares: 2 } },
  ],
  eagle: [
    { name: 'Outer rails', fits: { heat: 2, radar: 2 } },
    { name: 'Inner rails', fits: { heat: 2, radar: 2 } },
    { name: 'Front belly', fits: { radar: 3, bomb: 2, agm: 2 } },
    { name: 'Rear belly', fits: { radar: 3, bomb: 2, agm: 2 } },
    { name: 'Under the wings', fits: { antiship: 2, agm: 4, bomb: 2, rockets: 4 } },
    { name: 'Centre', fits: { antiship: 1, bomb: 1, flares: 2 } },
  ],
  flanker: [
    { name: 'Wingtips', fits: { heat: 2, flares: 2 } },
    { name: 'Outer wings', fits: { heat: 4, radar: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { radar: 2, heat: 2, antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
    { name: 'Under the intakes', fits: { radar: 2, agm: 2, bomb: 2 } },
    { name: 'Tunnel', fits: { radar: 1, antiship: 1, bomb: 2 } },
  ],
  raptor: [
    { name: 'Side bays', inside: true, fits: { heat: 2 } },
    { name: 'Main bay', inside: true, fits: { radar: 3, agm: 2, bomb: 2 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 3 } },
  ],
  felon: [
    { name: 'Side bays', inside: true, fits: { heat: 2 } },
    { name: 'Front bay', inside: true, fits: { radar: 2, antiship: 1, agm: 2, bomb: 1 } },
    { name: 'Rear bay', inside: true, fits: { radar: 2, antiship: 1, agm: 2, bomb: 1 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 3 } },
  ],
  lightning: [
    { name: 'Bay doors', inside: true, fits: { heat: 2, flares: 2 } },
    { name: 'Main bays', inside: true, fits: { radar: 4, agm: 2, bomb: 2 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 3 } },
  ],
  widow: [
    { name: 'Front bay', inside: true, fits: { heat: 2, flares: 2 } },
    { name: 'Main bay', inside: true, fits: { radar: 4, agm: 2, bomb: 2 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 3 } },
  ],
  shenyang: [
    { name: 'Side bays', inside: true, fits: { heat: 2 } },
    { name: 'Main bays', inside: true, fits: { radar: 4, agm: 2, bomb: 2 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, rockets: 3 } },
  ],
  hornet: [
    { name: 'Wingtips', fits: { heat: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, agm: 2, rockets: 3 } },
    { name: 'Middle wings', fits: { radar: 2, heat: 2, antiship: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Beside the intakes', fits: { radar: 2 } },
    { name: 'Centre', fits: { bomb: 1, flares: 2 } },
  ],
  harrier: [
    { name: 'Outer wings', fits: { heat: 2, flares: 2 } },
    { name: 'Middle wings', fits: { heat: 2, radar: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
  ],
  typhoon: [
    { name: 'Outer wings', fits: { heat: 2 } },
    { name: 'Middle wings', fits: { heat: 2, radar: 2, agm: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
    { name: 'Beside the intake', fits: { radar: 2 } },
    { name: 'Under the engines', fits: { radar: 2 } },
    { name: 'Centre', fits: { bomb: 1, flares: 2 } },
  ],
  rafale: [
    { name: 'Wingtips', fits: { heat: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2 } },
    { name: 'Middle wings', fits: { heat: 2, radar: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
    { name: 'Behind the wheels', fits: { radar: 2 } },
    { name: 'Centre', fits: { antiship: 1, bomb: 1, flares: 2 } },
  ],
  rafalec: [
    { name: 'Wingtips', fits: { heat: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2 } },
    { name: 'Middle wings', fits: { heat: 2, radar: 2, agm: 2, bomb: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
    { name: 'Behind the wheels', fits: { radar: 2 } },
    { name: 'Centre', fits: { antiship: 1, bomb: 1, flares: 2 } },
  ],
  gripen: [
    { name: 'Wingtips', fits: { heat: 2 } },
    { name: 'Outer wings', fits: { heat: 2, radar: 2, agm: 2, rockets: 3 } },
    { name: 'Inner wings', fits: { radar: 2, antiship: 2, agm: 2, bomb: 2, rockets: 4 } },
    { name: 'Under the body', fits: { radar: 2 } },
    { name: 'Centre', fits: { bomb: 1, flares: 2 } },
  ],
  b21: [
    { name: 'Front of the bay', inside: true, fits: { bomb: 4, agm: 4, antiship: 2, radar: 3 } },
    { name: 'Rear of the bay', inside: true, fits: { bomb: 4, agm: 4, antiship: 2, radar: 3 } },
  ],
  osprey: [
    { name: 'Beside the nose', fits: { heat: 2, agm: 4, rockets: 4 } },
    { name: 'Behind the wings', fits: { heat: 2, agm: 2, rockets: 3 } },
    { name: 'Cabin', inside: true, fits: { bomb: 3, antiship: 2, flares: 4 } },
  ],
};

/** One store for each station of a jet. */
export type Loadout = StoreId[];
/** Nothing at all. Races carry no weapons. */
const bare = (type: JetId): Loadout => stationsOf(type).map(() => 'empty');
export type PresetId = 'air' | 'ship' | 'ground' | 'mixed';
export const PRESET_NAMES: Record<PresetId, string> = { air: 'Air combat', ship: 'Ship strike', ground: 'Ground strike', mixed: 'Mixed' };
/** Ready-made loadouts. `air` is what the numbers in `jets.ts` are tuned for: it neither slows a jet down nor speeds it up. */
export const PRESETS: Record<PresetId, Record<PilotJet, Loadout>> = {
  air: {
    falcon: ['radar', 'radar', 'heat', 'empty', 'empty'], eagle: ['heat', 'heat', 'radar', 'radar', 'empty', 'empty'], flanker: ['heat', 'heat', 'radar', 'empty', 'radar'],
    raptor: ['heat', 'radar', 'empty', 'empty'], felon: ['heat', 'radar', 'radar', 'empty', 'empty'], lightning: ['heat', 'radar', 'empty', 'empty'], widow: ['heat', 'radar', 'empty', 'empty'],
    shenyang: ['heat', 'radar', 'empty', 'empty'], hornet: ['heat', 'heat', 'radar', 'empty', 'radar', 'empty'], harrier: ['heat', 'radar', 'radar'], typhoon: ['heat', 'heat', 'empty', 'radar', 'radar', 'empty'], rafale: ['heat', 'heat', 'radar', 'empty', 'radar', 'empty'], rafalec: ['heat', 'heat', 'radar', 'empty', 'radar', 'empty'], gripen: ['heat', 'heat', 'radar', 'radar', 'empty'], b21: ['radar', 'radar'], osprey: ['heat', 'heat', 'flares'],
  },
  ship: {
    falcon: ['radar', 'heat', 'empty', 'antiship', 'bomb'], eagle: ['heat', 'empty', 'radar', 'empty', 'antiship', 'bomb'], flanker: ['heat', 'empty', 'antiship', 'empty', 'bomb'],
    raptor: ['heat', 'radar', 'antiship', 'empty'], felon: ['heat', 'antiship', 'antiship', 'agm', 'empty'], lightning: ['heat', 'radar', 'antiship', 'empty'], widow: ['heat', 'radar', 'antiship', 'empty'],
    shenyang: ['heat', 'radar', 'antiship', 'empty'], hornet: ['heat', 'empty', 'empty', 'antiship', 'radar', 'bomb'], harrier: ['heat', 'radar', 'antiship'], typhoon: ['heat', 'empty', 'antiship', 'radar', 'empty', 'bomb'], rafale: ['heat', 'radar', 'empty', 'antiship', 'empty', 'bomb'], rafalec: ['heat', 'radar', 'empty', 'antiship', 'empty', 'bomb'], gripen: ['heat', 'radar', 'antiship', 'empty', 'bomb'], b21: ['antiship', 'bomb'], osprey: ['heat', 'agm', 'antiship'],
  },
  ground: {
    falcon: ['heat', 'rockets', 'agm', 'bomb', 'empty'], eagle: ['heat', 'empty', 'agm', 'bomb', 'agm', 'bomb'], flanker: ['heat', 'rockets', 'agm', 'bomb', 'bomb'],
    raptor: ['heat', 'bomb', 'agm', 'empty'], felon: ['heat', 'agm', 'bomb', 'bomb', 'empty'], lightning: ['heat', 'bomb', 'agm', 'empty'], widow: ['heat', 'bomb', 'agm', 'empty'],
    shenyang: ['heat', 'bomb', 'agm', 'empty'], hornet: ['heat', 'rockets', 'agm', 'bomb', 'empty', 'bomb'], harrier: ['heat', 'agm', 'bomb'], typhoon: ['heat', 'agm', 'bomb', 'empty', 'empty', 'bomb'], rafale: ['heat', 'empty', 'agm', 'bomb', 'empty', 'bomb'], rafalec: ['heat', 'empty', 'agm', 'bomb', 'empty', 'bomb'], gripen: ['heat', 'agm', 'bomb', 'empty', 'bomb'], b21: ['bomb', 'bomb'], osprey: ['agm', 'rockets', 'bomb'],
  },
  mixed: {
    falcon: ['radar', 'heat', 'agm', 'empty', 'empty'], eagle: ['heat', 'heat', 'radar', 'bomb', 'empty', 'empty'], flanker: ['heat', 'heat', 'agm', 'empty', 'radar'],
    raptor: ['heat', 'radar', 'agm', 'empty'], felon: ['heat', 'radar', 'agm', 'empty', 'empty'], lightning: ['heat', 'radar', 'bomb', 'empty'], widow: ['heat', 'radar', 'agm', 'empty'],
    shenyang: ['heat', 'radar', 'agm', 'empty'], hornet: ['heat', 'heat', 'agm', 'empty', 'radar', 'empty'], harrier: ['heat', 'radar', 'agm'], typhoon: ['heat', 'heat', 'agm', 'radar', 'empty', 'empty'], rafale: ['heat', 'heat', 'agm', 'empty', 'radar', 'empty'], rafalec: ['heat', 'heat', 'agm', 'empty', 'radar', 'empty'], gripen: ['heat', 'heat', 'agm', 'radar', 'empty'], b21: ['radar', 'bomb'], osprey: ['agm', 'heat', 'flares'],
  },
};
/** What a jet carries in a game mode until the pilot changes it. Modes not named here get `air`. */
export const MODE_PRESET: Record<string, PresetId> = { dogfight: 'air', escort: 'air', carriers: 'ship', ground: 'ground' };

export const LOAD = {
  /** Share of performance lost for each unit of load beyond the `air` loadout, and how well each jet bears it. Lower is stronger. */
  cost: 0.011, bears: { falcon: 0.95, eagle: 0.65, flanker: 0.85, raptor: 1, felon: 0.95, lightning: 1, widow: 1, shenyang: 1.3, hornet: 0.8, harrier: 0.75, typhoon: 0.85, rafale: 0.7, rafalec: 0.72, gripen: 0.9, b21: 0.35, osprey: 0.45 } satisfies Record<PilotJet, number>,
  /** The most that can be lost, or won back by flying lighter. */
  most: 0.24, least: -0.05,
  /** Share of stealth lost for each station with something hanging outside, and the least that is kept. */
  outside: 0.4, keeps: 0.2,
  /** How much each part of the performance feels it. */
  feel: { thrust: 1, topSpeed: 0.6, maxG: 0.8, rollRate: 1.4, drag: 1 },
};

export const stationsOf = (type: JetId): Station[] => (isCrewed(type) ? STATIONS[type] : []);
/** Whether a jet with this loadout carries a weapon in a bay, so that firing it opens the doors. */
export const fromBay = (type: JetId, loadout: Loadout, weapon: MissileType): boolean => stationsOf(type).some((s, i) => !!s.inside && loadout[i] !== undefined && loadout[i] !== 'empty' && STORES[loadout[i]].weapon === weapon);
export const preset = (type: JetId, id: PresetId): Loadout => (isCrewed(type) ? [...PRESETS[id][type]] : []);
export const defaultLoadout = (type: JetId, mode: string): Loadout => (mode === 'race' ? bare(type) : preset(type, MODE_PRESET[mode] ?? 'air'));
export const fits = (s: Station, id: StoreId): boolean => id === 'empty' || (s.fits[id] ?? 0) > 0;
export const isLoadout = (type: JetId, v: unknown): v is Loadout => { const s = stationsOf(type); return Array.isArray(v) && v.length === s.length && s.every((o, i) => typeof v[i] === 'string' && Object.hasOwn(STORES, v[i]) && fits(o, v[i] as StoreId)); };
/** Whatever came in, if it fits the jet, or else what the jet carries in that mode. */
export const cleanLoadout = (type: JetId, v: unknown, mode: string): Loadout => (mode !== 'race' && isLoadout(type, v) ? [...v] : defaultLoadout(type, mode));
/** Every way to load a jet. */
export function allLoadouts(type: JetId): Loadout[] {
  let out: Loadout[] = [[]]; for (const s of stationsOf(type)) { const ids: StoreId[] = ['empty', ...(Object.keys(s.fits) as StoreId[])]; out = out.flatMap((l) => ids.map((id) => [...l, id])); }
  return out;
}

export interface LoadoutStats {
  /** How many of each weapon, by its number. */
  caps: number[];
  /** Flares on top of the jet's own. */
  flares: number;
  /** Total load, and the share of performance it costs. Below 0, the jet flies better than usual. */
  load: number; cost: number;
  /** Share of the jet's stealth that is left. 1 is all of it. */
  stealthKept: number;
}
export function loadoutStats(type: JetId, loadout: Loadout): LoadoutStats {
  const weigh = (l: Loadout) => stationsOf(type).reduce((sum, s, i) => sum + STORES[l[i]].load * (s.fits[l[i]] ?? 0), 0);
  const caps = WEAPONS.map((w) => JETS[type].arms?.[w] ?? 0); let flares = 0, outside = 0;
  stationsOf(type).forEach((s, i) => {
    const id = loadout[i], n = s.fits[id] ?? 0, w = STORES[id].weapon; if (id === 'empty') return;
    if (w !== null) caps[w] += n; else flares += n; if (!s.inside) outside++;
  });
  const load = weigh(loadout), extra = isCrewed(type) ? (load - weigh(preset(type, 'air'))) * LOAD.cost * LOAD.bears[type] : 0;
  return { caps, flares, load, cost: clamp(extra, LOAD.least, LOAD.most), stealthKept: Math.max(LOAD.keeps, 1 - outside * LOAD.outside) };
}
/** The jet as it flies with this loadout. Pass a spec that something else has already changed to build on it. */
export function loadedSpec(type: JetId, loadout: Loadout, base: JetSpec = JETS[type]): JetSpec {
  const s = loadoutStats(type, loadout), f = LOAD.feel, less = (k: number) => 1 - s.cost * k;
  return {
    ...base, dryThrust: base.dryThrust * less(f.thrust), burnerThrust: base.burnerThrust * less(f.thrust), topSpeed: base.topSpeed * less(f.topSpeed), maxG: base.maxG * less(f.maxG), rollRate: base.rollRate * less(f.rollRate),
    inducedDrag: base.inducedDrag * (1 + s.cost * f.drag), flares: base.flares + s.flares, stealth: base.stealth * s.stealthKept,
  };
}
