import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM } from '@levelflight/shared';
import express from 'express';
import { MatchRoom } from './room.ts';

const port = Number(process.env.PORT ?? 2567);
const app = express();
app.get('/health', (_req, res) => { res.json({ ok: true }); });

// After `npm run build` this one process serves the game as well as the matches.
const site = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(site)) app.use(express.static(site));

const server = new Server({ transport: new WebSocketTransport({ server: createServer(app) }) });
server.define(ROOM, MatchRoom).filterBy(['teamSize', 'mode', 'map', 'sky']);
await server.listen(port);
console.log(`LevelFlight server on http://localhost:${port}${existsSync(site) ? '' : ' (matches only; run "npm run build" to serve the game here too)'}`);
