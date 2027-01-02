/** The ladder shared with other people, if this copy of the game knows a service for it. The service is in the folder `rankings`. */
import { type Ladder, played } from '@levelflight/shared';
import type { Board } from '../../rankings/src/index.ts';

/** Where it runs, such as https://levelflight-rankings.example.workers.dev. Set in client/.env. Empty hides everything about it. */
const SERVICE = (import.meta.env.VITE_LADDER ?? '').replace(/\/+$/, '');
export type { Board };
export const shared = SERVICE !== '';
async function ask(path: string, body?: unknown): Promise<unknown> {
  const r = await fetch(`${SERVICE}${path}`, { signal: AbortSignal.timeout(8000), ...(body ? { method: 'POST', body: JSON.stringify(body), keepalive: true } : {}) }); if (!r.ok) throw new Error(`The shared ladder answered ${r.status}`); return r.json();
}
export const top = (): Promise<Board> => ask('/') as Promise<Board>;
/** Sends where a pilot stands, and returns the board around them. Sending twice does no harm. */
export const send = (l: Ladder, name: string): Promise<Board> => ask('/', { key: l.key, name, rating: l.rating, played: played(l) }) as Promise<Board>;
export const withdraw = (key: string): Promise<unknown> => ask('/leave', { key });
/** The secret that a pilot is known by. */
export const newKey = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
