/** The F-35B's lift parts: which way each door opens, and how the nozzle's three slanted bearings turn together to point it down. */
import type { Motion } from './jets.ts';

/**
 * Bearing angles in degrees for a nozzle bent 0 to 95 degrees down in eleven steps, then where the nozzle ends:
 * height and distance ahead of the jet's centre, in metres. Printed by assets/models/fighters/source/f35b.py.
 */
const BENDS = [
  [89.97, 0, 0.06, -5.5], [84.59, 11.81, -0.18, -5.48], [79.11, 23.73, -0.41, -5.43], [73.5, 35.87, -0.64, -5.34], [67.65, 48.39, -0.84, -5.22], [61.45, 61.45, -1.03, -5.07],
  [54.75, 75.35, -1.19, -4.9], [47.27, 90.53, -1.32, -4.71], [38.51, 107.87, -1.42, -4.5], [27.19, 129.64, -1.49, -4.28], [0.01, 179.99, -1.52, -4.05],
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
