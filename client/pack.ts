/**
 * Makes the models and textures in `public` small enough for a phone. Runs as the last step of `npm run build` and
 * changes only `dist`, so the files in `public` stay as the scripts in assets/models wrote them.
 *
 * Every file comes out twice: at full size, and under `lite/` with smaller pictures for phones, which run out of
 * graphics memory long before they run out of patience.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { type Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, joinPrimitives, prune, quantize, reorder, transformPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import type { Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** Weapons modelled into a jet. The game hides these and hangs its own, so they need not be sent. Matches `hide` in jets.ts. */
const UNSEEN = /^(Missiles|AIM\d|Store_)/;
/** Parts of a jet that never move against its hull. Joined to it, because each part costs a drawing step of its own. */
const STILL = /^(Fin(_[LR])?$|Wing_[LR]$|Engine(_[LR])?$|Fittings$|StabShaft_|Ventral_|FormationLights$|GunPod(_[LR])?$|Sleeves_[LR]$|LiftFanCase$|WindscreenFrame$|(Side)?BayDoor_)/;
/** Largest picture in a lite file: on what is seen up close, and on what is only seen from further away. */
const LITE = { near: 1024, far: 512 };
/** Positions are rounded to a fifth of a millimetre. The zeros this leaves pack well, and unlike whole numbers they need no extra scale on parts that move. */
const GRID = 4096;

function round(doc: Document): void {
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const a = p.getAttribute('POSITION'), v = a?.getArray(); if (a && v instanceof Float32Array) a.setArray(v.map((x) => Math.round(x * GRID) / GRID));
  }
}

type Matrix = Parameters<typeof transformPrimitive>[1];
/** Only for models with a `Hull`: the others have no such parts, or open their bays. */
function fuse(doc: Document): void {
  const nodes = doc.getRoot().listNodes(), hull = nodes.find((n) => n.getName() === 'Hull'), body = hull?.getMesh(); if (!hull || !body) return;
  const home = invert(hull.getWorldMatrix());
  for (const n of nodes) {
    const mesh = STILL.test(n.getName()) ? n.getMesh() : null; if (!mesh) continue; const to = multiply(home, n.getWorldMatrix());
    for (const p of mesh.listPrimitives()) {
      const own = p.clone(); for (const name of p.listSemantics()) own.setAttribute(name, p.getAttribute(name)!.clone()); if (p.getIndices()) own.setIndices(p.getIndices()!.clone()); transformPrimitive(own, to);
      const same = body.listPrimitives().find((o) => o.getMaterial() === p.getMaterial() && `${o.listSemantics().sort()}` === `${p.listSemantics().sort()}`);
      if (same) { body.removePrimitive(same); body.addPrimitive(joinPrimitives([same, own])); } else body.addPrimitive(own);
    }
    n.setMesh(null);
  }
}
/** Column by column, as in the file format. */
function multiply(a: Matrix, b: Matrix): Matrix { return Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0)) as Matrix; }
/** For a turn, a shift and one scale for all directions, which is all these models use. */
function invert(m: Matrix): Matrix {
  const k = m[0] ** 2 + m[1] ** 2 + m[2] ** 2, r = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]].map((v) => v / k), t = [0, 1, 2].map((i) => -(r[i] * m[12] + r[i + 3] * m[13] + r[i + 6] * m[14]));
  return [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, t[0], t[1], t[2], 1] as Matrix;
}

async function shrinkPictures(doc: Document, limit: number): Promise<void> {
  for (const t of doc.getRoot().listTextures()) {
    const from = t.getImage(); if (!from) continue; const { width = 0, height = 0 } = await sharp(from).metadata(), big = Math.max(width, height) > limit;
    if (!big && t.getMimeType() === 'image/webp') continue;
    const s = sharp(from); if (big) s.resize({ width: Math.round((width * limit) / Math.max(width, height)), kernel: 'lanczos3' });
    // Small strips hold exact colours, one for each part.
    const to = await s.webp(Math.min(width, height) <= 16 ? { lossless: true } : { quality: 86, smartSubsample: true, effort: 5 }).toBuffer();
    if (big || to.length < from.length) t.setImage(new Uint8Array(to)).setMimeType('image/webp');
  }
  if (doc.getRoot().listTextures().some((t) => t.getMimeType() === 'image/webp')) doc.createExtension(EXTTextureWebP).setRequired(true);
}

/** `file` is only looked at for its name. */
export async function packModel(file: string, data: Uint8Array, lite: boolean): Promise<Uint8Array> {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }), doc = (await io.readBinary(data)).setLogger(new Logger(Logger.Verbosity.ERROR));
  for (const n of doc.getRoot().listNodes()) if (UNSEEN.test(n.getName())) n.setMesh(null);
  fuse(doc); await shrinkPictures(doc, lite ? (/_lod\d/.test(file) ? LITE.far : LITE.near) : 4096); round(doc);
  await doc.transform(dedup({ propertyTypes: ['Accessor', 'Texture'] }), prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD)/, quantizeNormal: 10, quantizeTexcoord: 14 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return io.writeBinary(doc);
}
const packTexture = async (data: Uint8Array): Promise<Uint8Array> => sharp(data).resize(512, 512, { kernel: 'lanczos3', withoutEnlargement: true }).webp({ quality: 82, smartSubsample: true, effort: 5 }).toBuffer();

/** The same input gives the same output, so what has been packed before is kept beside the installed packages. */
async function kept(store: string, version: string, name: string, data: Uint8Array, make: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const at = `${store}${createHash('sha256').update(version).update(name).update(data).digest('hex')}`; if (existsSync(at)) return readFileSync(at);
  const made = await make(); writeFileSync(at, made); return made;
}

export async function packAll(out: string, say: (text: string) => void = () => {}): Promise<void> {
  const store = here('../node_modules/.cache/levelflight/'), version = readFileSync(here('./pack.ts'), 'utf8'), jobs: (() => Promise<void>)[] = []; let before = 0, full = 0, small = 0; mkdirSync(store, { recursive: true });
  for (const folder of ['models', 'textures']) {
    mkdirSync(`${out}/lite/${folder}`, { recursive: true });
    for (const f of readdirSync(`${out}/${folder}`)) {
      const path = `${out}/${folder}/${f}`, data = new Uint8Array(readFileSync(path)); before += data.length;
      jobs.push(async () => {
        const model = f.endsWith('.glb'), a = model ? await kept(store, version, `full ${f}`, data, () => packModel(f, data, false)) : data, b = await kept(store, version, `lite ${f}`, data, () => (model ? packModel(f, data, true) : packTexture(data)));
        if (model) writeFileSync(path, a); writeFileSync(`${out}/lite/${folder}/${f}`, b); full += a.length; small += b.length;
      });
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`; say(`Models and textures: ${mb(before)} packed into ${mb(full)}, and ${mb(small)} for phones`);
}

export const pack = (): Plugin => ({ name: 'levelflight-pack', apply: 'build', async closeBundle() { await packAll(here('./dist'), (t) => this.info(t)); } });
