/**
 * The whole match: jets, guns, missiles, flares, scoring and respawns. The server runs one of
 * these per room. Offline play runs the same class inside the browser.
 */
import { BOARDING, type Boarding, type BoardingSnap, type Walk, stepBoarding } from './boarding.ts';
import type { SiteId } from './deckwalk.ts';
import { botThink, newBotMind, type BotMind } from './bots.ts';
import { FLARE, GUN, MATCH, MISSILES, type MissileSpec, type MissileType, TORPEDO, type TargetKind, WEAPONS, type WeaponKey } from './combat.ts';
import { BOMBING, bombReach, fall, fallPoint } from './bombs.ts';
import { DT, type FlightInput, type FlightState, neutralInput, type Mishap, MODE, type Mode, newFlightState, moor, stepFlight, leadPoint, approachSpeed } from './flight.ts';
import { type Order, CCA, addCca, callCcas, ccaArms, ccaStart, isAttackDrone, isCca, linked, readyCca, stepDrone } from './drones.ts';
import { ESCORT, type EscortState, type GameMode, ROUTE_COUNT, bombPoints, bomberPath } from './escort.ts';
import { JETS, JET_IDS, type JetId, type JetSpec, canFly, isCrewed, isFighter, isLarge, takesSeat, winged } from './jets.ts';
import { RACE, BATTERY_ID, Race, type RaceSnap, flownSpec } from './race.ts';
import { type Loadout, cleanLoadout, defaultLoadout, fromBay, loadoutStats } from './loadouts.ts';
import { type Approach, GEAR_HEIGHT, LAUNCH_POINTS, TILT_POINTS, WIDE_POINTS, standsAt, deckHeight, footing, glidePoint, overDeck, toShip } from './deck.ts';
import { CARRIERS, DECK_HEIGHT, STRUCTURES, type Team, inServiceZone, insideStructure } from './map.ts';
import {
  DEG, type Vec3, add, addScaled, clamp, dist, dot, forward, len, norm, qAxis, right, rng, scale, segmentDistance, rotate, sub, turnToward, up, v3,
} from './math.ts';
import { HALF, type Terrain, useMap } from './terrain.ts';
import { FUEL, NO_LIMIT } from './fuel.ts';
import { type TankerRun, addTanker, moveTanker, stepRefuel } from './tanker.ts';
import { RADAR_PLANE, type RadarRun, addRadarPlane, hasRadarPlanes, moveRadarPlane, startRadarPlane } from './radarplane.ts';
import { type Fit, type Tuning, type Upgrades, cleanFit, tuning } from './upgrades.ts';
import { CARRIER_BATTLE, SHIP_ID, type ShipState, aimPoint, newShips, shipHit } from './ships.ts';
import { type Sub, type SubSnap, damageSub, isSub, newSubs, snapSubs, stepSubs, stepTorpedo, subFound, subHit, surfaced } from './submarines.ts';
import { Mission, type MissionSnap } from './mission.ts';
import type { StoryId } from './story.ts';
import { type AceId, type MatchRules, castBot, pairUp } from './pilots.ts';
import { type Support, stepStreaks } from './streak.ts';
import { type Falling, type Sortie, landBomb, stepStrike } from './strike.ts';
import { MOST_SWAY } from './sea.ts';
import { SENSE, radarLockReach, senses } from './sensing.ts';
import { handling } from './rotorcraft.ts';
import { type MissileSite, SITE, SITE_ID, type MissileSiteSnap, inSite, isSite, newSites, overTheTop, shootSoldiers, siteMark, siteSnaps, stepSites } from './sites.ts';
import { isTransport, HELI_GUN, type Rotor, type Turret, addHelicopters, barrel, gunPunch, muzzle, newRotor, rocketAim, startHelicopter, stepGunner, stepHelicopter } from './helicopters.ts';
import { SHIP_DEFENCE, type ShipCrew, stepShipGuns } from './warships.ts';
import { HIDDEN, type SkyId, Weather } from './weather.ts';
import { type Crew, GROUND_ATTACK, GROUND_ID, type GroundSite, type GroundTarget, blastSites, groundHit, groundMark, newTargets, stepGroundDefence, strikeGround } from './groundwar.ts';

export const NO_TARGET = 255;

export interface PlayerInput extends FlightInput {
  gun: boolean; missile: boolean; flare: boolean;
  weapon: MissileType;
  /** Id of the jet or ship the player has selected, or NO_TARGET. */
  target: number;
  /** Call in what the scorestreak has earned. */
  call: boolean;
  /** What their wingmen should do, and the id of what to attack for `ORDER.attack`. */
  order: Order; orderTarget: number;
  /** What a pilot who can go on foot does with their legs and hands. Only flying alone, see `boarding.ts`. */
  walk?: Walk;
}
export const neutralPlayerInput = (): PlayerInput => ({ ...neutralInput(), gun: false, missile: false, flare: false, weapon: 0, target: NO_TARGET, call: false, order: 0, orderTarget: NO_TARGET });

export interface Jet {
  id: number; name: string; team: Team; type: JetId; bot: BotMind | null;
  /** What hangs on it, and what that makes of the jet: how many of each weapon it takes, and how it flies. Worked out by `outfit` for each flight. */
  loadout: Loadout; caps: number[]; spec: JetSpec;
  /** Paint and bought upgrades, and what those upgrades do besides the spec. */
  fit: Fit; tune: Tuning;
  /** Picked for the next flight. */
  next: { type: JetId; loadout: Loadout; fit: Fit } | null;
  alive: boolean; flight: FlightState; input: PlayerInput; prev: { missile: boolean; flare: boolean; call: boolean; use?: boolean };
  health: number; firing: boolean; gunHeat: number; jammed: boolean;
  /** By weapon number, as in `MISSILES`. */
  ammo: number[]; reload: number[]; missileCooldown: number;
  /** Rockets of the current salvo still to go, and seconds until the next. */
  salvo: number; salvoWait: number;
  flares: number; flareReload: number; flareCooldown: number; flareUntil: number; flareSalvo: number;
  lockTarget: number; lockWeapon: MissileType; lock: number; losOk: boolean;
  respawnAt: number; protectUntil: number; outFor: number;
  /** At a tanker: how far in its boom is, 0 to 1, and how much it has given so far. */
  boom: number; taken: number;
  /** Has left the ground since it last spawned. Until then it cannot be hurt. */
  flown: boolean;
  lastHitBy: number; lastHitAt: number;
  /** Until then a stealth jet shows on radar, because it has fired. */
  loudUntil: number;
  kills: number; deaths: number;
  /** Points of the scorestreak, and support that is earned but not called yet. */
  streak: number; calls: Support[];
  /** For support aircraft: who called it, and for a B-21 where it is going. */
  owner?: number; sortie?: Sortie;
  /** An online pilot who is not there right now. A bot flies for them until they are back. */
  away: boolean;
  /** Ground targets destroyed. */
  razed: number;
  /** Soldiers on board, seconds until the next one is out, and whether this landing has sent any out yet. */
  troops: number; unload: number; dropping: boolean;
  /** Ticks of view delay the server rewinds when judging this player's gun hits. */
  viewDelay: number;
  history: Vec3[];
  /** Soldiers in the back of a tiltrotor. */
  squad: number;
  /** Only for a helicopter: its gun turret, and what its crew is up to. */
  rotor?: Rotor;
  /** The same turret on an aircraft with wings, the tiltrotor. */
  belly?: Rotor;
  /** Seconds that a helicopter's sonar has been down. */
  sonar: number;
}
export interface Missile {
  id: number; type: MissileType; owner: number; team: Team; target: number;
  pos: Vec3; dir: Vec3; speed: number; age: number;
  decoy: Vec3 | null; lastSalvo: number; lost: boolean; blind: number;
  /** Numbers of its own, for a missile that no jet carries. */
  spec?: MissileSpec;
  /** A torpedo: in the water, and how far to the side it starts, so that two do not run on one line. */
  wet?: boolean; aside?: number;
}
interface Bullet { owner: number; team: Team; pos: Vec3; vel: Vec3; age: number; rewind: number; damage: number }

export interface BombDrop { from: Vec3; to: Vec3; /** Seconds until it is let go. */ wait: number }

export type WeaponName = 'gun' | WeaponKey | 'drone' | 'strike' | 'ground' | 'bounds' | 'rifle' | 'charge';
export type GameEvent =
  | { t: 'kill'; killer: number; victim: number; weapon: WeaponName; why?: Mishap }
  | { t: 'hit'; by: number; victim: number; damage: number; weapon: WeaponName; /** Where, on a ship. */ at?: Vec3 }
  | { t: 'boom'; kind: 'missile' | 'jet' | 'splash' | 'bullet' | 'bomb' | 'rocket' | 'depth'; pos: Vec3 }
  | { t: 'flare'; id: number }
  | { t: 'launch'; id: number; weapon: MissileType; target: number }
  | { t: 'spawn'; id: number; from: 'carrier' | 'airfield' | 'gate' }
  /** Wheels down, catapult fired, or stopped by a wire. */
  | { t: 'touch'; id: number; sink: number; deck: boolean }
  | { t: 'catapult'; id: number }
  | { t: 'trap'; id: number; wire: number }
  /** The boom of a tanker let go of a jet, which took this share of a tank. */
  | { t: 'refuelled'; id: number; amount: number; full: boolean }
  /** A ship's close-in gun fires a burst for `time` seconds at a jet, or at a missile when `target` is NO_TARGET. */
  | { t: 'shipGun'; ship: number; gun: number; target: number; at: Vec3; vel: Vec3; time: number }
  | { t: 'shipLaunch'; ship: number; target: number; pos: Vec3 }
  | { t: 'match'; phase: Phase }
  /** Bomber escort: a round is under way, the bombs are falling, or the round is over. */
  | { t: 'round'; round: number; team: Team; route: number }
  | { t: 'bombs'; id: number; fall: number; drops: BombDrop[] }
  /** A submarine fires, and a helicopter's sonar listens: 0 for nothing, 1 for something far off, 2 for a boat found. */
  | { t: 'torpedo'; sub: number; target: number; pos: Vec3 }
  | { t: 'ping'; id: number; heard: 0 | 1 | 2 }
  /** Carrier battle: a ship or submarine is going down. `by` may be nobody. */
  | { t: 'sunk'; id: number; by: number }
  /** A wingman tells its leader what it is doing, or an ace comes for a person. */
  | { t: 'radio'; from: number; to: number; line: 'cover' | 'home' | 'saved' }
  | { t: 'ace'; id: number; target: number }
  /** A pilot's streak has earned something they can call, and they have called it. `target` is what it goes for. */
  | { t: 'earned'; id: number; what: Support }
  | { t: 'called'; id: number; what: Support; target: number }
  /** The bombs of a strike have hit an air base in a dogfight. */
  | { t: 'struck'; lead: number; team: Team; points: number }
  /** Ground attack: a target is destroyed. */
  | { t: 'razed'; id: number; by: number }
  /** Carrier battle: a missile site has a new owner, and the ids of the aircraft that took it or brought the soldiers who did. */
  | { t: 'site'; site: number; team: Team; by: number[] }
  /** An aircraft begins to send out soldiers at a site. */
  | { t: 'troops'; id: number; site: number; team: Team }
  /** A soldier of `team` was hit. */
  | { t: 'soldier'; site: number; team: Team; by: number; at: Vec3 }
  /** A missile site fires at a ship. */
  | { t: 'siteLaunch'; site: number; team: Team; pos: Vec3 }
  /** A pilot's scorestreak has called in CCAs. `fresh` counts the new ones; the others were repaired. */
  | { t: 'ccas'; lead: number; fresh: number }
  | { t: 'roundOver'; team: Team; struck: boolean; points: number }
  /** Race: it is on, somebody completed a lap or the whole race, or was put back on the course. */
  | { t: 'go' }
  | { t: 'lap'; id: number; lap: number; time: number; clean: boolean }
  | { t: 'finished'; id: number; place: number; time: number }
  /** Race: flew close past a rival, which fills some of the afterburner. */
  | { t: 'passed'; id: number; rival: number }
  | { t: 'back'; id: number; why: 'missed' | 'strayed' }
  /** Campaign: somebody speaks, a ring is flown through, the next objective begins, or the mission is decided. */
  | { t: 'story'; line: StoryId }
  | { t: 'gate'; id: number }
  | { t: 'stage'; n: number }
  | { t: 'mission'; won: boolean }
  /** On foot: a pilot gets out of their aircraft or back in, a round is fired, somebody is hit or falls, and a charge is set or goes off. `id` and `by` of a soldier are their own numbers; `pilot` is the jet of a player. */
  | { t: 'foot'; id: number; out: boolean }
  | { t: 'shot'; id: number; mine: boolean; from: Vec3; to: Vec3; hit: 'none' | 'wall' | 'soldier' }
  | { t: 'wound'; id: number; by: number | null; pilot: number | null; from: Vec3; damage: number; head: boolean }
  | { t: 'fell'; id: number; name: string; guard: boolean; by: number | null; head: boolean; pos: Vec3 }
  | { t: 'charge'; id: number; site: SiteId; pos: Vec3; gone: boolean };

/** Something that can be locked and aimed at. */
export interface Mark { kind: TargetKind; pos: Vec3; vel: Vec3; team: Team; stealth: number; ship: ShipState | null; jet: Jet | null; sub?: Sub }

export type Phase = 'live' | 'ended';
export interface JetSnap {
  id: number; alive: boolean; pos: Vec3; vel: Vec3; rot: { x: number; y: number; z: number; w: number };
  engine: number; g: number; health: number; firing: boolean; protected: boolean;
  mode: Mode; gear: number; hook: boolean; wire: number;
  /** Doors and nozzle for vertical flight, 0 to 1. */
  vtol: number;
  /** What it has right now, 0 to 1. */
  stealth: number;
  /** Where a helicopter's gun points. */
  turret?: Turret;
  /** The boom of a tanker is in, or on its way. */
  fuelling?: boolean;
  /** A helicopter's sonar is in the water. */
  dipping?: boolean;
}
export interface MissileSnap { id: number; type: MissileType; owner: number; target: number; pos: Vec3; dir: Vec3 }
export interface Snapshot {
  tick: number; /** The moment that is shown, in ticks, where that lies between two. Only in the browser. */ at?: number; timeLeft: number; phase: Phase; score: [number, number]; jets: JetSnap[]; missiles: MissileSnap[];
  /** Only in bomber escort. `timeLeft` then counts down to the drop. */
  escort?: EscortState;
  /** Only in carrier battle, in the order of `SHIPS`. */
  ships?: ShipSnap[];
  /** The submarines of both teams. Only in carrier battle. */
  subs?: SubSnap[];
  /** Only in ground attack: health of every target, 0 to 1, in the order of `GROUND_SITES`. */
  ground?: number[];
  /** Only in carrier battle, in the order of `SITE_PLACES`. */
  sites?: MissileSiteSnap[];
  /** Only in a race. */
  race?: RaceSnap;
  /** Only in the campaign, which is not played online yet, so `protocol.ts` leaves it out. */
  mission?: MissionSnap;
  /** Only while flying alone in carrier battle, once a tiltrotor has come near the enemy carrier. */
  boarding?: BoardingSnap;
}
export interface ShipSnap { /** 0..1 */ health: number; /** Seconds since it was sunk, or -1 while it floats. */ sunkFor: number }
/** What only the pilot needs to know about their own jet. */
export interface SelfState {
  id: number; ack: number; flight: FlightState; alive: boolean;
  ammo: number[]; reload: number[]; flares: number; flareReload: number;
  gunHeat: number; jammed: boolean; lockTarget: number; lock: number; /** An enemy's missile is locking on to this jet. */ hunted: boolean;
  respawnIn: number; outFor: number; repairing: boolean;
  /** How far in the boom of a tanker is, 0 to 1. Fuel flows at 1. */
  boom: number;
  /** Points of the scorestreak so far, and what is ready to be called, the next one last. */
  streak: number; calls: Support[];
  /** Soldiers on board. */
  troops: number;
}
export interface RosterEntry { id: number; name: string; team: Team; type: JetId; loadout: Loadout; bot: boolean; kills: number; deaths: number; razed: number; /** Which ace this is, for one of those. */ ace?: AceId; /** Id of the pilot it flies as wingman for. */ wing?: number; /** Id of the pilot who called it in, for drones and strike bombers. */ owner?: number; /** Left out when there is nothing special. */ paint?: string; upgrades?: Upgrades }

const BOT_NAMES = ['Viper', 'Ghost', 'Mako', 'Sable', 'Rook', 'Tango', 'Juno', 'Brick', 'Kestrel', 'Nomad', 'Echo', 'Lynx', 'Dusty', 'Halo', 'Onyx', 'Piper'];
const HISTORY = 40;
/** Seconds between bombs from a big aircraft while the button is held. At its usual speed they land some 60 m apart. */
const STICK = 0.35;
/** Over open water beside the blue carrier, facing up the west coast. */
const TRAINING_START = v3(-5200, 900, -6200);

export class World {
  tick = 0;
  phase: Phase = 'live';
  timeLeft = MATCH.length;
  score: [number, number] = [0, 0];
  jets = new Map<number, Jet>();
  missiles: Missile[] = [];
  bullets: Bullet[] = [];
  events: GameEvent[] = [];
  /** How many of `events` the scorestreaks have seen, and who has damaged whom since they spawned. */
  private counted = 0; private hurt = new Map<number, Map<number, number>>();
  rosterDirty = true;
  private nextMissile = 1;
  private random: () => number;
  private endedFor = 0;
  readonly mode: GameMode;
  /** The bomber's run, or null in a dogfight. */
  escort: EscortState | null = null;
  /** Only in a race. */
  race: Race | null = null;
  /** Only in the campaign. */
  mission: Mission | null = null;
  /** Metres flown by the bomber, and when the round began and ended. */
  private flownBy = 0; private roundAt = 0; private roundOverAt = 0;
  falling: Falling[] = [];
  /** Every ship on the map. They take damage only in carrier battle. */
  ships: ShipState[];
  /** One for each team in carrier battle, or none. */
  subs: Sub[] = [];
  /** Whether pilots can get out on the enemy carrier, and the fight there. */
  boards = false; boarding: Boarding | null = null;
  /** Whether ships defend themselves. */
  shipsFire = true;
  private crews = new Map<number, ShipCrew>();
  /** Every target of ground attack. They stand on the map in all modes, but only that one hurts them. */
  targets: GroundTarget[]; private groundCrews = new Map<number, Crew>();
  /** Missile sites to take. Empty except in a carrier battle that is not a lesson or a mission. */
  sites: MissileSite[] = [];
  /** By id, where each tanker flies. */
  readonly tankers = new Map<number, TankerRun>();
  /** By id, where each radar plane flies. */
  readonly radarPlanes = new Map<number, RadarRun>();
  /** Counts every kamikaze drone so far. */
  dronesSent = 0;

  readonly terrain: Terrain;
  /** Time of day and clouds. Lessons have an empty sky. */
  readonly weather: Weather;
  /** Bots fill each team up to this many jets. */
  readonly teamSize: number;
  /** Flying lessons: starts in the air, no clock or score, and the player cannot be shot down. */
  readonly training: boolean;
  /** Difficulty and the like. */
  readonly rules: MatchRules;
  constructor(terrain: Terrain, teamSize: number = MATCH.teamSize, seed = 1, training = false, mode: GameMode = 'dogfight', sky: SkyId = 'day', rules: MatchRules = {}) {
    this.rules = rules; this.terrain = terrain; this.weather = new Weather(training ? null : terrain, sky, seed); this.weather.set(0); this.teamSize = teamSize; this.random = rng(seed); this.training = training; this.mode = mode;
    useMap(terrain.map); this.ships = newShips(); this.targets = newTargets(); this.sites = this.freshSites(); this.timeLeft = this.fullTime;
    this.subs = newSubs(this, this.random); if (mode === 'race') { this.race = new Race(terrain, rules.course, this.random, rules.trial); this.shipsFire = false; }
    if (rules.mission) this.mission = new Mission(this, rules.mission, this.random);
    this.fillBots(); if (mode === 'escort') this.startRound(0); addHelicopters(this, this.random);
    if (rules.tankers ?? this.fuelled) for (const t of (this.mission ? [0] : [0, 1]) as Team[]) addTanker(this, t);
    if (hasRadarPlanes(this)) for (const t of [0, 1] as Team[]) addRadarPlane(this, t);
  }

  private freshSites(): MissileSite[] { return this.mode === 'carriers' && !this.training && !this.rules.mission && !this.rules.noSites ? newSites() : []; }
  /** Seconds on the clock when a match starts. */
  private get fullTime(): number { return this.mode === 'race' ? RACE.limit : this.mode === 'carriers' ? CARRIER_BATTLE.length : this.mode === 'ground' ? GROUND_ATTACK.length : MATCH.length; }
  /** Modes that are won by wrecking things, where shooting down jets earns nothing. */
  private get siege(): boolean { return this.mode === 'carriers' || this.mode === 'ground'; }
  /** Whether jets with a person in them burn fuel. Short matches do without. */
  get fuelled(): boolean { return this.rules.fuel ?? (this.mission ? this.mission.spec.fuel !== undefined : undefined) ?? (this.siege && this.teamSize > 0 && !this.training); }
  /** Whether the afterburner runs on a reserve that refills by itself. Where fuel counts there is a tank instead. */
  get boosted(): boolean { return !this.fuelled; }
  get time(): number { return this.tick * DT; }

  // --- Players --------------------------------------------------------------
  addPlayer(name: string, type: JetId, team?: Team, loadout?: Loadout, fit?: Fit): Jet {
    const humans = (t: Team) => this.team(t).filter((j) => !j.bot || j.away).length;
    const t: Team = team ?? (humans(0) <= humans(1) ? 0 : 1);
    const bot = this.team(t).find((j) => j.bot && !j.away);
    if (bot) this.jets.delete(bot.id);
    const j = this.addJet(name, this.suited(type), t, null, loadout, fit); pairUp(this);
    if (this.race && this.race.clock < RACE.rejoin && this.phase === 'live') this.restart();
    // Before the match starts, work out again who is an ace and how good each bot is, since that depends on who plays.
    if (this.tick === 0) for (const b of this.jets.values()) if (b.bot && isCrewed(b.type)) this.spawn(b);
    return j;
  }
  removePlayer(id: number): void { this.jets.delete(id); this.rosterDirty = true; this.fillBots(); }
  /** Hand a player's jet to a bot, or give it back. */
  setAway(id: number, away: boolean): void {
    const j = this.jets.get(id); if (!j || j.away === away) return;
    j.away = away; j.bot = away ? newBotMind(this.random) : null; j.input = { ...neutralPlayerInput(), throttle: j.input.throttle, gear: j.input.gear, hook: j.input.hook, hover: j.input.hover }; this.rosterDirty = true;
  }
  /** Change a pilot's jet and what it carries, bots included. A jet that has not left the ground changes at once, any other on its next flight. */
  setJet(id: number, type: JetId, loadout: Loadout = defaultLoadout(type, this.mode), fit?: Fit): void {
    const j = this.jets.get(id); if (!j) return; type = this.suited(type); if (j.bot) j.bot.assigned = true; j.next = { type, loadout: cleanLoadout(type, loadout, this.mode), fit: fit ?? j.fit };
    if (j.alive && !j.flown && (JETS[type].helicopter || isLarge(JETS[type]) || JETS[j.type].tiltrotor)) this.spawn(j); // They start in the air, in the middle of the runway or with their rotors up
    else if (!j.alive || !j.flown) { this.outfit(j); if (j.alive) this.refill(j); }
  }
  /** What a pilot asked for, or a fighter where helicopters and bombers don't fly. */
  private suited(type: JetId): JetId { return canFly(type, this.mode) && !(!isFighter(type) && (this.training || this.mission)) ? type : winged(type); }
  /** Get a jet ready for its next flight: which jet, what it carries and how that makes it fly. */
  private outfit(j: Jet): void {
    if (j.next) { j.type = j.next.type; j.loadout = j.next.loadout; j.fit = j.next.fit; j.next = null; this.rosterDirty = true; }
    if (!JETS[j.type].helicopter) delete j.rotor; else j.rotor ??= newRotor(this.random); if (!JETS[j.type].tiltrotor) delete j.belly; else j.belly ??= newRotor(() => 0.5);
    j.spec = flownSpec(this.mode, j.type, j.loadout, j.fit.upgrades); j.tune = tuning(j.fit.upgrades); j.caps = isCca(j) ? ccaArms(j.type, this.mode) : loadoutStats(j.type, j.loadout).caps; if (!this.subs.length) j.caps[TORPEDO] = 0;
  }
  /** The pilots of a team. Bombers and support aircraft are not among them. */
  team(t: Team): Jet[] { return [...this.jets.values()].filter((j) => j.team === t && takesSeat(j)); }

  private fillBots(): void {
    for (const t of [0, 1] as Team[]) while (this.team(t).length < this.teamSize) {
      const used = new Set([...this.jets.values()].map((j) => j.name));
      const rival = t === 1 ? this.rules.rivals?.find((n) => !used.has(n)) : undefined, free = BOT_NAMES.filter((n) => !used.has(n));
      const name = rival ?? free[Math.floor(this.random() * free.length)] ?? 'Wingman';
      this.addJet(name, JET_IDS[Math.floor(this.random() * JET_IDS.length)], t, newBotMind(this.random));
    }
    pairUp(this);
  }
  /** Put another aircraft into the match. `spawn` decides where it starts, and its id is the first free one counting up from `from`. */
  addJet(name: string, type: JetId, team: Team, bot: BotMind | null, loadout: Loadout = defaultLoadout(type, bot && !this.race ? 'dogfight' : this.mode), fit: Fit = cleanFit(null), from = 0): Jet {
    let id = from; while (this.jets.has(id)) id++;
    const j: Jet = {
      id, name, team, type, bot, loadout: cleanLoadout(type, loadout, this.mode), caps: [], spec: JETS[type], fit, tune: tuning(), next: null, alive: false, flight: newFlightState(), input: neutralPlayerInput(), prev: { missile: false, flare: false, call: false },
      health: 0, firing: false, gunHeat: 0, jammed: false, ammo: [], reload: [], missileCooldown: 0, salvo: 0, salvoWait: 0,
      flares: 0, flareReload: 0, flareCooldown: 0, flareUntil: -1, flareSalvo: 0, lockTarget: NO_TARGET, lockWeapon: 0, lock: 0, losOk: true,
      respawnAt: 0, protectUntil: 0, outFor: 0, boom: 0, taken: 0, flown: false, lastHitBy: NO_TARGET, lastHitAt: -99, loudUntil: -1, kills: 0, deaths: 0, streak: 0, calls: [], razed: 0, troops: 0, unload: 0, dropping: false, away: false, sonar: 0, squad: 0, viewDelay: 0, history: [], ...(JETS[type].helicopter ? { rotor: newRotor(this.random) } : {}),
    };
    this.jets.set(id, j); this.rosterDirty = true;
    this.spawn(j);
    return j;
  }

  spawn(j: Jet): void {
    if (isCca(j)) readyCca(this, j);
    if (j.bot) { castBot(this, j, this.random); Object.assign(j.bot, { homing: false, breaking: 0, tail: NO_TARGET, told: NO_TARGET }); }
    useMap(this.terrain.map); const afloat = this.carrier(j.team).sunkAt === null, next = JETS[j.next?.type ?? j.type], points = next.heavy ? WIDE_POINTS[j.team] : (next.tiltrotor ? TILT_POINTS : LAUNCH_POINTS)[j.team].filter((p) => afloat || p.from !== 'carrier');
    // Take a launch point nobody is sitting on.
    const start = Math.floor(this.random() * points.length);
    let p = points[start];
    for (let i = 0; i < points.length; i++) {
      const c = points[(start + i) % points.length];
      if (![...this.jets.values()].some((o) => o !== j && o.alive && dist(o.flight.pos, c.pos) < 30)) { p = c; break; }
    }
    this.outfit(j); const spec = j.spec;
    const f = newFlightState();
    f.pos = add(p.pos, v3(0, standsAt(spec) - GEAR_HEIGHT, 0)); if (p.from === 'carrier') f.pos.y += footing(p.pos)!.height - DECK_HEIGHT; f.rot = qAxis(v3(0, 1, 0), p.heading); f.vel = v3(); f.engine = 0; f.gear = 1; f.mode = p.from === 'carrier' && !spec.tiltrotor ? MODE.catapult : MODE.roll; if (spec.tiltrotor) f.vtol = 1;
    f.fuel = this.fuelled && !j.bot && isCrewed(j.type) ? 1 : NO_LIMIT; f.boost = this.boosted && isFighter(j.type) ? 1 : NO_LIMIT; j.boom = j.taken = 0; j.flight = f; j.alive = true; j.health = spec.health; j.gunHeat = 0; j.jammed = false; j.firing = false;
    j.ammo = [...j.caps]; j.reload = WEAPONS.map(() => 0); j.missileCooldown = 0; j.salvo = 0;
    j.flares = spec.flares; j.flareReload = 0; j.flareCooldown = 0; j.flareUntil = -1; j.squad = spec.tiltrotor ? BOARDING.squad : 0;
    j.lock = 0; j.lockTarget = NO_TARGET; j.outFor = 0; j.flown = false; j.lastHitBy = NO_TARGET; j.loudUntil = -1; j.history = [];
    j.protectUntil = this.time + MATCH.protect; j.troops = spec.tiltrotor && this.sites.length ? SITE.aboard : 0; j.unload = 0; j.dropping = false;
    const crew = j.rotor ?? (isTransport(j) ? j.belly : undefined); if (crew) { startHelicopter(this, j, crew); j.flown = true; this.events.push({ t: 'spawn', id: j.id, from: 'airfield' }); return; }
    if (this.race) { this.race.place(this, j); j.flown = j.flight.mode === MODE.air; this.events.push({ t: 'spawn', id: j.id, from: 'gate' }); return; }
    if (isCca(j)) { const at = ccaStart(this, j); this.airborne(j, at.pos, at.heading, CCA.speed); j.flown = true; return; }
    if (j.spec.tanker) { moveTanker(this, j); return; }
    if (j.spec.radarPlane) { startRadarPlane(this, j); return; }
    if (isAttackDrone(j)) return; // Placed by whoever launched it
    if (this.mission && (!j.bot || j.bot.cast)) { this.mission.place(j); return; }
    if (this.training && !j.bot) { this.airborne(j, TRAINING_START, 0, 210); return; }
    this.events.push({ t: 'spawn', id: j.id, from: p.from });
  }

  // --- Training -------------------------------------------------------------
  /** Put a jet into the air, level and clean. */
  airborne(j: Jet, pos: Vec3, heading: number, speed: number): void {
    const f = newFlightState(); f.pos = { ...pos }; f.rot = qAxis(v3(0, 1, 0), heading); f.vel = scale(forward(f.rot), speed); f.boost = j.flight.boost < 0 ? NO_LIMIT : 1; j.flight = f;
  }
  /** A target that flies steadily toward `goal` and never shoots. It is removed once destroyed. */
  addDrone(pos: Vec3, goal: Vec3, speed: number, health: number): Jet {
    const mind = newBotMind(this.random); mind.drone = speed; mind.wander = { ...goal };
    const j = this.addJet('Target', 'eagle', 1, mind);
    this.airborne(j, pos, Math.atan2(goal.x - pos.x, goal.z - pos.z), speed); j.health = health; j.protectUntil = 0; return j;
  }
  /** Call in CCAs for a pilot, up to `n` of them. */
  callCcas(lead: Jet, n: number): void { this.events.push({ t: 'ccas', lead: lead.id, fresh: callCcas(this, lead, n, this.random) }); }
  /** Give a pilot a CCA that is already beside them, for lessons. */
  addWingman(lead: Jet): Jet {
    const j = addCca(this, lead, this.random), s = lead.flight, r = right(s.rot); Object.assign(j.flight, { pos: add(s.pos, v3(r.x * 60, 5, r.z * 60)), rot: { ...s.rot }, vel: { ...s.vel }, engine: s.engine }); return j;
  }
  /** Put a jet where a takeoff or landing lesson starts: parked, or `range` metres out on the glide path. */
  stage(j: Jet, at: 'catapult' | 'runway' | Approach, range = 2200): void {
    useMap(this.terrain.map);
    if (typeof at === 'object') {
      this.airborne(j, glidePoint(at, range), at.heading, approachSpeed(j.spec) * 1.15); j.flight.engine = 0.5; j.flown = true;
    } else {
      const p = LAUNCH_POINTS[j.team].find((l) => (l.from === 'carrier') === (at === 'catapult'))!;
      this.airborne(j, p.pos, p.heading, 0); Object.assign(j.flight, { engine: 0, gear: 1, mode: at === 'catapult' ? MODE.catapult : MODE.roll }); j.flown = false;
    }
    j.history = [];
  }
  /** Take a jet out of the match without a kill. */
  removeJet(id: number): void { this.jets.delete(id); this.tankers.delete(id); this.radarPlanes.delete(id); this.rosterDirty = true; }
  /** Fire a heat seeker at a jet from behind, for practising flares. */
  practiceMissile(target: Jet, range: number): Missile {
    const s = target.flight, back = norm(v3(-s.vel.x, 0, -s.vel.z)), pos = addScaled({ ...s.pos }, back, range); pos.y = Math.max(pos.y + 120, this.terrain.cover(pos.x, pos.z) + 200);
    const m: Missile = { id: this.nextMissile, type: 0, owner: NO_TARGET, team: target.team === 0 ? 1 : 0, target: target.id, pos, dir: norm(sub(s.pos, pos)), speed: 500, age: 0, decoy: null, lastSalvo: target.flareSalvo, lost: false, blind: 0 };
    this.nextMissile = (this.nextMissile % 65000) + 1; this.missiles.push(m); return m;
  }
  /** Full health, missiles and flares. */
  refill(j: Jet): void { const s = j.spec; j.health = s.health; j.ammo = [...j.caps]; j.reload = WEAPONS.map(() => 0); j.flares = s.flares; j.gunHeat = 0; j.jammed = false; }

  // --- Simulation -----------------------------------------------------------
  step(): void {
    useMap(this.terrain.map); this.tick++; this.weather.set(this.time);
    if (this.training) { /* No clock */ } else if (this.phase === 'live' && this.escort) this.stepEscort(this.escort); else if (this.mission) { /* It keeps its own time, and is flown once */ }
    else if (this.phase === 'live') {
      this.timeLeft = Math.max(0, this.timeLeft - DT);
      // The clock also runs out shortly after a carrier goes down, so there is time to watch.
      if (this.siege || this.race ? this.timeLeft === 0 : this.timeLeft === 0 || Math.max(...this.score) >= MATCH.scoreLimit) {
        this.phase = 'ended'; this.endedFor = 0; this.events.push({ t: 'match', phase: 'ended' });
      }
      if (this.race) { this.race.step(this); if (!this.race.started || this.race.trial) this.timeLeft = this.fullTime; }
    } else { this.race?.follow(this); if ((this.endedFor += DT) >= MATCH.endPause) this.restart(); }

    this.land();
    for (const j of this.jets.values()) {
      if (!j.alive && j.bot?.drone) { this.removeJet(j.id); continue; }
      if (JETS[j.type].bomber) { if (j.alive) this.stepBomber(j); else if (j.sortie && this.time >= j.respawnAt) this.removeJet(j.id); continue; }
      if (JETS[j.type].tanker && j.alive) { moveTanker(this, j); this.guard(j); continue; }
      if (JETS[j.type].radarPlane && j.alive) { if (this.phase === 'live') this.guard(j); moveRadarPlane(this, j); continue; }
      if (!j.alive && this.time >= j.respawnAt && (isAttackDrone(j) || (isCca(j) && !this.training))) { this.removeJet(j.id); continue; }
      if (!j.alive) { if (this.phase === 'live' && this.time >= j.respawnAt) this.spawn(j); continue; }
      if (isAttackDrone(j)) { stepDrone(this, j); continue; }
      if (j.bot && !j.rotor && !isTransport(j)) botThink(this, j, this.random);
      if (stepBoarding(this, j, this.random)) { j.prev.use = true; moor(j.flight, j.spec); if (this.carrier(j.team ? 0 : 1).sunkAt !== null) this.crash(j, true); continue; } // Parked while its pilot is out, and up and down with the deck
      j.prev.use = !!j.input.walk?.use; this.stepJet(j);
    }
    this.boarding?.step(this);
    stepShipGuns(this, this.crews, this.random); stepGroundDefence(this, this.groundCrews, this.random); stepSites(this, this.random);
    stepSubs(this, this.random); this.stepMissiles();
    this.stepBullets(); this.mission?.step(this.events.slice(this.counted)); stepStreaks(this, this.events.slice(this.counted), this.hurt, this.random); this.counted = this.events.length;
  }

  private restart(): void {
    this.race?.reset(this.jets.values()); this.phase = 'live'; this.ships = newShips(); this.subs = newSubs(this, this.random); this.targets = newTargets(); this.sites = this.freshSites(); this.timeLeft = this.fullTime; this.score = [0, 0]; this.missiles = []; this.bullets = []; this.boarding = null;
    for (const j of this.jets.values()) if (isAttackDrone(j) || isCca(j) || j.sortie) this.jets.delete(j.id);
    this.falling = []; this.hurt.clear(); for (const j of this.jets.values()) { j.kills = 0; j.streak = 0; j.deaths = 0; j.razed = 0; j.calls = []; j.alive = false; }
    if (this.escort) this.startRound(0); else for (const j of this.jets.values()) this.spawn(j);
    this.rosterDirty = true; this.events.push({ t: 'match', phase: 'live' });
  }

  // --- Stealth --------------------------------------------------------------
  /** How much of radar's reach a jet takes away right now. Firing and lowered wheels give most of it up. */
  stealthOf(j: Jet): number { return j.spec.stealth * (this.time < j.loudUntil || j.flight.gear > 0 ? SENSE.loud : 1); }
  /** Whether a pilot can see a jet, by radar or by eye, or one of their CCAs or, with a datalink, anyone on their team can. Everybody knows where the bomber of an escort and the radar planes are. */
  seen(by: Jet, t: Jet): boolean { return !!JETS[t.type].bomber || !!JETS[t.type].radarPlane || by.team === t.team || linked(this, by).some((o) => senses(o.flight.pos, t.flight.pos, this.stealthOf(t), o.spec.radarPower, this.weather.view)); }

  // --- Ships ----------------------------------------------------------------
  carrier(team: Team): ShipState { return this.ships.find((s) => s.kind === 'carrier' && s.team === team)!; }
  /** What an id in `input.target` or `missile.target` stands for, while it can still be hit. `from` picks the part of a ship to aim at. */
  mark(id: number, from: Vec3): Mark | null {
    if (id < SHIP_ID) { const j = this.jets.get(id); return j?.alive ? { kind: 'air', pos: j.flight.pos, vel: j.flight.vel, team: j.team, stealth: this.stealthOf(j), ship: null, jet: j } : null; }
    if (isSite(id)) return siteMark(this, id, from);
    if (id >= GROUND_ID) return groundMark(this, id);
    if (isSub(id)) {
      const b = this.subs.find((o) => o.id === id && o.state !== 'sunk'); if (!b) return null; const up = surfaced(b);
      return { kind: up ? 'ship' : 'sub', pos: up ? v3(b.pos.x, 2, b.pos.z) : { ...b.pos }, vel: v3(Math.sin(b.heading) * b.speed, 0, Math.cos(b.heading) * b.speed), team: b.team, stealth: 0, ship: null, jet: null, sub: b };
    }
    const s = this.mode === 'carriers' ? this.ships.find((o) => o.id === id && o.sunkAt === null) : undefined;
    return s ? { kind: 'ship', pos: aimPoint(s, from), vel: v3(), team: s.team, stealth: 0, ship: s, jet: null } : null;
  }
  /** Hurt a ship. Does nothing outside carrier battle, or once a carrier has gone down. */
  damageShip(s: ShipState, amount: number, by: number, weapon: WeaponName, at: Vec3): void {
    if (this.mode !== 'carriers' || this.phase !== 'live' || s.sunkAt !== null || this.ships.some((o) => o.kind === 'carrier' && o.sunkAt !== null)) return;
    s.health = Math.max(0, s.health - amount); this.events.push({ t: 'hit', by, victim: s.id, damage: Math.round(amount), weapon, at: { ...at } });
    const foe: Team = s.team === 0 ? 1 : 0;
    // The score is how much of the enemy carrier is gone, in percent. 100 means sunk.
    if (s.kind === 'carrier') this.score[foe] = s.health === 0 ? 100 : Math.min(99, Math.floor(100 * (1 - s.health / s.max)));
    if (s.health > 0) return;
    s.sunkAt = this.time; this.events.push({ t: 'sunk', id: s.id, by });
    if (s.kind === 'carrier') this.timeLeft = Math.min(this.timeLeft, CARRIER_BATTLE.linger);
  }

  // --- Bomber escort --------------------------------------------------------
  /** Everyone goes back to base, and a new bomber sets off. Both rounds of a match use the same route, mirrored. */
  private startRound(round: number): void {
    if (this.escort) this.jets.delete(this.escort.bomber);
    const team: Team = round % 2 === 0 ? 0 : 1, route = this.mission?.spec.route ?? (round === 0 || !this.escort ? Math.floor(this.random() * ROUTE_COUNT) : this.escort.route);
    this.missiles = []; this.bullets = []; this.falling = []; this.flownBy = 0; this.roundAt = this.time;
    for (const j of this.jets.values()) { j.alive = false; j.flight.pos = v3(0, -999, 0); } // Off the launch points, so they do not count as taken
    for (const j of [...this.jets.values()]) this.spawn(j);
    const b = this.addJet('B-21', 'raider', team, newBotMind(this.random)); b.flown = true; b.protectUntil = 0;
    this.escort = { round, team, route, bomber: b.id, progress: 0, state: 'flying' }; this.moveBomber(b);
  }
  private moveBomber(j: Jet): void {
    const e = this.escort!, at = bomberPath(e.route, e.team).at(this.flownBy);
    Object.assign(j.flight, { pos: at.pos, rot: at.rot, vel: scale(at.dir, ESCORT.speed), mode: MODE.air, gear: 0, engine: 0.38, g: 1 });
  }
  private stepBomber(j: Jet): void {
    if (j.sortie) stepStrike(this, j); else { this.flownBy += ESCORT.speed * DT; this.moveBomber(j); } this.guard(j);
  }
  /** What a large aircraft on a fixed path does for itself: it drops flares when a missile is close. */
  private guard(j: Jet): void {
    j.history.push({ ...j.flight.pos }); if (j.history.length > HISTORY) j.history.shift();
    const most = j.spec.flares; if (j.flares < most && (j.flareReload += DT / FLARE.reload) >= 1) { j.flareReload = 0; j.flares++; }
    j.flareCooldown -= DT;
    if (j.flares > 0 && j.flareCooldown <= 0 && this.missiles.some((m) => m.target === j.id && !m.decoy && !m.lost && dist(m.pos, j.flight.pos) < 900)) {
      j.flares--; j.flareCooldown = FLARE.cooldown * 2; j.flareUntil = this.time + FLARE.window; j.flareSalvo++; this.events.push({ t: 'flare', id: j.id });
    }
  }
  /** Bombs that reach the ground. */
  private land(): void {
    if (!this.falling.length) return; const down = this.falling.filter((f) => this.time >= f.at); this.falling = this.falling.filter((f) => this.time < f.at);
    for (const f of down) { this.events.push({ t: 'boom', kind: 'bomb', pos: f.pos }); if (f.team !== undefined) landBomb(this, f, f.team); }
  }
  private stepEscort(e: EscortState): void {
    const path = bomberPath(e.route, e.team), b = this.jets.get(e.bomber), before = this.time - DT - this.roundAt;
    // A moment into the round, once the pilots have seen where they are.
    if (before < 1.5 && this.time - this.roundAt >= 1.5) this.events.push({ t: 'round', round: e.round, team: e.team, route: e.route });
    if (e.state === 'flying') {
      e.progress = clamp(this.flownBy / path.length, 0, 1); this.timeLeft = Math.max(0, path.length - this.flownBy) / ESCORT.speed;
      if (!b?.alive) this.endRound(e, false);
      else if (this.flownBy >= path.length) {
        const drops = bombPoints(e.team, e.route).map((to, i) => ({ to, wait: i * ESCORT.gap, from: add(path.at(this.flownBy + ESCORT.speed * ESCORT.gap * i).pos, v3(0, -3, 0)) }));
        this.falling = drops.map((d) => ({ pos: d.to, at: this.time + d.wait + ESCORT.fall })); this.events.push({ t: 'bombs', id: b.id, fall: ESCORT.fall, drops });
        b.protectUntil = Infinity; this.endRound(e, true, b.health / b.spec.health);
      }
    } else if (!this.mission && this.time - this.roundOverAt >= ESCORT.pause) {
      if (e.round + 1 < ESCORT.rounds) this.startRound(e.round + 1);
      else { this.phase = 'ended'; this.endedFor = 0; this.events.push({ t: 'match', phase: 'ended' }); }
    }
  }
  /** The bomber has left the area, and with it the round. */
  endEscort(): void { if (!this.escort) return; this.jets.delete(this.escort.bomber); this.escort = null; this.rosterDirty = true; }
  private endRound(e: EscortState, struck: boolean, health = 0): void {
    e.state = struck ? 'struck' : 'lost'; this.roundOverAt = this.time; this.timeLeft = 0;
    // Shot down: points for how far it got. Bombs away: full points, and what is left of its health on top.
    const points = struck ? ESCORT.strike + Math.ceil(health * 100) : Math.min(ESCORT.strike - 1, Math.floor(e.progress * ESCORT.strike));
    this.score[e.team] = points; this.events.push({ t: 'roundOver', team: e.team, struck, points });
  }

  /** Take a jet that has lost its way back to the course. */
  putBack(j: Jet, why: 'missed' | 'strayed'): void { this.events.push({ t: 'back', id: j.id, why }); j.alive = false; j.respawnAt = this.time + 0.7; }

  private stepJet(j: Jet): void {
    const spec = j.spec, s = j.flight, inp = j.input;
    const fuel = s.fuel, was = s.mode, sink = -s.vel.y, crew = j.bot && !j.away ? j.rotor ?? (isTransport(j) ? j.belly : undefined) : undefined, mishap = crew ? stepHelicopter(this, j, crew, this.random) : stepFlight(s, inp, spec, DT);
    const crewed = crew ? null : j.belly ?? j.rotor; if (crewed) stepGunner(this, j, crewed, this.random);
    if (j.bot) s.fuel = fuel; // Standing in for somebody who is away
    if (s.mode === MODE.air) j.flown = true; else if (!j.flown) j.protectUntil = this.time + MATCH.protect;
    if (was === MODE.air && s.mode !== MODE.air) this.events.push({ t: 'touch', id: j.id, sink, deck: footing(s.pos)?.kind === 'deck' });
    if (was !== MODE.trap && s.mode === MODE.trap) this.events.push({ t: 'trap', id: j.id, wire: s.wire });
    if (was === MODE.catapult && s.mode === MODE.stroke) this.events.push({ t: 'catapult', id: j.id });
    j.history.push({ ...s.pos }); if (j.history.length > HISTORY) j.history.shift();

    // Ground, water and buildings.
    if (mishap) { this.crash(j, false, mishap); return; }
    const ground = this.terrain.height(s.pos.x, s.pos.z);
    if (s.mode === MODE.air && s.pos.y < Math.max(0, ground) + (j.rotor ? handling(j.type).stand - 0.6 : 1.6)) { this.crash(j, ground < 0, footing(s.pos) && s.gear < 1 && !j.rotor ? 'gear' : undefined); return; }
    if (this.terrain.skyline?.hits(s.pos, 3) || this.terrain.inRock(s.pos, 2) || (isLarge(spec) && this.wingHits(j))) { this.crash(j, false); return; }
    if (s.mode === MODE.air && s.pos.y < DECK_HEIGHT + 1 + MOST_SWAY) for (const c of CARRIERS) {
      if (Math.abs(s.pos.x - c.x) > 200 || Math.abs(s.pos.z - c.z) > 200) continue;
      const l = toShip(c, s.pos), deep = deckHeight(l) - s.pos.y; if (deep > -1 && overDeck(l, 2)) { this.crash(j, false, s.gear < 1 && deep < 2 && !j.rotor ? 'gear' : undefined); return; }
    }
    if (s.pos.y < 140 && s.mode !== MODE.stroke && s.mode !== MODE.tow) {
      for (const b of STRUCTURES) if (b.kind !== 'hull' && insideStructure(b, s.pos, 4)) { this.crash(j, false); return; }
    }
    if (s.mode === MODE.air && groundHit(this.targets, s.pos, s.pos, 2.5, (o) => o.health > 0)) { this.crash(j, false); return; }
    if (this.sites.length && inSite(this, s.pos, 2.5)) { this.crash(j, false); return; }
    // The deck goes down with its carrier.
    if (s.mode !== MODE.air) { const on = footing(s.pos); if (on?.carrier && this.carrier(on.team).sunkAt !== null) { this.crash(j, true); return; } }
    // Edge of the combat area.
    if (Math.abs(s.pos.x) > HALF || Math.abs(s.pos.z) > HALF) {
      j.outFor += DT; if (j.outFor > MATCH.outLimit) { this.kill(j, 'bounds'); return; }
    } else j.outFor = Math.max(0, j.outFor - DT * 2);

    const service = this.service(j);
    if (service) j.health = Math.min(spec.health, j.health + (service === 'landed' ? 40 : 9) * DT);
    if (service === 'landed' && s.fuel >= 0) s.fuel = Math.min(1, s.fuel + DT / FUEL.service);
    if (s.mode === MODE.air) j.dropping = false; if (service === 'landed' && this.sites.length && spec.tiltrotor && j.troops < SITE.aboard && (j.unload -= DT) <= 0) { j.troops++; j.unload = SITE.load; }
    if (!j.bot) stepRefuel(this, j);
    const quick = service === 'landed' ? 16 : service ? 4 : 1;
    for (const w of WEAPONS) {
      if (j.ammo[w] >= j.caps[w]) { j.reload[w] = 0; continue; }
      j.reload[w] += (DT * quick) / MISSILES[w].reload;
      if (j.reload[w] >= 1) { j.reload[w] = 0; j.ammo[w]++; }
    }
    if (j.flares < spec.flares) { j.flareReload += (DT * quick) / (FLARE.reload * j.tune.flareReload); if (j.flareReload >= 1) { j.flareReload = 0; j.flares++; } }
    j.missileCooldown -= DT; j.flareCooldown -= DT;

    if (this.phase !== 'live') { j.firing = false; j.lock = 0; return; }
    if (!this.race) this.stepLock(j);

    if (inp.flare && !j.prev.flare && j.flares > 0 && j.flareCooldown <= 0) {
      j.flares--; j.flareCooldown = FLARE.cooldown; j.flareUntil = this.time + FLARE.window; j.flareSalvo++;
      this.events.push({ t: 'flare', id: j.id });
    }
    if (this.race) { j.prev.flare = inp.flare; return; } // Nothing to shoot with
    if (inp.missile && (!j.prev.missile || (spec.heavy && MISSILES[inp.weapon].class === 'bomb'))) this.fireMissile(j);
    if (j.salvo > 0 && (j.salvoWait -= DT) <= 0) this.fireRocket(j);
    j.prev.missile = inp.missile; j.prev.flare = inp.flare;
    this.stepGun(j);
  }

  /** Whether a wing of a big aircraft is in a building or a cliff. */
  private wingHits(j: Jet): boolean {
    return !!j.spec.hitPoints?.some(([x, z]) => { const p = add(j.flight.pos, rotate(j.flight.rot, v3(x, 0, z))); return this.terrain.skyline?.hits(p, 1) || this.terrain.inRock(p, 1); });
  }

  /** Repairs and ammunition: slowly for flying past home, quickly for stopping there. */
  service(j: Jet): 'passing' | 'landed' | null {
    useMap(this.terrain.map); const s = j.flight; if (this.race || !j.alive || (j.bot?.cast && j.team === 1) || !inServiceZone(j.team, s.pos)) return null;
    return s.mode === MODE.air ? 'passing' : len(s.vel) < 3 ? 'landed' : null;
  }

  private stepGun(j: Jet): void {
    if (j.jammed && j.gunHeat < GUN.resume) j.jammed = false;
    j.firing = j.input.gun && !j.spec.noGun && !j.jammed && j.flight.mode === MODE.air && (j.rotor?.ready ?? true);
    if (!j.firing) { j.gunHeat = Math.max(0, j.gunHeat - GUN.cool * DT); return; }
    const r = j.rotor ?? j.belly; if ((this.tick + j.id) % (r ? HELI_GUN.interval : GUN.interval)) return;
    j.protectUntil = Math.min(j.protectUntil, this.time); j.loudUntil = this.time + SENSE.loudFor;
    j.gunHeat += GUN.heatPerShot * j.tune.gunHeat; if (j.gunHeat >= 1) { j.gunHeat = 1; j.jammed = true; }
    const s = j.flight, f = r ? barrel(s, r.turret) : forward(s.rot), spread = r ? HELI_GUN.spread : GUN.spread;
    const d = { ...f };
    addScaled(d, right(s.rot), (this.random() - 0.5) * 2 * spread); addScaled(d, up(s.rot), (this.random() - 0.5) * 2 * spread);
    const vel = add(scale(norm(d), GUN.speed), s.vel);
    this.bullets.push({ owner: j.id, team: j.team, pos: r ? muzzle(j.type, s, r.turret) : addScaled({ ...s.pos }, f, 8), vel, age: 0, rewind: clamp(Math.round(j.viewDelay), 0, HISTORY - 2), damage: GUN.damage * (r ? gunPunch(j.type) : 1) });
  }

  private stepLock(j: Jet): void {
    const t = this.mark(j.input.target, j.flight.pos), spec = MISSILES[j.input.weapon];
    const good = t && t.team !== j.team && j.caps[j.input.weapon] > 0 && this.canLock(j, t, j.input.weapon);
    if (j.lockTarget !== j.input.target || j.lockWeapon !== j.input.weapon) { j.lockTarget = j.input.target; j.lockWeapon = j.input.weapon; j.lock = 0; }
    if (!good) { j.lock = Math.max(0, j.lock - DT * 2.5); return; }
    const slow = j.input.weapon === 1 ? 1 + t.stealth : 1;
    j.lock = Math.min(1, j.lock + DT / (spec.lockTime * j.tune.lockTime * slow));
  }
  /** Whether the target is inside the seeker's cone and range with nothing in the way. */
  canLock(j: Jet, t: Mark, w: MissileType): boolean {
    const spec = MISSILES[w], rel = sub(t.pos, j.flight.pos), d = len(rel);
    const range = w === 1 ? radarLockReach(spec.lockRange, t.stealth, j.spec.radarPower) : spec.lockRange;
    if (!spec.targets.includes(t.kind) || spec.class === 'rocket' || d > range || (t.jet && !this.seen(j, t.jet)) || (spec.glide && Math.hypot(rel.x, rel.z) > bombReach(j.flight.vel, -rel.y))) return false;
    if (t.sub ? !subFound(this, t.sub) : w === TORPEDO) return false;
    if (dot(rel, forward(j.flight.rot)) < d * Math.cos((w === 0 ? j.spec.heatCone ?? spec.lockCone : spec.lockCone) * DEG)) return false;
    if (spec.skim || w === TORPEDO) return true;
    if ((this.tick + j.id) % 6 === 0) {
      const a = j.flight.pos, b = t.pos;
      j.losOk = this.terrain.clear(a.x, a.y, a.z, b.x, b.y, b.z) && (w === 1 || this.weather.clear(a, b) > HIDDEN); // Heat does not get through a cloud
    }
    return j.losOk;
  }

  private fireMissile(j: Jet): void {
    const w = j.input.weapon, spec = MISSILES[w];
    if (spec.class === 'rocket') { if (j.ammo[w] > 0 && j.salvo <= 0 && j.flight.mode === MODE.air) { j.ammo[w]--; j.salvo = spec.salvo ?? 1; j.salvoWait = 0; j.protectUntil = Math.min(j.protectUntil, this.time); this.events.push({ t: 'launch', id: j.id, weapon: w, target: NO_TARGET }); } return; }
    const bomb = spec.class === 'bomb', drop = spec.class === 'torpedo'; if ((j.lock < 1 && !bomb && !drop) || j.ammo[w] <= 0 || j.missileCooldown > 0 || j.flight.mode !== MODE.air) return;
    j.ammo[w]--; j.missileCooldown = bomb && j.spec.heavy ? STICK : 0.7; j.protectUntil = Math.min(j.protectUntil, this.time); j.loudUntil = this.time + SENSE.loudFor;
    const s = j.flight, side = j.ammo[w] % 2 ? 1 : -1, pos = { ...s.pos };
    if (fromBay(j.type, j.loadout, w) && j.spec.tiltrotor) { addScaled(pos, forward(s.rot), -7); addScaled(pos, up(s.rot), -1.6); } // Out over the ramp
    else { addScaled(pos, right(s.rot), side * (j.rotor || j.spec.tiltrotor ? 2.3 : j.spec.heavy ? 0.6 : 4)); addScaled(pos, up(s.rot), j.rotor || j.spec.tiltrotor ? -0.7 : j.spec.heavy ? -2.4 : -1.6); } // A bomber's come out of its belly
    const target = j.lock >= 1 ? j.lockTarget : drop ? NO_TARGET : this.underFall(j), at = this.jets.get(target); // A bomb falls with or without a lock, and a torpedo looks for itself
    this.missiles.push({
      id: this.nextMissile, type: w, owner: j.id, team: j.team, target, pos, dir: bomb ? norm(s.vel) : drop ? norm(add(s.vel, v3(0, -2, 0))) : forward(s.rot), speed: len(s.vel) + (bomb || drop ? 0 : 20),
      age: 0, decoy: null, lastSalvo: at && at.flareUntil > this.time ? at.flareSalvo : 0, lost: false, blind: 0,
    });
    this.nextMissile = (this.nextMissile % 65000) + 1;
    this.events.push({ t: 'launch', id: j.id, weapon: w, target });
  }
  /** The enemy target nearest to where a bomb let go now would fall, if one is close enough. */
  private underFall(j: Jet): number {
    const p = fallPoint(this.terrain, j.flight.pos, j.flight.vel); let best = BOMBING.catch, id = NO_TARGET; if (!p) return id;
    for (const o of [...this.targets, ...this.ships]) { const t = o.team === j.team ? null : this.mark(o.id, p); if (t && dist(t.pos, p) < best) { best = dist(t.pos, p); id = o.id; } }
    return id;
  }

  private fireRocket(j: Jet): void {
    const w: MissileType = 5, spec = MISSILES[w], s = j.flight, side = j.salvo % 2 ? 1 : -1, pos = { ...s.pos }; j.salvo--; j.salvoWait += spec.interval ?? 0.1;
    addScaled(pos, right(s.rot), side * (j.rotor || j.spec.tiltrotor ? 2 : 3)); addScaled(pos, up(s.rot), j.rotor ? -0.7 : -1); const dir = j.rotor ? rocketAim(this, j) : forward(s.rot); addScaled(dir, right(s.rot), (this.random() - 0.5) * 0.012 - side * 0.002); addScaled(dir, up(s.rot), (this.random() - 0.5) * 0.012);
    this.missiles.push({ id: this.nextMissile, type: w, owner: j.id, team: j.team, target: NO_TARGET, pos, dir: norm(dir), speed: len(s.vel) + 40, age: 0, decoy: null, lastSalvo: 0, lost: true, blind: 0 });
    this.nextMissile = (this.nextMissile % 65000) + 1;
  }

  /** Put a weapon into the match that no jet has fired. */
  addMissile(m: Pick<Missile, 'type' | 'owner' | 'team' | 'target' | 'pos' | 'dir' | 'speed' | 'spec'>): Missile {
    const full: Missile = { age: 0, decoy: null, lastSalvo: 0, lost: false, blind: 0, ...m, id: this.nextMissile }; this.nextMissile = (this.nextMissile % 65000) + 1; this.missiles.push(full); return full;
  }
  /** A missile leaves a ship straight up. */
  launchShipMissile(s: ShipState, pos: Vec3, t: Jet): void {
    this.missiles.push({
      id: this.nextMissile, type: 1, owner: s.id, team: s.team, target: t.id, pos: { ...pos }, dir: v3(0, 1, 0), speed: 45, age: 0,
      decoy: null, lastSalvo: t.flareUntil > this.time ? t.flareSalvo : 0, lost: false, blind: 0, spec: SHIP_DEFENCE.missile,
    });
    this.nextMissile = (this.nextMissile % 65000) + 1; this.events.push({ t: 'shipLaunch', ship: s.id, target: t.id, pos: { ...pos } });
  }

  /** A launcher on the ground fires, up and toward the target. */
  launchFromGround(s: Pick<GroundSite, 'id' | 'team'>, pos: Vec3, t: Jet, spec: MissileSpec): void {
    const out = norm(sub(t.flight.pos, pos)), dir = norm(v3(out.x, Math.max(1.1, out.y), out.z));
    this.missiles.push({ id: this.nextMissile, type: 1, owner: s.id, team: s.team, target: t.id, pos: { ...pos }, dir, speed: 60, age: 0, decoy: null, lastSalvo: t.flareUntil > this.time ? t.flareSalvo : 0, lost: false, blind: 0, spec });
    this.nextMissile = (this.nextMissile % 65000) + 1; this.events.push({ t: 'shipLaunch', ship: s.id, target: t.id, pos: { ...pos } });
  }

  /** A missile site fires at a ship. */
  launchFromSite(owner: number, team: Team, pos: Vec3, ship: number, spec: MissileSpec): void {
    this.missiles.push({ id: this.nextMissile, type: 2, owner, team, target: ship, pos: { ...pos }, dir: v3(0, 1, 0), speed: 12, age: 0, decoy: null, lastSalvo: 0, lost: false, blind: 0, spec });
    this.nextMissile = (this.nextMissile % 65000) + 1; this.events.push({ t: 'siteLaunch', site: (owner - SITE_ID) >> 1, team, pos: { ...pos } });
  }

  private stepMissiles(): void {
    this.missiles = this.missiles.filter((m) => {
      const spec = m.spec ?? MISSILES[m.type], boost = spec.boost ?? 0; m.age += DT;
      if (spec.class === 'torpedo') return m.age <= spec.life && stepTorpedo(this, m, spec);
      if (m.age > spec.life) { this.events.push({ t: 'boom', kind: 'missile', pos: m.pos }); return false; }
      const burning = m.age < spec.burnTime;
      if (spec.class === 'bomb') { if (!m.lost) m.speed = clamp(m.speed + (-m.dir.y * 9.81 * 1.6 - 1.5) * DT, 120, spec.maxSpeed); }
      else m.speed = burning ? Math.min(spec.maxSpeed, m.speed + spec.accel * DT) : Math.max(260, m.speed - 95 * DT);

      const t = this.jets.get(m.target), ship = m.target >= SHIP_ID ? this.mark(m.target, m.pos) : null;
      if (!t?.alive && !ship) m.lost = true;
      if (t && !m.lost && !m.decoy) {
        const d = dist(t.flight.pos, m.pos);
        if (this.time < t.flareUntil && t.flareSalvo !== m.lastSalvo && d < FLARE.reach) {
          m.lastSalvo = t.flareSalvo;
          if (this.training || this.random() < spec.flareChance) m.decoy = addScaled({ ...t.flight.pos }, up(t.flight.rot), -25);
        }
        // Hills between the missile and its target break the lock, and so do clouds for a heat seeker.
        if ((this.tick + m.id) % 6 === 0) {
          const a = m.pos, b = t.flight.pos;
          m.blind = this.terrain.clear(a.x, a.y, a.z, b.x, b.y, b.z) && (m.type === 1 || this.weather.clear(a, b) > HIDDEN) ? 0 : m.blind + 0.1;
          if (m.blind > 0.5) m.lost = true;
        }
      }
      if (spec.class === 'bomb' && m.lost) fall(m, DT);
      if (m.decoy) { m.decoy.y -= 22 * DT; }
      if (!m.lost && m.age > (boost ? 0.45 : 0.25)) {
        const aim = m.decoy ?? (ship && spec.skim ? this.skimming(m, ship.pos, spec.skim) : ship && spec.arc ? overTheTop(m.pos, ship.pos, spec.arc) : ship?.pos) ?? leadPoint(m.pos, v3(), t!.flight.pos, scale(t!.flight.vel, 0.92), m.speed);
        const energy = burning || spec.class === 'bomb' ? 1 : clamp(m.speed / spec.maxSpeed, 0.35, 0.8);
        m.dir = turnToward(m.dir, norm(sub(aim, m.pos)), (m.age < boost + 0.6 && boost ? 2.6 : spec.turnRate * energy) * DT);
      }
      const from = { ...m.pos };
      addScaled(m.pos, m.dir, m.speed * DT);

      if (this.strike(from, m.pos, m.team, spec.shipDamage, m.owner, spec.key, spec.boom)) return false;
      if (this.terrain.skyline?.hits(m.pos) || this.terrain.inRock(m.pos)) { this.events.push({ t: 'boom', kind: spec.boom, pos: { ...m.pos } }); this.explode(m, spec); return false; }
      if (this.terrain.surface(m.pos.x, m.pos.z) > m.pos.y) {
        m.pos.y = this.terrain.surface(m.pos.x, m.pos.z); this.events.push({ t: 'boom', kind: this.terrain.height(m.pos.x, m.pos.z) < 0 ? 'splash' : spec.boom, pos: { ...m.pos } }); this.explode(m, spec); return false;
      }
      if (m.decoy && segmentDistance(m.decoy, from, m.pos).d < 25) {
        this.events.push({ t: 'boom', kind: 'missile', pos: { ...m.pos } }); return false;
      }
      if (spec.class === 'rocket') for (const foe of this.jets.values()) {
        if (!foe.alive || foe.team === m.team || segmentDistance(foe.flight.pos, add(from, scale(foe.flight.vel, DT)), m.pos).d > spec.fuse) continue;
        this.events.push({ t: 'boom', kind: spec.boom, pos: { ...m.pos } }); this.damage(foe, spec.damage, m.owner, spec.key); return false;
      }
      if (t && t.alive && !m.decoy) {
        // Judge the pass in the target's frame so a fast closing speed cannot skip over it.
        const tv = scale(t.flight.vel, DT);
        const hit = segmentDistance(t.flight.pos, add(from, tv), m.pos);
        if (hit.d < spec.fuse) {
          this.events.push({ t: 'boom', kind: 'missile', pos: { ...m.pos } });
          this.damage(t, spec.damage * (1 - 0.35 * (hit.d / spec.fuse)), m.owner, spec.key);
          return false;
        }
        const rel = sub(t.flight.pos, m.pos);
        if (m.age > 0.6 + boost * 1.5 && dot(rel, m.dir) < 0) m.lost = true;
      }
      return true;
    });
  }

  /** Where a sea-skimming missile steers: low over whatever is ahead, then at the ship itself. */
  private skimming(m: Missile, goal: Vec3, height: number): Vec3 {
    const x = goal.x - m.pos.x, z = goal.z - m.pos.z, d = Math.hypot(x, z); if (d < 650) return goal;
    // The steepest climb that anything ahead asks for. Cliffs are sheer, so it looks well ahead.
    const over = this.terrain.cover(m.pos.x, m.pos.z); let slope = (over + height - m.pos.y) / 220;
    for (let k = 40; k < Math.min(d, 1700); k += 35) { const top = this.terrain.cover(m.pos.x + (x / d) * k, m.pos.z + (z / d) * k); if (top > 1) slope = Math.max(slope, (top + height * 3 - m.pos.y) / Math.max(40, k - 130)); }
    return v3(m.pos.x + (x / d) * 300, m.pos.y + clamp(slope, -0.45, 1.8) * 300, m.pos.z + (z / d) * 300);
  }
  /** What an explosion on the ground or in the water does to the things around it. */
  private explode(m: Missile, spec: MissileSpec): void {
    if (!spec.blast || spec.class === 'torpedo') return; shootSoldiers(this, m.pos, spec.blast, m.owner, m.team, this.random); blastSites(this, m.pos, spec.blast, spec.groundDamage, m.owner, spec.key, m.team, spec.class); if (this.mode !== 'carriers') return;
    for (const s of this.ships) if (s.team !== m.team && s.sunkAt === null && shipHit(s, m.pos, m.pos, spec.blast)) this.damageShip(s, spec.shipDamage * 0.4, m.owner, spec.key, m.pos);
    for (const s of this.subs) if (s.team !== m.team && surfaced(s) && subHit(s, m.pos, m.pos, spec.blast)) damageSub(this, s, spec.shipDamage * 0.4, m.owner, spec.key, m.pos);
  }

  private stepBullets(): void {
    this.bullets = this.bullets.filter((b) => {
      b.age += DT; if (b.age > GUN.life) return false;
      const from = { ...b.pos };
      b.vel.y -= 9.81 * DT; addScaled(b.pos, b.vel, DT);
      if (this.strike(from, b.pos, b.team, GUN.shipDamage, b.owner, 'gun')) return false;
      if (b.pos.y < 0 || this.terrain.height(b.pos.x, b.pos.z) > b.pos.y || this.terrain.skyline?.hits(b.pos) || this.terrain.inRock(b.pos)) { if (this.sites.length) shootSoldiers(this, b.pos, 2.6, b.owner, b.team, this.random); return false; }
      for (const t of this.jets.values()) {
        if (!t.alive || t.team === b.team) continue;
        // Judge the hit against where the shooter saw the target.
        const seen = b.rewind > 0 ? t.history[Math.max(0, t.history.length - 1 - b.rewind)] ?? t.flight.pos : t.flight.pos;
        if (Math.abs(seen.x - b.pos.x) > 80 || Math.abs(seen.z - b.pos.z) > 80) continue;
        const near = JETS[t.type].hitPoints?.map(([x, z]) => segmentDistance(add(seen, rotate(t.flight.rot, v3(x, 0, z))), from, b.pos).d) ?? [segmentDistance(seen, from, b.pos).d];
        if (Math.min(...near) < GUN.radius + b.age * 2.5) {
          this.events.push({ t: 'boom', kind: 'bullet', pos: { ...t.flight.pos } });
          this.damage(t, b.damage, b.owner, 'gun'); return false;
        }
      }
      return true;
    });
  }

  /** Whether something fired by `team` runs into an enemy ship or ground target on this step. Sets off the hit if so. */
  private strike(from: Vec3, to: Vec3, team: Team, amount: number, by: number, weapon: WeaponName, boom: MissileSpec['boom'] = 'missile'): boolean {
    if (this.mode === 'ground') return strikeGround(this, from, to, team, by, weapon, boom);
    if (this.mode !== 'carriers' || Math.min(from.y, to.y) > 90) return false;
    for (const s of this.ships) {
      if (s.team === team || s.sunkAt !== null) continue;
      const at = shipHit(s, from, to, weapon === 'gun' ? 1 : 3); if (!at) continue;
      if (weapon !== 'gun') this.events.push({ t: 'boom', kind: boom, pos: at });
      this.damageShip(s, amount, by, weapon, at); return true;
    }
    for (const s of this.subs) {
      const at = s.team !== team && s.state !== 'sunk' && surfaced(s) ? subHit(s, from, to, weapon === 'gun' ? 1 : 3) : null; if (!at) continue;
      if (weapon !== 'gun') this.events.push({ t: 'boom', kind: boom, pos: at }); damageSub(this, s, amount, by, weapon, at); return true;
    }
    return false;
  }
  damage(t: Jet, amount: number, by: number, weapon: WeaponName): void {
    if (!t.alive || this.phase !== 'live' || this.time < t.protectUntil) return;
    if (by === BATTERY_ID) amount *= (RACE.damage / RACE.missile.damage) * t.spec.health;
    if (by < SHIP_ID && this.boards && !t.bot && t.spec.tiltrotor && t.flight.pos.y < BOARDING.skim.height) { const c = this.carrier(t.team ? 0 : 1); if (Math.hypot(c.x - t.flight.pos.x, c.z - t.flight.pos.z) < BOARDING.armour.range) amount *= BOARDING.armour.left; }
    t.health -= amount; if (this.training && !t.bot) t.health = Math.max(t.health, t.spec.health * 0.4);
    t.lastHitBy = by; t.lastHitAt = this.time;
    this.events.push({ t: 'hit', by, victim: t.id, damage: Math.round(amount), weapon });
    if (t.health <= 0) this.kill(t, weapon);
  }
  private crash(j: Jet, water: boolean, why?: Mishap): void {
    this.events.push({ t: 'boom', kind: water ? 'splash' : 'jet', pos: { ...j.flight.pos } });
    this.kill(j, 'ground', why);
  }
  /** A pilot is shot while on deck. Their aircraft stays behind. */
  fallOnFoot(j: Jet): void { j.lastHitBy = NO_TARGET; this.kill(j, 'rifle'); }
  private kill(j: Jet, weapon: WeaponName, why?: Mishap): void {
    j.alive = false; j.health = 0; j.firing = false; j.deaths++; j.respawnAt = j.bot?.cast ? Infinity : this.time + (this.race ? RACE.respawn : (takesSeat(j) ? undefined : isTransport(j) ? SITE.transport : JETS[j.type].respawn) ?? MATCH.respawn); this.race?.spoil(j.id);
    // Flying into the ground while being chased still counts for the chaser.
    const by = this.time - j.lastHitAt < 8 ? this.jets.get(j.lastHitBy) : undefined;
    if (this.phase === 'live' && !this.training) {
      const pilot = !JETS[j.type].uncrewed; // An aircraft without one costs its team nothing
      if (by && by.team !== j.team && pilot) by.kills++;
      const lead = by?.bot?.lead ?? NO_TARGET; if (by && lead !== NO_TARGET && by.team !== j.team && j.input.target === lead) this.events.push({ t: 'radio', from: by.id, to: lead, line: 'saved' });
      if (this.escort || this.siege || this.race || !pilot) { /* Points come from the bomber's run, the enemy carrier or ground targets, and a race has none */ } else if (by && by.team !== j.team) this.score[by.team] += j.spec.radarPlane ? RADAR_PLANE.points : 1;
      else this.score[j.team === 0 ? 1 : 0] += j.spec.radarPlane ? RADAR_PLANE.points : 1;
    }
    if (weapon !== 'ground' && weapon !== 'rifle') this.events.push({ t: 'boom', kind: 'jet', pos: { ...j.flight.pos } });
    this.events.push({ t: 'kill', killer: by?.id ?? (weapon !== 'ground' && j.lastHitBy >= SHIP_ID ? j.lastHitBy : NO_TARGET), victim: j.id, weapon, ...(why ? { why } : {}) });
    this.rosterDirty = true;
  }

  // --- Output ---------------------------------------------------------------
  takeEvents(): GameEvent[] { const e = this.events; this.events = []; this.counted = 0; return e; }
  snapshot(): Snapshot {
    return {
      tick: this.tick, timeLeft: this.timeLeft, phase: this.phase, score: [...this.score], ...(this.escort ? { escort: { ...this.escort } } : {}),
      ...(this.mode === 'carriers' ? { ships: this.ships.map((s) => ({ health: s.health / s.max, sunkFor: s.sunkAt === null ? -1 : this.time - s.sunkAt })) } : {}), ...(this.subs.length ? { subs: snapSubs(this) } : {}),
      ...(this.sites.length ? { sites: siteSnaps(this.sites) } : {}),
      ...(this.mode === 'ground' ? { ground: this.targets.map((s) => s.health / s.max) } : {}),
      ...(this.race ? { race: this.race.snapshot() } : {}), ...(this.mission ? { mission: this.mission.snapshot() } : {}), ...(this.boarding ? { boarding: this.boarding.snapshot(this) } : {}),
      jets: [...this.jets.values()].map((j) => ({
        id: j.id, alive: j.alive, pos: { ...j.flight.pos }, vel: { ...j.flight.vel }, rot: { ...j.flight.rot }, engine: j.flight.engine, g: j.flight.g,
        health: clamp(j.health / j.spec.health, 0, 1), firing: j.firing, protected: this.time < j.protectUntil,
        mode: j.flight.mode, gear: j.flight.gear, hook: j.flight.hook, wire: j.flight.wire, vtol: j.flight.vtol, stealth: this.stealthOf(j), ...(j.rotor || j.belly ? { turret: { ...(j.rotor ?? j.belly)!.turret } } : {}), ...(j.boom > 0 ? { fuelling: true } : {}), ...(j.sonar > 0.4 ? { dipping: true } : {}),
      })),
      missiles: this.missiles.map((m) => ({ id: m.id, type: m.type, owner: m.owner, target: m.decoy || m.lost ? NO_TARGET : m.target, pos: { ...m.pos }, dir: { ...m.dir } })),
    };
  }
  selfState(j: Jet, ack: number): SelfState {
    return {
      id: j.id, ack, flight: j.flight, alive: j.alive, ammo: [...j.ammo], reload: [...j.reload], flares: j.flares, flareReload: j.flareReload,
      gunHeat: j.gunHeat, jammed: j.jammed, lockTarget: j.lockTarget, lock: j.lock, hunted: j.alive && [...this.jets.values()].some((o) => o.alive && o.team !== j.team && o.lockTarget === j.id && o.lock > 0.35 && o.ammo[o.lockWeapon] > 0),
      respawnIn: j.alive ? 0 : Math.max(0, j.respawnAt - this.time), outFor: j.outFor, repairing: this.service(j) !== null, boom: j.boom, streak: Math.floor(j.streak), calls: [...j.calls], troops: j.troops,
    };
  }
  roster(): RosterEntry[] {
    return [...this.jets.values()].map((j) => ({ id: j.id, name: j.name, team: j.team, type: j.type, loadout: [...j.loadout], bot: !!j.bot, kills: j.kills, deaths: j.deaths, razed: j.razed, ...(j.bot?.ace ? { ace: j.bot.ace } : {}), ...(j.bot && j.bot.lead !== NO_TARGET ? { wing: j.bot.lead } : {}), ...(j.owner === undefined ? {} : { owner: j.owner }), ...(j.fit.paint ? { paint: j.fit.paint } : {}), ...(Object.keys(j.fit.upgrades).length ? { upgrades: j.fit.upgrades } : {}) }));
  }
}
