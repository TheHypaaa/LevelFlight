/** Weapon bay doors, and the lift parts of the F-35B and the Harrier: which way each door opens, and how the F-35B nozzle's three slanted bearings turn together to point it down. */
import { rotorTilt } from '@levelflight/shared';
import type { Motion } from './jets.ts';

/**
 * Bearing angles in degrees for a nozzle bent 0 to 95 degrees down in eleven steps, then where the nozzle ends:
 * height and distance ahead of the jet's centre, in metres. Printed by assets/models/fighters/source/f35b.py.
 */
const BENDS = [
  [89.97, 0, 0.04, -4.62], [84.59, 11.81, -0.19, -4.6], [79.11, 23.73, -0.41, -4.55], [73.5, 35.87, -0.63, -4.47], [67.65, 48.39, -0.83, -4.36], [61.45, 61.45, -1, -4.21],
  [54.75, 75.35, -1.16, -4.05], [47.27, 90.53, -1.29, -3.86], [38.51, 107.87, -1.38, -3.66], [27.19, 129.64, -1.45, -3.45], [0.01, 179.99, -1.48, -3.24],
];
const STEP = 9.5;
const share = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));
/** The doors open first, then the nozzle swings. */
const doors = (m: Motion) => share(m.vtol, 0, 0.35);
/** How far down the nozzle points, in degrees. Leaning on it moves the jet forward and back. */
export const nozzleAngle = (vtol: number): number => share(vtol, 0.22, 1) * 88;
function bend(angle: number, column: number): number { const at = Math.min(BENDS.length - 1.001, angle / STEP), i = Math.floor(at); return BENDS[i][column] + (BENDS[i + 1][column] - BENDS[i][column]) * (at - i); }
/** Where the exhaust leaves a nozzle turned this far down. */
export const nozzleExit = (angle: number): { y: number; z: number } => ({ y: bend(angle, 2), z: bend(angle, 3) });

/** Degrees from each part's place in the model file, about its own hinge, in the form of the list in jets.ts. The file has the first bearing already turned as for a straight nozzle. */
export const LIFT_PARTS: [string, (m: Motion) => number][] = [
  ['FanDoor', (m) => doors(m) * 66], ['AuxDoor_L', (m) => doors(m) * 82], ['AuxDoor_R', (m) => doors(m) * -82],
  ['FanDoor_Lower_L', (m) => doors(m) * -96], ['FanDoor_Lower_R', (m) => doors(m) * 96], ['SwivelDoor_L', (m) => doors(m) * -88], ['SwivelDoor_R', (m) => doors(m) * 88],
  ['RollDoor_L', (m) => doors(m) * 95], ['RollDoor_R', (m) => doors(m) * -95],
  ['Swivel_A', (m) => bend(nozzleAngle(m.vtol), 0) - BENDS[0][0]], ['Swivel_B', (m) => bend(nozzleAngle(m.vtol), 1)], ['Swivel_C', (m) => -bend(nozzleAngle(m.vtol), 1)],
];
/** How far down the Harrier's four nozzles point, in degrees. They have no doors to wait for. */
export const sideNozzleAngle = (vtol: number): number => share(vtol, 0, 1) * 90;
export const SIDE_NOZZLES: [string, (m: Motion) => number][] = ['Front_L', 'Front_R', 'Rear_L', 'Rear_R'].map((at) => [`JetNozzle_${at}`, (m) => sideNozzleAngle(m.vtol)]);
/** The weapon bay doors of the F-35B and the J-50, an inner and an outer one on each side, in the same form. */
export const BAY_PARTS: [string, (m: Motion) => number][] = [
  ['WeaponDoor_Inner_L', (m) => (m.bay ?? 0) * 96], ['WeaponDoor_Inner_R', (m) => (m.bay ?? 0) * -96], ['WeaponDoor_Outer_L', (m) => (m.bay ?? 0) * -100], ['WeaponDoor_Outer_R', (m) => (m.bay ?? 0) * 100],
];
/** The J-50's missile bays on the sides of its intakes. The Su-57 has doors of the same name, which stay shut. */
export const SIDE_BAY_PARTS: [string, (m: Motion) => number][] = [['WeaponDoor_Side_L', (m) => (m.bay ?? 0) * -78], ['WeaponDoor_Side_R', (m) => (m.bay ?? 0) * 78]];
/** The Comanche's two bays: each door swings up into a shelf and carries the weapons out on its inner side. The B-21's single bay has doors of the same name that swing down. */
export const SHELF_PARTS: [string, (m: Motion) => number][] = [['WeaponDoor_L', (m) => (m.bay ?? 0) * -96], ['WeaponDoor_R', (m) => (m.bay ?? 0) * 96]];
/** How far open the door in the Comanche's gun fairing is, from where the gun points: open only while the barrels pass through on their way in or out. */
export const gunDoor = (yaw: number): number => Math.min(share(-yaw, 1.45, 1.85), 1 - share(-yaw, 2.97, 3.12));
export const GUN_PARTS: [string, (m: Motion) => number][] = [['GunDoor_L', (m) => gunDoor(m.turret?.yaw ?? 0) * -95]];
/** Its Hellfires by how many must be left for each to be in place, in the order in which the match fires them. */
export const SHELF_STORES: [string, number][] = [['Store_R1', 4], ['Store_L1', 3], ['Store_R2', 2], ['Store_L2', 1], ['Store_L3', 0], ['Store_R3', 0]];
/** The YF-23's front and main weapon bay, with two doors each that part in the middle. */
export const TWIN_BAY_PARTS: [string, (m: Motion) => number][] = ['Front', 'Rear'].flatMap((bay) => (['L', 'R'] as const).map((side): [string, (m: Motion) => number] => [`WeaponDoor_${bay}_${side}`, (m) => (m.bay ?? 0) * (side === 'L' ? -95 : 95)]));
/** The Osprey: the nacelles swing up with the rotors, and stay half up on the wheels so that the blades clear the ground. The flaps drop out of the rotors' way, and the ramp and the door above it open for what falls out of the cabin. */
const droop = (m: Motion) => share(m.vtol, 0.25, 1) * 65, across = (m: Motion) => (1 - share(m.vtol, 0.25, 0.7)) * m.roll * 5, limit = (v: number, most: number) => Math.max(-most, Math.min(most, v));
export const TILT_PARTS: [string, (m: Motion) => number][] = [
  ['Nacelle_L', (m) => rotorTilt(m.vtol, m.gear) * -90], ['Nacelle_R', (m) => rotorTilt(m.vtol, m.gear) * -90],
  ['Flap_L', (m) => Math.max(droop(m), m.gear * 30)], ['Flap_R', (m) => Math.max(droop(m), m.gear * 30)], ['Flaperon_L', (m) => limit(Math.max(droop(m), m.gear * 30) + across(m), 70)], ['Flaperon_R', (m) => limit(Math.max(droop(m), m.gear * 30) - across(m), 70)],
  ['Elevator_L', (m) => limit(-m.pitch * 18, 24)], ['Elevator_R', (m) => limit(-m.pitch * 18, 24)],
  ['WeaponDoor_Ramp', (m) => (m.bay ?? 0) * -29], ['WeaponDoor_Upper', (m) => (m.bay ?? 0) * -24],
];
