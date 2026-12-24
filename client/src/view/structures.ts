/** Carriers and airfields, built in code and placed from the shared map data. */
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, ANGLE, CARRIERS, DECK_HEIGHT, DECK_OUTLINE, RUNWAY_LENGTH, SHIP_ID, STRUCTURES, WIRES, fromAngle, rng, v3 } from '@levelflight/shared';
import { type P3, loft, solid } from './geometry.ts';
import { SHIPS, type Ship } from './fleet.ts';
import { TEAM_COLOURS } from './palette.ts';
import { type Surface, type Surfaces, grain, surface } from './textures.ts';

export class Structures {
  /** Meshes that should cast and receive shadows when the player is close. */
  readonly casters: Mesh[] = [];
  /** The node that carries each ship, by ship id. */
  readonly shipRoots = new Map<number, TransformNode>();
  private spinners: { node: TransformNode; speed: number }[] = [];
  private mats = new Map<string, PBRMaterial>();
  private tiles = new Map<PBRMaterial, number>(); private scene: Scene; private surfaces: Surfaces;

  constructor(scene: Scene, surfaces: Surfaces) {
    this.scene = scene; this.surfaces = surfaces;
    SHIPS.forEach((s, i) => this.shipRoots.set(SHIP_ID + i, s.kind === 'carrier' ? this.carrier(s) : this.escort(s)));
    for (const a of AIRFIELDS) this.airfield(a);
  }
  update(dt: number): void { for (const s of this.spinners) s.node.rotation.y += s.speed * dt; }

  private mat(name: string, c: [number, number, number], rough = 0.8, metal = 0, glow?: [number, number, number], skin?: { name: Surface; metres: number }): PBRMaterial {
    let m = this.mats.get(name); if (m) return m;
    m = new PBRMaterial(name, this.scene); m.albedoColor = new Color3(...c); m.roughness = rough; m.metallic = metal; m.backFaceCulling = false; m.twoSidedLighting = true;
    if (glow) m.emissiveColor = new Color3(...glow);
    if (skin?.name === 'plate') { // Painted steel: the paint is even, only the seams and a little grime show
      const g = grain(this.scene, this.surfaces, 'plate', 1.7); if (g) { m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.8; m.detailMap.bumpLevel = 0.9; m.detailMap.roughnessBlendLevel = 0; } this.tiles.set(m, skin.metres);
    } else if (skin) { m.albedoTexture = surface(this.scene, skin.name); m.bumpTexture = surface(this.scene, `${skin.name}_n`, false); this.tiles.set(m, skin.metres); }
    this.mats.set(name, m); return m;
  }
  /** Lay textures out in metres, facing whichever way each point of the mesh faces. */
  private wrap(m: Mesh, tile: number): void {
    const p = m.getVerticesData('position')!, n = m.getVerticesData('normal')!, uv: number[] = [];
    for (let i = 0; i < p.length; i += 3) { const x = Math.abs(n[i]), y = Math.abs(n[i + 1]), z = Math.abs(n[i + 2]); if (y > x && y > z) uv.push(p[i] / tile, p[i + 2] / tile); else if (x > z) uv.push(p[i + 2] / tile, p[i + 1] / tile); else uv.push(p[i] / tile, p[i + 1] / tile); }
    m.setVerticesData('uv', uv);
  }
  private add(m: Mesh, mat: PBRMaterial, parent: TransformNode, x = 0, y = 0, z = 0): Mesh {
    const tile = this.tiles.get(mat); if (tile) this.wrap(m, tile); m.material = mat; m.parent = parent; m.position.set(x, y, z); m.isPickable = false; m.receiveShadows = true; this.casters.push(m); return m;
  }
  private box(w: number, h: number, l: number, mat: PBRMaterial, parent: TransformNode, x: number, y: number, z: number): Mesh {
    return this.add(CreateBox('box', { width: w, height: h, depth: l }, this.scene), mat, parent, x, y + h / 2, z);
  }
  private canvasMat(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, rough: number, skin: Surface, repeat: [number, number]): PBRMaterial {
    const t = new DynamicTexture(name, { width: w, height: h }, this.scene, true); draw(t.getContext() as unknown as CanvasRenderingContext2D); t.update(true); t.anisotropicFilteringLevel = 16;
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    const m = new PBRMaterial(name, this.scene); m.albedoTexture = t; m.metallic = 0; m.roughness = rough; m.backFaceCulling = false; m.twoSidedLighting = true; m.zOffset = -1;
    const g = grain(this.scene, this.surfaces, skin); if (g) { g.uScale = repeat[0]; g.vScale = repeat[1]; m.detailMap.isEnabled = true; m.detailMap.texture = g; m.detailMap.diffuseBlendLevel = 0.55; m.detailMap.bumpLevel = 0.8; m.detailMap.roughnessBlendLevel = 0; }
    return m;
  }

  private carrier({ x, z, heading, team }: Ship): TransformNode {
    const s = this.scene, root = new TransformNode('carrier', s); root.position.set(x, 0, z); root.rotation.y = heading;
    const grey = this.mat('hull', [0.2, 0.225, 0.25], 0.6, 0.1, undefined, { name: 'plate', metres: 16 }), light = this.mat('super', [0.25, 0.275, 0.295], 0.6, 0.1, undefined, { name: 'plate', metres: 13 }), dark = this.mat('darkmetal', [0.04, 0.045, 0.05], 0.5, 0.4);
    const accent = this.mat(`team${team}`, TEAM_COLOURS[team], 0.6), glass = this.mat('glass', [0.01, 0.015, 0.02], 0.08, 0);

    // Hull: narrow waterline, flared bow.
    const rings: P3[][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, zz = -156 + t * 318, bow = Math.max(0, (t - 0.72) / 0.28), stern = Math.max(0, (0.1 - t) / 0.1);
      const wl = 19 * (1 - bow ** 1.7) * (1 - stern * 0.25) + 0.3, dk = 21 * (1 - bow ** 2.6) * (1 - stern * 0.1) + 0.6, lean = bow * 12 - stern * 6;
      rings.push([[dk, 17.5, zz + lean], [wl, 3, zz], [wl * 0.8, -6, zz], [-wl * 0.8, -6, zz], [-wl, 3, zz], [-dk, 17.5, zz + lean]]);
    }
    this.add(loft('hull', s, rings), grey, root);
    const stripe = rings.map((r) => r.map(([px, , pz]) => [px * 1.01, 0, pz] as P3));
    const boot = this.mat('boot', [0.16, 0.025, 0.02], 0.7);
    this.add(loft('boot', s, stripe.map((r, i) => { const w = Math.abs(rings[i][1][0]) + 0.15, zz = rings[i][1][2]; return [[w, 2.2, zz], [w, -4, zz], [-w, -4, zz], [-w, 2.2, zz]] as P3[]; })), boot, root);

    // Deck outline, port (left) and starboard edges at stations along the ship.
    const st = DECK_OUTLINE;
    const top: P3[][] = [], side: P3[][] = [];
    const Y = DECK_HEIGHT, B = DECK_HEIGHT - 3;
    for (let i = 0; i < st.length - 1; i++) {
      const [z0, l0, r0] = st[i], [z1, l1, r1] = st[i + 1];
      top.push([[l0, Y, z0], [l1, Y, z1], [r1, Y, z1]], [[l0, Y, z0], [r1, Y, z1], [r0, Y, z0]]);
      side.push([[l0, Y, z0], [l0 * 0.9, B, z0], [l1, Y, z1]], [[l1, Y, z1], [l0 * 0.9, B, z0], [l1 * 0.9, B, z1]], [[r0, Y, z0], [r1, Y, z1], [r0 * 0.9, B, z0]], [[r1, Y, z1], [r1 * 0.9, B, z1], [r0 * 0.9, B, z0]]);
      side.push([[l0 * 0.9, B, z0], [r1 * 0.9, B, z1], [l1 * 0.9, B, z1]], [[l0 * 0.9, B, z0], [r0 * 0.9, B, z0], [r1 * 0.9, B, z1]]);
    }
    const [za, la, ra] = st[0], [zb, lb, rb] = st.at(-1)!;
    side.push([[la, Y, za], [ra, Y, za], [ra * 0.9, B, za]], [[la, Y, za], [ra * 0.9, B, za], [la * 0.9, B, za]], [[lb, Y, zb], [rb * 0.9, B, zb], [rb, Y, zb]], [[lb, Y, zb], [lb * 0.9, B, zb], [rb * 0.9, B, zb]]);
    this.add(solid('deckside', s, side), grey, root);
    const deck = this.canvasMat(`deck${team}`, 1024, 4096, (c) => this.paintDeck(c, team), 0.9, 'asphalt', [84 / 5, 336 / 5]);
    deck.zOffset = 0;
    this.add(solid('deck', s, top, ([px, , pz]) => [(px + 42) / 84, (pz + 168) / 336]), deck, root);

    // Island
    const ix = 28, iz = -30;
    this.box(12, 12, 44, light, root, ix, Y, iz); this.box(11, 7, 32, light, root, ix, Y + 12, iz + 2); this.box(12.4, 3, 33, glass, root, ix, Y + 14.6, iz + 2);
    this.box(9, 6, 18, light, root, ix, Y + 19, iz + 3); this.box(9.6, 2.2, 18.6, glass, root, ix, Y + 21.4, iz + 3); this.box(12.3, 2.4, 44.3, accent, root, ix, Y + 8, iz);
    this.add(CreateCylinder('mast', { height: 24, diameterTop: 0.7, diameterBottom: 2.4, tessellation: 8 }, s), light, root, ix, Y + 36, iz - 2);
    for (const [w, yy] of [[13, 37], [9, 41], [5, 45]]) this.box(w, 0.5, 0.6, light, root, ix, Y + yy, iz - 2);
    const radar = new TransformNode('radar', s); radar.parent = root; radar.position.set(ix, Y + 27.5, iz + 9); this.box(9, 4, 0.7, dark, radar, 0, 0, 0); this.box(0.8, 2.5, 0.8, dark, radar, 0, -2.5, 0); this.spinners.push({ node: radar, speed: 1.1 });
    this.box(6, 7, 9, light, root, ix, Y + 19, iz - 13); this.box(5, 1.2, 8, dark, root, ix, Y + 26, iz - 13);
    // Elevators, sponsons, defensive guns, life-raft racks
    for (const ez of [52, 6, -96]) this.box(12, 1.6, 21, this.mat('lift', [0.09, 0.1, 0.11], 0.9), root, 39, Y - 1.62, ez);
    for (const [gx, gz] of [[-30, 98], [27, 118], [-33, -120], [31, -112]]) { this.box(7, 1.5, 9, grey, root, gx, Y - 4.4, gz); this.add(CreateCylinder('gun', { height: 3.4, diameter: 2.6, tessellation: 12 }, s), light, root, gx, Y - 1.4, gz); this.box(0.5, 0.5, 4, dark, root, gx, Y - 1, gz + 2.5); }
    // Tow tractors
    const yellow = this.mat('yellow', [0.75, 0.48, 0.03], 0.55); for (const [tx, tz, r] of [[17, -62, 0.4], [20, -70, 1.3], [24, 20, 2]]) { const t = this.box(2.2, 1.4, 4, yellow, root, tx, Y, tz); t.rotation.y = r; }
    return root;
  }

  private escort({ x, z, heading }: Ship): TransformNode {
    const s = this.scene, root = new TransformNode('escort', s); root.position.set(x, 0, z); root.rotation.y = heading;
    const grey = this.mat('hull', [0, 0, 0]), light = this.mat('super', [0, 0, 0]), dark = this.mat('darkmetal', [0, 0, 0]), glass = this.mat('glass', [0, 0, 0]);
    const rings: P3[][] = []; for (let i = 0; i <= 10; i++) { const t = i / 10, zz = -70 + t * 146, b = Math.max(0, (t - 0.55) / 0.45), w = 8.6 * (1 - b ** 2) + 0.2; rings.push([[w + b * 1.4, 7 + b * 4, zz + b * 5], [w * 0.85, 0, zz], [w * 0.6, -4, zz], [-w * 0.6, -4, zz], [-w * 0.85, 0, zz], [-w - b * 1.4, 7 + b * 4, zz + b * 5]]); }
    this.add(loft('escort', s, rings), grey, root); this.box(14, 0.6, 118, this.mat('lift', [0, 0, 0]), root, 0, 6.8, -12);
    this.box(13, 9, 26, light, root, 0, 7, 12); this.box(11, 4, 14, light, root, 0, 16, 14); this.box(11.3, 1.6, 14.3, glass, root, 0, 17.6, 14); this.box(12, 7, 22, light, root, 0, 7, -28);
    this.add(CreateCylinder('mast', { height: 18, diameterTop: 0.4, diameterBottom: 2, tessellation: 6 }, s), light, root, 0, 28, 8);
    for (const zz of [-3, -24]) this.box(5, 5, 7, dark, root, 0, 14, zz); this.box(4, 3, 5, light, root, 0, 8.5, 44); this.box(0.5, 0.5, 7, dark, root, 0, 10, 49);
    return root;
  }

  /** Flight deck markings, painted once onto a texture. Canvas is 84 m wide by 336 m long, bow at the top. */
  private paintDeck(c: CanvasRenderingContext2D, team: 0 | 1): void {
    const W = 1024, H = 4096, px = W / 84, r = rng(3 + team), X = (m: number) => (m + 42) * px, Z = (m: number) => H - ((m + 168) / 336) * H;
    c.fillStyle = '#4b5054'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${r() < 0.6 ? '20,22,24' : '120,124,126'},${r() * 0.07})`; c.fillRect(r() * W, r() * H, 6 + r() * 60, 20 + r() * 260); }
    for (let i = 0; i < 42; i++) { c.strokeStyle = 'rgba(15,16,18,0.14)'; c.lineWidth = 3 + r() * 5; c.beginPath(); const a = X(-20 + r() * 16); c.moveTo(a, Z(-150 + r() * 40)); c.lineTo(a - 70 + r() * 20, Z(40)); c.stroke(); }
    const line = (x0: number, z0: number, x1: number, z1: number, w: number, col: string, dash: number[] = []) => { c.strokeStyle = col; c.lineWidth = w * px; c.setLineDash(dash.map((d) => d * px)); c.beginPath(); c.moveTo(X(x0), Z(z0)); c.lineTo(X(x1), Z(z1)); c.stroke(); c.setLineDash([]); };
    // Angled landing area
    line(-1, -158, -27, 48, 0.9, '#e9e7df'); line(-24, -158, -40, 30, 0.9, '#e9e7df'); line(-12.5, -158, -33.5, 40, 0.8, '#f3c21b', [9, 6]); line(-2, -158, -23.5, -158, 1.1, '#e9e7df');
    for (const w of WIRES) for (const [d, t, col] of [[0, 0.7, 'rgba(15,17,18,0.55)'], [-1.6, 0.16, '#b9bbbb']] as const) { const p = fromAngle(v3(-ANGLE.halfWidth, 0, w + d)), q = fromAngle(v3(ANGLE.halfWidth, 0, w + d)); line(p.x, p.z, q.x, q.z, t, col); }
    // Catapults and blast deflectors
    for (const [cx, cz] of [[-9, -28], [11, 12]]) { line(cx, cz, cx, 160, 1.9, '#33373a'); line(cx, cz, cx, 160, 0.4, '#0c0d0e'); line(cx - 2, cz, cx - 2, 160, 0.18, '#e9e7df'); line(cx + 2, cz, cx + 2, 160, 0.18, '#e9e7df'); line(cx - 6, cz - 14, cx + 6, cz - 14, 3.4, '#6d6a62'); line(cx - 6, cz - 12, cx + 6, cz - 12, 0.5, '#c9402f'); }
    // Foul line, elevator outlines
    line(17, -150, 19, 60, 0.5, '#c9402f', [3, 1.5]); c.strokeStyle = '#f3c21b'; c.lineWidth = 0.4 * px; for (const ez of [52, 6, -96]) c.strokeRect(X(26), Z(ez + 11), 12 * px, 22 * (H / 336));
    // Hull number
    c.save(); c.translate(X(0), Z(128)); c.scale(1, H / 336 / px); c.fillStyle = '#e9e7df'; c.font = '700 260px "Big Shoulders Stencil", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(team ? '27' : '14', 6, 0); c.restore();
  }

  private airfield(a: (typeof AIRFIELDS)[number]): void {
    const s = this.scene, root = new TransformNode('airfield', s); root.position.set(a.x, a.elevation, a.z); root.rotation.y = a.heading;
    const L = RUNWAY_LENGTH;
    const strip = this.canvasMat(`runway${a.team}`, 512, 4096, (c) => {
      const W = 512, H = 4096, r = rng(9); c.fillStyle = '#46484a'; c.fillRect(0, 0, W, H); for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '20,20,22' : '110,110,108'},${r() * 0.09})`; c.fillRect(r() * W, r() * H, 10 + r() * 90, 10 + r() * 160); }
      for (const e of [0, 1]) for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(12,12,14,0.10)'; c.fillRect(150 + r() * 200, e ? 260 + r() * 500 : H - 760 + r() * 500, 9, 160); }
      c.fillStyle = '#e6e4dc'; c.fillRect(18, 0, 9, H); c.fillRect(W - 27, 0, 9, H); for (let y = 330; y < H - 330; y += 130) c.fillRect(W / 2 - 5, y, 10, 74);
      for (const e of [30, H - 190]) for (let i = 0; i < 8; i++) c.fillRect(56 + i * 52, e, 28, 160);
      for (const e of [560, 760, H - 640, H - 840]) { c.fillRect(120, e, 40, 80); c.fillRect(W - 160, e, 40, 80); }
      c.font = '700 150px "Big Shoulders Stencil", sans-serif'; c.textAlign = 'center'; c.save(); c.scale(1, 0.7); c.fillText(a.team ? '27' : '09', W / 2, (H - 230) / 0.7); c.restore();
    }, 0.88, 'asphalt', [62 / 6, RUNWAY_LENGTH / 6]);
    const g = CreateGround('runway', { width: 62, height: L, subdivisions: 1 }, s); this.add(g, strip, root, 0, 0.35, 0);
    const con = this.mat('apron', [0.78, 0.78, 0.75], 0.9, 0, undefined, { name: 'concrete', metres: 14 }), tar = this.mat('taxi', [0.85, 0.86, 0.88], 0.92, 0, undefined, { name: 'asphalt', metres: 7 });
    const slab = (w: number, l: number, m: PBRMaterial, x: number, z: number, y = 0.2) => this.add(CreateGround('slab', { width: w, height: l }, s), m, root, x, y, z);
    slab(24, L - 120, tar, 90, 0); for (const z of [-L / 2 + 75, -280, 120, L / 2 - 75]) slab(60, 24, tar, 60, z, 0.24); slab(110, 560, con, 155, -230, 0.22); slab(80, 130, con, 180, 130, 0.22); slab(130, 170, con, 232, 370, 0.22); slab(90, 24, tar, -70, -90, 0.24); slab(60, 460, con, -165, -90, 0.22);

    const wall = this.mat('hangarwall', [0.95, 0.98, 0.93], 0.7, 0.1, undefined, { name: 'iron', metres: 5 }), roof = this.mat('hangarroof', [0.62, 0.72, 0.68], 0.5, 0.3, undefined, { name: 'iron', metres: 6 }), door = this.mat('hangardoor', [0.1, 0.11, 0.12], 0.7), conc = this.mat('bunker', [0.85, 0.84, 0.78], 0.93, 0, undefined, { name: 'concrete', metres: 9 }), light = this.mat('super', [0, 0, 0]), glass = this.mat('glass', [0, 0, 0]), dark = this.mat('darkmetal', [0, 0, 0]), accent = this.mat(`team${a.team}`, TEAM_COLOURS[a.team], 0.6);
    for (const b of STRUCTURES) {
      if (b.team !== a.team || b.kind === 'hull' || b.kind === 'island') continue;
      const n = new TransformNode(b.kind, s); n.position.set(b.pos.x, b.pos.y, b.pos.z); n.rotation.y = b.heading; const { x: w, y: h, z: l } = b.size;
      if (b.kind === 'hangar') {
        const arch: P3[] = Array.from({ length: 13 }, (_, i) => { const t = (i / 12) * Math.PI; return [Math.cos(t) * w / 2, Math.sin(t) ** 0.8 * h * 0.55 + h * 0.45, 0]; }); const sec: P3[] = [...arch, [-w / 2, 0, 0], [w / 2, 0, 0]];
        this.add(loft('hangar', s, [sec.map(([p, q]) => [p, q, -l / 2] as P3), sec.map(([p, q]) => [p, q, l / 2] as P3)], false), roof, n);
        for (const e of [-1, 1]) this.add(solid('gable', s, sec.map((p, i) => { const q = sec[(i + 1) % sec.length]; return [[0, h * 0.4, e * l / 2], [p[0], p[1], e * l / 2], [q[0], q[1], e * l / 2]] as P3[]; })), wall, n);
        this.box(w * 0.78, h * 0.62, 0.6, door, n, 0, 0, l / 2); this.box(w * 0.8, 1.4, 1, accent, n, 0, h * 0.63, l / 2);
      } else if (b.kind === 'tower') {
        this.box(9, h * 0.72, 9, conc, n, 0, 0, 0); this.add(CreateCylinder('cab', { height: 7, diameterTop: 17, diameterBottom: 12, tessellation: 8 }, s), glass, n, 0, h * 0.72 + 3.5, 0); this.add(CreateCylinder('cap', { height: 1.6, diameter: 18, tessellation: 8 }, s), light, n, 0, h * 0.72 + 7.8, 0); this.box(10, 2, 10, accent, n, 0, h * 0.6, 0); this.box(0.4, 9, 0.4, dark, n, 0, h * 0.72 + 8, 0); this.box(24, 8, 30, conc, n, -2, 0, -16);
      } else if (b.kind === 'radar') {
        this.box(14, 12, 14, conc, n, 0, 0, 0); const d = new TransformNode('dish', s); d.parent = n; d.position.y = 13; this.box(1.4, 6, 1.4, dark, d, 0, 0, 0);
        const rings: P3[][] = [0, 0.4, 0.7, 1].map((t) => Array.from({ length: 18 }, (_, i) => { const q = (i / 18) * 6.283; return [Math.cos(q) * (0.1 + t * 10), 8 + Math.sin(q) * (0.1 + t * 6), t * t * 3.5] as P3; })); this.add(loft('dish', s, rings, false), light, d); this.spinners.push({ node: d, speed: 0.7 });
      } else if (b.kind === 'tank') {
        this.add(CreateCylinder('tank', { height: h * 0.8, diameter: w * 0.9, tessellation: 28 }, s), light, n, 0, h * 0.4, 0); this.add(CreateSphere('dome', { diameterX: w * 0.9, diameterZ: w * 0.9, diameterY: h * 0.36, segments: 10, slice: 0.5 }, s), light, n, 0, h * 0.8, 0);
      } else if (b.kind === 'bunker') { const sec: P3[] = [[w / 2, 0, 0], [w / 2 * 0.72, h, 0], [-w / 2 * 0.72, h, 0], [-w / 2, 0, 0]]; this.add(loft('bunker', s, [sec.map(([p, q]) => [p, q, -l / 2] as P3), sec.map(([p, q]) => [p, q, l / 2] as P3)]), conc, n); this.box(w * 0.5, h * 0.7, 0.8, dark, n, 0, 0, l / 2); }
    }
    // Runway edge lights
    const lampW = this.mat('lamp', [1, 0.9, 0.6], 1, 0, [3.2, 2.4, 1.2]);
    for (let z = -L / 2; z <= L / 2; z += 75) for (const x of [-33, 33]) this.box(0.7, 0.7, 0.7, lampW, root, x, 0.2, z);
  }
  /** World position of a point in a carrier's own axes, for the menu shot. */
  static onDeck(team: 0 | 1, x: number, y: number, z: number): Vector3 {
    const c = CARRIERS[team], cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    return new Vector3(c.x + x * cs + z * sn, DECK_HEIGHT + y, c.z - x * sn + z * cs);
  }
}
