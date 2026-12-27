import { describe, expect, it } from 'vitest';
import { type JetId, Terrain, World, newFlightState, v3 } from '@levelflight/shared';
import { Contacts } from '../src/contacts.ts';
import type { Frame } from '../src/session.ts';

/** A stealthy enemy far ahead, a teammate close to it, and the pilot in this jet. */
function scene(type: JetId): { contacts: Contacts; shown: (mateAt: number) => number[]; foe: number; hostSees: () => boolean } {
  const w = new World(new Terrain(), 0, 3), me = w.addPlayer('Me', type, 0), mate = w.addPlayer('Mate', 'eagle', 0), foe = w.addPlayer('Foe', 'raptor', 1), contacts = new Contacts();
  const shown = (mateAt: number) => {
    for (const [j, z] of [[me, 0], [mate, mateAt], [foe, 6000]] as const) { j.flight = newFlightState(); j.flight.pos = v3(0, 3000, z); j.flight.vel = v3(0, 0, 230); }
    contacts.clear(); const snap = w.snapshot(), own = snap.jets.find((j) => j.id === me.id)!;
    return contacts.known({ snap, me: own } as Frame, new Map(w.roster().map((r) => [r.id, r])), 0, 10, w.weather.view).jets.map((j) => j.id);
  };
  return { contacts, shown, foe: foe.id, hostSees: () => w.seen(me, foe) };
}

describe('contacts', () => {
  it('leave out an enemy that only a teammate sees', () => { const s = scene('raptor'); expect(s.shown(5000)).not.toContain(s.foe); expect(s.contacts.relayed.size).toBe(0); expect(s.hostSees()).toBe(false); });
  it('hold it for a jet with a datalink, marked as relayed, as long as the teammate is near', () => {
    const s = scene('shenyang'); expect(s.shown(5000)).toContain(s.foe); expect([...s.contacts.relayed]).toEqual([s.foe]); expect(s.hostSees()).toBe(true);
    expect(s.shown(0)).not.toContain(s.foe); expect(s.contacts.relayed.size).toBe(0); expect(s.hostSees()).toBe(false);
  });
});
