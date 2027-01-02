import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Board, type Env, RULES, allow, cleanName, handle } from '../src/index.ts';

/** Cloudflare's database is SQLite, so Node's stands in for it. */
function database(): Env {
  const db = new DatabaseSync(':memory:'), statement = (sql: string, v: (string | number)[] = []): ReturnType<Env['DB']['prepare']> => ({
    bind: (...w) => statement(sql, w), all: async <T>() => ({ results: db.prepare(sql).all(...v) as T[] }), first: async <T>() => (db.prepare(sql).get(...v) as T) ?? null, run: async () => db.prepare(sql).run(...v) });
  return { DB: { prepare: (sql) => statement(sql) } };
}
const key = (n: number) => n.toString(16).padStart(32, '0'), MIN = 60_000; let env: Env, now = 1e12;
beforeEach(() => { env = database(); now = 1e12; });
const ask = (method: string, path: string, body?: unknown) => handle(new Request(`https://x.test${path}`, { method, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }), env, now);
const post = async (n: number, rating: number, name = `P${n}`): Promise<Board> => (await ask('POST', '/', { key: key(n), name, rating, played: 3 })).json() as Promise<Board>;

describe('the shared ladder', () => {
  it('lists the best, the pilot and their neighbours, in order', async () => {
    for (let i = 1; i <= 30; i++) await post(i, 700 + i * 10); const b = await post(10, 800); expect(b).toMatchObject({ total: 30, place: 21, rating: 800 });
    expect(b.rows.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 18, 19, 20, 21, 22, 23, 24]); expect(b.rows.filter((r) => r.me).map((r) => r.name)).toEqual(['P10']); for (let i = 1; i < b.rows.length; i++) expect(b.rows[i].rating).toBeLessThan(b.rows[i - 1].rating);
  });
  it('gives everyone a place of their own when ratings are level', async () => { for (let i = 1; i <= 6; i++) await post(i, 1000); const places = await Promise.all([1, 2, 3, 4, 5, 6].map(async (i) => (await post(i, 1000)).place)); expect(places.sort()).toEqual([1, 2, 3, 4, 5, 6]); });
  it('shows the top to anyone, without secrets', async () => { await post(1, 1200); const r = await ask('GET', '/'), text = await r.text(); expect(JSON.parse(text)).toEqual({ total: 1, place: null, rating: null, rows: [{ place: 1, name: 'P1', rating: 1200, me: false }] }); expect(r.headers.get('access-control-allow-origin')).toBe('*'); });
  it('keeps one row for each pilot, and takes a new name', async () => { await post(1, 1000); const b = await post(1, 990, 'New'); expect(b.total).toBe(1); expect(b.rows).toEqual([{ place: 1, name: 'New', rating: 990, me: true }]); });
  it('forgets a pilot who leaves, and nobody else', async () => { await post(1, 1000); await post(2, 1100); expect((await ask('POST', '/leave', { key: key(1) })).status).toBe(200); expect((await (await ask('GET', '/')).json() as Board).rows.map((r) => r.name)).toEqual(['P2']); });
  it('refuses nonsense', async () => {
    for (const body of ['', 'x', '[]', 'null', { key: 'short', rating: 1, played: 1 }, { key: key(1), rating: 'a', played: 1 }, { key: key(1), rating: -5, played: 1 }, { key: key(1), rating: 1 }, { key: key(1), rating: 1, played: 1, name: 'x'.repeat(2000) }]) expect((await ask('POST', '/', body)).status).toBe(400);
    expect((await ask('GET', '/other')).status).toBe(404); expect((await ask('DELETE', '/')).status).toBe(405); expect((await (await ask('GET', '/')).json() as Board).total).toBe(0);
  });
  it('turns away whoever asks too often', async () => { env.LIMIT = { limit: async () => ({ success: false }) }; expect((await ask('GET', '/')).status).toBe(429); });
  it('cleans names', () => { expect(cleanName('<b>Peter</b>')).toBe('bPeterb'); expect(cleanName('  ')).toBe('Pilot'); expect(cleanName('Jürgen 7')).toBe('Jürgen 7'); expect(cleanName('a'.repeat(40))).toHaveLength(16); expect(cleanName(4)).toBe('Pilot'); });
});

describe('ratings that rise too fast', () => {
  it('are held back when joining and afterwards, and catch up with time', async () => {
    expect((await post(1, 2900)).rating).toBe(RULES.join); expect((await post(1, 2900)).rating).toBe(RULES.join); now += 2 * MIN; expect((await post(1, 2900)).rating).toBe(RULES.join + RULES.step); now += 1e9; expect((await post(1, 9999)).rating).toBe(RULES.most);
  });
  it('do not stop an honest pilot, who gains at most 64 in a match of a few minutes', () => { let was = allow(null, 1000, 0); for (let i = 1; i <= 10; i++) { const wanted = was.rating + 64; was = allow(was, wanted, i * 3 * MIN); expect(was.rating).toBe(wanted); } });
  it('always go down', () => { expect(allow({ rating: 1500, risen: 1000 }, 1400, 1001)).toEqual({ rating: 1400, risen: 1000 }); });
});
