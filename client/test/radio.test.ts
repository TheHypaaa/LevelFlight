import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { STORY, APPROACHES, type JetSnap, MODE, NO_TARGET, ORDER, type RosterEntry, type Snapshot, approachSpeed, JETS, Terrain, World, clamp, forward, glidePoint, guide, len, lookRotation, newFlightState, norm, pickApproach, quantizeInput, neutralPlayerInput, scale, steerToward, sub, v3 } from '@levelflight/shared';
import tale from '../src/campaignClips.json';
import clips from '../src/radioClips.json';
import plane from '../src/radarPlaneClips.json';
import planeLines from '../../assets/radio/radarplane.json';
import lines from '../../assets/radio/lines.json';
import { Channel, Radio, landingCall, missileCall } from '../src/radio.ts';
import type { Frame } from '../src/session.ts';

const jet = (id: number, more: Partial<JetSnap> = {}): JetSnap => ({ id, alive: true, pos: v3(0, 1000, 0), vel: v3(0, 0, 200), rot: lookRotation(v3(0, 0, 1)), engine: 0.8, g: 1, health: 1, firing: false, protected: false, mode: MODE.air, gear: 0, hook: false, wire: 0, vtol: 0, stealth: 0, ...more });
const entry = (id: number, team: 0 | 1, type: RosterEntry['type'], wing?: number): RosterEntry => ({ id, name: `P${id}`, team, type, loadout: [], bot: id > 0, kills: 0, deaths: 0, razed: 0, ...(wing === undefined ? {} : { wing }) });
const roster = [entry(0, 0, 'falcon'), entry(1, 0, 'eagle', 0), entry(2, 0, 'eagle', 0), entry(40, 0, 'fury', 0), entry(5, 1, 'felon')];
const frame = (jets: JetSnap[]): Frame => ({ snap: { tick: 0, timeLeft: 99, phase: 'live', score: [0, 0], jets, missiles: [] } as Snapshot, me: jets.find((j) => j.id === 0) ?? null, self: {} }) as unknown as Frame;

describe('the recording', () => {
  it('has every line, in the order and with the words of the script', () => {
    const file = new URL('../public/sound/radio.mp3', import.meta.url); expect(existsSync(file)).toBe(true); let end = 0;
    for (const [who, said] of Object.entries(clips)) for (const [key, takes] of Object.entries(said)) { expect((takes as [number, number, string][]).map((t) => t[2])).toEqual((lines as unknown as Record<string, Record<string, string[]>>)[who][key]); for (const [at, length] of takes as [number, number, string][]) { expect(at).toBeGreaterThanOrEqual(end + 0.2); end = at + length; } }
    expect(statSync(file).size / 4000).toBeGreaterThan(end - 0.5); // 32 kbit/s
  });
});

describe('the radar plane on the radio', () => {
  const sentry = entry(195, 0, 'sentry'), theirs = entry(196, 1, 'sentry'), all = [...roster, sentry, theirs], up = jet(195, { pos: v3(-4000, 2600, 0) });
  const on = (e: object, jets = [jet(0), up]) => { const heard: unknown[] = [], r = new Radio((_, __, sheet) => heard.push(sheet)); r.onEvent(e as never, frame(jets), all, 0, 1); return r.channel.caption && [r.channel.caption.name, r.channel.caption.line, heard[0]]; };
  it('has every line, with the words of the script', () => {
    const file = new URL('../public/sound/radarplane.mp3', import.meta.url); let end = 0; for (const [who, said] of Object.entries(plane)) for (const [key, takes] of Object.entries(said)) { expect((takes as [number, number, string][]).map((t) => t[2])).toEqual((planeLines as unknown as Record<string, Record<string, string[]>>)[who][key]); for (const [at, long] of takes as [number, number, string][]) { expect(at).toBeGreaterThan(end); end = at + long; } }
    expect(statSync(file).size / 4000).toBeGreaterThan(end - 0.5);
  });
  it('says when it comes, when it is attacked and who was lost', () => {
    expect(on({ t: 'spawn', id: 195, from: 'airfield' })).toEqual(['Darkstar', 'station', 'radarplane']); expect(on({ t: 'spawn', id: 196, from: 'airfield' })).toBe(null); expect(on({ t: 'hit', by: 5, victim: 195, damage: 9, weapon: 'gun' })).toEqual(['Darkstar', 'raided', 'radarplane']);
    expect(on({ t: 'kill', killer: 5, victim: 195, weapon: 'heat' })?.[1]).toBe('dark'); expect(on({ t: 'kill', killer: 0, victim: 196, weapon: 'heat' })?.[1]).toBe('blinded'); expect(on({ t: 'kill', killer: 0, victim: 196, weapon: 'heat' }, [jet(0)])).toBe(null); // Nobody up there to say it
  });
  it('warns of an enemy close behind, but not of one it cannot see', () => {
    const warn = (foe: Partial<JetSnap>, jets = [up]) => { const r = new Radio(() => {}); r.update(frame([jet(0), jet(5, foe), ...jets]), all, 0, null, 1); return r.channel.caption?.line ?? null; }, behind = { pos: v3(0, 1000, -900) };
    expect(warn(behind)).toBe('behind'); expect(warn({ pos: v3(0, 1000, 900) })).toBe(null); expect(warn({ pos: v3(0, 1000, -2500) })).toBe(null); expect(warn({ ...behind, stealth: 0.8 })).toBe(null); expect(warn(behind, [])).toBe(null);
  });
});

describe('the channel', () => {
  const make = () => { const played: number[] = []; return { played, ch: new Channel((s) => played.push(s)) }; };
  it('says one thing at a time and lets a missile warning cut in', () => {
    const { played, ch } = make(); ch.say('first', 'A', 'attack', 10); ch.say('second', 'B', 'kill', 10.1); expect(played.length).toBe(1); ch.say('first', 'A', 'missileLeft', 10.2); expect(played.length).toBe(2); expect(ch.caption!.line).toBe('missileLeft');
    ch.say('second', 'B', 'missileRight', 10.3); expect(played.length).toBe(2); // Not over another warning
  });
  it('forgets what is no longer news, and does not repeat itself', () => {
    const { played, ch } = make(); ch.say('base', 'R', 'waveOff', 0); ch.say('base', 'R', 'low', 0.1); ch.update(5); expect(played.length).toBe(1); expect(ch.caption).toBe(null); expect(ch.say('base', 'R', 'waveOff', 6)).toBe(false); expect(ch.say('base', 'R', 'waveOff', 9)).toBe(true);
  });
  it('answers only the latest of several quick orders', () => {
    const { ch } = make(); ch.say('first', 'A', 'attack', 0); ch.say('first', 'A', 'cover', 0.1); ch.say('first', 'A', 'regroup', 0.2); const heard = new Set<string>(); for (let t = 0.2; t < 6; t += 0.05) { ch.update(t); if (ch.caption) heard.add(ch.caption.line); } expect([...heard]).toEqual(['regroup']);
  });
});

describe('wingmen on the radio', () => {
  it('say where a missile comes from', () => {
    const me = jet(0), from = (x: number, z: number) => missileCall(me, v3(x, 1000, z)); expect([from(0, 3000), from(3000, 0), from(-3000, 0), from(0, -3000)]).toEqual(['missileAhead', 'missileRight', 'missileLeft', 'missileBehind']);
    const over = { ...me, rot: { x: 0, y: 0, z: 1, w: 0 } }; expect(missileCall(over, v3(3000, 1000, 0))).toBe('missileRight'); // Upside down, right is still where the horizon says
  });
  it('answer orders, the ones with a pilot first', () => {
    const say = (jets: JetSnap[]) => { const r = new Radio(() => {}); r.answer(frame(jets), roster, 0, ORDER.regroup, 1); return r.channel.caption && [r.channel.caption.who, r.channel.caption.line]; };
    expect(say([jet(0), jet(40), jet(1), jet(2)])).toEqual(['first', 'regroup']); expect(say([jet(0), jet(1, { alive: false }), jet(2), jet(40)])).toEqual(['second', 'regroup']); expect(say([jet(0), jet(1, { mode: MODE.roll }), jet(40)])).toEqual(['cca', 'regroup']); expect(say([jet(0)])).toBe(null);
  });
  it('report kills and losses, and only those of their own flight', () => {
    const on = (killer: number, victim: number) => { const r = new Radio(() => {}); r.onEvent({ t: 'kill', killer, victim, weapon: 'heat' }, frame([jet(0), jet(1), jet(2), jet(5)]), roster, 0, 1); return r.channel.caption?.line ?? null; };
    expect(on(2, 5)).toBe('kill'); expect(on(0, 5)).toBe('praise'); expect(on(5, 1)).toBe('down'); expect(on(7, 5)).toBe(null); expect(on(NO_TARGET, 0)).toBe(null);
  });
  it('warn about a missile only when it is meant for their leader', () => {
    const on = (target: number) => { const r = new Radio(() => {}); r.onEvent({ t: 'launch', id: 5, weapon: 0, target }, frame([jet(0), jet(1), jet(5, { pos: v3(0, 1000, -2000) })]), roster, 0, 1); return r.channel.caption?.line ?? null; }; expect(on(0)).toBe('missileBehind'); expect(on(1)).toBe(null);
  });
});

describe('landing guidance', () => {
  const a = APPROACHES.find((o) => o.kind === 'carrier')!, want = approachSpeed(JETS.falcon), call = (g: object, speed = want, hook = true, way = a) => landingCall(way, { left: 1800, across: 0, high: 0, acrossAngle: 0, highAngle: 0, ...g }, { vel: v3(0, 0, speed), hook, vtol: 0 }, 'falcon');
  it('corrects what the landing light shows', () => {
    expect(call({})).toBe('good'); expect(call({ highAngle: -0.025 })).toBe('low'); expect(call({ highAngle: 0.025 })).toBe('high'); expect(call({ acrossAngle: 0.04 })).toBe('left'); expect(call({ acrossAngle: -0.04 })).toBe('right'); expect(call({}, want * 1.4)).toBe('fast'); expect(call({}, want * 0.8)).toBe('slow'); expect(call({}, want, false)).toBe('hook');
  });
  it('waves off a bad approach near the ship, and keeps quiet about small things there', () => { expect(call({ left: 300, highAngle: -0.05 })).toBe('waveOff'); expect(call({ left: 300, highAngle: -0.025 })).toBe(null); expect(call({ left: 300, highAngle: -0.05 }, want, true, APPROACHES.find((o) => o.kind === 'airfield')!)).toBe(null); });
});

describe('a whole landing', () => {
  const terrain = new Terrain('isles');
  /** Flies an approach like a careful beginner, `off` metres above or below the path, and returns what was said on the radio. */
  function land(kind: 'carrier' | 'airfield', off = 0, hook = kind === 'carrier', fast = 1): Line[] {
    const w = new World(terrain, 0, 5, true), me = w.addPlayer('Me', 'falcon', 0), a = APPROACHES.find((o) => o.kind === kind && o.team === 0)!, p = glidePoint(a, 2400), v = approachSpeed(JETS.falcon) * fast, said: Line[] = [], r = new Radio(() => {}); p.y += off; let last: unknown = null;
    const d = norm(sub(a.aim, p)); me.flight = { ...newFlightState(), pos: p, rot: lookRotation(d), vel: scale(d, v), mode: MODE.air, gear: 1, hook, engine: 0.4 }; me.flown = true;
    for (let i = 0, rolled = false; i < 5400 && me.alive; i++) {
      const s = me.flight, down = s.mode !== MODE.air, g = guide(a, s.pos), to = glidePoint(a, Math.max(-50, g.left - 350)); to.y += off; rolled ||= down; const again = rolled && !hook && kind === 'carrier';
      Object.assign(me.input, steerToward(s, again ? { ...forward(s.rot), y: 0.12 } : down ? forward(s.rot) : sub(to, s.pos)), { gear: true, hook, throttle: again ? 1 : down ? 0 : clamp(0.27 + (v - len(s.vel)) * 0.08, 0, 1), burner: again, brake: down && !again });
      w.step(); const snap = w.snapshot(), f = { snap, me: snap.jets[0], self: {} } as unknown as Frame; for (const e of w.takeEvents()) { r.onEvent(e, f, w.roster(), me.id, i / 60); }
      r.update(f, w.roster(), me.id, me.flight.mode === MODE.air ? pickApproach(0, me.flight.pos, me.flight.vel) : null, i / 60); const c = r.channel.caption; if (c && c !== last) said.push(c.line); last = c; if ((down && len(s.vel) < 1) || (again && g.left < -900)) break;
    }
    return said;
  }
  it('is praised when it is a good one', () => { const s = land('carrier'); expect(s[0]).toBe('approach'); expect(s.at(-1)).toBe('trap'); expect(s).toContain('good'); for (const l of ['low', 'high', 'left', 'right', 'waveOff', 'bolter']) expect(s).not.toContain(l); expect(land('airfield').at(-1)).toBe('landed'); });
  it('is corrected when it is low or fast, and waved off in the end', () => { const s = land('carrier', -26); expect(s).toContain('low'); expect(s).toContain('waveOff'); expect(land('carrier', 0, true, 1.35)).toContain('fast'); });
  it('without the hook gets a reminder, and then a bolter', () => { const s = land('carrier', 0, false); expect(s).toContain('hook'); expect(s).toContain('bolter'); expect(s).not.toContain('trap'); });
});

it('every order survives the way to the server', () => { for (const o of Object.values(ORDER)) expect(quantizeInput({ ...neutralPlayerInput(), order: o, weapon: 5, hover: true }).order).toBe(o); });

describe('the campaign on the radio', () => {
  it('has every line of the story in the recording, with the words on the screen', () => {
    expect(existsSync(new URL('../public/sound/campaign.mp3', import.meta.url))).toBe(true); let end = 0;
    for (const [id, [, text]] of Object.entries(STORY)) { const [start, length, said] = (tale as unknown as Record<string, [number, number, string]>)[id] ?? []; expect(said, id).toBe(text); expect(start).toBeGreaterThan(end); expect(length).toBeGreaterThan(0.4); end = start + length; }
  });
  it('says lines one after the other, and lets a missile call wait for them', () => {
    const heard: [number, string | undefined][] = [], c = new Channel((start, _, sheet) => heard.push([start, sheet])); c.tell('launch1', 0); c.tell('launch2', 0); c.say('first', 'Mako', 'missileLeft', 0.5); expect(c.caption?.line).toBe('launch1'); expect(c.caption?.name).toBe('Resolute');
    for (let t = 0.5; t < 14; t += 0.1) c.update(t); expect(heard.map((h) => h[1])).toEqual(['campaign', 'campaign']); expect(heard[1][0]).toBeGreaterThan(heard[0][0]);
  });
});
