/** Weapon numbers. Distances in metres, times in seconds, angles in degrees. */
export type MissileType = 0 | 1;
export interface MissileSpec {
  name: string; short: string;
  lockCone: number; lockRange: number; lockTime: number;
  maxSpeed: number; accel: number; burnTime: number; life: number;
  /** Turn rate while the motor burns, rad/s. */
  turnRate: number;
  damage: number; fuse: number;
  /** Damage to a ship. */
  shipDamage: number;
  /** Chance that a well-timed flare release fools it. */
  flareChance: number;
  reload: number;
  /** Seconds of straight climb and sharp tipping over after a vertical launch from a ship. */
  boost?: number;
}
export const MISSILES: Record<MissileType, MissileSpec> = {
  0: { name: 'Heat seeker', short: 'Heat', lockCone: 24, lockRange: 2900, lockTime: 0.9, maxSpeed: 760, accel: 420, burnTime: 3.2, life: 7, turnRate: 0.95, damage: 58, shipDamage: 45, fuse: 14, flareChance: 0.88, reload: 10 },
  1: { name: 'Radar missile', short: 'Radar', lockCone: 32, lockRange: 6200, lockTime: 1.9, maxSpeed: 930, accel: 380, burnTime: 5.5, life: 11, turnRate: 0.62, damage: 66, shipDamage: 130, fuse: 16, flareChance: 0.35, reload: 16 },
};
export const GUN = {
  speed: 1150, interval: 3 /* ticks */, life: 1.35, damage: 5.5, shipDamage: 2, radius: 8, spread: 0.0035,
  heatPerShot: 0.0145, cool: 0.34, resume: 0.35,
};
export const FLARE = { window: 1.1, reach: 1900, reload: 11, cooldown: 0.8 };
export const MATCH = { length: 360, scoreLimit: 25, endPause: 14, respawn: 4, protect: 4.5, outLimit: 12, teamSize: 5 };
