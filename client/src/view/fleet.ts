/** Every ship at sea, for building them and for the foam around them. The bow points along the heading. */
import { CARRIERS, CARRIER_LENGTH, ESCORT_OFFSETS, type Team, perMap } from '@levelflight/shared';

export interface Ship { kind: 'carrier' | 'escort'; team: Team; x: number; z: number; heading: number; length: number; beam: number }
export let SHIPS: Ship[];
perMap(() => CARRIERS.flatMap((c) => {
  const cs = Math.cos(c.heading), sn = Math.sin(c.heading), at = (dx: number, dz: number) => ({ x: c.x + dx * cs + dz * sn, z: c.z - dx * sn + dz * cs }), base = { team: c.team, heading: c.heading };
  return [
    { ...base, kind: 'carrier' as const, x: c.x, z: c.z, length: CARRIER_LENGTH * 0.96, beam: 40 },
    ...ESCORT_OFFSETS.map(({ x: dx, z: dz }) => ({ ...base, kind: 'escort' as const, ...at(dx, dz), length: 184, beam: 24 })),
  ];
}), (v) => { SHIPS = v; });
