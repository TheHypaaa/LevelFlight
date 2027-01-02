/**
 * Plays many matches between bots and compares the jets in each mode.
 *
 *   npm run balance -- [--mode dogfight,escort,carriers,ground] [--map isles,reef] [--sky day,sunset,night,storm,changing] [--matches 24] [--seed 1]
 *   npm run balance -- --compare jets       A whole team in one jet, against a mix of all. Shows differences much sooner.
 *   npm run balance -- --compare loadouts   A whole team with one ready-made loadout, against the same jet with what bots usually carry.
 *   Add --jet eagle,flanker to compare only those, --no-helicopters to leave the helicopters out, --no-sites for the missile sites of carrier battle, --no-radar-planes for the radar planes, and --no-drones for CCAs, kamikaze drones and B-21 strikes.
 *   Add --skill 0.9 for bots that pull as hard as a good pilot. Thrust vectoring, for one, only shows with a hard pull. The usual is 0.6.
 *
 * Races have a tool of their own, laps.ts.
 *
 * Matches are shared out over the processor cores. Without --compare, every team gets a random mix of jets, a new one each match.
 */
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DT, GAME_MODES, type GameMode, HELI_TYPES, JETS, JET_IDS, isCrewed, type JetId, MAP_IDS, type MapId, SHIP_ID, isSite, SKY_IDS, type SkyId, type Support, PRESET_NAMES, type PresetId, Terrain, World, defaultLoadout, preset } from '../src/index.ts';
import { isStriker } from '../src/pilots.ts';

interface Job { mode: GameMode; map: MapId; sky: SkyId; seed: number; skill: number; without: { helicopters: boolean; drones: boolean; sites: boolean; radarPlanes: boolean }; /** What the team under test flies, and which team that is. */ test?: { jet: JetId; arms?: PresetId; team: 0 | 1 } }
interface Tally { lives: number; kills: number; deaths: number; crashes: number; damage: number; /** On ships, the bomber or ground targets. */ objective: number; minutes: number; wins: number; played: number }
interface Result { test?: Job['test']; mode: GameMode; map: MapId; score: [number, number]; seconds: number; /** How often scorestreaks brought CCAs, drones and a B-21. */ support: Record<Support, number>; /** Missile sites that changed hands, missiles they fired, and those that hit. */ sites: [number, number, number]; jets: Partial<Record<JetId, Tally>> }
const empty = (): Tally => ({ lives: 0, kills: 0, deaths: 0, crashes: 0, damage: 0, objective: 0, minutes: 0, wins: 0, played: 0 });
const terrains = new Map<MapId, Terrain>();

function play({ mode, map, sky, seed, skill, without, test }: Job): Result {
  let terrain = terrains.get(map); if (!terrain) terrains.set(map, (terrain = new Terrain(map)));
  const w = new World(terrain, 5, seed, false, mode, sky, { aces: 0, skill, noHelicopters: without.helicopters, noSites: without.sites, ...(without.drones && { streaks: false }), ...(without.radarPlanes && { radarPlanes: false }) }), jets: Result['jets'] = {}, of = (t: JetId) => (jets[t] ??= empty());
  let score: [number, number] = [0, 0]; const support: Record<Support, number> = { ccas: 0, swarm: 0, strike: 0 }, sites: Result['sites'] = [0, 0, 0];
  if (test) for (const j of w.jets.values()) if (isCrewed(j.type) && (j.team === test.team || test.arms)) w.setJet(j.id, test.jet, j.team === test.team && test.arms ? preset(test.jet, test.arms) : isStriker(w, j) ? defaultLoadout(test.jet, mode) : preset(test.jet, 'air'));
  while (w.phase === 'live' && w.time < 1500) {
    w.step(); score = [...w.score];
    for (const e of w.takeEvents()) {
      if (e.t === 'ccas') support.ccas++; else if (e.t === 'called') support[e.what]++;
      if (e.t === 'site') sites[0]++; else if (e.t === 'siteLaunch') sites[1]++; else if (e.t === 'hit' && e.victim >= SHIP_ID && isSite(e.by)) sites[2]++;
      if (e.t === 'spawn') { const j = w.jets.get(e.id); if (j) of(j.type).lives++; }
      if (e.t === 'hit') { const by = w.jets.get(e.by); if (by) of(by.type)[e.victim >= SHIP_ID || e.victim === w.escort?.bomber ? 'objective' : 'damage'] += e.damage; }
      if (e.t === 'kill') { const v = w.jets.get(e.victim), k = w.jets.get(e.killer); if (v && e.victim !== w.escort?.bomber) { of(v.type).deaths++; if (!k) of(v.type).crashes++; } if (k) of(k.type).kills++; }
    }
  }
  const best = score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
  for (const t of [0, 1] as const) for (const j of w.jets.values()) if (j.team === t && !JETS[j.type].bomber) { const s = of(j.type); s.minutes += (w.tick * DT) / 60; s.played++; s.wins += best < 0 ? 0.5 : best === t ? 1 : 0; }
  return { test, mode, map, score, seconds: w.time, support, sites, jets };
}

if (!isMainThread) {
  parentPort!.on('message', (job: Job) => parentPort!.postMessage(play(job)));
} else {
  const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
  const modes = arg('mode', GAME_MODES.filter((m) => m !== 'race').join()).split(',') as GameMode[], maps = arg('map', MAP_IDS.join()).split(',') as MapId[], skies = arg('sky', SKY_IDS.join()).split(',') as SkyId[], count = Number(arg('matches', '24')), first = Number(arg('seed', '1'));
  const skill = Number(arg('skill', '0.6')), compare = arg('compare', ''), tests: (Omit<NonNullable<Job['test']>, 'team'> | undefined)[] = !compare ? [undefined] : (arg('jet', JET_IDS.join()).split(',') as JetId[]).filter((id) => !JETS[id].bomber).flatMap((jet) => (compare === 'jets' ? [{ jet }] : (Object.keys(PRESET_NAMES) as PresetId[]).map((arms) => ({ jet, arms }))));
  const jobs: Job[] = modes.flatMap((mode) => tests.flatMap((t) => Array.from({ length: count }, (_, i) => ({ test: t && { ...t, team: (i >> 3) % 2 as 0 | 1 }, mode, skill, without: { helicopters: process.argv.includes('--no-helicopters'), drones: process.argv.includes('--no-drones'), sites: process.argv.includes('--no-sites'), radarPlanes: process.argv.includes('--no-radar-planes') }, map: maps[i % maps.length], sky: skies[Math.floor(i / maps.length) % skies.length], seed: Math.imul(first * 1000 + i + 1, 2654435761) >>> 0 })))), done: Result[] = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData }), next = () => { const job = jobs.shift(); if (job) worker.postMessage(job); else { void worker.terminate(); resolve(); } };
    worker.on('message', (r: Result) => { done.push(r); next(); }); worker.on('error', reject); next();
  })));
  for (const mode of modes) {
    const all = done.filter((r) => r.mode === mode), blue = all.filter((r) => r.score[0] > r.score[1]).length, red = all.filter((r) => r.score[0] < r.score[1]).length, mean = (f: (r: Result) => number) => all.reduce((a, r) => a + f(r), 0) / all.length;
    console.log(`\n${mode}: ${all.length} matches, blue ${blue}, red ${red}, drawn ${all.length - blue - red}, ${(mean((r) => r.seconds) / 60).toFixed(1)} min, mean score ${mean((r) => r.score[0]).toFixed(0)} to ${mean((r) => r.score[1]).toFixed(0)}`);
    console.log(`  a match has ${(['ccas', 'swarm', 'strike'] as const).map((s) => `${mean((r) => r.support[s]).toFixed(1)} ${s}`).join(', ')}`);
    if (mode === 'carriers') console.log(`  missile sites: taken ${mean((r) => r.sites[0]).toFixed(1)} times, ${mean((r) => r.sites[1]).toFixed(1)} missiles, ${mean((r) => r.sites[2]).toFixed(1)} hits`);
    for (const map of maps) { const here = all.filter((r) => r.map === map); console.log(`  ${map}: blue ${here.filter((r) => r.score[0] > r.score[1]).length}, red ${here.filter((r) => r.score[0] < r.score[1]).length}`); }
    if (compare) {
      console.table(Object.fromEntries(tests.map((t) => {
        const own = all.filter((r) => r.test!.jet === t!.jet && r.test!.arms === t!.arms), lead = own.map((r) => r.score[r.test!.team] - r.score[1 - r.test!.team]), avg = lead.reduce((a, v) => a + v, 0) / lead.length;
        const off = Math.sqrt(lead.reduce((a, v) => a + (v - avg) ** 2, 0) / Math.max(1, lead.length - 1) / lead.length);
        return [`${t!.jet}${t!.arms ? ` ${t!.arms}` : ''}`, { matches: own.length, 'win %': Math.round((100 * lead.reduce((a, v) => a + (v > 0 ? 1 : v < 0 ? 0 : 0.5), 0)) / lead.length), 'mean lead': Number(avg.toFixed(1)), 'give or take': Number(off.toFixed(1)) }];
      }))); continue;
    }
    console.table(Object.fromEntries([...JET_IDS, ...Object.values(HELI_TYPES)].filter((id) => all.some((r) => r.jets[id])).map((id) => {
      const s = all.reduce((a, r) => { const t = r.jets[id]; if (t) for (const k of Object.keys(a) as (keyof Tally)[]) a[k] += t[k]; return a; }, empty()), per = (v: number) => Number((v / Math.max(0.01, s.minutes)).toFixed(2));
      return [id, { seats: s.played, 'kills/min': per(s.kills), 'deaths/min': per(s.deaths), 'crashes/min': per(s.crashes), ratio: Number((s.kills / Math.max(1, s.deaths)).toFixed(2)), 'damage/min': per(s.damage), 'objective/min': per(s.objective), 'win %': Math.round((100 * s.wins) / Math.max(1, s.played)) }];
    })));
  }
}
