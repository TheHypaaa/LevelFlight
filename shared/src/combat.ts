/** Weapon numbers. Distances in metres, times in seconds, angles in degrees. */

/** What a jet can carry to fire, in the order used everywhere: `ammo[w]`, `reload[w]`, `caps[w]` and `MISSILES[w]`. */
export const HEAT = 0, RADAR = 1, ANTISHIP = 2, AGM = 3, BOMB = 4, ROCKETS = 5, TORPEDO = 6;
export type MissileType = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEAPONS: MissileType[] = [HEAT, RADAR, ANTISHIP, AGM, BOMB, ROCKETS, TORPEDO];
export type WeaponKey = 'heat' | 'radar' | 'antiship' | 'agm' | 'bomb' | 'rockets' | 'torpedo';
/** `sub` is a submarine under water. On the surface it counts as a ship. */
export type TargetKind = 'air' | 'ship' | 'ground' | 'sub';
export interface MissileSpec {
  /** How events, kill messages and loadouts name it. */
  key: WeaponKey;
  /** Missiles have a motor and home in. Bombs fall, and steer to the target if there is one. Rockets fly straight and need no lock. Torpedoes fall into the water and swim, see `submarines.ts`. */
  class: 'missile' | 'bomb' | 'rocket' | 'torpedo';
  name: string; short: string; /** For cockpit displays. */ code: string;
  /** What it can lock on to. */
  targets: TargetKind[];
  lockCone: number; lockRange: number; lockTime: number;
  maxSpeed: number; accel: number; burnTime: number; life: number;
  /** Turn rate while the motor burns, rad/s. */
  turnRate: number;
  damage: number; fuse: number;
  /** Damage to a ship, and to something on the ground. */
  shipDamage: number; groundDamage: number;
  /** Things on the ground and ships this near the explosion are hurt too. 0 for none. */
  blast: number;
  /** What the explosion looks like. */
  boom: 'missile' | 'bomb' | 'rocket';
  /** Chance that a well-timed flare release fools it. */
  flareChance: number;
  reload: number;
  /** Seconds of straight climb and sharp tipping over after a vertical launch from a ship. */
  boost?: number;
  /** Flies this high above the waves and hills until it is close. It finds its own way, so hills do not stop the lock. */
  skim?: number;
  /** Climbs to this many metres, crosses at that height and dives on the ship. */
  arc?: number;
  /** Metres forward for each metre down that a bomb always manages. A fast jet throws it further, see `bombReach`. */
  glide?: number;
  /** Rockets fired by one pull of the trigger, and seconds between them. One salvo is one unit of ammunition. */
  salvo?: number; interval?: number;
}
export const MISSILES: Record<MissileType, MissileSpec> = {
  0: { key: 'heat', class: 'missile', name: 'Heat seeker', short: 'Heat', code: 'HEAT', targets: ['air', 'ship'], lockCone: 24, lockRange: 2900, lockTime: 0.9, maxSpeed: 760, accel: 420, burnTime: 3.2, life: 7, turnRate: 0.95, damage: 58, shipDamage: 35, groundDamage: 30, blast: 0, boom: 'missile', fuse: 14, flareChance: 0.88, reload: 10 },
  1: { key: 'radar', class: 'missile', name: 'Radar missile', short: 'Radar', code: 'RDR', targets: ['air', 'ship'], lockCone: 32, lockRange: 6200, lockTime: 1.9, maxSpeed: 930, accel: 380, burnTime: 5.5, life: 11, turnRate: 0.62, damage: 66, shipDamage: 70, groundDamage: 40, blast: 0, boom: 'missile', fuse: 16, flareChance: 0.35, reload: 16 },
  2: { key: 'antiship', class: 'missile', name: 'Anti-ship missile', short: 'Anti-ship', code: 'ASM', targets: ['ship'], lockCone: 30, lockRange: 7500, lockTime: 2.6, maxSpeed: 340, accel: 130, burnTime: 40, life: 40, turnRate: 0.75, damage: 90, shipDamage: 340, groundDamage: 200, blast: 20, boom: 'bomb', fuse: 10, flareChance: 0, reload: 45, skim: 14 },
  3: { key: 'agm', class: 'missile', name: 'Ground-attack missile', short: 'Ground', code: 'AGM', targets: ['ground', 'ship'], lockCone: 26, lockRange: 4600, lockTime: 1.3, maxSpeed: 520, accel: 300, burnTime: 5, life: 13, turnRate: 0.8, damage: 60, shipDamage: 150, groundDamage: 140, blast: 14, boom: 'missile', fuse: 10, flareChance: 0, reload: 20 },
  4: { key: 'bomb', class: 'bomb', name: 'Guided bomb', short: 'Bomb', code: 'GBU', targets: ['ground', 'ship'], lockCone: 50, lockRange: 4200, lockTime: 1.1, maxSpeed: 360, accel: 0, burnTime: 0, life: 30, turnRate: 0.9, damage: 120, shipDamage: 280, groundDamage: 260, blast: 38, boom: 'bomb', fuse: 8, flareChance: 0, reload: 26, glide: 3.5 },
  5: { key: 'rockets', class: 'rocket', name: 'Rockets', short: 'Rockets', code: 'RKT', targets: ['ground', 'ship', 'air'], lockCone: 0, lockRange: 2000, lockTime: 0, maxSpeed: 780, accel: 900, burnTime: 1, life: 3, turnRate: 0, damage: 24, shipDamage: 24, groundDamage: 30, blast: 10, boom: 'rocket', fuse: 7, flareChance: 0, reload: 13, salvo: 4, interval: 0.09 },
  6: { key: 'torpedo', class: 'torpedo', name: 'Torpedo', short: 'Torpedo', code: 'TORP', targets: ['sub', 'ship'], lockCone: 75, lockRange: 1700, lockTime: 1, maxSpeed: 40, accel: 14, burnTime: 55, life: 55, turnRate: 0.55, damage: 0, shipDamage: 135, groundDamage: 0, blast: 0, boom: 'bomb', fuse: 7, flareChance: 0, reload: 24 },
};
export const GUN = {
  speed: 1150, interval: 3 /* ticks */, life: 1.35, damage: 5.5, shipDamage: 2, radius: 8, spread: 0.0035,
  heatPerShot: 0.0145, cool: 0.34, resume: 0.35,
};
export const FLARE = { window: 1.1, reach: 1900, reload: 11, cooldown: 0.8 };
export const MATCH = { length: 360, scoreLimit: 25, endPause: 14, respawn: 4, protect: 4.5, outLimit: 12, teamSize: 5 };
