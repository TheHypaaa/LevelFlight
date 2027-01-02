/**
 * The shared ladder: who stands where among the people who have joined it. A pilot is known by a secret that their browser
 * made up, of which only a hash is stored, with a callsign, a rating and how many matches they have flown.
 *
 * Matches run in the players' own browsers, so nothing here can prove a result. What it does is hold back ratings that
 * climb faster than anybody could fly.
 */
export const RULES = {
  /** Highest rating to join with, the highest there is, and the one everybody starts from. */
  join: 1300, most: 3000, start: 1000,
  /** Most that a rating can rise for each of these many milliseconds. It can fall at any time. */
  step: 64, every: 90_000,
  /** The best pilots in a list, and neighbours above and below. */
  top: 5, near: 3,
};
export interface Row { place: number; name: string; rating: number; me: boolean }
export interface Board { total: number; /** Of whoever asks, if they have joined. */ place: number | null; rating: number | null; rows: Row[] }

/** The parts of Cloudflare's database and rate limiter that are used here. */
interface Statement { bind(...v: (string | number)[]): Statement; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null>; run(): Promise<unknown> }
export interface Env { DB: { prepare(sql: string): Statement }; LIMIT?: { limit(o: { key: string }): Promise<{ success: boolean }> } }
interface Pilot { id: string; name: string; rating: number }

const TABLE = ['CREATE TABLE IF NOT EXISTS pilots (id TEXT PRIMARY KEY, name TEXT NOT NULL, rating INTEGER NOT NULL, played INTEGER NOT NULL, risen INTEGER NOT NULL, seen INTEGER NOT NULL)', 'CREATE INDEX IF NOT EXISTS standing ON pilots (rating, id)'];
const ready = new WeakSet<object>();
async function prepare(env: Env): Promise<void> { if (ready.has(env.DB)) return; for (const sql of TABLE) await env.DB.prepare(sql).run(); ready.add(env.DB); }

const HEADERS = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type' };
const reply = (body: unknown, status = 200, more: Record<string, string> = {}): Response => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'cache-control': 'no-store', ...more } });
const whole = (v: unknown, most: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(most, Math.round(v)) : null);
/** As in the game: letters, digits and a few signs, 16 at most. */
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '') || 'Pilot';
async function idOf(key: unknown): Promise<string | null> {
  if (typeof key !== 'string' || !/^[0-9a-f]{32}$/.test(key)) return null;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What a pilot's rating becomes when their browser says it is `wanted`. `risen` is when it last went up. */
export function allow(was: { rating: number; risen: number } | null, wanted: number, now: number): { rating: number; risen: number } {
  if (!was) return { rating: Math.min(wanted, RULES.join), risen: now }; if (wanted <= was.rating) return { rating: wanted, risen: was.risen };
  const steps = Math.floor((now - was.risen) / RULES.every); return steps < 1 ? { rating: was.rating, risen: was.risen } : { rating: Math.min(wanted, was.rating + steps * RULES.step), risen: now };
}

async function board(env: Env, me: Pilot | null): Promise<Board> {
  const all = async (sql: string, ...v: (string | number)[]) => (await env.DB.prepare(`SELECT id, name, rating FROM pilots ${sql}`).bind(...v).all<Pilot>()).results, count = async (sql: string, ...v: (string | number)[]) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM pilots ${sql}`).bind(...v).first<{ n: number }>())!.n;
  const total = await count(''), top = await all('ORDER BY rating DESC, id DESC LIMIT ?', me ? RULES.top : RULES.top * 4), rows = new Map<number, Row>(), put = (p: Pilot, place: number) => rows.set(place, { place, name: p.name, rating: p.rating, me: p.id === me?.id }); top.forEach((p, i) => put(p, i + 1));
  if (!me) return { total, place: null, rating: null, rows: [...rows.values()] };
  const place = 1 + (await count('WHERE (rating, id) > (?, ?)', me.rating, me.id)); put(me, place);
  (await all('WHERE (rating, id) > (?, ?) ORDER BY rating, id LIMIT ?', me.rating, me.id, RULES.near)).forEach((p, i) => put(p, place - 1 - i)); (await all('WHERE (rating, id) < (?, ?) ORDER BY rating DESC, id DESC LIMIT ?', me.rating, me.id, RULES.near)).forEach((p, i) => put(p, place + 1 + i));
  return { total, place, rating: me.rating, rows: [...rows.values()].sort((a, b) => a.place - b.place) };
}

/** GET / is the top of the ladder. POST / stores the sender's rating and returns the board around them. POST /leave removes them. */
export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  const { pathname } = new URL(request.url); if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (pathname !== '/' && pathname !== '/leave') return reply({ error: 'There is nothing here.' }, 404);
  if (env.LIMIT && !(await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) return reply({ error: 'Too many requests. Try again in a minute.' }, 429);
  await prepare(env); if (request.method === 'GET' && pathname === '/') return reply(await board(env, null), 200, { 'cache-control': 'public, max-age=30' }); if (request.method !== 'POST') return reply({ error: 'Not possible.' }, 405);
  const text = await request.text(); let o: Record<string, unknown>; try { if (text.length > 1000) throw new Error(); o = JSON.parse(text); if (!o || typeof o !== 'object') throw new Error(); } catch { return reply({ error: 'That was not understood.' }, 400); }
  const id = await idOf(o.key); if (!id) return reply({ error: 'That was not understood.' }, 400);
  if (pathname === '/leave') { await env.DB.prepare('DELETE FROM pilots WHERE id = ?').bind(id).run(); return reply({ left: true }); }
  const wanted = whole(o.rating, RULES.most), played = whole(o.played, 1e6); if (wanted === null || played === null) return reply({ error: 'That was not understood.' }, 400);
  const name = cleanName(o.name), was = await env.DB.prepare('SELECT rating, risen FROM pilots WHERE id = ?').bind(id).first<{ rating: number; risen: number }>(), { rating, risen } = allow(was, wanted, now);
  await env.DB.prepare('INSERT INTO pilots (id, name, rating, played, risen, seen) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, rating = excluded.rating, played = excluded.played, risen = excluded.risen, seen = excluded.seen').bind(id, name, rating, played, risen, now).run();
  return reply(await board(env, { id, name, rating }));
}

export default { fetch: async (request: Request, env: Env): Promise<Response> => { try { return await handle(request, env); } catch (e) { console.error(e); return reply({ error: 'The ladder has a problem.' }, 500); } } };
