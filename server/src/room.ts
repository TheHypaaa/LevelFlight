import { randomInt } from 'node:crypto';
import { type Client, Room, ServerError } from '@colyseus/core';
import {
  CLOSED, CODE_LENGTH, CODE_LETTERS, JET_IDS, type JetId, MAP_IDS, MATCH, type MapId, type MatchCard, type MatchSetup, MSG, ONLINE, type PlayerInput, SNAPSHOT_EVERY, type Sides, TICK_RATE, Terrain, World,
  cleanFit, cleanLoadout, cleanSetup, decodeInputs, encodeSnapshot, neutralPlayerInput,
} from '@levelflight/shared';

/** Every map is built before the server opens, and shared by all matches. Building one later would freeze the matches under way. */
const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>;

interface Pilot { id: number; queue: { seq: number; input: PlayerInput }[]; ack: number; /** Ticks since the last input, or -1 while the browser is still loading the map. */ starved: number; /** Shortest the queue has been in this second. */ spare: number }

/** Longest run of unprocessed input kept per player. Beyond this the oldest is dropped, so nobody can bank moves. */
const MAX_QUEUE = 14;

const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '') || 'Pilot';
const cleanJet = (v: unknown): JetId => (JET_IDS.includes(v as JetId) ? (v as JetId) : 'falcon');

export class MatchRoom extends Room {
  /** Every match on this server, by its code. */
  static readonly open = new Map<string, MatchRoom>();
  /** Matches this server takes on at once. */
  static readonly most = Math.max(1, Number(process.env.MAX_MATCHES) || 8);

  maxClients = 10;
  private world!: World;
  private setup!: MatchSetup;
  private sides: Sides = 'against';
  /** Reached by invite only. Such a match also waits a while when everyone has left. */
  private invited = false;
  private pilots = new Map<string, Pilot>();
  private last = 0;
  private owed = 0;
  private emptyFor = 0;

  onCreate(options: { invite?: unknown; sides?: unknown; mode?: unknown; map?: unknown; sky?: unknown; difficulty?: unknown }): void {
    if (MatchRoom.open.size >= MatchRoom.most) throw new ServerError(503, 'server full');
    let code = ''; do code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join(''); while (MatchRoom.open.has(code));
    this.roomId = code; MatchRoom.open.set(code, this);
    this.setup = cleanSetup(options); this.invited = options?.invite === true; this.sides = this.invited && options.sides === 'together' ? 'together' : 'against';
    if (this.invited) { void this.setPrivate(); this.autoDispose = false; }
    this.world = new World(terrains[this.setup.map], MATCH.teamSize, (Math.random() * 2 ** 31) | 0, false, this.setup.mode, this.setup.sky, { difficulty: this.setup.difficulty });
    this.maxClients = this.world.teamSize * (this.sides === 'together' ? 1 : 2);

    this.onMessageBytes(MSG.input, (client: Client, bytes: Uint8Array) => {
      const p = this.pilots.get(client.sessionId); if (!p) return;
      let m; try { m = decodeInputs(bytes); } catch { return; }
      if (m.inputs.length > 30) return;
      const jet = this.world.jets.get(p.id); if (jet) jet.viewDelay = m.viewDelay;
      p.starved = 0; this.world.setAway(p.id, false);
      m.inputs.forEach((input, i) => {
        const seq = m.seq + i;
        if (seq > (p.queue.at(-1)?.seq ?? p.ack)) p.queue.push({ seq, input });
      });
      while (p.queue.length > MAX_QUEUE) p.ack = p.queue.shift()!.seq;
    });
    this.onMessage(MSG.type, (client, m: { jet?: unknown; loadout?: unknown; fit?: unknown } | null) => { const p = this.pilots.get(client.sessionId), jet = cleanJet(m?.jet); if (p) this.world.setJet(p.id, jet, cleanLoadout(jet, m?.loadout, this.world.mode), cleanFit(m?.fit)); });
    this.onMessage(MSG.ping, (client, t: unknown) => { if (typeof t === 'number') client.send(MSG.ping, t); });

    this.last = performance.now();
    this.setSimulationInterval(() => this.advance(), 1000 / TICK_RATE);
  }

  onJoin(client: Client, options: { name?: unknown; jet?: unknown; loadout?: unknown; fit?: unknown }): void {
    const type = cleanJet(options?.jet), jet = this.world.addPlayer(cleanName(options?.name), type, this.sides === 'together' ? 0 : undefined, cleanLoadout(type, options?.loadout, this.world.mode), cleanFit(options?.fit));
    this.pilots.set(client.sessionId, { id: jet.id, queue: [], ack: 0, starved: -1, spare: 0 });
    client.send(MSG.welcome, { id: jet.id, map: this.world.terrain.map, mode: this.world.mode, sky: this.world.weather.sky });
    client.send(MSG.roster, this.world.roster());
  }
  /** The connection broke. A bot flies the jet for now, and the browser tries to come back by itself. */
  onDrop(client: Client, code?: number): void {
    const p = this.pilots.get(client.sessionId); if (!p || code === CLOSED.idle) return;
    p.queue = []; this.standIn(p); this.allowReconnection(client, ONLINE.hold).catch(() => { /* They did not come back. onLeave follows. */ });
  }
  onReconnect(client: Client): void {
    const p = this.pilots.get(client.sessionId); if (p) p.starved = -1;
    client.send(MSG.roster, this.world.roster());
  }
  onLeave(client: Client): void {
    const p = this.pilots.get(client.sessionId);
    this.pilots.delete(client.sessionId);
    if (p) this.world.removePlayer(p.id);
  }
  /** Let a bot fly for an absent pilot. A jet that has not taken off stays parked, where nothing can hurt it. */
  private standIn(p: Pilot): void { if (this.world.jets.get(p.id)?.flown) this.world.setAway(p.id, true); }
  onDispose(): void { MatchRoom.open.delete(this.roomId); }

  card(): MatchCard {
    const jets = [...this.pilots.values()].map((p) => this.world.jets.get(p.id)?.name ?? '');
    return { code: this.roomId, ...this.setup, sides: this.sides, pilots: jets, seats: Math.max(0, this.maxClients - jets.length) };
  }

  /** Timers drift, so run however many fixed ticks real time says are due. */
  private advance(): void {
    const now = performance.now(), passed = now - this.last;
    // With nobody connected the match stands still, so that it costs nothing.
    if (!this.clients.length) {
      this.last = now; this.emptyFor += passed / 1000;
      if (this.invited && this.emptyFor > ONLINE.empty) { this.emptyFor = -Infinity; void this.disconnect(); }
      return;
    }
    this.emptyFor = 0;
    this.owed = Math.min(this.owed + passed / 1000 * TICK_RATE, 8); this.last = now;
    while (this.owed >= 1) { this.owed--; this.tick(); }
  }
  private tick(): void {
    for (const [sessionId, p] of this.pilots) {
      const jet = this.world.jets.get(p.id); if (!jet) continue;
      // A hiccup leaves extra input queued, which would delay this player for good. Merge one step a second until it is gone.
      if (this.world.tick % TICK_RATE === 0) {
        if (p.spare > 3) { const old = p.queue.shift()!, on = p.queue[0].input; on.missile ||= old.input.missile; on.flare ||= old.input.flare; }
        p.spare = MAX_QUEUE;
      }
      p.spare = Math.min(p.spare, p.queue.length);
      const next = p.queue.shift();
      if (next) { jet.input = next.input; p.ack = next.seq; }
      else if (p.starved >= 0) {
        p.starved++;
        // No input for half a second: let go of the stick and the trigger. Longer, and a bot takes over.
        if (p.starved > TICK_RATE * ONLINE.away) this.standIn(p);
        else if (p.starved > 30) jet.input = { ...neutralPlayerInput(), throttle: jet.input.throttle, gear: jet.input.gear, hook: jet.input.hook, hover: jet.input.hover };
        if (p.starved === TICK_RATE * ONLINE.idle) this.clients.getById(sessionId)?.leave(CLOSED.idle);
      }
    }
    this.world.step();
    const events = this.world.takeEvents();
    if (events.length) this.broadcast(MSG.events, events);
    if (this.world.rosterDirty) { this.world.rosterDirty = false; this.broadcast(MSG.roster, this.world.roster()); }
    if (this.world.tick % SNAPSHOT_EVERY === 0) {
      const snap = this.world.snapshot();
      for (const c of this.clients) {
        const p = this.pilots.get(c.sessionId), jet = p && this.world.jets.get(p.id);
        c.sendBytes(MSG.snapshot, encodeSnapshot(snap, jet ? this.world.selfState(jet, p!.ack) : null));
      }
    }
  }
}
