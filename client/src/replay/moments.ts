/** Picks out the moments of a match worth watching again. */
import { type GameEvent, GROUND_ATTACK, GROUND_ID, GROUND_SITES, type GameMode, JETS, type MapId, MISSILES, type RosterEntry, SHIPS, type SkyId, type Snapshot, WEAPONS, dist, isGround, isSub } from '@levelflight/shared';
import { type FilmData, type Recorder, WINDOW } from './film.ts';

export interface Clip {
  /** Also when it was made, in ms. */
  id: number; title: string; about: string; map: MapId; sky: SkyId; /** Decided when storms came. */ front?: number; mode: GameMode;
  /** How special it is. */
  worth: number; /** The last time this pilot was shot down. Only kept for the match. */ lost: boolean;
  /** Seconds in the film where it happens, and to whom. */
  marks: number[]; stars: number[]; film: FilmData;
}
interface Mark { t: number; who: number; title: string; how: string; worth: number; from: number; plain: 'kill' | 'target' | 'other' }

const BEFORE = 5.5, AFTER = 3.4;
/** Moments closer together than this become one. */
const TOGETHER = 6;
/** Moments kept from one match. */
export const KEEP = 8;
const NAMES: Record<string, string> = { gun: 'gun', drone: 'kamikaze drone', strike: 'B-21 bombs', ...Object.fromEntries(WEAPONS.map((w) => [MISSILES[w].key, MISSILES[w].name.toLowerCase()])) };
export const weaponName = (w: string): string => NAMES[w] ?? '';
const far = (d: number): string => (d < 950 ? `${Math.max(1, Math.round(d / 50)) * 50} m` : `${(d / 1000).toFixed(1)} km`);

export class Moments {
  /** From this match, newest first. */
  clips: Clip[] = []; private open: Mark[] = []; private lost: Mark | null = null; private made = 0;
  /** A clip is ready. */
  onClip: (c: Clip) => void = () => {};
  clear(): void { this.clips = []; this.drop(); }
  /** Forget what has not become a clip yet. */
  drop(): void { this.open = []; this.lost = null; }

  /** Everything that happened this frame, after the recorder has it. */
  note(events: GameEvent[], snap: Snapshot, rec: Recorder, me: number, roster: RosterEntry[]): void {
    const t = rec.time, who = (id: number) => roster.find((r) => r.id === id), jet = (id: number) => snap.jets.find((j) => j.id === id);
    /** From just before the missile left, if it was one, but not so early that nothing happens. */
    const begin = (victim: number, by = me) => { const s = rec.shot(by, victim, t)?.steps[0].t; return Math.max(t - 11, Math.min(t - BEFORE, s === undefined ? t : s - 1.5)); };
    const put = (m: Omit<Mark, 't' | 'from'> & { from?: number }) => this.open.push({ from: t - BEFORE, ...m, t });
    for (const e of events) {
      if (e.t === 'kill' && e.killer === me && e.victim !== me) {
        const v = who(e.victim), a = jet(me), b = jet(e.victim), d = a && b ? dist(a.pos, b.pos) : 0, spec = v && JETS[v.type], bomber = e.victim === snap.escort?.bomber;
        put({ who: e.victim, title: `Shot down ${v?.ace ? 'the ace ' : ''}${v?.name ?? 'an enemy'}`, how: e.weapon === 'ground' ? 'Chased into the ground' : `${cap(weaponName(e.weapon) || 'gun')}${d ? `, ${far(d)}` : ''}`, plain: 'kill', from: begin(e.victim),
          worth: bomber ? 24 : spec?.uncrewed === 'drone' ? 2 : spec?.uncrewed ? 6 : 10 + (v?.ace ? 8 : 0) + (e.weapon === 'gun' ? 4 : 0) + (d > 4000 ? 3 : 0) + (b && b.pos.y < 200 ? 3 : 0) });
      } else if (e.t === 'sunk' && e.by === me && isSub(e.id)) put({ who: e.id, title: 'Sank a submarine', how: 'Carrier battle', plain: 'other', worth: 20, from: begin(e.id) });
      else if (e.t === 'sunk' && e.by === me) { const s = SHIPS.find((o) => o.id === e.id)!; put({ who: e.id, title: s.kind === 'carrier' ? `Sank the ${s.name}` : 'Sank a destroyer', how: 'Carrier battle', plain: 'other', worth: s.kind === 'carrier' ? 30 : 16, from: begin(e.id) }); }
      else if (e.t === 'razed' && e.by === me && isGround(e.id)) { const k = GROUND_ATTACK.targets[GROUND_SITES[e.id - GROUND_ID].kind]; put({ who: e.id, title: `Destroyed the ${k.name.toLowerCase()}`, how: 'Ground attack', plain: 'target', worth: 3 + k.points * 0.5, from: begin(e.id) }); }
      else if (e.t === 'trap' && e.id === me) put({ who: me, title: 'Landed on the carrier', how: 'Caught a wire', plain: 'other', worth: 7 });
      else if (e.t === 'finished' && e.id === me && e.place <= 3) put({ who: me, title: e.place === 1 ? 'Won the race' : `Finished ${e.place === 2 ? '2nd' : '3rd'}`, how: 'Canyon race', plain: 'other', worth: 16 - e.place * 2 });
      else if (e.t === 'kill' && e.victim === me && e.weapon !== 'ground' && e.weapon !== 'bounds') this.lost = { t, who: e.killer, title: `Shot down by ${who(e.killer)?.name ?? 'enemy defences'}`, how: cap(weaponName(e.weapon)), worth: 0, from: begin(me, e.killer), plain: 'other' };
    }
  }
  /** Once per frame: turns moments into clips when enough has been recorded after them, or at once with `now`. */
  update(rec: Recorder, info: { me: number; ammo: number[]; roster: RosterEntry[]; map: MapId; sky: SkyId; front: number; mode: GameMode }, now = false): void {
    const t = rec.time, last = this.open.at(-1);
    if (last && (now || t - last.t >= AFTER) && (now || t - last.t >= TOGETHER || t - this.open[0].from > WINDOW - TOGETHER - 2)) {
      const list = this.open, kills = list.filter((m) => m.plain === 'kill'), best = list.reduce((a, b) => (b.worth > a.worth ? b : a)), span = Math.max(1, Math.round(last.t - list[0].t)); this.open = [];
      const title = kills.length > 1 && best.plain === 'kill' ? `${kills.length} kills in ${span} seconds` : best.title, more = list.length - 1;
      const about = kills.length > 1 && best.plain === 'kill' ? kills.map((m) => m.title.replace(/^Shot down (the ace )?/, '')).join(', ') : `${best.how}${more ? `, and ${more} more` : ''}`;
      this.add(this.clip(rec, info, list, title, about, list.reduce((n, m) => n + m.worth, 0) + (kills.length - 1) * 4, false));
    }
    const l = this.lost; if (l && (now || t - l.t >= AFTER)) { this.lost = null; this.clips = this.clips.filter((c) => !c.lost); this.add(this.clip(rec, info, [l], l.title, l.how, 0, true)); }
  }
  private clip(rec: Recorder, i: { me: number; ammo: number[]; roster: RosterEntry[]; map: MapId; sky: SkyId; front: number; mode: GameMode }, list: Mark[], title: string, about: string, worth: number, lost: boolean): Clip {
    const film = rec.film(Math.min(...list.map((m) => m.from)), list.at(-1)!.t + AFTER, i.me, i.ammo, i.roster); this.made = Math.max(Date.now(), this.made + 1);
    return { id: this.made, title, about, map: i.map, sky: i.sky, front: i.front, mode: i.mode, worth, lost, marks: list.map((m) => m.t), stars: [...new Set(list.map((m) => m.who))], film: film.data() };
  }
  private add(c: Clip): void {
    this.clips.unshift(c); const best = this.clips.filter((o) => !o.lost).sort((a, b) => b.worth - a.worth).slice(0, KEEP); this.clips = this.clips.filter((o) => o.lost || best.includes(o)); if (this.clips.includes(c)) this.onClip(c);
  }
}
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
