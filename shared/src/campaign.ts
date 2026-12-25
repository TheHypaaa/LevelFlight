/**
 * The campaign: ten missions that link the modes into one story. This file holds what happens in each of them and how
 * the stars are kept. `mission.ts` runs them, and the words on the radio are in `story.ts`.
 *
 * Blue is always the player's side. Its carrier is the Resolute, in the west; the Vanguard belongs to Red, in the east.
 */
import type { MapId } from './terrain.ts';
import { courseAt, courseOn } from './courses.ts';
import { launchSwarm } from './drones.ts';
import type { GameMode } from './escort.ts';
import { MODE } from './flight.ts';
import { GROUND_BASES, type SiteKind, siteCentre } from './groundwar.ts';
import type { PilotJet } from './jets.ts';
import { CARRIERS } from './map.ts';
import { type Vec3, addScaled, dist, dot, forward, norm, sub, v3 } from './math.ts';
import type { Bonus, Mission, Stage } from './mission.ts';
import type { AceId } from './pilots.ts';
import type { StoryId } from './story.ts';
import type { SkyId } from './weather.ts';

export const MISSION_IDS = ['launch', 'patrol', 'reaper', 'blackout', 'canyon', 'shield', 'escort', 'haul', 'wraith', 'vanguard'] as const;
export type MissionId = (typeof MISSION_IDS)[number];

export interface MissionSpec {
  name: string; map: MapId; sky: SkyId; mode: GameMode;
  /** What the pilot is told beforehand, and what they will do. */
  brief: string; tasks: string[];
  /** The ace at the end of it, and a jet that suits the job. */
  ace?: AceId; jet: PilotJet;
  start: 'catapult' | { x: number; y: number; z: number; heading: number };
  /** Share of a full tank to start with, in missions that count fuel. */
  fuel?: number;
  /** Which way a bomber takes. */
  route?: number;
  bonus: [Bonus, Bonus];
  /** The objectives. Made afresh for every flight, so they can remember things. */
  stages(): Stage[];
  begin?(m: Mission): void; tick?(m: Mission): void; end?(m: Mission): void;
  /** Why the mission has failed, or an empty text. */
  lose?(m: Mission): string;
}

// --- Objectives ----------------------------------------------------------------
const takeoff = (then?: StoryId): Stage => ({
  goal: 'Take off', hint: 'Full power first, then launch',
  done(m) { const j = m.lead, up = j.alive && j.flight.mode === MODE.air && j.flight.pos.y > 60; if (up && then) m.say(then); return up; },
});
/** Fly through rings, one after the other. A miss only means turning back. */
function rings(goal: string, places: Vec3[], size: number): Stage {
  let at = 0; const was = new Map<number, Vec3>(), way = (i: number) => norm(sub(places[Math.min(i + 1, places.length - 1)], places[Math.min(i, places.length - 2)]));
  return {
    goal, hint: 'Fly through the rings', count: () => [at, places.length], done: () => at >= places.length, marker: () => places[at] ?? null, ring: () => (places[at] ? { at: places[at], dir: way(at), size } : null),
    tick(m) {
      const p = places[at]; if (!p) return;
      for (const j of m.people) {
        const now = { ...j.flight.pos }, old = was.get(j.id); was.set(j.id, now); if (!j.alive || !old || dist(now, old) > 60) continue;
        // Through the plane of the ring since the last tick, in either direction, and not too far from its middle.
        const a = dot(sub(old, p), way(at)), b = dot(sub(now, p), way(at)); if (a * b <= 0 && dist(addScaled({ ...old }, sub(now, old), a === b ? 0 : a / (a - b)), p) < size * 1.15) { at++; m.world.events.push({ t: 'gate', id: j.id }); return; }
      }
    },
  };
}
/** Fly to a place. */
const reach = (goal: string, at: Vec3, r: number, more: Partial<Stage> = {}): Stage => ({ goal, marker: () => at, done: (m) => m.near(at, r), ...more });
/** Shoot down everybody in a group that `enter` brings in. */
const clear = (goal: string, group: string, enter: (m: Mission) => void, more: Partial<Stage> = {}): Stage => ({ goal, group, enter, count: (m) => [m.size(group) - m.living(group).length, m.size(group)], done: (m) => m.living(group).length === 0, ...more });
/** Destroy ground targets. */
const raze = (goal: string, hint: string, base: 'radar' | 'fuel' | 'command', kinds: SiteKind[], enter?: (m: Mission) => void): Stage => {
  const all = (m: Mission) => m.world.targets.filter((s) => s.team === 1 && kinds.includes(s.kind) && GROUND_BASES[s.base].kind === base);
  return { goal, hint, enter, count: (m) => [all(m).filter((s) => s.health <= 0).length, all(m).length], done: (m) => all(m).every((s) => s.health <= 0), marker: (m) => { const s = all(m).find((o) => o.health > 0); return s ? siteCentre(s) : null; } };
};
/** Back to the ship, to land on it or to fly past. */
function home(): Stage {
  let away = false; const c = () => v3(CARRIERS[0].x, 90, CARRIERS[0].z);
  return {
    goal: 'Return to the Resolute', hint: 'Land on her deck, or fly low past her with the wheels up', marker: c,
    done(m) { if (!m.near(c(), 1800)) away = true; if (m.parked() === 'deck') { m.tally.deck = true; return true; } if (m.parked()) return true; return away && m.people.some((j) => j.alive && j.flight.mode === MODE.air && j.flight.gear === 0 && !j.input.gear && j.flight.vtol === 0 && j.flight.pos.y < 700 && dist(j.flight.pos, c()) < 520); },
  };
}

// --- Stars -----------------------------------------------------------------------
const unharmed: Bonus = { text: 'Do not lose a jet', keep: true, met: (m) => m.tally.losses === 0 };
const within = (minutes: number): Bonus => ({ text: `Finish within ${minutes} minutes`, keep: true, met: (m) => m.time <= minutes * 60 });
const kills = (n: number): Bonus => ({ text: `Shoot down ${n} yourself`, met: (m) => m.tally.kills >= n });
const together: Bonus = { text: 'Bring Mako and Juno home', keep: true, met: (m) => m.tally.wingmenLost === 0 };

export const MISSIONS: Record<MissionId, MissionSpec> = {
  launch: {
    name: 'First launch', map: 'isles', sky: 'day', mode: 'dogfight', jet: 'falcon', start: 'catapult',
    brief: 'You are the newest pilot on the carrier Resolute. Take a jet for a morning flight, and get to know it before it matters.',
    tasks: ['Launch from the deck', 'Fly the rings', 'Hit the practice targets'],
    bonus: [{ text: 'Land on the Resolute', met: (m) => m.tally.deck }, unharmed],
    begin: (m) => m.say('launch1', 1),
    stages: () => [
      takeoff('launch2'),
      rings('Fly the course', [v3(-4100, 260, -3700), v3(-3850, 420, -2500), v3(-4300, 560, -1200), v3(-5200, 640, -100)], 130),
      clear('Shoot down the practice drones', 'drones', (m) => { m.say('launch3'); for (const k of [-1, 1]) { const at = v3(-5000 + k * 500, 750, 2300 + k * 200), j = m.world.addDrone(at, v3(-4600 + k * 900, 800, 6500), 135, 30); j.name = 'Practice drone'; m.join('drones', j); } }, { hint: 'They do not shoot back' }),
      clear('Shoot down the scout', 'scout', (m) => { m.say('launch4'); m.say('launch5', 5); m.bring('scout', { jet: 'flanker', at: m.around(4200, 0.4), skill: 0.12 }); }, { hint: 'This one shoots back. Drop flares when a missile comes' }),
      { ...home(), enter: (m) => m.say('launch6') },
    ],
    end: (m) => m.say('launch7'),
  },

  patrol: {
    name: 'Evening patrol', map: 'isles', sky: 'sunset', mode: 'dogfight', jet: 'falcon', start: { x: -5100, y: 1000, z: -3300, heading: 0 },
    brief: 'The scout came from somewhere. Fly up the west coast with Mako and Juno, and find out who is out there.',
    tasks: ['Patrol the coast', 'Fight off whoever turns up'],
    bonus: [kills(4), together],
    begin: (m) => { m.wingmen(); m.say('patrol1', 1); m.say('patrol2', 6.5); m.say('patrol3', 9); },
    stages: () => [
      reach('Follow the coast north', v3(-5000, 1100, 1400), 500),
      reach('Follow the coast north', v3(-3600, 1200, 5600), 600),
      clear('Fight them off', 'first', (m) => { m.say('patrol4'); m.say('patrol5', 3); m.wave('first', ['falcon', 'flanker', 'falcon'], { at: m.around(5200, 0.2), skill: 0.22 }); }, { hint: 'Mako and Juno cover you. You can send them at your target' }),
      clear('Stop the second wave', 'second', (m) => { m.say('patrol6'); m.wave('second', ['eagle', 'flanker', 'felon'], { at: m.around(5600, 0.6), skill: 0.32 }); }),
    ],
    end: (m) => m.say('patrol7'),
  },

  reaper: {
    name: 'Smoke on the water', map: 'reef', sky: 'day', mode: 'dogfight', jet: 'raptor', ace: 'reaper', start: { x: -5800, y: 900, z: -300, heading: 1.5 },
    brief: 'A patrol went silent over the reef. They were hit from far away and never saw who did it. Go and look.',
    tasks: ['Search the reef', 'Shoot down Reaper'],
    bonus: [unharmed, within(5)],
    begin: (m) => { m.wingmen(); m.say('reaper1', 1); },
    stages: () => [
      reach('Search the reef', v3(-2200, 700, 200), 700),
      clear('Shoot down the escorts', 'escorts', (m) => { m.say('reaper2'); m.say('reaper3', 4.5); m.wave('escorts', ['flanker', 'flanker'], { at: m.around(5000, 0.3), skill: 0.4 }); }),
      { ...clear('Shoot down Reaper', 'reaper', (m) => { m.duel('reaper', m.around(6000, 0, 500), { tough: 2.4, skill: 0.58 }); m.say('reaper4', 0.5); }, { hint: 'Reaper fires from far away. Get in close' }),
        count: undefined, tick: (m) => { if (m.bossHealth < 0.75) m.say('reaper5'); if (m.bossHealth < 0.45 && m.bossHealth > 0) m.once('help', () => { m.say('reaper6'); m.wave('help', ['falcon', 'falcon'], { at: m.around(5200, 0.8), skill: 0.35 }); }); } },
    ],
    end: (m) => { m.boss = null; m.say('reaper7'); m.say('reaper8', 3); },
  },

  blackout: {
    name: 'Blackout', map: 'city', sky: 'day', mode: 'ground', jet: 'eagle', start: { x: -4300, y: 750, z: 600, heading: 1.6 },
    brief: 'Radar on the far side of the harbour sees every move we make. Fly in low between the towers and switch it off.',
    tasks: ['Destroy the radar', 'Destroy the command bunker', 'Get out'],
    bonus: [{ text: 'Destroy 6 targets yourself', met: (m) => m.tally.razed >= 6 }, unharmed],
    begin: (m) => { m.wingmen('ground'); m.say('blackout1', 1); m.say('blackout2', 7.5); },
    stages: () => [
      raze('Destroy the radar', 'Use bombs, rockets or ground-attack missiles', 'radar', ['radar']),
      raze('Destroy the command bunker', 'Bombs do the most. Missiles take a few more', 'command', ['bunker'], (m) => { m.say('blackout3', 1); m.say('blackout4', 6); }),
      { ...reach('Get out', v3(-3000, 800, -1500), 1500), hint: 'Fight your way west, across the strait', enter: (m) => { m.say('blackout5', 1); m.wave('chase', ['flanker', 'falcon', 'felon'], { at: m.around(4600, 2.4, 300), skill: 0.4 }); } },
    ],
    end: (m) => m.say('blackout6'),
  },

  canyon: {
    name: 'Under the radar', map: 'canyon', sky: 'sunset', mode: 'dogfight', jet: 'falcon', ace: 'cobra', start: { x: 700, y: 60, z: -5710, heading: 1.4 },
    brief: 'The Vanguard gets her supplies over the desert, and launchers guard the plateau. The river is the only way in. You go alone.',
    tasks: ['Fly the canyon without being seen', 'Shoot down Cobra'],
    bonus: [{ text: 'Never draw a missile from the launchers', keep: true, met: (m) => m.tally.alarms === 0 }, { text: 'Finish Cobra with the gun', met: (m) => m.tally.aces.cobra === 'gun' }],
    begin: (m) => m.say('canyon1', 1),
    stages: () => [
      { goal: 'Stay down in the canyon', hint: 'Follow the arrows. Below the rim nobody sees you', enter: (m) => m.enterCourse('grand', 1700), count: (m) => [Math.min(100, Math.round(((m.gone - 1700) / 12300) * 100)), 100], done: (m) => m.gone >= 14000,
        marker: (m) => { const p = courseAt(courseOn(m.world.terrain, 'grand'), 14000); return v3(p.x, p.low + 120, p.z); } },
      { ...clear('Shoot down Cobra', 'cobra', (m) => { m.leaveCourse(); m.say('canyon4'); m.say('canyon5', 3.5); m.say('canyon6', 7); m.duel('cobra', m.around(3800, 0.4, 700), { tough: 2.4, skill: 0.58 }); }, { hint: 'Cobra is deadly with the gun. Keep your distance' }),
        count: undefined, tick: (m) => { if (m.bossHealth < 0.66) m.say('canyon7'); if (m.bossHealth < 0.33 && m.bossHealth > 0) m.say('canyon8'); } },
    ],
    end: (m) => { m.boss = null; m.say('canyon9'); m.say('canyon10', 3.5); },
  },

  shield: {
    name: 'Shield', map: 'reef', sky: 'sunset', mode: 'carriers', jet: 'eagle', start: 'catapult',
    brief: 'They have found the Resolute. Three thousand people are on board, and three waves are on their way.',
    tasks: ['Launch at once', 'Stop three waves', 'Keep the Resolute afloat'],
    bonus: [{ text: 'Keep the Resolute above 50%', keep: true, met: (m) => (m.ward?.health() ?? 1) >= 0.5 }, kills(6)],
    begin(m) { const ship = m.world.carrier(0); ship.health = ship.max = 4200; m.ward = { name: 'Resolute', health: () => ship.health / ship.max }; m.wingmen(); m.say('shield1', 0.5); },
    tick: (m) => { if (m.ward!.health() < 0.65) m.say('shield4'); },
    lose: (m) => (m.world.carrier(0).sunkAt !== null ? 'The Resolute was sunk' : ''),
    stages: () => [
      takeoff(),
      clear('Stop the first wave', 'one', (m) => { m.say('shield2'); m.wave('one', ['flanker', 'falcon', 'flanker'], { at: v3(2800, 700, -900), to: v3(-5700, 0, -2300), skill: 0.35, role: 'strike', loadout: 'ground' }); }, { hint: 'They are after the ship, not you' }),
      clear('Stop the second wave', 'two', (m) => {
        m.say('shield3', 1); const lead = m.wave('two', ['felon', 'falcon', 'felon'], { at: v3(2600, 900, 1500), to: v3(-5700, 0, -2300), skill: 0.4, role: 'strike', loadout: 'ground' })[0], w = m.world, before = new Set(w.jets.keys()); lead.input.target = w.carrier(0).id; launchSwarm(w, lead, 5, m.random);
        // They come from their own airfield, which is a long way for something so slow.
        for (const j of w.jets.values()) if (!before.has(j.id)) { const p = j.flight.pos; p.x -= 5200; p.z = p.z * 0.6; p.y = 140; m.join('two', j); }
      }, { hint: 'Drones are slow. The gun is enough for them' }),
      clear('Stop the last wave', 'three', (m) => { m.say('shield5', 1); m.wave('three', ['eagle', 'falcon'], { at: v3(3000, 1000, -700), to: v3(-5700, 0, -2300), skill: 0.4, role: 'strike', loadout: 'ground' }); m.bring('three', { jet: 'flanker', at: v3(3400, 900, -300), to: v3(-5700, 0, -2300), skill: 0.4, role: 'strike', loadout: 'ship' }); m.wave('three', ['felon', 'flanker'], { at: v3(2900, 1700, 700), skill: 0.45, role: 'hunt' }); }, { hint: 'Two of them are here to keep you busy' }),
    ],
    end: (m) => m.say('shield6'),
  },

  escort: {
    name: 'Dark night', map: 'city', sky: 'night', mode: 'escort', jet: 'flanker', ace: 'comet', route: 1, start: { x: -7350, y: 1150, z: -1700, heading: 1.3 },
    brief: 'A B-21 with the callsign Anvil will hit the airfield behind the harbour tonight. See it there, and see it out again.',
    tasks: ['Protect the B-21', 'Shoot down Comet'],
    bonus: [{ text: 'Keep Anvil above 60%', keep: true, met: (m) => (m.ward?.health() ?? 1) >= 0.6 }, unharmed],
    begin(m) {
      const w = m.world, id = w.escort!.bomber; let left = 1; m.wingmen(); m.say('escort1', 1);
      m.ward = { name: 'Anvil', health: () => { const b = w.jets.get(id); if (b?.alive && w.escort) left = b.health / b.spec.health; else if (w.escort?.state === 'lost') left = 0; return left; } };
    },
    tick: (m) => { if (m.ward!.health() < 0.8 && m.world.escort?.state === 'flying') m.say('escort3'); },
    lose: (m) => (m.world.escort?.state === 'lost' ? 'Anvil was shot down' : ''),
    stages: () => [
      {
        goal: 'Protect Anvil', hint: 'Shoot down whoever goes for the bomber', count: (m) => [Math.round((m.world.escort?.progress ?? 1) * 100), 100],
        tick(m) {
          const w = m.world, e = w.escort; if (!e) return; const b = w.jets.get(e.bomber); if (!b) return;
          const come = (key: string, at: number, jets: PilotJet[], side: number, skill: number) => { if (e.progress > at) m.once(key, () => { if (key === 'a') m.say('escort2'); const f = forward(b.flight.rot), p = b.flight.pos; m.wave('hunters', jets, { at: v3(p.x + f.x * 5000 + f.z * side, p.y + 250, p.z + f.z * 5000 - f.x * side), to: p, skill }); }); };
          come('a', 0.04, ['falcon', 'flanker'], 900, 0.3); come('b', 0.34, ['falcon', 'falcon'], -1400, 0.35); come('c', 0.62, ['felon', 'flanker'], 1200, 0.35); if (e.progress > 0.86) m.say('escort4');
        },
        done: (m) => m.world.escort?.state === 'struck',
      },
      { ...clear('Shoot down Comet', 'comet', (m) => { m.say('escort5'); m.say('escort6', 5); m.say('escort7', 9.5); m.duel('comet', m.around(5200, 0.3, 1200), { tough: 2.6, skill: 0.64 }); }, { hint: 'Comet dives from above. Turn into the attack' }),
        count: undefined, tick: (m) => { if (m.stageTime > 14 && m.world.escort) m.world.endEscort(); if (m.bossHealth < 0.6 && m.bossHealth > 0) m.say('escort8'); } },
    ],
    end: (m) => { m.boss = null; m.say('escort9'); m.say('escort10', 3); },
  },

  haul: {
    name: 'The long haul', map: 'fjords', sky: 'day', mode: 'ground', jet: 'eagle', fuel: 0.4, start: { x: -6300, y: 1700, z: -1500, heading: 0.2 },
    brief: 'The Vanguard gets her fuel from a depot in the frozen north. It is further than one tank will take you, so a tanker is waiting on the way.',
    tasks: ['Refuel from the tanker', 'Burn the fuel depot', 'Come home'],
    bonus: [{ text: 'Take half a tank in one go', met: (m) => m.tally.fuel >= 0.5 }, unharmed],
    begin: (m) => { m.wingmen('ground'); m.say('haul1', 1); m.say('haul2', 9); },
    stages: () => [
      { goal: 'Refuel from the tanker', hint: 'Close in behind its tail, or land to fill up', count: (m) => [Math.min(100, Math.round((m.lead.flight.fuel / 0.85) * 100)), 100], done: (m) => m.lead.alive && m.lead.flight.fuel >= 0.85 && m.lead.boom === 0 || m.lead.flight.fuel >= 0.99, marker: (m) => { const t = [...m.world.tankers.keys()].map((id) => m.world.jets.get(id)).find((j) => j?.alive && j.team === 0); return t && !m.near(t.flight.pos, 900) ? { ...t.flight.pos } : null; } },
      { ...raze('Burn the fuel depot', 'Four tanks. When one goes up, it hurts the others', 'fuel', ['fuel'], (m) => { m.say('haul3'); m.say('haul4', 3); }), tick: (m) => { if (m.stageTime > 22) m.say('haul5'); } },
      { ...reach('Come home', v3(-3300, 1300, 2200), 1400), hint: 'Turn west. You do not have to fight them all', enter: (m) => { m.say('haul6', 1); m.say('haul7', 6); m.wave('chase', ['felon', 'eagle', 'flanker'], { at: m.around(5200, 2.6, 400), skill: 0.45 }); } },
    ],
  },

  wraith: {
    name: 'Ghost hunt', map: 'fjords', sky: 'night', mode: 'dogfight', jet: 'felon', ace: 'wraith', start: { x: -5800, y: 1300, z: 800, heading: 1.5 },
    brief: 'One ace is left between us and the Vanguard, and flies a jet that radar hardly sees. Go into the fjords at night and be the bait.',
    tasks: ['Fly into the fjords', 'Survive the trap', 'Shoot down Wraith'],
    bonus: [unharmed, within(6)],
    begin: (m) => { m.wingmen(); m.say('wraith1', 1); m.say('wraith2', 9); },
    stages: () => [
      reach('Fly into the fjords', v3(-3000, 1200, 200), 700),
      clear('Survive the trap', 'trap', (m) => { m.say('wraith3'); m.wave('trap', ['raptor', 'felon'], { at: m.around(4200, 0.2, 200), skill: 0.45 }); }),
      { ...clear('Shoot down Wraith', 'wraith', (m) => { m.say('wraith4'); m.say('wraith5', 2.5); m.duel('wraith', m.around(3600, 2.8, 100), { tough: 2.8, skill: 0.66 }); }, { hint: 'The marker shows where Wraith was last seen' }),
        count: undefined, marker: (m) => { const at = m.boss && m.glimpses(m.boss.id, 6); return at && !m.near(at, 1300) ? at : null; }, tick: (m) => { if (m.bossHealth < 0.7) m.say('wraith6'); if (m.bossHealth < 0.35 && m.bossHealth > 0) m.say('wraith7'); } },
    ],
    end: (m) => { m.boss = null; m.say('wraith8', 1); },
  },

  vanguard: {
    name: 'The Vanguard', map: 'isles', sky: 'storm', mode: 'carriers', jet: 'eagle', start: 'catapult',
    brief: 'No fuel, no radar and no aces left. The Vanguard is hiding in a storm on the far side of the isles. End this.',
    tasks: ['Break through her fighters', 'Sink a destroyer', 'Sink the Vanguard'],
    bonus: [{ text: 'Sink both destroyers', met: (m) => m.world.ships.filter((s) => s.team === 1 && s.kind === 'destroyer' && s.sunkAt !== null).length > 1 }, unharmed],
    begin(m) {
      const w = m.world, ship = w.carrier(1), at = w.carrier(0); ship.health = ship.max = 3700; m.wingmen('ship'); m.say('vanguard1', 1); m.say('vanguard2', 8);
      for (const [i, name] of ['Rook', 'Sable'].entries()) m.bring('friends', { jet: i ? 'falcon' : 'flanker', name, team: 0, role: 'hunt', at: v3(at.x - 900, 700 + i * 60, at.z - 500 + i * 300), to: v3(0, 0, 0) });
    },
    lose: (m) => (m.world.carrier(0).sunkAt !== null ? 'The Resolute was sunk' : ''),
    stages: () => [
      takeoff(),
      clear('Break through the fighters', 'screen', (m) => m.wave('screen', ['flanker', 'falcon', 'felon'], { at: v3(300, 1300, 200), skill: 0.4, role: 'hunt' })),
      { goal: 'Sink a destroyer', hint: 'They shield the Vanguard. Anti-ship missiles hurt ships the most', enter: (m) => m.say('vanguard3'),
        tick: (m) => { const s = m.world.carrier(1); s.health = Math.max(s.health, s.max * 0.75); }, // Nobody gets through to her before that
        done: (m) => m.world.ships.some((s) => s.team === 1 && s.sunkAt !== null), marker: (m) => { const s = m.world.ships.filter((o) => o.team === 1 && o.kind === 'destroyer')[0]; return v3(s.x, 60, s.z); } },
      { goal: 'Sink the Vanguard', hint: 'Fly past the Resolute for more missiles', count: (m) => { const s = m.world.carrier(1); return [Math.round((1 - s.health / s.max) * 100), 100]; }, enter: (m) => m.say('vanguard4', 1), done: (m) => m.world.carrier(1).sunkAt !== null, marker: (m) => { const s = m.world.carrier(1); return v3(s.x, 60, s.z); },
        tick(m) {
          const s = m.world.carrier(1); if (s.health < s.max * 0.62) m.once('back', () => { m.say('vanguard5'); m.say('vanguard6', 2.5); m.duel('reaper', m.around(5600, 0.5, 500), { tough: 1.6 }); });
          if (m.boss && m.bossHealth === 0) m.boss = null; if (s.health < s.max * 0.3) m.say('vanguard7');
        } },
    ],
    end: (m) => { m.boss = null; m.say('vanguard8', 0.5); m.say('vanguard9', 5); },
  },
};

// --- Progress --------------------------------------------------------------------
/** Points in the hangar for each new star, and for flying a mission again without finding a new one. */
export const STAR_POINTS = 200, AGAIN_POINTS = 60;
/** Which stars a pilot has in each mission: one bit for getting through, and one for each goal on top. */
export type Stars = Partial<Record<MissionId, number>>;
export const starCount = (bits = 0): number => (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1);
export const allStars = (s: Stars): number => MISSION_IDS.reduce((n, id) => n + starCount(s[id]), 0);
/** The first mission is open, and each of the others once the one before it is done. */
export const isOpen = (s: Stars, id: MissionId): boolean => { const i = MISSION_IDS.indexOf(id); return i === 0 || !!s[MISSION_IDS[i - 1]]; };
/** The mission to fly next: the first without a star, or the last. */
export const nextMission = (s: Stars): MissionId => MISSION_IDS.find((id) => !s[id]) ?? MISSION_IDS[MISSION_IDS.length - 1];
/** Adds what a flight has earned. A star can be won on any flight, and stays. Returns how many are new and what they are worth. */
export function award(stars: Stars, id: MissionId, won: boolean, bonus: boolean[]): { fresh: number; points: number } {
  if (!won) return { fresh: 0, points: 0 }; const was = stars[id] ?? 0, now = was | 1 | (bonus[0] ? 2 : 0) | (bonus[1] ? 4 : 0), fresh = starCount(now) - starCount(was); stars[id] = now; return { fresh, points: fresh ? fresh * STAR_POINTS : AGAIN_POINTS };
}
/** Stored stars, with anything damaged or unknown left out. */
export function cleanStars(v: unknown): Stars {
  const out: Stars = {}, o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  for (const id of MISSION_IDS) { const n = Number(o[id]) & 7; if (n & 1) out[id] = n; } return out;
}
