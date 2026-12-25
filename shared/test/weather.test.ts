import { describe, expect, it } from 'vitest';
import { CARRIERS, DT, HIDDEN, MAP_IDS, type MapId, MODE, SKIES, SKY_IDS, Terrain, Weather, World, add, dist, forward, newFlightState, qAxis, scale, useMap, v3 } from '../src/index.ts';

const terrains = Object.fromEntries(MAP_IDS.map((id) => [id, new Terrain(id)])) as Record<MapId, Terrain>;
const all = MAP_IDS.flatMap((m) => SKY_IDS.map((s) => [m, s] as const));

describe('clouds', () => {
  it.each(all)('on %s, %s: the same for everyone, mirrored, off the ground and away from carriers', (m, s) => {
    const a = new Weather(terrains[m], s), b = new Weather(terrains[m], s); expect(a.clouds).toEqual(b.clouds); expect(a.clouds.length).toBe(SKIES[s].pairs * 2); useMap(m);
    for (const c of a.clouds) for (const o of c.blobs) {
      expect(a.density(v3(-o.x, o.y, -o.z))).toBeCloseTo(a.density(o), 6); expect(o.y - o.r).toBeGreaterThan(terrains[m].surface(o.x, o.z));
      for (const k of CARRIERS) expect(dist(v3(k.x, 0, k.z), v3(o.x, 0, o.z)) - o.r).toBeGreaterThan(1200);
    }
  });
  it('let nothing see through their middle, and do not matter beside them', () => {
    const w = new Weather(terrains.isles, 'day'), c = w.clouds[0]; expect(w.density(c.blobs[0])).toBe(1);
    expect(w.clear(v3(c.x - 1500, c.y, c.z), v3(c.x + 1500, c.y, c.z))).toBeLessThan(HIDDEN); expect(w.clear(v3(c.x - 1500, 3500, c.z), v3(c.x + 1500, 3500, c.z))).toBe(1);
  });
  it('close the sky in a storm', () => {
    const w = new Weather(terrains.isles, 'storm'), at = v3(0, 3000, 0); expect(w.clear(at, v3(100, 1900, 0))).toBe(0); expect(w.clear(at, v3(3000, 3000, 0))).toBe(1); expect(w.density(v3(0, 2350, 0))).toBe(1);
  });
});

/** A jet with an enemy 1900 m ahead, held in place on two sides of a cloud. */
function apart(sky: 'day' | null, weapon: 0 | 1) {
  const w = new World(terrains.isles, 0, 5, false, 'dogfight', 'day'); if (!sky) Object.assign(w, { weather: new Weather(null) });
  const c = new Weather(terrains.isles, 'day').clouds[0], me = w.addPlayer('Me', 'falcon', 0), foe = w.addPlayer('Foe', 'eagle', 1);
  const hold = () => { for (const [j, x] of [[me, -950], [foe, 950]] as const) { const f = newFlightState(); f.pos = v3(c.x + x, c.y, c.z); f.rot = qAxis(v3(0, 1, 0), Math.PI / 2); f.vel = scale(forward(f.rot), 220); f.mode = MODE.air; j.flight = f; j.protectUntil = 0; } };
  me.input.weapon = weapon; me.input.target = foe.id; return { w, me, foe, hold, c };
}
describe('hiding in a cloud', () => {
  it.each([['day', 0, 0], [null, 0, 1], ['day', 1, 1]] as const)('sky %s, weapon %i: lock reaches %i', (sky, weapon, lock) => {
    const { w, me, hold } = apart(sky, weapon); for (let i = 0; i < 4 / DT; i++) { hold(); w.step(); } expect(me.lock).toBe(lock);
  });
  it.each([['day', 0, true], [null, 0, false], ['day', 1, false]] as const)('sky %s, missile %i: loses its target %s', (sky, type, lost) => {
    const { w, me, foe, hold, c } = apart(sky, type); hold();
    w.missiles.push({ id: 1, type, owner: me.id, team: 0, target: foe.id, pos: add(c, v3(-900, 0, 0)), dir: v3(1, 0, 0), speed: 400, age: 0.3, decoy: null, lastSalvo: 0, lost: false, blind: 0 });
    for (let i = 0; i < 1 / DT; i++) { hold(); w.step(); } expect(w.missiles[0].lost).toBe(lost);
  });
  it('is never needed in lessons', () => { expect(new World(terrains.isles, 0, 1, true).weather.clouds).toHaveLength(0); });
});
