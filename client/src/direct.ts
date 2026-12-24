/**
 * Online play without a match server. Whoever starts a match runs it in their browser, and friends connect straight
 * to them over WebRTC. Browsers cannot find each other on their own, so the free public PeerJS server introduces
 * them. It only passes on the connection details; the match itself never goes through it.
 */
import { type MatchCard, MSG, ONLINE, newCode } from '@levelflight/shared';
import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import type { FromMatch, ToMatch } from './host.worker.ts';
import { BUILD, type Exchange, type NewMatch, REASONS, Refused, type Say, Wire, stopped, wait, within } from './wire.ts';

const TEXT = {
  introducer: 'The service that connects players cannot be reached. Try again in a minute, or fly against bots.',
  away: 'Nobody is hosting this match right now. Your friend has to have the game open.',
  blocked: 'Your two networks do not allow a direct connection. It can help if you are both on Wi-Fi, or if someone else starts the match.',
  ended: 'The host has ended the match.', idle: 'You were away for a while, so a bot has your seat now.', lost: 'The host has been gone for too long.',
  browser: 'This browser cannot connect players directly. Try a current version of Chrome, Edge, Firefox or Safari.',
};
/** Marks our matches on a server that everyone shares. */
const NAME = 'levelflight-match-', HOST = 'host';
/** Set VITE_PEERS to host:port to use a PeerJS server of your own. */
const own = (import.meta.env.VITE_PEERS as string | undefined)?.split(':');
const OPTIONS: PeerOptions = {
  debug: 0, ...(own ? { host: own[0], port: Number(own[1] ?? 443), path: '/', secure: (own[1] ?? '443') === '443' } : {}),
  // These only tell a browser its own public address.
  config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] },
};
/** Bytes waiting to go out after which a slow connection skips snapshots instead of falling behind. */
const CLOGGED = 24_000;

/** What travels between host and guest as text. Input and snapshots are bare bytes. */
type Talk = ['look', string] | ['enter', string, unknown] | ['card', MatchCard] | ['no', keyof typeof REASONS] | ['m', string, unknown] | ['bye', 'ended' | 'idle'] | ['leave'];
const read = (data: unknown): Talk | null => { try { const t = JSON.parse(data as string) as Talk; return Array.isArray(t) ? t : null; } catch { return null; } };

/** Sign in at the introducer, under a name of ours or any. Null if the name is taken. */
function signIn(name: string | undefined, signal: AbortSignal): Promise<Peer | null> {
  if (navigator.onLine === false) throw new Refused(REASONS.offline, true);
  if (typeof RTCPeerConnection === 'undefined') throw new Refused(TEXT.browser);
  const peer = name ? new Peer(name, OPTIONS) : new Peer(OPTIONS), quit = () => { peer.destroy(); };
  signal.addEventListener('abort', quit);
  return within(12_000, new Promise<Peer | null>((yes, no) => { peer.on('open', () => yes(peer)); peer.on('error', (e) => (e.type === 'unavailable-id' ? yes(null) : no(new Refused(TEXT.introducer, true)))); }), () => new Refused(TEXT.introducer, true))
    .catch((e) => { peer.destroy(); stopped(signal); throw e; }).finally(() => signal.removeEventListener('abort', quit));
}

/** One connection between two browsers: a dependable channel for messages, and a quick one that may lose things. */
class Line {
  readonly conn: DataConnection; private fast: RTCDataChannel; private over = false;
  onText: (t: Talk) => void = () => {}; onBytes: (b: Uint8Array) => void = () => {}; onClose: () => void = () => {};
  constructor(conn: DataConnection) {
    this.conn = conn; this.fast = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 }); this.fast.binaryType = 'arraybuffer';
    this.fast.onmessage = (e) => this.onBytes(new Uint8Array(e.data as ArrayBuffer));
    conn.on('data', (d) => { if (typeof d === 'string') { const t = read(d); if (t) this.onText(t); } else if (d instanceof ArrayBuffer) this.onBytes(new Uint8Array(d)); });
    conn.on('close', () => this.end()); conn.on('error', () => this.end());
  }
  private end(): void { if (this.over) return; this.over = true; this.onClose(); }
  say(...t: Talk): void { if (this.conn.open) void this.conn.send(JSON.stringify(t)); }
  bytes(b: Uint8Array): void { if (this.fast.readyState === 'open' && this.fast.bufferedAmount < CLOGGED) this.fast.send(b as Uint8Array<ArrayBuffer>); }
  /** Close without `onClose`. */
  close(): void { this.over = true; this.conn.close(); }
}

/** The match on this device: its worker, everyone connected to it, and the host's own seat. */
class HostWire extends Wire {
  readonly code: string; override readonly hosting = true;
  private worker: Worker; private peer: Peer; private card: MatchCard; private seats: number; private timer: number;
  /** Guests by their token. `gone` runs while their seat is kept without a connection. */
  private guests = new Map<string, { line: Line | null; gone: number }>();
  constructor(code: string, worker: Worker, peer: Peer, card: MatchCard, pilot: unknown) {
    super(); this.code = code; this.worker = worker; this.peer = peer; this.card = card; this.seats = card.seats;
    worker.onmessage = ({ data }: MessageEvent<FromMatch>) => this.fromMatch(data); worker.onerror = (e) => { console.error(e); this.end('The match stopped because of an error.'); };
    this.tell({ t: 'join', key: HOST, pilot });
    peer.on('connection', (c) => this.meet(c)); peer.on('error', (e) => console.warn(e));
    // Friends can only find this match while we are signed in.
    this.timer = window.setInterval(() => { if (peer.disconnected && !peer.destroyed) peer.reconnect(); }, 3000);
  }
  private tell(m: ToMatch, move: Transferable[] = []): void { this.worker.postMessage(m, move); }
  private fromMatch(m: FromMatch): void {
    if (m.t === 'card') this.card = m.card;
    else if (m.t === 'snapshot') { if (m.key === HOST) this.deliver(MSG.snapshot, m.bytes); else this.guests.get(m.key)?.line?.bytes(m.bytes); }
    else if (m.t === 'dismiss') { if (m.key !== HOST) this.remove(m.key, 'idle'); }
    else { if (m.key === undefined || m.key === HOST) this.deliver(m.type, m.payload); if (m.key !== HOST) for (const [k, g] of this.guests) if (m.key === undefined || m.key === k) g.line?.say('m', m.type, m.payload); }
  }
  private meet(conn: DataConnection): void {
    const line = new Line(conn); let key = '';
    line.onText = (t) => {
      if (t[0] === 'look') { if (t[1] !== BUILD) line.say('no', 'build'); else line.say('card', this.card); }
      else if (t[0] === 'enter' && !key && typeof t[1] === 'string' && t[1].length >= 16) {
        const known = this.guests.get(t[1]);
        if (!known && this.guests.size + 1 >= this.seats) { line.say('no', 'seats'); return; }
        key = t[1]; clearTimeout(known?.gone); if (known?.line) { known.line.close(); this.tell({ t: 'drop', key }); }
        this.guests.set(key, { line, gone: 0 }); this.tell(known ? { t: 'back', key } : { t: 'join', key, pilot: t[2] });
      } else if (!key || this.guests.get(key)?.line !== line) return;
      else if (t[0] === 'leave') this.remove(key);
      else if (t[0] === 'm' && t[1] === MSG.type) this.tell({ t: 'jet', key, choice: t[2] });
      else if (t[0] === 'm' && t[1] === MSG.ping) line.say('m', MSG.ping, t[2]);
    };
    line.onBytes = (bytes) => { if (key && this.guests.get(key)?.line === line) this.tell({ t: 'input', key, bytes }, [bytes.buffer as ArrayBuffer]); };
    line.onClose = () => { const g = this.guests.get(key); if (g?.line !== line) return; g.line = null; g.gone = window.setTimeout(() => this.remove(key), ONLINE.hold * 1000); this.tell({ t: 'drop', key }); };
  }
  private remove(key: string, why?: 'idle'): void { const g = this.guests.get(key); if (!g) return; clearTimeout(g.gone); this.guests.delete(key); this.tell({ t: 'leave', key }); if (g.line) { if (why) g.line.say('bye', why); const l = g.line; setTimeout(() => l.close(), 500); } }
  private end(why: string): void { this.leave(); this.onEnd(why, false); }

  send(type: string, payload: unknown): void { if (type === MSG.type) this.tell({ t: 'jet', key: HOST, choice: payload }); else if (type === MSG.ping) this.deliver(MSG.ping, payload); }
  sendInput(bytes: Uint8Array): void { this.tell({ t: 'input', key: HOST, bytes }); }
  renew(): void { /* Nothing lies between us and the match */ }
  leave(): void {
    clearInterval(this.timer); this.worker.terminate(); for (const g of this.guests.values()) { clearTimeout(g.gone); g.line?.say('bye', 'ended'); } this.guests.clear();
    const p = this.peer; setTimeout(() => p.destroy(), 500); // Let the goodbye out first
  }
  /** The page is closing. It may be a reload, so friends are not told that it is over. */
  override vanish(): void { this.worker.terminate(); this.peer.destroy(); }
}

/** Connect to whoever hosts `code`, and have a look at the match. */
async function dial(code: string, signal: AbortSignal): Promise<{ line: Line; peer: Peer; card: MatchCard }> {
  const peer = (await signIn(undefined, signal))!, quit = () => peer.destroy(); signal.addEventListener('abort', quit);
  try {
    const conn = peer.connect(NAME + code, { serialization: 'raw', reliable: true }), pc = conn.peerConnection, line = new Line(conn);
    const card = await within(20_000, new Promise<MatchCard>((yes, no) => {
      const failed = () => no(pc.remoteDescription ? new Refused(TEXT.blocked, true) : new Refused(TEXT.away, true));
      peer.on('error', (e) => { if (e.type === 'peer-unavailable') no(new Refused(TEXT.away, true)); else if (!conn.open) failed(); }); line.onClose = failed;
      conn.on('open', () => line.say('look', BUILD)); line.onText = (t) => { if (t[0] === 'card') yes(t[1]); else if (t[0] === 'no') no(new Refused(REASONS[t[1]] ?? REASONS.failed)); };
    // An answer from the host without a connection means that the networks are in the way. No answer: the host's device is asleep.
    }), () => (pc.remoteDescription ? new Refused(TEXT.blocked, true) : new Refused(TEXT.away, true)));
    stopped(signal); line.onClose = () => {}; return { line, peer, card };
  } catch (e) { peer.destroy(); stopped(signal); throw e; }
  finally { signal.removeEventListener('abort', quit); }
}

/** What a seat is known by. A reloaded page still has it, and gets its jet back. */
function seatToken(code: string): string {
  const at = `levelflight-seat-${code}`, fresh = crypto.randomUUID();
  try { const t = sessionStorage.getItem(at); if (t) return t; sessionStorage.setItem(at, fresh); } catch { /* private browsing */ } return fresh;
}

class GuestWire extends Wire {
  readonly code: string; override readonly lossy = true; override readonly downText = 'Connection to the host lost. Trying to get it back';
  private line!: Line; private peer!: Peer; private token: string; private pilot: unknown; private stop = new AbortController(); private down = false;
  constructor(code: string, token: string, pilot: unknown) { super(); this.code = code; this.token = token; this.pilot = pilot; }
  use(line: Line, peer: Peer): void {
    this.line = line; this.peer = peer; line.onBytes = (b) => this.deliver(MSG.snapshot, b); line.onClose = () => this.lose();
    line.onText = (t) => {
      if (t[0] === 'm') { if (this.down) { this.down = false; this.onBack(); } this.deliver(t[1], t[2]); }
      else if (t[0] === 'bye') this.finish(t[1] === 'idle' ? TEXT.idle : TEXT.ended, t[1] === 'idle'); else if (t[0] === 'no') this.finish(REASONS[t[1]] ?? REASONS.failed, true);
    };
    line.say('enter', this.token, this.pilot);
  }
  private finish(why: string, again: boolean): void { this.quit(); this.onEnd(why, again); }
  private quit(): void { this.stop.abort(); this.line.close(); this.peer.destroy(); }
  private lose(): void {
    if (this.stop.signal.aborted) return; this.down = true; this.onDrop(); this.line.close(); this.peer.destroy(); const until = Date.now() + ONLINE.hold * 1000, signal = this.stop.signal;
    void (async () => {
      while (!signal.aborted) {
        try { const d = await dial(this.code, signal); this.use(d.line, d.peer); return; }
        catch (e) { if (signal.aborted) return; if (e instanceof Refused && !e.again) { this.finish(e.message, false); return; } if (Date.now() > until) { this.finish(TEXT.lost, true); return; } }
        await wait(1500);
      }
    })();
  }
  send(type: string, payload: unknown): void { if (type === MSG.type) this.pilot = { ...(this.pilot as object), ...(payload as object) }; this.line.say('m', type, payload); }
  sendInput(bytes: Uint8Array): void { this.line.bytes(bytes); }
  renew(): void { if (!this.down) this.lose(); }
  leave(): void { this.stop.abort(); this.line.say('leave'); this.line.onClose = () => {}; const { line, peer } = this; setTimeout(() => { line.close(); peer.destroy(); }, 500); }
}

async function open(m: NewMatch, say: Say, signal: AbortSignal): Promise<Wire> {
  let peer: Peer | null = null, code = m.code ?? newCode();
  for (let tries = 0; !(peer = await signIn(NAME + code, signal)); tries++) {
    // After a reload the introducer may take a minute to forget the page that is gone.
    if (m.code) { if (tries > 25) throw new Refused(REASONS.failed, true); say('Opening your match again. This can take a minute.'); await wait(3000); stopped(signal); } else code = newCode();
  }
  const worker = new Worker(new URL('./host.worker.ts', import.meta.url), { type: 'module' }), quit = () => { worker.terminate(); peer.destroy(); };
  try {
    say('Setting up the match'); const card = await within(40_000, new Promise<MatchCard>((yes, no) => {
      worker.onmessage = ({ data }: MessageEvent<FromMatch>) => { if (data.t === 'card') yes(data.card); }; worker.onerror = no; worker.postMessage({ t: 'open', code, setup: m.setup, sides: m.sides } satisfies ToMatch);
    }), () => new Refused(REASONS.failed, true));
    stopped(signal); return new HostWire(code, worker, peer, card, m.pilot);
  } catch (e) { quit(); throw e; }
}

export default {
  async greet() { return 'Your device runs the match, and friends connect straight to it. Players can see each other\'s internet address.'; },
  async knock(code, _say, signal) {
    const d = await dial(code, signal); let used = false;
    return {
      card: d.card, close: () => { if (!used) { d.line.close(); d.peer.destroy(); } },
      enter: async (pilot) => { if (!d.line.conn.open) throw new Refused(TEXT.away, true); used = true; const w = new GuestWire(code, seatToken(code), pilot); w.use(d.line, d.peer); return w; },
    };
  },
  open,
} satisfies Exchange;
