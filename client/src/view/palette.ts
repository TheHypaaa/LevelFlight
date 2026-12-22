/** Light and air. Linear colour values, shared by the sky, the haze and every custom shader. */
export const SUN_DIR = (() => { const e = 0.5, a = -0.75, c = Math.cos(e); return { x: c * Math.sin(a), y: Math.sin(e), z: c * Math.cos(a) }; })();
export const HORIZON: [number, number, number] = [0.52, 0.64, 0.76];
export const ZENITH: [number, number, number] = [0.045, 0.16, 0.42];
export const SUN_COLOUR: [number, number, number] = [1.0, 0.86, 0.68];
/** exp(-(d * density)^2): about two thirds visible at 8 km. */
export const FOG_DENSITY = 0.000082;
export const TEAM_COLOURS: [[number, number, number], [number, number, number]] = [[0.05, 0.25, 0.75], [0.75, 0.07, 0.04]];
