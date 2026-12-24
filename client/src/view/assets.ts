/** Where models and textures come from, and how the packed ones are read. See client/pack.ts for how they are made. */
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

// Babylon expects to download the decoder from its own server. It comes with the game instead, so there is nothing left to fetch.
Object.assign(globalThis, { MeshoptDecoder }); MeshoptCompression.Configuration = { decoder: { url: 'data:text/javascript,' } };

let lite = false;
/** Take the versions with smaller pictures from now on. */
export function useLite(on: boolean): void { lite = on; }
/** The address of a file in `public`. While developing, files come as they are. */
export const asset = (path: string): string => `${import.meta.env.BASE_URL}${lite && import.meta.env.PROD ? 'lite/' : ''}${path}`;
