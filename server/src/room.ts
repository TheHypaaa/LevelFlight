import { type Client, Room } from '@colyseus/core';
import {
  DIFFICULTIES, type Difficulty, GAME_MODES, type GameMode, JET_IDS, type JetId, MAP_IDS, type MapId, MSG, type PlayerInput, SNAPSHOT_EVERY, TICK_RATE, Terrain, World, cleanLoadout, decodeInputs, encodeSnapshot, neutralPlayerInput,
} from '@levelflight/shared';

/** Each map is built once, when a match first needs it, and shared by every match on this server. */
const terrains = new Map<MapId, Terrain>();
const terrainOf = (map: MapId): Terrain => { let t = terrains.get(map); if (!t) terrains.set(map, (t = new Terrain(map))); return t; };
terrainOf('isles');

interface Pilot { id: number; queue: { seq: number; input: PlayerInput }[]; ack: number; starved: number; /** Shortest the queue has been in this second. */ spare: number }

/** Longest run of unprocessed input kept per player. Beyond this the oldest is dropped, so nobody can bank moves. */
const MAX_QUEUE = 14;

const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '') || 'Pilot';
const cleanJet = (v: unknown): JetId => (JET_IDS.includes(v as JetId) ? (v as JetId) : 'falcon');

export class MatchRoom extends Room {
  maxClients = 10;
  private world!: World;
  private pilots = new Map<string, Pilot>();
  private last = 0;
  private owed = 0;

  onCreate(options: { teamSize?: unknown; mode?: unknown; map?: unknown; difficulty?: unknown }): void {
    const size = Math.floor(Number(options?.teamSize));
    const map = MAP_IDS.includes(options?.map as MapId) ? (options.map as MapId) : 'isles', mode = GAME_MODES.includes(options?.mode as GameMode) ? (options.mode as GameMode) : 'dogfight', difficulty = DIFFICULTIES.includes(options?.difficulty as Difficulty) ? (options.difficulty as Difficulty) : 'normal';
    this.world = new World(terrainOf(map), size >= 1 && size <= 5 ? size : 5, (Math.random() * 2 ** 31) | 0, false, mode, { difficulty });
    this.maxClients = this.world.teamSize * 2;

    this.onMessageBytes(MSG.input, (client: Client, bytes: Uint8Array) => {
      const p = this.pilots.get(client.sessionId); if (!p) return;
      let m; try { m = decodeInputs(bytes); } catch { return; }
      if (m.inputs.length > 30) return;
      const jet = this.world.jets.get(p.id); if (jet) jet.viewDelay = m.viewDelay;
      m.inputs.forEach((input, i) => {
        const seq = m.seq + i;
        if (seq > (p.queue.at(-1)?.seq ?? p.ack)) p.queue.push({ seq, input });
      });
      while (p.queue.length > MAX_QUEUE) p.ack = p.queue.shift()!.seq;
    });
    this.onMessage(MSG.type, (client, m: { jet?: unknown; loadout?: unknown } | null) => { const p = this.pilots.get(client.sessionId), jet = cleanJet(m?.jet); if (p) this.world.setJet(p.id, jet, cleanLoadout(jet, m?.loadout, this.world.mode)); });
    this.onMessage(MSG.ping, (client, t: unknown) => { if (typeof t === 'number') client.send(MSG.ping, t); });

    this.last = performance.now();
    this.setSimulationInterval(() => this.advance(), 1000 / TICK_RATE);
  }

  onJoin(client: Client, options: { name?: unknown; jet?: unknown; loadout?: unknown }): void {
    const type = cleanJet(options?.jet), jet = this.world.addPlayer(cleanName(options?.name), type, undefined, cleanLoadout(type, options?.loadout, this.world.mode));
    this.pilots.set(client.sessionId, { id: jet.id, queue: [], ack: 0, starved: 0, spare: 0 });
    client.send(MSG.welcome, { id: jet.id, map: this.world.terrain.map });
    client.send(MSG.roster, this.world.roster());
  }
  onLeave(client: Client): void {
    const p = this.pilots.get(client.sessionId);
    this.pilots.delete(client.sessionId);
    if (p) this.world.removePlayer(p.id);
  }

  /** Timers drift, so run however many fixed ticks real time says are due. */
  private advance(): void {
    const now = performance.now();
    this.owed = Math.min(this.owed + (now - this.last) / 1000 * TICK_RATE, 8); this.last = now;
    while (this.owed >= 1) { this.owed--; this.tick(); }
  }
  private tick(): void {
    for (const p of this.pilots.values()) {
      const jet = this.world.jets.get(p.id); if (!jet) continue;
      // A hiccup leaves extra input queued, which would delay this player for good. Merge one step a second until it is gone.
      if (this.world.tick % TICK_RATE === 0) {
        if (p.spare > 3) { const old = p.queue.shift()!, on = p.queue[0].input; on.missile ||= old.input.missile; on.flare ||= old.input.flare; }
        p.spare = MAX_QUEUE;
      }
      p.spare = Math.min(p.spare, p.queue.length);
      const next = p.queue.shift();
      if (next) { jet.input = next.input; p.ack = next.seq; p.starved = 0; }
      // No input for half a second: let go of the stick and the trigger.
      else if (++p.starved > 30) jet.input = { ...neutralPlayerInput(), throttle: jet.input.throttle, gear: jet.input.gear, hook: jet.input.hook };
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
