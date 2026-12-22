import { beforeEach, describe, expect, it } from 'vitest';
import { DT, FLARE, JETS, MATCH, MISSILES, type Jet, Terrain, World, dist, len, newFlightState, qAxis, v3 } from '../src/index.ts';

const terrain = new Terrain();
/** A world with only the two jets under test, high above everything. */
function duel(seed = 1): { w: World; me: Jet; foe: Jet } {
  const w = new World(terrain, 0, seed), me = w.addPlayer('Me', 'falcon', 0), foe = w.addPlayer('Foe', 'eagle', 1);
  place(me, 0); place(foe, 1400); return { w, me, foe };
}
function place(j: Jet, z: number): void { j.flight = newFlightState(); j.flight.pos = v3(0, 3000, z); j.flight.vel = v3(0, 0, 230); j.protectUntil = 0; j.input.throttle = 0.8; }
const steps = (w: World, s: number, each?: () => void) => { for (let i = 0; i < s / DT; i++) { w.step(); each?.(); } };

describe('missiles', () => {
  let w: World, me: Jet, foe: Jet;
  beforeEach(() => { ({ w, me, foe } = duel()); me.input.target = foe.id; });

  it('need a lock before they fire', () => {
    me.input.missile = true; steps(w, 0.3); expect(w.missiles.length).toBe(0); expect(me.ammo[0]).toBe(JETS.falcon.heatMissiles);
    me.input.missile = false; steps(w, MISSILES[0].lockTime); expect(me.lock).toBe(1);
    me.input.missile = true; w.step(); expect(w.missiles.length).toBe(1); expect(me.ammo[0]).toBe(JETS.falcon.heatMissiles - 1);
  });
  it('fire once per press', () => {
    steps(w, 1.2); me.input.missile = true; steps(w, 2); expect(w.takeEvents().filter((e) => e.t === 'launch').length).toBe(1);
  });
  it('hit a target that does nothing', () => {
    steps(w, 1.2); me.input.missile = true; steps(w, 7); expect(foe.health).toBeLessThan(JETS.eagle.health);
    expect(w.takeEvents().some((e) => e.t === 'hit' && e.by === me.id && e.weapon === 'heat')).toBe(true);
  });
  it('do not lock past their range or behind the jet', () => {
    foe.flight.pos.z = me.flight.pos.z + MISSILES[0].lockRange + 400; steps(w, 1.5); expect(me.lock).toBe(0);
    foe.flight.pos.z = me.flight.pos.z - 800; steps(w, 1.5); expect(me.lock).toBe(0);
  });
  it('are mostly fooled by a late flare and never by one that is too early', () => {
    const trial = (seed: number, when: number) => {
      const d = duel(seed); d.me.input.target = d.foe.id; steps(d.w, 1.2); d.me.input.missile = true; let used = false;
      steps(d.w, 7, () => { const m = d.w.missiles[0]; d.foe.input.flare = false; if (m && !used && dist(m.pos, d.foe.flight.pos) < when) { d.foe.input.flare = true; used = true; } });
      return d.foe.health < JETS.eagle.health;
    };
    let late = 0; for (let i = 0; i < 40; i++) if (trial(i + 10, 700)) late++;
    expect(late).toBeLessThan(12);
    const far = duel(); far.foe.flight.pos.z = 2850; far.me.input.target = far.foe.id; steps(far.w, 1.2); far.foe.input.flare = true; far.me.input.missile = true; w = far.w;
    steps(w, FLARE.window + 0.1); expect(w.missiles[0]?.decoy ?? null).toBeNull();
  });
});

describe('gun', () => {
  it('hits what it points at and overheats', () => {
    const { w, me, foe } = duel(); foe.flight.pos.z = 400; me.input.gun = true; steps(w, 0.8); expect(foe.health).toBeLessThan(JETS.eagle.health);
    let jammed = false; steps(w, 5, () => { jammed ||= me.jammed; }); expect(jammed).toBe(true);
  });
  it('is judged against what a player on a slow connection saw', () => {
    // The target crosses a steady stream of bullets. With delay, it is hit when the shooter saw it there, though it has since moved on.
    const trueX = (delay: number) => {
      const { w, me, foe } = duel(); foe.flight.pos = v3(-200, 3000, 350); foe.flight.rot = qAxis(v3(0, 1, 0), Math.PI / 2); foe.flight.vel = v3(230, 0, 0);
      me.viewDelay = delay; me.input.gun = true; for (let i = 0; i < 120; i++) { me.gunHeat = 0; foe.flight.pos.y = me.flight.pos.y; w.step(); if (foe.health < JETS.eagle.health) return foe.flight.pos.x; } return NaN;
    };
    expect(Math.abs(trueX(0))).toBeLessThan(16); expect(trueX(12)).toBeGreaterThan(28);
  });
});

describe('match', () => {
  it('credits the last attacker when a damaged jet crashes', () => {
    const { w, me, foe } = duel(); w.step(); w.damage(foe, 10, me.id, 'gun'); foe.flight.pos = v3(-7000, 2, 0); foe.flight.vel = v3(0, -50, 200); steps(w, 0.5);
    expect(foe.alive).toBe(false); expect(me.kills).toBe(1); expect(w.score[0]).toBe(1);
  });
  it('brings jets back after a crash', () => { const { w, foe } = duel(); w.step(); w.damage(foe, 999, 0, 'gun'); expect(foe.alive).toBe(false); steps(w, MATCH.respawn + 0.1); expect(foe.alive).toBe(true); });
  it('ends jets that stay outside the area', () => { const { w, me } = duel(); me.flight.pos.x = 8600; me.flight.rot = qAxis(v3(0, 1, 0), Math.PI / 2); me.flight.vel = v3(230, 0, 0); steps(w, MATCH.outLimit + 0.2); expect(me.deaths).toBe(1); });
  it('plays a full bot match, ends it and starts another', () => {
    const w = new World(terrain, 5, 7); let kills = 0, crashes = 0, ended = false;
    for (let i = 0; i < (MATCH.length + MATCH.endPause + 2) * 60; i++) {
      w.step(); for (const e of w.takeEvents()) { if (e.t === 'kill') { if (e.killer === 255) crashes++; else kills++; } if (e.t === 'match' && e.phase === 'ended') ended = true; }
      for (const j of w.jets.values()) if (!Number.isFinite(j.flight.pos.x + j.flight.rot.w + len(j.flight.vel))) throw new Error(`bad state for ${j.name} at tick ${w.tick}`);
      if (ended && w.phase === 'live') break;
    }
    expect(ended).toBe(true); expect(w.phase).toBe('live'); expect(w.score).toEqual([0, 0]); expect(kills).toBeGreaterThan(8); expect(crashes).toBeLessThan(kills);
  });
  it('keeps teams full as players come and go', () => {
    const w = new World(terrain, 5, 3), a = w.addPlayer('A', 'falcon'), b = w.addPlayer('B', 'eagle'); expect(a.team).not.toBe(b.team); expect(w.jets.size).toBe(10);
    w.removePlayer(a.id); expect(w.jets.size).toBe(10); expect([...w.jets.values()].filter((j) => !j.bot).length).toBe(1);
  });
});

it('every launch point gets a jet safely into the air', () => {
  for (let seed = 1; seed <= 12; seed++) { const w = new World(terrain, 0, seed), j = [w.addPlayer('A', 'falcon', 0), w.addPlayer('B', 'eagle', 1)]; for (const x of j) x.input.throttle = 1; steps(w, 8); for (const x of j) expect(x.deaths, `seed ${seed} ${x.name}`).toBe(0); }
});
