/** Mouse, keyboard, touch and gamepad, turned into stick input and a camera direction. */
import {
  type CourseId, CCA_ID, DRONE_ID, STRIKE_ID, type FlightState, type Difficulty, type GameMode, type MapId, type SkyId, SHIP_ID, aimPoint, shipsIn, subsIn, surfaced, isSub, TORPEDO, JETS, type JetId, type JetSnap, type JetSpec, type Loadout, MISSILES, MODE, type MissileType, type TargetKind, type Upgrades, WEAPONS, flownSpec, loadoutStats, NO_TARGET, ORDER, type Order, type PlayerInput, type Quat, type Sides, type Snapshot, type Team, type Vec3, add, angleBetween, groundIn, isSite, soldiersIn, isGround, siteCentre,
  convertSpeed, DT, FULL, TIP, baseSpeed, holdSpeed, clamp, climbingAway, dist, dot, forward, len, lerp3, lookRotation, leadPoint, GUN, handling, hoverToward, steadyRotor, AGM, HEAT, ROCKETS, neutralPlayerInput, norm, qAxis, qMul, right, rotate, roomBelow, scale, smoothstep, standing, steerToward, sub, takeoffInput, turnToward, unrotate, up, v3, NO_LIMIT, TANKER, TANKER_ID,
} from '@levelflight/shared';
import type { Graphics } from './device.ts';
import { type Action, BINDINGS, type Method, flying as layout, keysOf, liftKey } from './bindings.ts';
import { Boots, type Limbs } from './boots.ts';
import { Formation, tankerOf } from './refuel.ts';
import { chase, formate } from './steer.ts';
import { SEATS, type Sight, headTurn, sightsOf } from './view/cockpit.ts';

export interface Settings { sensitivity: number; invert: boolean; volume: number; /** How loud wingmen and the carrier are on the radio. 0 leaves only their words on the screen. */ radio: number; graphics: Graphics; name: string; jet: string; server: string; mode: GameMode; map: MapId; /** For races, instead of the map. */ course: CourseId; /** Race against the clock when flying alone, and whether the best lap flies along. */ trial: boolean; ghost: boolean; sky: SkyId; difficulty: Difficulty; /** Where friends fly in a match you start. */ sides: Sides; method: Method; autoLevel: boolean; aimHelp: boolean; trained: boolean; takeoff: 'manual' | 'automatic'; /** Show who got you, and how. */ killCam: boolean; /** What the pilot hung on each jet for each mode, under `jet:mode`. */ loadouts: Record<string, Loadout> }
/** What the on-screen controls are doing right now. */
export interface TouchState { x: number; y: number; steering: boolean; /** Where the slider stands, 0 to 1. In the air its middle is the base speed, or holds a hovering jet's height. */ throttle: number; /** A thumb is on the slider. */ sliding: boolean; held: Set<Action> }

/** On the ground the slider's top part is afterburner and its bottom part the brakes. In the air the same parts give full boost and the air brake. */
export const SLIDER = { burner: 0.86, brake: 0.08 };
/** The chase camera turns toward the aim circle this quickly, per second, and never lets it get further from the middle of the view than this, in radians. So the circle moves over the screen first and the view follows. */
const FOLLOW = 4.5, LEASH = 0.4;
/** How quickly the camera picks up a change of the jet's speed, per second, how far it falls behind meanwhile, in seconds, and at most, in metres. */
const CATCH_UP = 4, TRAIL = 0.055, SLACK = 3.2;
/** Seconds to hold the order button to let the wingmen loose. */
const HOLD = 0.4;
/** Ticks that the shortest press of the trigger fires for, so that at least one round always leaves. */
const BURST = 4;
/** What the slider asks for in the air: 0 is the base speed, 1 as fast as it goes, -1 as slow as it goes. */
const slideOrder = (v: number): number => (v > SLIDER.burner ? 1 : v < SLIDER.brake ? -1 : v > 0.5 ? ((v - 0.5) / (SLIDER.burner - 0.5)) * FULL : (v - 0.5) / (0.5 - SLIDER.brake));

/** How far a pointer is into the outer 6% of the window on either side, -1 to 1. */
const intoEdge = (at: number, size: number): number => { const v = (at / size - 0.5) * 2; return Math.sign(v) * clamp((Math.abs(v) - 0.88) / 0.1, 0, 1); };

export class Controls {
  /** Where the player wants the jet to go. The camera follows this, and the jet chases it. */
  aim: Vec3 = v3(0, 0, 1);
  private camUp: Vec3 = v3(0, 1, 0);
  /** Where the chase camera looks, on its way to `aim`, and the speed it moves at, on its way to the jet's. */
  private look: Vec3 = v3(0, 0, 1); private drift: Vec3 | null = null;
  /** On the ground the throttle lever, which stays where it is put. In the air what the engine is told, to fly at the speed the pilot wants. */
  throttle = 0.8; /** Speed the jet returns to by itself, m/s. */ base = 250; /** How much faster (up to 1) or slower (down to -1) than that the pilot wants to fly. */ order = 0;
  /** Lessons: a base speed for the time until the pilot touches the speed or the gear. */
  pace: number | null = null; /** Just took off, so the wheels being down does not mean that the jet is about to land. */ private departing = false; private wheels = false;
  weapon: MissileType = 0; target = NO_TARGET;
  /** What the wingmen should do, and at whom. */
  wingOrder: Order = ORDER.cover; orderTarget = NO_TARGET;
  /** How many wingmen and CCAs fly with this pilot. Set every frame. */
  wingmen = 0; /** The pilot has just given an order. True for one frame. */ ordered = false; /** Seconds the order button has been down, or -1. */ private orderHeld = -1;
  /** Lever positions, true for down. */
  gear = true; hook = false;
  /** Vertical flight, for a jet that can hover. */
  hover = false; private converted = false;
  /** A helicopter: how far the mouse has been moved that the tilt has not caught up with yet, in radians. */
  private tilt = { x: 0, y: 0 };
  /** How far the camera has backed off to show the spot below a hovering jet, 0 to 1. */
  private above = 0;
  /** Flying lessons: the pilot does the takeoffs, whatever the setting says. */
  lessons = false;
  /** Racing: nothing to shoot with or at, and no wheels, hook or hover. Set every frame. */
  racing = false; /** Racing against the clock. */ trial = false;
  /** Which jet is being flown, for automatic takeoff. */
  jet: JetId = 'falcon'; /** The same jet as it is loaded, how many of each weapon it takes, and the weapons it has at all. */ spec: JetSpec = JETS.falcon; caps: number[] = []; carried: MissileType[] = []; private fitted = ''; private wasRotor = false; private autopilot = false; private grounded = false; private onSlope = false; /** Climbing out by itself after a takeoff, until the stick is moved. */ private climbOut = false;
  view: 'chase' | 'cockpit' | 'nose' = 'chase';
  /** Whether the current jet has a cockpit to sit in. */
  cockpit = false; /** The picture the helmet lays over the plane. It shows only where `helmet` is true. */ sight: Sight | null = null; private head: Quat | null = null;
  scoreboard = false; lookBack = false;
  /** On foot, and whether the pilot of this jet could get out right now, with the heading they would leave by. Set every frame. */
  readonly boots = new Boots(); exit: number | null = null; /** In a tiltrotor close to an enemy deck that it can be landed on. */ raid = false;
  private get limbs(): Limbs { const g = this.usingPad ? this.pad() : null; return { method: this.method, held: (a) => this.held(a), pressed: this.pressed, stick: this.touch, pad: g && g.axes, key: (c) => this.keys.has(c) }; }
  /** Free look: how far the view is turned away from where the jet is going, in radians. Steering does not change meanwhile. */
  private gaze = { yaw: 0, pitch: 0 }; looking = false;
  /** Actions started since the last frame. */
  pressed = new Set<Action>();
  /** Set once per frame when the pilot pulled the missile trigger, for the "not ready" sound. */
  triedMissile = false;
  readonly touch: TouchState = { x: 0, y: 0, steering: false, throttle: 0.5, sliding: false, held: new Set() };
  /** Key codes and Mouse0..2 held down. */
  private keys = new Set<string>(); private padHeld = new Set<Action>(); private usingPad = false;
  /** Keys are all or nothing, so the keyboard stick eases in: a tap nudges, a hold pulls hard. */
  private keyStick = { pitch: 0, roll: 0, yaw: 0, push: 0 };
  private canvas: HTMLCanvasElement; private settings: Settings;
  /** While the browser does not capture the mouse, how far it is pushed into the edge of the window, -1 to 1. There it has no room left to move. */
  private edge = { x: 0, y: 0 }; private wanted = false; private asking = false; private tries = 0; private wasLocked = false; private retry: ReturnType<typeof setTimeout> | undefined;
  active = false; onEscape: () => void = () => {};
  /** The browser keeps refusing to capture the mouse. Steering works, but the pointer can leave the window. */
  onRefused: () => void = () => {};

  /** What is left in the tank, or less than 0 where fuel doesn't count, and how far in a tanker's boom is. Set every frame. */
  fuel = NO_LIMIT; boom = 0; readonly formation = new Formation();
  /** The team's tanker, if it is in the air. */
  tanker: JetSnap | undefined;

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.canvas = canvas; this.settings = settings;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.ctrlKey || e.metaKey) return;
      if (['Tab', 'Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'AltLeft'].includes(e.code) || e.altKey) e.preventDefault();
      if (e.code === 'Escape') { this.onEscape(); return; }
      if (!e.repeat) { this.usingPad = false; this.keys.add(e.code); this.press(e.code); }
    });
    addEventListener('keyup', (e) => { if (this.active && e.code === 'AltLeft') e.preventDefault(); /* Or the browser opens its menu */ this.keys.delete(e.code); });
    addEventListener('blur', () => { this.letGo(); this.edge = { x: 0, y: 0 }; });
    canvas.addEventListener('mousedown', (e) => { if (!this.active || this.settings.method !== 'mouse') return; this.usingPad = false; if (e.button === 1) e.preventDefault(); /* No scrolling with the middle button */ if (!this.locked) this.capture(); this.keys.add(`Mouse${e.button}`); this.press(`Mouse${e.button}`); });
    addEventListener('mouseup', (e) => { this.keys.delete(`Mouse${e.button}`); });
    addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('wheel', (e) => { if (this.active && Math.abs(e.deltaY) > 4) this.press('Wheel'); }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (!this.active || this.settings.method !== 'mouse') return; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.usingPad = false; if (this.method !== 'mouse') return;
      const k = 0.0021 * this.settings.sensitivity;
      if (this.boots.on) this.boots.turn(e.movementX * k, e.movementY * k * (this.settings.invert ? -1 : 1)); else if (this.held('look')) this.turnGaze(e.movementX * k * 1.6, e.movementY * k * 1.6); else this.turnAim(e.movementX * k, e.movementY * k); // The same with and without capture
      this.edge = this.locked ? { x: 0, y: 0 } : { x: intoEdge(e.clientX, innerWidth), y: intoEdge(e.clientY, innerHeight) };
    });
    document.addEventListener('pointerlockerror', () => this.refused());
    document.addEventListener('pointerlockchange', () => { const lost = this.wasLocked && !this.locked; this.wasLocked = this.locked;
      if (this.locked) { this.asking = false; this.edge = { x: 0, y: 0 }; if (!this.wanted) /* Granted after the pilot has paused or left */ document.exitPointerLock(); }
      if (lost && this.active && this.settings.method === 'mouse') this.onEscape(); });
  }
  /** The method in use right now. A gamepad takes over as soon as it is touched, whatever was picked in the menu. */
  get method(): Method { return this.usingPad ? 'gamepad' : this.settings.method === 'gamepad' ? 'keyboard' : this.settings.method; }
  /** The layout that keys and mouse buttons follow. */
  private get layout(): 'mouse' | 'keyboard' { return this.settings.method === 'mouse' ? 'mouse' : 'keyboard'; }
  /** Methods that hold the stick directly instead of steering toward the aim circle. */
  get byStick(): boolean { return this.method === 'keyboard' || this.method === 'gamepad'; }
  /** Whether the aim circle is what steers right now. */
  get circle(): boolean { return this.rotor ? false : this.hovering ? this.method === 'mouse' : !this.byStick || this.onSlope; }
  /** Flying a helicopter. */
  get rotor(): boolean { return !!this.spec.helicopter; }
  /** A gunner aims the gun, as in a helicopter or the tiltrotor. */
  get gunner(): boolean { return this.rotor || !!this.spec.tiltrotor; }
  /** Looking out of a cockpit whose pilot has a helmet display. */
  get helmet(): boolean { return this.view === 'cockpit' && !!SEATS[this.jet]?.helmet; }
  get thermal(): boolean { return this.sight === 'thermal'; }
  /** Whether the sticks move a hovering jet right now, instead of flying it on its wings. */
  get hovering(): boolean { return this.hover && this.converted; }
  private press(code: string): void { for (const a of Object.keys(BINDINGS) as Action[]) if (keysOf(a, this.layout).includes(code)) { this.pressed.add(a); if (a === 'gun') this.burst = BURST; } }
  /** Whether an action is held on any device. */
  held(a: Action): boolean { return keysOf(a, this.layout).some((c) => this.keys.has(c)) || this.padHeld.has(a) || this.touch.held.has(a); }
  private letGo(): void { this.burst = 0; this.keys.clear(); this.padHeld.clear(); this.touch.held.clear(); this.touch.x = this.touch.y = 0; this.touch.steering = this.touch.sliding = false; this.keyStick = { pitch: 0, roll: 0, yaw: 0, push: 0 }; this.tilt = { x: 0, y: 0 }; }

  get locked(): boolean { return document.pointerLockElement === this.canvas; }
  /** Ask for the mouse. For about a second after Escape browsers refuse, so ask again for a while, and later at every click. */
  capture(tries = 8): void {
    clearTimeout(this.retry); if (this.settings.method !== 'mouse') return; this.wanted = true; if (this.locked || this.asking) return;
    this.asking = true; this.tries = tries; try { (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => this.refused()); } catch { this.refused(); }
  }
  private refused(): void {
    if (!this.asking) return; this.asking = false; if (!this.active || this.locked) return;
    if (this.tries > 1) this.retry = setTimeout(() => { if (this.active) this.capture(this.tries - 1); }, 300); else this.onRefused();
  }
  release(): void { this.wanted = false; clearTimeout(this.retry); if (this.locked) document.exitPointerLock(); this.letGo(); }

  /** Look around without steering, x to the right and y down. */
  turnGaze(x: number, y: number): void {
    const g = this.gaze, side = this.view === 'chase' ? Infinity : this.view === 'cockpit' ? 2.6 : 1.7; // A neck turns only so far
    g.yaw = clamp(g.yaw + x, -side, side); if (Math.abs(g.yaw) > Math.PI) g.yaw -= Math.sign(g.yaw) * Math.PI * 2; g.pitch = clamp(g.pitch - (this.settings.invert ? -y : y), -1.3, 1.3);
  }
  private freeLook(dt: number): void {
    this.looking = this.active && this.held('look'); const g = this.gaze, pad = this.usingPad ? this.pad() : null, back = 1 - Math.exp(-dt * 9);
    if (!this.looking) { g.yaw -= g.yaw * back; g.pitch -= g.pitch * back; if (Math.abs(g.yaw) + Math.abs(g.pitch) < 1e-3) g.yaw = g.pitch = 0; return; }
    if (pad) { const z = (v = 0) => (Math.abs(v) < 0.12 ? 0 : v); this.turnGaze(z(pad.axes[2]) * dt * 3, z(pad.axes[3]) * dt * 2.2); }
    else if (this.layout === 'keyboard') { const k = (c: string) => (this.keys.has(c) ? dt * 2.2 : 0); this.turnGaze(k('ArrowRight') - k('ArrowLeft'), k('ArrowDown') - k('ArrowUp')); }
  }
  private turnAim(x: number, y: number): void {
    if (this.rotor) { // The mouse is the stick: the helicopter turns by as much as the hand moved, as quickly as it can
      this.tilt = { x: clamp(this.tilt.x + x * 1.25, -0.6, 0.6), y: clamp(this.tilt.y + (this.settings.invert ? -y : y) * 1.25, -0.5, 0.5) }; return;
    }
    const q = this.head ?? this.cameraRotation(), iy = this.settings.invert ? -y : y; // In the cockpit the picture rolls with the jet, so the mouse does too
    this.aim = norm(rotate(qAxis(up(q), x), this.aim)); this.aim = norm(rotate(qAxis(right(q), iy), this.aim));
  }
  /** Which jet is flown, and what hangs on it. */
  fit(mode: GameMode, jet: JetId, loadout: Loadout, upgrades: Upgrades = {}): void {
    this.racing = mode === 'race'; const key = `${mode} ${jet} ${loadout} ${JSON.stringify(upgrades)}`; if (key === this.fitted) return; this.fitted = key; this.jet = jet;
    this.spec = flownSpec(mode, jet, loadout, upgrades); this.caps = loadoutStats(jet, loadout).caps; this.carried = WEAPONS.filter((w) => this.caps[w] > 0);
    if (this.rotor) { this.carried = [ROCKETS, HEAT, AGM, TORPEDO].filter((w) => this.caps[w] > 0 && (w !== AGM || mode !== 'dogfight') && (w !== TORPEDO || mode === 'carriers')) as MissileType[]; if (!this.wasRotor || !this.carried.includes(this.weapon)) this.weapon = this.carried[0]; } this.wasRotor = layout.rotor = this.rotor; if (!this.caps[this.weapon]) this.weapon = this.carried[0] ?? 0;
  }
  /** Whether the chosen weapon can lock on to this kind of target. */
  suits(kind: TargetKind): boolean { return MISSILES[this.weapon].targets.includes(kind); }
  /** Point the view along the jet, for spawns. */
  reset(s: Pick<JetSnap, 'mode' | 'rot'>): void {
    this.boots.on = false; this.exit = null;
    const down = s.mode !== MODE.air && s.mode !== MODE.grid; this.aim = forward(s.rot); if (s.mode === MODE.grid) this.aim = norm(v3(this.aim.x, 0.045, this.aim.z)); /* Holds the height, so close to the water */ this.camUp = v3(0, 1, 0); this.look = this.aim; this.drift = null; this.throttle = down ? 0 : 0.8; this.touch.throttle = down ? 0 : 0.5; this.order = 0; this.pace = null; this.departing = false; this.wheels = down; this.base = baseSpeed(this.spec); this.target = NO_TARGET;
    this.tilt = { x: 0, y: 0 }; if (this.rotor) this.throttle = this.touch.throttle = 0.5;
    this.gear = down; this.hook = this.hover = this.converted = false; const upright = down && !!this.spec.tiltrotor; if (upright) { this.hover = true; this.throttle = this.touch.throttle = 0.5; } /* Its rotors stand up, ready to rise */ this.above = 0; this.orderHeld = -1; if (this.wingOrder === ORDER.attack) this.wingOrder = ORDER.cover; this.orderTarget = NO_TARGET; this.gaze = { yaw: 0, pitch: 0 }; this.grounded = down; this.autopilot = down && !upright && this.automatic; if (this.settings.method === 'gamepad' && this.pad()) this.usingPad = true;
  }
  private get automatic(): boolean { return this.settings.takeoff === 'automatic' && !this.lessons; }
  /** Open the doors and turn the nozzle down, or go back to flying on the wings. */
  private setHover(on: boolean, flying: boolean): void { // The view stays where it was, so nothing jumps
    this.hover = on; this.autopilot = false; this.throttle = on ? 0.5 : flying ? 1 : 0; this.touch.throttle = on || flying ? 0.5 : 0; this.pace = null; if (!on && flying) this.departing = true; // Off to the base speed, even with the wheels still down
  }
  cameraRotation(): Quat { return lookRotation(this.aim, this.camUp); }

  /** Once per drawn frame. */
  frame(dt: number, me: JetSnap | undefined, snap: Snapshot, team: Team): void {
    if (this.boots.on) { // Nothing of the aircraft listens meanwhile
      if ((this.edge.x || this.edge.y) && !this.locked && this.active && this.method === 'mouse') this.boots.turn(this.edge.x * dt * 2.2, this.edge.y * dt * 1.4 * (this.settings.invert ? -1 : 1));
      this.boots.frame(dt, this.limbs, this.settings.invert); this.scoreboard = this.held('scores'); this.lookBack = this.looking = this.triedMissile = this.ordered = false; this.gaze = { yaw: 0, pitch: 0 }; this.lead = null; this.formation.leave(); for (const a of [...this.pressed]) if (a !== 'replays') this.pressed.delete(a); return;
    }
    if ((this.edge.x || this.edge.y) && !this.locked && this.active && this.method === 'mouse') {
      const x = this.edge.x * dt * 1.8, y = this.edge.y * dt * 1.5; if (this.held('look')) this.turnGaze(x * 1.6, y * 1.6); else this.turnAim(x, y);
    }
    if (this.active && this.method === 'touch' && !this.rotor && !this.hovering && !this.formation.off) { // The thumb pushes the aim circle around; the jet chases it.
      const f = (v: number) => Math.sign(v) * Math.abs(v) ** 1.5 * this.settings.sensitivity; this.turnAim(f(this.touch.x) * dt * 1.9, f(this.touch.y) * dt * 1.5);
      if (me) { const nose = forward(me.rot), off = angleBetween(nose, this.aim), most = 0.75; if (off > most) this.aim = norm(lerp3(nose, this.aim, most / off)); }
    }
    this.freeLook(dt);
    // Ease the horizon level again after loops.
    const level = v3(0, 1, 0), k = (1 - Math.exp(-dt * 2.5)) * (1 - Math.abs(this.aim.y) ** 3); this.camUp = lerp3(this.camUp, level, k);
    this.camUp = norm(sub(this.camUp, scale(this.aim, dot(this.camUp, this.aim))));

    const p = this.pressed;
    const had = this.weapon, arms = this.carried; if (p.has('swap') && arms.length) this.weapon = arms[(arms.indexOf(this.weapon) + 1) % arms.length]; arms.forEach((w, i) => { if (p.has(`arm${i + 1}` as Action)) this.weapon = w; });
    if (p.has('view')) this.view = this.view === 'chase' ? (this.cockpit ? 'cockpit' : 'nose') : this.view === 'cockpit' ? 'nose' : 'chase';
    if (this.view === 'cockpit' && !this.cockpit) this.view = 'nose'; if (this.helmet) { const all = sightsOf(this.jet); if (this.sight && !all.includes(this.sight)) this.sight = null; if (p.has('thermal') && me?.alive) this.sight = all[(this.sight ? all.indexOf(this.sight) : -1) + 1] ?? null; }
    this.ordered = false; this.triedMissile = p.has('missile'); this.scoreboard = this.held('scores'); this.lookBack = this.held('lookBack');

    this.above += ((me && this.hovering ? nearGround(me) : 0) - this.above) * (1 - Math.exp(-dt * 1.2));
    this.lead = null; this.tanker = this.fuel >= 0 ? tankerOf(snap.jets, team, this.teamOf) : undefined; if (!me?.alive) { this.formation.leave(); return; }
    this.join(dt, me); this.trail(dt, me);
    if (this.racing) { this.target = NO_TARGET; return; }
    if (p.has('gear')) this.pace = null; if (p.has('gear') && (!this.rotor || handling(this.jet).retracts)) this.gear = me.mode !== MODE.air || !this.gear; // Weight on the wheels locks the lever.
    if (this.rotor) { /* No hook, no nozzles */ } else if (!JETS[this.jet].hovers) { if (p.has('hook') && !this.spec.heavy) this.hook = !this.hook; }
    else if (p.has('vtol')) this.setHover(!this.hover, me.mode === MODE.air); else if (this.hover && p.has('launch') && me.mode !== MODE.air) this.setHover(false, false);
    if (me.mode === MODE.tow || me.mode === MODE.catapult) { this.hook = false; if (this.automatic) this.autopilot = true; }
    if (!snap.subs?.length && this.carried.includes(TORPEDO)) { this.carried = this.carried.filter((w) => w !== TORPEDO); if (this.weapon === TORPEDO) this.weapon = this.carried[0]; } // Nothing to hunt in this match
    const run = snap.escort, enemies = snap.jets.filter((j) => j.alive && this.teamOf(j.id) !== team && !(j.id === run?.bomber && run.state !== 'flying'));
    const ships = shipsIn(snap).filter((s) => s.team !== team && s.sunkFor < 0).map((s) => ({ id: s.id, kind: 'ship' as TargetKind, pos: aimPoint(s, me.pos) })), sites = [...groundIn(snap).filter((s) => s.team !== team && s.health > 0).map((s) => ({ id: s.id, kind: 'ground' as TargetKind, pos: siteCentre(s) })), ...soldiersIn(snap, team, me.pos).map((s) => ({ id: s.id, kind: 'ground' as TargetKind, pos: s.pos }))], all = [...enemies.map((j) => ({ id: j.id, kind: 'air' as TargetKind, pos: j.pos })), ...ships, ...subsIn(snap).filter((s) => s.team !== team && s.found && s.sunkFor < 0).map((s) => ({ id: s.id, kind: (surfaced(s) ? 'ship' : 'sub') as TargetKind, pos: v3(s.pos.x, Math.max(s.pos.y, 2), s.pos.z) })), ...sites];
    // Changing to a weapon that cannot hit the target looks for one that it can, if there is any.
    const now = all.find((j) => j.id === this.target && (this.weapon === had || this.suits(j.kind) || !all.some((o) => this.suits(o.kind))));
    const prey = all.find((j) => isSub(j.id)); if (prey && !this.found && this.weapon === TORPEDO) this.target = prey.id; this.found = !!prey; // What the sonar finds is what a torpedo is for
    if (p.has('target') && !(prey && this.target === prey.id && !now)) {
      const ranked = all.map((j) => ({ j, a: angleBetween(this.aim, sub(j.pos, me.pos)) + dist(j.pos, me.pos) / 14000 + (this.suits(j.kind) ? 0 : 4) })).sort((a, b) => a.a - b.a);
      const next = ranked[0]?.j.id === this.target ? ranked[1] ?? ranked[0] : ranked[0]; if (next) this.target = next.j.id;
    } else if (!now && prey?.id !== this.target) {
      let best = Infinity; this.target = NO_TARGET;
      for (const j of all) { const c = dist(j.pos, me.pos) * (1 + angleBetween(this.aim, sub(j.pos, me.pos))) * (j.id === run?.bomber ? 0.3 : j.id >= TANKER_ID && j.id < SHIP_ID ? 1.6 : j.id >= STRIKE_ID && j.id < SHIP_ID ? 0.8 : j.id >= DRONE_ID && j.id < SHIP_ID ? 2.2 : j.id >= CCA_ID && j.id < SHIP_ID ? 1.25 : j.id >= SHIP_ID && this.weapon < 2 ? 1.4 : 1) * (this.suits(j.kind) ? 1 : 100); if (c < best) { best = c; this.target = j.id; } }
    }
    this.command(dt, me, all.some((j) => j.id === this.orderTarget));
    this.lead = this.spec.noGun || (this.spec.tiltrotor && this.weapon !== ROCKETS) ? null : this.findLead(me, snap);
    // Thumbs are less exact than a mouse, so near the mark the circle is drawn onto it. A full push always wins.
    if (this.lead && this.settings.aimHelp && this.active && this.method === 'touch' && me.gear === 0 && !this.hover && !this.rotor) {
      const push = Math.min(1, Math.hypot(this.touch.x, this.touch.y)), gun = this.held('gun');
      if ((gun || push > 0.05) && angleBetween(this.aim, this.lead) < 0.17) this.aim = turnToward(this.aim, this.lead, dt * (gun ? 0.6 : 0.3) * (1 - push * push * 0.85));
    }
  }
  /** Close behind the tanker, with room in the tank. Holding the afterburner button breaks off. */
  private join(dt: number, me: JetSnap): void {
    const f = this.formation, t = this.tanker; f.frame(dt, me, t, this.active && me.mode === MODE.air && me.gear === 0 && !this.gear && me.vtol === 0 && !this.hover && !this.autopilot && (this.boom > 0 || this.fuel < TANKER.topUp) && !this.held('burner')); if (!f.off || !t) return;
    if (this.method === 'mouse') this.aim = f.guide(this.aim, dt, me, t, this.settings.aimHelp ? 0.15 : 0); else if (this.method === 'touch') this.aim = f.slide(this.touch.x, this.touch.y, dt, t, this.settings.aimHelp);
  }
  /** Orders to wingmen: a tap sends them after the target or has them cover their leader, holding the button lets them loose. Another button calls them back. */
  private command(dt: number, me: JetSnap, there: boolean): void {
    if (this.wingOrder === ORDER.attack && !there) { this.wingOrder = ORDER.cover; this.orderTarget = NO_TARGET; }
    if (!this.wingmen || me.mode !== MODE.air) { this.orderHeld = -1; return; }
    const give = (o: Order) => { if (o === ORDER.attack && isSub(this.target)) o = ORDER.cover; // Wingmen have nothing against a submarine
      this.wingOrder = o; this.orderTarget = o === ORDER.attack ? this.target : NO_TARGET; this.ordered = true; };
    if (this.pressed.has('regroup') && !this.lessons) { this.orderHeld = -1; give(this.wingOrder === ORDER.regroup ? ORDER.cover : ORDER.regroup); return; }
    if (this.pressed.has('order')) this.orderHeld = 0; if (this.orderHeld < 0) return;
    if (this.held('order')) { if ((this.orderHeld += dt) >= HOLD) { this.orderHeld = -1; give(ORDER.free); } return; }
    this.orderHeld = -1; give(this.target !== NO_TARGET && this.wingOrder !== ORDER.free && !(this.wingOrder === ORDER.attack && this.orderTarget === this.target) ? ORDER.attack : ORDER.cover);
  }
  /** The enemy's submarine was on the displays a moment ago. */
  private found = false;
  teamOf: (id: number) => Team = () => 0;
  /** Direction to point the gun to hit the target, or null when there is nothing in reach. */
  lead: Vec3 | null = null;
  private findLead(me: JetSnap, snap: Snapshot): Vec3 | null {
    const ship = this.target >= SHIP_ID && !isSub(this.target) ? shipsIn(snap).find((s) => s.id === this.target && s.sunkFor < 0) : undefined;
    const site = isGround(this.target) ? groundIn(snap).find((s) => s.id === this.target && s.health > 0) : undefined;
    const troop = isSite(this.target) ? soldiersIn(snap, this.teamOf(me.id), me.pos).find((s) => s.id === this.target) : undefined;
    const t = me.mode !== MODE.air ? undefined : troop ? { pos: troop.pos, vel: v3() } : site ? { pos: siteCentre(site), vel: v3() } : ship ? { pos: aimPoint(ship, me.pos), vel: v3() } : snap.jets.find((j) => j.alive && j.id === this.target); if (!t || dist(t.pos, me.pos) > 1250) return null;
    return norm(sub(this.gunner ? leadPoint(me.pos, v3(), t.pos, t.vel, 560) : leadPoint(me.pos, me.vel, t.pos, t.vel, GUN.speed), me.pos)); // A helicopter's nose aims its rockets
  }
  /** Shake the gamepad or phone. iPhones do not allow it, so there it does nothing. */
  rumble(strength: number, ms: number): void {
    try {
      if (this.usingPad) void (this.pad()?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.7 }) as Promise<unknown> | undefined)?.catch(() => {});
      else if (this.method === 'touch') navigator.vibrate?.(ms * strength);
    } catch { /* not supported */ }
  }

  private pad(): Gamepad | null { return [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected && g.axes.length >= 2) ?? null; }
  /** Name of the connected gamepad. Browsers hide it until one of its buttons is pressed. */
  get padName(): string | null { return this.pad()?.id.replace(/\s*\(.*$/, '') ?? null; }
  private readPad(): Gamepad | null {
    const g = this.pad(); if (!g) { this.padHeld.clear(); if (this.usingPad) { this.usingPad = false; this.onEscape(); } return null; } // Unplugged mid-flight: pause
    if (Math.abs(g.axes[0]) > 0.25 || Math.abs(g.axes[1]) > 0.25 || g.buttons.some((b) => b.pressed)) this.usingPad = true;
    for (const a of Object.keys(BINDINGS) as Action[]) {
      const on = keysOf(a, 'pad').some((n) => g.buttons[n]?.pressed);
      if (on && !this.padHeld.has(a)) { if (a === 'pause') this.onEscape(); else this.pressed.add(a); }
      if (on) this.padHeld.add(a); else this.padHeld.delete(a);
    }
    // Looking back leaves the target button free for calling support, and the camera button for the thermal view.
    if (this.padHeld.has('lookBack')) { if (this.pressed.delete('target')) this.pressed.add('call'); if (this.pressed.delete('view')) this.pressed.add('thermal'); }
    return g;
  }

  /** Once per simulation tick. */
  tick(s: FlightState, alive: boolean): PlayerInput {
    const i = neutralPlayerInput(), dt = 1 / 60, touch = this.touch;
    i.weapon = this.weapon; i.target = this.target; i.order = this.wingOrder; i.orderTarget = this.orderTarget; i.throttle = this.throttle; i.gear = this.gear; i.hook = this.hook; i.hover = this.hover; this.converted = s.vtol > 0.5;
    const g = this.active ? this.readPad() : null;
    if (this.boots.on) { i.walk = this.boots.tick(this.limbs, this.active, this.settings.aimHelp); return i; }
    if (this.exit !== null) i.walk = { ...standing(this.exit), use: this.active && (this.held('use') || this.pressed.has('use')) };
    if (!this.active && this.rotor) { this.throttle = 0.5; Object.assign(i, steadyRotor(s, this.jet, { pitch: 0, roll: 0 })); return i; } // Holds still by itself meanwhile
    if (!this.active) { if (!this.hover && !(s.vtol > 0)) this.power(i, s, 0, null); Object.assign(i, steerToward(s, v3(this.aim.x, 0.02, this.aim.z))); return i; }
    const dz = (v = 0) => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.12) / 0.88) ** 1.5), looking = this.held('look');
    // Free look borrows the arrow keys, or the right stick.
    const key = (a: Action) => (keysOf(a, this.layout).some((c) => this.keys.has(c) && !(looking && this.layout === 'keyboard' && c.startsWith('Arrow'))) ? 1 : 0);

    const rotor = this.rotor, hovering = this.hovering, order = (up: number) => { this.throttle = clamp(this.throttle + clamp(0.5 + up / 2 - this.throttle, -dt * 3, dt * 3), 0, 1); if (!this.touch.sliding) this.touch.throttle = this.throttle; }; // Let go, and it holds its height
    if (hovering || rotor) order(this.usingPad && g ? (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0) : this.method === 'touch' && this.touch.sliding ? touch.throttle * 2 - 1 : rotor ? key('faster') - key('slower') : key(liftKey(true, this.layout)) - key(liftKey(false, this.layout)));
    else this.power(i, s, key('burner') ? 1 : key('faster') - key('slower'), this.usingPad ? g : null, !!key('burner'));
    this.wheels = grounded(s);

    // Keys ease in over about a fifth of a second and let go faster.
    const ks = this.keyStick, ease = (now: number, want: number) => now + clamp(want - now, -dt * (want ? 4.5 : 9), dt * (want ? 4.5 : 9)), flip = this.settings.invert ? -1 : 1;
    const arrows = this.keys.has('ArrowUp') || this.keys.has('ArrowDown') || this.keys.has('ArrowLeft') || this.keys.has('ArrowRight');
    const kp = (key('noseUp') - key('noseDown')) * (this.layout === 'keyboard' ? flip : 1);
    const pull = kp < 0 ? kp * 0.7 : kp; // Half the pull comes at once and the rest over most of a second, so short presses stay gentle.
    ks.pitch = pull && ks.pitch * pull > 0 && Math.abs(ks.pitch) >= 0.45 ? ks.pitch + clamp(pull - ks.pitch, -dt * 0.8, dt * 0.8) : ease(ks.pitch, pull); ks.roll = ease(ks.roll, key('rollRight') - key('rollLeft')); ks.yaw = ease(ks.yaw, key('yawRight') - key('yawLeft'));

    const back = this.layout === 'mouse' ? key('slower') || key('noseUp') : key('noseUp'), on = this.layout === 'mouse' ? key('faster') || key('noseDown') : key('noseDown'); if (!rotor) ks.push = ease(ks.push, hovering ? back - on : 0);
    if (rotor) { this.rotorSticks(i, s, g, { pitch: (key('noseUp') - key('noseDown')) * (this.layout === 'keyboard' ? flip : 1), roll: ks.roll, yaw: ks.yaw }, looking); return this.triggers(i, alive); }
    if (hovering || (s.vtol > 0.5 && s.mode === MODE.air)) { this.hoverSticks(i, s, g, ks, looking); return this.triggers(i, alive); }
    // Waiting for the doors: they open once the jet is slow enough.
    if (this.hover && s.mode === MODE.air && s.vtol === 0 && len(s.vel) > convertSpeed(this.spec)) { i.throttle = 0; i.brake = true; i.burner = false; } else i.throttle = !this.hover && s.vtol > 0 && s.mode === MODE.air ? 1 : clamp(this.throttle, 0, 1);
    const flying = s.mode === MODE.air, stick = this.usingPad && g ? { pitch: dz(g.axes[1]) * flip, roll: dz(g.axes[0]), yaw: looking ? 0 : dz(g.axes[2]) } : { pitch: ks.pitch, roll: ks.roll, yaw: ks.yaw };
    // Look a little above the horizon off the bow, so the jet climbs away.
    if (s.mode === MODE.stroke && this.aim.y < 0.1) this.aim = norm(v3(this.aim.x, this.aim.y + dt * 0.12, this.aim.z));
    // With the gear down a stick moves the flight path instead of the nose: let go and the jet holds its line to the ground.
    const slope = this.byStick && this.settings.autoLevel && flying && (s.gear > 0.5 || !!this.formation.off) && !this.hover;
    if (slope && !this.onSlope) { this.aim = norm(s.vel); this.climbOut = this.grounded; if (this.grounded) this.aim = norm(v3(this.aim.x, Math.max(0.1, this.aim.y), this.aim.z)); }
    this.onSlope = slope; this.grounded = !flying;
    if (slope) {
      if (Math.abs(stick.pitch) > 0.05 || this.aim.y >= 0.14) this.climbOut = false; if (this.climbOut) this.aim = norm(v3(this.aim.x, this.aim.y + dt * 0.02, this.aim.z));
      const y = clamp(this.aim.y + stick.pitch * dt * 0.16, -0.35, 0.45), flat = norm(rotate(qAxis(v3(0, 1, 0), stick.roll * dt * 0.28), v3(this.aim.x, 0, this.aim.z))), h = Math.sqrt(1 - y * y);
      this.aim = this.formation.off && this.tanker ? this.formation.slide(stick.roll, stick.pitch, dt, this.tanker, this.settings.aimHelp) : v3(flat.x * h, y, flat.z * h); Object.assign(i, this.formation.off ? formate(s, this.aim, this.spec, this.formation.rate) : steerToward(s, this.aim)); if (Math.abs(stick.yaw) > 0.01) i.yaw = stick.yaw;
    } else if (this.byStick || arrows) {
      const bank = Math.atan2(-right(s.rot).y, up(s.rot).y), help = this.settings.autoLevel; // Bank in radians, right wing down is positive.
      if (!flying) { /* On the wheels, roll and rudder steer. */ } else if (Math.abs(stick.roll) < 0.05 && Math.abs(stick.pitch) < 0.05) { // Hands off: wings level and, with help on, back to level flight.
        if (help || Math.abs(bank) < 0.35) stick.roll = clamp(-bank * 1.6 - s.rates.z * 0.16, -0.6, 0.6);
        if (help && Math.abs(bank) < 0.6) stick.pitch = clamp(-s.vel.y / Math.max(60, len(s.vel)) * 0.8, -0.25, 0.3);
      } else if (help && this.method === 'keyboard' && stick.roll * bank > 0) stick.roll = clamp((1.25 - Math.abs(bank)) * 2.5 - Math.abs(s.rates.z) * 0.2, -0.5, 1) * stick.roll; // Keys roll fast, so stop at a steep bank.
      if (flying && this.lead && this.settings.aimHelp && this.byStick) { // The same help for a stick: a nudge of pitch and rudder when nearly lined up.
        const d = unrotate(s.rot, this.lead), gun = this.held('gun');
        if (d.z > 0.985 && (gun || Math.abs(stick.roll) + Math.abs(stick.pitch) > 0.05)) { const k = gun ? 1 : 0.5; stick.pitch = clamp(stick.pitch + clamp(Math.atan2(d.y, d.z) * 5 * k, -0.35, 0.35), -1, 1); stick.yaw = clamp(stick.yaw + clamp(Math.atan2(d.x, d.z) * 24 * k, -0.9, 0.9), -1, 1); }
      }
      Object.assign(i, stick); this.aim = norm(lerp3(this.aim, forward(s.rot), 0.14)); this.camUp = norm(lerp3(this.camUp, up(s.rot), 0.02));
    } else {
      // The nose trails a moving circle, so on a target steer past it by as much as it trails.
      const nose = forward(s.rot), hold = this.method === 'touch' && this.settings.aimHelp && this.lead && this.held('gun') && angleBetween(this.aim, this.lead) < 0.03 && angleBetween(nose, this.lead) < 0.12;
      Object.assign(i, this.formation.off ? formate(s, this.aim, this.spec, this.formation.rate) : chase(s, hold ? norm(add(this.aim, scale(sub(this.lead!, nose), 1.5))) : this.aim, this.spec));
      if (Math.abs(ks.roll) > 0.01) { i.roll = ks.roll; i.pitch = clamp(i.pitch, -0.2, 1); } if (Math.abs(ks.yaw) > 0.01) i.yaw = ks.yaw;
    }
    if (this.autopilot) {
      if (climbingAway(s, this.spec)) { this.autopilot = false; this.gear = false; } else Object.assign(i, takeoffInput(s, this.spec));
    }
    return this.triggers(i, alive);
  }
  /**
   * Speed, without hovering. In the air the jet holds its base speed, and the pilot asks for more or less than that for
   * as long as they hold a key or trigger, or leave the slider there. On the ground they set the throttle itself.
   */
  private power(i: PlayerInput, s: FlightState, keys: number, g: Gamepad | null, boost = false): void {
    const t = this.touch, down = grounded(s), slide = this.method === 'touch' && this.active, more = g?.buttons[7]?.value ?? 0, less = g?.buttons[6]?.value ?? 0;
    if (down !== this.wheels) { // Off the ground under power it speeds up to the base speed. Touching down, the engine goes to idle.
      this.wheels = down; this.departing = !down && (this.throttle > 0.5 || this.autopilot); if (down) this.throttle = 0; if (!t.sliding) t.throttle = down ? 0 : 0.5;
    }
    if (down) {
      this.order = 0; if (g) this.throttle = more; else if (slide) this.throttle = clamp((t.throttle - SLIDER.brake) / (SLIDER.burner - SLIDER.brake), 0, 1);
      if (!boost) this.throttle = clamp(this.throttle + (keys > 0 ? DT * 0.9 : keys < 0 ? -DT * 1.1 : 0), 0, 1);
      i.throttle = this.throttle; i.burner = boost || more > FULL || (slide && t.throttle > SLIDER.burner); i.brake = less > 0.8 || (keys < 0 && this.throttle <= 0.02) || (slide && t.throttle < SLIDER.brake); return;
    }
    if (this.hover) { this.order = 0; i.throttle = this.throttle = 0.5; return; } // Waiting for the doors
    // The key for more speed stops short of the afterburner, which has its own. Behind a tanker there is no afterburner, so there it asks for all it can.
    this.order = clamp((keys > 0 && !boost && !this.formation.off ? FULL : keys) + more - less + (slide ? slideOrder(t.throttle) : 0), -1, 1); if (Math.abs(this.order) > 0.05) this.pace = null;
    if (this.order < 0 || (!this.gear && s.gear === 0)) this.departing = false;
    if (this.formation.off && !down) { this.base = this.formation.speed(this.order, this.settings.aimHelp); Object.assign(i, holdSpeed(s, this.spec, this.base, 0, true)); this.throttle = i.throttle; return; }
    const landing = this.gear && !this.departing; this.base = this.pace ?? baseSpeed(this.spec, landing);
    Object.assign(i, holdSpeed(s, this.spec, this.base, this.order, landing)); this.throttle = i.throttle;
  }
  private burst = 0;
  private triggers(i: PlayerInput, alive: boolean): PlayerInput {
    const now = (a: Action) => this.held(a) || this.pressed.has(a); /* A tap can be over before the next frame */ i.gun = now('gun') || this.burst > 0; this.burst--; i.missile = now('missile'); i.flare = now('flare'); i.call = now('call') && !this.lessons; i.launch ||= this.held('launch') || (this.racing && this.active); if (this.racing) i.gun = i.missile = false; // In a race, launch means ready
    if (!alive) { i.gun = i.missile = i.flare = false; } if (this.exit !== null) i.flare = false; // The same key gets the pilot out
    return i;
  }

  /**
   * Hovering: pitch asks for speed forward and back, roll slides sideways, yaw turns, tilt aims the nose and the
   * throttle climbs or sinks. With a mouse the jet faces the circle, and the keys move it.
   * Leaving the hover, until the nozzle points back, the same sticks climb and turn as on the wings.
   */
  private hoverSticks(i: PlayerInput, s: FlightState, g: Gamepad | null, ks: { roll: number; yaw: number; push: number }, looking: boolean): void {
    const leaving = !this.hover, dz = (v = 0) => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * (Math.abs(v) - 0.12) / 0.88), f = forward(s.rot), flat = Math.max(0.2, Math.hypot(f.x, f.z)); i.throttle = clamp(this.throttle, 0, 1); i.burner = i.brake = false;
    if (leaving) i.throttle = 1;
    if (this.usingPad && g) { i.pitch = dz(g.axes[1]); i.roll = dz(g.axes[0]); if (!looking) { i.yaw = dz(g.axes[2]); i.tilt = -dz(g.axes[3]) * (this.settings.invert ? -1 : 1); } }
    else if (this.method === 'mouse' || (leaving && this.method === 'touch')) {
      if (leaving && this.aim.y < 0.17) this.aim = norm(v3(this.aim.x, this.aim.y + 0.4 / 60, this.aim.z)); // At low speed the wings need the nose high, so the circle drifts up
      Object.assign(i, hoverToward(s, this.aim, leaving)); if (Math.abs(ks.roll) > 0.01) i.roll = ks.roll; if (!leaving) i.pitch = ks.push; return;
    } else if (this.method === 'touch') { i.pitch = dz(this.touch.y); i.yaw = dz(this.touch.x); i.roll = Math.sign(i.yaw) * Math.max(0, Math.abs(i.yaw) - 0.6) / 0.4 * 0.6; } // A full push also slides that way
    else { i.pitch = ks.push; i.roll = ks.roll; i.yaw = ks.yaw; }
    // Look along the nose, and down at the landing spot when low and slow.
    const high = leaving ? 0 : Math.tan(i.tilt * TIP - 0.06 - 0.32 * this.above); this.aim = norm(lerp3(this.aim, norm(v3(f.x / flat, high, f.z / flat)), 0.06)); this.camUp = norm(lerp3(this.camUp, v3(0, 1, 0), 0.1));
  }

  /**
   * Helicopters, as in Battlefield 4: the sticks and the mouse tilt it and nothing brings it back, so flying forward means
   * tilting forward and adding lift. With "Level out when I let go", keys and thumbs set how far it leans instead, and letting go brakes to a hover.
   */
  private rotorSticks(i: PlayerInput, s: FlightState, g: Gamepad | null, keys: { pitch: number; roll: number; yaw: number }, looking: boolean): void {
    const h = handling(this.jet), dz = (v = 0) => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.12) / 0.88) ** 1.4), flip = this.settings.invert ? -1 : 1, m = this.method, ks = this.keyStick, f = forward(s.rot);
    ks.push += clamp(keys.pitch - ks.push, -DT * 6, DT * 6); i.throttle = clamp(this.throttle, 0, 1); i.brake = i.burner = false; let lift = i.throttle * 2 - 1;
    let pitch = ks.push, roll = keys.roll, yaw = keys.yaw;
    if (this.usingPad && g) { pitch = dz(g.axes[1]) * flip; roll = dz(g.axes[0]); yaw = looking ? 0 : dz(g.axes[2]); }
    else if (m === 'touch') { pitch = dz(this.touch.y) * flip; roll = dz(this.touch.x); yaw = roll * (1 - 0.85 * smoothstep(12, 40, len(s.vel))); } // Slow, it turns on the spot. Fast, the bank turns it
    if (this.settings.autoLevel && (m === 'keyboard' || m === 'touch')) { const steady = steadyRotor(s, this.jet, { pitch, roll: m === 'touch' ? roll * (0.35 + 0.65 * smoothstep(12, 40, len(s.vel))) : roll }, Math.abs(lift) < 0.06 ? (lift = 0) : lift); i.pitch = steady.pitch; i.roll = steady.roll; i.throttle = steady.throttle; }
    else {
      const t = this.tilt, x = clamp(t.x * 14 / h.roll, -1, 1), y = clamp(t.y * 14 / h.pitch, -1, 1); t.x -= x * h.roll * DT; t.y -= y * h.pitch * DT;
      i.pitch = clamp(pitch + y, -1, 1); i.roll = clamp(roll + x, -1, 1);
    }
    if (s.mode !== MODE.air) i.throttle = clamp(this.throttle, 0, 1); // Standing, only the lever counts
    i.yaw = yaw; this.aim = norm(lerp3(this.aim, f, 0.3)); this.camUp = v3(0, 1, 0);
  }

  /** The camera trails both the aim circle and the jet, so that a hard turn swings the jet out of the middle and a burst of speed pulls it away. */
  private trail(dt: number, me: JetSnap): void {
    const off = angleBetween(this.look, this.aim), want = me.mode === MODE.air && !this.hovering ? Math.min(LEASH, off * Math.exp(-dt * FOLLOW)) : 0; if (off > want) this.look = turnToward(this.look, this.aim, off - want);
    if (!this.drift || dist(this.drift, me.vel) > 150) this.drift = { ...me.vel }; this.drift = lerp3(this.drift, me.vel, 1 - Math.exp(-dt * CATCH_UP));
  }
  /** Camera position and rotation for this frame. */
  camera(me: JetSnap, speed: number): { pos: Vec3; rot: Quat } {
    this.head = null; const g = this.gaze, turned = (q: Quat): Quat => (g.yaw || g.pitch ? qMul(qMul(q, qAxis(v3(0, 1, 0), g.yaw)), qAxis(v3(1, 0, 0), -g.pitch)) : q);
    if (this.view === 'cockpit') { const rot = headTurn(me.rot, this.lookBack ? scale(forward(me.rot), -1) : this.aim); this.head = rot; return { pos: add(me.pos, rotate(me.rot, SEATS[this.jet]!.eye)), rot: turned(rot) }; }
    if (this.view === 'nose') { const q = this.lookBack ? lookRotation(scale(forward(me.rot), -1), up(me.rot)) : me.rot; return { pos: add(me.pos, rotate(me.rot, this.rotor ? v3(0, -0.6, this.lookBack ? -9 : 6.1) : v3(0, 1.5, this.lookBack ? -9 : 6.4))), rot: turned(q) }; }
    if (this.rotor) { // Closer than behind a jet. It follows the nose, but leans and dips less, so the ground stays easy to read
      const l = this.look, flat = Math.hypot(l.x, l.z), side = right(me.rot), lean = Math.atan2(-side.y, up(me.rot).y), ahead = flat < 0.05 ? l : norm(v3(l.x, l.y * 0.75, l.z)), q = qMul(lookRotation(this.lookBack ? scale(ahead, -1) : ahead), qAxis(v3(0, 0, 1), -clamp(lean, -1.2, 1.2) * 0.35 * (this.lookBack ? -1 : 1))), way = turned(q);
      const lag = this.drift ? scale(sub(this.drift, me.vel), TRAIL * 2) : v3(), far = 20 + clamp(speed / 80, 0, 1) * 3; return { pos: add(add(add(me.pos, scale(lag, Math.min(1, SLACK / Math.max(0.01, len(lag))))), scale(forward(way), -far)), v3(0, 5.6, 0)), rot: way };
    }
    const q = turned(lookRotation(this.lookBack ? scale(this.look, -1) : this.look, this.camUp)), big = this.spec.heavy ? 1.95 : this.spec.tiltrotor ? 1.35 : 1, far = 25 * big + clamp((speed - 150) / 300, 0, 1) * 7 + this.above * 5;
    const behind = this.drift ? scale(sub(this.drift, me.vel), TRAIL) : v3(), most = len(behind) > SLACK ? SLACK / len(behind) : 1;
    return { pos: add(add(add(me.pos, scale(behind, most)), scale(forward(q), -far)), scale(up(q), 6.2 * big + this.above * 2)), rot: q };
  }
}
/** Standing on something. The run-up to a race counts as flying. */
const grounded = (s: Pick<FlightState, 'mode'>): boolean => s.mode !== MODE.air && s.mode !== MODE.grid;
/** 1 for a jet hanging still just above the ground, 0 when it is high or on its way somewhere. */
const nearGround = (me: JetSnap): number => (me.mode === MODE.air ? (1 - smoothstep(12, 45, len(me.vel))) * (1 - smoothstep(30, 100, roomBelow(me).below)) : 0);
