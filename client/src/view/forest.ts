/** Trees as crossed painted cards, grouped into tiles so distant and hidden ones cost nothing. */
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, CLEARINGS, CLEARING_RADIUS, HALF, STRUCTURES, type Terrain, insideStructure, rng } from '@levelflight/shared';

/** Left half a spruce, under snow or not, right half a broadleaf, each drawn as light needles over dark ones. */
function paint(c: CanvasRenderingContext2D, W: number, H: number, snowy: boolean): void {
  const r = rng(12), half = W / 2; c.clearRect(0, 0, W, H); c.lineCap = 'round';
  const green = (l: number, warm: number) => `rgb(${Math.min(255, (92 + warm * 30) * l) | 0},${Math.min(255, (120 + warm * 20) * l) | 0},${(62 * l) | 0})`;
  c.fillStyle = '#3a2f22'; c.fillRect(half * 0.485, H * 0.8, half * 0.03, H * 0.2);
  for (let layer = 0; layer < 30; layer++) { // From the ground up so upper branches overlap lower ones
    const t = layer / 29, y = H * (0.93 - t * 0.88), reach = half * 0.46 * (1 - t) ** 0.85 * (0.82 + r() * 0.3) + 4;
    for (let i = 0; i < 74; i++) { const s = (r() * 2 - 1), x = half / 2 + s * reach * r() ** 0.35, droop = Math.abs(x - half / 2) * 0.34, l = 0.45 + r() * 0.5 + t * 0.25 - (r() < 0.4 ? 0.25 : 0); c.strokeStyle = snowy && r() < 0.62 ? `rgb(${[222, 230, 240].map((q) => (q * Math.min(1, 0.55 + l * 0.5)) | 0)})` : green(Math.max(0.3, l) * (snowy ? 0.8 : 1), r() * 0.5); c.lineWidth = 2 + r() * 3.5; c.beginPath(); c.moveTo(x, y + droop + (r() - 0.5) * 14); c.lineTo(x + Math.sign(s) * (7 + r() * 13), y + droop + 5 + r() * 12); c.stroke(); }
  }
  const cx = half * 1.5; c.fillStyle = '#41352a'; c.fillRect(cx - half * 0.025, H * 0.62, half * 0.05, H * 0.38);
  for (let i = 0; i < 2300; i++) { const a = r() * 6.283, d = Math.sqrt(r()), lump = 0.84 + 0.16 * Math.sin(a * 5 + 1), x = cx + Math.cos(a) * d * half * 0.44 * lump, y = H * 0.44 + Math.sin(a) * d * H * 0.34 * lump, l = 0.5 + r() * 0.35 + (0.5 - (y / H - 0.1) * 0.75) * 0.6; c.fillStyle = green(Math.max(0.35, l) * 1.1, r()); c.beginPath(); c.ellipse(x, y, 4 + r() * 8, 3 + r() * 5, r() * 3, 0, 7); c.fill(); }
}

export function plantForest(scene: Scene, terrain: Terrain, count: number, wooded: (x: number, z: number, y: number) => number, sunAt: (x: number, z: number) => number, snowy = false): void {
  const S = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = S; const ctx = canvas.getContext('2d', { willReadFrequently: true })!; paint(ctx, S, S, snowy);
  // Give the clear pixels a leaf colour too, or the smaller mipmaps fade towards black.
  const px = ctx.getImageData(0, 0, S, S).data; for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 90) { const l = snowy ? [138, 150, 146] : [62, 84, 42]; for (let k = 0; k < 3; k++) px[i + k] = l[k]; }
  const t = RawTexture.CreateRGBATexture(px, S, S, scene, true, true, Texture.TRILINEAR_SAMPLINGMODE); t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
  const mat = new PBRMaterial('trees', scene); mat.metallic = 0; mat.roughness = 1; mat.specularIntensity = 0; mat.albedoTexture = t; mat.useAlphaFromAlbedoTexture = false; mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST; mat.alphaCutOff = 0.32; mat.backFaceCulling = false; mat.environmentIntensity = 1;
  const card = (kind: 0 | 1): Mesh => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], w = kind ? 5.6 : 4.9, h = kind ? 11.5 : 16;
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI, c = Math.cos(a), s = Math.sin(a), b = pos.length / 3; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(c * x * w, y * h - 0.6, s * x * w); const l = Math.hypot(0.75, 0.75); nor.push((c * x * 0.75) / l, 0.75 / l, (s * x * 0.75) / l); uv.push(kind * 0.5 + 0.004 + ((x + 1) / 2) * 0.492, y); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const m = new Mesh('trees', scene), d = new VertexData(); d.positions = pos; d.normals = nor; d.uvs = uv; d.indices = idx; d.applyToMesh(m); m.material = mat; m.isPickable = false; return m;
  };
  const r = rng(77), cells = new Map<string, { m: number[]; c: number[] }>(), Q = new Quaternion(), M = Matrix.Identity(); let made = 0;
  for (let i = 0; i < count * 14 && made < count; i++) {
    const x = (r() - 0.5) * 2 * (HALF - 200), z = (r() - 0.5) * 2 * (HALF - 200), y = terrain.height(x, z); if (y < 7 || y > 780) continue;
    if (wooded(x, z, y) < 0.12 + r() * 0.45 && r() > 0.035) continue;
    if (Math.hypot(terrain.height(x + 12, z) - y, terrain.height(x, z + 12) - y) > 13) continue;
    if (AIRFIELDS.some((a) => Math.abs(x - a.x) < 880 && Math.abs(z - a.z) < 330) || CLEARINGS[terrain.map].some((c) => Math.hypot(x - c.x, z - c.z) < CLEARING_RADIUS + 8) || terrain.surface(x, z) > y + 1 || STRUCTURES.some((s) => insideStructure(s, { x, y: s.pos.y + 1, z }, 12))) continue;
    const kind = r() < (snowy ? 0 : Math.max(0, 0.6 - y / 420)) ? 1 : 0, s = 0.65 + r() * 0.75, key = `${kind}:${Math.floor((x + HALF) / 1100)}:${Math.floor((z + HALF) / 1100)}`, l = (0.62 + r() * 0.45) * (kind ? 0.72 : 1) * (0.4 + 0.6 * sunAt(x, z)), warm = r() * 0.18;
    Matrix.ComposeToRef(new Vector3(s, s * (0.85 + r() * 0.35), s), Quaternion.RotationYawPitchRollToRef(r() * 6.28, 0, 0, Q), new Vector3(x, y, z), M);
    let cell = cells.get(key); if (!cell) cells.set(key, (cell = { m: [], c: [] })); M.copyToArray(cell.m, cell.m.length); cell.c.push(l * (1 + warm), l, l * (1 - warm), 1); made++;
  }
  for (const [key, cell] of cells) { const m = card(key[0] === '1' ? 1 : 0); m.thinInstanceSetBuffer('matrix', new Float32Array(cell.m), 16, true); m.thinInstanceSetBuffer('color', new Float32Array(cell.c), 4, true); m.thinInstanceRefreshBoundingInfo(); m.addLODLevel(6500, null); }
}
