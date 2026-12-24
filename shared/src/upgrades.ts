/** What a pilot has fitted to a jet: small bought upgrades and a paint scheme. Every number that changes a fight is in `UPGRADES`. */
import { JETS, type JetId, type JetSpec } from './jets.ts';

export type UpgradeId = 'engine' | 'airframe' | 'seeker' | 'cooling' | 'flares';
export interface Upgrade {
  name: string; about: string;
  /** Change per level, as a fraction. */
  step: number;
}
export const UPGRADE_LEVELS = 3;
export const UPGRADES: Record<UpgradeId, Upgrade> = {
  engine: { name: 'Engine', about: 'more thrust', step: 0.02 },
  airframe: { name: 'Airframe', about: 'more health', step: 0.04 },
  seeker: { name: 'Seekers', about: 'faster missile lock', step: 0.05 },
  cooling: { name: 'Gun cooling', about: 'slower gun heating', step: 0.05 },
  flares: { name: 'Flare loader', about: 'faster flare reload', step: 0.08 },
};
export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
export type Upgrades = Partial<Record<UpgradeId, number>>;

/** What a pilot brings to one jet. */
export interface Fit { paint: string; upgrades: Upgrades }

const change = (u: Upgrades, id: UpgradeId): number => UPGRADES[id].step * (u[id] ?? 0);
/** The jet with its upgrades. A loadout builds on this. */
export function upgradedSpec(type: JetId, u: Upgrades = {}): JetSpec {
  const s = JETS[type], thrust = 1 + change(u, 'engine'); return { ...s, dryThrust: s.dryThrust * thrust, burnerThrust: s.burnerThrust * thrust, health: Math.round(s.health * (1 + change(u, 'airframe'))) };
}
/** Upgrades to things that are the same on every jet, as multipliers. All 1 without upgrades. */
export interface Tuning { lockTime: number; gunHeat: number; flareReload: number }
export const tuning = (u: Upgrades = {}): Tuning => ({ lockTime: 1 - change(u, 'seeker'), gunHeat: 1 - change(u, 'cooling'), flareReload: 1 - change(u, 'flares') });

/** A fit from the network or from storage, with anything unknown or out of range left out. */
export function cleanFit(v: unknown): Fit {
  const o = (v && typeof v === 'object' ? v : {}) as { paint?: unknown; upgrades?: unknown }, given = (o.upgrades && typeof o.upgrades === 'object' ? o.upgrades : {}) as Record<string, unknown>, upgrades: Upgrades = {};
  for (const id of UPGRADE_IDS) { const n = Math.floor(Number(given[id])); if (n > 0) upgrades[id] = Math.min(UPGRADE_LEVELS, n); }
  return { paint: typeof o.paint === 'string' && /^[a-z]{1,16}$/.test(o.paint) ? o.paint : '', upgrades };
}
