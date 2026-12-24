/** A connection to a match, however it is made. */
import type { MatchCard, MatchSetup, PilotCard, Sides } from '@levelflight/shared';

export abstract class Wire {
  abstract readonly code: string;
  /** Whether input can get lost on the way, so that it has to be sent more than once. */
  readonly lossy: boolean = false;
  /** This device runs the match for everyone. */
  readonly hosting: boolean = false;
  /** What the player reads while the connection is down. */
  readonly downText: string = 'Connection lost. Reconnecting';
  onDrop: () => void = () => {}; onBack: () => void = () => {};
  /** Over for good. `again` when the match may still be there to go back to. */
  onEnd: (why: string, again: boolean) => void = () => {};
  private handlers = new Map<string, (payload: never) => void>(); private early: [string, unknown][] | null = [];

  on<T>(type: string, fn: (payload: T) => void): void { this.handlers.set(type, fn as (payload: never) => void); }
  /** Call once every handler is set. What came before that is handed over now. */
  start(): void { const e = this.early ?? []; this.early = null; for (const [t, p] of e) this.deliver(t, p); }
  protected deliver(type: string, payload: unknown): void { if (this.early) this.early.push([type, payload]); else this.handlers.get(type)?.(payload as never); }

  abstract send(type: string, payload: unknown): void;
  abstract sendInput(bytes: Uint8Array): void;
  /** Nothing has come through for a while: drop the connection and make a new one. */
  abstract renew(): void;
  abstract leave(): void;
  /** The page is closing. */
  vanish(): void { this.leave(); }
}

/** A match that was found, before joining it. */
export interface Door { card: MatchCard; enter(pilot: PilotCard): Promise<Wire>; /** Not going in after all. */ close(): void }
export interface NewMatch { setup: MatchSetup; sides: Sides; pilot: PilotCard; /** Open it under this code, after the page was reloaded. */ code?: string }
export type Say = (text: string) => void;
/** The ways to play online: a match server, or a player's own browser. */
export interface Exchange {
  /** Get ready, and return a line for the player to read. */
  greet(say: Say, signal: AbortSignal): Promise<string>;
  knock(code: string, say: Say, signal: AbortSignal): Promise<Door>;
  open(m: NewMatch, say: Say, signal: AbortSignal): Promise<Wire>;
  /** Join strangers. Only a match server can do that. */
  anyone?(setup: MatchSetup, pilot: PilotCard, say: Say, signal: AbortSignal): Promise<Wire>;
}

/** An error whose message is written for the player. */
export class Refused extends Error { readonly again: boolean; constructor(text: string, /** Trying again later may work. */ again = false) { super(text); this.again = again; } }
export const REASONS = {
  offline: 'You are offline. Connect to the internet to play with friends.',
  build: 'You and this match have different versions of the game. Reload the page, and ask your friend to do the same.',
  seats: 'That match is full.',
  failed: 'The match could not be joined. Try again.',
};
/** Set by vite.config.ts. Empty while developing, where both sides restart by themselves. */
export const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? '';
export const stopped = (signal: AbortSignal): void => { if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); };
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Give up on something that takes too long. */
export const within = <T>(ms: number, p: Promise<T>, late: () => Error): Promise<T> => new Promise((yes, no) => { const t = setTimeout(() => no(late()), ms); p.then(yes, no).finally(() => clearTimeout(t)); });
