/** Where the match comes from: a simulation in this tab, or a server. The rest of the game cannot tell. */
import { Client, type Room } from '@colyseus/sdk';
import { REASONS, Refused, findMatch, reach, serverUrl } from './net.ts';
import {
  CLOSED, DT, type GameMode, type MapId, type MatchRules, type MatchSetup, type Sides, type FlightState, type GameEvent, Interpolator, type JetId, type JetSnap, MSG, type PlayerInput, Predictor, ROOM, type RosterEntry,
  type Fit, type Loadout, type SelfState, type SkyId, type Snapshot, type Terrain, Weather, World, add, blend, copyFlight, decodeSnapshot, encodeInputs, lerp3, loadedSpec, newFlightState, slerp, upgradedSpec,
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
    this.map = terrain.map; this.mode = mode; this.sky = sky; this.world = new World(terrain, teamSize, (Math.random() * 2 ** 31) | 0, training, mode, sky, rules); this.weather = this.world.weather; this.myId = this.world.addPlayer(name, jet, 0, loadout, fit).id;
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
  leave(): void { /* nothing to close */ }
}

/** What to join: a match someone shared, a new one for friends, or any open one. */
export type Ticket = { code: string } | { friends: Sides; setup: MatchSetup } | { open: MatchSetup };
const LOST: Record<number, string> = {
  1000: 'You left the match.', 4000: 'You left the match.', 4001: 'The match server is restarting. Try again in a minute.', [CLOSED.idle]: 'You were away for a while, so a bot has your seat now.',
};
/** Silence from the server after which the connection counts as broken, in seconds. */
const SILENCE = 5;

/** A match on a server. */
export class NetSession implements Session {
  readonly online = true; myId = -1; roster: RosterEntry[] = []; ping: number | null = null; lost: string | null = null; reconnecting = false; /** Seconds in a row without word from the server. */ private quiet = 0;
  private room: Room; private events: GameEvent[] = []; private predictor = new Predictor(); private view = new Interpolator();
  private self: SelfState | null = null; private owed = 0; private before = newFlightState();
  map: MapId = 'isles'; mode: GameMode = 'dogfight'; sky: SkyId = 'day'; weather = new Weather(null); private welcomed!: () => void; private readonly welcome = new Promise<void>((r) => { this.welcomed = r; });
  private outbox: { seq: number; input: PlayerInput }[] = []; private pingTimer: number;

  private constructor(room: Room) {
    this.room = room;
    room.onMessage(MSG.welcome, (m: { id: number; map: MapId; mode: GameMode; sky: SkyId }) => { this.myId = m.id; this.map = m.map; this.mode = m.mode; this.sky = m.sky; this.welcomed(); });
    room.onMessage(MSG.roster, (r: RosterEntry[]) => { this.roster = r; const me = r.find((x) => x.id === this.myId); if (me) this.predictor.spec = loadedSpec(me.type, me.loadout, upgradedSpec(me.type, me.upgrades)); });
    room.onMessage(MSG.events, (e: GameEvent[]) => { if (!document.hidden) this.events.push(...e); });
    room.onMessage(MSG.ping, (t: number) => { const rtt = performance.now() - t; this.ping = this.ping === null ? rtt : this.ping * 0.7 + rtt * 0.3; });
    room.onMessage(MSG.snapshot, (b: Uint8Array) => {
      this.quiet = 0; const { snap, self } = decodeSnapshot(b); this.view.push(snap, performance.now());
      if (self) { this.self = self; this.predictor.reconcile(self); }
    });
    room.onDrop(() => { this.reconnecting = true; this.outbox = []; });
    room.onReconnect(() => { this.reconnecting = false; this.quiet = 0; });
    room.onLeave((code: number) => { this.reconnecting = false; this.lost ??= LOST[code] ?? 'The connection to the match was lost.'; });
    this.pingTimer = window.setInterval(() => {
      if (this.lost || this.reconnecting) return;
      room.send(MSG.ping, performance.now());
      // A phone that changes networks can leave a connection that looks open but carries nothing.
      if (++this.quiet > SILENCE && !document.hidden) { this.quiet = 0; void room.leave(false); }
    }, 1000);
    // Closing the page gives the seat up at once. Otherwise it would be kept for a while.
    addEventListener('pagehide', this.closing);
  }
  private closing = (e: PageTransitionEvent): void => { if (!e.persisted) this.leave(); };

  /** Fails with a `Refused` that says why. `slow` is called if the server has to wake up first. */
  static async join(name: string, jet: JetId, loadout: (mode: GameMode) => Loadout, fit: Fit, ticket: Ticket, slow?: () => void, signal?: AbortSignal): Promise<NetSession> {
    const server = await reach(slow, signal), client = new Client(serverUrl), pilot = (mode: GameMode) => ({ name, jet, loadout: loadout(mode), fit }); let joining: Promise<Room>;
    if ('code' in ticket) {
      const match = await findMatch(ticket.code, signal); if (!match.seats) throw new Refused(REASONS.seats);
      joining = client.joinById(ticket.code, pilot(match.mode));
    } else if ('friends' in ticket) {
      if (server.full) throw new Refused(REASONS.full);
      joining = client.create(ROOM, { ...pilot(ticket.setup.mode), ...ticket.setup, invite: true, sides: ticket.friends });
    } else joining = client.joinOrCreate(ROOM, { ...pilot(ticket.open.mode), ...ticket.open });
    let late = false; const timeout = new Promise<never>((_, no) => { setTimeout(() => { late = true; no(new Refused(REASONS.failed)); }, 15000); });
    joining.then((r) => { if (late || signal?.aborted) void r.leave(); }, () => {});
    const room = await Promise.race([joining, timeout]).catch((e: unknown) => {
      if (e instanceof Refused) throw e; console.warn(e); const m = e instanceof Error ? e.message : '';
      throw new Refused(/server full/.test(m) ? REASONS.full : /locked|already full/.test(m) ? REASONS.seats : /not found|disposed/.test(m) ? REASONS.gone : REASONS.failed);
    });
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    const s = new NetSession(room); await Promise.race([s.welcome, timeout]).catch((e) => { s.leave(); throw e; }); return s; // A match code can lead to any map
  }
  get code(): string { return this.room.roomId; }

  update(dt: number, pilot: Pilot): Frame | null {
    this.owed = Math.min(this.owed + dt / DT, 8);
    while (this.owed >= 1) {
      this.owed--; copyFlight(this.before, this.predictor.state);
      this.outbox.push(this.predictor.predict(pilot(this.predictor.state, this.self?.alive ?? false)));
    }
    if (this.reconnecting) this.outbox = [];
    if (this.outbox.length >= 2 && !this.lost) {
      const latest = this.view.latest?.tick ?? 0, delay = latest - this.view.viewTick + ((this.ping ?? 0) / 1000) * 60 + 2;
      this.room.sendBytes(MSG.input, encodeInputs(this.outbox[0].seq, delay, this.outbox.map((o) => o.input))); this.outbox = [];
    }
    const snap = this.view.sample(dt), self = this.self; if (!snap || !self) return null;
    // Everyone else is seen slightly in the past; your own jet is seen now.
    const a = this.before, b = this.predictor.state, t = this.owed, o = this.predictor.offset;
    let me = snap.jets.find((j) => j.id === this.myId);
    if (me && self.alive) {
      me = { ...me, alive: true, pos: add(lerp3(a.pos, b.pos, t), o), rot: slerp(a.rot, b.rot, t), vel: b.vel, engine: b.engine, g: b.g, mode: b.mode, gear: b.gear, hook: b.hook, wire: b.wire, vtol: b.vtol };
      snap.jets = snap.jets.map((j) => (j.id === this.myId ? me! : j));
    }
    return { snap, self: { ...self, flight: b }, me };
  }
  takeEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }
  setJet(jet: JetId, loadout: Loadout, fit: Fit): void { this.room.send(MSG.type, { jet, loadout, fit }); }
  leave(): void { clearInterval(this.pingTimer); removeEventListener('pagehide', this.closing); this.lost ??= 'You left the match.'; void this.room.leave(); }
}
