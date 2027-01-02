/** One online match and the people in it. The match server and a player's own browser both run this. */
import { MATCH } from './combat.ts';
import type { GameMode } from './escort.ts';
import { FLYABLE, type JetId, canFly, winged } from './jets.ts';
import { type Loadout, cleanLoadout } from './loadouts.ts';
import { CLOSED, CODE_LENGTH, CODE_LETTERS, type MatchCard, type MatchSetup, ONLINE, type Sides } from './online.ts';
import { MSG, SNAPSHOT_EVERY, decodeInputs, encodeSnapshot } from './protocol.ts';
import { TICK_RATE } from './flight.ts';
import type { Terrain } from './terrain.ts';
import { type Fit, cleanFit } from './upgrades.ts';
import { type PlayerInput, World, neutralPlayerInput } from './world.ts';

/** What someone brings along when they join. Anything a pilot chooses for themselves belongs here. */
export interface PilotCard { name: string; jet: JetId; loadout: Loadout; fit: Fit }
type Untrusted = Partial<Record<keyof PilotCard, unknown>> | null | undefined;
const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '') || 'Pilot';
const cleanJet = (v: unknown, mode: GameMode): JetId => (FLYABLE.includes(v as JetId) && canFly(v as JetId, mode) ? (v as JetId) : FLYABLE.includes(v as JetId) ? winged(v as JetId) : 'falcon');
const cleanPilot = (o: Untrusted, mode: GameMode): PilotCard => { const jet = cleanJet(o?.jet, mode); return { name: cleanName(o?.name), jet, loadout: cleanLoadout(jet, o?.loadout, mode), fit: cleanFit(o?.fit) }; };

/** How a match reaches its players. `key` is whatever the caller named them when they joined. */
export interface Outbox {
  /** An ordinary message, to one player or, without a key, to everyone connected. */
  send(type: string, payload: unknown, key?: string): void;
  snapshot(bytes: Uint8Array, key: string): void;
  /** They have been away for too long. */
  dismiss(key: string, code: number): void;
}
interface Pilot {
  id: number; queue: { seq: number; input: PlayerInput }[]; ack: number;
  /** Whether there is a connection to them. */
  here: boolean;
  /** Ticks since the last input, or -1 while their browser is still loading the map. */
  starved: number;
  /** Shortest the queue has been in this second. */
  spare: number;
}
/** Longest run of unprocessed input kept per player. Beyond this the oldest is dropped, so nobody can bank moves. */
const MAX_QUEUE = 14;

export const newCode = (random: () => number = Math.random): string => Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)]).join('');

/** The first message to a player. `match` tells one match from another under the same code. */
export interface Welcome extends MatchSetup { id: number; match: string; /** Decides when storms come, see `Weather.plan`. */ front: number }

export class Match {
  private id = newCode();
  readonly world: World; readonly most: number; readonly setup: MatchSetup; readonly sides: Sides;
  private out: Outbox; private pilots = new Map<string, Pilot>(); private owed = 0;
  constructor(terrain: Terrain, setup: MatchSetup, sides: Sides, out: Outbox) {
    this.setup = setup; this.sides = sides; this.out = out;
    this.world = new World(terrain, MATCH.teamSize, (Math.random() * 2 ** 31) | 0, false, setup.mode, setup.sky, { difficulty: setup.difficulty, course: setup.course }); this.most = MATCH.teamSize * (sides === 'together' && setup.mode !== 'race' ? 1 : 2);
  }
  /** Seats still free. A seat that is kept for someone who dropped out is not. */
  get seats(): number { return Math.max(0, this.most - this.pilots.size); }
  get anyoneHere(): boolean { return [...this.pilots.values()].some((p) => p.here); }
  has(key: string): boolean { return this.pilots.has(key); }
  card(code: string): MatchCard { return { code, ...this.setup, sides: this.sides, pilots: [...this.pilots.values()].map((p) => this.world.jets.get(p.id)?.name ?? ''), seats: this.seats }; }

  join(key: string, o: Untrusted): void {
    const card = cleanPilot(o, this.setup.mode), jet = this.world.addPlayer(card.name, card.jet, this.most === MATCH.teamSize ? 0 : undefined, card.loadout, card.fit);
    this.pilots.set(key, { id: jet.id, queue: [], ack: 0, here: true, starved: -1, spare: 0 }); this.greet(key);
  }
  private greet(key: string): void { this.out.send(MSG.welcome, { id: this.pilots.get(key)!.id, match: this.id, front: this.world.weather.seed, ...this.setup } satisfies Welcome, key); this.out.send(MSG.roster, this.world.roster(), key); }
  /** The connection broke. The seat is kept until `leave`, and a bot flies the jet. */
  drop(key: string): void { const p = this.pilots.get(key); if (p) { p.here = false; p.queue = []; this.standIn(p); } }
  back(key: string): void { const p = this.pilots.get(key); if (p) { p.here = true; p.starved = -1; this.greet(key); } }
  leave(key: string): void { const p = this.pilots.get(key); if (p) { this.pilots.delete(key); this.world.removePlayer(p.id); } }
  setJet(key: string, o: Untrusted): void { const p = this.pilots.get(key), c = cleanPilot(o, this.setup.mode); if (p) this.world.setJet(p.id, c.jet, c.loadout, c.fit); }

  /** Input may come twice or with gaps, since not every connection delivers everything. */
  input(key: string, bytes: Uint8Array): void {
    const p = this.pilots.get(key); if (!p?.here) return;
    let m; try { m = decodeInputs(bytes); } catch { return; }
    if (m.inputs.length > 30) return;
    const jet = this.world.jets.get(p.id); if (jet) jet.viewDelay = m.viewDelay;
    p.starved = 0; this.world.setAway(p.id, false);
    m.inputs.forEach((input, i) => { const seq = m.seq + i; if (seq > (p.queue.at(-1)?.seq ?? p.ack)) p.queue.push({ seq, input }); });
    while (p.queue.length > MAX_QUEUE) p.ack = p.queue.shift()!.seq;
  }
  /** Let a bot fly for an absent pilot. A jet that has not taken off stays parked, where nothing can hurt it. */
  private standIn(p: Pilot): void { if (this.world.jets.get(p.id)?.flown) this.world.setAway(p.id, true); }

  /** Timers drift, so run however many fixed ticks real time says are due. With nobody connected the match stands still. */
  advance(ms: number): void {
    if (!this.anyoneHere) return;
    this.owed = Math.min(this.owed + (ms / 1000) * TICK_RATE, 8); while (this.owed >= 1) { this.owed--; this.tick(); }
  }
  private tick(): void {
    const w = this.world;
    for (const [key, p] of this.pilots) {
      const jet = w.jets.get(p.id); if (!jet || !p.here) continue;
      // A hiccup leaves extra input queued, which would delay this player for good. Merge one step a second until it is gone.
      if (w.tick % TICK_RATE === 0) {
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
        if (p.starved === TICK_RATE * ONLINE.idle) this.out.dismiss(key, CLOSED.idle);
      }
    }
    w.step();
    const events = w.takeEvents(); if (events.length) this.out.send(MSG.events, events);
    if (w.rosterDirty) { w.rosterDirty = false; this.out.send(MSG.roster, w.roster()); }
    if (w.tick % SNAPSHOT_EVERY) return;
    const snap = w.snapshot();
    for (const [key, p] of this.pilots) if (p.here) { const jet = w.jets.get(p.id); this.out.snapshot(encodeSnapshot(snap, jet ? w.selfState(jet, p.ack) : null), key); }
  }
}
