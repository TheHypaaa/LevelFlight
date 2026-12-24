/** What this device can draw. Browsers say little about it, so this is a guess, corrected by how the game has run here before. */
export const LEVELS = ['low', 'medium', 'high'] as const;
export type Level = (typeof LEVELS)[number];
/** What the player picked in the settings. */
export type Graphics = 'auto' | Level;

export interface Device {
  /** Used by touch: a phone or a tablet. */
  phone: boolean;
  /** The graphics chip by name, or empty. Safari only ever says "Apple GPU". */
  gpu: string;
  /** Processor cores and gigabytes of memory, where the browser tells. Memory never reads more than 8. */
  cores?: number; memory?: number;
}

const NO_CHIP = /swiftshader|llvmpipe|software|basic render/i;
/** Phone chips from the cheaper ranges, or from about 2018 and before. */
const WEAK_PHONE = /Adreno (\(TM\) )?([3-5]\d\d|6[01]\d)\b|Mali-(4\d\d|T\d+|G3\d|G5[127])\b|PowerVR/i;
const WEAK_DESKTOP = /HD Graphics|GMA|Mali|Adreno|PowerVR|GeForce (GT |MX)/i;
const STRONG = /RTX|GTX 1[06-9]\d0|RX [5-9]\d{3}|Apple M\d|Arc\W+[AB]\d{3}/i;

export function guess(d: Device): Level {
  if (NO_CHIP.test(d.gpu)) return 'low'; const { cores = 8, memory = 8 } = d;
  if (d.phone) return WEAK_PHONE.test(d.gpu) || memory <= 3 || cores <= 4 && !/Apple/.test(d.gpu) ? 'low' : 'medium';
  return cores <= 2 || memory <= 3 || WEAK_DESKTOP.test(d.gpu) && !/UHD/.test(d.gpu) ? 'low' : STRONG.test(d.gpu) ? 'high' : 'medium';
}

export function thisDevice(): Device {
  let gpu = ''; const n = navigator as Navigator & { deviceMemory?: number };
  try { const gl = document.createElement('canvas').getContext('webgl'); const info = gl?.getExtension('WEBGL_debug_renderer_info'); if (gl) gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* The guess does without it */ }
  return { phone: matchMedia('(pointer: coarse)').matches, gpu, cores: n.hardwareConcurrency, memory: n.deviceMemory };
}

/** A device that was too slow gets a second chance after this long. It may only have been hot, or low on battery. */
const FORGET = 14 * 24 * 3600 * 1000;
/** The level for automatic graphics. `note` is what `slower` returned the last time. */
export function automatic(d: Device, note: { level: Level; at: number } | null, now: number): Level {
  const first = guess(d); return note && LEVELS.includes(note.level) && now - note.at < FORGET && LEVELS.indexOf(note.level) < LEVELS.indexOf(first) ? note.level : first;
}
/** What to remember after a level was too much, or null if there is nothing below it. */
export const slower = (level: Level, now: number): { level: Level; at: number } | null => (level === 'low' ? null : { level: LEVELS[LEVELS.indexOf(level) - 1], at: now });
