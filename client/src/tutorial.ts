/** Flying lessons. Each step watches the training world and finishes when the pilot has done the thing. */
import { type GameEvent, HALF, type Jet, type Missile, type Terrain, type Vec3, type World, add, addScaled, clamp, dist, dot, forward, len, norm, scale, sub, v3 } from '@levelflight/shared';
import { type Action, type Method, label } from './bindings.ts';
import type { Controls } from './controls.ts';
import type { Lesson } from './ui.ts';

const RING = 75, RINGS = 4;
interface Step { title: string; text: () => string; begin?: () => void; /** Progress from 0 to 1. */ tick: (dt: number) => number }

export class Tutorial {
  /** Ring to draw, if any, and the way it faces. */
  ring: { at: Vec3; dir: Vec3 } | null = null; readonly ringSize = RING;
  finished = false;
  private world: World; private me: Jet; private ctl: Controls; private terrain: Terrain;
  private at = 0; private progress = 0; private doneFor = -1; private steps: Step[];
  private passed = 0; private before = 0; private drone: Jet | null = null; private downed = false; private missile: Missile | null = null; private wait = 0; private note = '';

  constructor(world: World, myId: number, ctl: Controls, terrain: Terrain) {
    this.world = world; this.me = world.jets.get(myId)!; this.ctl = ctl; this.terrain = terrain;
    const k = (a: Action) => this.name(a), by = (t: Record<Method, string>) => t[ctl.method];
    this.steps = [
      { title: 'Steer', begin: () => { this.passed = 0; this.nextRing(); }, tick: () => this.rings(), text: () => `Fly through the yellow rings. ${by({
        mouse: 'Move the mouse to put the circle on the ring. The jet banks and turns by itself.',
        keyboard: 'Tilt the wings with the Left and Right arrows, then hold the Down arrow to pull round the turn. Let go and the jet levels out.',
        touch: 'Put your left thumb anywhere on the left half and drag toward the ring.',
        gamepad: 'Tilt the wings with the left stick, then pull it back to turn. Let go and the jet levels out.' })}` },
      { title: 'Afterburner', begin: () => { this.before = this.speed; }, tick: () => (this.speed - this.before) / Math.max(20, 300 - this.before), text: () => `Go faster than 1080 km/h. ${by({
        mouse: 'Hold W, or Shift, to light the afterburner.', keyboard: 'Hold W, or Shift, to light the afterburner.', touch: 'Slide the throttle on the right all the way up, into the yellow.', gamepad: 'Hold the right trigger all the way in.' })}` },
      { title: 'Slow down', begin: () => { this.before = this.speed; }, tick: () => (this.before - this.speed) / Math.max(20, this.before - 180), text: () => `Slow to 650 km/h. The jet turns tighter when it is slower. ${by({
        mouse: 'Hold S. At zero throttle the air brake opens.', keyboard: 'Hold S. At zero throttle the air brake opens.', touch: 'Slide the throttle all the way down. The bottom end is the air brake.', gamepad: 'Hold the left trigger all the way in.' })}` },
      { title: 'Heat seeker', begin: () => { this.ctl.weapon = 0; this.target(1700, 190, 40); }, tick: () => this.hunt(1700, 190, 40, 0), text: () => `Keep the nose near the red target until it says Locked, then fire with ${k('missile')}. Heat seekers reach about 3 km.${ctl.weapon === 0 ? '' : ` You have radar missiles picked. Press ${k('swap')} to swap.`}` },
      { title: 'Radar missile', begin: () => this.target(4300, 190, 40), tick: () => this.hunt(4300, 190, 40, 1), text: () => (ctl.weapon === 0 ? `This target is too far for a heat seeker. Press ${k('swap')} to swap to radar missiles.` : `Radar missiles reach 6 km but take longer to lock. Point at the target, wait for Locked, and fire with ${k('missile')}.`) },
      { title: 'Gun', begin: () => { this.ctl.weapon = 0; this.target(750, 160, 28); }, tick: () => this.hunt(750, 160, 28, -1), text: () => `Get within 1 km. Put the nose on the small yellow circle ahead of the target and hold ${k('gun')}. Slow down so you stay behind it.` },
      { title: 'Flares', begin: () => { this.missile = null; this.wait = 4; this.note = ''; }, tick: (dt) => this.dodge(dt), text: () => `${this.note || `A missile will come from behind.`} When the warning says it is close, drop flares with ${k('flare')}. Turning hard helps too.` },
    ];
    this.start();
  }
  private name(a: Action): string { const l = label(a, this.ctl.method); return this.ctl.method === 'touch' ? `the ${l} button` : l; }
  private get speed(): number { return len(this.me.flight.vel); }
  private start(): void { this.world.refill(this.me); this.progress = 0; this.doneFor = -1; this.steps[this.at].begin?.(); }

  /** Once per frame while the match is running. */
  update(dt: number): void {
    if (this.finished || dt <= 0) return;
    if (this.ctl.pressed.has('skip')) { this.advance(); return; }
    if (this.doneFor >= 0) { if ((this.doneFor += dt) > 1.6) this.advance(); return; }
    if (!this.me.alive) return;
    this.progress = clamp(this.steps[this.at].tick(dt), 0, 1); if (this.progress >= 1) { this.doneFor = 0; this.ring = null; }
  }
  private advance(): void {
    this.ring = null; if (this.drone) { this.world.removeJet(this.drone.id); this.drone = null; }
    this.world.missiles = this.world.missiles.filter((m) => m.target !== this.me.id); this.missile = null;
    if (++this.at >= this.steps.length) { this.finished = true; return; } this.start();
  }
  onEvent(e: GameEvent): void { if (e.t === 'kill' && this.drone && e.victim === this.drone.id && e.killer === this.me.id) this.downed = true; }
  lesson(): Lesson | null {
    if (this.finished) return null; const s = this.steps[this.at], m = this.ctl.method;
    return { title: s.title, text: s.text(), step: this.at + 1, steps: this.steps.length, progress: this.progress, done: this.doneFor >= 0, skip: label('skip', m), tap: m === 'touch' };
  }
  tips(): string[] {
    const k = (a: Action) => { const n = this.name(a); return n[0].toUpperCase() + n.slice(1); };
    return [`${k('target')} picks the next target. Go for the ones a teammate is already fighting.`, 'Hills block missiles. Put one between you and the missile when you run out of flares.', 'Fly low past your own carrier or runway to repair and rearm.', `${k('pause')} pauses and lists every control.`];
  }

  // --- Rings ------------------------------------------------------------------
  private nextRing(): void {
    const s = this.me.flight, f = norm(s.vel), head = Math.atan2(f.x, f.z), side = this.passed % 2 ? -1 : 1, height = [0, 160, -140, 120][this.passed % 4], edge = HALF - 1700;
    let best = v3(), least = Infinity; // Gentle turns first, unless they lead to hills or the edge of the map.
    for (const turn of [0.32 * side, 0.12 * side, -0.32 * side, 0.7 * side, -0.7 * side, 1.2, -1.2]) {
      const dir = v3(Math.sin(head + turn), 0, Math.cos(head + turn)), at = add(s.pos, scale(dir, 1500)); at.y = clamp(s.pos.y + height, 500, 1900);
      let hill = 0; for (const d of [500, 1000, 1500, 2200, 3000]) { const p = add(s.pos, scale(dir, d)); hill = Math.max(hill, this.terrain.surface(p.x, p.z) + 260 - at.y); }
      const cost = Math.abs(turn) * 60 + hill * 3 + Math.max(0, Math.abs(at.x) - edge, Math.abs(at.z) - edge) * 2; if (cost < least) { least = cost; best = at; if (hill > 0) best.y += hill; }
    }
    this.ring = { at: best, dir: norm(sub(best, s.pos)) };
  }
  private rings(): number {
    const r = this.ring; if (!r) { this.nextRing(); return this.passed / RINGS; }
    const rel = sub(this.me.flight.pos, r.at), along = dot(rel, r.dir), off = len(addScaled({ ...rel }, r.dir, -along));
    if (along > 0) { if (off < RING * 1.15 && along < 60) this.passed++; if (this.passed < RINGS) this.nextRing(); } // A miss just brings another ring.
    else if (len(rel) > 2600) this.nextRing();
    return this.passed / RINGS;
  }

  // --- Targets ----------------------------------------------------------------
  private target(range: number, speed: number, health: number): void {
    if (this.drone) this.world.removeJet(this.drone.id); this.downed = false; const s = this.me.flight, f = forward(s.rot), flat = norm(v3(f.x, 0, f.z)), edge = HALF - 1500, pos = add(s.pos, scale(flat, range));
    pos.x = clamp(pos.x, -edge, edge); pos.z = clamp(pos.z, -edge, edge); pos.y = Math.max(clamp(s.pos.y, 600, 2000), this.terrain.surface(pos.x, pos.z) + 400);
    // It leaves straight ahead, or toward the middle of the map when the edge is near.
    const goal = add(pos, scale(flat, 6000)); goal.x = clamp(goal.x, -4800, 4800); goal.z = clamp(goal.z, -4800, 4800); goal.y = Math.max(900, pos.y);
    this.drone = this.world.addDrone(pos, goal, speed, health); this.ctl.target = this.drone.id;
  }
  /** Weapon -1 is the gun. */
  private hunt(range: number, speed: number, health: number, weapon: number): number {
    if (this.downed) { this.drone = null; return 1; }
    if (!this.drone?.alive || dist(this.drone.flight.pos, this.me.flight.pos) > Math.max(5200, range * 1.6)) { this.target(range, speed, health); return 0; }
    if (weapon < 0) return 0.9 * (1 - this.drone.health / health);
    if (this.me.ammo[weapon as 0 | 1] === 0 && !this.world.missiles.some((m) => m.owner === this.me.id)) this.world.refill(this.me);
    return this.me.lockTarget === this.drone.id ? this.me.lock * 0.7 : 0;
  }

  // --- Flares -----------------------------------------------------------------
  private dodge(dt: number): number {
    const m = this.missile, gone = m && !this.world.missiles.includes(m);
    if (m?.decoy) return 1;
    if (gone || m?.lost) { this.missile = null; this.wait = 3.5; this.note = 'That one was not fooled. Here comes another.'; this.world.missiles = this.world.missiles.filter((x) => x !== m); this.world.refill(this.me); return 0; }
    if (!m && (this.wait -= dt) <= 0) this.missile = this.world.practiceMissile(this.me, 2300);
    return m ? 0.5 : 0;
  }
}
