/** Mouse, keyboard and gamepad, turned into stick input and a camera direction. */
import {
  type FlightState, JETS, type JetId, type JetSnap, MODE, type MissileType, NO_TARGET, type PlayerInput, type Quat, type Snapshot, type Team, type Vec3, add, angleBetween,
  clamp, climbingAway, dist, dot, forward, lerp3, lookRotation, neutralPlayerInput, norm, qAxis, right, rotate, scale, steerToward, sub, takeoffInput, up, v3,
} from '@levelflight/shared';

export interface Settings { sensitivity: number; invert: boolean; volume: number; quality: 'low' | 'medium' | 'high'; name: string; jet: string; server: string; takeoff: 'manual' | 'automatic' }
/** Names of the controls as the on-screen help says them. */
export const KEY_LABELS = { gear: 'G', hook: 'H', launch: 'L', throttleUp: 'W', throttleDown: 'S' };

export class Controls {
  /** Where the player wants the jet to go. The camera follows this, and the jet chases it. */
  aim: Vec3 = v3(0, 0, 1);
  private camUp: Vec3 = v3(0, 1, 0);
  throttle = 0.9; weapon: MissileType = 0; target = NO_TARGET;
  /** Lever positions, true for down. */
  gear = true; hook = false;
  /** Which jet is being flown, for automatic takeoff. */
  jet: JetId = 'falcon'; private autopilot = false;
  view: 'chase' | 'nose' = 'chase';
  scoreboard = false; lookBack = false; usingPad = false;
  /** Presses since the last frame, for sounds and hints. */
  pressed = new Set<string>();
  private keys = new Set<string>(); private buttons = new Set<number>();
  private canvas: HTMLCanvasElement; private settings: Settings;
  /** Cursor offset from the centre, used when the browser will not capture the mouse. */
  private cursor = { x: 0, y: 0 }; captureFailed = false;
  active = false; onEscape: () => void = () => {};
  private padPrev: boolean[] = [];

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.canvas = canvas; this.settings = settings;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'AltLeft'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape') { this.onEscape(); return; }
      if (!e.repeat) { this.keys.add(e.code); this.pressed.add(e.code); }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });
    canvas.addEventListener('mousedown', (e) => { if (!this.active) return; if (!this.locked) this.capture(); this.buttons.add(e.button); this.pressed.add(`Mouse${e.button}`); });
    addEventListener('mouseup', (e) => { this.buttons.delete(e.button); });
    addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('wheel', (e) => { if (this.active && Math.abs(e.deltaY) > 4) this.pressed.add('Swap'); }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (!this.active) return; this.usingPad = false;
      if (this.locked) this.turnAim(e.movementX * 0.0021 * this.settings.sensitivity, e.movementY * 0.0021 * this.settings.sensitivity);
      else this.cursor = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
    });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && this.active && !this.captureFailed) this.onEscape(); });
  }
  get locked(): boolean { return document.pointerLockElement === this.canvas; }
  capture(): void {
    if (this.captureFailed) return;
    const fail = () => { this.captureFailed = true; };
    try { const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(fail); } catch { fail(); }
    if (!('requestPointerLock' in this.canvas)) fail();
  }
  release(): void { if (this.locked) document.exitPointerLock(); this.keys.clear(); this.buttons.clear(); }

  private turnAim(x: number, y: number): void {
    const q = this.cameraRotation(), iy = this.settings.invert ? -y : y;
    this.aim = norm(rotate(qAxis(up(q), x), this.aim)); this.aim = norm(rotate(qAxis(right(q), iy), this.aim));
  }
  /** Point the view along the jet, for spawns. */
  reset(s: JetSnap): void {
    const down = s.mode !== MODE.air; this.aim = forward(s.rot); this.camUp = v3(0, 1, 0); this.throttle = down ? 0 : 1; this.target = NO_TARGET;
    this.gear = down; this.hook = false; this.autopilot = down && this.settings.takeoff === 'automatic';
  }
  cameraRotation(): Quat { return lookRotation(this.aim, this.camUp); }

  /** Once per drawn frame. */
  frame(dt: number, me: JetSnap | undefined, snap: Snapshot, team: Team): void {
    if (!this.locked && this.captureFailed && this.active && !this.usingPad) {
      const f = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.06) ** 1.6; this.turnAim(f(this.cursor.x) * dt * 2.3, f(this.cursor.y) * dt * 1.9);
    }
    // Ease the horizon level again after loops.
    const level = v3(0, 1, 0), k = (1 - Math.exp(-dt * 2.5)) * (1 - Math.abs(this.aim.y) ** 3); this.camUp = lerp3(this.camUp, level, k);
    this.camUp = norm(sub(this.camUp, scale(this.aim, dot(this.camUp, this.aim))));

    const p = this.pressed;
    if (p.has('Swap') || p.has('KeyX')) this.weapon = this.weapon ? 0 : 1; if (p.has('Digit1')) this.weapon = 0; if (p.has('Digit2')) this.weapon = 1;
    if (p.has('KeyV')) this.view = this.view === 'chase' ? 'nose' : 'chase';
    this.scoreboard = this.keys.has('Tab') || !!this.pad()?.buttons[8]?.pressed; this.lookBack = this.keys.has('KeyC') || this.buttons.has(1);

    if (!me?.alive) return;
    if (p.has('KeyG')) this.gear = me.mode !== MODE.air || !this.gear; // Weight on the wheels locks the lever.
    if (p.has('KeyH')) this.hook = !this.hook;
    if (me.mode === MODE.tow || me.mode === MODE.catapult) { this.hook = false; if (this.settings.takeoff === 'automatic') this.autopilot = true; }
    const enemies = snap.jets.filter((j) => j.alive && this.teamOf(j.id) !== team);
    const now = enemies.find((j) => j.id === this.target);
    if (p.has('KeyT') || p.has('KeyR')) {
      const ranked = enemies.map((j) => ({ j, a: angleBetween(this.aim, sub(j.pos, me.pos)) + dist(j.pos, me.pos) / 14000 })).sort((a, b) => a.a - b.a);
      const next = ranked[0]?.j.id === this.target ? ranked[1] ?? ranked[0] : ranked[0]; if (next) this.target = next.j.id;
    } else if (!now) {
      let best = Infinity; this.target = NO_TARGET;
      for (const j of enemies) { const c = dist(j.pos, me.pos) * (1 + angleBetween(this.aim, sub(j.pos, me.pos))); if (c < best) { best = c; this.target = j.id; } }
    }
  }
  teamOf: (id: number) => Team = () => 0;

  private pad(): Gamepad | null { return this.active ? [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected && g.axes.length >= 2) ?? null : null; }

  /** Once per simulation tick. */
  tick(s: FlightState, alive: boolean): PlayerInput {
    const i = neutralPlayerInput(), k = this.keys, has = (...c: string[]) => c.some((x) => k.has(x)), dt = 1 / 60;
    i.weapon = this.weapon; i.target = this.target; i.throttle = this.throttle; i.gear = this.gear; i.hook = this.hook;
    if (!this.active) { Object.assign(i, steerToward(s, v3(this.aim.x, 0.02, this.aim.z))); return i; }
    const g = this.pad(), dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.12) / 0.88) ** 1.5), bt = (n: number) => !!g?.buttons[n]?.pressed;
    if (g && (Math.abs(dz(g.axes[0])) > 0 || Math.abs(dz(g.axes[1])) > 0 || g.buttons.some((b) => b.pressed))) this.usingPad = true;

    if (has('KeyW')) this.throttle = Math.min(1, this.throttle + dt * 0.9); if (has('KeyS')) this.throttle = Math.max(0, this.throttle - dt * 1.1);
    i.burner = has('ShiftLeft', 'ShiftRight') || (has('KeyW') && this.throttle >= 1); i.brake = has('KeyS') && this.throttle <= 0.02;

    // Look a little above the horizon off the bow, so the jet climbs away.
    if (s.mode === MODE.stroke && this.aim.y < 0.14) this.aim = norm(v3(this.aim.x, this.aim.y + dt * 0.12, this.aim.z));
    i.launch = has('KeyL') || bt(12);

    const stick = { pitch: 0, roll: 0, yaw: 0 }; let direct = false;
    if (this.usingPad && g) {
      stick.roll = dz(g.axes[0]); stick.pitch = dz(g.axes[1]) * (this.settings.invert ? -1 : 1); direct = true;
      if (Math.abs(stick.roll) < 0.05 && Math.abs(stick.pitch) < 0.05) { // Level off gently when the stick is centred near level flight.
        const r = right(s.rot).y; if (Math.abs(r) < 0.35 && up(s.rot).y > 0) stick.roll = clamp(r * 2, -0.4, 0.4);
      }
      const rest = s.mode !== MODE.air ? 0 : s.gear > 0 ? 0.3 : 0.72; // Where the throttle sits with both triggers released.
      this.throttle = rest + (1 - rest) * (g.buttons[7]?.value ?? 0) - rest * (g.buttons[6]?.value ?? 0); i.throttle = clamp(this.throttle, 0, 1);
      i.burner ||= (g.buttons[7]?.value ?? 0) > 0.6; i.brake ||= (g.buttons[6]?.value ?? 0) > 0.8; i.gun = bt(5); i.missile = bt(0); i.flare = bt(1);
      [2, 3, 11, 13, 14].forEach((n) => { if (bt(n) && !this.padPrev[n]) this.pressed.add({ 2: 'Swap', 3: 'KeyT', 11: 'KeyV', 13: 'KeyG', 14: 'KeyH' }[n]!); this.padPrev[n] = bt(n); });
    }
    if (has('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight')) { direct = true; stick.pitch = (has('ArrowDown') ? 1 : 0) - (has('ArrowUp') ? 0.7 : 0); stick.roll = (has('ArrowRight') ? 1 : 0) - (has('ArrowLeft') ? 1 : 0); }
    if (direct) { Object.assign(i, stick); this.aim = norm(lerp3(this.aim, forward(s.rot), 0.14)); this.camUp = norm(lerp3(this.camUp, up(s.rot), 0.02)); }
    else {
      Object.assign(i, steerToward(s, this.aim));
      if (has('KeyA', 'KeyD')) { i.roll = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0); i.pitch = clamp(i.pitch, -0.2, 1); }
    }
    if (has('KeyQ', 'KeyE')) i.yaw = (has('KeyE') ? 1 : 0) - (has('KeyQ') ? 1 : 0);
    i.throttle = clamp(this.throttle, 0, 1);
    i.gun ||= this.buttons.has(0); i.missile ||= this.buttons.has(2) || has('Space'); i.flare ||= has('KeyF');
    if (this.autopilot) {
      if (climbingAway(s)) { this.autopilot = false; this.gear = false; this.throttle = 1; } else Object.assign(i, takeoffInput(s, JETS[this.jet]));
    }
    if (!alive) { i.gun = i.missile = i.flare = false; }
    return i;
  }

  /** Camera position and rotation for this frame. */
  camera(me: JetSnap, speed: number): { pos: Vec3; rot: Quat } {
    if (this.view === 'nose') { const q = this.lookBack ? lookRotation(scale(forward(me.rot), -1), up(me.rot)) : me.rot; return { pos: add(me.pos, rotate(me.rot, v3(0, 1.5, this.lookBack ? -9 : 6.4))), rot: q }; }
    const dir = this.lookBack ? scale(this.aim, -1) : this.aim, q = lookRotation(dir, this.camUp), far = 25 + clamp((speed - 150) / 300, 0, 1) * 7;
    return { pos: add(add(me.pos, scale(dir, -far)), scale(up(q), 6.2)), rot: q };
  }
}
