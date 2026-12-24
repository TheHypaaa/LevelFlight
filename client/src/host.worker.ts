/** Runs a match on the host's device, beside the page. A worker keeps its pace when the page is slow or in the background. */
import { Match, type MatchCard, type MatchSetup, type Sides, TICK_RATE, Terrain } from '@levelflight/shared';

/** `key` is a player's secret token, or `HOST` for the player whose device this is. */
export type ToMatch =
  | { t: 'open'; code: string; setup: MatchSetup; sides: Sides }
  | { t: 'join'; key: string; pilot: unknown } | { t: 'jet'; key: string; choice: unknown }
  | { t: 'drop' | 'back' | 'leave'; key: string } | { t: 'input'; key: string; bytes: Uint8Array };
export type FromMatch =
  | { t: 'card'; card: MatchCard } | { t: 'send'; type: string; payload: unknown; key?: string }
  | { t: 'snapshot'; bytes: Uint8Array; key: string } | { t: 'dismiss'; key: string };

const post = (m: FromMatch, move: Transferable[] = []) => (self as unknown as { postMessage(m: FromMatch, move: Transferable[]): void }).postMessage(m, move);
let match: Match | null = null, code = '';

self.onmessage = ({ data: m }: MessageEvent<ToMatch>) => {
  if (m.t === 'open') {
    code = m.code;
    match = new Match(new Terrain(m.setup.map), m.setup, m.sides, {
      send: (type, payload, key) => post({ t: 'send', type, payload, key }), snapshot: (bytes, key) => post({ t: 'snapshot', bytes, key }, [bytes.buffer as ArrayBuffer]), dismiss: (key) => post({ t: 'dismiss', key }),
    });
    let last = performance.now(); setInterval(() => { const now = performance.now(); match!.advance(now - last); last = now; }, 1000 / TICK_RATE);
  } else if (!match) return;
  else if (m.t === 'input') { match.input(m.key, m.bytes); return; }
  else if (m.t === 'jet') { match.setJet(m.key, m.choice as never); return; }
  else if (m.t === 'join') match.join(m.key, m.pilot as never);
  else match[m.t](m.key);
  post({ t: 'card', card: match.card(code) });
};
