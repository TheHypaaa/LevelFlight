/** Where the match comes from: a simulation in this tab, or a server. The rest of the game cannot tell. */
import { exchange } from './net.ts';
import { type Door, REASONS, Refused, type Say, type Wire, stopped, within } from './wire.ts';
import {
  DT, type GameMode, type MapId, type MatchRules, type MatchSetup, type Sides, type FlightState, type GameEvent, Interpolator, type JetId, type JetSnap, MSG, type PlayerInput, Predictor, type RosterEntry,
  type Fit, type Loadout, type PilotCard, type Welcome, type SelfState, type SkyId, type Snapshot, type Terrain, Weather, World, add, blend, copyFlight, decodeSnapshot, encodeInputs, lerp3, flownSpec, newFlightState, slerp,
} from '@levelflight/shared';

export interface Frame { snap: Snapshot; self: SelfState; me: JetSnap | undefined }
/** Called once per 60 Hz tick with the pilot's latest flight state. */
export type Pilot = (state: FlightState, alive: boolean) => PlayerInput;

export interface Session {
  readonly online: boolean;
  readonly myId: number;
  /** The map the match is on. */
  readonly map: MapId;
  readonly mode: GameMode;
  readonly sky: SkyId;
  /** Clouds and darkness, the same as on the server. */
  readonly weather: Weather;
  roster: RosterEntry[];
  /** Round trip in ms, or null offline. */
  readonly ping: number | null;
  /** Set when the connection is gone for good. */
  readonly lost: string | null;
  /** The connection broke, and is being made again. */
  readonly reconnecting: boolean;
  update(dt: number, pilot: Pilot): Frame | null;
  takeEvents(): GameEvent[];
  /** The jet and loadout for the next flight, or for this one while still on deck. */
  setJet(type: JetId, loadout: Loadout, fit: Fit): void;
  leave(): void;
}

/** Solo play against bots. */
export class LocalSession implements Session {
  readonly online = false; readonly ping = null; readonly lost = null; readonly reconnecting = false; readonly myId: number;
  roster: RosterEntry[]; paused = false;
  readonly map: MapId; readonly mode: GameMode; readonly sky: SkyId; readonly weather: Weather; readonly world: World; private owed = 0; private prev: Snapshot; private cur: Snapshot; private events: GameEvent[] = [];
  constructor(terrain: Terrain, name: string, jet: JetId, teamSize: number, training = false, mode: GameMode = 'dogfight', sky: SkyId = 'day', loadout?: Loadout, fit?: Fit, rules: MatchRules = {}) {
    this.map = terrain.map; this.mode = mode; this.sky = sky; this.world = new World(terrain, teamSize, (Math.random() * 2 ** 31) | 0, training, mode, sky, rules); this.world.boards = !rules.mission; this.weather = this.world.weather; this.myId = this.world.addPlayer(name, jet, 0, loadout, fit).id;
    this.roster = this.world.roster(); this.prev = this.cur = this.world.snapshot(); this.events = this.world.takeEvents();
  }
  update(dt: number, pilot: Pilot): Frame {
    const w = this.world, me = w.jets.get(this.myId)!;
    if (!this.paused) this.owed = Math.min(this.owed + dt / DT, 6);
    while (this.owed >= 1) {
      this.owed--; me.input = pilot(me.flight, me.alive); w.step(); this.events.push(...w.takeEvents()); this.prev = this.cur; this.cur = w.snapshot();
      if (w.rosterDirty) { w.rosterDirty = false; this.roster = w.roster(); }
    }
    const snap = blend(this.prev, this.cur, this.owed);
    return { snap, self: w.selfState(me, 0), me: snap.jets.find((j) => j.id === this.myId) };
  }
  takeEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }
  setJet(type: JetId, loadout: Loadout, fit: Fit): void { this.world.setJet(this.myId, type, loadout, fit); }
  /** Time trial: start the lap again. */
  again(): void { this.world.race?.again(this.world, this.world.jets.get(this.myId)!); }
  leave(): void { /* nothing to close */ }
}

/** What to join: a match that was found, one with a code, a new one for friends, or any open one. */
export type Ticket = { door: Door } | { code: string } | { friends: Sides; setup: MatchSetup; code?: string } | { open: MatchSetup };
/** Silence after which the connection counts as broken, in seconds. */
const SILENCE = 5;
/** Ticks of input repeated in every message where some get lost. */
const REPEAT = 8;

/** A match with other people, on a server or on a player's device. */
export class NetSession implements Session {
  readonly online = true; myId = -1; roster: RosterEntry[] = []; ping: number | null = null; lost: string | null = null; /** Whether the match may still be there after `lost`. */ canReturn = true; reconnecting = false; /** Seconds in a row without word from the server. */ private quiet = 0;
  private wire: Wire; private events: GameEvent[] = []; private predictor = new Predictor(); private view = new Interpolator();
  private self: SelfState | null = null; private owed = 0; private before = newFlightState();
  map: MapId = 'isles'; mode: GameMode = 'dogfight'; sky: SkyId = 'day'; weather = new Weather(null); private welcomed!: () => void; private readonly welcome = new Promise<void>((r) => { this.welcomed = r; });
  /** Decides when storms come, the same for everyone in the match. */ private front = 1;
  private outbox: { seq: number; input: PlayerInput }[] = []; private sent: { seq: number; input: PlayerInput }[] = []; private failed!: (e: Error) => void; private readonly failure = new Promise<never>((_, no) => { this.failed = no; }); private pingTimer: number;

  private constructor(wire: Wire) {
    this.wire = wire; let match = '';
    wire.on(MSG.welcome, (m: Welcome) => {
      if (match && m.match !== match) { // The host reloaded, and runs a new match under the same code
        if (m.map !== this.map || m.sky !== this.sky || m.mode !== this.mode) { this.end('The host has started a different match.', true); return; }
        this.view = new Interpolator(); this.predictor = new Predictor(); this.self = null; this.outbox = []; this.sent = [];
      }
      this.front = m.front; this.weather.plan(m.front); this.predictor.before = (tick) => this.weather.stir(tick * DT);
      match = m.match; this.myId = m.id; this.map = m.map; this.mode = m.mode; this.sky = m.sky; this.welcomed();
    });
    wire.on(MSG.roster, (r: RosterEntry[]) => { this.roster = r; const me = r.find((x) => x.id === this.myId); if (me) this.predictor.spec = flownSpec(this.mode, me.type, me.loadout, me.upgrades); });
    wire.on(MSG.events, (e: GameEvent[]) => { if (!document.hidden) this.events.push(...e); });
    wire.on(MSG.ping, (t: number) => { const rtt = performance.now() - t; this.ping = this.ping === null ? rtt : this.ping * 0.7 + rtt * 0.3; });
    wire.on(MSG.snapshot, (b: Uint8Array) => {
      this.quiet = 0; const { snap, self } = decodeSnapshot(b); if (snap.tick <= (this.view.latest?.tick ?? -1)) return; // Overtaken on the way
      this.view.push(snap, performance.now()); if (self) { this.self = self; this.predictor.reconcile(self, snap.tick); }
    });
    wire.onDrop = () => { this.reconnecting = true; this.outbox = []; };
    wire.onBack = () => { this.reconnecting = false; this.quiet = 0; };
    wire.onEnd = (why, again) => this.end(why, again);
    this.pingTimer = window.setInterval(() => {
      if (this.lost || this.reconnecting) return;
      wire.send(MSG.ping, performance.now());
      // A phone that changes networks can leave a connection that looks open but carries nothing.
      if (++this.quiet > SILENCE && !document.hidden) { this.quiet = 0; wire.renew(); }
    }, 1000);
    addEventListener('pagehide', this.closing); wire.start();
  }
  private closing = (e: PageTransitionEvent): void => { if (!e.persisted) this.wire.vanish(); };
  private end(why: string, again: boolean): void { this.reconnecting = false; if (this.lost) return; this.canReturn = again; this.lost = why; this.failed(new Refused(why)); }

  /** Fails with a `Refused` that says why. */
  static async join(name: string, jet: JetId, loadout: (mode: GameMode) => Loadout, fit: Fit, ticket: Ticket, say: Say, signal: AbortSignal): Promise<NetSession> {
    const by = await exchange(), pilot = (mode: GameMode): PilotCard => ({ name, jet, loadout: loadout(mode), fit }); let wire: Wire;
    if ('friends' in ticket) wire = await by.open({ setup: ticket.setup, sides: ticket.friends, pilot: pilot(ticket.setup.mode), code: ticket.code }, say, signal);
    else if ('open' in ticket) wire = await by.anyone!(ticket.open, pilot(ticket.open.mode), say, signal);
    else {
      const door = 'door' in ticket ? ticket.door : await by.knock(ticket.code, say, signal); if (!door.card.seats) { door.close(); throw new Refused(REASONS.seats); }
      wire = await door.enter(pilot(door.card.mode));
    }
    const s = new NetSession(wire);
    try { stopped(signal); await within(15_000, Promise.race([s.welcome, s.failure]), () => new Refused(REASONS.failed)); return s; } catch (e) { s.leave(); throw e; } // A match code can lead to any map
  }
  /** Fly under the clouds that are drawn. */
  under(weather: Weather): void { this.weather = weather; weather.plan(this.front); }
  get code(): string { return this.wire.code; }
  get hosting(): boolean { return this.wire.hosting; }
  get downText(): string { return this.wire.downText; }

  update(dt: number, pilot: Pilot): Frame | null {
    this.owed = Math.min(this.owed + dt / DT, 8);
    while (this.owed >= 1) {
      this.owed--; copyFlight(this.before, this.predictor.state);
      this.outbox.push(this.predictor.predict(pilot(this.predictor.state, this.self?.alive ?? false)));
    }
    if (this.reconnecting) this.outbox = [];
    if (this.outbox.length >= 2 && !this.lost) {
      const latest = this.view.latest?.tick ?? 0, delay = latest - this.view.viewTick + ((this.ping ?? 0) / 1000) * 60 + 2;
      // Where messages can get lost, each one repeats the last few ticks. What arrives twice is ignored.
      const now = this.wire.lossy ? [...this.sent, ...this.outbox].slice(-REPEAT) : this.outbox; this.sent = now; this.outbox = [];
      this.wire.sendInput(encodeInputs(now[0].seq, delay, now.map((o) => o.input)));
    }
    const snap = this.view.sample(dt), self = this.self; if (!snap || !self) return null;
    // Everyone else is seen slightly in the past; your own jet is seen now.
    const a = this.before, b = this.predictor.state, t = this.owed, o = this.predictor.offset;
    let me = snap.jets.find((j) => j.id === this.myId);
    if (me && self.alive) {
      me = { ...me, alive: true, pos: add(lerp3(a.pos, b.pos, t), o), rot: slerp(a.rot, b.rot, t), vel: b.vel, engine: b.engine, g: b.g, mode: b.mode, gear: b.gear, hook: b.hook, wire: b.wire, vtol: b.vtol };
      snap.jets = snap.jets.map((j) => (j.id === this.myId ? me! : j)); snap.at = this.predictor.tick - 1 + t; // The deck under your wheels is where your own jet says it is
    }
    return { snap, self: { ...self, flight: b }, me };
  }
  takeEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }
  setJet(jet: JetId, loadout: Loadout, fit: Fit): void { this.wire.send(MSG.type, { jet, loadout, fit }); }
  leave(): void { clearInterval(this.pingTimer); removeEventListener('pagehide', this.closing); this.lost ??= 'You left the match.'; this.wire.leave(); }
}
