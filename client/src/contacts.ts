/** What the pilot knows about: teammates, and the enemies their radar or eyes pick up. The rest stays off every display. */
import { type Clearness, JETS, type JetSnap, type RosterEntry, type Snapshot, type Team, senses } from '@levelflight/shared';
import type { Frame } from './session.ts';

/** Seconds a jet stays on the displays after it slips away, so marks at the edge of reach do not flicker. */
const MEMORY = 1.2;

export class Contacts {
  private seenAt = new Map<number, number>();
  /** Whether an enemy can see this jet right now. Always so for a jet without stealth. */
  spotted = true;
  /** Enemies on the displays only because the radar plane sees them or, for a jet with a datalink, any teammate. */
  readonly relayed = new Set<number>();
  clear(): void { this.seenAt.clear(); this.relayed.clear(); this.spotted = true; }
  /** The same moment without the enemies that this pilot cannot see. */
  known(f: Frame, roster: Map<number, RosterEntry>, team: Team, now: number, view: Clearness): Snapshot {
    const me = f.me; if (!me?.alive) { this.clear(); return f.snap; }
    const foe = (id: number) => (roster.get(id)?.team ?? team) !== team, bomber = f.snap.escort?.bomber; this.spotted = false; this.relayed.clear();
    // The pilot also sees what their own CCAs see, everyone what their radar plane sees, and with a datalink what the whole team sees. The match host decides the same way, see `linked`.
    const eyes: JetSnap[] = [me, ...f.snap.jets.filter((j) => { const r = roster.get(j.id); return j.alive && r?.wing === me.id && JETS[r.type].uncrewed; })], power = (id: number) => JETS[roster.get(id)?.type ?? 'falcon'].radarPower;
    const spec = (id: number) => JETS[roster.get(id)?.type ?? 'falcon'], all = !!spec(me.id).datalink, mates = f.snap.jets.filter((j) => j.alive && !foe(j.id) && !eyes.includes(j) && (all ? spec(j.id).uncrewed !== 'drone' : spec(j.id).radarPlane));
    const jets = f.snap.jets.filter((j) => {
      if (!foe(j.id) || j.id === bomber || JETS[roster.get(j.id)!.type].bomber || JETS[roster.get(j.id)!.type].radarPlane || !j.alive) return true;
      if (JETS[roster.get(j.id)!.type].uncrewed !== 'drone' && senses(j.pos, me.pos, me.stealth, power(j.id), view)) this.spotted = true;
      const finds = (o: JetSnap) => senses(o.pos, j.pos, j.stealth, power(o.id), view), own = eyes.some(finds);
      if (own || mates.some(finds)) this.seenAt.set(j.id, now);
      const known = now - (this.seenAt.get(j.id) ?? -99) < MEMORY; if (known && !own && mates.length) this.relayed.add(j.id);
      return known;
    });
    if (!JETS[roster.get(me.id)?.type ?? 'falcon'].stealth) this.spotted = true;
    return { ...f.snap, jets };
  }
}
