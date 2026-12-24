/**
 * Plays many matches between bots and compares the jets in each mode.
 *
 *   npm run balance -- [--mode dogfight,escort,carriers] [--map isles,reef] [--sky day,sunset,night,storm] [--matches 24] [--seed 1]
 *
 * Matches are shared out over the processor cores. Every team gets a random mix of jets, a new one each match.
 */
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DT, GAME_MODES, type GameMode, JET_IDS, type JetId, MAP_IDS, type MapId, SHIP_ID, SKY_IDS, type SkyId, Terrain, World } from '../src/index.ts';

interface Job { mode: GameMode; map: MapId; sky: SkyId; seed: number }
interface Tally { lives: number; kills: number; deaths: number; crashes: number; damage: number; /** On ships, the bomber or ground targets. */ objective: number; minutes: number; wins: number; played: number }
interface Result { mode: GameMode; map: MapId; score: [number, number]; seconds: number; jets: Partial<Record<JetId, Tally>> }
const empty = (): Tally => ({ lives: 0, kills: 0, deaths: 0, crashes: 0, damage: 0, objective: 0, minutes: 0, wins: 0, played: 0 });
const terrains = new Map<MapId, Terrain>();

function play({ mode, map, sky, seed }: Job): Result {
  let terrain = terrains.get(map); if (!terrain) terrains.set(map, (terrain = new Terrain(map)));
  const w = new World(terrain, 5, seed, false, mode, sky), jets: Result['jets'] = {}, of = (t: JetId) => (jets[t] ??= empty());
  // Everyone equally good, so that the jet makes the difference.
  for (const j of w.jets.values()) if (j.bot) j.bot.skill = 0.6;
  let score: [number, number] = [0, 0];
  while (w.phase === 'live' && w.time < 1500) {
    w.step(); score = [...w.score];
    for (const e of w.takeEvents()) {
      if (e.t === 'spawn') { const j = w.jets.get(e.id); if (j) of(j.type).lives++; }
      if (e.t === 'hit') { const by = w.jets.get(e.by); if (by) of(by.type)[e.victim >= SHIP_ID || e.victim === w.escort?.bomber ? 'objective' : 'damage'] += e.damage; }
      if (e.t === 'kill') { const v = w.jets.get(e.victim), k = w.jets.get(e.killer); if (v && e.victim !== w.escort?.bomber) { of(v.type).deaths++; if (!k) of(v.type).crashes++; } if (k) of(k.type).kills++; }
    }
  }
  const best = score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
  for (const t of [0, 1] as const) for (const j of w.team(t)) { const s = of(j.type); s.minutes += (w.tick * DT) / 60; s.played++; s.wins += best < 0 ? 0.5 : best === t ? 1 : 0; }
  return { mode, map, score, seconds: w.time, jets };
}

if (!isMainThread) {
  parentPort!.on('message', (job: Job) => parentPort!.postMessage(play(job)));
} else {
  const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
  const modes = arg('mode', GAME_MODES.join()).split(',') as GameMode[], maps = arg('map', MAP_IDS.join()).split(',') as MapId[], skies = arg('sky', SKY_IDS.join()).split(',') as SkyId[], count = Number(arg('matches', '24')), first = Number(arg('seed', '1'));
  const jobs: Job[] = modes.flatMap((mode) => Array.from({ length: count }, (_, i) => ({ mode, map: maps[i % maps.length], sky: skies[Math.floor(i / maps.length) % skies.length], seed: first * 1000 + i }))), done: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData }), next = () => { const job = jobs.shift(); if (job) worker.postMessage(job); else { void worker.terminate(); resolve(); } };
    worker.on('message', (r: Result) => { done.push(r); next(); }); worker.on('error', reject); next();
  })));
  for (const mode of modes) {
    const all = done.filter((r) => r.mode === mode), blue = all.filter((r) => r.score[0] > r.score[1]).length, red = all.filter((r) => r.score[0] < r.score[1]).length, mean = (f: (r: Result) => number) => all.reduce((a, r) => a + f(r), 0) / all.length;
    console.log(`\n${mode}: ${all.length} matches, blue ${blue}, red ${red}, drawn ${all.length - blue - red}, ${(mean((r) => r.seconds) / 60).toFixed(1)} min, mean score ${mean((r) => r.score[0]).toFixed(0)} to ${mean((r) => r.score[1]).toFixed(0)}`);
    console.table(Object.fromEntries(JET_IDS.map((id) => {
      const s = all.reduce((a, r) => { const t = r.jets[id]; if (t) for (const k of Object.keys(a) as (keyof Tally)[]) a[k] += t[k]; return a; }, empty()), per = (v: number) => Number((v / Math.max(0.01, s.minutes)).toFixed(2));
      return [id, { seats: s.played, 'kills/min': per(s.kills), 'deaths/min': per(s.deaths), 'crashes/min': per(s.crashes), ratio: Number((s.kills / Math.max(1, s.deaths)).toFixed(2)), 'damage/min': per(s.damage), 'objective/min': per(s.objective), 'win %': Math.round((100 * s.wins) / Math.max(1, s.played)) }];
    })));
  }
}
