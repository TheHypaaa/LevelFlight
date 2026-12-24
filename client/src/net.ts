/** Which way this copy of the game plays online, and invite links. */
import { readCode } from '@levelflight/shared';
import type { Exchange } from './wire.ts';

const query = new URLSearchParams(location.search);
/** Same host in production; the Vite dev server runs beside a match server on 2567. */
export const serverUrl = query.get('server') ?? ((import.meta.env.VITE_SERVER as string | undefined) || null) ?? (import.meta.env.DEV ? `ws://${location.hostname}:2567` : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
/** Without a match server, whoever starts a match runs it in their own browser and friends connect straight to them. */
export const direct = import.meta.env.VITE_DIRECT === '1' && !query.has('server');
/** Loaded when first needed. */
export const exchange = (): Promise<Exchange> => (direct ? import('./direct.ts') : import('./dedicated.ts')).then((m) => m.default);

export const inviteLink = (code: string): string => `${location.origin}${location.pathname}${query.has('server') ? `?server=${encodeURIComponent(query.get('server')!)}` : ''}#join=${code}`;
/** Other people's browsers would look for the game on their own computer. */
export const linkIsLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const invitedTo = (): string => (location.hash.includes('join=') ? readCode(location.hash) : '');
const HOSTING = 'levelflight-hosting';
/** Keep the code in the address while in a match, so that a reload leads back to it. This tab also remembers that it was the host. */
export function rememberMatch(code: string | null, hosting = false): void {
  history.replaceState(null, '', code ? `#join=${code}` : location.pathname + location.search);
  try { if (code && hosting) sessionStorage.setItem(HOSTING, code); else sessionStorage.removeItem(HOSTING); } catch { /* private browsing */ }
}
export const wasHosting = (code: string): boolean => { try { return sessionStorage.getItem(HOSTING) === code; } catch { return false; } };
