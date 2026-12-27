import { describe, expect, it } from 'vitest';
import {
  AIRFIELDS, APPROACHES, CARRIERS, CARRIER_BATTLE, DT, ESCORT, type GameEvent, HALF, LAUNCH_POINTS, MAP_IDS, type MapId, MISSILES, MODE, ROUTE_COUNT, SHIPS, type Team, Terrain, World, add, aimPoint, bomberPath, decodeSnapshot, dist,
  encodeSnapshot, footing, glidePoint, lookRotation, norm, onShip, scale, shipHit, shipsIn, sub, targetPoint, useMap, v3,
} from '../src/index.ts';

const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>, reef = terrains.reef;
const quiet = () => { const w = new World(reef, 0, 3, false, 'carriers'); w.shipsFire = false; const me = w.addPlayer('Me', 'eagle', 0); w.takeEvents(); return { w, me }; };
const sink = (w: World, team: Team, by = 0) => w.damageShip(w.carrier(team), 1e6, by, 'radar', v3());
const run = (w: World, seconds: number): GameEvent[] => { const all: GameEvent[] = []; for (let i = 0; i < seconds / DT; i++) { w.step(); all.push(...w.takeEvents()); } return all; };

describe.each(MAP_IDS)('the %s map', (id) => {
  const t = terrains[id];
  it('has deep water under its ships and level ground under its runways', () => {
    useMap(id); expect(CARRIERS.map((c) => c.team)).toEqual([0, 1]); expect(CARRIERS[0].x).toBe(-CARRIERS[1].x);
    for (const s of SHIPS) for (const z of [-170, -80, 0, 80, 170]) { const p = onShip(s, v3(0, 0, z)); expect(t.height(p.x, p.z)).toBeLessThan(-12); }
    for (const a of AIRFIELDS) for (const k of [-700, 0, 700]) expect(t.height(a.x + k, a.z)).toBeCloseTo(a.elevation, 1);
  });
  it('keeps every launch point on a deck or runway, and every way in to land clear', () => {
    useMap(id); for (const team of [0, 1] as Team[]) { expect(LAUNCH_POINTS[team].length).toBeGreaterThan(5); for (const p of LAUNCH_POINTS[team]) expect(footing(p.pos)?.team).toBe(team); }
    for (const a of APPROACHES) if (a.kind === 'carrier' || id === 'reef') for (let left = 100; left <= 2600; left += 50) { const p = glidePoint(a, left); if (Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF) expect(p.y - t.surface(p.x, p.z)).toBeGreaterThan(5); }
  });
  it('has bomber routes that stay inside it, clear of the ground, and pass over the target', () => {
    useMap(id); for (let r = 0; r < ROUTE_COUNT; r++) for (const team of [0, 1] as Team[]) {
      const p = bomberPath(r, team), goal = targetPoint(team); let near = Infinity;
      for (let m = 0; m < p.length + ESCORT.pause * ESCORT.speed; m += 30) { const { pos } = p.at(m); expect(Math.max(Math.abs(pos.x), Math.abs(pos.z))).toBeLessThan(HALF); expect(pos.y - t.surface(pos.x, pos.z)).toBeGreaterThan(200); near = Math.min(near, Math.hypot(pos.x - goal.x, pos.z - goal.z)); }
      expect(near).toBeLessThan(40);
    }
  });
});

describe('matches on different maps side by side', () => {
  it('each keep to their own map', () => {
    const a = new World(terrains.isles, 5, 4), b = new World(reef, 5, 4, false, 'carriers'), alone = new World(terrains.isles, 5, 4);
    for (let i = 0; i < 900; i++) { a.step(); b.step(); } for (let i = 0; i < 900; i++) alone.step();
    expect(a.snapshot()).toEqual(alone.snapshot()); useMap('reef'); expect(b.carrier(0).x).toBe(CARRIERS[0].x); useMap('isles'); expect(a.carrier(0).x).toBe(CARRIERS[0].x); expect(a.carrier(0).x).not.toBe(b.carrier(0).x);
  });
});

describe('hitting a ship', () => {
  it('finds the hull from the side and from above, and misses past the bow', () => {
    useMap('reef'); const s = SHIPS[0], at = (x: number, y: number, z: number) => onShip(s, v3(x, y, z));
    expect(shipHit(s, at(300, 10, 0), at(-300, 10, 0))).toBeTruthy(); expect(shipHit(s, at(0, 200, 50), at(0, -20, 50))!.y).toBeCloseTo(20, 3);
    expect(shipHit(s, at(300, 10, 260), at(-300, 10, 260))).toBeNull(); expect(shipHit(s, at(300, 90, 0), at(-300, 90, 0))).toBeNull();
    expect(shipHit(s, aimPoint(s, at(2000, 300, 90)), at(0, 300, 90))).toBeTruthy();
  });
  it('locks on to a carrier, and a radar missile takes off its share', () => {
    const { w, me } = quiet(), s = w.carrier(1), from = add(aimPoint(s, v3(0, 300, 0)), scale(norm(v3(-s.x, 0, -s.z)), 3500)); from.y = 350;
    Object.assign(me.flight, { pos: from, mode: MODE.air, gear: 0, engine: 1 }); const dir = norm(sub(aimPoint(s, from), from)); me.flight.rot = lookRotation(dir); me.flight.vel = scale(dir, 220); me.input.throttle = 0.8; me.input.weapon = 1; me.input.target = s.id;
    const e: GameEvent[] = []; for (let i = 0; i < 9 / DT && s.health === s.max; i++) { me.input.missile = me.lock >= 1 && i % 2 === 0 && !w.missiles.length; me.flight.pos.y = Math.max(me.flight.pos.y, 200); w.step(); e.push(...w.takeEvents()); }
    expect(e.some((x) => x.t === 'launch' && x.target === s.id)).toBe(true); expect(s.max - s.health).toBe(MISSILES[1].shipDamage); expect(w.score).toEqual([Math.floor((100 * MISSILES[1].shipDamage) / s.max), 0]);
  });
  it('does nothing in other modes, or to your own ships', () => {
    const w = new World(reef, 0, 3), s = w.carrier(1); w.damageShip(s, 500, 0, 'gun', v3()); expect(s.health).toBe(s.max); expect(w.mark(s.id, v3())).toBeNull(); expect(w.snapshot().ships).toBeUndefined();
  });
});

describe('carrier battle', () => {
  it('ends soon after a carrier goes down, and starts afresh', () => {
    const { w } = quiet(); w.damageShip(w.carrier(0), w.carrier(0).max / 2, 9, 'heat', v3()); expect(w.score).toEqual([0, 50]);
    sink(w, 1); expect(w.score).toEqual([100, 50]); expect(w.phase).toBe('live'); expect(w.takeEvents().some((e) => e.t === 'sunk')).toBe(true);
    sink(w, 0); expect(w.carrier(0).sunkAt).toBeNull(); // Too late to make it a draw
    run(w, CARRIER_BATTLE.linger + 0.1); expect(w.phase).toBe('ended'); expect(w.score).toEqual([100, 50]);
    run(w, 14.1); expect(w.phase).toBe('live'); expect(w.score).toEqual([0, 0]); expect(w.ships.every((s) => s.health === s.max && s.sunkAt === null)).toBe(true); expect(w.timeLeft).toBeGreaterThan(CARRIER_BATTLE.length - 1);
  });
  it('goes on without a destroyer, and takes the jets on deck down with a carrier', () => {
    const { w, me } = quiet(); for (let i = 0; i < 40 && me.flight.mode !== MODE.catapult; i++) w.spawn(me); expect(me.flight.mode).toBe(MODE.catapult);
    const d = w.ships.find((s) => s.kind === 'destroyer' && s.team === 0)!; w.damageShip(d, 1e6, 9, 'radar', v3()); expect(d.sunkAt).not.toBeNull(); expect(w.score).toEqual([0, 0]); expect(w.timeLeft).toBeGreaterThan(400);
    sink(w, 0, 9); w.step(); expect(me.alive).toBe(false); for (let i = 0; i < 20; i++) { w.spawn(me); expect(me.flight.mode).toBe(MODE.roll); }
  });
  it('gives no points for kills', () => { const { w, me } = quiet(), foe = w.addPlayer('Foe', 'falcon', 1); Object.assign(foe, { protectUntil: 0 }); w.damage(foe, 9999, me.id, 'gun'); expect(foe.alive).toBe(false); expect(me.kills).toBe(1); expect(w.score).toEqual([0, 0]); });
  it('survives the trip over the network', () => {
    const { w } = quiet(); w.damageShip(w.carrier(1), w.carrier(1).max / 4, 0, 'radar', v3()); sink(w, 0); run(w, 2); const got = shipsIn(decodeSnapshot(encodeSnapshot(w.snapshot(), null)).snap);
    expect(got.length).toBe(6); expect(got.find((s) => s.id === w.carrier(1).id)!.health).toBeCloseTo(0.75, 3); expect(got.find((s) => s.id === w.carrier(0).id)!.sunkFor).toBeCloseTo(2, 1); expect(dist(v3(got[0].x), v3(w.ships[0].x))).toBe(0);
  });
  // Averages of three matches: a single one can end just about anywhere, and differs between versions of Node, whose sines and cosines do not agree in the last digit.
  it.each(MAP_IDS)('bots on the %s map wear both carriers down and do not fly into things', (id) => {
    const seeds = [42, 43, 44], sum = { least: 0, most: 0, lost: 0, crashed: 0 };
    for (const seed of seeds) {
      const w = new World(terrains[id], 5, seed, false, 'carriers');
      for (let i = 0; i < 520 / DT && w.phase === 'live'; i++) { w.step(); for (const e of w.takeEvents()) if (e.t === 'kill') { sum.lost++; if (e.weapon === 'ground') sum.crashed++; } }
      expect(w.phase).toBe('ended'); sum.least += Math.min(...w.score); sum.most += Math.max(...w.score);
    }
    const n = seeds.length; expect(sum.least / n).toBeGreaterThan(10); expect(sum.most / n).toBeGreaterThan(60); expect(sum.crashed / n).toBeLessThan(9); expect(sum.lost / n).toBeGreaterThan(4);
  });
});
