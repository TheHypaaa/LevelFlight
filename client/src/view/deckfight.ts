/** The fight on foot on an enemy carrier: cover, the targets, soldiers, and the player's own hands. */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { type BoardingSnap, CARRIERS, COVER, DECK_HEIGHT, SHIPS, type GameEvent, type Quat, SITES, type SiteId, type Team, type Vec3, add, dist, fromDeck, v3 } from '@levelflight/shared';
import type { Effects } from './effects.ts';
import type { Ships } from './ships.ts';
import { FirstPerson, type Hands, Soldiers } from './soldiers.ts';

/** What a target is called in the file, where a charge lies beside it, and how big the fire is that is left of it. */
const LOOKS: Record<SiteId, { part: string; charge: Vec3; fire: number; spots: [number, number, number][] }> = {
  bombs: { part: 'Bombs', charge: v3(-3.3, 0, 0.6), fire: 0.3, spots: [[0.5, 0.6, 3], [-0.6, 0.6, -2.6]] },
  computers: { part: 'Computers', charge: v3(0.2, 0, 1.05), fire: 0.06, spots: [[-0.4, 1, 0]] },
  fuel: { part: 'Pumps', charge: v3(-1.7, 0, 0.4), fire: 0.36, spots: [[0, 0.9, 1.6]] },
};
interface Stand { team: Team; id: SiteId; whole: AbstractMesh[]; gone: AbstractMesh[]; charge: AbstractMesh[]; lamp: AbstractMesh[]; state: 'whole' | 'set' | 'gone' }

export class DeckFight {
  private soldiers: Soldiers; private hands: FirstPerson; private stands: Stand[] = []; private cover: { team: Team; mesh: AbstractMesh }[] = []; private time = 0; private ships: Ships; /** Everybody, for putting the own rifle's flash where its muzzle is. */ private first = false;
  constructor(scene: Scene, ships: Ships) { this.ships = ships; this.soldiers = new Soldiers(scene, 40); this.hands = new FirstPerson(scene); }

  /** Returns what throws shadows. */
  async load(): Promise<AbstractMesh[]> {
    const [parts] = await Promise.all([this.ships.bring('boarding.glb'), this.soldiers.load().then(() => this.hands.load()).catch((e) => console.warn('Could not load the soldiers', e))]), casters: AbstractMesh[] = [...this.soldiers.casters]; if (!parts) return casters;
    for (const c of CARRIERS) {
      const root = this.ships.roots.get(SHIPS.find((o) => o.kind === 'carrier' && o.team === c.team)!.id)!, put = (name: string, at: Vec3, yaw = 0, on = true): AbstractMesh[] => parts.filter((p) => p.name === name).map(({ m }) => { const i = m.createInstance(`deck-${name}`); i.parent = root as TransformNode; i.position.set(at.x, DECK_HEIGHT + at.y, at.z); i.rotation.y = yaw; i.isPickable = false; i.setEnabled(on); casters.push(i); return i; });
      for (const s of SITES) { const l = LOOKS[s.id], at = v3(s.x, 0, s.z), by = add(at, l.charge); this.stands.push({ team: c.team, id: s.id, whole: put(l.part, at), gone: put(`${l.part}_gone`, at, 0, false), charge: put('Charge', by, 0.4, false), lamp: put('Charge_light', by, 0.4, false), state: 'whole' }); }
      for (const o of COVER) for (const mesh of put(o.kind === 'crates' ? 'Crates' : 'Barrier', v3(o.x, 0, o.z), o.yaw ?? 0, false)) this.cover.push({ team: c.team, mesh });
    }
    return casters;
  }
  /** `own` is what the player's hands do, or null when nobody looks out of a soldier's eyes. */
  sync(snap: BoardingSnap | undefined, eye: Vec3, rot: Quat, own: Hands | null, dt: number, fx: Effects): void {
    this.time += dt; this.first = !!own; const foe = snap && ((1 - snap.team) as Team), show = (l: AbstractMesh[], on: boolean) => { for (const m of l) if (m.isEnabled(false) !== on) m.setEnabled(on); };
    for (const c of this.cover) show([c.mesh], c.team === foe);
    for (const s of this.stands) {
      const site = s.team === foe ? snap!.sites.find((o) => o.id === s.id) : undefined, state = (s.state = site?.state ?? 'whole'); show(s.whole, state !== 'gone'); show(s.gone, state === 'gone'); show(s.charge, state === 'set');
      show(s.lamp, state === 'set' && Math.sin(this.time * (site!.left < 3 ? 32 : 14)) > 0);
      if (state === 'gone' && dt > 0) { const l = LOOKS[s.id], at = SITES.find((o) => o.id === s.id)!, c = CARRIERS.find((o) => o.team === s.team)!; if (dist(site!.pos, eye) < 2500) for (const [x, y, z] of l.spots) fx.deckFire(fromDeck(c, v3(at.x + x, y, at.z + z)), l.fire, dt); }
    }
    this.soldiers.draw((snap?.soldiers ?? []).filter((s) => !(own && s.mine)).map((s) => ({ id: s.id, team: s.team, pos: s.pos, heading: s.heading, pose: { speed: s.speed, crouch: s.crouch, pitch: s.pitch, firing: s.firing, down: s.down < 0 ? undefined : s.down } })), eye, dt);
    if (own) this.hands.update(eye, rot, own, dt); else this.hands.show(false);
  }
  event(e: GameEvent, fx: Effects): void {
    if (e.t === 'shot') fx.round(e.mine && this.first ? this.hands.muzzle : e.from, e.to, e.hit, e.mine && this.first);
    else if (e.t === 'charge' && e.gone) fx.charge(e.pos, e.site === 'computers');
  }
  /** One of everything in front of the camera, so that it is ready when it is needed. */
  rehearse(eye: Vec3, rot: Quat): void {
    this.soldiers.draw([0, 1].flatMap((i) => [0, 1].map((k) => ({ id: 900 + i * 2 + k, team: i as Team, pos: add(eye, v3(i * 2 - 1, -1, k ? 60 : 8)), heading: 0, pose: { speed: 0, crouch: 0, pitch: 0, firing: false } }))), eye, 0.02);
    this.hands.update(eye, rot, { aim: 0, reload: 0, sprint: false, speed: 0, air: false, turnX: 0, turnY: 0, fired: false, busy: false, team: 0 }, 0.02);
  }
  clear(): void { this.soldiers.clear(); this.hands.show(false); }
}
