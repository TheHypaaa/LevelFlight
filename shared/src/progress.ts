/** Points: what earns them and what they buy. Points are only ever earned by flying. */
import { HEAVY_IDS, JETS, JET_IDS, type JetId } from './jets.ts';
import { type Loadout, type StoreId, defaultLoadout, stationsOf } from './loadouts.ts';
import { type Stars, cleanStars } from './campaign.ts';
import { type Daily, cleanDaily, newDaily } from './daily.ts';
import { type Ladder, cleanLadder, newLadder } from './ladder.ts';
import type { Team } from './map.ts';
import { GROUND_ATTACK, GROUND_ID, GROUND_SITES, isGround } from './groundwar.ts';
import { SHIPS, SHIP_ID } from './ships.ts';
import { isSub, subTeam } from './submarines.ts';
import { UPGRADE_IDS, UPGRADE_LEVELS, type Fit, type UpgradeId, type Upgrades } from './upgrades.ts';
import type { GameEvent, RosterEntry } from './world.ts';

export const AWARDS = {
  kill: 100, assist: 40, bomber: 300, radarPlane: 200,
  /** Uncrewed aircraft: a CCA, a kamikaze drone, and a pilot shot down by one of your own CCAs or drones. */
  cca: 40, drone: 25, wingKill: 50,
  /** For everyone, when their bomber gets through or the enemy's does not. */
  round: 100, destroyer: 150, carrier: 250, sub: 175,
  /** For each point of damage to a ship. */
  shipDamage: 0.25,
  /** For each point of damage to a ground target, and for each point a destroyed one is worth to the team. */
  groundDamage: 0.12, razed: 6,
  /** For taking a missile site, with an aircraft or with soldiers it brought, and for each enemy soldier. */
  site: 150, soldier: 10,
  /** For each carrier landing, up to `trapLimit` a match. */
  trap: 40, trapLimit: 3,
  /** For taking a good part of a tank from the tanker, up to `refuelLimit` a match. */
  refuel: 60, refuelLimit: 3, refuelLeast: 0.25,
  /** On foot on the enemy's carrier: a guard, and a target blown up, on top of the damage to the ship. */
  guard: 20, sabotage: 150,
  /** At the end of a match, in full after `fullTime` seconds in it. */
  finish: 100, win: 150, draw: 75, fullTime: 150,
  /** In a race: for each place from the first down, for each lap inside the limits, and for getting to the finish. */
  places: [260, 210, 170, 140, 110, 85, 65, 45, 30, 15], cleanLap: 30, raced: 100,
  /** Once, for the flying lessons. */
  lessons: 300,
};
/** Damage that counts as an assist when somebody else gets the kill. */
export const ASSIST_DAMAGE = 25;

export interface PaintInfo { name: string; about: string; price: number }
/** Paint schemes. Bought once for every jet. How they look is in client/src/view/paint.ts. */
export const PAINTS = {
  factory: { name: 'Factory', about: 'As it left the works', price: 0 },
  desert: { name: 'Desert', about: 'Sand and brown', price: 400 },
  forest: { name: 'Forest', about: 'Greens and earth', price: 400 },
  arctic: { name: 'Arctic', about: 'Snow splinters', price: 700 },
  aggressor: { name: 'Aggressor', about: 'Training blues', price: 700 },
  splinter: { name: 'Splinter', about: 'Sharp Nordic green', price: 1200 },
  digital: { name: 'Night digital', about: 'Dark squares', price: 1200 },
  racer: { name: 'Air racer', about: 'White with red bands', price: 1800 },
  dazzle: { name: 'Dazzle', about: 'Old warship stripes', price: 2500 },
  tiger: { name: 'Tiger', about: 'For the tiger meet', price: 3500 },
  midnight: { name: 'Midnight', about: 'Black with gold edges', price: 5000 },
  chrome: { name: 'Chrome', about: 'Polished bare metal', price: 7000 },
  gold: { name: 'Gold', about: 'All of it', price: 12000 },
} satisfies Record<string, PaintInfo>;
export type PaintId = keyof typeof PAINTS;
export const PAINT_IDS = Object.keys(PAINTS) as PaintId[];

/** Price of each upgrade level, for one jet. */
export const UPGRADE_PRICES = [300, 600, 1200];

/**
 * Weapons to unlock, once for every jet. Heat seekers and radar missiles are free. So is anything a jet carries by default in
 * the mode being played: unlocking a weapon lets a pilot hang it wherever it fits, in every mode.
 */
export const WEAPON_PRICES = { rockets: 500, flares: 500, bomb: 800, agm: 800, antiship: 1000 } satisfies Partial<Record<StoreId, number>>;
export type WeaponUnlock = keyof typeof WEAPON_PRICES;
export const WEAPON_UNLOCKS = Object.keys(WEAPON_PRICES) as WeaponUnlock[];

export interface Award { label: string; points: number }

/** Counts what one pilot earns in a match, from the same events that drive the screen. */
export class Tally {
  /** What has been earned so far, by label, in the order it first came. */
  readonly lines = new Map<string, { count: number; points: number }>();
  /** Seconds in this match. */
  time = 0;
  private hurt = new Map<number, number>(); private traps = 0; private refuels = 0; private owed = 0; private strafed = 0; closed = false;

  get total(): number { let n = 0; for (const l of this.lines.values()) n += l.points; return n; }
  private give(label: string, points: number): Award[] {
    if (points <= 0) return []; const l = this.lines.get(label) ?? { count: 0, points: 0 }; l.count++; l.points += points; this.lines.set(label, l); return [{ label, points }];
  }
  /** What an event is worth to pilot `me`. */
  on(e: GameEvent, me: number, roster: RosterEntry[]): Award[] {
    const who = (id: number) => roster.find((r) => r.id === id), team = who(me)?.team, /** Drones and bombers that this pilot has called in. */ sent = (id: number) => who(id)?.owner === me; if (team === undefined || this.closed) return [];
    switch (e.t) {
      case 'hit': {
        if (e.by !== me && (e.victim < SHIP_ID || !sent(e.by))) return [];
        if (e.victim < SHIP_ID) { this.hurt.set(e.victim, (this.hurt.get(e.victim) ?? 0) + e.damage); return []; }
        if (isGround(e.victim)) { if (GROUND_SITES[e.victim - GROUND_ID].team === team) return []; this.strafed += e.damage * AWARDS.groundDamage; const whole = Math.floor(this.strafed); this.strafed -= whole; return this.give('Ground damage', whole); }
        if ((isSub(e.victim) ? subTeam(e.victim) : SHIPS.find((s) => s.id === e.victim)?.team) === team) return [];
        this.owed += e.damage * AWARDS.shipDamage; const whole = Math.floor(this.owed); this.owed -= whole; return this.give('Ship damage', whole);
      }
      case 'spawn': this.hurt.delete(e.id); return [];
      case 'kill': {
        const dealt = this.hurt.get(e.victim) ?? 0, v = who(e.victim); this.hurt.delete(e.victim); if (!v || v.team === team) return [];
        const kind = JETS[v.type].uncrewed; if (kind) return e.killer !== me ? [] : kind === 'cca' ? this.give('CCAs shot down', AWARDS.cca) : this.give('Kamikaze drones shot down', AWARDS.drone);
        const by = who(e.killer); if (by?.wing === me && JETS[by.type].uncrewed) return this.give('Kills by your CCAs', AWARDS.wingKill); if (sent(e.killer)) return this.give('Kills by your drones', AWARDS.wingKill);
        const bomber = !!JETS[v.type].bomber;
        if (e.killer === me) return bomber ? this.give('Bomber shot down', AWARDS.bomber) : JETS[v.type].radarPlane ? this.give('Radar planes shot down', AWARDS.radarPlane) : this.give('Kills', AWARDS.kill);
        return dealt >= ASSIST_DAMAGE ? this.give('Assists', AWARDS.assist) : [];
      }
      case 'sunk': {
        if (isSub(e.id)) return (e.by === me || sent(e.by)) && subTeam(e.id) !== team ? this.give('Submarines sunk', AWARDS.sub) : [];
        const s = SHIPS.find((o) => o.id === e.id); if ((e.by !== me && !sent(e.by)) || !s || s.team === team) return [];
        return s.kind === 'carrier' ? this.give('Carrier sunk', AWARDS.carrier) : this.give('Destroyers sunk', AWARDS.destroyer);
      }
      case 'razed': { const s = GROUND_SITES.find((o) => o.id === e.id); return (e.by === me || sent(e.by)) && s && s.team !== team ? this.give('Ground targets', AWARDS.razed * GROUND_ATTACK.targets[s.kind].points) : []; }
      case 'site': return e.by.includes(me) ? this.give('Missile sites taken', AWARDS.site) : [];
      case 'soldier': return (e.by === me || sent(e.by)) && e.team !== team ? this.give('Soldiers', AWARDS.soldier) : [];
      case 'roundOver': return e.team === team ? (e.struck ? this.give('Bomber escorted', AWARDS.round) : []) : e.struck ? [] : this.give('Bomber stopped', AWARDS.round);
      case 'lap': return e.id === me && e.clean ? this.give('Clean laps', AWARDS.cleanLap) : [];
      case 'finished': return e.id === me ? [...this.give('Race finished', AWARDS.raced), ...this.give(`Place ${e.place}`, AWARDS.places[e.place - 1] ?? 0)] : [];
      case 'refuelled': return e.id === me && e.amount >= AWARDS.refuelLeast && this.refuels++ < AWARDS.refuelLimit ? this.give('Refuelled in the air', AWARDS.refuel) : [];
      case 'fell': return e.guard && e.by === me ? this.give('Guards', AWARDS.guard) : [];
      case 'charge': return e.gone && e.id === me ? this.give('Targets blown up', AWARDS.sabotage) : [];
      case 'trap': return e.id === me && this.traps++ < AWARDS.trapLimit ? this.give('Carrier landings', AWARDS.trap) : [];
    }
    return [];
  }
  /** The race is over. What it was worth came with crossing the line. */
  close(): void { this.closed = true; }
  /** The match is over. Later events count for nothing. */
  finish(score: [number, number], team: Team): Award[] {
    if (this.closed) return []; const part = Math.min(1, this.time / AWARDS.fullTime), ours = score[team], theirs = score[team ? 0 : 1];
    const out = [...this.give('Match finished', Math.round(AWARDS.finish * part)), ...(ours > theirs ? this.give('Win', Math.round(AWARDS.win * part)) : ours === theirs ? this.give('Draw', Math.round(AWARDS.draw * part)) : [])];
    this.closed = true; return out;
  }
}

/** Everything a pilot has earned and bought. */
export interface Profile {
  points: number;
  /** All points ever earned. */
  earned: number;
  paints: PaintId[]; weapons: string[]; upgrades: Partial<Record<JetId, Upgrades>>;
  /** The scheme on each jet. */
  worn: Partial<Record<JetId, PaintId>>;
  /** What has been won in the campaign. */
  stars: Stars;
  /** Standing on the ranked ladder, and the challenges of the day. */
  ladder: Ladder; daily: Daily;
}
export const newProfile = (): Profile => ({ points: 0, earned: 0, paints: ['factory'], weapons: [], upgrades: {}, worn: {}, stars: {}, ladder: newLadder(), daily: newDaily() });

/** A stored profile, with anything damaged or unknown left out. */
export function cleanProfile(v: unknown): Profile {
  const p = newProfile(); if (!v || typeof v !== 'object') return p;
  const o = v as Record<string, unknown>, whole = (n: unknown) => { const x = Math.floor(Number(n)); return Number.isFinite(x) && x > 0 ? x : 0; }, table = (t: unknown) => (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
  p.points = whole(o.points); p.earned = Math.max(p.points, whole(o.earned));
  p.stars = cleanStars(o.stars); p.ladder = cleanLadder(o.ladder); p.daily = cleanDaily(o.daily);
  if (Array.isArray(o.paints)) p.paints = PAINT_IDS.filter((id) => id === 'factory' || (o.paints as unknown[]).includes(id));
  // Unknown weapons stay, in case an older copy of the game reads a newer save.
  if (Array.isArray(o.weapons)) p.weapons = [...new Set((o.weapons as unknown[]).filter((w): w is string => typeof w === 'string'))];
  for (const jet of [...JET_IDS, ...HEAVY_IDS]) {
    const worn = table(o.worn)[jet] as PaintId; if (p.paints.includes(worn) && worn !== 'factory') p.worn[jet] = worn;
    const had = table(table(o.upgrades)[jet]), u: Upgrades = {}; for (const id of UPGRADE_IDS) { const n = Math.min(UPGRADE_LEVELS, whole(had[id])); if (n) u[id] = n; } if (Object.keys(u).length) p.upgrades[jet] = u;
  }
  return p;
}

export const fitOf = (p: Profile, jet: JetId): Fit => ({ paint: p.worn[jet] ?? '', upgrades: { ...p.upgrades[jet] } });
/** Price of the next level, or null when there is none left. */
export const upgradePrice = (p: Profile, jet: JetId, id: UpgradeId): number | null => UPGRADE_PRICES[p.upgrades[jet]?.[id] ?? 0] ?? null;
export const ownsWeapon = (p: Profile, id: StoreId): boolean => !Object.hasOwn(WEAPON_PRICES, id) || p.weapons.includes(id);
/** Null when a jet may carry this store in this mode, or a short text on what it takes. */
export const weaponLock = (p: Profile, jet: JetId, id: StoreId, mode: string): string | null => (ownsWeapon(p, id) || defaultLoadout(jet, mode).includes(id) ? null : `${WEAPON_PRICES[id as WeaponUnlock]} points`);
/** The loadout, or the usual one for the mode if any of it is still locked. */
export const allowedLoadout = (p: Profile, jet: JetId, mode: string, l: Loadout): Loadout => (l.every((id) => !weaponLock(p, jet, id, mode)) ? l : defaultLoadout(jet, mode));
/** Whether a jet has somewhere to hang it. */
export const canCarry = (jet: JetId, id: StoreId): boolean => stationsOf(jet).some((s) => (s.fits[id] ?? 0) > 0);

const pay = (p: Profile, price: number): boolean => { if (p.points < price) return false; p.points -= price; return true; };
/** Each of these returns whether it was bought. */
export const buyPaint = (p: Profile, id: PaintId): boolean => { if (p.paints.includes(id) || !pay(p, PAINTS[id].price)) return false; p.paints.push(id); return true; };
export const buyWeapon = (p: Profile, id: WeaponUnlock): boolean => { if (ownsWeapon(p, id) || !pay(p, WEAPON_PRICES[id])) return false; p.weapons.push(id); return true; };
export const buyUpgrade = (p: Profile, jet: JetId, id: UpgradeId): boolean => {
  const price = upgradePrice(p, jet, id); if (price === null || !pay(p, price)) return false; const u = (p.upgrades[jet] ??= {}); u[id] = (u[id] ?? 0) + 1; return true;
};
