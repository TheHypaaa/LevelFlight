/** Per-jet tuning. Every number a designer would want to change lives here. */
export type JetId = 'falcon' | 'eagle' | 'flanker' | 'raptor' | 'felon' | 'lightning' | 'widow' | 'shenyang' | 'hornet' | 'harrier' | 'typhoon' | 'rafale' | 'rafalec' | 'gripen' | 'b21' | 'osprey' | SupportId;
/** Aircraft that a match adds beside the pilots. They take no seat, and nobody can pick one. */
export type SupportId = 'raider' | 'fury' | 'hunter' | 'shahed' | 'pegasus' | 'sentry' | HeliId;
export type HeliId = 'apache' | 'alligator' | 'comanche';
/** The jets a pilot can fly, the big bomber included. */
export type PilotJet = Exclude<JetId, SupportId>;

export interface JetSpec {
  id: JetId;
  name: string;
  role: string;
  /** 1 G stall speed at sea level, m/s. Turning ability comes from this and maxG. */
  stallSpeed: number;
  maxG: number;
  /** Angle of attack where lift peaks, degrees. */
  aoaMax: number;
  /** Acceleration from full dry thrust and full afterburner, m/s². */
  dryThrust: number;
  burnerThrust: number;
  /** Level top speed at sea level with afterburner, m/s. */
  topSpeed: number;
  /** Speed lost to hard turning. Higher bleeds more. */
  inducedDrag: number;
  /** Peak roll rate, degrees per second. */
  rollRate: number;
  /** How much tighter than other jets its wings let it turn at the same G, see `agility.ts`. 1 if left out. */
  turning?: number;
  health: number;
  /** Flares before any extra ones from the loadout. Weapons are in `loadouts.ts`. */
  flares: number;
  /** 0..1, how much of radar's reach the jet takes away. See `sensing.ts`. */
  stealth: number;
  /** How much further than usual its own radar finds and locks jets. 1 if left out. */
  radarPower?: number;
  /** Sees every enemy that anyone on its team sees, not only what it and its CCAs find. See `linked` in `drones.ts`. */
  datalink?: boolean;
  /** Half angle in degrees in which its heat seekers can lock, if wider than the missile's own. */
  heatCone?: number;
  /** Has turning engine nozzles: how far past its usual angle of attack they can swing the nose, in degrees. See `vectoring.ts`. */
  vectoring?: number;
  /** Those nozzles turn sideways as well ("3D"), so they help in yaw too. Others only turn up and down ("2D"), which helps in pitch and roll. */
  yawNozzles?: boolean;
  /** Can hover, take off and land vertically. Such a jet has no tail hook. */
  hovers?: boolean;
  /** Hovers on four nozzles on its sides that turn down, without a lift fan or doors that have to open first. */
  sideNozzles?: boolean;
  /** A large aircraft for pilots: no afterburner, no tail hook, starts and lands on runways only, and lets bombs go one after another while the button is held. */
  heavy?: boolean;
  /** Hovers on two big rotors at its wing tips, which tilt forward to pull it along on its wings. No afterburner, no tail hook and no catapult, and a gun under the belly that aims itself. */
  tiltrotor?: boolean;
  /** How it stands on its wheels, if not like a fighter: from its middle down to the bottom of the main wheels in metres, and how far its nose points up, in degrees. */
  stance?: { height: number; pitch: number };
  /** Flown by the match itself along a fixed path, never by a pilot. */
  bomber?: boolean;
  /** Flown by the match itself on a long oval, to refuel jets, see `tanker.ts`. */
  tanker?: boolean;
  /** Flown by the match itself on an oval of its own. Its whole team sees what its radar finds, see `radarplane.ts`. */
  radarPlane?: boolean;
  /** Flies on rotors: by the match itself beside the pilots, see `helicopters.ts`, or by a pilot, see `rotorcraft.ts`. */
  helicopter?: boolean;
  /** Has nobody on board, see `drones.ts`: a jet that fights beside a pilot, or a slow one that blows up on its target. */
  uncrewed?: 'cca' | 'drone';
  /** Seconds of full afterburner in a full reserve, and to fill an empty one, if not those of `BOOST` in `fuel.ts`. */
  boost?: { burn: number; refill: number };
  /** Has no gun. */
  noGun?: boolean;
  /** How many of each weapon an aircraft without a loadout carries, by weapon number. Pilots choose theirs in `loadouts.ts`. */
  arms?: number[];
  /** Seconds until the next one after a loss, if not the usual wait. */
  respawn?: number;
  /** Middles of the 8 m balls that gunfire can hit, in metres from the centre: x right, z forward. Without it there is one, at the centre. */
  hitPoints?: [number, number][];
}

/** Along the B-21's wing. */
const WING: [number, number][] = [[0, 1], [7, 0], [-7, 0], [14, -3], [-14, -3], [19, -6], [-19, -6]];

export const JETS: Record<JetId, JetSpec> = {
  falcon: {
    id: 'falcon', name: 'F-16 Falcon', role: 'Dogfighter. Quickest to roll, hard to pin down, plenty of flares.',
    stallSpeed: 65, maxG: 9.6, aoaMax: 25, dryThrust: 13.5, burnerThrust: 25, topSpeed: 425, inducedDrag: 108,
    rollRate: 280, health: 112, flares: 6, stealth: 0,
  },
  eagle: {
    id: 'eagle', name: 'F-15 Eagle', role: 'Interceptor. Fastest, with the most missiles and a radar that finds stealth jets sooner. Wide turns.', radarPower: 1.4,
    stallSpeed: 68, maxG: 9.2, aoaMax: 26, dryThrust: 15, burnerThrust: 29, topSpeed: 460, inducedDrag: 116,
    turning: 0.87, rollRate: 220, health: 126, flares: 4, stealth: 0,
  },
  flanker: {
    id: 'flanker', name: 'Su-35 Flanker', role: 'Brawler. Points its nose anywhere with thrust vectoring and locks heat seekers far off to the side, but bleeds speed.', heatCone: 38, vectoring: 27, yawNozzles: true,
    stallSpeed: 64, maxG: 8.6, aoaMax: 32, dryThrust: 13.5, burnerThrust: 25, topSpeed: 420, inducedDrag: 150,
    rollRate: 230, health: 98, flares: 4, stealth: 0,
  },
  raptor: {
    id: 'raptor', name: 'F-22 Raptor', role: 'Stealth. Radar only finds it up close, and thrust vectoring swings its nose round when slow. Carries fewer missiles.', vectoring: 28,
    stallSpeed: 68, maxG: 8.6, aoaMax: 30, dryThrust: 16, burnerThrust: 25, topSpeed: 440, inducedDrag: 124,
    turning: 1.04, rollRate: 240, health: 88, flares: 3, stealth: 0.74,
  },
  felon: {
    id: 'felon', name: 'Su-57 Felon', role: 'Stealthy brawler. Halves the reach of radar and points its nose anywhere with thrust vectoring, but bleeds speed.', vectoring: 26, yawNozzles: true,
    stallSpeed: 66, maxG: 8.6, aoaMax: 34, dryThrust: 15, burnerThrust: 25, topSpeed: 435, inducedDrag: 138,
    turning: 1.03, rollRate: 235, health: 92, flares: 3, stealth: 0.5,
  },
  lightning: {
    id: 'lightning', name: 'F-35B Lightning', role: 'Stealth. Hides well from radar, hovers and lands vertically, but is no dogfighter.', hovers: true,
    stallSpeed: 68, maxG: 8.2, aoaMax: 28, dryThrust: 13.7, burnerThrust: 26, topSpeed: 410, inducedDrag: 126,
    rollRate: 225, health: 98, flares: 4, stealth: 0.7,
  },
  widow: {
    id: 'widow', name: 'YF-23 Black Widow', role: 'Stealth. Very hard to find and the quickest of the stealth jets, but its nozzles do not turn.',
    stallSpeed: 67, maxG: 9, aoaMax: 29, dryThrust: 16.5, burnerThrust: 27, topSpeed: 452, inducedDrag: 110,
    rollRate: 230, health: 104, flares: 3, stealth: 0.8,
  },
  shenyang: {
    id: 'shenyang', name: 'J-50 Shenyang', role: 'Sixth generation. Sees every enemy its whole team sees and is the hardest jet to find, but rolls slowly and takes little damage.', vectoring: 27, datalink: true,
    stallSpeed: 67, maxG: 8.4, aoaMax: 30, dryThrust: 15.2, burnerThrust: 24.5, topSpeed: 432, inducedDrag: 136,
    turning: 0.96, rollRate: 210, health: 84, flares: 3, stealth: 0.82,
  },
  hornet: {
    id: 'hornet', name: 'F/A-18F Super Hornet', role: 'Carrier strike fighter. Hangs weapons on more stations than any other jet and keeps its nose up when slow, but it is one of the slowest.',
    stallSpeed: 63, maxG: 9, aoaMax: 34, dryThrust: 13.4, burnerThrust: 24.5, topSpeed: 408, inducedDrag: 128,
    rollRate: 225, health: 104, flares: 5, stealth: 0,
  },
  harrier: {
    id: 'harrier', name: 'AV-8B Harrier', role: 'Jump jet. Hovers and lands vertically on four turning nozzles and hardly feels heavy weapons, but is the slowest jet and easy to find.', hovers: true, sideNozzles: true,
    stallSpeed: 62, maxG: 8.75, aoaMax: 27, dryThrust: 14, burnerThrust: 25, topSpeed: 392, inducedDrag: 118,
    rollRate: 235, health: 108, flares: 6, stealth: 0,
  },
  typhoon: {
    id: 'typhoon', name: 'Eurofighter Typhoon', role: 'All-rounder. Strongest engines without the afterburner, so it gets lost speed back soonest, but no thrust vectoring and nothing to hide it.',
    stallSpeed: 63.5, maxG: 9.5, aoaMax: 29, dryThrust: 17.2, burnerThrust: 27.5, topSpeed: 442, inducedDrag: 112,
    turning: 1.05, rollRate: 250, health: 114, flares: 5, stealth: 0,
  },
  rafale: {
    id: 'rafale', name: 'Dassault Rafale B', role: 'Omnirole. Hangs weapons on many stations, hardly feels them, and rolls and points its nose quickly, but its engines are small and nothing hides it.',
    stallSpeed: 61.5, maxG: 9.3, aoaMax: 32, dryThrust: 15, burnerThrust: 25.8, topSpeed: 424, inducedDrag: 113,
    turning: 1.03, rollRate: 265, health: 108, flares: 6, stealth: 0,
  },
  rafalec: {
    id: 'rafalec', name: 'Dassault Rafale C', role: 'The single-seater. Lighter than the two-seat B, so it gathers speed and rolls quicker with the same weapons, but it carries fewer flares and takes fewer hits.',
    stallSpeed: 61.5, maxG: 9.4, aoaMax: 32, dryThrust: 15.6, burnerThrust: 26.6, topSpeed: 432, inducedDrag: 113,
    turning: 1.03, rollRate: 275, health: 105, flares: 5, stealth: 0,
  },
  gripen: {
    id: 'gripen', name: 'Saab JAS 39E Gripen', role: 'Small and light. Carries the most flares and keeps its speed well in a turn, but its single engine is modest and it takes fewer hits than the other Europeans.',
    stallSpeed: 61.5, maxG: 9.3, aoaMax: 32, dryThrust: 14.2, burnerThrust: 24.8, topSpeed: 420, inducedDrag: 108,
    turning: 1.03, rollRate: 275, health: 102, flares: 7, stealth: 0,
  },
  b21: {
    id: 'b21', name: 'B-21 Raider', role: 'Stealth bomber. The hardest to find and carries eight bombs, which fall one after another while you hold the button. Slow, turns wide, has no gun and needs a runway.', heavy: true, noGun: true, hitPoints: WING, stance: { height: 2.74, pitch: 1.9 },
    stallSpeed: 62, maxG: 4, aoaMax: 14, dryThrust: 10, burnerThrust: 10, topSpeed: 300, inducedDrag: 90,
    turning: 0.85, rollRate: 80, health: 240, flares: 8, stealth: 0.87,
  },
  osprey: {
    id: 'osprey', name: 'V-22 Osprey', role: 'Tiltrotor. Lifts off and lands on the spot like a helicopter, then tilts its rotors forward and flies twice as fast as one. Takes many hits and carries plenty of flares, and a gun under its belly aims itself, but jets are far quicker.', hovers: true, tiltrotor: true,
    hitPoints: [[0, 3], [0, -4], [6.8, 0.5], [-6.8, 0.5]],
    stallSpeed: 46, maxG: 4, aoaMax: 16, dryThrust: 9.5, burnerThrust: 9.5, topSpeed: 172, inducedDrag: 80,
    rollRate: 85, health: 210, flares: 9, stealth: 0,
  },
  raider: {
    id: 'raider', name: 'B-21 Raider', role: 'Stealth bomber. Flies itself, and needs an escort.', bomber: true, hitPoints: WING,
    stallSpeed: 60, maxG: 2, aoaMax: 12, dryThrust: 8, burnerThrust: 8, topSpeed: 280, inducedDrag: 100,
    rollRate: 30, health: 420, flares: 5, stealth: 0.45,
  },
  fury: {
    id: 'fury', name: 'YFQ-44A Fury', role: 'CCA. Small and quick, and fights beside an American or European jet.', uncrewed: 'cca', noGun: true, arms: [2, 2], respawn: 6,
    stallSpeed: 63, maxG: 9, aoaMax: 26, dryThrust: 15, burnerThrust: 27, topSpeed: 440, inducedDrag: 112,
    rollRate: 260, health: 55, flares: 2, stealth: 0.45,
  },
  hunter: {
    id: 'hunter', name: 'S-70 Okhotnik', role: 'CCA. A flying wing that is hard to find, and fights beside a Russian or Chinese jet.', uncrewed: 'cca', noGun: true, arms: [2, 2], respawn: 6,
    stallSpeed: 61, maxG: 8.2, aoaMax: 24, dryThrust: 14.5, burnerThrust: 26, topSpeed: 425, inducedDrag: 112,
    rollRate: 210, health: 66, flares: 2, stealth: 0.6,
  },
  shahed: {
    id: 'shahed', name: 'Kamikaze drone', role: 'Flies into its target and explodes.', uncrewed: 'drone', noGun: true,
    stallSpeed: 30, maxG: 3, aoaMax: 14, dryThrust: 4, burnerThrust: 4, topSpeed: 150, inducedDrag: 60,
    rollRate: 60, health: 20, flares: 0, stealth: 0.35,
  },
  pegasus: {
    id: 'pegasus', name: 'KC-46 Pegasus', role: 'Tanker. Fly close below its tail to refuel.', tanker: true, noGun: true, respawn: 60, hitPoints: [[0, 18], [0, 9], [0, 0], [0, -9], [0, -18], [8, 2], [-8, 2], [16, -5], [-16, -5]],
    stallSpeed: 60, maxG: 2, aoaMax: 12, dryThrust: 6, burnerThrust: 6, topSpeed: 260, inducedDrag: 100,
    rollRate: 20, health: 340, flares: 5, stealth: 0,
  },
  sentry: {
    id: 'sentry', name: 'E-3 Sentry', role: 'Radar plane. Its whole team sees every enemy that its radar finds.', radarPlane: true, radarPower: 2, noGun: true, respawn: 75, hitPoints: [[0, 17], [0, 9], [0, 1], [0, -7], [0, -15], [7, 1], [-7, 1], [15, -5], [-15, -5]],
    stallSpeed: 60, maxG: 2, aoaMax: 12, dryThrust: 6, burnerThrust: 6, topSpeed: 260, inducedDrag: 100,
    rollRate: 20, health: 360, flares: 6, stealth: 0,
  },
  // How the helicopters fly and what their guns can reach is in `helicopters.ts`. The wing numbers here are unused.
  apache: {
    id: 'apache', name: 'AH-64 Apache', role: 'Attack helicopter. Rolls and dips its nose quickly, and its gun swings furthest to the sides.', helicopter: true, respawn: 25, arms: [2, 0, 0, 6, 0, 3, 2],
    stallSpeed: 0, maxG: 3, aoaMax: 10, dryThrust: 8, burnerThrust: 8, topSpeed: 82, inducedDrag: 0,
    rollRate: 90, health: 150, flares: 6, stealth: 0.35,
  },
  alligator: {
    id: 'alligator', name: 'Ka-52 Alligator', role: 'Attack helicopter. Two rotors on one mast spin it on the spot much faster, and its gun hits harder but swings less far.', helicopter: true, respawn: 25, arms: [2, 0, 0, 6, 0, 3, 2],
    stallSpeed: 0, maxG: 3, aoaMax: 10, dryThrust: 8, burnerThrust: 8, topSpeed: 84, inducedDrag: 0,
    rollRate: 90, health: 160, flares: 6, stealth: 0.35,
  },
  comanche: {
    id: 'comanche', name: 'RAH-66 Comanche', role: 'Stealth helicopter. The quickest and nimblest of the three, and radar only finds it up close. Its weapons ride inside, so it carries the fewest, and its gun folds away when idle.', helicopter: true, respawn: 25, arms: [2, 0, 0, 4, 0, 2, 2],
    stallSpeed: 0, maxG: 3.5, aoaMax: 10, dryThrust: 8, burnerThrust: 8, topSpeed: 90, inducedDrag: 0,
    rollRate: 100, health: 150, flares: 6, stealth: 0.72,
  },
};
/** The fighters: what the computer's pilots fly, and what fits every mode. */
export const JET_IDS = (Object.keys(JETS) as JetId[]).filter(isFighter);
/** Whether a pilot's aircraft is large and slow: no afterburner, no tail hook, no catapult, and wings that can touch things. */
export const isLarge = (s: Pick<JetSpec, 'heavy' | 'tiltrotor'>): boolean => !!(s.heavy || s.tiltrotor);
/** The large aircraft a pilot can fly. The computer never picks one. */
export const HEAVY_IDS = (Object.keys(JETS) as JetId[]).filter((id): id is PilotJet => isCrewed(id) && !isFighter(id));
/** Whether people can fly this and it takes one of a team's seats. */
export function isCrewed(id: JetId): id is PilotJet { return !JETS[id].bomber && !JETS[id].helicopter && !JETS[id].tanker && !JETS[id].radarPlane && !JETS[id].uncrewed; }
/** Whether this is a fighter, which fits every mode. */
export function isFighter(id: JetId): id is PilotJet { return isCrewed(id) && !JETS[id].heavy && !JETS[id].tiltrotor; }
/** The helicopters. Pilots can pick one in the modes that have them, and the match adds its own beside the pilots. */
export const HELI_IDS = (Object.keys(JETS) as JetId[]).filter((id): id is HeliId => !!JETS[id].helicopter);
/** Everything a pilot can pick, in one mode or another. */
export const FLYABLE: JetId[] = [...JET_IDS, ...HEAVY_IDS, ...HELI_IDS];
/** Whether a pilot can fly this in a mode. A race and an escort are over before a helicopter gets anywhere, and are no place for a bomber or a tiltrotor either. */
export const canFly = (id: JetId, mode: string): boolean => isFighter(id) || ((!!JETS[id].helicopter || HEAVY_IDS.includes(id as PilotJet)) && (mode === 'dogfight' || mode === 'carriers' || mode === 'ground'));
/** The same aircraft, or a fighter where helicopters and bombers don't fit. */
export const winged = (id: JetId): PilotJet => (isFighter(id) ? id : 'raptor');
/** Ids below this belong to the pilots, the computer's included. What a match adds beside them comes after. */
export const SEAT_IDS = 40;
/** Whether an aircraft in a match has one of its team's seats. */
export const takesSeat = (r: { id: number; type: JetId }): boolean => r.id < SEAT_IDS && (isCrewed(r.type) || !!JETS[r.type].helicopter);
