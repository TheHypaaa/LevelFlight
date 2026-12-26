/** Flying lessons. Each step watches the training world and finishes when the pilot has done the thing. */
import { NO_LIMIT, TANKER, type TankerTrack, addTanker, homeTrack, lookRotation, offContact, tankerPose, contactPoint, ORDER, APPROACHES, type Approach, type GameEvent, HALF, MODE, approachSpeed, climbingAway, footing, guide, rotateSpeed, JETS, type Jet, type Missile, type Terrain, type Vec3, type World, add, addScaled, clamp, dist, dot, forward, len, norm, scale, sub, v3 } from '@levelflight/shared';
import { type Action, type Method, label, liftKey, say } from './bindings.ts';
import type { Controls } from './controls.ts';
import type { Lesson } from './ui.ts';

const RING = 75, RINGS = 4, OUT = 2200;
const CARRIER = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!;
/** The end that is approached over open water inside the map. */
const RUNWAY = APPROACHES.filter((a) => a.kind === 'airfield' && a.team === 0)[1];
/** Fuel at the start of the refuelling lesson, and when it is done. */
const LOW = 0.25, ENOUGH = 0.7;
const kmh = (v: number): number => Math.round((v * 3.6) / 10) * 10;
/** Lessons that place the jet themselves start over after a crash. */
interface Step { restart?: boolean; title: string; text: () => string; begin?: () => void; /** Progress from 0 to 1. */ tick: (dt: number) => number }

export class Tutorial {
  /** Ring to draw, if any, and the way it faces. */
  ring: { at: Vec3; dir: Vec3 } | null = null; readonly ringSize = RING;
  finished = false;
  private world: World; private me: Jet; private ctl: Controls; private terrain: Terrain;
  private at = 0; private progress = 0; private doneFor = -1; private steps: Step[];
  private passed = 0; private before = 0; private drone: Jet | null = null; private wing: Jet | null = null; private tanker: Jet | null = null; private downed = false; private missile: Missile | null = null; private wait = 0; private note = ''; private deaths = 0; private alive = 0;

  constructor(world: World, myId: number, ctl: Controls, terrain: Terrain) {
    this.world = world; this.me = world.jets.get(myId)!; this.ctl = ctl; this.terrain = terrain;
    const k = (a: Action) => this.name(a), by = (t: Record<Method, string>) => t[ctl.method];
    const all: Step[] = [
      { title: 'Steer', begin: () => { this.passed = 0; this.nextRing(); }, tick: () => this.rings(), text: () => `Fly through the yellow rings. ${by({
        mouse: 'Move the mouse to put the orange circle on the ring. The jet turns after it, and the green circle shows where the nose points.',
        keyboard: 'Tilt the wings with the Left and Right arrows, then hold the Down arrow to pull round the turn. Let go and the jet levels out.',
        touch: 'Put your left thumb anywhere on the left half and drag toward the ring.',
        gamepad: 'Tilt the wings with the left stick, then pull it back to turn. Let go and the jet levels out.' })}` },
      { title: 'Afterburner', begin: () => { this.before = this.speed; }, tick: () => (this.speed - this.before) / Math.max(20, 300 - this.before), text: () => `Go faster than 1080 km/h. Left alone, the jet flies at its base speed. The afterburner drains the fuel bar on the right in most modes, and it fills up again when you let go. ${by({
        mouse: 'Hold Shift for the afterburner. W alone goes faster without it.', keyboard: 'Hold Shift for the afterburner. W alone goes faster without it.', touch: 'Slide the speed slider on the right all the way up, into the yellow.', gamepad: 'Hold the right trigger all the way in.' })}` },
      { title: 'Slow down', begin: () => { this.before = this.speed; }, tick: () => (this.before - this.speed) / Math.max(20, this.before - 180), text: () => `Slow to 650 km/h. ${by({
        mouse: 'Hold S. Let go, and the jet returns to its base speed.', keyboard: 'Hold S. Let go, and the jet returns to its base speed.', touch: 'Slide the speed slider all the way down. The middle is the base speed.', gamepad: 'Hold the left trigger all the way in. Let go, and the jet returns to its base speed.' })} The jet turns best at the thick mark on the speed bar, and the bar's arrow turns yellow there.` },
      { title: 'Heat seeker', begin: () => { this.ctl.weapon = 0; this.target(1700, 190, 40); }, tick: () => this.hunt(1700, 190, 40, 0), text: () => `Keep the nose near the red target until it says Locked, then fire with ${k('missile')}. Heat seekers reach about 3 km.${ctl.weapon === 0 ? '' : ` You have radar missiles picked. Press ${k('swap')} to swap.`}` },
      { title: 'Radar missile', begin: () => this.target(4300, 190, 40), tick: () => this.hunt(4300, 190, 40, 1), text: () => (ctl.weapon === 0 ? `This target is too far for a heat seeker. Press ${k('swap')} to swap to radar missiles.` : `Radar missiles reach 6 km but take longer to lock. Point at the target, wait for Locked, and fire with ${k('missile')}.`) },
      { title: 'Gun', begin: () => { this.ctl.weapon = 0; this.target(750, 160, 28); }, tick: () => this.hunt(750, 160, 28, -1), text: () => `Get within 1 km. Put the nose on the small yellow circle ahead of the target and hold ${k('gun')}. Slow down so you stay behind it.` },
      { title: 'Flares', begin: () => { this.missile = null; this.wait = 4; this.note = ''; }, tick: (dt) => this.dodge(dt), text: () => `${this.note || `A missile will come from behind.`} The arrow shows where from and how far. When the warning says it is close, drop flares with ${k('flare')}. Turning hard helps too.` },
      { title: 'Your CCA', begin: () => { this.wing = this.world.addWingman(this.me); this.target(2600, 180, 30); }, tick: () => this.command(), text: () => `A CCA flies beside you, a jet without a pilot that fights for you. In a match you earn two with 300 points in one life. ${this.wing?.bot?.order === ORDER.attack ? 'It is on the attack. Keep flying and let it work. The same button calls it back.' : `Press ${k('order')} to send it after the red target. Holding it down lets a CCA attack whatever it likes.`}` },
      { title: 'Refuelling', restart: true, begin: () => this.meetTanker(), tick: () => this.refuel(), text: () => this.note + this.refuelText() },
      { title: 'Carrier takeoff', restart: true, begin: () => this.place('catapult'), tick: () => this.departure(), text: () => this.departureText() },
      { title: 'Carrier landing', restart: true, begin: () => this.place(CARRIER), tick: () => this.arrival(CARRIER), text: () => this.note + this.arrivalText(CARRIER) },
      ...(this.spec.hovers ? this.hoverSteps() : []),
      { title: 'Runway takeoff', restart: true, begin: () => this.place('runway'), tick: () => this.departure(), text: () => this.departureText() },
      { title: 'Runway landing', restart: true, begin: () => this.place(RUNWAY), tick: () => this.arrival(RUNWAY), text: () => this.note + this.arrivalText(RUNWAY) },
    ];
    this.steps = this.spec.hovers ? all.filter((s) => s.title !== 'Carrier landing') : all; // No hook for the wires
    this.start();
  }
  private name(a: Action): string { return say(a, this.ctl.method); }
  private get speed(): number { return len(this.me.flight.vel); }
  private start(): void { this.note = ''; this.world.refill(this.me); this.progress = 0; this.doneFor = -1; this.steps[this.at].begin?.(); }

  /** Once per frame while the match is running. */
  update(dt: number): void {
    if (this.finished || dt <= 0) return;
    if (this.ctl.pressed.has('skip')) { this.advance(); return; }
    if (this.doneFor >= 0) { if ((this.doneFor += dt) > 1.6) this.advance(); return; }
    if (!this.me.alive) { this.alive = 0; return; } this.alive += dt;
    if (this.me.deaths !== this.deaths && this.alive > 0.3) { this.deaths = this.me.deaths; if (this.steps[this.at].restart) { this.note = 'That wrecked the jet. Try again. '; this.steps[this.at].begin?.(); } }
    this.progress = clamp(this.steps[this.at].tick(dt), 0, 1); if (this.progress >= 1) { this.doneFor = 0; this.ring = null; }
  }
  private advance(): void {
    this.ring = null; if (this.tanker) { this.world.removeJet(this.tanker.id); this.tanker = null; this.me.flight.fuel = NO_LIMIT; } if (this.wing) { this.world.removeJet(this.wing.id); this.wing = null; } if (this.drone) { this.world.removeJet(this.drone.id); this.drone = null; }
    this.world.missiles = this.world.missiles.filter((m) => m.target !== this.me.id); this.missile = null;
    if (++this.at >= this.steps.length) { this.finished = true; return; } this.start();
  }
  onEvent(e: GameEvent): void { if (e.t === 'kill' && this.drone && e.victim === this.drone.id && e.killer === (this.wing ?? this.me).id) this.downed = true; }
  lesson(): Lesson | null {
    if (this.finished) return null; const s = this.steps[this.at], m = this.ctl.method;
    return { title: s.title, text: s.text(), step: this.at + 1, steps: this.steps.length, progress: this.progress, done: this.doneFor >= 0, skip: label('skip', m), tap: m === 'touch' };
  }
  tips(): string[] {
    const k = (a: Action) => { const n = this.name(a); return n[0].toUpperCase() + n.slice(1); };
    return [`Points in one life bring support: two CCAs at 300, kamikaze drones at 500 and a B-21 at 800. ${k('call')} sends the last two at your target.`, `In a match you lead wingmen. ${k('order')} sends them after your target or has them cover you, ${k('regroup')} calls them back beside you.`, `${k('target')} picks the next target. Go for the ones a teammate is already fighting.`, 'Hills block missiles. Put one between you and the missile when you run out of flares.', 'Fly low past your own carrier or runway to repair and rearm.', `${k('pause')} pauses and lists every control.`];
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
    if (this.me.ammo[weapon] === 0 && !this.world.missiles.some((m) => m.owner === this.me.id)) this.world.refill(this.me);
    return this.me.lockTarget === this.drone.id ? this.me.lock * 0.7 : 0;
  }

  /** Done once the CCA, not the pilot, has shot the target down. */
  private command(): number {
    if (this.downed) { this.drone = null; return 1; } const w = this.wing!; if (!w.alive) return 0;
    if (!this.drone?.alive || dist(this.drone.flight.pos, this.me.flight.pos) > 6000) { this.target(2600, 180, 30); return 0; }
    if (w.ammo.every((n) => n === 0) && !this.world.missiles.some((m) => m.owner === w.id)) this.world.refill(w); return w.bot!.order === ORDER.attack ? 0.3 + w.lock * 0.4 : 0;
  }

  // --- Flares -----------------------------------------------------------------
  private dodge(dt: number): number {
    const m = this.missile, gone = m && !this.world.missiles.includes(m);
    if (m?.decoy) return 1;
    if (gone || m?.lost) { this.missile = null; this.wait = 3.5; this.note = 'That one was not fooled. Here comes another.'; this.world.missiles = this.world.missiles.filter((x) => x !== m); this.world.refill(this.me); return 0; }
    if (!m && (this.wait -= dt) <= 0) this.missile = this.world.practiceMissile(this.me, 2300);
    return m ? 0.5 : 0;
  }

  // --- Refuelling -------------------------------------------------------------
  /** Low on fuel, some way behind a tanker that has a long straight ahead of it. */
  private meetTanker(): void {
    if (this.tanker) this.world.removeJet(this.tanker.id); const track: TankerTrack = { ...homeTrack(this.terrain, 0), leg: 9000 }, start = 800; this.tanker = addTanker(this.world, 0, track, start);
    const p = tankerPose(track, start), s = this.me.flight; Object.assign(s, { pos: add(contactPoint(p), add(scale(p.dir, -900), v3(p.dir.z * 60, -40, -p.dir.x * 60))), rot: lookRotation(p.dir), vel: scale(p.dir, 220), rates: v3(), engine: 0.6, mode: MODE.air, gear: 0, vtol: 0, fuel: LOW });
    this.world.refill(this.me); this.ctl.reset(s);
  }
  private refuel(): number {
    const t = this.tanker!, s = this.me.flight; if (s.fuel >= ENOUGH) return 1; if (dist(t.flight.pos, s.pos) > 3500) { this.note = 'You lost the tanker, so here is another go. '; this.meetTanker(); return 0; }
    return this.me.boom >= 1 || s.fuel > LOW ? 0.4 + 0.6 * clamp((s.fuel - LOW) / (ENOUGH - LOW), 0, 1) : 0.4 * clamp(1 + offContact(t.flight, s.pos).z / 900, 0, 1);
  }
  private refuelText(): string {
    const t = this.tanker!, off = offContact(t.flight, this.me.flight.pos), m = this.ctl.method, faster = m === 'touch' ? 'push the slider up a little' : `hold ${this.name('faster')}`, slower = m === 'touch' ? 'pull it down' : this.name('slower');
    if (this.me.boom >= 1) return 'Fuel is flowing. Stay with the tanker.'; if (this.me.boom > 0) return 'Hold it there. The boom is coming.';
    if (off.z < -320) return 'Long flights need fuel. Fly up behind the tanker, through the green frames.';
    if (off.z > TANKER.box.z) return `Too close. Drop back a little: ${m === 'touch' ? slower : `hold ${slower}`}.`;
    return `Your jet matches the tanker's speed by itself. Keep the ball in the green square with small corrections, and ${faster} to creep closer${m === 'touch' ? '' : `. ${slower} drops back`}.`;
  }

  // --- Hovering ---------------------------------------------------------------
  private hoverSteps(): Step[] {
    const s = () => this.me.flight, k = (a: Action) => this.name(a), m = () => this.ctl.method, rotors = !!this.spec.tiltrotor, still = () => clamp(1 - (this.speed - 4) / 120, 0, 1);
    const move = () => ({ mouse: 'W and S move forward and back, A and D slide, and the nose follows the mouse', keyboard: 'the Up and Down arrows move forward and back, Left and Right slide, A and D turn', touch: 'drag up on the left half to move forward and sideways to turn', gamepad: 'the left stick moves the jet, the right stick turns it' }[m()]);
    const down = () => (m() === 'touch' ? 'pull the slider down' : `hold ${k(liftKey(false, m()))}`), up = () => (m() === 'touch' ? 'push the slider up' : `hold ${k(liftKey(true, m()))}`);
    return [
      { title: 'Hover', restart: true, begin: () => { this.wait = 3; this.place(CARRIER, 2100); this.ctl.gear = false; }, text: () => (this.ctl.hover ? (s().vtol < 1 ? rotors ? 'It slows down and tilts its rotors up. Wait for it.' : 'The jet slows down, opens its doors and turns its nozzle down. Wait for it.' : `You are standing on ${rotors ? 'the rotors' : 'the jet\'s thrust'}. To go down, ${down()}, and to go up, ${up()}. Let go to hold your height. Stay still for a moment.`) : `This jet can stop in the air. Press ${k('vtol')} to hover.`),
        tick: (dt) => { if (s().vtol >= 1 && this.speed < 12 && s().mode === MODE.air) this.wait -= dt; return this.wait <= 0 ? 1 : 0.3 * s().vtol * still() + 0.6 * (1 - this.wait / 3); } },
      { title: 'Vertical landing', restart: true, begin: () => this.place(CARRIER, 900), tick: () => this.setDown(), text: () => this.note + (!this.ctl.hover ? `Your carrier is straight ahead. Press ${k('vtol')} to hover.` : s().vtol < 1 ? `The ${rotors ? 'rotors are tilting up' : 'nozzle is turning down'}.` : !this.ctl.gear ? `Lower the gear with ${k('gear')}.` : footing(s().pos)?.kind === 'deck' ? (this.speed > 6 ? 'You are over the deck. Stop here.' : `Now ${down()} until the wheels touch. The jet slows for the deck by itself.`) : `Move over the deck: ${move()}. The ring shows the spot below you, and turns green over the deck.`) },
      { title: 'Vertical takeoff', restart: true, begin: () => { if (s().mode === MODE.air) this.place('catapult'); }, text: () => (s().mode !== MODE.air ? (this.ctl.hover ? (s().vtol < 1 ? `The ${rotors ? 'rotors are tilting up' : 'doors are opening'}.` : `Now ${up()} to rise from the deck.`) : `Press ${k('vtol')} to ${rotors ? 'hover, so that it stays over the deck when it rises' : 'open the doors'}.`) : this.ctl.hover ? 'Keep climbing.' : 'Fly away.') + (s().mode === MODE.air && s().pos.y > 45 && this.ctl.hover ? ` High enough. Press ${k('vtol')} again to fly off on the wings.` : ''),
        tick: () => (s().mode !== MODE.air ? 0.3 * s().vtol : s().vtol === 0 && this.speed > 90 ? 1 : 0.4 + 0.3 * clamp((s().pos.y - 22) / 25, 0, 1) + 0.25 * (this.ctl.hover ? 0 : 1 - s().vtol)) },
    ];
  }
  private setDown(): number {
    const s = this.me.flight, g = guide(CARRIER, s.pos); if (s.mode !== MODE.air) return footing(s.pos)?.kind === 'deck' && this.speed < 2 ? 1 : 0.9;
    if (g.left < -900 || g.left > OUT + 900 || Math.abs(g.across) > 1200) { this.note = 'You flew past, so here is another go. '; this.place(CARRIER, 900); return 0; }
    return 0.25 * s.vtol + 0.55 * clamp(1 - Math.abs(g.left) / 900, 0, 1);
  }

  // --- Takeoffs and landings --------------------------------------------------
  private place(at: 'catapult' | 'runway' | Approach, out = OUT): void {
    this.world.stage(this.me, at, out); this.world.refill(this.me); this.ctl.reset(this.me.flight); if (typeof at === 'object') this.ctl.pace = this.speed; // Stays slow until the gear is down
  }
  private departure(): number { const s = this.me.flight; return climbingAway(s) ? 1 : s.mode === MODE.catapult || (this.spec.tiltrotor && s.mode !== MODE.air) ? s.engine * 0.3 : s.mode === MODE.air ? 0.7 + (1 - s.gear) * 0.25 : 0.3 + 0.4 * clamp(this.speed / rotateSpeed(this.spec), 0, 1); }
  private get spec() { return JETS[this.me.type]; }
  private departureText(): string {
    const s = this.me.flight, k = (a: Action) => this.name(a), m = this.ctl.method;
    const power = m === 'touch' ? 'Push the slider up' : m === 'gamepad' ? 'Hold the right trigger all the way in' : 'Hold W';
    const up = { mouse: 'Move the mouse up a little', keyboard: 'Hold the Down arrow', touch: 'Drag up a little on the left half', gamepad: 'Pull the left stick back' }[m];
    if (this.spec.tiltrotor && s.mode !== MODE.air) return `${this.note}The rotors stand upright, so it needs neither catapult nor runway. ${power}, and it rises and then flies off by itself.`;
    if (s.mode === MODE.catapult) return s.engine < 0.95 ? `${this.note}You are hooked to the catapult. ${power} for full throttle.` : `Full power. Keep it there and press ${k('launch')} to launch.`;
    if (s.mode === MODE.stroke) return 'Hold on.';
    if (s.mode === MODE.roll) return this.speed < rotateSpeed(this.spec) ? `${this.note}${power} for full throttle and keep the jet straight. The nose comes up at ${kmh(rotateSpeed(this.spec))} km/h.` : `Fast enough. ${up} to raise the nose.`;
    return s.gear > 0 && this.ctl.gear ? `You are flying. Raise the gear with ${k('gear')}. It slows you down.` : 'Climb away and pick up speed.';
  }
  private arrival(a: Approach): number {
    const s = this.me.flight, g = guide(a, s.pos), deck = a.kind === 'carrier';
    if (s.mode !== MODE.air) return s.mode === MODE.trap ? 1 : !deck && footing(s.pos)?.kind !== 'deck' ? (this.speed < 3 ? 1 : 0.8) : 0.8;
    // Flew past or wandered off: back to the start of the approach.
    if (g.left < (deck ? -450 : -900) || g.left > OUT + 900 || Math.abs(g.across) > 1200) { this.note = deck ? 'You missed the wires, so here is another go. ' : 'You flew past, so here is another go. '; this.place(a); return 0; }
    return 0.8 * clamp(1 - g.left / OUT, 0, 1);
  }
  private arrivalText(a: Approach): string {
    const s = this.me.flight, k = (x: Action) => this.name(x), m = this.ctl.method, deck = a.kind === 'carrier', want = kmh(approachSpeed(this.spec));
    if (s.mode !== MODE.air) return deck ? 'You are past the wires. Go to full throttle and climb.' : `You are down. Now brake: ${m === 'gamepad' ? 'hold the left trigger' : m === 'touch' ? 'slide it to the bottom' : 'hold S'}.`;
    if (!this.ctl.gear) return `${deck ? 'The carrier' : 'The runway'} is straight ahead. Lower the gear with ${k('gear')}.`;
    if (deck && !this.ctl.hook) return `Lower the hook with ${k('hook')}. It catches the wires on deck.`;
    const steer = { mouse: 'Put the circle on the spot where you want to land', keyboard: 'Nudge the circle onto the landing spot with the arrows, then let go', touch: 'Drag the circle onto the landing spot, then let go', gamepad: 'Nudge the circle onto the landing spot with the left stick, then let go' }[m];
    return `${steer}, and fly through the green frames. The jet slows to ${want} km/h by itself and stays there${deck ? '. Do not pull up at the end' : ''}.`;
  }
}
