import { describe, expect, it } from 'vitest';
import {
  BOMB, DT, GAME_MODES, GROUND_ATTACK, GROUND_BASES, GROUND_SITES, type GameEvent, type GroundTarget, MAP_IDS, type MapId, MODE, type SiteKind, TARGET_SIZE, type Team, Terrain, World, blastSites, damageSite, decodeSnapshot, encodeSnapshot,
  fallPoint, preset, groundHit, groundIn, isGround, lookRotation, newFlightState, norm, radarUp, scale, siteCentre, useMap, v3,
} from '../src/index.ts';

const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>;
const quiet = () => { const w = new World(terrains.reef, 0, 3, false, 'ground'), me = w.addPlayer('Me', 'eagle', 0); w.takeEvents(); return { w, me }; };
const find = (w: World, team: Team, kind: SiteKind): GroundTarget => w.targets.find((s) => s.team === team && s.kind === kind)!;
const raze = (w: World, s: GroundTarget, by = 0) => damageSite(w, s, 1e6, by, 'bomb', siteCentre(s), 'bomb');
const run = (w: World, seconds: number): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { w.step(); all.push(...w.takeEvents()); } return all; };

describe.each(MAP_IDS)('the bases on the %s map', (id) => {
  it('stand on level, dry ground, the same for both teams', () => {
    useMap(id); const t = terrains[id]; expect(GROUND_BASES.length).toBe(6);
    for (const team of [0, 1] as Team[]) expect(GROUND_SITES.filter((s) => s.team === team).reduce((n, s) => n + GROUND_ATTACK.targets[s.kind].points, 0)).toBe(100);
    for (const s of GROUND_SITES) { const k = TARGET_SIZE[s.kind], r = Math.hypot(k.w, k.l) / 2; expect(s.pos.y).toBeGreaterThan(3); for (const [x, z] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) expect(Math.abs(t.height(s.pos.x + x, s.pos.z + z) - s.pos.y)).toBeLessThan(0.5); }
    const half = GROUND_SITES.length / 2; for (let i = 0; i < half; i++) { const a = GROUND_SITES[i], b = GROUND_SITES[i + half]; expect(b.kind).toBe(a.kind); expect(b.pos.x).toBeCloseTo(-a.pos.x, 1); expect(b.pos.z).toBeCloseTo(-a.pos.z, 1); }
  });
});

describe('hitting a ground target', () => {
  it('finds it from above and the side, and misses past it', () => {
    const { w } = quiet(), s = find(w, 1, 'bunker'), all = () => true, at = (x: number, y: number) => v3(s.pos.x + x, s.pos.y + y, s.pos.z);
    expect(groundHit(w.targets, at(0, 60), at(0, -5), 0, all)?.site).toBe(s); expect(groundHit(w.targets, at(60, 5), at(-60, 5), 0, all)?.site).toBe(s); expect(groundHit(w.targets, at(60, 40), at(-60, 40), 0, all)).toBeNull();
  });
  it('lets armour stop what is too light for it', () => {
    const { w } = quiet(), s = find(w, 1, 'bunker'); damageSite(w, s, 100, 0, 'gun', s.pos, 'gun'); expect(s.health).toBe(s.max); damageSite(w, s, 100, 0, 'agm', s.pos, 'missile'); expect(s.max - s.health).toBe(50); damageSite(w, s, 100, 0, 'bomb', s.pos, 'bomb'); expect(s.max - s.health).toBe(150);
  });
  it('spreads a blast to what stands near, but never to the team that dropped it', () => {
    const { w } = quiet(), s = find(w, 1, 'truck'), other = w.targets.find((o) => o.kind === 'truck' && o.base === s.base && o !== s)!, before = other.health; blastSites(w, siteCentre(s), 40, 50, 0, 'bomb', 0, 'bomb'); expect(s.health).toBeLessThan(s.max); expect(other.health).toBeLessThan(before);
    const own = find(w, 0, 'truck'); blastSites(w, siteCentre(own), 40, 50, 0, 'bomb', 0, 'bomb'); expect(own.health).toBe(own.max);
  });
  it('sets off the fuel tanks next to one that burns', () => { const { w } = quiet(); raze(w, find(w, 1, 'fuel')); expect(w.targets.filter((s) => s.team === 1 && s.kind === 'fuel' && s.health < s.max).length).toBeGreaterThan(1); });
  it('a bomb dropped over a bunker hurts it', () => {
    const { w, me } = quiet(), s = find(w, 1, 'bunker'); w.setJet(me.id, 'eagle', ['bomb', 'bomb', 'bomb', 'bomb']); w.spawn(me); expect(me.ammo[BOMB]).toBeGreaterThan(0); for (const o of w.targets) if (o.kind === 'sam' || o.kind === 'flak') o.health = 0;
    const c = siteCentre(s), from = v3(c.x - 1500, c.y + 900, c.z), dir = norm(v3(1, 0, 0)); me.flight = newFlightState(); Object.assign(me.flight, { pos: from, mode: MODE.air, gear: 0, engine: 1, rot: lookRotation(dir), vel: scale(dir, 220) }); me.flown = true; me.protectUntil = 0; me.input.throttle = 0.8; me.input.weapon = BOMB; me.input.target = s.id;
    const e: GameEvent[] = []; for (let i = 0; i < 16 / DT && s.health === s.max; i++) { me.input.missile = me.lock >= 1 && i % 2 === 0 && !w.missiles.length; me.flight.pos.y = c.y + 900; me.flight.vel.y = 0; w.step(); e.push(...w.takeEvents()); }
    expect(e.some((x) => x.t === 'launch')).toBe(true); expect(s.health).toBeLessThan(s.max);
  });
  it.each(MAP_IDS.flatMap((m) => (['falcon', 'eagle', 'flanker', 'raptor', 'felon', 'lightning', 'widow', 'shenyang', 'hornet', 'harrier', 'typhoon', 'rafale', 'rafalec', 'gripen', 'b21'] as const).map((j) => [m, j] as const)))('a bomb needs no lock and lands where the sight says, on %s from the %s', (map, jet) => {
    const w = new World(terrains[map], 0, 3, false, 'ground'), me = w.addPlayer('Me', jet, 0, preset(jet, 'ground')), s = find(w, 1, 'bunker'), c = siteCentre(s); me.flown = true; for (const o of w.targets) if (o !== s) o.health = 0;
    // Come in from a side where nothing stands in the way.
    const ways = Array.from({ length: 24 }, (_, i) => v3(Math.sin(i * 0.262), 0, Math.cos(i * 0.262))), way = ways.find((d) => Array.from({ length: 36 }, (_, i) => w.terrain.cover(c.x - d.x * i * 100, c.z - d.z * i * 100)).every((y, i) => y < c.y + 10 + i * 3))!; expect(way).toBeDefined();
    const place = (x: number, height: number, sink: number) => { const vel = v3(way.x * 230, -sink, way.z * 230); Object.assign(me.flight, { pos: v3(c.x - way.x * x, c.y + height, c.z - way.z * x), mode: MODE.air, gear: 0, engine: 1, rot: lookRotation(norm(vel)), vel }); return fallPoint(w.terrain, me.flight.pos, vel)!; };
    /** Let one go `x` metres before the target. Where it was said to land, and where it went off. */
    const drop = (x: number, height: number, sink: number) => {
      s.health = s.max; me.ammo[BOMB] = 2; me.missileCooldown = 0; me.lock = 0; Object.assign(me.input, { weapon: BOMB, target: 255, missile: false }); place(x, height, sink); w.step(); const said = place(x, height, sink); me.input.missile = true; w.step(); expect(me.ammo[BOMB]).toBe(1); me.input.missile = false; w.takeEvents();
      for (let i = 0; i < 25 / DT; i++) { place(0, 2500, 0); w.step(); const b = w.takeEvents().find((e) => e.t === 'boom'); if (b?.t === 'boom') return { said, at: b.pos }; } throw new Error('It never landed');
    };
    for (const [height, sink] of [[160, 0], [500, 0], [600, 60]]) {
      let x = 100; while (Math.hypot(c.x - place(x, height, sink).x, c.z - place(x, height, sink).z) > 25) x += 10; // Fly on until the ring is on the target
      drop(x, height, sink); expect(s.health).toBeLessThan(s.max); const early = drop(x + 400, height, sink); expect(Math.hypot(early.at.x - early.said.x, early.at.z - early.said.z)).toBeLessThan(40); expect(s.health).toBe(s.max);
    }
  });
  it('does nothing in the other modes', () => {
    for (const mode of GAME_MODES) if (mode !== 'ground') { const w = new World(terrains.reef, 0, 3, false, mode), s = w.targets[0]; if (s) { raze(w, s); expect(s.health).toBe(s.max); } expect(w.snapshot().ground).toBeUndefined(); expect(w.mark(210, v3())).toBeNull(); }
  });
});

describe('ground attack', () => {
  it('scores the points of what was destroyed, and credits the pilot', () => {
    const { w, me } = quiet(), s = find(w, 1, 'radar'); expect(radarUp(w, 1)).toBe(true); raze(w, s, me.id); raze(w, s, me.id); expect(w.score).toEqual([GROUND_ATTACK.targets.radar.points, 0]); expect(radarUp(w, 1)).toBe(false); expect(radarUp(w, 0)).toBe(true); expect(w.roster().find((r) => r.id === me.id)!.razed).toBe(1);
    expect(w.takeEvents().filter((e) => e.t === 'razed')).toEqual([{ t: 'razed', id: s.id, by: me.id }]);
  });
  it('ends soon after the last target, and starts afresh', () => {
    const { w } = quiet(); for (const s of w.targets) if (s.team === 1) raze(w, s); expect(w.score).toEqual([100, 0]); raze(w, find(w, 0, 'radar')); expect(w.score).toEqual([100, 0]); // Too late
    run(w, GROUND_ATTACK.linger + 0.1); expect(w.phase).toBe('ended'); run(w, 14.1); expect(w.phase).toBe('live'); expect(w.score).toEqual([0, 0]); expect(w.targets.every((s) => s.health === s.max)).toBe(true); expect(w.timeLeft).toBeGreaterThan(GROUND_ATTACK.length - 1); expect(w.roster().every((r) => r.razed === 0)).toBe(true);
  });
  it('gives no points for kills', () => { const { w, me } = quiet(), foe = w.addPlayer('Foe', 'falcon', 1); foe.protectUntil = 0; w.damage(foe, 9999, me.id, 'gun'); expect(me.kills).toBe(1); expect(w.score).toEqual([0, 0]); });
  it('shoots at jets that come near an enemy base, and leaves its own alone', () => {
    const shots = (team: Team) => { const { w, me } = quiet(), s = find(w, team, 'sam'), c = v3(s.pos.x, s.pos.y + 700, s.pos.z + 1300), e: GameEvent[] = []; for (let i = 0; i < 20 / DT; i++) { me.flight.pos = { ...c }; me.flight.mode = MODE.air; me.flight.vel = v3(0, 0, 200); me.flown = true; me.health = 100; me.protectUntil = 0; w.step(); e.push(...w.takeEvents()); } return e.filter((x) => (x.t === 'shipGun' || x.t === 'shipLaunch') && isGround(x.ship)).length; };
    expect(shots(1)).toBeGreaterThan(0); expect(shots(0)).toBe(0);
  });
  it('survives the trip over the network', () => {
    const { w } = quiet(), hurt = find(w, 1, 'bunker'), gone = find(w, 0, 'truck'); hurt.health = hurt.max / 2; raze(w, gone, 9); const got = groundIn(decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap);
    expect(got.length).toBe(w.targets.length); expect(got.find((s) => s.id === hurt.id)!.health).toBeCloseTo(0.5, 2); expect(got.find((s) => s.id === gone.id)!.health).toBe(0);
  });
  it.each(MAP_IDS)('bots on the %s map level the bases and do not fly into things', (id) => {
    // One match swings a lot, so these are means over three.
    const seeds = [41, 42, 43]; let crashed = 0, razed = 0, least = 0, most = 0;
    for (const seed of seeds) {
      const w = new World(terrains[id], 5, seed, false, 'ground'); for (let i = 0; i < 520 / DT && w.phase === 'live'; i++) { w.step(); for (const e of w.takeEvents()) { if (e.t === 'kill' && e.weapon === 'ground') crashed++; if (e.t === 'razed') razed++; } }
      expect(w.phase).toBe('ended'); least += Math.min(...w.score); most += Math.max(...w.score);
    }
    const n = seeds.length; expect(least / n).toBeGreaterThan(10); expect(most / n).toBeGreaterThan(60); expect(razed / n).toBeGreaterThan(12); expect(crashed / n).toBeLessThan(12);
  });
});
