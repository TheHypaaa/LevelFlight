import { randomInt } from 'node:crypto';
import { type Client, Room, ServerError } from '@colyseus/core';
import { CLOSED, ALL_MAPS, type MapId, Match, type MatchCard, MSG, ONLINE, TICK_RATE, Terrain, cleanSetup, newCode } from '@levelflight/shared';

/** Every map is built before the server opens, and shared by all matches. Building one later would freeze the matches under way. */
const terrains = Object.fromEntries(ALL_MAPS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>;

/** Connects a `Match` to its players through Colyseus. */
export class MatchRoom extends Room {
  /** Every match on this server, by its code. */
  static readonly open = new Map<string, MatchRoom>();
  /** Matches this server takes on at once. */
  static readonly most = Math.max(1, Number(process.env.MAX_MATCHES) || 8);

  maxClients = 10;
  match!: Match;
  /** Reached by invite only. Such a match also waits a while when everyone has left. */
  private invited = false;
  private last = 0;
  private emptyFor = 0;

  onCreate(options: { invite?: unknown; sides?: unknown; mode?: unknown; map?: unknown; sky?: unknown }): void {
    if (MatchRoom.open.size >= MatchRoom.most) throw new ServerError(503, 'server full');
    let code = ''; do code = newCode(() => randomInt(2 ** 32) / 2 ** 32); while (MatchRoom.open.has(code));
    this.roomId = code; MatchRoom.open.set(code, this);
    const setup = cleanSetup(options); this.invited = options?.invite === true;
    if (this.invited) { void this.setPrivate(); this.autoDispose = false; }
    this.match = new Match(terrains[setup.map], setup, this.invited && options.sides === 'together' ? 'together' : 'against', {
      send: (type, payload, key) => { if (key === undefined) this.broadcast(type, payload); else this.clients.getById(key)?.send(type, payload); },
      snapshot: (bytes, key) => this.clients.getById(key)?.sendBytes(MSG.snapshot, bytes),
      dismiss: (key, code) => this.clients.getById(key)?.leave(code),
    });
    this.maxClients = this.match.most;

    this.onMessageBytes(MSG.input, (client: Client, bytes: Uint8Array) => this.match.input(client.sessionId, bytes));
    this.onMessage(MSG.type, (client, choice: { jet?: unknown; loadout?: unknown } | null) => this.match.setJet(client.sessionId, choice));
    this.onMessage(MSG.ping, (client, t: unknown) => { if (typeof t === 'number') client.send(MSG.ping, t); });

    this.last = performance.now();
    this.setSimulationInterval(() => this.advance(), 1000 / TICK_RATE);
  }

  onJoin(client: Client, options: { name?: unknown; jet?: unknown; loadout?: unknown }): void { this.match.join(client.sessionId, options); }
  onDrop(client: Client, code?: number): void {
    if (code === CLOSED.idle) return;
    this.match.drop(client.sessionId); this.allowReconnection(client, ONLINE.hold).catch(() => { /* They did not come back. onLeave follows. */ });
  }
  onReconnect(client: Client): void { this.match.back(client.sessionId); }
  onLeave(client: Client): void { this.match.leave(client.sessionId); }
  onDispose(): void { MatchRoom.open.delete(this.roomId); }
  card(): MatchCard { return this.match.card(this.roomId); }

  private advance(): void {
    const now = performance.now(), passed = now - this.last; this.last = now;
    if (this.clients.length) { this.emptyFor = 0; this.match.advance(passed); return; }
    this.emptyFor += passed / 1000;
    if (this.invited && this.emptyFor > ONLINE.empty) { this.emptyFor = -Infinity; void this.disconnect(); }
  }
}
