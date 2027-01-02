/**
 * How the ships fight back: the guns and missiles that keep attackers away from the carrier, in every mode.
 *
 * Ship axes: metres, x to starboard, y up from the waterline, z toward the bow.
 */
import { BOARDING } from './boarding.ts';
import { MODE, DT, leadPoint } from './flight.ts';
import { type MissileSpec, TORPEDO } from './combat.ts';
import { type Vec3, dist, len, norm, scale, sub, v3 } from './math.ts';
import { SHIP_ID, type ShipKind, onShip } from './ships.ts';
import type { Jet, World } from './world.ts';

export interface ShipMount { x: number; y: number; z: number; /** Middle of its arc of fire, in radians from the bow to starboard. */ facing: number }
export interface ShipArms {
  /** Close-in guns. */
  guns: ShipMount[];
  /** Hatches that missiles rise from. Empty for a ship without them. */
  cells: Vec3[];
}
/** Matches the Gun_ nodes and hatches of the ship models. */
export const SHIP_ARMS: Record<ShipKind, ShipArms> = {
  carrier: { guns: [{ x: 24.5, y: 18.5, z: 101, facing: 0.9 }, { x: -28, y: 17.5, z: -153, facing: -2.2 }, { x: 40, y: 19.3, z: -110, facing: 1.6 }], cells: [] },
  destroyer: {
    guns: [{ x: 4.9, y: 18.5, z: -44, facing: 2.2 }, { x: -4.9, y: 18.5, z: -44, facing: -2.2 }],
    cells: [v3(3.1, 9.8, 58), v3(-3.1, 9.8, 58), v3(4.7, 9.8, 48.8), v3(-4.7, 9.8, 48.8), v3(5.8, 9.8, 39.6), v3(-5.8, 9.8, 39.6), v3(6.4, 8.6, -64.6), v3(-6.4, 8.6, -64.6)],
  },
};

/** Tuned to make a run at a carrier dangerous without shutting jets out. Change these per mode if needed. */
export const SHIP_DEFENCE = {
  gun: {
    /** Metres, seconds of fire, seconds between bursts, half the arc in radians. */
    range: 1250, burst: 1.1, pause: 2.4, arc: 2.3,
    /** Damage of one hit, and how many tries a second to land one. */
    damage: 4, rate: 10,
    /** Chance of each try at point-blank range against a jet flying straight. */
    aim: 0.3,
    /** Chance for a burst to stop a missile that is heading for a ship. */
    intercept: 0.1,
  },
  /** Rises from its hatch, tips over toward the target and chases it. Flares and hard turns beat it. */
  missile: { key: 'radar', class: 'missile', targets: ['air'], groundDamage: 0, blast: 0, boom: 'missile', name: 'Ship missile', short: 'SAM', code: 'SAM', lockCone: 180, lockRange: 3800, lockTime: 2.5, maxSpeed: 780, accel: 330, burnTime: 4, life: 9, turnRate: 0.55, damage: 36, fuse: 15, flareChance: 0.75, reload: 16, shipDamage: 0, boost: 1.1 } satisfies MissileSpec,
  /** Nearer than this the guns take over. */
  missileMin: 700,
  /** Metres from the carrier inside which destroyers fire at jets. */
  umbrella: 4200,
};

interface GunState { left: number; wait: number; target: number; at: number }
export interface ShipCrew { guns: GunState[]; reload: number; lock: number; target: number; cell: number }
export const newCrew = (kind: ShipKind, random: () => number): ShipCrew => ({
  guns: SHIP_ARMS[kind].guns.map(() => ({ left: 0, wait: random() * 2, target: 255, at: 0 })), reload: random() * SHIP_DEFENCE.missile.reload, lock: 0, target: 255, cell: 0,
});

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Nobody fires at something that is about to touch down on their own carrier. */
const overOwnDeck = (w: World, j: Jet): boolean => { const c = w.carrier(j.team ? 0 : 1), p = j.flight.pos; return p.y < BOARDING.skim.height && Math.hypot(p.x - c.x, p.z - c.z) < 220; };
/** One tick of every ship's weapons. */
export function stepShipGuns(w: World, crews: Map<number, ShipCrew>, random: () => number): void {
  if (w.phase !== 'live' || w.training || !w.shipsFire) return;
  const D = SHIP_DEFENCE, G = D.gun, M = D.missile;
  for (const s of w.ships) {
    if (s.sunkAt !== null) continue;
    let crew = crews.get(s.id); if (!crew) crews.set(s.id, (crew = newCrew(s.kind, random)));
    const arms = SHIP_ARMS[s.kind], foes = [...w.jets.values()].filter((j) => j.alive && j.team !== s.team && j.flight.mode === MODE.air && w.time >= j.protectUntil && Math.hypot(j.flight.pos.x - s.x, j.flight.pos.z - s.z) < M.lockRange + 200);
    arms.guns.forEach((mount, i) => {
      const g = crew.guns[i]; g.wait -= DT;
      if (g.left <= 0 && (g.wait > 0 || (w.tick + i * 3) % 10)) return;
      const from = onShip(s, v3(mount.x, mount.y, mount.z)), sees = (p: Vec3) => dist(p, from) < G.range && Math.abs(wrap(Math.atan2(p.x - from.x, p.z - from.z) - s.heading - mount.facing)) < G.arc && w.terrain.clear(from.x, from.y, from.z, p.x, p.y, p.z);
      if (g.left <= 0) {
        // A missile on its way to a ship comes first.
        const inbound = w.missiles.find((m) => m.team !== s.team && m.type !== TORPEDO && m.target >= SHIP_ID && m.target < 255 && !m.lost && sees(m.pos));
        let best = Infinity; g.target = 255; for (const j of foes) { const d = dist(j.flight.pos, from); if (d < best && sees(j.flight.pos)) { best = d; g.target = j.id; } }
        if (inbound) {
          w.events.push({ t: 'shipGun', ship: s.id, gun: i, target: 255, at: { ...inbound.pos }, vel: scale(inbound.dir, inbound.speed), time: G.burst * 0.6 }); g.wait = G.pause * 0.6;
          if (random() < G.intercept) { w.missiles = w.missiles.filter((m) => m !== inbound); w.events.push({ t: 'boom', kind: 'missile', pos: { ...inbound.pos } }); }
          return;
        }
        if (g.target === 255) { g.wait = 0.2; return; }
        g.left = G.burst; g.at = 0; const f = w.jets.get(g.target)!.flight; w.events.push({ t: 'shipGun', ship: s.id, gun: i, target: g.target, at: { ...f.pos }, vel: { ...f.vel }, time: G.burst });
      }
      g.left -= DT; if (g.left <= 0) g.wait = G.pause * (0.8 + random() * 0.5);
      if ((g.at += DT) < 1 / G.rate) return; g.at -= 1 / G.rate;
      const j = w.jets.get(g.target); if (!j?.alive || !sees(j.flight.pos)) { g.left = 0; g.wait = G.pause * 0.5; return; }
      // Distance, crossing speed and hard turns all make a miss likelier.
      const d = dist(j.flight.pos, from), away = norm(sub(j.flight.pos, from)), v = j.flight.vel, closing = Math.abs(v.x * away.x + v.y * away.y + v.z * away.z) / Math.max(1, len(v));
      const chance = G.aim * (w.boards && j.spec.tiltrotor && j.flight.pos.y < BOARDING.skim.height ? BOARDING.skim.aim : 1) * (1 - d / G.range) * (0.35 + 0.65 * closing) / (1 + Math.max(0, Math.abs(j.flight.g) - 2) * 0.22);
      if (random() < chance * (w.boards && j.spec.tiltrotor && overOwnDeck(w, j) ? 0 : 1)) { w.events.push({ t: 'boom', kind: 'bullet', pos: { ...j.flight.pos } }); w.damage(j, G.damage, s.id, 'gun'); }
    });

    if (!arms.cells.length) continue;
    crew.reload -= DT; if (w.tick % 6) continue;
    const lead = w.ships.find((c) => c.kind === 'carrier' && c.team === s.team) ?? s, cell = onShip(s, arms.cells[crew.cell % arms.cells.length]);
    const good = foes.filter((j) => { const p = j.flight.pos, d = dist(p, cell); return d > D.missileMin && d < M.lockRange * (1 - w.stealthOf(j) * 0.4) && p.y > 45 && Math.hypot(p.x - lead.x, p.z - lead.z) < D.umbrella; });
    // Whoever is closest to the carrier is the biggest threat.
    const near = (j: (typeof good)[number]) => Math.hypot(j.flight.pos.x - lead.x, j.flight.pos.z - lead.z);
    const t = good.sort((a, b) => near(a) - near(b)).find((j) => !w.missiles.some((m) => m.target === j.id && m.owner >= SHIP_ID && m.owner < 255) && w.terrain.clear(cell.x, cell.y + 30, cell.z, j.flight.pos.x, j.flight.pos.y, j.flight.pos.z));
    if (!t) { crew.lock = 0; crew.target = 255; continue; }
    if (crew.target !== t.id) { crew.target = t.id; crew.lock = 0; }
    if ((crew.lock += DT * 6) < M.lockTime || crew.reload > 0) continue;
    crew.lock = 0; crew.reload = M.reload; crew.cell++;
    w.launchShipMissile(s, cell, t);
  }
}

/** Where to point a barrel so its rounds meet a moving target. */
export const gunAim = (from: Vec3, at: Vec3, vel: Vec3, speed: number): Vec3 => norm(sub(leadPoint(from, v3(), at, vel, speed), from));
