/** Per-jet tuning. Every number a designer would want to change lives here. */
export type JetId = 'falcon' | 'eagle' | 'flanker' | 'raptor' | 'felon' | 'lightning' | 'raider';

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
  health: number;
  heatMissiles: number;
  radarMissiles: number;
  flares: number;
  /** 0..1, how much of radar's reach the jet takes away. See `sensing.ts`. */
  stealth: number;
  /** Can hover, take off and land vertically. Such a jet has no tail hook. */
  hovers?: boolean;
  /** Flown by the match itself along a fixed path, never by a pilot. */
  bomber?: boolean;
  /** Middles of the 8 m balls that gunfire can hit, in metres from the centre: x right, z forward. Without it there is one, at the centre. */
  hitPoints?: [number, number][];
}

export const JETS: Record<JetId, JetSpec> = {
  falcon: {
    id: 'falcon', name: 'F-16 Falcon', role: 'Dogfighter. Quick to roll, light and forgiving.',
    stallSpeed: 66, maxG: 9.5, aoaMax: 24, dryThrust: 13.5, burnerThrust: 24, topSpeed: 410, inducedDrag: 118,
    rollRate: 270, health: 95, heatMissiles: 4, radarMissiles: 2, flares: 4, stealth: 0,
  },
  eagle: {
    id: 'eagle', name: 'F-15 Eagle', role: 'Interceptor. Fastest climb, most missiles, wide turns.',
    stallSpeed: 73, maxG: 9, aoaMax: 23, dryThrust: 15, burnerThrust: 28, topSpeed: 450, inducedDrag: 128,
    rollRate: 220, health: 110, heatMissiles: 4, radarMissiles: 4, flares: 4, stealth: 0,
  },
  flanker: {
    id: 'flanker', name: 'Su-27 Flanker', role: 'Brawler. Points its nose anywhere, but bleeds speed.',
    stallSpeed: 64, maxG: 9, aoaMax: 32, dryThrust: 13.5, burnerThrust: 25, topSpeed: 420, inducedDrag: 142,
    rollRate: 230, health: 110, heatMissiles: 4, radarMissiles: 3, flares: 4, stealth: 0,
  },
  raptor: {
    id: 'raptor', name: 'F-22 Raptor', role: 'Stealth. Radar only finds it up close. Fires first, but carries fewer missiles.',
    stallSpeed: 66, maxG: 9.5, aoaMax: 30, dryThrust: 16, burnerThrust: 27, topSpeed: 440, inducedDrag: 124,
    rollRate: 240, health: 90, heatMissiles: 2, radarMissiles: 3, flares: 3, stealth: 0.7,
  },
  felon: {
    id: 'felon', name: 'Su-57 Felon', role: 'Stealthy brawler. Turns tight and halves the reach of radar, but bleeds speed.',
    stallSpeed: 65, maxG: 9.2, aoaMax: 34, dryThrust: 15, burnerThrust: 26.5, topSpeed: 435, inducedDrag: 138,
    rollRate: 235, health: 95, heatMissiles: 2, radarMissiles: 4, flares: 3, stealth: 0.5,
  },
  lightning: {
    id: 'lightning', name: 'F-35B Lightning', role: 'Stealth. Hides well from radar, hovers and lands vertically, but is no dogfighter.', hovers: true,
    stallSpeed: 69, maxG: 8, aoaMax: 28, dryThrust: 13, burnerThrust: 23.5, topSpeed: 395, inducedDrag: 126,
    rollRate: 225, health: 100, heatMissiles: 2, radarMissiles: 4, flares: 4, stealth: 0.6,
  },
  raider: {
    id: 'raider', name: 'B-21 Raider', role: 'Stealth bomber. Flies itself, and needs an escort.', bomber: true, hitPoints: [[0, 1], [7, 0], [-7, 0], [14, -3], [-14, -3], [19, -6], [-19, -6]],
    stallSpeed: 60, maxG: 2, aoaMax: 12, dryThrust: 8, burnerThrust: 8, topSpeed: 280, inducedDrag: 100,
    rollRate: 30, health: 420, heatMissiles: 0, radarMissiles: 0, flares: 5, stealth: 0.45,
  },
};
/** The jets a pilot can fly. */
export const JET_IDS = (Object.keys(JETS) as JetId[]).filter((id) => !JETS[id].bomber);
