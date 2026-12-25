/** A simulated person for flying missions: thinks like a computer pilot in a fight, and follows the marker, the rings, the canyon and the tanker otherwise. */
import {
  DT, type Difficulty, type Jet, type GameEvent, type JetId, MISSIONS, MODE, type MissionId, TANKER, Terrain, type MapId, World, add, clamp, contactPoint, courseAt, courseOn, dist, len, neutralPlayerInput, norm, offContact, rng, scale, steerToward, sub, takeoffInput, v3, SHIP_ID, defaultLoadout,
} from '../../src/index.ts';
import { type BotMind, botThink, newBotMind } from '../../src/bots.ts';

const terrains = new Map<MapId, Terrain>();
const terrainOf = (id: MapId): Terrain => { let t = terrains.get(id); if (!t) terrains.set(id, t = new Terrain(id)); return t; };
export interface Flight { w: World; events: GameEvent[]; seconds: number; log: string[] }

/** Sets the jet's controls, once per tick. */
export type Copilot = () => void;
export function copilot(w: World, me: Jet, seed = 1, skill = 0.7): Copilot {
  const random = rng(99 + seed), mind: BotMind = newBotMind(random); mind.skill = skill;
  return () => {
    const m = w.mission!, snap = m.snapshot(), s = me.flight;
    // Borrows the brain of a computer pilot for a moment. It stays a person for the match.
    mind.cast = { skill: mind.skill, role: /Destroy|Burn|Sink/.test(snap.goal) ? 'strike' : 'hunt' }; me.bot = mind; botThink(w, me, random); me.bot = null; const i = me.input; if (mind.homing && !snap.boss) mind.homing = false;
    const go = snap.ring?.at ?? snap.marker, fighting = mind.target < SHIP_ID && w.jets.get(mind.target)?.alive;
    const toward = (at: { x: number; y: number; z: number }, speed: number) => { const f = Math.hypot(at.x - s.pos.x, at.z - s.pos.z), room = w.terrain.cover(s.pos.x + s.vel.x * 3, s.pos.z + s.vel.z * 3) + 160; Object.assign(i, steerToward(s, norm(v3(at.x - s.pos.x, Math.max(at.y - s.pos.y, (room - s.pos.y) * 3 * (f > 900 ? 1 : 0)), at.z - s.pos.z)))); i.throttle = clamp(0.6 + (speed - len(s.vel)) * 0.05, 0, 1); i.burner = len(s.vel) < speed - 30; i.brake = len(s.vel) > speed + 30; };
    if (s.mode !== MODE.air || (s.gear > 0 && s.pos.y < 400)) Object.assign(i, takeoffInput(s, me.spec));
    else if (snap.course) { const c = courseOn(w.terrain, snap.course), v = len(s.vel), p = courseAt(c, m.gone + clamp(v * 1.1, 180, 340)); Object.assign(i, steerToward(s, sub(v3(p.x, p.low + 95, p.z), s.pos), 1.4)); i.throttle = clamp(0.5 + (215 - v) * 0.05, 0, 1); i.burner = false; i.brake = v > 235; i.gun = i.missile = false; }
    else if (/tanker/.test(snap.goal)) {
      const k = w.jets.get([...w.tankers.keys()][0])!.flight, off = offContact(k, s.pos), close = off.z < 60 && off.z > -900 && Math.abs(off.x) < 220 && Math.abs(off.y) < 200;
      if (close) { Object.assign(i, steerToward(s, add(sub(add(contactPoint(k), scale(norm(k.vel), Math.max(150, 60 - off.z))), s.pos), v3(0, clamp(-off.y, -20, 20) * 2 + 9, 0)), 0.8)); const v = TANKER.speed + clamp(-off.z * 0.12, -4, 60) - len(s.vel); i.throttle = clamp(0.35 + v * 0.08, 0, 1); i.burner = v > 40; i.brake = v < -6; i.gun = i.missile = false; }
      else toward(add(contactPoint(k), scale(norm(k.vel), -650)), off.z > -1500 ? 200 : 300);
    } else if (go && !fighting && mind.target < SHIP_ID || (snap.ring || /^(Return|Come home|Get out|Follow|Search|Fly into)/.test(snap.goal)) && go && !(fighting && dist(w.jets.get(mind.target)!.flight.pos, s.pos) < 2500)) toward(go!, snap.ring ? 200 : 260);
    if (/^Return/.test(snap.goal) && go) toward(v3(go.x, 260, go.z), 220);
  };
}

export function flyMission(id: MissionId, o: { seed?: number; jet?: JetId; skill?: number; difficulty?: Difficulty; limit?: number; /** Hands off: the jet only holds its height. */ idle?: boolean; each?: (w: World) => void } = {}): Flight {
  const spec = MISSIONS[id], w = new World(terrainOf(spec.map), 0, o.seed ?? 1, false, spec.mode, spec.sky, { mission: id, difficulty: o.difficulty ?? 'normal' }), jet = o.jet ?? spec.jet, me = w.addPlayer('Me', jet, 0, defaultLoadout(jet, spec.mode)), think = copilot(w, me, o.seed, o.skill), events: GameEvent[] = [], log: string[] = []; let said = -1;
  for (let t = 0; t < (o.limit ?? 900) / DT && w.phase === 'live'; t++) {
    const snap = w.mission!.snapshot(), s = me.flight, stage = snap.stage; if (stage !== said) { said = stage; log.push(`${Math.round(snap.time)}s ${snap.goal}`); }
    if (me.alive && !o.idle) think();
    else if (me.alive) { me.input = neutralPlayerInput(); Object.assign(me.input, steerToward(s, v3(Math.sin(1), 0.05, Math.cos(1)))); me.input.throttle = 0.7; }
    w.step(); events.push(...w.takeEvents()); o.each?.(w);
  }
  return { w, events, seconds: w.mission!.time, log };
}
