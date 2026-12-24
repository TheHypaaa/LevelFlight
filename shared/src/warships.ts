/**
 * What the ships are and how they fight: where the escorts sail, the boxes that stop bullets and
 * missiles, and the weapons that keep attackers away from the carrier.
 *
 * Ship axes: metres, x to starboard, y up from the waterline, z toward the bow.
 */
import { MODE, DT, leadPoint } from './flight.ts';
import type { MissileSpec } from './combat.ts';
import { JETS } from './jets.ts';
import { CARRIERS, type Team } from './map.ts';
import { type Vec3, dist, len, norm, qAxis, rotate, scale, sub, v3 } from './math.ts';
import type { World } from './world.ts';

export type ShipKind = 'carrier' | 'destroyer';
/** Destroyers around each carrier, in the carrier's axes: one ahead to starboard, one astern to port, clear of the landing pattern. */
export const ESCORT_OFFSETS: { x: number; z: number; turn: number }[] = [{ x: 700, z: 380, turn: 0 }, { x: -620, z: -300, turn: 0 }];

/** x, y, z is the middle of the underside; w, h, l the full width, height and length. */
export interface ShipBox { x: number; y: number; z: number; w: number; h: number; l: number }
export const SHIP_BOXES: Record<ShipKind, ShipBox[]> = {
  carrier: [
    { x: 0, y: 0, z: 0, w: 41, h: 14, l: 318 },
    { x: -2, y: 14, z: -40, w: 74, h: 6, l: 248 }, { x: -1, y: 14, z: 125, w: 32, h: 6, l: 82 },
    { x: 23.5, y: 20, z: -90.5, w: 15, h: 24, l: 27 }, { x: 23.5, y: 44, z: -90.5, w: 7, h: 18, l: 7 },
  ],
  destroyer: [{ x: 0, y: 0, z: 0, w: 22, h: 9, l: 184 }, { x: 0, y: 9, z: -9, w: 16, h: 20, l: 58 }],
};

export interface ShipMount { x: number; y: number; z: number; /** Middle of its arc of fire, in radians from the bow to starboard. */ facing: number }
export interface ShipArms {
  /** Close-in guns. */
  guns: ShipMount[];
  /** Hatches that missiles rise from. Empty for a ship without them. */
  cells: Vec3[];
}
export const SHIP_ARMS: Record<ShipKind, ShipArms> = {
  carrier: { guns: [{ x: 23, y: 18, z: 99, facing: 0.9 }, { x: -26, y: 18, z: -152, facing: -2.2 }, { x: 29, y: 18, z: -160, facing: 2.4 }], cells: [] },
  destroyer: {
    guns: [{ x: 5, y: 18, z: -44, facing: 2.2 }, { x: -5, y: 18, z: -44, facing: -2.2 }],
    cells: [v3(8.6, 9.6, 48), v3(-8.6, 9.6, 48), v3(8.8, 9.6, 30), v3(-8.8, 9.6, 30), v3(8.4, 9.6, -52), v3(-8.4, 9.6, -52)],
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
    aim: 0.42,
    /** Chance for a burst to stop a missile that is heading for a ship. */
    intercept: 0.34,
  },
  /** Rises from its hatch, tips over toward the target and chases it. Flares and hard turns beat it. */
  missile: { name: 'Ship missile', short: 'SAM', lockCone: 180, lockRange: 3800, lockTime: 2.5, maxSpeed: 780, accel: 330, burnTime: 4, life: 9, turnRate: 0.55, damage: 40, fuse: 15, flareChance: 0.75, reload: 11, boost: 1.1 } satisfies MissileSpec,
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

export interface FleetShip { id: number; kind: ShipKind; team: Team; name: string; x: number; z: number; heading: number }
/** Target ids from here up are ships. */
export const SHIP_ID = 200;
const NAMES = [['Resolute', 'Sentinel', 'Halberd'], ['Vanguard', 'Bulwark', 'Partisan']];
/** Each carrier followed by its destroyers, in the order of their ids. */
export function fleet(): FleetShip[] {
  let id = SHIP_ID;
  return CARRIERS.flatMap((c) => {
    const spin = qAxis(v3(0, 1, 0), c.heading), base = { team: c.team }, own: FleetShip[] = [{ ...base, id: id++, kind: 'carrier', name: c.name, x: c.x, z: c.z, heading: c.heading }];
    ESCORT_OFFSETS.forEach((o, i) => { const p = rotate(spin, v3(o.x, 0, o.z)); own.push({ ...base, id: id++, kind: 'destroyer', name: NAMES[c.team][i + 1], x: c.x + p.x, z: c.z + p.z, heading: c.heading + o.turn }); });
    return own;
  });
}
/** A point in a ship's axes, in the world. */
export function onShip(s: { x: number; z: number; heading: number }, p: Vec3): Vec3 { const r = rotate(qAxis(v3(0, 1, 0), s.heading), p); return v3(s.x + r.x, r.y, s.z + r.z); }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** One tick of every ship's weapons. */
export function stepShipGuns(w: World, ships: FleetShip[], crews: Map<number, ShipCrew>, random: () => number): void {
  if (w.phase !== 'live' || w.training) return;
  const D = SHIP_DEFENCE, G = D.gun, M = D.missile;
  for (const s of ships) {
    let crew = crews.get(s.id); if (!crew) crews.set(s.id, (crew = newCrew(s.kind, random)));
    const arms = SHIP_ARMS[s.kind], foes = [...w.jets.values()].filter((j) => j.alive && j.team !== s.team && j.flight.mode === MODE.air && w.time >= j.protectUntil && Math.hypot(j.flight.pos.x - s.x, j.flight.pos.z - s.z) < M.lockRange + 200);
    arms.guns.forEach((mount, i) => {
      const g = crew.guns[i]; g.wait -= DT;
      if (g.left <= 0 && (g.wait > 0 || (w.tick + i * 3) % 10)) return;
      const from = onShip(s, v3(mount.x, mount.y, mount.z)), sees = (p: Vec3) => dist(p, from) < G.range && Math.abs(wrap(Math.atan2(p.x - from.x, p.z - from.z) - s.heading - mount.facing)) < G.arc && w.terrain.clear(from.x, from.y, from.z, p.x, p.y, p.z);
      if (g.left <= 0) {
        // A missile on its way to a ship comes first.
        const inbound = w.missiles.find((m) => m.team !== s.team && m.target >= SHIP_ID && m.target < 255 && !m.lost && sees(m.pos));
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
      const chance = G.aim * (1 - d / G.range) * (0.35 + 0.65 * closing) / (1 + Math.max(0, Math.abs(j.flight.g) - 2) * 0.22);
      if (random() < chance) { w.events.push({ t: 'boom', kind: 'bullet', pos: { ...j.flight.pos } }); w.damage(j, G.damage, s.id, 'gun'); }
    });

    if (!arms.cells.length) continue;
    crew.reload -= DT; if (w.tick % 6) continue;
    const lead = ships.find((c) => c.kind === 'carrier' && c.team === s.team) ?? s, cell = onShip(s, arms.cells[crew.cell % arms.cells.length]);
    const good = foes.filter((j) => { const p = j.flight.pos, d = dist(p, cell); return d > D.missileMin && d < M.lockRange * (1 - JETS[j.type].stealth * 0.4) && p.y > 45 && Math.hypot(p.x - lead.x, p.z - lead.z) < D.umbrella; });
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
