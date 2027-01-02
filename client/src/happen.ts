/** What an event of the match looks and sounds like, live or in a replay. Words on the screen are left to others. */
import { type GameEvent, GROUND_ID, GROUND_SITES, SHIPS, SHIP_ID, BATTERY_ID, type Snapshot, type Vec3, add, dist, onShip, subsIn, right, scale, v3 } from '@levelflight/shared';
import type { Sound } from './audio.ts';
import type { Stage } from './view/stage.ts';

/** `sound` is null to only show it. */
export function happen(e: GameEvent, snap: Snapshot, stage: Stage, sound: Sound | null): void {
  const eye = stage.camera.position, fx = stage.effects, away = (p: Vec3) => dist(p, eye), jet = (id: number) => snap.jets.find((j) => j.id === id);
  switch (e.t) {
    case 'boom': if (e.kind !== 'bullet') { fx.boom(e.kind, e.pos, eye); if (e.kind === 'depth') sound?.depth(away(e.pos)); else sound?.boom(away(e.pos), e.kind === 'jet' || e.kind === 'bomb'); } break; // Sparks come with 'hit', which knows the jet
    case 'flare': { const j = jet(e.id); if (j) { fx.flare(j); sound?.flare(away(j.pos)); } break; }
    case 'launch': { const j = jet(e.id); if (j) sound?.launch(away(j.pos)); break; }
    case 'hit': { if (e.weapon !== 'gun') break; if (e.victim >= SHIP_ID) { if (e.at) fx.impact(e.at); break; } const j = jet(e.victim); if (j) fx.sparks(j, stage.span(j.id)); break; }
    case 'kill': if (stage.span(e.victim) > 15) { const b = jet(e.victim); if (b) for (const x of [-13, -5, 6, 14]) fx.boom('jet', add(b.pos, scale(right(b.rot), x)), eye); } break;
    case 'catapult': { const j = jet(e.id); if (j) sound?.catapult(away(j.pos)); break; }
    case 'touch': { const j = jet(e.id); if (j) { fx.touchdown(j); sound?.touchdown(away(j.pos)); } break; }
    case 'trap': { const j = jet(e.id); if (j) sound?.trap(away(j.pos)); break; }
    case 'torpedo': fx.boom('splash', v3(e.pos.x, 0, e.pos.z), eye); sound?.launch(away(e.pos) * 1.4); break;
    case 'sunk': {
      const b = subsIn(snap).find((x) => x.id === e.id); if (b) { for (const z of [-30, 25]) fx.boom('depth', v3(b.pos.x + Math.sin(b.heading) * z, 0, b.pos.z + Math.cos(b.heading) * z), eye); sound?.depth(away(b.pos)); break; }
      const o = SHIPS.find((x) => x.id === e.id)!; for (const z of o.kind === 'carrier' ? [-110, -45, 30, 100] : [-40, 25]) { const p = onShip(o, v3(0, o.kind === 'carrier' ? 22 : 12, z)); fx.boom('bomb', p, eye); sound?.boom(away(p), true); } break; }
    case 'razed': { const o = GROUND_SITES[e.id - GROUND_ID], big = o.kind !== 'truck' && o.kind !== 'flak' && o.kind !== 'sam', at = add(o.pos, v3(0, big ? 7 : 3, 0)); fx.boom(big ? 'bomb' : 'jet', at, eye); sound?.boom(away(at), true); break; }
    case 'shipGun': case 'shipLaunch': stage.ships.event(e, fx); stage.bases.event(e, fx); if (e.t === 'shipLaunch') { if (e.ship === BATTERY_ID) fx.shipLaunch(e.pos); sound?.launch(away(e.pos)); } break;
    case 'siteLaunch': stage.sites.launched(e.site, fx); sound?.launch(away(e.pos) * 0.5); break;
    case 'soldier': fx.impact(add(e.at, v3(0, 0.8, 0))); break;
    case 'shot': stage.fight.event(e, fx); sound?.rifle(away(e.from), e.mine); break;
    case 'charge': stage.fight.event(e, fx); if (e.gone) sound?.boom(away(e.pos), true); break;
    case 'bombs': stage.dropBombs(e.drops, e.fall); break;
  }
}
