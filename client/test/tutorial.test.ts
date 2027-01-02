import { describe, expect, it } from 'vitest';
import { APPROACHES, MODE, approachSpeed, clamp, glidePoint, guide, takeoffInput, DT, JETS, JET_IDS, type JetId, NO_TARGET, Terrain, World, dist, leadPoint, GUN, len, angleBetween, forward, neutralPlayerInput, steerToward, sub } from '@levelflight/shared';
import { hoverToward } from '@levelflight/shared';
import { TANKER_ID, TANKER, add, contactPoint, norm, offContact, scale } from '@levelflight/shared';
import { formate } from '../src/steer.ts';
import { type Action, AFOOT, BINDINGS, footRows, METHODS, type Method, keyRows, label } from '../src/bindings.ts';
import type { Controls } from '../src/controls.ts';
import { Tutorial } from '../src/tutorial.ts';

const terrain = new Terrain(), carrier = APPROACHES.find((a) => a.kind === 'carrier' && a.team === 0)!, runway = APPROACHES.filter((a) => a.kind === 'airfield' && a.team === 0)[1];

/** Does what the lesson card says, the way a careful beginner would. */
function fly(type: JetId, seed: number, limit = 600): { t: Tutorial; seen: string[]; deaths: number; seconds: number } {
  const w = new World(terrain, 0, seed, true), me = w.addPlayer('Me', type, 0), pressed = new Set<Action>();
  const ctl = { method: 'mouse' as Method, weapon: 0 as 0 | 1, target: NO_TARGET, pressed, gear: false, hook: false, hover: false, touch: {}, reset() { ctl.hover = false; } }, t = new Tutorial(w, me.id, ctl as unknown as Controls, terrain), seen: string[] = [];
  let time = 0;
  for (; time < limit && !t.finished; time += DT) {
    const title = t.lesson()!.title, i = neutralPlayerInput(), s = me.flight, foe = w.jets.get(ctl.target); if (seen.at(-1) !== title) seen.push(title);
    i.throttle = 0.8; i.target = ctl.target; let goal = forward(s.rot); goal.y = Math.max(-0.1, Math.min(0.1, (1000 - s.pos.y) / 2000));
    for (const ahead of [500, 1000, 1500, 2000]) if (terrain.surface(s.pos.x + goal.x * ahead, s.pos.z + goal.z * ahead) > s.pos.y - 150) goal.y = 0.4; // Nobody careful flies into a hill they can see
    if (t.ring) goal = sub(t.ring.at, s.pos);
    if (title === 'Afterburner') i.burner = true; if (title === 'Slow down') { i.throttle = 0; i.brake = true; }
    if (title === 'Radar missile') ctl.weapon = 1; if (title === 'Your CCA') { i.order = 1; i.orderTarget = ctl.target; goal = sub({ x: -5500, y: 1400, z: 0 }, s.pos); /* Out over the sea while the CCA works */ }
    if (foe?.alive && ['Heat seeker', 'Radar missile', 'Gun'].includes(title)) {
      goal = sub(foe.flight.pos, s.pos); const d = dist(foe.flight.pos, s.pos);
      if (title === 'Gun') { goal = sub(leadPoint(s.pos, s.vel, foe.flight.pos, foe.flight.vel, GUN.speed), s.pos); i.gun = d < 1000 && angleBetween(forward(s.rot), goal) < 0.03; i.throttle = len(s.vel) > 200 ? 0 : 0.8; }
      else i.missile = me.lock >= 1 && w.tick % 20 < 5;
    }
    const m = w.missiles.find((x) => x.target === me.id); if (m && dist(m.pos, s.pos) < 1500) i.flare = w.tick % 30 < 5;
    i.weapon = ctl.weapon; Object.assign(i, steerToward(s, goal));
    if (title === 'Refuelling') { // Creeps up behind the tail and stays there
      const tanker = w.jets.get(TANKER_ID)!.flight, off = offContact(tanker, s.pos), v = TANKER.speed + clamp(-off.z * 0.12, -4, 60) - len(s.vel);
      Object.assign(i, formate(s, sub(add(contactPoint(tanker), scale(norm(tanker.vel), Math.max(130, 60 - off.z))), s.pos), JETS[type])); i.throttle = clamp(0.35 + v * 0.08, 0, 1); i.brake = v < -6; i.missile = i.gun = false;
    }
    if (title.endsWith('takeoff')) Object.assign(i, takeoffInput(s, JETS[type]));
    if (title.endsWith('landing')) {
      const a = title.startsWith('Carrier') ? carrier : runway, g = guide(a, s.pos), down = s.mode !== MODE.air, v = approachSpeed(JETS[type]); i.gear = true; i.hook = a === carrier;
      Object.assign(i, steerToward(s, down ? forward(s.rot) : sub(glidePoint(a, Math.max(-50, g.left - 350)), s.pos))); i.throttle = down ? 0 : clamp(0.27 + (v - len(s.vel)) * 0.08, 0, 1); i.brake = down;
    }
    if (['Hover', 'Vertical landing', 'Vertical takeoff'].includes(title)) {
      const up = title === 'Vertical takeoff', g = guide(carrier, s.pos), over = Math.abs(g.left + 60) < 45 && Math.abs(g.across) < 12; ctl.hover = !up || s.pos.y < 50 && len(s.vel) < 30; i.hover = ctl.hover; i.gear = title !== 'Hover'; i.throttle = up ? 1 : 0.5; if (s.vtol === 0 && len(s.vel) > 125 && !up) { i.throttle = 0; i.brake = true; }
      if (title === 'Vertical landing' && s.mode === MODE.air) {
        if (s.vtol === 0 && g.left > 700) { ctl.hover = i.hover = false; i.throttle = 0.3; Object.assign(i, steerToward(s, sub(glidePoint(carrier, g.left - 350), s.pos))); }
        else if (s.vtol < 0.5) Object.assign(i, steerToward(s, { ...forward(s.rot), y: 0 })); // Still on the wings
        else { const to = sub(glidePoint(carrier, -60), s.pos), f = forward(s.rot); Object.assign(i, hoverToward(s, f)); i.yaw = clamp((to.x * f.z - to.z * f.x) / 60, -1, 1); i.pitch = over ? 0 : -clamp(Math.sqrt(Math.max(0, to.x * f.x + to.z * f.z) / 500), 0.05, 0.9); i.throttle = over && len({ ...s.vel, y: 0 }) < 3 ? 0 : 0.5; }
      } else if (s.vtol > 0 && title !== 'Vertical landing') Object.assign(i, hoverToward(s, { ...forward(s.rot), y: ctl.hover ? 0 : 0.15 }, !ctl.hover));
    }
    ctl.gear = i.gear; ctl.hook = i.hook; me.input = i; w.step(); for (const e of w.takeEvents()) t.onEvent(e); t.update(DT); pressed.clear();
  }
  return { t, seen, deaths: me.deaths, seconds: time };
}

describe('flying lessons', () => {
  it.each(JET_IDS)('can be finished by following the card in the %s', (type) => {
    for (const seed of [1, 2, 3]) { const r = fly(type, seed); expect(r.t.finished, `stuck at ${r.seen.at(-1)}`).toBe(true); expect(r.deaths).toBe(0); expect(r.seen.length).toBe(JETS[type].hovers ? 15 : 13); expect(r.seconds).toBeLessThan(400); }
  });
  it('fires again when the pilot does not drop flares, and never shoots them down', () => {
    const w = new World(terrain, 0, 4, true), me = w.addPlayer('Me', 'falcon', 0); me.input.throttle = 0.8;
    const pressed = new Set<Action>(), t = new Tutorial(w, me.id, { method: 'mouse', weapon: 0, target: NO_TARGET, pressed } as unknown as Controls, terrain);
    while (t.lesson()!.title !== 'Flares') { pressed.add('skip'); t.update(DT); pressed.clear(); }
    const fired = new Set<number>(); let hits = 0;
    for (let i = 0; i < 40 / DT; i++) { w.step(); t.update(DT); for (const m of w.missiles) fired.add(m.id); hits += w.takeEvents().filter((e) => e.t === 'hit').length; }
    expect(fired.size).toBeGreaterThan(1); expect(hits).toBeGreaterThan(0); expect(me.alive).toBe(true); expect(me.health).toBeGreaterThanOrEqual(JETS.falcon.health * 0.4); expect(t.finished).toBe(false);
  });
});

describe('bindings', () => {
  it('never put two actions on one key, but for the hook and the hover, which no jet has both of, and the catapult and orders, of which one is for the deck, and regrouping, which lessons do without, and restarting a time trial, where there is no target', () => {
    expect(BINDINGS.vtol.pad).toEqual(BINDINGS.hook.pad); expect(BINDINGS.order.pad).toEqual(BINDINGS.launch.pad); expect(BINDINGS.regroup.pad).toEqual(BINDINGS.skip.pad);
    for (const m of ['mouse', 'keyboard', 'pad'] as const) for (const k of BINDINGS.again[m]) expect(BINDINGS.target[m] as (string | number)[]).toContain(k);
    for (const m of ['mouse', 'keyboard', 'pad'] as const) { const all = Object.entries(BINDINGS).filter(([a]) => a !== 'again' && !AFOOT.includes(a as Action)).filter(([a]) => m !== 'pad' || (a !== 'vtol' && a !== 'order' && a !== 'regroup')).flatMap(([, b]) => b[m] as (string | number)[]); expect(new Set(all).size).toBe(all.length); }
  });
  it('have keys of their own on foot, apart from walking and the few that always count', () => {
    for (const m of ['mouse', 'keyboard', 'pad'] as const) { const all = [...AFOOT, 'scores', 'pause', 'replays'].flatMap((a) => BINDINGS[a as Action][m] as (string | number)[]).concat(m === 'pad' ? [] : ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']); expect(new Set(all).size, m).toBe(all.length); }
    for (const m of Object.keys(METHODS) as Method[]) for (const [k, v] of footRows(m)) { expect(k, `${m}: ${v}`).toBeTruthy(); expect(v).toBeTruthy(); }
  });
  it('name every action the lessons and lists mention', () => {
    for (const m of Object.keys(METHODS) as Method[]) { for (const a of ['gun', 'missile', 'flare', 'swap', 'target', 'order', 'pause', 'skip'] as Action[]) expect(label(a, m), `${a} on ${m}`).toBeTruthy(); for (const [k, v] of keyRows(m)) { expect(k).toBeTruthy(); expect(v).toBeTruthy(); } }
  });
});
