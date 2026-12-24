import { createServer } from 'node:http';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM, SETUP_KEYS, type ServerCard, readCode } from '@levelflight/shared';
import express, { type Express } from 'express';
import { buildId } from './build.ts';
import { MatchRoom } from './room.ts';

export async function startServer(port: number, more: (app: Express) => void = () => {}): Promise<Server> {
  const app = express(), build = buildId();
  app.disable('x-powered-by');
  // The game may be published on another site, such as GitHub Pages. Nothing here is private to a visitor.
  app.use(['/health', '/match'], (_req, res, next) => { res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }); next(); });
  app.get('/health', (_req, res) => {
    res.json({ ok: true, build, players: matchMaker.stats.local.ccu, matches: MatchRoom.open.size, full: MatchRoom.open.size >= MatchRoom.most } satisfies ServerCard);
  });
  app.get('/match/:code', (req, res) => {
    const room = MatchRoom.open.get(readCode(req.params.code));
    if (room) res.json(room.card()); else res.status(404).json({ error: 'No such match' });
  });
  more(app);
  const server = new Server({ greet: false, transport: new WebSocketTransport({ server: createServer(app) }) });
  server.define(ROOM, MatchRoom).filterBy([...SETUP_KEYS]);
  await server.listen(port);
  return server;
}
