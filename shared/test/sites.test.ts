import { describe, expect, it } from 'vitest';
import {
  BALLISTIC, DT, type GameEvent, type Jet, type JetId, MAP_IDS, MODE, NO_TARGET, SITE, SITE_BOXES, SITE_PADS, SITE_PLACES, SITE_POSTS, type Team, Terrain, World, decodeSnapshot, encodeSnapshot, fromSite, handling, inSite, isTransport, neutralPlayerInput, qAxis, siteTarget, soldiersIn, standsAt, useMap, v3,
} from '../src/index.ts';

const terrain = new Terrain('isles');
/** A carrier battle with nobody else in it. */
function match(team: Team = 0, type: JetId = 'apache'): { w: World; j: Jet } { const w = new World(terrain, 0, 3, false, 'carriers', 'day', { streaks: false, tankers: false, fuel: false }); w.shipsFire = false; return { w, j: w.addPlayer('Peter', type, team) }; }
/** Puts an aircraft down on a pad of a site, standing on its wheels. */
function park(w: World, j: Jet, site = 0, pad = 0): void {
  const p = fromSite(w.sites[site].place, SITE_PADS[pad].x, SITE_PADS[pad].z, j.rotor ? handling(j.type).stand : standsAt(j.spec));
  w.airborne(j, p, 0, 0); Object.assign(j.flight, { mode: MODE.roll, gear: 1, engine: 0.4, vtol: j.spec.tiltrotor ? 1 : 0 }); j.flown = true; j.input = { ...neutralPlayerInput(), throttle: 0.5, gear: true, hover: !!j.spec.hovers };
}
function run(w: World, seconds: number, each?: () => void): GameEvent[] { const out: GameEvent[] = []; for (let t = 0; t < seconds; t += DT) { each?.(); w.step(); out.push(...w.takeEvents()); } return out; }

describe('the places', () => {
  it('has two on every map for battles, level, above the water and fair to both teams', () => {
    for (const map of MAP_IDS.filter((m) => m !== 'canyon')) {
      const t = new Terrain(map); useMap(map); expect(SITE_PLACES.length).toBe(2); const [a, b] = SITE_PLACES; expect(a.pos.x).toBeCloseTo(-b.pos.x); expect(a.pos.z).toBeCloseTo(-b.pos.z);
      for (const s of SITE_PLACES) for (let k = 0; k < 24; k++) for (const d of [0, 40, 75, 100]) expect(t.surface(s.pos.x + Math.sin(k) * d, s.pos.z + Math.cos(k) * d)).toBeCloseTo(s.pos.y, 0);
    }
  });
  it('keeps the pads and the sandbags clear of the launcher', () => {
    const { w } = match(); for (const p of [...SITE_PADS, ...SITE_POSTS]) expect(inSite(w, fromSite(w.sites[0].place, p.x, p.z, 1), 1)).toBe(false); expect(inSite(w, fromSite(w.sites[0].place, SITE_BOXES.launcher.x, SITE_BOXES.launcher.z, 2), 0)).toBe(true);
  });
  it('is part of carrier battle only, and not of lessons and missions', () => {
    expect(new World(terrain, 0).sites).toEqual([]); expect(new World(terrain, 0, 1, true, 'carriers').sites).toEqual([]); expect(new World(terrain, 0, 1, false, 'carriers', 'day', { noSites: true }).sites).toEqual([]); expect(match().w.sites.length).toBe(2);
  });
});

describe('taking a site', () => {
  it('belongs to whoever lands a helicopter there and holds out', () => {
    const { w, j } = match(); park(w, j); let out = run(w, SITE.take - 1); expect(w.sites[0].owner).toBe(null); expect(w.sites[0].by).toBe(0); expect(w.sites[0].progress).toBeGreaterThan(0.8);
    out = run(w, 2); expect(w.sites[0].owner).toBe(0); expect(out.find((e) => e.t === 'site')).toMatchObject({ site: 0, team: 0, by: [j.id] }); expect(w.sites[0].soldiers.length).toBe(SITE.guards);
  });
  it('does not count aircraft in the air, or jets that need a runway', () => {
    const { w, j } = match(); park(w, j); run(w, 6, () => { j.flight.mode = MODE.air; j.flight.pos.y = w.sites[0].place.pos.y + 20; j.flight.vel = v3(); }); expect(w.sites[0].progress).toBe(0);
    const o = match(0, 'eagle'); park(o.w, o.j); run(o.w, 6); expect(o.w.sites[0].progress).toBe(0);
  });
  it('stands still while both teams are there, and is forgotten once nobody is', () => {
    const { w, j } = match(); const foe = w.addPlayer('Anna', 'alligator', 1); park(w, j); run(w, 5); const so = w.sites[0].progress; park(w, foe, 0, 1); run(w, 4); expect(w.sites[0].progress).toBeCloseTo(so, 1);
    park(w, foe, 1); park(w, j, 1, 1); run(w, SITE.forget + 1); expect(w.sites[0].progress).toBe(0); expect(w.sites[0].by).toBe(null);
  });
});

describe('the launcher', () => {
  it('fires over the hills at the enemy carrier and hurts it', () => {
    for (const team of [0, 1] as Team[]) {
      const { w, j } = match(team); park(w, j, team); run(w, SITE.take + 1); const foe = w.carrier((1 - team) as Team); let top = 0;
      const out = run(w, SITE.first + 45, () => { for (const m of w.missiles) top = Math.max(top, m.pos.y); }); expect(out.some((e) => e.t === 'siteLaunch' && e.site === team && e.team === team)).toBe(true);
      expect(top).toBeGreaterThan(1500); expect(foe.max - foe.health).toBe(BALLISTIC.shipDamage); expect(w.score[team]).toBe(8); expect(w.carrier(team).health).toBe(w.carrier(team).max);
    }
  });
  it('waits while the others are taking it', () => {
    const { w, j } = match(); const foe = w.addPlayer('Anna', 'alligator', 1); park(w, j); run(w, SITE.take + 1); j.input.target = NO_TARGET; park(w, foe, 0, 1); foe.health = 1e6; const left = w.sites[0].reload; run(w, 5); expect(w.sites[0].reload).toBeCloseTo(left, 1);
  });
});

describe('soldiers', () => {
  it('jump out of an Osprey that has landed, and take the place sooner than an aircraft alone', () => {
    const { w, j } = match(0, 'osprey'); expect(j.troops).toBe(SITE.aboard); park(w, j); const out = run(w, 9); expect(out.filter((e) => e.t === 'troops').length).toBe(1); expect(j.troops).toBe(0); expect(w.sites[0].owner).toBe(0); expect(w.sites[0].soldiers.length).toBe(SITE.aboard);
    run(w, 12); for (const o of w.sites[0].soldiers) { expect(inSite(w, o.pos, 0)).toBe(false); expect(Math.hypot(o.pos.x - o.post.x, o.pos.z - o.post.z)).toBeLessThan(1); }
  });
  it('come aboard again at home', () => {
    const { w, j } = match(0, 'osprey'); j.input = { ...neutralPlayerInput(), throttle: 0.5, hover: true, gear: true }; run(w, 1); j.troops = 0; run(w, SITE.aboard * SITE.load + 1); expect(j.troops).toBe(SITE.aboard);
  });
  it('fight over a site that the others hold', () => {
    let won = 0; for (let seed = 0; seed < 12; seed++) {
      const w = new World(terrain, 0, seed + 1, false, 'carriers', 'day', { streaks: false, tankers: false, fuel: false }); w.shipsFire = false; const red = w.addPlayer('Anna', 'alligator', 1), blue = w.addPlayer('Peter', 'osprey', 0); park(w, red); run(w, SITE.take + 1); park(w, red, 1);
      park(w, blue); const out = run(w, 40); if (w.sites[0].owner === 0) won++; expect(out.some((e) => e.t === 'soldier')).toBe(true);
    } expect(won).toBeGreaterThanOrEqual(7); expect(won).toBeLessThanOrEqual(12);
  });
  it('shoot at enemy aircraft that come low, and wear down one that lands alone', () => {
    const { w, j } = match(); const foe = w.addPlayer('Anna', 'alligator', 1); park(w, foe); run(w, SITE.take + 12); park(w, foe, 1); park(w, j); const full = j.health; run(w, 12); expect(w.sites[0].owner).toBe(1); expect(full - j.health).toBeGreaterThan(full * 0.1); expect(full - j.health).toBeLessThan(full * 0.8);
  });
  it('can be aimed at and blown up', () => {
    const { w, j } = match(); const foe = w.addPlayer('Anna', 'alligator', 1); park(w, foe); run(w, SITE.take + 14); const id = siteTarget(0, 1), m = w.mark(id, v3())!; expect(m.kind).toBe('ground'); expect(m.team).toBe(1); expect(w.mark(siteTarget(0, 0), v3())).toBe(null); expect(soldiersIn(w.snapshot(), 0, v3()).map((o) => o.id)).toEqual([id]);
    const before = w.sites[0].soldiers.length, at = w.sites[0].soldiers[0].pos; w.airborne(j, v3(at.x, at.y + 300, at.z), 0, 0);
    w.missiles.push({ id: 9, type: 4, owner: j.id, team: 0, target: NO_TARGET, pos: v3(at.x, at.y + 20, at.z), dir: v3(0, -1, 0), speed: 200, age: 1, decoy: null, lastSalvo: 0, lost: true, blind: 0 });
    const out = run(w, 0.3); expect(out.some((e) => e.t === 'soldier' && e.team === 1 && e.by === j.id)).toBe(true); expect(w.sites[0].soldiers.filter((o) => o.down < 0).length).toBeLessThan(before); run(w, 7); expect(w.sites[0].soldiers.every((o) => o.down < 0)).toBe(true);
  });
});

it('lets an Osprey settle on level ground by itself', () => {
  const { w, j } = match(0, 'osprey'), p = fromSite(w.sites[0].place, -25, -24, 60); w.airborne(j, p, 0, 0); Object.assign(j.flight, { gear: 1, vtol: 1, engine: 0.6, rot: qAxis(v3(0, 1, 0), 1) }); j.input = { ...neutralPlayerInput(), throttle: 0.1, hover: true, gear: true };
  run(w, 20); expect(j.alive).toBe(true); expect(j.flight.mode).toBe(MODE.roll); expect(w.sites[0].owner).toBe(0);
});

it('travels over the network', () => {
  const { w, j } = match(0, 'osprey'); park(w, j); run(w, 4); const a = w.snapshot(), { snap: b, self } = decodeSnapshot(encodeSnapshot(a, w.selfState(j, 1))); expect(self!.troops).toBe(j.troops); expect(b.sites!.length).toBe(2);
  const [s, t] = [a.sites![0], b.sites![0]]; expect(t.by).toBe(s.by); expect(t.owner).toBe(s.owner); expect(t.progress).toBeCloseTo(s.progress, 2); expect(t.reload).toBeCloseTo(s.reload, 0); expect(t.soldiers.length).toBe(s.soldiers.length);
  s.soldiers.forEach((o, i) => { const q = t.soldiers[i]; expect(q.id).toBe(o.id); expect(q.pos.x).toBeCloseTo(o.pos.x, 1); expect(q.pos.z).toBeCloseTo(o.pos.z, 1); expect(Math.cos(q.heading)).toBeCloseTo(Math.cos(o.heading), 1); expect(q.pitch).toBeCloseTo(o.pitch, 1); expect(q.down).toBe(o.down); expect(q.speed > 0).toBe(o.speed > 0); });
});

it('gives the computer an Osprey and sends its crews to take the sites', () => {
  const w = new World(new Terrain('reef'), 5, 1, false, 'carriers', 'day', { aces: 0, skill: 0.6 }); expect([...w.jets.values()].filter(isTransport).length).toBe(2); expect(w.team(0).length).toBe(5);
  const out = run(w, 300); expect(out.filter((e) => e.t === 'site').length).toBeGreaterThan(0); expect(out.some((e) => e.t === 'siteLaunch')).toBe(true); expect(out.filter((e) => e.t === 'kill' && e.victim >= 100 && e.victim < 140 && e.weapon === 'ground').length).toBeLessThan(2);
});
