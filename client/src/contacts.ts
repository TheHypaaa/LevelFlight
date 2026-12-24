/** What the pilot knows about: teammates, and the enemies their radar or eyes pick up. The rest stays off every display. */
import { type Clearness, JETS, type RosterEntry, type Snapshot, type Team, senses } from '@levelflight/shared';
import type { Frame } from './session.ts';

/** Seconds a jet stays on the displays after it slips away, so marks at the edge of reach do not flicker. */
const MEMORY = 1.2;

export class Contacts {
  private seenAt = new Map<number, number>();
  /** Whether an enemy can see this jet right now. Always so for a jet without stealth. */
  spotted = true;
  clear(): void { this.seenAt.clear(); this.spotted = true; }
  /** The same moment without the enemies that this pilot cannot see. */
  known(f: Frame, roster: Map<number, RosterEntry>, team: Team, now: number, view: Clearness): Snapshot {
    const me = f.me; if (!me?.alive) { this.clear(); return f.snap; }
    const foe = (id: number) => (roster.get(id)?.team ?? team) !== team, bomber = f.snap.escort?.bomber; this.spotted = false;
    const jets = f.snap.jets.filter((j) => {
      if (!foe(j.id) || j.id === bomber || !j.alive) return true;
      if (senses(j.pos, me.pos, me.stealth, JETS[roster.get(j.id)!.type].radarPower, view)) this.spotted = true;
      if (senses(me.pos, j.pos, j.stealth, JETS[roster.get(me.id)?.type ?? 'falcon'].radarPower, view)) this.seenAt.set(j.id, now);
      return now - (this.seenAt.get(j.id) ?? -99) < MEMORY;
    });
    if (!JETS[roster.get(me.id)?.type ?? 'falcon'].stealth) this.spotted = true;
    return { ...f.snap, jets };
  }
}
