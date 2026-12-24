/** Photo-scanned surfaces from Poly Haven (CC0), loaded before the world is built. */
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import { asset } from './assets.ts';

/** Order matters: these are the layer numbers in the terrain shader. */
export const GROUND = ['grass', 'heath', 'scree', 'cliff', 'sand', 'snow'] as const;
const PLAIN: Record<(typeof GROUND)[number], [number, number, number]> = { grass: [86, 98, 52], heath: [122, 118, 74], scree: [116, 110, 86], cliff: [128, 122, 114], sand: [196, 178, 142], snow: [232, 238, 246] };
export type Surface = 'asphalt' | 'concrete' | 'iron' | 'plate';
const SURFACES: Surface[] = ['asphalt', 'concrete', 'iron', 'plate'];

export interface Surfaces {
  size: number; colour: Uint8Array; normal: Uint8Array;
  /** Decoded pictures for painting runways and decks. Missing if a download failed. */
  pictures: Partial<Record<`${Surface}` | `${Surface}_n`, ImageBitmap>>;
}
const url = (n: string) => asset(`textures/${n}.webp`);
const picture = async (n: string): Promise<ImageBitmap> => {
  const r = await fetch(url(n)); if (!r.ok) throw new Error(`${n}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
};
function pixels(b: ImageBitmap, size: number): Uint8ClampedArray {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, size, size); return x.getImageData(0, 0, size, size).data;
}

export async function loadSurfaces(size: number): Promise<Surfaces> {
  const layer = size * size * 4, colour = new Uint8Array(layer * GROUND.length), normal = new Uint8Array(layer * GROUND.length), pictures: Surfaces['pictures'] = {};
  await Promise.all([
    ...GROUND.map(async (n, i) => {
      try { const [a, b] = await Promise.all([picture(n), picture(`${n}_n`)]); colour.set(pixels(a, size), i * layer); normal.set(pixels(b, size), i * layer); a.close(); b.close(); }
      catch (e) { // A flat colour keeps the game playable.
        console.warn('Ground texture missing', e); for (let o = i * layer; o < (i + 1) * layer; o += 4) { colour.set([...PLAIN[n], 255], o); normal.set([128, 128, 255, 255], o); }
      }
    }),
    ...SURFACES.flatMap((n) => [n, `${n}_n`] as const).map(async (n) => { try { pictures[n as Surface] = await picture(n); } catch (e) { console.warn('Surface texture missing', e); } }),
  ]);
  return { size, colour, normal, pictures };
}

export function groundArray(scene: Scene, data: Uint8Array, size: number): RawTexture2DArray {
  const t = RawTexture2DArray.CreateRGBATexture(data, size, size, GROUND.length, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t;
}

/** A plain repeating texture for buildings. */
export function surface(scene: Scene, name: string, colour = true): Texture {
  const t = new Texture(url(name), scene); t.anisotropicFilteringLevel = 8; t.gammaSpace = colour; return t;
}

/** Close-up grain in the layout Babylon's detail map wants: red brightness, green and alpha normal, blue roughness. */
export function grain(scene: Scene, s: Surfaces, name: Surface, contrast = 1.6): RawTexture | null {
  const a = s.pictures[name], b = s.pictures[`${name}_n`]; if (!a || !b) return null;
  const S = 512, p = pixels(a, S), n = pixels(b, S), d = new Uint8Array(S * S * 4); let mean = 0; for (let o = 0; o < p.length; o += 4) mean += p[o + 1]; mean /= S * S;
  for (let o = 0; o < d.length; o += 4) { d[o] = Math.max(0, Math.min(255, 128 + (p[o + 1] - mean) * contrast)); d[o + 1] = n[o + 1]; d[o + 2] = 128; d[o + 3] = n[o]; }
  const t = RawTexture.CreateRGBATexture(d, S, S, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t;
}
