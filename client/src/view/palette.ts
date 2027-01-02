/** Light and air: what each sky looks like, and the values of the moment that every shader reads. Colours are linear. */
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { SkyId } from '@levelflight/shared';
import { heatNow } from './heat.ts';

export type Rgb = [number, number, number];
export const TEAM_COLOURS: [Rgb, Rgb] = [[0.05, 0.25, 0.75], [0.75, 0.07, 0.04]];

export interface Look {
  /** Sunlight, or moonlight. */
  sun: Rgb; sunPower: number;
  /** Sky at the horizon, the same toward the sun, and overhead. Haze has the colour of the horizon. */
  horizon: Rgb; warm: Rgb; zenith: Rgb;
  /** exp(-(d * density)^2). Day: about two thirds visible at 8 km. */
  density: number;
  /** Light that comes from everywhere, against 1 for day: on land and sea, on smoke, and the sun's share on smoke. */
  ambient: Rgb; smoke: Rgb; smokeSun: Rgb;
  /** Clouds: in shadow, and what the sun adds. */
  shade: Rgb; glow: Rgb;
  /** Light from above and below on objects, and the strength of the sky's reflection. */
  fill: Rgb; fillPower: number; env: number; exposure: number;
  /** Brightness of the sun's disc, of stars, of thin high cloud. */
  disc: number; stars: number; cirrus: number;
  /** Height of the waves, against 1 for a fresh breeze. */
  sea: number;
  /** How bright lamps and windows are lit, 0 by day. */
  lamps: number;
}
const DAY: Look = {
  sun: [1.0, 0.86, 0.68], sunPower: 4.2, horizon: [0.52, 0.64, 0.76], warm: [0.56, 0.65, 0.75], zenith: [0.045, 0.16, 0.42], density: 0.000082,
  ambient: [1, 1, 1], smoke: [1, 1, 1], smokeSun: [1, 1, 1], shade: [0.47, 0.56, 0.69], glow: [0.66, 0.6, 0.52],
  fill: [0.45, 0.6, 0.85], fillPower: 0.7, env: 0.9, exposure: 1.7, disc: 1, stars: 0, cirrus: 1, sea: 1, lamps: 0,
};
const SUNSET: Look = {
  sun: [1.0, 0.47, 0.17], sunPower: 4.4, horizon: [0.34, 0.27, 0.36], warm: [1.02, 0.42, 0.14], zenith: [0.05, 0.09, 0.24], density: 0.000088,
  ambient: [0.62, 0.52, 0.6], smoke: [0.62, 0.52, 0.58], smokeSun: [1.3, 0.62, 0.25], shade: [0.17, 0.125, 0.185], glow: [1.1, 0.47, 0.2],
  fill: [0.42, 0.42, 0.72], fillPower: 0.6, env: 0.9, exposure: 1.7, disc: 1, stars: 0.12, cirrus: 1, sea: 0.85, lamps: 0.55,
};
const NIGHT: Look = {
  sun: [0.62, 0.76, 1.0], sunPower: 1.05, horizon: [0.042, 0.075, 0.132], warm: [0.07, 0.112, 0.18], zenith: [0.007, 0.015, 0.045], density: 0.000078,
  ambient: [0.12, 0.17, 0.26], smoke: [0.1, 0.13, 0.19], smokeSun: [0.12, 0.15, 0.2], shade: [0.03, 0.046, 0.078], glow: [0.14, 0.18, 0.25],
  fill: [0.35, 0.5, 0.9], fillPower: 0.22, env: 1, exposure: 2.1, disc: 0.16, stars: 1, cirrus: 0.25, sea: 0.8, lamps: 1,
};
const STORM: Look = {
  sun: [0.8, 0.88, 1.0], sunPower: 0.55, horizon: [0.17, 0.2, 0.225], warm: [0.185, 0.21, 0.23], zenith: [0.08, 0.1, 0.12], density: 0.000135,
  ambient: [0.36, 0.42, 0.47], smoke: [0.42, 0.46, 0.5], smokeSun: [0.2, 0.22, 0.24], shade: [0.095, 0.115, 0.135], glow: [0.1, 0.11, 0.12],
  fill: [0.6, 0.72, 0.85], fillPower: 0.5, env: 1, exposure: 1.75, disc: 0, stars: 0, cirrus: 0, sea: 2.3, lamps: 0.8,
};
/** In the sun above a storm. */
const ABOVE: Look = { ...DAY, horizon: [0.5, 0.64, 0.78], sunPower: 3.4, exposure: 1.45, shade: [0.36, 0.46, 0.62], glow: [0.5, 0.47, 0.42], density: 0.00005, sea: STORM.sea, lamps: STORM.lamps };
/** The look of a sky, and of the air above its closed layer of cloud, where it has one. `storm` is what the air below turns into when a storm comes. */
export const LOOKS: Record<SkyId, { below: Look; above?: Look; storm?: Look; /** Height of the sun and its bearing, in radians. */ up: number; from: number }> = {
  day: { below: DAY, up: 0.5, from: -0.75 },
  sunset: { below: SUNSET, up: 0.13, from: -1.05 },
  night: { below: NIGHT, up: 0.62, from: -0.5 },
  storm: { below: STORM, above: ABOVE, up: 0.62, from: -0.75 },
  // Its reflections are those of a fair day, which are far too bright for a storm.
  changing: { below: DAY, above: ABOVE, storm: { ...STORM, env: 0.3 }, up: 0.5, from: -0.75 },
};

/** The light right now. One game shows one sky, so there is one of these; `Atmosphere` in environment.ts keeps it up to date. */
export const AIR = {
  ...structuredClone(DAY), sky: 'day' as SkyId, dir: new Vector3(0, 1, 0),
  /** 0 to 1 while the camera is inside a cloud, and what that looks like. */
  veil: 0, veilColour: [1, 1, 1] as Rgb,
  /** Lightning: strength, and where. */
  flash: 0, flashAt: [0, 0] as [number, number],
};
/** Point the light and set every value for a sky. */
export function setSky(id: SkyId): void {
  const l = LOOKS[id], c = Math.cos(l.up); AIR.sky = id; AIR.dir.set(c * Math.sin(l.from), Math.sin(l.up), c * Math.cos(l.from)); AIR.veil = AIR.flash = 0; mixLook(l.below, l.below, 0);
}
export function mixLook(a: Look, b: Look, t: number, out: Partial<Look> = AIR): Look {
  for (const k of Object.keys(a) as (keyof Look)[]) { const x = a[k], y = b[k]; (out as Record<string, unknown>)[k] = typeof x === 'number' ? x + ((y as number) - x) * t : (x as Rgb).map((v, i) => v + ((y as Rgb)[i] - v) * t); } return out as Look;
}
/**
 * The air of this moment, from scratch: `up` is how far above the closed layer of cloud the camera is, 0 to 1. Haze is thicker inside a cloud.
 * Where the weather changes, `storm` and `rough` are how far the storm and the sea have got.
 */
export function mixAir(up: number, storm = 0, rough = storm): void {
  const l = LOOKS[AIR.sky]; if (!l.storm) mixLook(l.below, l.above ?? l.below, up);
  else { const low = mixLook(l.below, l.storm, storm, {}), high = mixLook(l.below, l.above!, storm, {}); mixLook(low, high, up); AIR.sea = l.below.sea + (l.storm.sea - l.below.sea) * rough; }
  AIR.density += AIR.veil ** 1.5 * 0.0052; }
setSky('day');

const NAMES = { colours: ['sun', 'horizon', 'warm', 'zenith', 'veilColour', 'ambient', 'smoke', 'smokeSun', 'shade', 'glow'], numbers: ['density', 'veil', 'disc', 'stars', 'cirrus', 'sea', 'flash', 'lamps'] } as const;
const named = (n: string): string => `a${n[0].toUpperCase()}${n.slice(1)}`;
export const AIR_UNIFORMS = [...NAMES.colours, ...NAMES.numbers, 'dir', 'flashAt', 'heat'].map(named);
/** Every value above as a uniform, and the colour of the haze along a direction. */
export const AIR_GLSL = `
${NAMES.colours.map((n) => `uniform vec3 ${named(n)};`).join(' ')} ${NAMES.numbers.map((n) => `uniform float ${named(n)};`).join(' ')} uniform vec3 aDir; uniform vec2 aFlashAt; uniform vec4 aHeat;
vec3 hazeAt(vec3 d) { float s = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-5)), normalize(aDir.xz)); return mix(mix(aHorizon, aWarm, s * s * s) + vec3(0.5, 0.55, 0.7) * aFlash * 0.22, aVeilColour, aVeil); }
float clearTo(float dist) { float f = dist * aDensity; return exp(-f * f); }
vec3 flashFrom(vec2 p) { vec2 r = (p - aFlashAt) / 3200.0; return vec3(0.75, 0.82, 1.0) * aFlash * exp(-dot(r, r)); }
`;
// Materials keep the object they are given, so each value needs its own.
const held = Object.fromEntries(NAMES.colours.map((n) => [n, new Color3()])) as Record<(typeof NAMES.colours)[number], Color3>, flashAt = { x: 0, y: 0 };
/** Hand the light of the moment to a material that uses `AIR_GLSL`. */
export function light(m: ShaderMaterial): void {
  for (const n of NAMES.colours) m.setColor3(named(n), held[n].set(...AIR[n])); for (const n of NAMES.numbers) m.setFloat(named(n), AIR[n]);
  m.setVector3('aDir', AIR.dir); flashAt.x = AIR.flashAt[0]; flashAt.y = AIR.flashAt[1]; m.setVector2('aFlashAt', flashAt as never); m.setVector4('aHeat', heatNow() as never);
}
