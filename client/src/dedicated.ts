/** Online play through a match server. */
import { Client, type Room } from '@colyseus/sdk';
import { CLOSED, MSG, type MatchCard, ROOM, type ServerCard } from '@levelflight/shared';
import { serverUrl } from './net.ts';
import { BUILD, type Exchange, REASONS, Refused, type Say, Wire, stopped, wait, within } from './wire.ts';

const web = serverUrl.replace(/^ws/, 'http').replace(/\/+$/, '');
/** A small host may be asleep and need a minute or two to start. */
const PATIENCE = 150_000, TRY = 8_000, PAUSE = 2_000;
const WAKING = 'The match server is waking up. This can take a minute or two.';
const TEXT = {
  unreachable: 'The match server cannot be reached. Try again later, or fly against bots.',
  build: 'The game has just been updated. Reload the page to play online.',
  full: 'The match server is full. Try again in a few minutes.',
  gone: 'That match has ended, or the code is wrong. Ask your friend for a new link, or start a match yourself.',
};
const LOST: Record<number, string> = {
  4000: 'You left the match.', 4001: 'The match server is restarting. Try again in a minute.', [CLOSED.idle]: 'You were away for a while, so a bot has your seat now.',
};

async function get<T>(path: string, signal: AbortSignal): Promise<{ status: number; body: T | null }> {
  const stop = new AbortController(), quit = () => stop.abort(), timer = setTimeout(quit, TRY); signal.addEventListener('abort', quit);
  try { const r = await fetch(web + path, { signal: stop.signal, cache: 'no-store' }); return { status: r.status, body: r.ok ? ((await r.json()) as T) : null }; }
  finally { clearTimeout(timer); signal.removeEventListener('abort', quit); }
}
/** Wait until the match server answers. */
async function reach(say: Say, signal: AbortSignal): Promise<ServerCard> {
  const start = Date.now(), nudge = setTimeout(() => say(WAKING), 2500);
  try {
    for (;;) {
      if (navigator.onLine === false) throw new Refused(REASONS.offline);
      const card = await get<ServerCard>('/health', signal).then((r) => r.body, () => null); stopped(signal);
      if (card?.ok) { if (BUILD && card.build !== BUILD) throw new Refused(TEXT.build); return card; }
      if (Date.now() - start > PATIENCE) throw new Refused(TEXT.unreachable);
      await wait(PAUSE);
    }
  } finally { clearTimeout(nudge); }
}

class ServerWire extends Wire {
  private room: Room;
  constructor(room: Room) {
    super(); this.room = room;
    for (const t of [MSG.welcome, MSG.roster, MSG.events, MSG.ping, MSG.snapshot]) room.onMessage(t, (p: unknown) => this.deliver(t, p));
    room.onDrop(() => this.onDrop()); room.onReconnect(() => this.onBack()); room.onLeave((code: number) => this.onEnd(LOST[code] ?? 'The connection to the match was lost.', true));
  }
  get code(): string { return this.room.roomId; }
  send(type: string, payload: unknown): void { this.room.send(type, payload); }
  sendInput(bytes: Uint8Array): void { this.room.sendBytes(MSG.input, bytes); }
  renew(): void { void this.room.leave(false); }
  leave(): void { void this.room.leave(); }
}
async function enter(joining: Promise<Room>): Promise<Wire> {
  let late = false; joining.then((r) => { if (late) void r.leave(); }, () => {});
  try { return new ServerWire(await within(15_000, joining, () => { late = true; return new Refused(REASONS.failed); })); }
  catch (e) {
    if (e instanceof Refused) throw e; console.warn(e); const m = e instanceof Error ? e.message : '';
    throw new Refused(/server full/.test(m) ? TEXT.full : /locked|already full/.test(m) ? REASONS.seats : /not found|disposed/.test(m) ? TEXT.gone : REASONS.failed);
  }
}

export default {
  async greet(say, signal) { const r = await reach(say, signal); return r.players > 0 ? `Match server ready. ${r.players} flying now.` : 'Match server ready.'; },
  async knock(code, say, signal) {
    await reach(say, signal); const r = await get<MatchCard>(`/match/${code}`, signal).catch(() => { throw new Refused(TEXT.unreachable); });
    if (!r.body) throw new Refused(r.status === 404 ? TEXT.gone : TEXT.unreachable);
    return { card: r.body, enter: (pilot) => enter(new Client(serverUrl).joinById(code, pilot)), close: () => {} };
  },
  async open(m, say, signal) { if ((await reach(say, signal)).full) throw new Refused(TEXT.full); return enter(new Client(serverUrl).create(ROOM, { ...m.pilot, ...m.setup, invite: true, sides: m.sides })); },
  async anyone(setup, pilot, say, signal) { await reach(say, signal); return enter(new Client(serverUrl).joinOrCreate(ROOM, { ...pilot, ...setup })); },
} satisfies Exchange;
