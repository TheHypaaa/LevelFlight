/** A stretch of a match, kept so that it can be watched again. Nothing here draws or plays sound. */
import {
  type GameEvent, type MissileSnap, NO_TARGET, type RosterEntry, SHIPS, type Snapshot, Track, type Vec3, add, dist, isGround, isSub, SUB_ID, lerp3, norm, scale, siteCentre, sub, GROUND_ID, GROUND_SITES, SITE_ID, SITE_PLACES, isSite, v3,
} from '@levelflight/shared';

/** Samples kept in a second. More than a ghost needs, because kills are shown slowly and from close by. */
const RATE = 20;
/** Seconds that stay available. The longest moment has to fit. */
export const WINDOW = 28;

type Backdrop = Omit<Snapshot, 'jets' | 'missiles'>;
interface Step { t: number; pos: Vec3; dir: Vec3; target: number }
/** The way of one missile, bomb or rocket. */
export interface Flown { id: number; type: MissileSnap['type']; owner: number; steps: Step[] }
/** Plain data, so that a browser can store it. */
export interface FilmData { from: number; to: number; me: number; ammo: number[]; cast: RosterEntry[]; jets: [number, Uint8Array][]; missiles: Flown[]; events: { t: number; e: GameEvent }[]; backdrop: { t: number; s: Backdrop }[] }

const lastBy = <T extends { t: number }>(list: T[], t: number): number => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) lo = m + 1; else hi = m; } return lo - 1; };
/** Where a missile was, or null when it did not fly at that time. */
export function missileAt(m: Flown, t: number): Step | null {
  const i = lastBy(m.steps, t), a = m.steps[i], b = m.steps[i + 1]; if (!a) return null; if (!b) return t - a.t < 0.02 ? a : null;
  // Curved through its neighbours, or a camera close behind would twitch at every sample.
  const k = (t - a.t) / (b.t - a.t), p = m.steps[i - 1] ?? a, n = m.steps[i + 2] ?? b, va = scale(sub(b.pos, p.pos), (b.t - a.t) / Math.max(1e-3, b.t - p.t)), vb = scale(sub(n.pos, a.pos), (b.t - a.t) / Math.max(1e-3, n.t - a.t)), k2 = k * k, k3 = k2 * k;
  const pos = add(add(scale(a.pos, 2 * k3 - 3 * k2 + 1), scale(va, k3 - 2 * k2 + k)), add(scale(b.pos, 3 * k2 - 2 * k3), scale(vb, k3 - k2))); return { t, pos, dir: norm(lerp3(a.dir, b.dir, k)), target: a.target };
}

export class Film {
  readonly from: number; readonly to: number; readonly me: number; readonly ammo: number[]; readonly cast: Map<number, RosterEntry>;
  readonly jets: Map<number, Track>; readonly missiles: Flown[]; readonly events: { t: number; e: GameEvent }[]; private backdrop: { t: number; s: Backdrop }[];
  constructor(from: number, to: number, me: number, ammo: number[], cast: RosterEntry[], jets: Map<number, Track>, missiles: Flown[], events: { t: number; e: GameEvent }[], backdrop: { t: number; s: Backdrop }[]) {
    this.from = from; this.to = to; this.me = me; this.ammo = ammo; this.cast = new Map(cast.map((r) => [r.id, r])); this.jets = jets; this.missiles = missiles; this.events = events; this.backdrop = backdrop;
  }
  /** The match as it was at a time. */
  at(t: number): Snapshot {
    const jets = [...this.jets].flatMap(([id, k]) => { const p = k.at(t); return p ? [{ id, ...p }] : []; });
    const missiles = this.missiles.flatMap((m): MissileSnap[] => { const s = missileAt(m, t); return s ? [{ id: m.id, type: m.type, owner: m.owner, target: s.target, pos: s.pos, dir: s.dir }] : []; });
    const b = this.backdrop[Math.max(0, lastBy(this.backdrop, t))]; return { ...b.s, at: (b.s.at ?? b.s.tick) + (t - b.t) * 60, jets, missiles };
  }
  /** What happened after `a`, up to and including `b`. */
  between(a: number, b: number): GameEvent[] { return this.events.slice(lastBy(this.events, a) + 1, lastBy(this.events, b) + 1).map((x) => x.e); }
  /** Where somebody or something was: a jet, a ship or a ground target. Before and after its flight, where it was first and last seen. */
  where(id: number, t: number): Vec3 | null {
    const k = this.jets.get(id); if (k?.size) return k.at(Math.max(k.start, Math.min(k.end, t)))!.pos;
    const ship = SHIPS.find((s) => s.id === id); if (ship) return v3(ship.x, 22, ship.z);
    if (isSite(id)) { const p = SITE_PLACES[(id - SITE_ID) >> 1]; return p ? v3(p.pos.x, p.pos.y + 2, p.pos.z) : null; }
    if (isSub(id)) { const b = this.at(t).subs?.[id - SUB_ID]; return b ? { ...b.pos, y: Math.max(b.pos.y, 4) } : null; }
    return isGround(id) ? siteCentre(GROUND_SITES[id - GROUND_ID]) : null;
  }
  data(): FilmData { return { from: this.from, to: this.to, me: this.me, ammo: this.ammo, cast: [...this.cast.values()], jets: [...this.jets].map(([id, k]) => [id, k.pack()]), missiles: this.missiles, events: this.events, backdrop: this.backdrop }; }
  /** Null if the data is damaged or from another version of the game. */
  static read(d: FilmData): Film | null {
    try {
      const jets = new Map<number, Track>(); for (const [id, b] of d.jets) { const k = Track.unpack(b); if (!k) return null; jets.set(id, k); }
      const f = new Film(d.from, d.to, d.me, d.ammo, d.cast, jets, d.missiles, d.events, d.backdrop); f.at(d.from); f.at(d.to); return f;
    } catch { return null; }
  }
}

/** Remembers the last seconds of a match, as this pilot's screen showed them. */
export class Recorder {
  time = 0; private jets = new Map<number, Track>(); private missiles = new Map<number, Flown>(); private events: { t: number; e: GameEvent }[] = []; private backdrop: { t: number; s: Backdrop }[] = []; private sampled = -1; private trimmed = 0;
  clear(): void { this.time = 0; this.sampled = -1; this.trimmed = 0; this.jets.clear(); this.missiles.clear(); this.events = []; this.backdrop = []; }
  /** Once per drawn frame, with the time that passed in the match. */
  add(dt: number, snap: Snapshot, events: GameEvent[]): void {
    this.time += dt; const t = this.time; for (const e of events) this.events.push({ t, e }); if (dt <= 0) return;
    for (const j of snap.jets) { let k = this.jets.get(j.id); if (!k) this.jets.set(j.id, (k = new Track(RATE))); k.add(t, j); }
    const due = t - this.sampled >= 1 / RATE - 1e-3; if (due) { this.sampled = t; const { jets: _, missiles: __, ...s } = snap; this.backdrop.push({ t, s }); }
    for (const m of snap.missiles) {
      let k = this.missiles.get(m.id); if (k && (k.type !== m.type || k.owner !== m.owner || t - k.steps.at(-1)!.t > 1)) k = undefined; // Numbers are used again after a while
      const step = { t, pos: { ...m.pos }, dir: { ...m.dir }, target: m.target }; if (!k) { this.missiles.set(m.id, { id: m.id, type: m.type, owner: m.owner, steps: [step] }); continue; }
      // The newest place is always kept, so that a missile is seen right up to where it goes off.
      const s = k.steps; if (s.length > 1 && s.at(-1)!.t - s.at(-2)!.t < 1 / RATE - 1e-3) s[s.length - 1] = step; else s.push(step);
    }
    if (t - this.trimmed > 1) this.trim(t - WINDOW);
  }
  private trim(before: number): void {
    this.trimmed = this.time; for (const [id, k] of this.jets) if (k.end < before) this.jets.delete(id); else k.trim(before);
    for (const [id, m] of this.missiles) if (m.steps.at(-1)!.t < before) this.missiles.delete(id);
    this.events.splice(0, lastBy(this.events, before) + 1); this.backdrop.splice(0, Math.max(0, lastBy(this.backdrop, before)));
  }
  /** The earliest moment that can still be shown. */
  get start(): number { return this.backdrop[0]?.t ?? this.time; }
  /** A copy of part of it that no longer changes. */
  film(from: number, to: number, me: number, ammo: number[], cast: RosterEntry[]): Film {
    const a = Math.max(from, this.start), b = Math.min(to, this.time), jets = new Map<number, Track>();
    for (const [id, k] of this.jets) { const s = k.slice(a, b); if (s.size && s.start <= b && s.end >= a) jets.set(id, s); }
    const missiles = [...this.missiles.values()].filter((m) => m.steps[0].t <= b && m.steps.at(-1)!.t >= a).map((m) => ({ ...m, steps: [...m.steps] }));
    return new Film(a, b, me, [...ammo], cast.map((r) => ({ ...r })), jets, missiles, this.events.filter((x) => x.t >= a && x.t <= b), this.backdrop.slice(Math.max(0, lastBy(this.backdrop, a)), lastBy(this.backdrop, b) + 1));
  }
  /** The missile, bomb or rocket that hit `victim` at a time, if it was one. */
  shot(owner: number, victim: number, at: number): Flown | null { return shotIn([...this.missiles.values()], owner, victim, at, this.jets.get(victim)?.at(Math.min(at, this.jets.get(victim)!.end))?.pos); }
}

/** Picks the missile of `owner` that went off nearest to a place around a time. */
export function shotIn(missiles: Flown[], owner: number, victim: number, at: number, place?: Vec3 | null): Flown | null {
  let best: Flown | null = null, least = 260; // A jet moves on between the last sample and the news
  for (const m of missiles) {
    const end = m.steps.at(-1)!; if (m.owner !== owner || Math.abs(end.t - at) > 0.45) continue; if (end.target !== victim && end.target !== NO_TARGET) continue;
    const d = place ? dist(end.pos, place) : 0; if (d < least) { least = d; best = m; }
  }
  return best;
}
