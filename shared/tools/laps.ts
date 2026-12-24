/**
 * Runs races between equally good bots and compares how fast each jet gets round each course. Use it to set `TRIM` in race.ts.
 *
 *   npm run laps -- [--course grand,narrows] [--races 12] [--skill 0.7]
 */
import { COURSES, COURSE_IDS, type CourseId, JET_IDS, type JetId, MATCH, Terrain, World, defaultLoadout } from '../src/index.ts';

const arg = (name: string, fallback: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const courses = arg('course', COURSE_IDS.join()).split(',') as CourseId[], races = Number(arg('races', '12')), skill = Number(arg('skill', '0.7'));
const table: Record<string, Record<string, string>> = Object.fromEntries(JET_IDS.map((t) => [t, {}])), off = Object.fromEntries(JET_IDS.map((t) => [t, [] as number[]])) as Record<JetId, number[]>; let crashes = 0, back = 0;
for (const course of courses) {
  const terrain = new Terrain(COURSES[course].map), times = Object.fromEntries(JET_IDS.map((t) => [t, [] as number[]])) as Record<JetId, number[]>;
  for (let seed = 1; seed <= races; seed++) {
    const w = new World(terrain, MATCH.teamSize, seed, false, 'race', 'day', { course, skill, aces: 0 });
    for (const j of w.jets.values()) { const type = JET_IDS[(j.id + seed) % JET_IDS.length]; w.setJet(j.id, type, defaultLoadout(type, 'race')); }
    while (w.phase === 'live') { w.step(); for (const e of w.takeEvents()) { if (e.t === 'kill') crashes++; if (e.t === 'back') back++; } }
    for (const r of w.race!.snapshot().racers) if (r.finish) times[w.jets.get(r.id)!.type].push(r.finish);
  }
  const mean = (l: number[]) => l.reduce((a, v) => a + v, 0) / l.length, all = mean(JET_IDS.map((t) => mean(times[t])));
  for (const t of JET_IDS) { const d = (mean(times[t]) / all - 1) * 100; off[t].push(d); table[t][course] = `${mean(times[t]).toFixed(1)} s (${d >= 0 ? '+' : ''}${d.toFixed(2)}%)`; }
}
for (const t of JET_IDS) table[t].overall = `${(off[t].reduce((a, v) => a + v, 0) / off[t].length).toFixed(2)}%`;
console.log(`Mean finishing time, and how it compares with the mean of all jets. ${crashes} crashes, ${back} put back.`); console.table(table);
