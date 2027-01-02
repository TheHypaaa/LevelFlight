import { Client, type Room } from '@colyseus/sdk';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type GameEvent, MSG, type MatchCard, ONLINE, ROOM, type RosterEntry, type ServerCard, type SelfState, type Snapshot, cleanSetup, decodeSnapshot, encodeInputs, HELI_ID, isCrewed, neutralPlayerInput, readCode } from '@levelflight/shared';
import { buildId } from '../src/build.ts';
import { MatchRoom } from '../src/room.ts';
import { startServer } from '../src/server.ts';

const PORT = 24_567, web = `http://localhost:${PORT}`;
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer(PORT); }, 60_000);
afterAll(async () => { await server.gracefullyShutdown(false); });

const until = async (what: string, ok: () => unknown, ms = 15_000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(`Waited in vain for: ${what}`); await new Promise((r) => setTimeout(r, 25)); } };
const card = async (code: string) => { const r = await fetch(`${web}/match/${code}`); return { status: r.status, body: (await r.json()) as MatchCard }; };

/** A browser without a screen: it takes messages and sends a steady stick. */
class Tester {
  id = -1; map = ''; roster: RosterEntry[] = []; snap: Snapshot | null = null; self: SelfState | null = null; events: GameEvent[] = []; closed = 0; flying = true; private seq = 1; private timer: ReturnType<typeof setInterval>;
  readonly room: Room;
  constructor(room: Room) {
    this.room = room; room.reconnection.minUptime = 0;
    room.onMessage(MSG.welcome, (m: { id: number; map: string }) => { this.id = m.id; this.map = m.map; }); room.onMessage(MSG.roster, (r: RosterEntry[]) => { this.roster = r; });
    room.onMessage(MSG.events, (e: GameEvent[]) => { this.events.push(...e); }); room.onMessage(MSG.ping, () => {}); room.onMessage(MSG.snapshot, (b: Uint8Array) => { const d = decodeSnapshot(b); this.snap = d.snap; this.self = d.self; });
    room.onLeave((c: number) => { this.closed = c; clearInterval(this.timer); });
    this.timer = setInterval(() => { if (!this.flying || room.reconnection.isReconnecting) return; const i = { ...neutralPlayerInput(), throttle: 0.5, gear: true }; room.sendBytes(MSG.input, encodeInputs(this.seq, 0, [i, i])); this.seq += 2; }, 33);
  }
  get me() { return this.roster.find((r) => r.id === this.id); }
  static async host(name: string, more: object = {}) { return new Tester(await new Client(web).create(ROOM, { name, jet: 'raptor', invite: true, ...more })); }
  static async join(code: string, name: string) { return new Tester(await new Client(web).joinById(code, { name, jet: 'viper' })); }
}
/** As if everyone had taken off. Only then does a bot stand in for them. */
const airborne = (code: string) => { for (const j of MatchRoom.open.get(code)!.match.world.jets.values()) j.flown = true; };
const ready = (...t: Tester[]) => until('everyone to be in the match', () => t.every((x) => x.id >= 0 && x.self && x.me));

it('reads codes and links, and distrusts settings', () => {
  expect(readCode(' abc-d2 ')).toBe('ABCD2'); expect(readCode('https://x.io/LevelFlight/?a=1#join=ABCD2')).toBe('ABCD2'); expect(readCode('ABCDO')).toBe(''); expect(readCode('')).toBe('');
  expect(cleanSetup({ mode: 'carriers', map: 'reef', sky: 'storm', difficulty: 'hard' })).toEqual({ mode: 'carriers', map: 'reef', sky: 'storm', difficulty: 'hard', course: 'grand' }); expect(cleanSetup({ mode: 'race', map: 'isles', course: 'lagoon' })).toMatchObject({ map: 'reef', course: 'lagoon' }); expect(cleanSetup({ mode: 'x', map: { a: 1 } })).toEqual({ mode: 'dogfight', map: 'isles', sky: 'day', difficulty: 'normal', course: 'grand' }); expect(cleanSetup(null)).toEqual({ mode: 'dogfight', map: 'isles', sky: 'day', difficulty: 'normal', course: 'grand' });
});
it('says how it is doing, also to another site', async () => {
  const r = await fetch(`${web}/health`), b = (await r.json()) as ServerCard; expect(r.headers.get('access-control-allow-origin')).toBe('*'); expect(b).toMatchObject({ ok: true, build: buildId(), full: false });
  expect((await card('ZZZZZ')).status).toBe(404); await expect(Tester.join('ZZZZZ', 'Lost')).rejects.toThrow(/not found/);
});
it('brings two friends into the same match, on one team, seeing each other', async () => {
  const a = await Tester.host('Mia', { sides: 'together', mode: 'carriers', map: 'reef', sky: 'night', difficulty: 'elite' }), code = a.room.roomId; expect(readCode(code)).toBe(code);
  const b = await Tester.join(code, 'Noah'); await ready(a, b);
  expect(b.map).toBe('reef'); expect(a.me!.team).toBe(b.me!.team); expect(b.snap!.ships).toBeDefined(); await until('the roster to agree', () => a.roster.filter((r) => !r.bot).length === 2); expect(a.roster.filter((r) => isCrewed(r.type) && r.id < HELI_ID).length).toBe(10);
  expect((await card(code)).body).toEqual({ code, mode: 'carriers', map: 'reef', sky: 'night', difficulty: 'elite', course: 'grand', sides: 'together', pilots: ['Mia', 'Noah'], seats: 3 });
  const at = (t: Tester) => t.snap!.jets.find((j) => j.id === b.id)!.pos; await until('both to see the same jet in the same place', () => Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z) < 5);
  await a.room.leave(); await until('the match to go on without the host', () => b.roster.filter((r) => !r.bot).length === 1 && b.roster.filter((r) => isCrewed(r.type) && r.id < HELI_ID).length === 10); await b.room.leave();
  expect((await card(code)).body.pilots).toEqual([]); // Still open for whoever has the link
});
it('spreads friends over both teams, and keeps invited matches out of public ones', async () => {
  const a = await Tester.host('Ada', { sides: 'against' }), b = await Tester.join(a.room.roomId, 'Bo'), c = new Tester(await new Client(web).joinOrCreate(ROOM, { name: 'Cy', jet: 'falcon', mode: 'dogfight', map: 'isles' })); await ready(a, b, c);
  expect(a.me!.team).not.toBe(b.me!.team); expect(c.room.roomId).not.toBe(a.room.roomId); for (const t of [a, b, c]) await t.room.leave();
});
it('turns the sixth friend on one team away', async () => {
  const a = await Tester.host('One', { sides: 'together' }), all = [a]; for (const n of ['Two', 'Three', 'Four', 'Five']) all.push(await Tester.join(a.room.roomId, n));
  await ready(...all); expect(new Set(all.map((t) => t.me!.team)).size).toBe(1); expect((await card(a.room.roomId)).body.seats).toBe(0); await expect(Tester.join(a.room.roomId, 'Six')).rejects.toThrow(/locked|full/); for (const t of all) await t.room.leave();
});
it('has a bot fly for someone whose connection drops, and gives the same jet back', async () => {
  const a = await Tester.host('Ann', { sides: 'together' }), b = await Tester.join(a.room.roomId, 'Ben'); await ready(a, b); await new Promise((r) => setTimeout(r, 200)); const id = b.id; airborne(a.room.roomId);
  await until('two people in the list', () => a.roster.filter((r) => !r.bot).length === 2);
  let dropped = false; b.room.onDrop(() => { dropped = true; }); b.room.reconnection.delay = 700; b.room.leave(false).catch(() => {});
  await until('the bot to take over', () => a.roster.find((r) => r.id === id)?.bot); expect(dropped).toBe(true);
  // A friend who joins meanwhile must not get that jet
  const c = await Tester.join(a.room.roomId, 'Cat'); await ready(c); expect(c.id).not.toBe(id); expect(c.roster.find((r) => r.id === id)!.name).toBe('Ben');
  await until('Ben to be back', () => a.roster.find((r) => r.id === id)?.bot === false); expect(a.roster.find((r) => r.id === id)!.name).toBe('Ben'); const t = b.snap!.tick; await until('Ben to get news again', () => b.snap!.tick > t + 20); expect(b.closed).toBe(0);
  for (const x of [a, b, c]) await x.room.leave();
});
it('has a bot fly for someone who looks away, until they are back', async () => {
  const a = await Tester.host('Eve'); await ready(a); await new Promise((r) => setTimeout(r, 300)); a.flying = false;
  await new Promise((r) => setTimeout(r, (ONLINE.away + 0.5) * 1000)); expect(a.me!.bot).toBe(false); // Parked jets just wait
  airborne(a.room.roomId); await until('the bot', () => a.me!.bot, (ONLINE.away + 5) * 1000); a.flying = true; await until('Eve again', () => !a.me!.bot); await a.room.leave();
});
it('refuses more matches than it can carry', async () => {
  const hosts: Tester[] = []; while (MatchRoom.open.size < MatchRoom.most) hosts.push(await Tester.host('Many'));
  expect(((await (await fetch(`${web}/health`)).json()) as ServerCard).full).toBe(true); await expect(Tester.host('Too many')).rejects.toThrow(/server full/); for (const h of hosts) await h.room.leave();
});
