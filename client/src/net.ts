/** Finding the match server, and invite links. */
import { type MatchCard, type ServerCard, readCode } from '@levelflight/shared';

const query = new URLSearchParams(location.search);
/** Same host in production; the Vite dev server runs beside a match server on 2567. */
export const serverUrl = query.get('server') ?? ((import.meta.env.VITE_SERVER as string | undefined) || null) ?? (import.meta.env.DEV ? `ws://${location.hostname}:2567` : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
/** This copy of the game was published without a match server. */
export const soloOnly = import.meta.env.VITE_SOLO === '1' && !query.has('server');
/** Set by vite.config.ts. Empty while developing, where both sides restart by themselves. */
const BUILD = (import.meta.env.VITE_BUILD as string | undefined) ?? '';

const web = serverUrl.replace(/^ws/, 'http').replace(/\/+$/, '');
/** A small host may be asleep and need a minute or two to start. */
const PATIENCE = 150_000, TRY = 8_000, PAUSE = 2_000;

/** An error whose message is written for the player. */
export class Refused extends Error {}
export const REASONS = {
  offline: 'You are offline. Connect to the internet to play with friends.',
  unreachable: 'The match server cannot be reached. Try again later, or fly against bots.',
  build: 'The game has just been updated. Reload the page to play online.',
  full: 'The match server is full. Try again in a few minutes.',
  gone: 'That match has ended, or the code is wrong. Ask your friend for a new link, or start a match yourself.',
  seats: 'That match is full.',
  failed: 'The match could not be joined. Try again.',
};

async function get<T>(path: string, signal?: AbortSignal): Promise<{ status: number; body: T | null }> {
  const stop = new AbortController(), quit = () => stop.abort(), timer = setTimeout(quit, TRY); signal?.addEventListener('abort', quit);
  try { const r = await fetch(web + path, { signal: stop.signal, cache: 'no-store' }); return { status: r.status, body: r.ok ? ((await r.json()) as T) : null }; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', quit); }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait until the match server answers. `slow` is called once if that takes a while. */
export async function reach(slow: () => void = () => {}, signal?: AbortSignal): Promise<ServerCard> {
  const start = Date.now(), nudge = setTimeout(slow, 2500);
  try {
    for (;;) {
      if (navigator.onLine === false) throw new Refused(REASONS.offline);
      const card = await get<ServerCard>('/health', signal).then((r) => r.body, () => null);
      if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
      if (card?.ok) { if (BUILD && card.build !== BUILD) throw new Refused(REASONS.build); return card; }
      if (Date.now() - start > PATIENCE) throw new Refused(REASONS.unreachable);
      await wait(PAUSE);
    }
  } finally { clearTimeout(nudge); }
}
/** Look up a match before joining it. */
export async function findMatch(code: string, signal?: AbortSignal): Promise<MatchCard> {
  const r = await get<MatchCard>(`/match/${code}`, signal).catch(() => { throw new Refused(REASONS.unreachable); });
  if (!r.body) throw new Refused(r.status === 404 ? REASONS.gone : REASONS.unreachable);
  return r.body;
}

export const inviteLink = (code: string): string => `${location.origin}${location.pathname}${query.has('server') ? `?server=${encodeURIComponent(query.get('server')!)}` : ''}#join=${code}`;
/** Other people's browsers would look for the match on their own computer. */
export const linkIsLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const invitedTo = (): string => (location.hash.includes('join=') ? readCode(location.hash) : '');
/** Keep the code in the address while in a match, so that a reload leads back to it. */
export function rememberMatch(code: string | null): void { history.replaceState(null, '', code ? `#join=${code}` : location.pathname + location.search); }
