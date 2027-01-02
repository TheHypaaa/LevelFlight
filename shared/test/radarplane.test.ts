import { describe, expect, it } from 'vitest';
import { AWARDS, DT, type GameMode, HALF, JETS, type Jet, MAP_IDS, MODE, NO_TARGET, RADAR_PLANE, RADAR_PLANE_ID, SHIP_ID, Tally, TANKER_ID, Terrain, World, decodeSnapshot, dist, encodeSnapshot, len, linked, radarTrack, sub, tankerPose, v3 } from '../src/index.ts';

const terrain = new Terrain();
/** Two pilots far apart and nobody else but the radar planes. */
function pair(rules = {}) {
  const w = new World(terrain, 0, 3, false, 'dogfight', 'day', { radarPlanes: true, ...rules }), me = w.addPlayer('Me', 'falcon', 0), foe = w.addPlayer('Foe', 'falcon', 1); w.shipsFire = false;
  w.airborne(me, v3(-5000, 1500, -5000), 0, 200); w.airborne(foe, v3(3000, 1500, 5000), 0, 200); for (const j of [me, foe]) { j.flown = true; j.protectUntil = 0; } return { w, me, foe, ours: w.jets.get(RADAR_PLANE_ID)!, theirs: w.jets.get(RADAR_PLANE_ID + 1)! };
}
const down = (w: World, t: Jet, by: Jet) => { t.protectUntil = 0; w.damage(t, 9999, by.id, 'heat'); };
const run = (w: World, seconds: number) => { for (let i = 0; i < seconds / DT; i++) w.step(); };

describe('the radar plane', () => {
  it('flies for each team in the modes where jets hunt each other', () => {
    for (const [mode, n] of [['dogfight', 2], ['carriers', 2], ['ground', 2], ['escort', 0], ['race', 0]] as [GameMode, number][]) { const w = new World(terrain, 3, 5, false, mode); expect(w.radarPlanes.size, mode).toBe(n); expect([0, 1].map((t) => w.team(t as 0 | 1).length)).toEqual([3, 3]); }
    expect(new World(terrain, 0, 5, true).radarPlanes.size).toBe(0); expect(new World(terrain, 3, 5, false, 'dogfight', 'day', { mission: 'patrol' as never }).radarPlanes.size).toBe(0);
    expect(RADAR_PLANE_ID).toBeGreaterThan(TANKER_ID + 1); expect(RADAR_PLANE_ID + 1).toBeLessThan(SHIP_ID);
  });
  it.each(MAP_IDS)('stays over its own side, above every hill and away from the tanker: %s', (map) => {
    const land = new Terrain(map);
    for (const sky of ['day', 'storm'] as const) { const w = new World(land, 2, 5, false, 'ground', sky); for (const team of [0, 1] as const) {
      const t = radarTrack(w, team), loop = 2 * (t.leg + Math.PI * t.radius); let last = tankerPose(t, 0, RADAR_PLANE.speed); expect(Math.abs(last.pos.x)).toBeGreaterThan(Math.abs(t.middle.x)); // The far side first
      for (let m = 50; m <= loop; m += 50) { const p = tankerPose(t, m, RADAR_PLANE.speed); expect(Math.max(Math.abs(p.pos.x), Math.abs(p.pos.z))).toBeLessThan(HALF); expect(p.pos.x * (team ? 1 : -1)).toBeGreaterThan(1500); expect(p.pos.y - land.cover(p.pos.x, p.pos.z)).toBeGreaterThan(450); expect(len(sub(p.dir, last.dir))).toBeLessThan(0.05); last = p; }
      const tank = w.tankers.get(TANKER_ID + team)!; expect(t.middle.y - tank.track.middle.y).toBeGreaterThan(200); if (w.weather.deck) expect(t.middle.y).toBeGreaterThan(w.weather.deck[1]);
    } }
  });
  it('shows its team an enemy whom nobody else can find, until it is shot down', () => {
    const { w, me, foe, ours } = pair(); w.step(); expect(dist(me.flight.pos, foe.flight.pos)).toBeGreaterThan(11000); expect(w.seen(me, foe)).toBe(true);
    down(w, ours, foe); expect(ours.alive).toBe(false); expect(w.seen(me, foe)).toBe(false); expect(w.seen(foe, me)).toBe(true); // Theirs still flies
  });
  it('does not see through stealth from far away', () => { const { w, me, foe } = pair(); foe.spec = JETS.raptor; w.step(); expect(w.seen(me, foe)).toBe(false); });
  it('is known to everybody, and its team knows no more of stealth than before', () => { const { w, me, foe, ours, theirs } = pair(); expect(w.seen(me, theirs)).toBe(true); expect(w.seen(foe, ours)).toBe(true); expect(linked(w, me)).toEqual([me, ours]); });
  it('comes back after a while, on the far side', () => {
    const { w, foe, ours } = pair(); run(w, 30); down(w, ours, foe); run(w, JETS.sentry.respawn! - 2); foe.flight.pos = v3(3000, 1500, 5000); expect(ours.alive).toBe(false); run(w, 3); expect(ours.alive).toBe(true); expect(ours.health).toBe(JETS.sentry.health); expect(ours.flight.pos.x).toBeLessThan(-7000); expect(ours.flight.mode).toBe(MODE.air);
  });
  it('is worth more than a jet, to the team and to whoever gets it', () => {
    const { w, me, theirs } = pair(); w.step(); w.takeEvents(); const tally = new Tally(), roster = w.roster(); down(w, theirs, me); expect(w.score).toEqual([RADAR_PLANE.points, 0]);
    let n = 0; for (const e of w.takeEvents()) for (const a of tally.on(e, me.id, roster)) n += a.points; expect(n).toBe(AWARDS.radarPlane);
  });
  it('costs a team no points in carrier battle', () => { const w = new World(terrain, 3, 5, false, 'carriers'), t = w.jets.get(RADAR_PLANE_ID)!; w.step(); down(w, t, w.team(1)[0]); expect(w.score).toEqual([0, 0]); });
  it('travels over the network like any other aircraft', () => { const { w } = pair(); w.step(); const s = decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap; expect(s.jets.filter((j) => j.id >= RADAR_PLANE_ID).length).toBe(2); });
});

describe('the computer\'s pilots', () => {
  it('send one after the enemy\'s radar plane, and not before it has been up for a while', () => {
    const w = new World(terrain, 5, 11, false, 'dogfight', 'day', { streaks: false }); let early = 0, most = 0, hunted = 0;
    for (let i = 0; i < 120 / DT; i++) { w.step(); const n = [0, 1].map((t) => w.team(t as 0 | 1).filter((j) => j.bot!.target === RADAR_PLANE_ID + 1 - t).length); if (w.time < RADAR_PLANE.grace) early += n[0] + n[1]; most = Math.max(most, ...n); hunted += n[0] + n[1]; }
    expect(early).toBe(0); expect(hunted).toBeGreaterThan(0); expect(most).toBe(1);
  });
  it('go for whoever attacks their own', () => {
    const w = new World(terrain, 2, 4, false, 'dogfight', 'day', { noHelicopters: true, aces: 0 }), plane = w.jets.get(RADAR_PLANE_ID)!, [a, b] = w.team(1), guards = w.team(0); w.step();
    for (const [j, p] of [[a, v3(-3200, 2500, 0)], [b, v3(-3200, 2500, 1500)], ...guards.map((g, i) => [g, v3(-4600, 2300, 700 + i * 200)])] as [Jet, ReturnType<typeof v3>][]) { w.airborne(j, p, 0, 200); j.flown = true; j.bot!.departing = false; j.input.target = NO_TARGET; j.bot!.rethink = 99; }
    a.input.target = plane.id; a.bot!.target = plane.id; for (const g of guards) g.bot!.rethink = 0; w.step(); expect(guards.some((g) => g.bot!.target === a.id)).toBe(true);
  });
});
