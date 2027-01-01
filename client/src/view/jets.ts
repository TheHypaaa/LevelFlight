/**
 * Jet models. Each jet has a built-in shape made in code, and can be replaced by a downloaded or
 * custom GLB listed in MODEL_FILES. If a file is missing or fails to load, the built-in one stays.
 */
import '@babylonjs/loaders/glTF/2.0';
import { GLTFLoaderAnimationStartMode } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { AGM, type JetId, NOZZLE_TURN, isCrewed, type Team, type Turret, type Vec3 } from '@levelflight/shared';
import { type P3, loft, panel, ring } from './geometry.ts';
import { GearKit } from './gear.ts';
import { warm } from './heat.ts';
import { TEAM_COLOURS } from './palette.ts';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Paint, markRest, schemeOf } from './paint.ts';
import { boomParts } from './boom.ts';
import { hookClip } from './hook.ts';
import { rotorParts } from './rotors.ts';
import { asset } from './assets.ts';
import { BAY_PARTS, GUN_PARTS, LIFT_PARTS, SHELF_PARTS, SHELF_STORES, SIDE_BAY_PARTS, SIDE_NOZZLES, TILT_PARTS, TWIN_BAY_PARTS, nozzleAngle, nozzleExit, sideNozzleAngle } from './swivel.ts';

interface Shape {
  length: number; grey: [number, number, number]; accentGrey: [number, number, number];
  /** Fuselage stations: z, half width, half height, centre height, squareness. */
  body: [number, number, number, number, number][];
  canopy: { z: number; y: number; l: number; w: number; h: number };
  wing: { root: [number, number]; tip: [number, number]; span: number; y: number; x: number };
  strake?: { from: [number, number]; to: [number, number]; x: number; y: number };
  tail: { root: [number, number]; tip: [number, number]; span: number; y: number; x: number };
  fins: { x: number; root: [number, number]; tip: [number, number]; h: number; cant: number; y: number }[];
  intakes: { x: number; y: number; z: [number, number]; w: number; h: number }[];
  /** Exhaust positions and radius. */
  engines: Exhaust[];
}
/** `hinge` is how far ahead of the exhaust a turning nozzle has its hinge, in metres. */
export interface Exhaust { x: number; y: number; z: number; r: number; hinge?: number; /** Blows air from the fan, which never glows or burns. */ cold?: boolean }
const both = <T extends { x: number; cant?: number }>(o: T): T[] => [o, { ...o, x: -o.x, ...(o.cant !== undefined ? { cant: -o.cant } : {}) }];

/** The B-21's, for the one that pilots fly and the ones that fly by themselves. */
const WING: Shape = {
  length: 19.6, grey: [0.56, 0.565, 0.56], accentGrey: [0.3, 0.3, 0.3],
  body: [[9.4, 0.1, 0.05, 0, 2], [7, 1.7, 0.6, 0.2, 2], [3.5, 3.6, 1.35, 0.3, 2], [-1, 4.6, 1.3, 0.2, 2], [-5, 2.4, 0.55, 0.1, 2], [-8.6, 0.2, 0.06, 0, 2]],
  canopy: { z: 5.6, y: 1.25, l: 2.4, w: 2, h: 0.7 },
  wing: { root: [9.1, -6.5], tip: [-7.3, -8.9], span: 23.1, y: 0, x: 0.5 }, tail: { root: [-1, -2], tip: [-1, -2], span: 1, y: 0, x: 0.5 }, fins: [],
  intakes: [], engines: both({ x: 3.02, y: 0.34, z: -4.5, r: 0.5 }),
};
export const SHAPES: Record<JetId, Shape> = {
  falcon: {
    length: 15, grey: [0.3, 0.33, 0.36], accentGrey: [0.19, 0.21, 0.24],
    body: [[8.4, 0.03, 0.03, 0.05, 2], [7.2, 0.3, 0.3, 0.05, 2], [5.6, 0.58, 0.6, 0.1, 2], [3.6, 0.78, 0.86, 0.12, 2.2], [1.2, 1.0, 0.98, 0.05, 2.5], [-2, 1.05, 0.92, 0, 2.5], [-4.8, 0.88, 0.8, 0.05, 2.2], [-6.2, 0.68, 0.68, 0.08, 2]],
    canopy: { z: 3.7, y: 0.72, l: 4.1, w: 1.05, h: 1.25 },
    wing: { root: [1.6, -3], tip: [-1.6, -2.7], span: 4.9, y: 0.02, x: 0.9 }, strake: { from: [5, -0.4], to: [1.6, -0.6], x: 0.55, y: 0.06 },
    tail: { root: [-4.4, -6.7], tip: [-6.2, -7], span: 2.8, y: -0.05, x: 0.8 }, fins: [{ x: 0, root: [-2.9, -6.4], tip: [-5.6, -6.9], h: 3.1, cant: 0, y: 0.7 }],
    intakes: [{ x: 0, y: -0.86, z: [3.3, -1.5], w: 0.72, h: 0.42 }], engines: [{ x: 0, y: -0.22, z: -6.1, r: 0.46 }],
  },
  eagle: {
    length: 19.4, grey: [0.27, 0.3, 0.33], accentGrey: [0.16, 0.18, 0.21],
    body: [[10.2, 0.04, 0.04, 0, 2], [8.8, 0.42, 0.42, 0.02, 2], [6.8, 0.74, 0.78, 0.1, 2], [4.4, 0.95, 1.05, 0.15, 2.3], [2, 1.35, 1.0, 0.05, 3], [-2, 1.7, 0.92, 0, 4], [-5.5, 1.62, 0.78, 0, 4], [-7.4, 1.4, 0.62, 0, 4]],
    canopy: { z: 5.3, y: 0.92, l: 4.3, w: 1.2, h: 1.35 },
    wing: { root: [2.6, -4], tip: [-2.6, -4.3], span: 6.5, y: 0.35, x: 1.6 },
    tail: { root: [-5.6, -8.8], tip: [-7.7, -9.5], span: 4.3, y: 0, x: 1.7 }, fins: both({ x: 1.85, root: [-4.6, -8.2], tip: [-6.8, -8.5], h: 3.4, cant: 0.02, y: 0.4 }),
    intakes: both({ x: 1.55, y: 0.05, z: [4.4, -2] as [number, number], w: 0.55, h: 0.95 }), engines: both({ x: 0.683, y: 0.03, z: -7.32, r: 0.44 }),
  },
  flanker: {
    length: 21.9, grey: [0.16, 0.21, 0.26], accentGrey: [0.3, 0.4, 0.48],
    body: [[11.2, 0.04, 0.04, -0.25, 2], [9.6, 0.42, 0.42, -0.15, 2], [7.4, 0.78, 0.85, 0.08, 2], [5, 0.9, 1.0, 0.3, 2], [2.4, 1.2, 0.86, 0.32, 2.2], [-1.5, 1.4, 0.6, 0.2, 2.6], [-6, 1.0, 0.45, 0.1, 2.4], [-9.2, 0.3, 0.32, 0.1, 2], [-10.6, 0.16, 0.16, 0.1, 2]],
    canopy: { z: 6.4, y: 0.95, l: 3.9, w: 1.15, h: 1.3 },
    wing: { root: [2.2, -4.2], tip: [-3, -4.7], span: 7.3, y: 0.12, x: 1.7 }, strake: { from: [7, -1], to: [2.2, -1.2], x: 0.8, y: 0.12 },
    tail: { root: [-6.4, -9.2], tip: [-8.6, -10], span: 4.8, y: -0.1, x: 2 }, fins: both({ x: 2.25, root: [-4.6, -8.2], tip: [-7.2, -8.9], h: 3.7, cant: 0, y: 0.2 }),
    intakes: both({ x: 1.35, y: -0.72, z: [2.6, -7.5] as [number, number], w: 0.72, h: 0.68 }), engines: both({ x: 1.35, y: -0.62, z: -8.4, r: 0.68 }),
  },
  raptor: {
    length: 18.9, grey: [0.23, 0.25, 0.28], accentGrey: [0.16, 0.175, 0.2],
    body: [[9.8, 0.05, 0.03, 0, 2], [8.4, 0.5, 0.34, 0.02, 1.7], [6.2, 0.95, 0.66, 0.08, 1.7], [3.8, 1.35, 0.92, 0.1, 1.9], [1, 1.9, 0.92, 0.02, 2.6], [-2.5, 2.1, 0.82, 0, 3.2], [-5.5, 1.85, 0.66, 0, 3.6], [-7.6, 1.5, 0.45, 0, 4]],
    canopy: { z: 5.3, y: 0.68, l: 4.6, w: 1.15, h: 1.15 },
    wing: { root: [3.2, -4.6], tip: [-2.9, -4], span: 6.93, y: 0.15, x: 1.7 },
    tail: { root: [-5, -8.6], tip: [-7.9, -9.6], span: 4.4, y: 0.05, x: 1.75 }, fins: both({ x: 1.95, root: [-2.6, -6.6], tip: [-5.1, -7], h: 2.9, cant: 0.5, y: 0.5 }),
    intakes: both({ x: 1.5, y: -0.1, z: [4.6, -1] as [number, number], w: 0.6, h: 0.7 }), engines: both({ x: 0.75, y: 0, z: -7.9, r: 0.6 }),
  },
  lightning: {
    length: 15.6, grey: [0.27, 0.285, 0.3], accentGrey: [0.17, 0.18, 0.195],
    body: [[9.1, 0.03, 0.04, 0.02, 2], [7.3, 0.56, 0.52, -0.05, 1.8], [5.2, 0.86, 0.82, 0.2, 2], [4.4, 1.6, 0.85, 0.2, 2.2], [2, 1.72, 0.84, 0.05, 2.4], [0, 1.72, 0.8, 0.05, 2.4], [-3, 1.75, 0.7, 0.15, 2.4], [-4.2, 1.72, 0.6, 0.1, 2.4]],
    canopy: { z: 5.9, y: 0.6, l: 2.7, w: 1.2, h: 1.4 },
    wing: { root: [1.7, -3.3], tip: [-0.9, -2.4], span: 5.33, y: 0.11, x: 1.6 },
    tail: { root: [-3.5, -6.4], tip: [-4.7, -5.9], span: 3.32, y: 0.15, x: 1.5 }, fins: both({ x: 1.45, root: [-2.4, -4.7], tip: [-4.3, -5.8], h: 2.1, cant: 0.37, y: 0.45 }),
    intakes: both({ x: 1.15, y: -0.15, z: [4.6, -1] as [number, number], w: 0.4, h: 0.5 }), engines: [{ x: 0, y: 0.04, z: -4.6, r: 0.42 }],
  },
  felon: {
    length: 20.1, grey: [0.13, 0.16, 0.2], accentGrey: [0.09, 0.11, 0.14],
    body: [[11.3, 0.04, 0.04, -0.1, 2], [9.8, 0.49, 0.36, 0, 2], [7.3, 0.92, 0.62, 0.05, 2], [4.3, 1.0, 0.66, 0.06, 2], [1, 1.5, 0.56, 0, 3], [-3, 1.9, 0.5, 0, 4], [-6.3, 1.9, 0.42, 0, 4], [-8.8, 0.3, 0.15, 0.05, 2]],
    canopy: { z: 7.2, y: 0.5, l: 4, w: 1.05, h: 1.25 },
    wing: { root: [2.2, -5.4], tip: [-3.27, -4.2], span: 7.27, y: 0, x: 2.4 }, strake: { from: [5.1, 0], to: [3.4, 0], x: 1.1, y: 0.1 },
    tail: { root: [-4.2, -8], tip: [-6.8, -7.4], span: 5.02, y: 0.1, x: 2.6 }, fins: both({ x: 2.4, root: [-3.4, -6.4], tip: [-5.2, -5.9], h: 2, cant: 0.45, y: 0.33 }),
    intakes: both({ x: 1.47, y: -0.55, z: [3.1, -6] as [number, number], w: 0.66, h: 0.46 }), engines: both({ x: 1.47, y: -0.2, z: -7.4, r: 0.6 }),
  },
  widow: {
    length: 20.6, grey: [0.028, 0.03, 0.033], accentGrey: [0.04, 0.043, 0.047],
    body: [[10.9, 0.04, 0.04, -0.06, 2], [9.4, 0.6, 0.43, -0.01, 1.8], [7.9, 0.74, 0.7, 0.24, 1.8], [6.4, 0.87, 0.7, 0.2, 1.8], [4.9, 1.0, 0.77, 0.32, 1.8], [2.9, 1.9, 0.74, 0.28, 2], [-1.1, 2.3, 0.57, 0.05, 2.2], [-5.1, 2.1, 0.43, 0.03, 2.4], [-8.2, 2, 0.06, -0.03, 3]],
    canopy: { z: 6.8, y: 0.62, l: 3.4, w: 1.2, h: 1.35 },
    wing: { root: [2.9, -5], tip: [-0.7, -1.7], span: 6.65, y: 0.05, x: 2.2 },
    tail: { root: [-5.5, -5.6], tip: [-5.5, -5.6], span: 2, y: 0, x: 1.8 }, fins: both({ x: 2.1, root: [-5, -9.3], tip: [-7.6, -8.4], h: 2.2, cant: 0.85, y: 0.1 }),
    intakes: both({ x: 1.75, y: -0.45, z: [2.4, -3] as [number, number], w: 0.5, h: 0.4 }), engines: both({ x: 0.815, y: 0.13, z: -6.55, r: 0.34 }),
  },
  shenyang: {
    length: 21, grey: [0.415, 0.44, 0.466], accentGrey: [0.3, 0.318, 0.34],
    body: [[12.5, 0.04, 0.04, 0.5, 2], [11.4, 0.66, 0.33, 0.49, 1.5], [10, 1.09, 0.61, 0.51, 1.5], [8.4, 1.45, 0.88, 0.67, 1.5], [7.1, 1.7, 1.02, 0.79, 1.5], [5.1, 2.1, 1.09, 0.47, 1.6], [3.1, 2.5, 1.02, 0.36, 1.8], [-2.4, 2.6, 1.1, 0.45, 1.8], [-4.9, 2.4, 0.95, 0.49, 1.8], [-7, 1.6, 0.4, 0.48, 2]],
    canopy: { z: 7.4, y: 1.1, l: 3.2, w: 1.2, h: 1.3 },
    wing: { root: [2.9, -7], tip: [-4.7, -5.6], span: 9.3, y: 0.55, x: 2.6 },
    tail: { root: [-5.5, -5.6], tip: [-5.5, -5.6], span: 2, y: 0.5, x: 1.8 }, fins: [],
    intakes: both({ x: 1.2, y: -0.2, z: [3.4, -3] as [number, number], w: 0.8, h: 0.5 }), engines: both({ x: 0.815, y: 0.47, z: -7.15, r: 0.38 }),
  },
  hornet: {
    length: 18.3, grey: [0.33, 0.36, 0.39], accentGrey: [0.22, 0.24, 0.265],
    body: [[9.4, 0.04, 0.04, -0.1, 2], [8, 0.46, 0.44, 0, 2], [6.2, 0.56, 0.74, 0.18, 2], [4, 0.7, 0.86, 0.3, 2.2], [1.6, 1.25, 0.86, 0.1, 2.6], [-1.5, 1.45, 0.78, 0, 3], [-4.5, 1.25, 0.62, 0, 3], [-6.4, 1.0, 0.45, 0, 3]],
    canopy: { z: 4.4, y: 0.85, l: 5, w: 1.0, h: 1.25 },
    wing: { root: [2.2, -3.2], tip: [-1.0, -3.1], span: 6.6, y: 0.2, x: 1.4 }, strake: { from: [5.8, -0.6], to: [2.2, -0.8], x: 0.5, y: 0.3 },
    tail: { root: [-4.6, -7.2], tip: [-6.6, -7.7], span: 3.5, y: -0.05, x: 1.3 }, fins: both({ x: 1.35, root: [-2.6, -5.6], tip: [-5.0, -6.2], h: 2.6, cant: 0.35, y: 0.4 }),
    intakes: both({ x: 0.95, y: -0.3, z: [1.4, -3] as [number, number], w: 0.4, h: 0.5 }), engines: both({ x: 0.492, y: 0, z: -7.16, r: 0.42 }),
  },
  harrier: {
    length: 14.65, grey: [0.3, 0.33, 0.35], accentGrey: [0.19, 0.21, 0.23],
    body: [[7.2, 0.03, 0.03, -0.2, 2], [6, 0.34, 0.36, -0.12, 2], [4.4, 0.52, 0.6, 0, 2], [3.2, 0.9, 0.78, 0, 2.2], [1, 1.05, 0.85, -0.05, 2.4], [-1.5, 0.8, 0.8, -0.05, 2.2], [-4.5, 0.45, 0.5, -0.05, 2], [-7.4, 0.08, 0.1, 0, 2]],
    canopy: { z: 3.9, y: 0.6, l: 2.6, w: 0.95, h: 1.1 },
    wing: { root: [2, -2.2], tip: [-1.8, -3], span: 4.62, y: 0.1, x: 0.9 },
    tail: { root: [-4.9, -6.6], tip: [-6.4, -6.9], span: 2.1, y: 0, x: 0.3 }, fins: [{ x: 0, root: [-3.9, -6.5], tip: [-6.2, -7], h: 1.4, cant: 0, y: 0.3 }],
    intakes: both({ x: 0.9, y: -0.1, z: [2.9, 0] as [number, number], w: 0.4, h: 0.6 }), engines: both({ x: 0.88, y: -0.52, z: -1.17, r: 0.24 }),
  },
  typhoon: {
    length: 16, grey: [0.42, 0.45, 0.47], accentGrey: [0.3, 0.32, 0.34],
    body: [[8.4, 0.03, 0.03, 0, 2], [7, 0.42, 0.4, 0.05, 2], [5.2, 0.62, 0.66, 0.2, 2], [3.6, 0.8, 0.85, 0.1, 2.3], [1.2, 1.05, 0.95, 0, 2.6], [-2, 1.1, 0.85, 0, 2.6], [-5.2, 0.95, 0.55, 0, 2.6], [-6.3, 0.85, 0.45, 0, 2.6]],
    canopy: { z: 4.4, y: 0.75, l: 3.2, w: 0.95, h: 1.2 },
    wing: { root: [2.6, -5], tip: [-3.4, -4.6], span: 5.3, y: -0.3, x: 0.9 },
    tail: { root: [4.2, 3.2], tip: [3.2, 2.8], span: 1.95, y: 0.1, x: 0.6 }, fins: [{ x: 0, root: [-2.6, -6.4], tip: [-5.8, -7.1], h: 2.9, cant: 0, y: 0.8 }],
    intakes: [{ x: 0, y: -0.6, z: [4, 0], w: 0.9, h: 0.4 }], engines: both({ x: 0.484, y: -0.011, z: -6.3, r: 0.4 }),
  },
  rafale: {
    length: 15.3, grey: [0.3, 0.33, 0.35], accentGrey: [0.22, 0.24, 0.26],
    body: [[8.5, 0.03, 0.03, 0, 2], [7, 0.35, 0.33, 0, 2], [5.2, 0.6, 0.6, 0.1, 2], [3.4, 1.1, 0.75, 0.05, 2.2], [1.2, 1.3, 0.8, -0.1, 2.5], [-2, 1.25, 0.72, -0.1, 2.5], [-4.8, 1.05, 0.55, -0.15, 2.5], [-5.4, 0.95, 0.45, -0.2, 2.5]],
    canopy: { z: 4.1, y: 0.7, l: 4, w: 0.85, h: 1 },
    wing: { root: [1.1, -4.3], tip: [-2.4, -4.1], span: 5.27, y: -0.2, x: 1.3 },
    tail: { root: [3.2, 2.1], tip: [1.8, 1.45], span: 2.68, y: 0.3, x: 1.2 }, fins: [{ x: 0, root: [-1.6, -5], tip: [-5.4, -6.3], h: 2.5, cant: 0, y: 0.6 }],
    intakes: both({ x: 0.95, y: -0.4, z: [3.2, 0] as [number, number], w: 0.45, h: 0.6 }), engines: both({ x: 0.525, y: -0.22, z: -5.67, r: 0.38 }),
  },
  rafalec: {
    length: 15.3, grey: [0.3, 0.33, 0.35], accentGrey: [0.22, 0.24, 0.26],
    body: [[8.5, 0.03, 0.03, 0, 2], [7, 0.35, 0.33, 0, 2], [5.2, 0.6, 0.6, 0.1, 2], [3.4, 1.1, 0.75, 0.05, 2.2], [1.2, 1.3, 0.8, -0.1, 2.5], [-2, 1.25, 0.72, -0.1, 2.5], [-4.8, 1.05, 0.55, -0.15, 2.5], [-5.4, 0.95, 0.45, -0.2, 2.5]],
    canopy: { z: 4.5, y: 0.7, l: 3.2, w: 0.85, h: 0.85 },
    wing: { root: [1.1, -4.3], tip: [-2.4, -4.1], span: 5.27, y: -0.2, x: 1.3 },
    tail: { root: [3.2, 2.1], tip: [1.8, 1.45], span: 2.68, y: 0.3, x: 1.2 }, fins: [{ x: 0, root: [-1.6, -5], tip: [-5.4, -6.3], h: 2.5, cant: 0, y: 0.6 }],
    intakes: both({ x: 0.95, y: -0.4, z: [3.2, 0] as [number, number], w: 0.45, h: 0.6 }), engines: both({ x: 0.525, y: -0.22, z: -5.67, r: 0.38 }),
  },
  gripen: {
    length: 15.2, grey: [0.33, 0.35, 0.365], accentGrey: [0.25, 0.265, 0.275],
    body: [[7.65, 0.03, 0.03, -0.26, 2], [6.6, 0.28, 0.24, -0.15, 2], [5.2, 0.44, 0.42, -0.05, 2], [3.5, 0.75, 0.62, -0.05, 2.2], [1.5, 0.95, 0.68, -0.15, 2.5], [-1.5, 0.95, 0.66, -0.15, 2.5], [-4.5, 0.75, 0.5, -0.2, 2.3], [-6.1, 0.44, 0.42, -0.26, 2]],
    canopy: { z: 3.9, y: 0.45, l: 3.1, w: 0.75, h: 0.9 },
    wing: { root: [0.8, -3.9], tip: [-1.9, -3.7], span: 4.12, y: -0.25, x: 0.9 },
    tail: { root: [3.0, 1.4], tip: [1.0, 0.6], span: 2.2, y: 0.12, x: 0.95 }, fins: [{ x: 0, root: [-2.6, -5.3], tip: [-4.9, -5.6], h: 2, cant: 0, y: 0.45 }],
    intakes: both({ x: 0.72, y: -0.17, z: [3.4, 0.5] as [number, number], w: 0.35, h: 0.6 }), engines: [{ x: 0, y: -0.265, z: -6.79, r: 0.3 }],
  },
  b21: WING, raider: WING,
  osprey: {
    length: 17.6, grey: [0.4, 0.42, 0.43], accentGrey: [0.3, 0.31, 0.32],
    body: [[6.9, 0.3, 0.3, -0.7, 2], [5.6, 1.0, 0.8, -0.6, 2.4], [4.2, 1.23, 1.28, -0.2, 3], [-3.6, 1.24, 1.28, -0.2, 3], [-7.4, 0.9, 0.5, 0.5, 2.6], [-10.2, 0.5, 0.25, 0.8, 2.4]],
    canopy: { z: 4.8, y: 0.45, l: 2.2, w: 2.2, h: 1.1 },
    wing: { root: [0.9, -1.6], tip: [0.5, -2], span: 7.2, y: 1.45, x: 1.2 }, tail: { root: [-8.4, -10], tip: [-8.4, -10], span: 2.8, y: 0.9, x: 0.3 },
    fins: both({ x: 2.76, root: [-8.2, -10.4] as [number, number], tip: [-9.2, -10.6] as [number, number], h: 2.6, cant: 0, y: 0 }),
    intakes: [], engines: both({ x: 7.1, y: 1.1, z: -2, r: 0.3 }),
  },
  fury: {
    length: 6.4, grey: [0.5, 0.52, 0.54], accentGrey: [0.2, 0.21, 0.22],
    body: [[3.3, 0.03, 0.03, 0, 2], [2.4, 0.3, 0.26, 0, 2], [1, 0.42, 0.42, 0, 2.4], [-1.4, 0.42, 0.42, 0, 2.4], [-2.9, 0.26, 0.26, 0, 2]],
    canopy: { z: 1.4, y: 0.25, l: 0.5, w: 0.2, h: 0.2 },
    wing: { root: [0.7, -1.1], tip: [-1.2, -1.8], span: 2.7, y: 0, x: 0.35 }, tail: { root: [-1.9, -2.8], tip: [-2.6, -3], span: 1.35, y: 0.05, x: 0.25 }, fins: [{ x: 0, root: [-1.6, -2.8], tip: [-2.6, -3], h: 1.25, cant: 0, y: 0.25 }],
    intakes: [{ x: 0, y: -0.4, z: [1.3, -1], w: 0.26, h: 0.18 }], engines: [{ x: 0, y: 0, z: -3, r: 0.24 }],
  },
  hunter: {
    length: 13.2, grey: [0.3, 0.33, 0.36], accentGrey: [0.2, 0.22, 0.24],
    body: [[6.2, 0.1, 0.05, 0, 2], [4, 1.4, 0.6, 0.1, 2], [0, 2.3, 0.95, 0.15, 2], [-4, 1.6, 0.6, 0.1, 2], [-6, 0.6, 0.3, 0.1, 2]],
    canopy: { z: 2.6, y: 0.8, l: 2, w: 1.3, h: 0.5 },
    wing: { root: [6, -5], tip: [-3.6, -5.6], span: 9.6, y: 0, x: 0.5 }, tail: { root: [-1, -2], tip: [-1, -2], span: 1, y: 0, x: 0.5 }, fins: [],
    intakes: [], engines: [{ x: 0, y: 0.15, z: -5.9, r: 0.46 }],
  },
  shahed: {
    length: 5, grey: [0.52, 0.5, 0.45], accentGrey: [0.1, 0.1, 0.1],
    body: [[2.5, 0.05, 0.05, 0, 2], [1.7, 0.34, 0.34, 0, 2], [-1.6, 0.34, 0.34, 0, 2], [-2.2, 0.2, 0.2, 0, 2]],
    canopy: { z: 1.4, y: 0.2, l: 0.3, w: 0.2, h: 0.2 },
    wing: { root: [1.6, -2], tip: [-1.4, -2.1], span: 2.2, y: 0, x: 0.2 }, tail: { root: [-1, -1.2], tip: [-1, -1.2], span: 0.4, y: 0, x: 0.2 }, fins: both({ x: 2.2, root: [-1.2, -2.1], tip: [-1.6, -2.2], h: 0.6, cant: 0, y: -0.3 }),
    intakes: [], engines: [{ x: 0, y: 0, z: -2.3, r: 0.1 }],
  },
  pegasus: {
    length: 50.5, grey: [0.5, 0.52, 0.55], accentGrey: [0.4, 0.42, 0.44],
    body: [[25.2, 0.1, 0.1, -0.7, 2], [23, 1.5, 1.5, -0.4, 2], [18, 2.5, 2.7, 0, 2], [-9, 2.5, 2.7, 0, 2], [-18, 1.8, 1.8, 0.7, 2], [-25, 0.2, 0.3, 1.6, 2]],
    canopy: { z: 22.4, y: 0.9, l: 1.8, w: 1.4, h: 0.8 },
    wing: { root: [9.6, -3.9], tip: [-7, -9], span: 24, y: -0.8, x: 1.6 }, tail: { root: [-16.6, -22.6], tip: [-22, -24.3], span: 9.3, y: 1.6, x: 0.6 }, fins: [{ x: 0, root: [-13.4, -22.8], tip: [-21.9, -25.4], h: 8.8, cant: 0, y: 2 }],
    intakes: both({ x: 7.9, y: -3, z: [10.9, 5] as [number, number], w: 1.4, h: 1.4 }), engines: both({ x: 7.9, y: -3.05, z: 3.5, r: 0.6 }),
  },
  sentry: {
    length: 46.6, grey: [0.56, 0.58, 0.6], accentGrey: [0.05, 0.05, 0.055],
    body: [[23.3, 0.1, 0.1, -0.34, 2], [20.5, 1.25, 1.5, -0.25, 2], [16.5, 1.87, 2.15, 0, 2], [-7, 1.87, 2.1, 0, 2], [-14, 1.47, 1.6, 0.45, 2], [-22, 0.2, 0.3, 1.36, 2]],
    canopy: { z: -6.5, y: 6.6, l: 9.1, w: 9.1, h: 1.8 }, // The dome, since from far away nobody sees the windows
    wing: { root: [8.9, -2.3], tip: [-6.5, -9.8], span: 22.2, y: -0.5, x: 1.2 }, tail: { root: [-15.5, -20.9], tip: [-20.9, -23.3], span: 7, y: 1.4, x: 0.4 }, fins: [{ x: 0, root: [-14.7, -20.8], tip: [-20, -22.2], h: 7, cant: 0, y: 2.5 }],
    intakes: [], engines: [...both({ x: 10.1, y: -1.6, z: 1.6, r: 0.4 }), ...both({ x: 16.1, y: -1.05, z: -3.1, r: 0.4 })],
  },
  apache: {
    length: 15.5, grey: [0.13, 0.14, 0.1], accentGrey: [0.08, 0.085, 0.07],
    body: [[5.7, 0.2, 0.3, -0.5, 2], [4, 0.6, 0.8, -0.2, 2.4], [1, 0.75, 1.2, 0.1, 2.6], [-2, 0.6, 0.9, 0.2, 2.4], [-5, 0.3, 0.4, 0.2, 2], [-9, 0.15, 0.4, 0.4, 2]],
    canopy: { z: 3, y: 0.8, l: 3.6, w: 1, h: 1.1 }, wing: { root: [1, -0.4], tip: [0.8, -0.3], span: 2.6, y: -0.1, x: 0.8 }, tail: { root: [-7.6, -8.5], tip: [-7.6, -8.5], span: 1.7, y: 0, x: 0.2 },
    fins: [{ x: 0, root: [-7.6, -9], tip: [-8.8, -9.6], h: 2.4, cant: 0, y: 0.3 }], intakes: [], engines: [],
  },
  alligator: {
    length: 14.2, grey: [0.07, 0.085, 0.08], accentGrey: [0.05, 0.055, 0.055],
    body: [[5.5, 0.2, 0.3, -0.5, 2], [4, 0.8, 0.8, -0.2, 2.4], [1, 0.95, 1.2, 0, 2.6], [-2, 0.75, 1, 0.1, 2.4], [-5, 0.45, 0.6, 0.1, 2], [-8, 0.2, 0.3, 0.2, 2]],
    canopy: { z: 2.9, y: 0.6, l: 3, w: 1.4, h: 1.3 }, wing: { root: [0.6, -0.8], tip: [0.3, -0.8], span: 3.6, y: 0, x: 0.9 }, tail: { root: [-6.4, -7.4], tip: [-6.6, -7.4], span: 2.1, y: 0.2, x: 0.2 },
    fins: [{ x: 0, root: [-5.6, -8], tip: [-7.4, -8.6], h: 2.6, cant: 0, y: 0.3 }], intakes: [], engines: [],
  },
  comanche: {
    length: 12.95, grey: [0.13, 0.145, 0.115], accentGrey: [0.09, 0.1, 0.08],
    body: [[4.4, 0.25, 0.3, 0, 2], [3, 0.75, 0.6, 0, 2.2], [1, 1.05, 1.1, 0.3, 2.2], [-1, 0.95, 1.1, 0.4, 2.2], [-3.5, 0.6, 0.6, 0.2, 2], [-6, 0.3, 0.4, 0.1, 2]],
    canopy: { z: 2, y: 0.9, l: 3.2, w: 1.1, h: 1.1 }, wing: { root: [0.4, -0.4], tip: [0.3, -0.3], span: 1.3, y: 0, x: 0.8 }, tail: { root: [-7.2, -8.2], tip: [-7.4, -8.2], span: 1.9, y: 2, x: 0.1 },
    fins: [{ x: 0, root: [-6, -7.8], tip: [-7.2, -8.2], h: 1.9, cant: 0, y: 0.2 }], intakes: [], engines: [],
  },
};

export interface ModelFile {
  file: string; credit: string; licence: string; source: string;
  /** Lighter versions of the same jet, used beyond this many metres from the camera. */
  far?: { file: string; beyond: number }[];
  /** The file is already in metres, centred, with its nose along +Z. */
  exact?: boolean;
  /** Turn applied after loading so the nose points along +Z, in degrees. */
  yaw?: number; pitch?: number; roll?: number; lift?: number;
  engines?: Shape['engines'];
  /** Panel lines and dirt for paint schemes, see paint.ts. Without it the paint is clean. */
  wear?: string;
  /** Leave out nodes whose name starts with one of these. */
  hide?: string[];
}
/** Add a GLB to client/public/models and list it here to use it in game. */
export const MODEL_FILES: Partial<Record<JetId, ModelFile>> = {
  eagle: {
    file: 'f15.glb', credit: 'F-15C Eagle, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'f15_wear.webp', far: [{ file: 'f15_lod1.glb', beyond: 78 }, { file: 'f15_lod2.glb', beyond: 330 }],
  },
  raptor: {
    file: 'f22.glb', credit: 'F-22 Raptor, made for LevelFlight', licence: 'original work', source: 'assets/models/f22', exact: true, wear: 'f22_wear.webp', hide: ['AIM'],
    far: [{ file: 'f22_raptor_lod1.glb', beyond: 75 }, { file: 'f22_raptor_lod2.glb', beyond: 320 }],
  },
  falcon: {
    file: 'f16.glb', credit: 'F-16C Fighting Falcon, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'f16_wear.webp', far: [{ file: 'f16_lod1.glb', beyond: 70 }, { file: 'f16_lod2.glb', beyond: 300 }],
  },
  flanker: {
    file: 'su35.glb', credit: 'Su-35 Flanker, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'su35_wear.webp', far: [{ file: 'su35_lod1.glb', beyond: 80 }, { file: 'su35_lod2.glb', beyond: 340 }],
  },
  lightning: {
    file: 'f35b.glb', credit: 'F-35B Lightning II, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'f35b_wear.webp', far: [{ file: 'f35b_lod1.glb', beyond: 75 }, { file: 'f35b_lod2.glb', beyond: 320 }],
  },
  widow: {
    file: 'yf23.glb', credit: 'YF-23 Black Widow II, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'yf23_wear.webp', far: [{ file: 'yf23_lod1.glb', beyond: 78 }, { file: 'yf23_lod2.glb', beyond: 330 }],
  },
  shenyang: {
    file: 'j50.glb', credit: 'J-50, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'j50_wear.webp', far: [{ file: 'j50_lod1.glb', beyond: 80 }, { file: 'j50_lod2.glb', beyond: 340 }],
  },
  hornet: {
    file: 'fa18f.glb', credit: 'F/A-18F Super Hornet, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'fa18f_wear.webp', far: [{ file: 'fa18f_lod1.glb', beyond: 78 }, { file: 'fa18f_lod2.glb', beyond: 330 }],
  },
  felon: {
    file: 'su57.glb', credit: 'Su-57 Felon, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Store'],
    wear: 'su57_wear.webp', far: [{ file: 'su57_lod1.glb', beyond: 78 }, { file: 'su57_lod2.glb', beyond: 330 }],
  },
  harrier: {
    file: 'av8b.glb', credit: 'AV-8B Harrier II, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'av8b_wear.webp', far: [{ file: 'av8b_lod1.glb', beyond: 70 }, { file: 'av8b_lod2.glb', beyond: 300 }],
  },
  typhoon: {
    file: 'typhoon.glb', credit: 'Eurofighter Typhoon, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'typhoon_wear.webp', far: [{ file: 'typhoon_lod1.glb', beyond: 72 }, { file: 'typhoon_lod2.glb', beyond: 310 }],
  },
  rafale: {
    file: 'rafale.glb', credit: 'Dassault Rafale B, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'rafale_wear.webp', far: [{ file: 'rafale_lod1.glb', beyond: 70 }, { file: 'rafale_lod2.glb', beyond: 300 }],
  },
  rafalec: {
    file: 'rafalec.glb', credit: 'Dassault Rafale C, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'rafalec_wear.webp', far: [{ file: 'rafalec_lod1.glb', beyond: 70 }, { file: 'rafalec_lod2.glb', beyond: 300 }],
  },
  gripen: {
    file: 'gripen.glb', credit: 'Saab JAS 39E Gripen, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'gripen_wear.webp', far: [{ file: 'gripen_lod1.glb', beyond: 66 }, { file: 'gripen_lod2.glb', beyond: 285 }],
  },
  b21: {
    file: 'b21.glb', credit: 'B-21 Raider, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true, hide: ['Missiles'],
    wear: 'b21_wear.webp', far: [{ file: 'b21_lod1.glb', beyond: 130 }, { file: 'b21_lod2.glb', beyond: 700 }],
  },
  osprey: {
    file: 'v22.glb', credit: 'V-22 Osprey, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'v22_wear.webp', far: [{ file: 'v22_lod1.glb', beyond: 90 }, { file: 'v22_lod2.glb', beyond: 400 }],
  },
  raider: {
    file: 'b21.glb', credit: 'B-21 Raider, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    far: [{ file: 'b21_lod1.glb', beyond: 130 }, { file: 'b21_lod2.glb', beyond: 700 }],
  },
  sentry: { file: 'e3.glb', credit: 'E-3 Sentry, made for LevelFlight', licence: 'original work', source: 'assets/models/radarplane', exact: true },
  pegasus: { file: 'kc46.glb', credit: 'KC-46 Pegasus, made for LevelFlight', licence: 'original work', source: 'assets/models/tanker', exact: true },
  fury: { file: 'fury.glb', credit: 'YFQ-44A Fury, made for LevelFlight', licence: 'original work', source: 'assets/models/drones', exact: true },
  hunter: { file: 'okhotnik.glb', credit: 'S-70 Okhotnik, made for LevelFlight', licence: 'original work', source: 'assets/models/drones', exact: true },
  shahed: { file: 'shahed.glb', credit: 'Kamikaze drone, made for LevelFlight', licence: 'original work', source: 'assets/models/drones', exact: true },
  apache: {
    file: 'apache.glb', credit: 'AH-64D Apache, made for LevelFlight', licence: 'original work', source: 'assets/models/helicopters', exact: true,
    far: [{ file: 'apache_lod1.glb', beyond: 65 }, { file: 'apache_lod2.glb', beyond: 280 }],
  },
  alligator: {
    file: 'alligator.glb', credit: 'Ka-52 Alligator, made for LevelFlight', licence: 'original work', source: 'assets/models/helicopters', exact: true,
    far: [{ file: 'alligator_lod1.glb', beyond: 65 }, { file: 'alligator_lod2.glb', beyond: 280 }],
  },
  comanche: {
    file: 'comanche.glb', credit: 'RAH-66 Comanche, made for LevelFlight', licence: 'original work', source: 'assets/models/fighters', exact: true,
    wear: 'comanche_wear.webp', far: [{ file: 'comanche_lod1.glb', beyond: 65 }, { file: 'comanche_lod2.glb', beyond: 280 }],
  },
};

/** How far a nozzle is turned from straight back: exhaust down and to the right. */
export interface Turn { down: number; side: number }
/** What the moving parts follow. Rates are in rad/s: nose up, right wing down, nose right. */
export interface Motion { pitch: number; roll: number; yaw: number; engine: number; /** Angle of attack and how far the nose points right of the path, in radians, for jets with turning nozzles. */ aoa?: number; slip?: number; /** 0 up to 1 down. */ gear: number; hook: boolean; /** Lift doors and nozzle, 0 closed to 1 pointing down. */ vtol: number; /** Weapon bay, 0 shut to 1 open. */ bay?: number; /** How many of each weapon are left, where that is known. */ ammo?: number[]; /** Where a tanker's boom should point, see boom.ts. */ boom?: Vec3 | null; /** Seconds it has been in sight, and where the gun points, for a helicopter. */ clock?: number; turret?: Turret }
export interface JetModel {
  root: TransformNode; meshes: AbstractMesh[];
  /** How far the left and right engine nozzles are turned, in radians. */
  thrustAngle: [Turn, Turn];
  /** Where the exhaust leaves when the whole nozzle swings, as on the F-35B. Null while it points straight back. */
  exhaust: Shape['engines'] | null;
  update(distance: number, m: Motion): void; dispose(): void;
}

/** The radar plane's dome: one turn in ten seconds, in rad/s, and half the angle that it leans forward, 2.5 degrees. */
const DOME_RATE = Math.PI / 5, DOME_LEAN = (1.25 * Math.PI) / 180;
const AHEAD: Turret = { yaw: 0, pitch: 0 };
const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
/** Turning nozzles push the tail down to raise the nose, hold it there past the stall, and work against each other to roll. `side` is 1 for the left one. */
export const nozzleTurn = (m: Motion, side: 1 | -1): number => clampTo(clampTo(-m.pitch * 14 - Math.max(0, (m.aoa ?? 0) - 0.2) * 20, NOZZLE_TURN - 4) + side * clampTo(m.roll * 4, 10), NOZZLE_TURN);
const nozzleL = (m: Motion) => nozzleTurn(m, 1), nozzleR = (m: Motion) => nozzleTurn(m, -1);
/** The same for a round nozzle, which also blows to the right to swing the nose right and to hold it there. Its ball joint allows the same angle in every direction. */
export function ballTurn(m: Motion, side: 1 | -1): Turn {
  const down = nozzleTurn(m, side), across = clampTo(m.yaw * 12 + (m.slip ?? 0) * 30, NOZZLE_TURN - 4), k = Math.min(1, NOZZLE_TURN / Math.max(1, Math.hypot(down, across)));
  return { down: down * k, side: across * k };
}
/** Control surfaces by node name: degrees of deflection for a given motion. */
const SURFACES: [string, (m: Motion) => number, /** The same sideways, for a ball joint. */ ((m: Motion) => number)?][] = [
  ['Stabilator_L', (m) => clampTo(-m.pitch * 16 + m.roll * 2, 22)], ['Stabilator_R', (m) => clampTo(-m.pitch * 16 - m.roll * 2, 22)],
  ['Aileron_L', (m) => clampTo(m.roll * 7, 22)], ['Aileron_R', (m) => clampTo(-m.roll * 7, 22)],
  ['Flaperon_L', (m) => clampTo(m.roll * 4 + m.gear * 18, 25)], ['Flaperon_R', (m) => clampTo(-m.roll * 4 + m.gear * 18, 25)],
  ['Flap_L', (m) => m.gear * 28], ['Flap_R', (m) => m.gear * 28],
  ['LEFlap_L', (m) => -clampTo(Math.abs(m.pitch) * 14 + m.gear * 12, 25)], ['LEFlap_R', (m) => -clampTo(Math.abs(m.pitch) * 14 + m.gear * 12, 25)],
  ['Rudder_L', (m) => clampTo(m.yaw * 40, 20)], ['Rudder_R', (m) => clampTo(m.yaw * 40, 20)], ['Rudder', (m) => clampTo(m.yaw * 40, 20)],
  ['Levcon_L', (m) => -clampTo(Math.abs(m.pitch) * 12 + m.gear * 8, 18)], ['Levcon_R', (m) => -clampTo(Math.abs(m.pitch) * 12 + m.gear * 8, 18)],
  ['Nozzle_L', (m) => ballTurn(m, 1).down, (m) => ballTurn(m, 1).side], ['Nozzle_R', (m) => ballTurn(m, -1).down, (m) => ballTurn(m, -1).side], ['Nozzle_Upper_L', nozzleL], ['Nozzle_Upper_R', nozzleR], ['Nozzle_Lower_L', nozzleL], ['Nozzle_Lower_R', nozzleR],
  // The YF-23's two tail surfaces do the work of tailplane and rudders
  ['Ruddervator_L', (m) => clampTo(-m.pitch * 14 + m.roll * 2 - m.yaw * 26, 24)], ['Ruddervator_R', (m) => clampTo(-m.pitch * 14 - m.roll * 2 + m.yaw * 26, 24)],
  // The Eurofighter's foreplanes raise the nose together with the elevons behind them
  ['Canard_L', (m) => clampTo(m.pitch * 14 - m.roll * 2, 24)], ['Canard_R', (m) => clampTo(m.pitch * 14 + m.roll * 2, 24)],
  // The J-50 and the B-21 have no tail: the inner pair on each wing raises the nose, the outer pair rolls, and the ends of the J-50's wings turn as one piece and stand in for rudders
  ...(['Inner', 'Outer'] as const).flatMap((at): [string, (m: Motion) => number][] => [
    [`Elevon_${at}_L`, (m) => clampTo(-m.pitch * 14 + m.roll * 2 + m.gear * 6, 24)], [`Elevon_${at}_R`, (m) => clampTo(-m.pitch * 14 - m.roll * 2 + m.gear * 6, 24)],
    [`Aileron_${at}_L`, (m) => clampTo(m.roll * 7 - m.pitch * 4, 24)], [`Aileron_${at}_R`, (m) => clampTo(-m.roll * 7 - m.pitch * 4, 24)],
  ]),
  ['WingTip_L', (m) => clampTo(m.roll * 5 - m.pitch * 5 - m.yaw * 30, 26)], ['WingTip_R', (m) => clampTo(-m.roll * 5 - m.pitch * 5 + m.yaw * 30, 26)],
  ...BAY_PARTS, ...TWIN_BAY_PARTS, ...SHELF_PARTS, ...GUN_PARTS, ...LIFT_PARTS, ...SIDE_NOZZLES,
];

/** The loader plays a file's first clip by default, which left the weapons bay half open on every F-22. */
const REST = { pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } } };

const filesOf = (id: JetId): string[] => { const f = MODEL_FILES[id]; return f ? [f.file, ...(f.far ?? []).map((x) => x.file)] : []; };

export class JetLibrary {
  private masters = new Map<string, Mesh[]>();
  private loaded = new Map<string, AssetContainer>();
  private exhausts = new Map<JetId, Shape['engines']>();
  private mats = new Map<string, PBRMaterial>();
  private scene: Scene; private kit: GearKit;
  constructor(scene: Scene) { this.scene = scene; this.kit = new GearKit(scene); }

  private coming = new Map<string, Promise<void>>();
  /** How many files of a jet have arrived. A model made from fewer is out of date. Two aircraft can share theirs. */
  detail(id: JetId): number { return filesOf(id).filter((f) => this.loaded.has(f)).length; }
  /** Whether the full model is here, or never will be. */
  private settled = new Set<string>(); near(id: JetId): boolean { const f = MODEL_FILES[id]?.file; return !f || this.settled.has(f); }
  /** The version for the furthest distance, which is small enough to wait for. Only for aircraft that have one. */
  async loadFar(): Promise<void> { await Promise.all((Object.keys(MODEL_FILES) as JetId[]).map((id) => { const f = MODEL_FILES[id]!.far?.at(-1); return f && this.fetch(f.file); })); }
  loadNear(id: JetId): Promise<void> { const f = MODEL_FILES[id]; return f ? this.fetch(f.file) : Promise.resolve(); }
  /** What is still missing, most useful first. `near` adds the full models of the jets that pilots fly. */
  missing(near: boolean): (() => Promise<void>)[] {
    const all = Object.values(MODEL_FILES), small = all.filter((f) => !f.far), far = all.filter((f) => f.far);
    return [...new Set([...small.map((f) => f.file), ...far.flatMap((f) => f.far!.map((x) => x.file)), ...(near ? far.map((f) => f.file) : [])])].filter((file) => !this.coming.has(file)).map((file) => () => this.fetch(file));
  }
  private fetch(file: string): Promise<void> {
    let p = this.coming.get(file); if (p) return p;
    p = (async () => {
      try {
        const box = await LoadAssetContainerAsync(asset(`models/${file}`), this.scene, REST); if (this.scene.isDisposed) { box.dispose(); return; }
        await this.compile(box.meshes.filter((m) => m.getTotalVertices() > 0), true); warm(box.materials); this.loaded.set(file, box);
        for (const [one, paint] of [...this.wanted]) if (filesOf(one).includes(file)) { this.readying.delete(one); await this.readyPaint(one, paint); }
      } catch (e) { if (!this.scene.isDisposed) console.warn(`Could not load ${file}, using a simpler shape`, e); }
      finally { this.settled.add(file); }
    })(); this.coming.set(file, p); return p;
  }
  /** Get the shaders ready before anything is shown, so that a model arriving in the middle of a fight doesn't hold it up. */
  private async compile(meshes: AbstractMesh[], copies: boolean): Promise<void> {
    await Promise.all([...new Map(meshes.filter((m) => m.material).map((m) => [m.material!, m])).entries()].map(([mat, mesh]) => mat.forceCompilationAsync(mesh, { useInstances: copies }).catch(() => { /* It gets its shader when it is first drawn */ })));
  }
  private mat(name: string, c: readonly number[], rough: number, metal: number): PBRMaterial {
    let m = this.mats.get(name); if (m) return m;
    m = new PBRMaterial(name, this.scene); m.albedoColor = new Color3(c[0], c[1], c[2]); m.roughness = rough; m.metallic = metal; m.backFaceCulling = false; m.twoSidedLighting = true; warm([m]); this.mats.set(name, m); return m;
  }
  engines(id: JetId): Shape['engines'] { return this.exhausts.get(id) ?? SHAPES[id].engines; }

  // --- Paint schemes ---------------------------------------------------------
  private coats = new Map<string, PBRMaterial>(); private wear = new Map<JetId, Texture>(); private readying = new Map<JetId, Promise<void>>(); private paintable = new Set<JetId>(); /** The scheme that was asked for last. */ private wanted = new Map<JetId, string>();
  /** Whether a jet can be shown in this scheme right now. Starts getting it ready if not, which takes a moment the first time. */
  painted(id: JetId, paint: string | undefined): boolean { if (!schemeOf(paint)) return false; if (!this.paintable.has(id)) void this.readyPaint(id, paint!); return this.paintable.has(id); }
  /** Load the wear sheet and build the shader, so that a painted jet never appears half drawn. All schemes share both. */
  readyPaint(id: JetId, paint: string): Promise<void> {
    if (!schemeOf(paint) || !this.detail(id)) return Promise.resolve(); this.wanted.set(id, paint);
    let p = this.readying.get(id); if (p) return p;
    p = (async () => {
      const m = this.create(id, 0, false, paint, true);
      try { await Promise.all([...new Map(m.meshes.filter((x) => x.material?.name.startsWith('coat')).map((x) => [x.material!, x])).entries()].map(([mat, mesh]) => mat.forceCompilationAsync(mesh))); this.paintable.add(id); }
      catch (e) { console.warn('Could not prepare the paint', e); } finally { m.dispose(); }
    })(); this.readying.set(id, p); return p;
  }
  /** Repaint the outer skin of a model that stands at the origin. */
  private repaint(id: JetId, file: string, paint: string, holder: TransformNode): void {
    const scheme = schemeOf(paint)!, spec = MODEL_FILES[id]!; for (const n of [holder, ...holder.getDescendants()]) (n as TransformNode).computeWorldMatrix(true);
    for (const m of holder.getChildMeshes() as Mesh[]) {
      const from = m.material as PBRMaterial | null; if (!from || !(from.name.startsWith('Skin') || from.name === 'paint') || !m.geometry) continue;
      const key = `coat ${file} ${paint}`; let coat = this.coats.get(key);
      if (!coat) {
        coat = from.clone(key) as PBRMaterial; const s = SHAPES[id], z = s.body.map((b) => b[0]);
        if (spec.wear) {
          let t = this.wear.get(id); if (!t) { t = new Texture(asset(`models/${spec.wear}`), this.scene, false, false); t.gammaSpace = false; t.anisotropicFilteringLevel = 8; this.wear.set(id, t); }
          coat.albedoTexture = t; coat.albedoColor = Color3.White();
        } else coat.albedoColor = new Color3(0.5, 0, 0); // Clean, with no bare metal
        warm([coat]); new Paint(coat, scheme, [Math.max(...z), -Math.min(...z), s.wing.span]); this.coats.set(key, coat);
      }
      markRest(m); m.material = coat;
    }
  }

  /** `own` gives the jet meshes of its own instead of shared copies, and only the closest detail level. The tail hook is left out, since the pilot cannot see it. */
  create(id: JetId, team: Team, own = false, paint = '', early = false, /** Never seen from close by, so without the full model. */ parked = false): JetModel {
    const root = new TransformNode(`jet-${id}`, this.scene); root.rotationQuaternion = Quaternion.Identity();
    const spec = MODEL_FILES[id]; if (spec && this.detail(id)) return this.fromFile(id, spec, root, own, early || this.painted(id, paint) ? paint : '', parked);
    const key = `${id}${team}`; let master = this.masters.get(key);
    if (!master) this.masters.set(key, (master = this.build(id, team)));
    const meshes = master.map((m) => { const i = m.createInstance(m.name); i.parent = root; i.isPickable = false; return i; });
    const under = this.kit.fit(id, root, isCrewed(id));
    return { root, meshes: [...meshes, ...under.meshes], thrustAngle: [{ down: 0, side: 0 }, { down: 0, side: 0 }], exhaust: null, update: (_, m) => under.update(m.gear, m.hook), dispose: () => root.dispose() };
  }

  private fromFile(id: JetId, spec: ModelFile, root: TransformNode, own: boolean, paint: string, parked: boolean): JetModel {
    const here = [{ file: spec.file, beyond: 0 }, ...(spec.far ?? [])].filter((l) => this.loaded.has(l.file)), away = parked ? here.filter((l) => l.file !== spec.file) : here;
    const levels = (own ? here.slice(0, 1) : away.length ? away : here).map((l) => {
      const inst = this.loaded.get(l.file)!.instantiateModelsToScene((n) => n, false, { doNotInstantiate: own || !!paint }), holder = new TransformNode('model', this.scene);
      for (const n of inst.rootNodes) n.parent = holder;
      for (const g of inst.animationGroups) g.stop();
      for (const n of holder.getDescendants()) if (spec.hide?.some((h) => n.name.startsWith(h))) n.setEnabled(false);
      if (!spec.exact) this.fit(id, spec, holder);
      if (paint) this.repaint(id, l.file, paint, holder);
      holder.parent = root;
      const nodes = new Map(holder.getDescendants().map((n) => [n.name, n as TransformNode]));
      const moving = (id === 'shenyang' ? [...SURFACES, ...SIDE_BAY_PARTS] : id === 'osprey' ? [...SURFACES.filter(([n]) => !/^Flap/.test(n)), ...TILT_PARTS] : SURFACES).flatMap(([name, by, side]) => { const n = nodes.get(name); return n ? [{ n, by, side, rest: n.rotationQuaternion?.clone() ?? Quaternion.Identity(), at: 0, across: 0 }] : []; });
      return { ...l, holder, inst, moving, nodes, rotor: rotorParts(nodes), boom: boomParts(nodes), gear: inst.animationGroups.find((g) => g.name === 'Gear'), hook: hookClip(inst.animationGroups) };
    });
    if (!this.exhausts.has(id)) {
      const found = [...levels[0].nodes].filter(([n]) => n.startsWith('Exhaust')).map(([name, n]) => {
        const at = (o: TransformNode) => { o.computeWorldMatrix(true); return o.getAbsolutePosition(); }, p = at(n), side = name.slice(-2);
        const turns = [`Nozzle${side}_hinge`, `${name.replace('Exhaust', 'JetNozzle')}_hinge`, `Nozzle_Upper${side}_hinge`].map((h) => levels[0].nodes.get(h)).find((h) => h);
        return { x: p.x, y: p.y, z: p.z, r: SHAPES[id].engines[0].r, hinge: turns && at(turns).z - p.z, cold: name.startsWith('Exhaust_Front') };
      });
      if (spec.engines || found.length) this.exhausts.set(id, spec.engines ?? found); // The version for far away has no nozzles to go by
    }
    const propeller = levels[0].nodes.get('Propeller'), dome = levels[0].nodes.get('Dome'), clip = levels[0].gear, under = own ? null : this.kit.fit(id, root, !clip && isCrewed(id)); let shown = -1, gear = -1; const turn = new Quaternion();
    const show = (i: number) => { if (i !== shown) { shown = i; levels.forEach((l, k) => l.holder.setEnabled(k === i)); } }; show(0);
    const ball = levels[0].nodes.has('Nozzle_L'), vectoring = ball || levels[0].nodes.has('Nozzle_Upper_L'), swivel = levels[0].nodes.has('Swivel_A'), side = levels[0].nodes.has('JetNozzle_Rear_L'), fan = levels[0].nodes.get('LiftFan'), fanRest = fan?.rotationQuaternion?.clone() ?? Quaternion.Identity(); let spin = 0;
    const legs = [...levels[0].nodes].flatMap(([n, o]) => (/^(Gear|Wheel)_/.test(n) ? [o] : []));
    const shelf = id === 'comanche' ? SHELF_STORES.flatMap(([n, least]) => { const o = levels[0].nodes.get(n); return o ? [{ o, least }] : []; }) : []; let shutFor = 99;
    return {
      root, meshes: [...levels.flatMap((l) => l.holder.getChildMeshes()), ...(under?.meshes ?? [])], thrustAngle: [{ down: 0, side: 0 }, { down: 0, side: 0 }], exhaust: null,
      update(distance, m) {
        if (vectoring) ([1, -1] as const).forEach((side, k) => {
          const to = ball ? ballTurn(m, side) : { down: nozzleTurn(m, side), side: 0 }, now = this.thrustAngle[k];
          now.down += ((to.down * Math.PI) / 180 - now.down) * 0.22; now.side += ((to.side * Math.PI) / 180 - now.side) * 0.22;
        });
        if (side) this.thrustAngle[0].down = this.thrustAngle[1].down = (sideNozzleAngle(m.vtol) * Math.PI) / 180;
        if (swivel) {
          const down = nozzleAngle(m.vtol), out = nozzleExit(down); this.thrustAngle[0].down = this.thrustAngle[1].down = (down * Math.PI) / 180; this.exhaust = down > 0 ? [{ x: 0, ...out, r: SHAPES[id].engines[0].r }] : null;
          if (fan && m.vtol > 0) { spin += m.vtol * 0.9; turn.set(Math.sin(spin / 2), 0, 0, Math.cos(spin / 2)); fanRest.multiplyToRef(turn, (fan.rotationQuaternion ??= new Quaternion())); }
        }
        let i = levels.length - 1; while (i > 0 && distance < levels[i].beyond) i--; show(i); const l = levels[i];
        for (const p of l.moving) {
          p.at += (p.by(m) - p.at) * 0.22; if (p.side) p.across += (p.side(m) - p.across) * 0.22;
          const by = Math.hypot(p.at, p.across), a = (by * Math.PI) / 360, k = by && Math.sin(a) / by; turn.set(p.at * k, p.across * k, 0, Math.cos(a)); p.rest.multiplyToRef(turn, (p.n.rotationQuaternion ??= new Quaternion()));
        }
        if (propeller) { spin += 1.9; propeller.rotationQuaternion ??= new Quaternion(); propeller.rotationQuaternion.set(0, 0, Math.sin(spin / 2), Math.cos(spin / 2)); }
        if (dome) { const a = (m.clock ?? 0) * DOME_RATE / 2; (dome.rotationQuaternion ??= new Quaternion()).set(DOME_LEAN, 0, 0, 1).multiplyInPlace(turn.set(0, Math.sin(a), 0, Math.cos(a))).normalize(); }
        under?.update(m.gear, m.hook && !l.hook); levels[0].hook?.(m.hook); l.rotor?.(m.clock ?? 0, m.turret ?? AHEAD); l.boom?.(m.boom ?? null);
        if (shelf.length) { shutFor = m.bay ? 0 : shutFor + 1; for (const { o, least } of shelf) { const there = shutFor < 40 && (m.ammo?.[AGM] ?? 9) >= least; if (o.isEnabled(false) !== there) o.setEnabled(there); } } // Nothing to see behind shut doors
        // Hold the clip wherever the simulation says the gear is.
        if (clip && m.gear !== gear) { if (gear < 0) { clip.start(false, 1, clip.from, clip.to); clip.pause(); } if ((gear > 0) !== (m.gear > 0) || gear < 0) for (const n of legs) n.setEnabled(m.gear > 0); /* Nobody sees them behind closed doors */ gear = m.gear; clip.goToFrame(clip.from + (clip.to - clip.from) * gear); }
      },
      dispose: () => { for (const l of levels) for (const g of l.inst.animationGroups) g.dispose(); root.dispose(); },
    };
  }
  /** Turn, scale to the real jet's length and centre. */
  private fit(id: JetId, spec: ModelFile, holder: TransformNode): void {
    holder.rotation = new Vector3(((spec.pitch ?? 0) * Math.PI) / 180, ((spec.yaw ?? 0) * Math.PI) / 180, ((spec.roll ?? 0) * Math.PI) / 180); holder.computeWorldMatrix(true);
    const b = holder.getHierarchyBoundingVectors(true, (m) => m.isEnabled()), size = b.max.subtract(b.min), k = SHAPES[id].length / Math.max(0.001, size.z), mid = b.max.add(b.min).scale(0.5);
    holder.scaling.setAll(k); holder.position.set(-mid.x * k, -mid.y * k + (spec.lift ?? 0), -mid.z * k);
  }

  private build(id: JetId, team: Team): Mesh[] {
    const s = this.scene, p = SHAPES[id], main: Mesh[] = [], dark: Mesh[] = [], accent: Mesh[] = [], glass: Mesh[] = [], metal: Mesh[] = [];
    main.push(loft('body', s, p.body.map(([z, w, h, y, sq]) => ring(z, 0, y, w, h, sq, 28))));
    const c = CreateSphere('canopy', { diameterX: p.canopy.w, diameterY: p.canopy.h, diameterZ: p.canopy.l, segments: 18 }, s); c.position.set(0, p.canopy.y, p.canopy.z); glass.push(c);
    const wingAt = (w: Shape['wing'], th: number, out: Mesh[], tipOut?: Mesh[]) => {
      for (const k of [1, -1]) {
        const x0 = w.x * 0.6 * k, x1 = w.span * k, lerp = (a: number, b: number, t: number) => a + (b - a) * t, cut = tipOut ? 0.86 : 1;
        const at = (t: number) => ({ le: [lerp(x0, x1, t), w.y, lerp(w.root[0], w.tip[0], t)] as P3, te: [lerp(x0, x1, t), w.y, lerp(w.root[1], w.tip[1], t)] as P3 });
        out.push(panel('wing', s, at(0), at(cut), th, [0, 1, 0])); if (tipOut) tipOut.push(panel('tip', s, at(cut), at(1), th * 0.42, [0, 1, 0]));
      }
    };
    wingAt(p.wing, 0.17, main, dark); wingAt(p.tail, 0.09, main);
    if (p.strake) for (const k of [1, -1]) main.push(panel('strake', s, { le: [0.2 * k, p.strake.y, p.strake.from[0]], te: [0.2 * k, p.strake.y, p.strake.from[1]] }, { le: [(p.strake.x + 1) * k, p.strake.y, p.strake.to[0]], te: [(p.strake.x + 1) * k, p.strake.y, p.strake.to[1]] }, 0.12, [0, 1, 0]));
    for (const f of p.fins) {
      const at = (t: number) => { const x = f.x + Math.sin(f.cant) * f.h * t, y = f.y + Math.cos(f.cant) * f.h * t, z = (a: number, b: number) => a + (b - a) * t; return { le: [x, y, z(f.root[0], f.tip[0])] as P3, te: [x, y, z(f.root[1], f.tip[1])] as P3 }; };
      const ax: P3 = [Math.cos(f.cant), -Math.sin(f.cant), 0]; main.push(panel('fin', s, at(-0.1), at(0.72), 0.09, ax)); accent.push(panel('fintip', s, at(0.72), at(0.9), 0.05, ax)); main.push(panel('fincap', s, at(0.9), at(1), 0.04, ax));
    }
    for (const i of p.intakes) {
      main.push(loft('intake', s, [i.z[1], (i.z[0] + i.z[1]) / 2, i.z[0]].map((z, n) => ring(z, i.x, i.y, i.w * (n ? 1 : 0.8), i.h * (n ? 1 : 0.8), 4, 20)).reverse()));
      dark.push(loft('mouth', s, [i.z[0] + 0.02, i.z[0] - 0.05].map((z) => ring(z, i.x, i.y, i.w * 0.86, i.h * 0.84, 4, 20))));
    }
    for (const e of p.engines) {
      metal.push(loft('nozzle', s, [ring(e.z + 1.5, e.x, e.y, e.r * 1.08, e.r * 1.08, 2, 20), ring(e.z + 0.5, e.x, e.y, e.r * 1.05, e.r * 1.05, 2, 20), ring(e.z, e.x, e.y, e.r * 0.8, e.r * 0.8, 2, 20)], false));
      const d = CreateCylinder('burner', { height: 0.1, diameter: e.r * 1.6, tessellation: 20 }, s); d.rotation.x = Math.PI / 2; d.position.set(e.x, e.y, e.z + 0.35); dark.push(d);
    }
    const join = (list: Mesh[], name: string, mat: PBRMaterial): Mesh | null => { if (!list.length) return null; const m = Mesh.MergeMeshes(list, true, true)!; m.name = name; m.material = mat; m.isVisible = false; m.isPickable = false; return m; };
    return [
      join(main, 'main', this.mat(`paint-${id}`, p.grey, 0.46, 0.25)), join(dark, 'dark', this.mat(`trim-${id}`, p.accentGrey.map((v) => v * 0.45), 0.6, 0.2)),
      join(accent, 'accent', this.mat(`team${team}`, TEAM_COLOURS[team], 0.45, 0.1)), join(glass, 'glass', this.mat('canopy', [0.03, 0.022, 0.008], 0.06, 0.2)), join(metal, 'metal', this.mat('nozzle', [0.2, 0.18, 0.17], 0.35, 0.9)),
    ].filter((m): m is Mesh => !!m);
  }
}
