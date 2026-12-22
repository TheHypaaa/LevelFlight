/** Per-jet tuning. Every number a designer would want to change lives here. */
export type JetId = 'falcon' | 'eagle' | 'flanker' | 'raptor';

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
  /** 0..1, how much harder the jet is to lock with radar missiles. */
  stealth: number;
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
    id: 'raptor', name: 'F-22 Raptor', role: 'Stealth. Hard to lock with radar, carries fewer missiles.',
    stallSpeed: 66, maxG: 9.5, aoaMax: 30, dryThrust: 16, burnerThrust: 27, topSpeed: 440, inducedDrag: 124,
    rollRate: 240, health: 90, heatMissiles: 2, radarMissiles: 3, flares: 3, stealth: 0.55,
  },
};
export const JET_IDS = Object.keys(JETS) as JetId[];
