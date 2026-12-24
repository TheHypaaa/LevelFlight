import { describe, expect, it } from 'vitest';
import {
  AIRFIELDS, APPROACHES, BRIDGES, CARRIERS, CLEARINGS, DT, ESCORT, type GameEvent, HALF, ICE, MAP_IDS, MODE, PLOT, ROUTE_COUNT, SHIPS, type Team, Terrain, World, bomberPath, fromStreets, glidePoint, lookRotation, roadHeight, targetPoint, useMap, v3,
} from '../src/index.ts';

const city = new Terrain('city'), sky = city.skyline!, towers = sky.blocks.filter((b) => b.kind !== 'deck' && b.kind !== 'pylon');
const quiet = () => { const w = new World(city, 0, 3), me = w.addPlayer('Me', 'falcon', 0); w.takeEvents(); return { w, me }; };
/** Puts the jet in the air somewhere, flying level along +x or another way. */
const fly = (w: World, me: ReturnType<typeof quiet>['me'], x: number, y: number, z: number, to = v3(1, 0, 0), speed = 200) => { Object.assign(me.flight, { pos: v3(x, y, z), rot: lookRotation(to), vel: v3(to.x * speed, 0, to.z * speed), mode: MODE.air, gear: 0, engine: 1 }); me.flown = true; me.protectUntil = 0; me.input.throttle = 0.7; };

/** Whether the land turned half a circle is the same land. */
const even = (t: Terrain) => { let worst = 0; for (let x = -7900; x < 7900; x += 130) for (let z = -7900; z < 7900; z += 130) { const a = t.height(x, z), b = t.height(-x, -z); if (Math.max(a, b) > 0) worst = Math.max(worst, Math.abs(a - b)); } expect(worst).toBeLessThan(0.01); };

describe.each(MAP_IDS)('bomber routes on the %s map', (id) => {
  const t = new Terrain(id);
  it('stay inside the map, clear of hills and buildings, and pass over the target', () => {
    useMap(id); for (let r = 0; r < ROUTE_COUNT; r++) for (const team of [0, 1] as Team[]) {
      const p = bomberPath(r, team), goal = targetPoint(team); let near = Infinity;
      for (let m = 0; m < p.length + ESCORT.pause * ESCORT.speed; m += 30) { const { pos } = p.at(m); expect(Math.max(Math.abs(pos.x), Math.abs(pos.z))).toBeLessThan(HALF); expect(pos.y - t.cover(pos.x, pos.z)).toBeGreaterThan(200); near = Math.min(near, Math.hypot(pos.x - goal.x, pos.z - goal.z)); }
      expect(near).toBeLessThan(40);
    }
  });
});

describe('Harbour City', () => {
  it('is the same for both teams', () => {
    even(city);
    expect(towers.length).toBeGreaterThan(2000); expect(sky.plan.filter((p) => p === PLOT.centre).length).toBeGreaterThan(60);
    const at = new Set(towers.map((b) => `${Math.round(b.x)},${Math.round(b.z)},${Math.round(b.w)}`)); for (const b of towers) expect(at.has(`${Math.round(-b.x) || 0},${Math.round(-b.z) || 0},${Math.round(b.w)}`)).toBe(true);
  });
  it('keeps buildings off the water, the bases and the ways in to land', () => {
    useMap('city');
    for (const b of towers) {
      expect(city.height(b.x, b.z)).toBeGreaterThan(3); expect(b.top - b.base).toBeGreaterThan(3); const r = Math.hypot(b.w, b.l) / 2;
      for (const a of AIRFIELDS) expect(Math.abs(b.x - a.x) > 1000 || Math.abs(b.z - a.z) > 450).toBe(true); for (const c of CLEARINGS.city) expect(Math.hypot(b.x - c.x, b.z - c.z)).toBeGreaterThan(150 + r); for (const s of [...CARRIERS, ...SHIPS]) expect(Math.hypot(b.x - s.x, b.z - s.z)).toBeGreaterThan(800);
    }
    for (const a of APPROACHES) for (let left = 0; left < 4500; left += 60) { const p = glidePoint(a, left); if (Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF) expect(sky.hits(p, 20), `${a.kind} ${left}`).toBe(false); }
  });
  it('has roofs where the buildings are, and water under the bridges', () => {
    for (const b of towers) { expect(sky.roof(b.x, b.z)).toBeGreaterThanOrEqual(b.top); expect(city.cover(b.x, b.z)).toBeGreaterThanOrEqual(b.top - 0.01); expect(sky.hits(v3(b.x, b.top - 1, b.z))).toBe(true); }
    for (const b of BRIDGES) { const [x, z] = fromStreets(b.u, b.v), y = roadHeight(b, 0); expect(city.height(x, z)).toBeLessThan(-10); expect(city.surface(x, z)).toBe(0); expect(sky.hits(v3(x, y, z))).toBe(true); expect(sky.hits(v3(x, y - 25, z), 5)).toBe(false); expect(city.cover(x, z)).toBeGreaterThan(y); }
  });
  it('hides what is behind a tower, but not what is above it or beside it', () => {
    const b = [...towers].sort((p, q) => q.top - p.top)[0], y = b.top - 20; expect(b.top).toBeGreaterThan(200);
    expect(city.clear(b.x - 900, y, b.z, b.x + 900, y, b.z)).toBe(false); expect(city.clear(b.x, y, b.z - 900, b.x, y, b.z + 900)).toBe(false); expect(city.clear(b.x - 900, b.top + 5, b.z, b.x + 900, b.top + 5, b.z)).toBe(true); expect(city.clear(b.x, b.top + 300, b.z, b.x + 60, b.top + 5, b.z)).toBe(true);
    const [x, z] = fromStreets(BRIDGES[0].u, 0), [px, pz] = fromStreets(BRIDGES[0].u, 500), [qx, qz] = fromStreets(BRIDGES[0].u, -500); expect(city.clear(px, 25, pz, qx, 25, qz)).toBe(true); expect(city.clear(px, 220, pz, qx, -90, qz)).toBe(false);
  });
  it('lets a jet pass under a bridge and wrecks it on the road', () => {
    const [x, z] = fromStreets(BRIDGES[0].u, -300), [ax, az] = fromStreets(0, 1), way = v3(ax, 0, az);
    for (const [y, ok] of [[28, true], [64, false]] as const) { const { w, me } = quiet(); fly(w, me, x, y, z, way); for (let i = 0; i < 2.4 / DT && me.alive; i++) { me.flight.pos.y = y; me.flight.vel.y = 0; w.step(); } expect(me.alive, `at ${y} m`).toBe(ok); }
  });
  it('stops bullets and missiles at a wall', () => {
    const b = [...towers].sort((p, q) => q.top - p.top)[0], { w, me } = quiet(), foe = w.addPlayer('Foe', 'eagle', 1); fly(w, me, b.x - 700, b.top - 30, b.z); fly(w, foe, b.x + 200, b.top - 30, b.z); me.input.gun = true; const e: GameEvent[] = [];
    for (let i = 0; i < 1 / DT; i++) { fly(w, me, b.x - 700, b.top - 30, b.z); fly(w, foe, b.x + 200, b.top - 30, b.z); w.step(); e.push(...w.takeEvents()); } expect(e.some((x) => x.t === 'hit')).toBe(false);
  });
  it('does not let bots fly into it', () => {
    const w = new World(city, 5, 11); let crashed = 0; for (let i = 0; i < 240 / DT; i++) { w.step(); for (const e of w.takeEvents()) if (e.t === 'kill' && e.weapon === 'ground') crashed++; } expect(crashed).toBeLessThan(4);
  });
});

describe('Frozen Fjords', () => {
  it('is the same for both teams', () => even(new Terrain('fjords')));
  it('has ice to look at, open water to fly over and peaks below the clouds of a storm', () => {
    const t = new Terrain('fjords'), h = [...t.heights]; expect(t.skyline).toBeNull(); expect(h.filter((y) => Math.abs(y - ICE) < 1e-4).length).toBeGreaterThan(5000); expect(h.reduce((a, b) => Math.max(a, b))).toBeLessThan(2050); expect(h.reduce((a, b) => Math.max(a, b))).toBeGreaterThan(1500);
    for (let k = 0; k <= 1; k += 0.05) expect(t.surface(-900 * (1 - k), -550 * (1 - k))).toBe(0);
  });
});
