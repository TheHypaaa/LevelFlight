/** Engine, camera, post-processing and the moving things. Knows nothing about rules or networking. */
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
import { RenderingGroup } from '@babylonjs/core/Rendering/renderingGroup';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { Scene } from '@babylonjs/core/scene';
import { boomGoal } from './boom.ts';
import { DT, isLarge, clamp, type CourseId, COURSES, COURSE_IDS, courseOn, MODE, WEAPONS, type Loadout, preset, fromBay, footing, type BombDrop, type MapId, type SkyId, SHIPS, useMap, groundIn, shipsIn, subsIn, smoothstep, lerp3, lookRotation, qInv, qMul, v3, type JetId, JETS, unrotate, isCrewed, type JetSnap, barrel, muzzle, type Turret, type MissileSnap, type Quat, type Snapshot, SITE_ID, isSite, type Team, type Terrain, type Vec3, type Pose } from '@levelflight/shared';
import { Bases } from './bases.ts';
import { MissileSites } from './missileSites.ts';
import { CourseView } from './course.ts';
import { Cockpit, type Flight, SEATS, type Sight } from './cockpit.ts';
import { Effects } from './effects.ts';
import { Environment, type Quality } from './environment.ts';
import { JetLibrary, type JetModel, MODEL_FILES, type Motion, SHAPES } from './jets.ts';
import { FlightDeck } from './flightdeck.ts';
import { Glass } from './glass.ts';
import { Projection } from './projection.ts';
import { HEAT, MODES, SUN, SeeThrough, teachHeat } from './heat.ts';
import { ShipFates } from './shipfate.ts';
import { DeckFight } from './deckfight.ts';
import { Ships } from './ships.ts';
import { Subs } from './subs.ts';
import type { Hands } from './soldiers.ts';
import { Armoury, type Rack } from './stores.ts';
import { Phantom } from './phantom.ts';
import { Structures } from './structures.ts';
import { Wrecks } from './wrecks.ts';
import { Adapt, STEPS } from './adapt.ts';
import { AIR } from './palette.ts';
import type { Level } from '../device.ts';
import type { Surfaces } from './textures.ts';

interface Picture extends Quality { scale: number; ground: number; sharp: number; msaa: number; bloom: boolean; /** Pixels across the shadow picture. */ shade: number; /** Full models for every jet, not only the pilot's own. */ allJets: boolean; /** Files with smaller pictures. */ lite: boolean }
export const QUALITY: Record<Level, Picture> = {
  low: { trees: 5000, houses: 1500, clouds: 1, rain: 500, shadows: false, mirror: false, ground: 512, sharp: 2, scale: 1.5, msaa: 1, bloom: false, shade: 1024, land: 0.6, allJets: false, lite: true },
  medium: { trees: 34000, houses: 7000, clouds: 3, rain: 1200, shadows: true, mirror: true, ground: 1024, sharp: 4, scale: 1, msaa: 2, bloom: true, shade: 2048, land: 1, allJets: true, lite: false },
  high: { trees: 70000, houses: 14000, clouds: 4, rain: 1800, shadows: true, mirror: true, ground: 1024, sharp: 8, scale: 1, msaa: 4, bloom: true, shade: 2048, land: 1, allJets: true, lite: false },
};
/** The same level on a phone or tablet: a smaller screen forgives more, and there is far less memory. */
export const pictureFor = (level: Level, phone: boolean): Picture => { const q = QUALITY[level]; return phone ? { ...q, trees: Math.round(q.trees * 0.45), houses: Math.round(q.houses * 0.45), clouds: Math.max(1, q.clouds - 1), ground: 512, shade: 1024, land: Math.min(q.land, level === 'high' ? 0.8 : 0.6), allJets: false, lite: true } : q; };

/** Babylon's own setter makes it look at every material again, which takes several times as long as the rest of a frame. A storm changes the value every frame. */
const expose = (c: ImageProcessingConfiguration, to: number): void => { (c as unknown as { _exposure: number })._exposure = to; };
/** Seconds a weapon bay stays open after a shot. */
const BAY_OPEN = 1.6;
/** Seconds in which the picture in the visor fades in or out. */
const THERMAL_FADE = 0.22;
teachHeat();
interface JetView { /** How many of the jet's files it was made from. */ detail: number; type: JetId; team: Team; paint: string; model: JetModel; last: Quat | null; motion: Motion; /** As last seen flying. */ seen: JetSnap | null; /** Shot down, and about to be a wreck. */ doomed: boolean; /** What hangs under it, and the loadout that is. */ rack: Rack | null; hung: string; /** Until when its weapon bay stays open. */ bayUntil?: number }

export class Stage {
  readonly engine: Engine; readonly scene: Scene; readonly camera: FreeCamera;
  readonly effects: Effects; readonly environment: Environment; readonly wrecks: Wrecks;
  /** The material behind the menus and the HUD. */
  readonly glass: Glass;
  private jets = new Map<number, JetView>(); private library: JetLibrary; private structures: Structures; readonly ships: Ships; readonly subs: Subs; readonly fight: DeckFight; readonly bases: Bases; readonly sites: MissileSites; private around: JetSnap[] = []; private fates: ShipFates; private deck: FlightDeck; private cockpits = new Map<JetId, Cockpit>();
  private armoury: Armoury; private missiles = new Map<number, AbstractMesh>();
  private shadow: ShadowGenerator | null = null; private pipeline: DefaultRenderingPipeline;
  private adapt: Adapt; private q: Picture; /** The device can't keep up at this level, whatever is left out. */ onStruggle: () => void = () => {}; /** Everything has been loaded. */ settled = false;
  private ring: Mesh | null = null; private courses = new Map<CourseId, CourseView>(); private course: CourseView | null = null;
  /** The pilot's own best lap in a time trial. */
  readonly phantom: Phantom;
  private bombs: { mesh: InstancedMesh; drop: BombDrop; age: number; fall: number }[] = []; private terrain: Terrain; private bay = 0; private droppedAt = -99;
  time = 0;
  /** What to show inside the visor instead of the cockpit's walls. Only while looking out of a cockpit with a helmet display. */
  sight: Sight | null = null; private seated: Cockpit | null = null; private through: SeeThrough; private projection: Projection | null = null;
  /** Catching up unseen, before a cut in a replay. */
  hushed = false;

  readonly map: MapId; readonly sky: SkyId; readonly level: Level;
  /** Pass the engine of the stage this one replaces, if there is one. A page gets a single engine. */
  constructor(canvas: HTMLCanvasElement, terrain: Terrain, level: Level, phone: boolean, surfaces: Surfaces, engine?: Engine, sky: SkyId = 'day') {
    const q = (this.q = pictureFor(level, phone)); this.level = level; this.terrain = terrain; this.map = terrain.map; this.sky = sky; useMap(terrain.map);
    this.engine = engine ?? new Engine(canvas, false, { preserveDrawingBuffer: false, stencil: false, powerPreference: 'high-performance', audioEngine: false });
    this.engine.setHardwareScalingLevel(q.scale / Math.min(window.devicePixelRatio || 1, 1.5));
    const s = (this.scene = new Scene(this.engine)); s.skipPointerMovePicking = true; s.skipPointerDownPicking = true; s.skipPointerUpPicking = true;
    s.detachControl(); // Babylon's own input cancels every press on the canvas, and then the game gets no clicks or mouse movement while the mouse is not captured
    s.autoClear = true;
    s.setRenderingOrder(0, RenderingGroup.frontToBackSortCompare); // Hidden ground is the costliest thing to draw
    const c = (this.camera = new FreeCamera('eye', new Vector3(0, 400, 0), s)); c.minZ = 2; c.maxZ = 60000; c.fov = 1.0; c.rotationQuaternion = Quaternion.Identity(); c.inputs.clear();
    this.environment = new Environment(s, terrain, q, surfaces, sky); this.structures = new Structures(s, surfaces); this.ships = new Ships(s, surfaces, q.lite ? 2 : q.sharp); this.subs = new Subs(s, this.ships); this.fight = new DeckFight(s, this.ships); this.bases = new Bases(s, surfaces); this.sites = new MissileSites(s, this.bases); this.deck = new FlightDeck(s, this.ships.roots); this.library = new JetLibrary(s); this.effects = new Effects(s); this.fates = new ShipFates(this.ships.roots, this.effects); this.wrecks = new Wrecks(s, terrain, this.effects);
    this.armoury = new Armoury(s); this.phantom = new Phantom(s, this.library, this.dimmed); this.through = new SeeThrough(s, q.msaa); HEAT.on = 0;

    if (q.shadows) {
      const sun = this.environment.sun; sun.autoUpdateExtends = false; sun.autoCalcShadowZBounds = false; sun.shadowMinZ = 1; sun.shadowMaxZ = 1600;
      sun.orthoLeft = sun.orthoBottom = -190; sun.orthoRight = sun.orthoTop = 190;
      const g = (this.shadow = new ShadowGenerator(q.shade, sun)); g.usePercentageCloserFiltering = true; g.bias = 0.0012 * (2048 / q.shade); g.normalBias = 0.02 * (2048 / q.shade); /* Larger dots need more, or flat ground gets stripes */ g.darkness = 0.12;
      for (const m of [...this.structures.casters, ...this.deck.casters, ...this.bases.casters, ...this.sites.casters]) g.addShadowCaster(m, false);
      // The shadows cover a small patch around the pilot. Without this, everything on the map would be drawn into it.
      const near: AbstractMesh[] = [], reach = 270, d = AIR.dir; g.getShadowMap()!.getCustomRenderList = (_, all) => {
        near.length = 0; for (const m of all ?? []) { const b = m.getBoundingInfo().boundingSphere, x = b.centerWorld.x - this.focus.x, y = b.centerWorld.y - this.focus.y, z = b.centerWorld.z - this.focus.z, along = x * d.x + y * d.y + z * d.z, r = reach + b.radiusWorld; if (x * x + y * y + z * z - along * along < r * r) near.push(m); } return near;
      };
    }
    this.adapt = new Adapt(STEPS.filter((x) => x === 'scale' || (x === 'mirror' ? q.mirror : q.shadows)), (step, on) => {
      if (step === 'scale') this.engine.setHardwareScalingLevel(this.engine.getHardwareScalingLevel() * (on ? 1.2 : 1 / 1.2)); else if (step === 'mirror') this.environment.simplify(on); else this.environment.sun.shadowEnabled = !on;
    }, () => this.onStruggle());
    const p = (this.pipeline = new DefaultRenderingPipeline('post', true, s, [c]));
    p.samples = q.msaa; p.fxaaEnabled = true; p.bloomEnabled = q.bloom; p.bloomThreshold = 1.0; p.bloomWeight = 0.38; p.bloomKernel = 72; p.bloomScale = 0.5;
    p.imageProcessing.toneMappingEnabled = true; p.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; p.imageProcessing.exposure = AIR.exposure; p.imageProcessing.contrast = 1.12;
    p.imageProcessing.vignetteEnabled = true; p.imageProcessing.vignetteWeight = 1.6; p.imageProcessing.vignetteStretch = 0.4;
    this.glass = new Glass(s, c); // After the pipeline, so it works on the finished picture
    for (const t of s.textures) t.anisotropicFilteringLevel = Math.min(t.anisotropicFilteringLevel, q.sharp);
    if (!engine) window.addEventListener('resize', () => this.engine.resize());
  }
  /** A hoop to fly through, facing along `dir`. Null hides it. */
  placeRing(at: Vec3 | null, dir: Vec3 = { x: 0, y: 0, z: 1 }, radius = 70): void {
    if (!at) { this.ring?.setEnabled(false); return; }
    if (!this.ring) {
      const r = (this.ring = CreateTorus('ring', { diameter: 2, thickness: 0.09, tessellation: 64 }, this.scene)); r.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2)); r.isPickable = false;
      const m = new PBRMaterial('ring', this.scene); m.albedoColor = new Color3(0.9, 0.55, 0.02); m.emissiveColor = new Color3(0.95, 0.5, 0.02); m.metallic = 0; m.roughness = 0.6; r.material = m;
    }
    this.ring.setEnabled(true); this.ring.scaling.setAll(radius); this.ring.position.set(at.x, at.y, at.z); this.ring.lookAt(new Vector3(at.x + dir.x, at.y + dir.y, at.z + dir.z));
  }
  /** How bright things that glow by themselves are drawn under this sky. */
  private get dimmed(): number { return { day: 1, storm: 0.75, changing: 0.85, sunset: 0.6, night: 0.42 }[this.sky]; }
  /** Mark out a race course, or none. */
  showCourse(id: CourseId | null): void {
    if ((this.course?.course.id ?? null) === id) return; this.course?.show(false); this.course = null; if (!id) return;
    let v = this.courses.get(id); if (!v) { this.courses.set(id, (v = new CourseView(this.scene, courseOn(this.terrain, id), this.bases, this.dimmed))); } v.show(true); this.course = v;
  }
  /** What the menu shows: the chosen jet, the ships, and the smallest version of everything that flies. */
  async loadModels(type: JetId, paint = ''): Promise<void> {
    await Promise.all([this.library.loadNear(type).then(() => this.library.readyPaint(type, paint)), this.library.loadFar(), this.sites.load().then((l) => this.cast(l)).catch((e) => console.warn('Could not load the soldiers', e)), ...(['carrier', 'destroyer'] as const).map((k) => this.ships.load(k).then((l) => this.cast(l))), this.fight.load().then((l) => this.cast(l))]); this.park();
    if (this.shadow) for (const m of this.ships.casters) this.shadow.addShadowCaster(m, false);
  }
  /** Everything else, while the menu is already open or the first flight has begun. Better models replace the simple ones as they arrive. */
  async loadRest(type: JetId): Promise<void> {
    const jobs = [() => this.loadCockpit(type), ...([0, 1] as Team[]).map((t) => () => this.subs.load(t).then((l) => this.cast(l))), ...this.library.missing(this.q.allJets)];
    const work = async () => { for (let job = jobs.shift(); job && !this.scene.isDisposed; job = jobs.shift()) { await job().catch((e) => { if (!this.scene.isDisposed) console.warn('Could not load a model', e); }); if (this.scene.isDisposed) return; this.park(); this.adapt.pardon(); } };
    await Promise.all([work(), work(), work()]); this.settled = !this.scene.isDisposed;
  }
  private cast(meshes: AbstractMesh[]): void { if (this.shadow && !this.scene.isDisposed) for (const m of meshes) this.shadow.addShadowCaster(m, false); }
  private park(): void { const p = this.ships.park(this.library); if (!p) return; if (this.shadow) for (const m of p.gone) this.shadow.removeShadowCaster(m, false); this.cast(p.casters); }
  private async loadCockpit(type: JetId): Promise<void> {
    if (!SEATS[type] || this.cockpits.has(type)) return; void this.library.loadNear(type); const c = new Cockpit(this.scene, this.environment.mapImage, type); this.cockpits.set(type, c);
    await c.load().catch((e) => console.warn('Could not load the cockpit', e));
  }
  /** Whether this jet has a cockpit to sit in. Starts loading it if it isn't here yet. */
  hasCockpit(type: JetId): boolean { void this.loadCockpit(type); return !!this.cockpits.get(type)?.ready && this.library.near(type); }

  /** Hang a loadout under a jet that is already placed. `ammo` leaves gaps where something has been fired, for the pilot's own jet. */
  arm(id: number, type: JetId, loadout: Loadout, distance: number, ammo?: number[]): void {
    const v = this.jets.get(id); if (!v) return; const key = `${loadout}`;
    if (v.hung !== key) { this.unload(v); v.hung = key; v.rack = this.armoury.hang(type, loadout, v.model.root); if (this.shadow) for (const m of v.rack.meshes) this.shadow.addShadowCaster(m, false); }
    v.rack?.show(distance < 420); if (ammo) v.rack?.left(ammo);
  }
  private unload(v: JetView): void { if (this.shadow && v.rack) for (const m of v.rack.meshes) this.shadow.removeShadowCaster(m, false); v.rack?.dispose(); v.rack = null; }

  /** Add, move or replace one jet. */
  placeJet(id: number, type: JetId, team: Team, pos: Vec3, rot: Quat, visible: boolean, engine = 0, gear = 0, dt = 0, hook = false, vtol = 0, coat = '', turret?: Turret, vel?: Vec3): void {
    let v = this.jets.get(id); const paint = this.library.painted(type, coat) ? coat : '', detail = this.library.detail(type), was = v;
    if (v && (v.type !== type || v.team !== team || v.paint !== paint || v.detail !== detail)) { this.dropJet(id); v = undefined; }
    if (!v) { v = { detail, type, team, paint, model: this.library.create(type, team, false, paint), last: null, motion: { pitch: 0, roll: 0, yaw: 0, engine: 0, gear: 0, hook: false, vtol: 0, bay: 0 }, seen: null, doomed: false, rack: null, hung: '' }; if (was?.type === type) { v.last = was.last; v.motion = was.motion; v.seen = was.seen; v.doomed = was.doomed; } this.jets.set(id, v); if (this.shadow) for (const m of v.model.meshes) if (!m.material?.name.startsWith('RotorBlur')) this.shadow.addShadowCaster(m, false); }
    const { root } = v.model; root.setEnabled(visible); root.position.set(pos.x, pos.y, pos.z); root.rotationQuaternion!.set(rot.x, rot.y, rot.z, rot.w); if (!visible) { v.last = null; return; }
    if (v.last && dt > 0) { // Turn rates, from how far the jet rotated since the last frame.
      const d = qMul(qInv(v.last), rot), k = (d.w < 0 ? -2 : 2) / dt; v.motion.pitch = -d.x * k; v.motion.yaw = d.y * k; v.motion.roll = -d.z * k;
    }
    if (JETS[type].vectoring) { const b = vel && unrotate(rot, vel); const fast = b && b.z > 30 && !gear; v.motion.aoa = fast ? Math.atan2(-b.y, b.z) : 0; v.motion.slip = fast ? Math.atan2(-b.x, b.z) : 0; }
    v.last = { ...rot }; v.motion.engine = engine; v.motion.gear = gear; v.motion.hook = hook; v.motion.vtol = vtol; v.motion.turret = turret; v.motion.clock = (v.motion.clock ?? id * 0.37) + dt; const e = this.camera.position; v.model.update(Math.hypot(pos.x - e.x, pos.y - e.y, pos.z - e.z), v.motion);
  }
  private dropJet(id: number): void { const v = this.jets.get(id); if (!v) return; this.unload(v); if (this.shadow) for (const m of v.model.meshes) this.shadow.removeShadowCaster(m, false); v.model.dispose(); this.jets.delete(id); }

  /** Draw the current state of the match. `flight` is set when looking out of the cockpit. */
  sync(snap: Snapshot, info: Map<number, { type: JetId; team: Team; loadout: Loadout; paint?: string }>, hideId: number, dt: number, flight: Flight | null = null, own: { id: number; ammo: number[] } | null = null, /** What the player's hands do, when the camera is in a soldier's eyes. */ hands: Hands | null = null): void {
    this.idle = false; this.environment.weather.set((snap.at ?? snap.tick) * DT); // Decks and waves as they were at the moment that is shown
    const race = snap.race, task = snap.mission; this.showCourse(race?.course ?? task?.course ?? null); if (this.course) this.course.update(this.camera.position, snap.jets.find((j) => j.id === own?.id), race?.racers.find((r) => r.id === own?.id), dt, race?.trial, task ? Math.min(1, task.alarm * 2) : undefined);
    const seen = new Set<number>(), seated = flight && info.get(flight.me.id)?.type; for (const [t, c] of this.cockpits) c.show(t === seated); this.seated = (seated && SEATS[seated]?.helmet && this.cockpits.get(seated)) || null;
    // The bomber opens its bay a few seconds before the drop and shuts it afterwards.
    const run = snap.escort, want = run && ((run.state === 'flying' && snap.timeLeft < 5) || (run.state === 'struck' && this.time - this.droppedAt < 3.5)) ? 1 : 0; this.bay += Math.max(-dt / 1.6, Math.min(dt / 1.6, want - this.bay));
    for (const j of snap.jets) {
      if (this.wrecks.has(j.id)) { if (!j.alive) { seen.add(j.id); continue; } this.wrecks.stop(j.id); }
      if (!j.alive && this.fell(j.id)) { seen.add(j.id); continue; }
      const i = info.get(j.id); if (!i) continue; seen.add(j.id);
      for (const m of snap.missiles) if (m.owner === j.id && !this.missiles.has(m.id) && (i.type === 'comanche' || fromBay(i.type, i.loadout, m.type))) { const v = this.jets.get(j.id); if (v) v.bayUntil = this.time + BAY_OPEN; }
      const tanks = this.jets.get(j.id); if (i.type === 'pegasus' && tanks) tanks.motion.boom = boomGoal(j, snap.jets.filter((o) => info.get(o.id)?.team === i.team));
      this.placeJet(j.id, i.type, i.team, j.pos, j.rot, j.alive && j.id !== hideId, j.engine, j.gear, dt, j.hook, j.vtol, i.paint, j.turret, j.vel);
      const eye = this.camera.position; this.arm(j.id, i.type, i.loadout, Math.hypot(j.pos.x - eye.x, j.pos.y - eye.y, j.pos.z - eye.z), j.id === own?.id ? own.ammo : undefined);
      const v = this.jets.get(j.id)!; v.motion.bay = j.id === run?.bomber ? this.bay : i.type === 'osprey' && snap.boarding?.foot && j.id === own?.id ? 1 : i.type === 'raider' && this.time - this.droppedAt < 3.5 ? 1 : (v.bayUntil ?? 0) > this.time ? 1 : 0; v.rack?.bay(v.motion.bay > 0); v.motion.ammo = j.id === own?.id ? own.ammo : undefined; if (j.alive) v.seen = j; const inside = j.id === flight?.me.id; if (inside) { v.model.root.setEnabled(false); this.cockpits.get(i.type)?.update(this.camera.position, j.rot, flight!, v.motion, this.library, this.armoury); }
      if (j.alive && j.id !== hideId) this.effects.jet(j, inside || isLarge(JETS[i.type]) ? [] : v.model.exhaust ?? this.library.engines(i.type), SHAPES[i.type].wing.span, dt, this.time, v.model.thrustAngle, j.turret && { at: muzzle(i.type, j, j.turret), dir: barrel(j, j.turret) });
      if (j.alive && (j.vtol > 0.5 || j.turret) && dt > 0) { const on = footing(j.pos), hill = this.terrain.height(j.pos.x, j.pos.z); this.effects.downwash(j, on?.height ?? Math.max(0, hill), !on && hill <= 0, dt, JETS[i.type].tiltrotor ? j.vtol * clamp((j.engine - 0.3) * 3, 0.05, 1) : j.turret ? 1 : undefined); }
    }
    for (const j of snap.jets) this.subs.dip(j, dt); this.subs.keep(seen); const subs = subsIn(snap); this.subs.sync(subs, dt, this.camera.position, this.effects); this.environment.boats(subs.map((b) => ({ x: b.pos.x, z: b.pos.z, heading: b.heading, foam: smoothstep(-15, -4.5, b.pos.y) * (b.sunkFor < 0 ? 0.85 : 0.5) })));
    for (const id of [...this.jets.keys()]) if (!seen.has(id) && !this.wrecks.has(id) && !this.fell(id)) this.dropJet(id);
    this.wrecks.update(dt); this.moveBombs(dt);
    const ships = shipsIn(snap); this.fates.update(ships, dt, this.camera.position); this.around = snap.jets; if (ships.length) this.environment.wakes(ships.map((s) => s.sunkFor < 8)); this.bases.sync(groundIn(snap), this.effects, dt); this.sites.sync(snap.sites ?? [], dt, this.effects, this.camera.position);
    this.deck.update(snap.jets, dt, this.camera.position, this.effects);
    { const c = this.camera, p = c.position, q = c.rotationQuaternion!; this.fight.sync(snap.boarding, v3(p.x, p.y, p.z), q, hands, dt, this.effects); }
    const live = new Set<number>();
    for (const m of snap.missiles) { live.add(m.id); this.placeMissile(m); }
    for (const [id, n] of this.missiles) if (!live.has(id)) { n.dispose(); this.missiles.delete(id); }
    if (dt > 0) this.effects.missiles(snap.missiles);
  }
  /** Turn a jet that was just shot down into a falling wreck. Jets on the ground simply blow up. */
  shotDown(id: number): void { const v = this.jets.get(id); if (v?.seen && v.seen.mode === MODE.air) v.doomed = true; }
  /** The picture runs slightly behind the events, so the wreck starts when the jet itself is gone. */
  private fell(id: number): boolean { const v = this.jets.get(id); if (!v?.doomed) return false; v.doomed = false; this.wrecks.start(id, v.seen!, v.model.root); return true; }
  /** Wing span of a jet on screen, in metres from the middle. */
  span(id: number): number { const v = this.jets.get(id); return v ? SHAPES[v.type].wing.span : 5; }
  private placeMissile(m: MissileSnap): void {
    let n = this.missiles.get(m.id); if (!n) { n = isSite(m.owner) ? this.sites.fly() : this.armoury.fly(m.type); this.missiles.set(m.id, n); }
    n.position.set(m.pos.x, m.pos.y, m.pos.z); n.lookAt(new Vector3(m.pos.x + m.dir.x, m.pos.y + m.dir.y, m.pos.z + m.dir.z));
  }
  /** Bombs on their way down. The match says where and when they go off. */
  dropBombs(drops: BombDrop[], fall: number): void {
    this.droppedAt = this.time; for (const drop of drops) { const mesh = this.armoury.fly(4); mesh.setEnabled(false); this.bombs.push({ mesh, drop, age: -drop.wait, fall }); }
  }
  private moveBombs(dt: number): void {
    for (const b of this.bombs) {
      b.age += dt; if (b.age < 0) continue; const at = (t: number) => { const p = lerp3(b.drop.from, b.drop.to, t); p.y = b.drop.from.y + (b.drop.to.y - b.drop.from.y) * t * t; return p; }; // Forward speed stays, the fall gets faster
      const t = b.age / b.fall, p = at(t), n = at(t + 0.02); b.mesh.setEnabled(t < 1); b.mesh.position.set(p.x, p.y, p.z); b.mesh.lookAt(new Vector3(n.x, n.y, n.z));
    }
    if (this.bombs.some((b) => b.age >= b.fall)) this.bombs = this.bombs.filter((b) => { if (b.age >= b.fall) b.mesh.dispose(); return b.age < b.fall; });
  }
  /** Frees everything drawn, but keeps the engine for the next map. */
  dispose(): void { this.clearJets(); this.scene.dispose(); }
  /** Before the picture jumps to another time: no smoke, wrecks or missiles are left over. */
  cut(): void {
    this.effects.clear(); this.wrecks.clear(); this.ships.clear(); this.subs.clear(); this.bases.still(); for (const v of this.jets.values()) { v.last = null; v.seen = null; v.doomed = false; } for (const n of this.missiles.values()) n.dispose(); this.missiles.clear(); for (const b of this.bombs) b.mesh.dispose(); this.bombs = []; this.droppedAt = -99;
  }
  /** Let time pass for smoke and gunfire without drawing. */
  skim(dt: number): void { const e = this.camera.position; this.time += dt; this.ships.update(dt, e, this.around, this.effects); this.bases.update(dt, e, this.around, this.effects); this.effects.update(dt, e); }
  jetIds(): number[] { return [...this.jets.keys()]; }
  clearJets(): void { this.idle = true; this.environment.weather.set(0); this.seated = null; this.fight.clear(); this.ships.clear(); this.subs.clear(); this.environment.boats([]); this.bases.clear(this.effects); this.sites.show(false); this.around = []; this.fates.update([], 0); this.environment.wakes(SHIPS.map(() => true)); this.placeRing(null); this.showCourse(null); this.phantom.clear(); this.wrecks.clear(); for (const c of this.cockpits.values()) c.show(false); for (const id of this.jetIds()) this.dropJet(id); for (const n of this.missiles.values()) n.dispose(); this.missiles.clear(); for (const b of this.bombs) b.mesh.dispose(); this.bombs = []; this.bay = 0; this.effects.clear(); }

  /**
   * Draw one of everything that can turn up in a fight, far out over the sea. The browser prepares each
   * material the first time it is drawn, which would otherwise stall the first shot, missile and explosion.
   */
  async warmUp(type: JetId, slow: () => void = () => {}): Promise<void> {
    const late = setTimeout(slow, 4000), first = await this.settle(type); await this.showAll(first ? 12000 : 4000); clearTimeout(late);
  }
  /** Draw until everything in the scene can be drawn, or the time is up. Babylon silently leaves out what isn't ready. */
  private async prepared(at: Vec3, limit: number): Promise<boolean> {
    const end = performance.now() + limit; this.render(0.02, at);
    while (!this.scene.isReady(true)) { if (performance.now() > end) { console.warn('Still being prepared by the graphics card:', this.scene.meshes.filter((m) => !m.isReady(true)).length, 'meshes'); return false; } await new Promise((r) => setTimeout(r, 50)); if (this.scene.isDisposed) return false; }
    this.render(0.02, at); return true;
  }
  /** The land, ships, buildings and the pilot's own jet come first, and are worth a longer wait than the rest. */
  private async settle(type: JetId): Promise<boolean> {
    const at = v3(0, 4000, -9000); this.camera.position.set(at.x, at.y, at.z); this.camera.rotationQuaternion!.set(0, 0, 0, 1);
    this.placeJet(200, type, 0, v3(0, at.y, at.z + 40), lookRotation(v3(0, 0, 1)), true, 2, 1); const ok = await this.prepared(at, 40000); this.clearJets(); return ok;
  }
  private async showAll(limit: number): Promise<void> {
    const c = this.camera, at = v3(0, 4000, -9000), face = lookRotation(v3(0, 0, 1)), types = Object.keys(SHAPES) as JetId[]; let id = 200;
    c.position.set(at.x, at.y, at.z); c.rotationQuaternion!.set(0, 0, 0, 1);
    for (const z of [40, 160, 480]) types.forEach((t, i) => { if (z === 40 || MODEL_FILES[t]?.far) for (const team of (z === 40 ? [0, 1] : [0]) as Team[]) this.placeJet(id++, t, team, v3(((i % 6) * 2 + team - 5.5) * z * 0.12, at.y + Math.floor(i / 6) * z * 0.16, at.z + z), face, true, 2, 1, 0, true, 1); });
    for (const [n, v] of this.jets) if (isCrewed(v.type)) this.arm(n, v.type, preset(v.type, n % 2 ? 'ground' : 'ship'), 0); for (const w of WEAPONS) this.placeMissile({ id: 2 + w, type: w, owner: 0, target: 0, pos: v3(w * 3 - 8, at.y - 5, at.z + 30), dir: v3(0, 0, 1) });
    this.placeMissile({ id: 1, type: 0, owner: 0, target: 0, pos: v3(0, at.y + 3, at.z + 30), dir: v3(0, 0, 1) }); this.placeRing(v3(0, at.y, at.z + 300), v3(0, 0, 1), 40);
    this.wrecks.start(200, { id: 200, alive: false, pos: v3(0, at.y, at.z + 40), vel: v3(0, 0, 1), rot: face, engine: 0, g: 1, health: 0, firing: false, protected: false, mode: MODE.air, gear: 0, hook: false, vtol: 0, wire: 0, stealth: 0 }, this.jets.get(200)!.model.root);
    for (const id of COURSE_IDS) if (COURSES[id].map === this.map) { this.showCourse(id); this.course!.update(at, undefined, undefined, 0); }
    if (COURSE_IDS.some((id) => COURSES[id].map === this.map)) { const still = { pos: v3(12, at.y - 6, at.z + 70), vel: v3(0, 0, 1), rot: face, alive: true, firing: false, protected: false, hook: false, engine: 1, gear: 0, vtol: 0, g: 1, health: 1, stealth: 0, mode: MODE.air, wire: 0 } satisfies Pose; this.phantom.show('falcon', still, at, 0); }
    this.subs.preview(v3(-40, at.y - 20, at.z + 260)); this.effects.boom('missile', v3(0, at.y, at.z + 120), at); this.effects.shipLaunch(v3(8, at.y, at.z + 90)); this.wrecks.update(0.03);
    this.placeMissile({ id: 20, type: 2, owner: SITE_ID, target: 0, pos: v3(6, at.y + 3, at.z + 40), dir: v3(0, 0, 1) }); this.sites.show(true, at); this.fight.rehearse(at, { x: 0, y: 0, z: 0, w: 1 }); this.bases.wreckAll(true, this.effects); await this.prepared(at, limit); this.clearJets(); this.bases.wreckAll(false, this.effects); this.effects.shake = 0;
  }

  /** Everything the shaders need to know about the picture in the visor, before any of them is handed its values. */
  private feel(dt: number): void {
    const own = this.seated; if (this.sight) { HEAT.mode = MODES[this.sight]; HEAT.blend = !!own?.blends; } if (this.sight && HEAT.blend) this.projection ??= new Projection(this.camera, this.q.msaa);
    const want = this.sight && own && (HEAT.blend ? this.projection!.ready : this.through.ready) ? 1 : 0; HEAT.on = own ? Math.max(0, Math.min(1, HEAT.on + Math.sign(want - HEAT.on) * Math.min(Math.abs(want - HEAT.on), dt / THERMAL_FADE))) : 0;
    HEAT.w = this.engine.getRenderWidth(); HEAT.h = this.engine.getRenderHeight(); HEAT.dim = 1.7 / AIR.exposure; SUN.x = AIR.dir.x; SUN.y = AIR.dir.y; SUN.z = AIR.dir.z; SUN.power = 0.075 * AIR.sunPower; SUN.density = AIR.density;
    HEAT.gain = 0.36 / (AIR.horizon[0] * 0.3 + AIR.horizon[1] * 0.59 + AIR.horizon[2] * 0.11); // Like a real tube, it turns itself down in the light
    const on = HEAT.on > 0 && !!own; this.environment.heat = on && HEAT.mode === MODES.thermal; this.through.update(on ? own.parts : null, own && HEAT.blend ? own.meshes : undefined); // Sunlit wings would hide what is behind them
    this.projection?.show(on && HEAT.blend ? this.through.picture : null, dt);
  }
  private focus = v3(); /** No match is being shown, so the sea follows the stage's own clock. */ private idle = true;
  /** `focus` is where shadows are sharpest, normally the player's jet. */
  render(dt: number, focus: Vec3): void {
    this.adapt.frame(performance.now()); this.focus = focus; this.time += dt; const e = this.camera.position; if (this.idle && this.environment.weather.rough > 0) { this.environment.weather.stir(this.time); this.fates.update([], 0, e); }
    this.environment.sun.position.set(focus.x + AIR.dir.x * 800, focus.y + AIR.dir.y * 800, focus.z + AIR.dir.z * 800); expose(this.pipeline.imageProcessing.imageProcessingConfiguration, AIR.exposure);
    this.feel(Math.min(0.1, this.engine.getDeltaTime() / 1000));
    this.structures.update(dt); this.ships.update(dt, e, this.around, this.effects); this.bases.update(dt, e, this.around, this.effects); this.environment.update(dt, e); this.effects.update(dt, e); this.glass.update(Math.min(0.1, this.engine.getDeltaTime() / 1000)); this.scene.render();
  }
  /** Project a world point to CSS pixels. `front` is false behind the camera. */
  project(p: Vec3): { x: number; y: number; front: boolean } {
    const m = this.scene.getTransformMatrix().m, w = p.x * m[3] + p.y * m[7] + p.z * m[11] + m[15];
    const x = (p.x * m[0] + p.y * m[4] + p.z * m[8] + m[12]) / w, y = (p.x * m[1] + p.y * m[5] + p.z * m[9] + m[13]) / w;
    return { x: (x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - y * 0.5) * window.innerHeight, front: w > 0 };
  }
  /** On foot things are much closer to the eye than they ever are to a jet. */
  closeUp(on: boolean): void { const near = on ? 0.14 : 2; if (this.camera.minZ !== near) this.camera.minZ = near; }
  setVignette(weight: number): void { this.pipeline.imageProcessing.vignetteWeight = weight; }
}
