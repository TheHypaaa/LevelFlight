import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { startServer } from './server.ts';

const port = Number(process.env.PORT ?? 2567);
// After `npm run build` this one process serves the game as well as the matches.
const site = fileURLToPath(new URL('../../client/dist', import.meta.url)), hasSite = existsSync(site);
await startServer(port, (app) => { if (hasSite) app.use(express.static(site)); });
console.log(`LevelFlight server on http://localhost:${port}${hasSite ? '' : ' (matches only; run "npm run build" to serve the game here too)'}`);
