import '@fontsource-variable/inter/wght.css';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import '@fontsource/big-shoulders-stencil/700.css';
import '@fontsource/big-shoulders-stencil/800.css';
import './style.css';
import {
  DT, isLarge, type Spell, handling, FUEL, NO_LIMIT, BATTERY_ID, nextRung, type RaceSnap, type MissionSnap, COURSES, COURSE_IDS, AWARDS, type Award, weaponLock, isSub, subTeam, type Snapshot, SUB, SUB_NAMES, Tally, allowedLoadout, CARRIERS, CATAPULTS, ACES, DIFFICULTIES, GAME_MODES, MAPS, MAP_IDS, type GameMode, type MapId, SKY_IDS, type SkyId, SHIP_ID, SITE_ID, SITE_NAMES, isSite, SHIPS, useMap, GEAR_HEIGHT, WIDE_POINTS, standsAt, BOMB, MODE, type Mishap, MISSILES, cleanLoadout, preset, type GameEvent, JETS, FLYABLE, winged, forward, type OnFoot, type PilotJet, type JetId, NO_TARGET, type RosterEntry, TEAM_NAMES, type Team, Terrain, type Vec3, GhostRun, add, addScaled, dist, dot, footing, len, lerp3, lookRotation, norm, qAxis, qMul, right, scale, sub, v3, groundIn, BASE_NAMES, GROUND_ATTACK, GROUND_BASES, GROUND_ID, GROUND_SITES, isGround, MISSIONS, type MissionId,
} from '@levelflight/shared';
import { type Finished, foesAt, opponents } from '@levelflight/shared';
import { label, say as sayKey } from './bindings.ts';
import { Campaign, orders } from './campaign.ts';
import { Contacts } from './contacts.ts';
import { DailyUi, praise } from './daily.ts';
import { LadderUi } from './ladder.ts';
import { Controls, type Settings } from './controls.ts';
import { bestOn, loadGhost, record, saveGhost } from './records.ts';
import { lapTime, nth } from './racehud.ts';
import { Hangar, points } from './hangar.ts';
import { happen } from './happen.ts';
import { Recorder } from './replay/film.ts';
import { KillCam } from './replay/killcam.ts';
import { Moments } from './replay/moments.ts';
import { Shelf } from './replay/shelf.ts';
import { Theatre } from './replay/theatre.ts';
import { ProfileStore } from './profile.ts';
import { Hud, nearestThreat } from './hud.ts';
import { type Frame, LocalSession, NetSession, type Session, type Ticket } from './session.ts';
import type { Hands } from './view/soldiers.ts';
import { exchange, invitedTo, rememberMatch, wasHosting } from './net.ts';
import type { Door } from './wire.ts';
import { OnlineUi } from './online.ts';
import { FRIEND, RED, YELLOW } from './look.ts';
import { Radio } from './radio.ts';
import { type Heard, Sound, type Surroundings } from './audio.ts';
import { TouchPad, goFullscreen } from './touch.ts';
import { Tutorial } from './tutorial.ts';
import { Ui, el } from './ui.ts';
import { automatic, LEVELS, type Level, slower, thisDevice } from './device.ts';
import { useLite } from './view/assets.ts';
import { SEATS, sightsOf } from './view/cockpit.ts';
import { pictureFor, Stage } from './view/stage.ts';
import { Structures } from './view/structures.ts';
import { type Surfaces, loadSurfaces } from './view/textures.ts';

const saved = (() => { try { return JSON.parse(localStorage.getItem('levelflight') ?? '{}') as Partial<Settings>; } catch { return {}; } })();
/** The mode being played, or picked in the menu. */
const modeNow = (): GameMode => session?.mode ?? (campaign.open ? MISSIONS[campaign.id].mode : ladder.open ? ladder.next.mode : settings.mode);
/** The map that the menu's choices lead to. */
const mapPicked = (): MapId => (settings.mode === 'race' ? COURSES[settings.course].map : settings.map);
/** Whether the menu's choices lead to a time trial. */
const alone = () => settings.mode === 'race' && settings.trial;
/** What a jet carries in a mode, leaving out what is still locked. */
const loadout = (mode: GameMode = modeNow(), id = settings.jet as JetId) => allowedLoadout(profile.data, id, mode, cleanLoadout(id, settings.loadouts[`${id}:${mode}`], mode));
/** The setting before there was an automatic one. Medium was what everybody started with, so it says nothing. */
const was = (saved as { quality?: string }).quality;
const query = new URLSearchParams(location.search);
const settings: Settings = { sensitivity: 1, invert: false, volume: 0.6, radio: 0.8, name: '', server: '', method: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', autoLevel: true, aimHelp: true, trained: false, takeoff: 'manual', killCam: true, loadouts: {}, ...saved, graphics: ['auto', ...LEVELS].includes(saved.graphics!) ? saved.graphics! : was === 'low' || was === 'high' ? was : 'auto', sides: saved.sides === 'against' ? 'against' : 'together', difficulty: DIFFICULTIES.includes(saved.difficulty!) ? saved.difficulty! : 'normal', mode: GAME_MODES.includes(saved.mode!) ? saved.mode! : 'dogfight', map: MAP_IDS.includes(saved.map!) ? saved.map! : 'isles', course: COURSE_IDS.includes(saved.course!) ? saved.course! : 'grand', trial: saved.trial === true, ghost: saved.ghost !== false, sky: SKY_IDS.includes(saved.sky!) ? saved.sky! : 'day', jet: FLYABLE.includes(saved.jet as JetId) ? saved.jet! : 'raptor' };
const save = () => { try { localStorage.setItem('levelflight', JSON.stringify(settings)); } catch { /* private browsing */ } };

const device = thisDevice(), SLOW = 'levelflight-slow', asked = LEVELS.find((l) => l === query.get('quality'));
const automaticNow = (): Level => { try { return automatic(device, JSON.parse(localStorage.getItem(SLOW) ?? 'null'), Date.now()); } catch { return automatic(device, null, 0); } };
/** How much to draw: as the address says, as the player picked, or what suits the device. */
const level = (): Level => asked ?? (settings.graphics === 'auto' ? automaticNow() : settings.graphics);

const profile = new ProfileStore(); let tally = new Tally();
const canvas = document.getElementById('view') as HTMLCanvasElement;
/** The radar plane's voice has been sent for. */
let heardPlane = false;
const sound = new Sound(); sound.setVolume(settings.volume); sound.setRadio(settings.radio); const radio = new Radio((start, length, sheet) => sound.voice(start, length, sheet));
const controls = new Controls(canvas, settings), touchPad = new TouchPad(controls), calm = matchMedia('(prefers-reduced-motion: reduce)'); let lessons: Tutorial | null = null;
const contacts = new Contacts();
/** Aces that have introduced themselves in this match. */
const met = new Set<string>();
let session: Session | null = null, stage: Stage, hud: Hud, terrain: Terrain, surfaces: Surfaces, /** While another map is being built. */ building = false; const terrains = new Map<MapId, Terrain>();
let closeUp = 0, paused = false, wasAlive = false, clock = 0, streak = 0, bomberBy = -1, briefedAt = -99, deathCam: { pos: Vec3; vel: Vec3; look: Vec3; away: Vec3; killer: number } | null = null, frame: Frame | null = null;

const ui = new Ui(settings, {
  learn: () => { sound.start(); controls.capture(); void travel('isles', 'day').then(() => { const jet = winged(settings.jet as JetId), s = new LocalSession(terrain, settings.name.trim() || 'You', jet, 0, true, 'dogfight', 'day', undefined, profile.fit(jet)); begin(s); lessons = new Tutorial(s.world, s.myId, controls, terrain); hud.training = controls.lessons = true; }).catch(stuck); },
  skip: () => controls.pressed.add('skip'), padName: () => controls.padName,
  solo, mode: modeNow,
  online: () => { sound.start(); online.open(); },
  loadout: (id) => loadout(modeNow(), id), locked: (id, store, mode) => weaponLock(profile.data, id, store, mode),
  jet: (id) => { if (!session) return; if (lessons) { session.setJet(id, preset(id, 'air'), profile.fit(id)); return; } const waiting = !frame?.me?.alive || frame.me.mode !== MODE.air; session.setJet(id, loadout(), profile.fit(id)); if (!waiting) ui.toast(`Next flight: ${JETS[id].name}${JETS[id].helicopter ? '' : ', with your loadout for it'}.`); },
  changed: () => { sound.setVolume(settings.volume); sound.setRadio(settings.radio); save(); },
  automatic: automaticNow,
  graphics: () => { if (level() === stage.level) return; if (session) ui.toast('The new graphics start with your next match.'); else void travel(stage.map, stage.sky).catch(stuck); },
  resume: () => setPaused(false), quit: () => leave(tally.total && !lessons ? `You earned ${points(tally.total)}.` : ''), click: () => sound.click(),
  hangar: () => { ui.menu(false); hangar.enter(); }, replays: () => void theatre.enter(), points: () => profile.data.points,
  campaign: () => { ui.menu(false); campaign.enter(); }, progress: () => campaign.progress,
  ladder: () => { ui.menu(false); ladder.enter(); }, standing: () => ladder.standing, daily: () => { ui.menu(false); daily.enter(); }, today: () => daily.progress,
});
/** A match on this device, as picked in the menu. */
function solo(): void { sound.start(); controls.capture(); void travel(mapPicked(), settings.sky).then(() => begin(new LocalSession(terrain, settings.name.trim() || 'You', settings.jet as JetId, alone() ? 0 : 5, false, settings.mode, settings.sky, loadout(), profile.fit(settings.jet as JetId), { difficulty: settings.difficulty, course: settings.course, trial: alone() }))).catch(stuck); }
const hangar = new Hangar(ui, settings, profile, { changed: save, closed: () => ui.menu(true) });
const campaign = new Campaign(ui, settings, profile, { changed: save, closed: () => ui.menu(true), fly: flyMission });
const ladder = new LadderUi(ui, settings, profile, { changed: save, closed: () => ui.menu(true), fly: () => void flyRanked() });
const daily = new DailyUi(ui, settings, profile, { changed: save, closed: () => ui.menu(true), solo, ladder: () => ladder.enter() });
/** The next match of the ladder, against enemies as good as the pilot's rating. */
async function flyRanked(): Promise<void> {
  const { mode, map, sky } = ladder.next, jet = settings.jet as JetId, rating = profile.data.ladder.rating; sound.start(); controls.capture(); if (!(await ladder.claim())) { controls.release(); ladder.enter(); ui.toast('You are already flying a ladder match in another tab.'); return; }
  try { await travel(map, sky); } catch (e) { ladder.free(); stuck(e); ladder.enter(); return; }
  ladder.close(); ladder.begin(); begin(new LocalSession(terrain, settings.name.trim() || 'You', jet, 5, false, mode, sky, loadout(mode, jet), profile.fit(jet), { level: foesAt(rating), rivals: opponents(rating) }));
}
/** Everything stands still behind the sheet at the end of a flight. */
function halt(s: LocalSession): void { s.paused = true; controls.active = false; controls.release(); ui.padReset(); radio.clear(); sound.voice(); hud.marker = null; stage.placeRing(null); }
/** Tell the pilot about challenges that are done. */
function cheer(f: Finished[]): void { if (!f.length) return; ui.toast(praise(f), 6000); sound.kill(); for (const x of f) hud.push([[x.run ? 'All three challenges' : 'Daily challenge', '#c9d6df'], [`+${points(x.points)}`, YELLOW]], clock); }
function flyMission(id: MissionId): void {
  const m = MISSIONS[id], jet = winged(settings.jet as JetId); sound.start(); sound.story(); controls.capture();
  void travel(m.map, m.sky).then(() => { campaign.close(); ui.set('debrief', null); ui.pause(false); begin(new LocalSession(terrain, settings.name.trim() || 'You', jet, 0, false, m.mode, m.sky, loadout(m.mode, jet), profile.fit(jet), { mission: id, difficulty: settings.difficulty })); }).catch(stuck);
}
/** The flight is over: what it brought, and where to go from here. */
function debrief(s: LocalSession, m: MissionSnap): void {
  halt(s); campaign.debrief(m, tally.total, earnings(), { next: (id) => { leave(); ui.menu(false); campaign.enter(id); }, leave: () => leave() });
}

/** The last seconds of the match, the moments worth keeping, and the two ways to watch them. */
const recorder = new Recorder(), moments = new Moments(), shelf = new Shelf(), killCam = new KillCam(recorder, sound, ui);
const theatre = new Theatre(canvas, ui, sound, {
  recent: () => moments.clips, shelf, stage: () => stage, terrain: () => terrain, playing: () => !!session, travel: (c) => travel(c.map, c.sky), failed: (e) => stuck(e),
  closed: () => { if (session) document.querySelector<HTMLElement>('.sheet .primary')?.focus(); },
});
moments.onClip = (c) => { if (!c.lost) void shelf.add(c); };

const online = new OnlineUi(ui, settings, { join: joinOnline, back: () => { rememberMatch(null); ui.menu(true); }, changed: () => save() });
async function joinOnline(ticket: Ticket, status: (text: string) => void, signal: AbortSignal): Promise<void> {
  sound.start(); controls.capture();
  try {
    const s = await NetSession.join(settings.name.trim() || 'Pilot', settings.jet as JetId, loadout, profile.fit(settings.jet as JetId), ticket, status, signal);
    try { await travel(s.map, s.sky); s.under(stage.environment.weather); } catch (e) { s.leave(); throw e; }
    if (signal.aborted) { s.leave(); return; }
    online.close(); begin(s); rememberMatch(s.code, s.hosting); stayAwake(); if ('friends' in ticket) setPaused(true, true);
  } catch (e) { controls.release(); throw e; }
}
/** Keep a phone's screen on during a match with others. A sleeping host would stop it for everyone. */
function stayAwake(): void { if (session?.online && !document.hidden) navigator.wakeLock?.request('screen').then((l) => { awake = l; if (!session?.online) letSleep(); }, () => { /* not allowed, such as on low battery */ }); }
let awake: WakeLockSentinel | null = null; const letSleep = () => { void awake?.release().catch(() => {}); awake = null; };
/** Opened through an invite link, or `lost` the match this page was in. */
function answerInvite(lost = '', early?: Promise<Door>): void {
  const code = invitedTo(); if (!code || session || building) return;
  if (wasHosting(code)) online.reopen(code); else online.invited(code, lost, early);
}
const stuck = (e: unknown) => { console.error(e); building = false; controls.release(); ui.loading(null); ui.toast('That map could not be loaded. Reload the page and try again.', 7000); };
/** Build the world for a map under a sky, unless it is already there. */
async function travel(map: MapId, sky: SkyId): Promise<void> {
  if (building) return; const detail = level(), picture = pictureFor(detail, device.phone); if (stage?.map === map && stage.sky === sky && stage.level === detail) { useMap(map); return; }
  building = true; ui.loading(`Heading for ${MAPS[map].name}${{ day: '', sunset: ' at sunset', night: ' by night', storm: ' in a storm', changing: ' under changing skies' }[sky]}`); await new Promise((r) => setTimeout(r, 40));
  useLite(picture.lite); if (surfaces?.size !== picture.ground) surfaces = await loadSurfaces(picture.ground);
  terrain = terrains.get(map) ?? new Terrain(map); terrains.set(map, terrain); const old = stage as Stage | undefined; old?.dispose();
  stage = new Stage(canvas, terrain, detail, device.phone, surfaces, old?.engine, sky); await stage.loadModels(settings.jet as JetId, profile.fit(settings.jet as JetId).paint); await stage.warmUp(settings.jet as JetId, () => ui.loading('Preparing the graphics. This takes longer the first time'));
  const st = stage; st.onStruggle = () => { const note = slower(st.level, Date.now()); if (note && !asked && settings.graphics === 'auto') try { localStorage.setItem(SLOW, JSON.stringify(note)); } catch { /* private browsing */ } };
  st.wrecks.onImpact = (kind, at) => { st.effects.boom(kind, at, st.camera.position); if (!st.hushed) sound.boom(dist(at, st.camera.position), kind === 'ground'); };
  st.environment.onStrike = (path) => { st.effects.bolt(path); if (session && !paused) sound.thunder(Math.hypot(path[0].x - st.camera.position.x, path[0].z - st.camera.position.z)); };
  const net = hud?.showNet ?? (query.has('net') || import.meta.env.DEV); hud = new Hud(document.getElementById('hud') as HTMLCanvasElement, stage.environment.mapImage, terrain); hud.showNet = net;
  menuShot(); await Promise.race([stage.scene.whenReadyAsync(true), new Promise((r) => setTimeout(r, 3000))]); menuShot(); building = false; ui.loading(null); void st.loadRest(settings.jet as JetId);
}
function begin(s: Session): void {
  if (settings.method === 'touch') goFullscreen(); lessons = null; controls.lessons = false; hud.training = false; ui.graduate(false); ui.coach(null); controls.pressed.clear();
  recorder.clear(); moments.clear(); session = s; tally = new Tally(); frame = null; streak = 0; briefedAt = -99; met.clear(); wasAlive = false; deathCam = null; paused = false; stage.environment.weather.plan(s.weather.seed); stage.clearJets(); forecast(s, 0); contacts.clear(); radio.clear(); hud.reset(); follow(s); ui.menu(false); daily.begin({ mode: s.mode, map: s.map, sky: s.sky, ladder: ladder.flying }); controls.active = true; controls.capture(); canvas.focus();
  warned = false;
}
/** Record the pilot's laps in a race on this device, and bring their ghost to a time trial. Online the clock and the jet are not in step, so there only times are kept. */
function follow(s: Session): void {
  const race = s instanceof LocalSession ? s.world.race : null; controls.trial = !!race?.trial; if (!race) return;
  const g = loadGhost(race.course); hud.ghost = new GhostRun(race.course, g); hud.best = bestOn(race.course.id).lap; hud.showGhost = settings.ghost; if (race.trial && settings.ghost) stage.phantom.ready(g?.jet ?? (settings.jet as PilotJet));
}
function leave(message = '', /** Keep the way back to this match open. */ rejoin = false): void {
  const cost = ladder.quit(); if (cost) message = `${cost}${message ? ` ${message}` : ''}`; daily.begin(null);
  killCam.stop(stage); theatre.close(); ui.encore(0, '', null); ui.set('debrief', null); campaign.board(null); if (session && frame) moments.update(recorder, about(session, frame), true); session?.leave(); session = null; radio.clear(); sound.voice(); letSleep(); online.crew(null); ui.set('link', null); if (!rejoin) rememberMatch(null); lessons = null; hud.training = false; ui.coach(null); ui.graduate(false); touchPad.show(false); ui.padReset(); frame = null; controls.active = false; controls.release(); ui.pause(false); ui.board(false); ui.menu(true); hud.reset(); stage.glass.overlay = []; stage.clearJets(); sound.fly(null, 0, null); sound.around(null); sound.rain(false); if (rejoin) answerInvite(message); else if (message) ui.toast(message, 6000);
}
function setPaused(on: boolean, fresh = false): void {
  if (!session || paused === on || ui.has('debrief')) return; paused = on; const task = frame?.snap.mission; controls.active = !on; if (session instanceof LocalSession) session.paused = on;
  if (on) { sound.voice(); controls.release(); ui.padReset(); ui.pause(true, { training: !!lessons, online: session.online, hosting: session instanceof NetSession && session.hosting, fresh, daily: lessons ? undefined : daily.brief(), stakes: ladder.sure, invite: session instanceof NetSession ? online.invite(session.code) : null, jet: settings.jet as JetId, mission: task ? { name: MISSIONS[task.id].name, orders: orders(task), again: () => flyMission(task.id) } : null }); } else { ui.pause(false); controls.capture(); canvas.focus(); }
}
controls.onEscape = () => setPaused(true);
let warned = false; controls.onRefused = () => { if (!warned && controls.method === 'mouse') ui.toast('Click to capture the mouse. Until then, push it against the edge of the window to keep turning.', 7000); warned = true; };

/** What a clip needs to know about the match it is from. */
const about = (s: Session, f: Frame) => ({ me: s.myId, ammo: f.self.ammo, roster: s.roster, map: s.map, sky: s.sky, front: s.weather.seed, mode: s.mode });

const WEAPON: Record<string, string> = { gun: 'gun', heat: 'heat seeker', radar: 'radar missile', antiship: 'anti-ship missile', agm: 'ground-attack missile', bomb: 'guided bomb', rockets: 'rockets', torpedo: 'torpedo', drone: 'kamikaze drone', strike: 'B-21 bombs', rifle: 'rifle', charge: 'charge', ground: 'forced down', bounds: 'chased out' };
/** Whether the pilot has been told how a bomber drops its load. */
let bombed = false;
const MISHAP: Record<Mishap, string> = { gear: 'The landing gear was not down', sink: 'You came down too fast', attitude: 'The wings or nose were not level' };
/** Points that arrive in crumbs, so they are only shown at the end. */
let torpedoAt = -99, torpedoBy = -1;
const CRUMBS = ['Ship damage', 'Ground damage'];
const earnings = () => [...tally.lines].map(([k, l]) => `${k}${l.count > 1 && !CRUMBS.includes(k) ? ` ×${l.count}` : ''}: ${l.points}`).join(', ');
let counted = 9, gates = 0;
/** The sounds of a race: the last three seconds before it, and each gate. */
function beat(q: RaceSnap): void {
  const n = q.held || q.clock >= 0 ? 9 : Math.ceil(-q.clock), passed = q.racers.find((r) => r.id === session?.myId)?.passed ?? 0; if (n < counted && n <= 3) sound.count(); counted = n; if (passed === gates + 1 && passed > 1) sound.gate(); gates = passed;
}
/** Points as they come in. */
function reward(list: Award[], say = true): number {
  let n = 0; for (const a of list) { n += a.points; if (say && !CRUMBS.includes(a.label)) hud.push([[a.label.replace(/s$/, ''), '#c9d6df'], [`+${a.points} points`, YELLOW]], clock); } profile.earn(n); return n;
}
/** How far the scorestreak's next step is, for the line under a kill. */
function toGo(f: Frame): string[] { const r = lessons || f.snap.race ? undefined : nextRung(modeNow(), f.self.streak); return r ? [`${r.at - f.self.streak} to ${r.what === 'swarm' ? 'drones' : r.name}`] : []; }
function onEvent(e: GameEvent, s: Session, f: Frame): void {
  const paid = lessons ? [] : tally.on(e, s.myId, s.roster); if (!lessons) cheer(daily.on(e, s.myId, s.roster, paid)); const won = reward(paid, e.t !== 'kill' || e.killer !== s.myId);
  const who = (id: number): RosterEntry | undefined => s.roster.find((r) => r.id === id), myTeam = who(s.myId)?.team ?? 0, col = (r?: RosterEntry) => (r?.id === s.myId ? YELLOW : r?.team === myTeam ? FRIEND : RED);
  const jet = (id: number) => f.snap.jets.find((j) => j.id === id);
  if (!f.snap.race) radio.onEvent(e, f, s.roster, s.myId, clock); const task = f.snap.mission;
  if (task && (e.t === 'match' || e.t === 'round' || e.t === 'roundOver')) return; // The mission tells its own story
  switch (e.t) {
    case 'stage': if (task) hud.say(task.goal, task.hint, clock + 4.5, YELLOW); sound.gate(); break;
    case 'passed': if (e.id === s.myId) { hud.passedAt = clock; sound.fill(); controls.rumble(0.3, 90); } break;
    case 'gate': if (e.id === s.myId) { sound.gate(); controls.rumble(0.25, 80); } break;
    case 'mission': if (task) { hud.say(e.won ? 'Mission complete' : 'Mission failed', e.won ? MISSIONS[task.id].name : task.why, clock + 6, e.won ? YELLOW : RED); if (e.won) { sound.kill(); controls.rumble(0.6, 200); } else sound.denied(); } break;
    case 'hit': {
      if (e.victim >= SHIP_ID) { if (e.by === s.myId) { hud.hit(clock, e.victim, e.damage, false, e.at); sound.hitMarker(); } break; }
      if (e.by === s.myId) { hud.hit(clock, e.victim, e.damage); sound.hitMarker(); }
      { const v = who(e.victim); if (v && JETS[v.type].radarPlane && v.team === myTeam) { if (clock > hud.alarm) hud.say('Your radar plane is under attack', 'Follow the arrow and drive them off', clock + 3, YELLOW); hud.alarm = clock + 8; } }
      if (e.victim === s.myId) { hud.hurt(clock, jet(e.by)?.pos ?? null); sound.hurt(); stage.effects.shake = Math.max(stage.effects.shake, e.weapon === 'gun' ? 0.35 : 1); controls.rumble(e.weapon === 'gun' ? 0.35 : 1, e.weapon === 'gun' ? 70 : 350); }
      break;
    }
    case 'kill': {
      const v = who(e.victim), k = who(e.killer), by = SHIPS.find((o) => o.id === e.killer), guard = isGround(e.killer) ? GROUND_SITES[e.killer - GROUND_ID] : undefined, battery = e.killer === BATTERY_ID, men = isSite(e.killer), menTeam = (e.killer - SITE_ID) & 1;
      const pilot = !v || !JETS[v.type].uncrewed, nameless = v?.type === 'shahed' && e.killer !== s.myId; // Drones fall all the time
      if (!nameless) hud.push(battery ? [['Missile battery', RED], ['shot down', '#c9d6df'], [v?.name ?? '', '#ffffff']] : men ? [['Soldiers', menTeam === myTeam ? FRIEND : RED], ['shot down', '#c9d6df'], [v?.name ?? '', col(v)]] : k ? [[k.name, col(k)], [WEAPON[e.weapon] ?? '', '#c9d6df'], [v?.name ?? '', col(v)]] : by ? [[by.name, by.team === myTeam ? FRIEND : RED], ['ship weapons', '#c9d6df'], [v?.name ?? '', col(v)]] : guard ? [[GROUND_ATTACK.targets[guard.kind].name, guard.team === myTeam ? FRIEND : RED], ['shot down', '#c9d6df'], [v?.name ?? '', col(v)]] : [[v?.name ?? '', col(v)], [e.weapon === 'bounds' ? 'left the combat area' : e.weapon === 'rifle' ? 'fell on the enemy deck' : 'crashed', '#c9d6df']], clock);
      if (v?.type === 'raider') bomberBy = e.killer;
      if (v && JETS[v.type].radarPlane && v.team === myTeam) { hud.alarm = 0; hud.say('Your radar plane is down', `You see only what your own radar finds. The next one comes in ${JETS.sentry.respawn} seconds`, clock + 5, RED); }
      else if (v && JETS[v.type].radarPlane) hud.say('Enemy radar plane is down', `For ${JETS.sentry.respawn} seconds each of them has only their own radar`, clock + 4, YELLOW);
      if (e.killer === s.myId) { if (pilot) streak++; hud.hit(clock, e.victim, 0, true); hud.score(won, `${v?.ace ? 'Ace ' : ''}${v?.name ?? 'Target'} shot down`, [...(pilot && streak > 1 ? [`${streak} in a row`] : []), ...toGo(f)], clock); sound.kill(); controls.rumble(0.6, 160); }
      if (e.victim === s.myId) { streak = 0; if (deathCam) deathCam.killer = k ? k.id : -1; }
      if (e.victim === s.myId) hud.say(battery ? 'Shot down by a battery' : men ? 'Shot down by soldiers' : e.weapon === 'rifle' ? 'You fell on the enemy deck' : k ? `Shot down by ${k.name}` : by ? `Shot down by ${by.kind === 'carrier' ? `the ${by.name}` : 'a destroyer'}` : guard ? `Shot down by a ${GROUND_ATTACK.targets[guard.kind].name.toLowerCase()}` : e.weapon === 'bounds' ? 'You left the combat area' : 'You crashed', k ? (k.ace ? `Enemy ace in the ${JETS[k.type].name}` : JETS[k.type].name) : e.why ? MISHAP[e.why] : battery ? 'Stay inside the limits' : men ? `They guard ${SITE_NAMES[(e.killer - SITE_ID) >> 1]}` : '', clock + 3.6, RED);
      break;
    }
    case 'foot': if (e.id !== s.myId) break;
      if (e.out) hud.say('Blow up the three targets', `Follow the yellow marks. Each one costs the ${SHIPS.find((o) => o.kind === 'carrier' && o.team !== myTeam)!.name} a good part of its health`, clock + 5, YELLOW); else hud.say('Back in the Osprey', 'Lift off and get out of here', clock + 3); break;
    case 'wound': if (e.pilot === s.myId) { hud.hurt(clock, e.from); sound.hurt(); stage.effects.shake = Math.max(stage.effects.shake, 0.25); controls.rumble(0.5, 90); } else if (e.by === s.myId) { hud.hit(clock, -1, 0); sound.hitMarker(); } break;
    case 'fell': if (e.by === s.myId) { hud.hit(clock, -1, 0, true); hud.score(won, e.head ? 'Guard down, head shot' : 'Guard down', [], clock); sound.kill(); } else if (!e.guard) hud.push([[e.name, FRIEND], ['fell on deck', '#c9d6df']], clock); break;
    case 'charge': { const name = f.snap.boarding?.sites.find((o) => o.id === e.site)?.name ?? 'Target', left = f.snap.boarding?.sites.filter((o) => o.state !== 'gone' && o.id !== e.site).length ?? 0; if (!e.gone) { if (e.id === s.myId) { hud.say('Charge set', 'Get clear', clock + 2.5, RED); sound.click(); } break; } controls.rumble(1, 350); hud.say(`${name} destroyed`, left ? `${left} ${left === 1 ? 'target' : 'targets'} left` : 'That was the last one. Get back to the Osprey', clock + 4, YELLOW); if (won) hud.score(won, name, [], clock); break; }
    case 'ccas': {
      const r = who(e.lead); if (e.lead === s.myId) { hud.say(e.fresh ? 'Your CCAs are coming' : 'Your CCAs are repaired', 'They came from your scorestreak', clock + 3, FRIEND); sound.kill(); }
      else if (r) hud.push([[r.name, col(r)], ['called in CCAs', '#c9d6df']], clock); break;
    }
    case 'earned': if (e.id === s.myId) { const swarm = e.what === 'swarm'; hud.say(swarm ? 'Kamikaze drones ready' : 'B-21 strike ready', `Send ${swarm ? 'them' : 'it'} to your target with ${sayKey('call', controls.method)}`, clock + 5, YELLOW); sound.kill(); } break;
    case 'called': {
      const r = who(e.id); if (!r) break; const ours = r.team === myTeam, site = isGround(e.target) ? GROUND_SITES[e.target - GROUND_ID] : undefined, ship = SHIPS.find((o) => o.id === e.target);
      const at = site ? `the ${BASE_NAMES[GROUND_BASES[site.base].kind].toLowerCase()}` : ship ? (ship.kind === 'carrier' ? `the ${ship.name}` : 'a destroyer') : e.what === 'strike' ? 'the air base' : 'jets', what = e.what === 'swarm' ? 'kamikaze drones' : 'a B-21';
      hud.push([[r.name, col(r)], [`sent ${what} at ${at}`, '#c9d6df']], clock);
      if (e.id === s.myId) hud.say(e.what === 'swarm' ? 'Drones on their way' : 'B-21 on its way', `Going for ${at}`, clock + 3, FRIEND); else if (!ours && e.what === 'strike') hud.say('Enemy B-21', `It is heading for ${at.replace('the', 'your')}. Shoot it down`, clock + 5, RED); break;
    }
    case 'struck': hud.push([[who(e.lead)?.name ?? 'A B-21', e.team === myTeam ? FRIEND : RED], [`bombed the air base, ${e.points} for ${TEAM_NAMES[e.team]}`, '#c9d6df']], clock); break;
    case 'ace': { // The first time an ace comes for you, and only once
      const a = who(e.id), ace = a?.ace && ACES[a.ace]; if (e.target === s.myId && ace && !met.has(a.name)) { met.add(a.name); hud.say(`Enemy ace ${a.name} is after you`, ace.warning, clock + 4, RED); } break;
    }
    case 'spawn': if (e.id === s.myId) wasAlive = false; // A new round moves jets that are still flying, so set the controls up again
      if (e.id === s.myId && f.snap.race) { if (f.snap.race.trial) { if (briefedAt < 0) { briefedAt = clock; hud.say(`${COURSES[f.snap.race.course].name}, time trial`, hud.ghost?.ghost ? `Beat your ghost: ${lapTime(hud.ghost.ghost.time, 2)}` : 'Your best lap inside the limits becomes a ghost to race against', clock + 5, YELLOW); } break; }
        if (!(f.snap.race.clock >= 0) && briefedAt < 0) { briefedAt = clock; const c = COURSES[f.snap.race.course]; hud.say(`${c.name}, ${c.laps} laps`, 'Stay low and follow the arrows. Too high or too wide, and missile batteries fire', clock + 6, YELLOW); } break; }
      if (e.id === s.myId && task) { if (briefedAt < 0) { briefedAt = clock; hud.say(task.goal, task.hint, clock + 5, YELLOW); } else hud.say(task.jets === 1 ? 'This is your last jet' : `${task.jets} jets left`, task.goal, clock + 3); break; }
      if (e.id === s.myId && !lessons) { if ((f.snap.ships || f.snap.ground) && briefedAt < 0) { briefedAt = clock; if (f.snap.ground) groundOrders(); else battleOrders(f.snap); } else if (clock - briefedAt > 6) hud.say(controls.rotor ? 'In the air' : e.from === 'carrier' ? (controls.spec.tiltrotor ? 'On the flight deck' : 'On the catapult') : 'On the runway', JETS[who(e.id)?.type ?? 'falcon'].name, clock + 2.2); if (JETS[who(e.id)?.type ?? 'falcon'].heavy && !bombed && controls.caps[BOMB]) { bombed = true; hud.say(JETS[who(e.id)!.type].name, 'Hold the weapon button to drop bombs one after another', clock + 6, YELLOW); } } break;
    case 'match': met.clear(); if (f.snap.race || s.mode === 'race') { if (e.phase === 'live') briefedAt = -99; break; } if (e.phase === 'live' && f.snap.ground) groundOrders(); else if (e.phase === 'live' && f.snap.ships) battleOrders(f.snap); else if (e.phase === 'live' && !f.snap.escort) hud.say('New match', 'First team to 25 kills wins', clock + 3); break;
    case 'round': {
      const ours = e.team === myTeam, n = `Round ${e.round + 1} of 2: `; bomberBy = -1;
      hud.say(n + (ours ? 'escort the B-21' : 'shoot down the B-21'), ours ? `Keep hunters off it until it bombs ${TEAM_NAMES[myTeam ? 0 : 1]}'s air base` : 'Stop it before it reaches your air base', clock + 6, YELLOW); break;
    }
    case 'torpedo': {
      if (clock - torpedoAt < 12 && torpedoBy === e.sub) break; torpedoAt = clock; torpedoBy = e.sub; const t = subTeam(e.sub); if (t === myTeam) { hud.push([[SUB_NAMES[t], FRIEND], ['fired torpedoes at the enemy carrier', '#c9d6df']], clock); break; }
      hud.say('Torpedoes heading for your carrier', controls.rotor ? 'The submarine dives again in seconds. Get a torpedo on it' : 'An enemy submarine came up. Hit it before it dives', clock + 5, RED); break;
    }
    case 'ping': if (e.id === s.myId) { hud.ping(e.heard, clock); sound.sonar(e.heard); } break;
    case 'sunk': {
      if (isSub(e.id)) {
        const t = subTeam(e.id), ours = t === myTeam, by = who(e.by); hud.push([[by?.name ?? '', col(by)], ['sank', '#c9d6df'], [`the submarine ${SUB_NAMES[t]}`, ours ? FRIEND : RED]], clock);
        hud.say(ours ? 'You lost your submarine' : e.by === s.myId ? 'You sank the submarine' : 'Enemy submarine sunk', `Another one comes in ${SUB.back} seconds`, clock + 4, ours ? RED : YELLOW); break;
      }
      const o = SHIPS.find((x) => x.id === e.id)!, ours = o.team === myTeam, by = who(e.by), site = isSite(e.by) ? SITE_NAMES[(e.by - SITE_ID) >> 1] : '';
      hud.push([isSub(e.by) ? [SUB_NAMES[subTeam(e.by)], subTeam(e.by) === myTeam ? FRIEND : RED] : [site ? `Missile site ${site}` : by?.name ?? '', site ? (ours ? RED : FRIEND) : col(by)], ['sank', '#c9d6df'], [o.kind === 'carrier' ? `the ${o.name}` : 'a destroyer', ours ? FRIEND : RED]], clock);
      if (o.kind === 'carrier') hud.say(ours ? 'Your carrier is going down' : e.by === s.myId ? 'You sank the enemy carrier' : 'The enemy carrier is going down', ours || task ? `The ${o.name} is lost` : 'Your team wins', clock + 8, ours ? RED : YELLOW);
      else hud.say(ours ? 'You lost a destroyer' : e.by === s.myId ? 'You sank a destroyer' : 'Enemy destroyer sunk', '', clock + 3, ours ? RED : YELLOW); break;
    }
    case 'site': {
      const ours = e.team === myTeam, name = SITE_NAMES[e.site], mine = e.by.includes(s.myId), by = who(e.by[0]); hud.push([[by?.name ?? (ours ? 'Your soldiers' : 'Enemy soldiers'), by ? col(by) : ours ? FRIEND : RED], ['took', '#c9d6df'], [`missile site ${name}`, ours ? FRIEND : RED]], clock);
      hud.say(mine ? `You took ${name}` : ours ? `Your team holds ${name}` : `The enemy holds ${name}`, ours ? 'It fires at the enemy carrier from now on' : 'It fires at your carrier. Land there to take it back', clock + 4, ours ? YELLOW : RED); if (mine) { sound.kill(); controls.rumble(0.6, 200); } break;
    }
    case 'troops': { const r = who(e.id); if (e.id === s.myId) hud.say('Soldiers going in', `Stay down until all are out, and hold ${SITE_NAMES[e.site]}`, clock + 3, FRIEND); else if (r) hud.push([[r.name, col(r)], [`landed soldiers at ${SITE_NAMES[e.site]}`, '#c9d6df']], clock); break; }
    case 'soldier': if (e.by === s.myId) { hud.hit(clock, NO_TARGET, 0, true); sound.hitMarker(); } break;
    case 'siteLaunch': { const ours = e.team === myTeam, name = SITE_NAMES[e.site]; hud.push([[`Missile site ${name}`, ours ? FRIEND : RED], [ours ? 'fired at the enemy carrier' : 'fired at your carrier', '#c9d6df']], clock); break; }
    case 'go': hud.say('Go', '', clock + 1.4, YELLOW); sound.go(); break;
    case 'lap': {
      if (e.id !== s.myId || !f.snap.race) break; const id = f.snap.race.course, r = e.clean ? record(id, 'lap', e.time) : { best: false, was: bestOn(id).lap }, c = COURSES[id]; sound.gate();
      const type = who(e.id)!.type as PilotJet, news = hud.ghost?.lap(e.time, e.clean, type); hud.best = bestOn(id).lap; if (news?.ghost) saveGhost(hud.ghost!.course, news.ghost);
      if (f.snap.race.trial) {
        const by = news?.by ?? null, gap = by === null ? '' : `${Math.abs(by).toFixed(2)} ${by < 0 ? 'faster' : 'slower'} than your ghost`;
        hud.say(!e.clean ? 'This lap did not count' : r.best ? (r.was ? 'New best lap' : 'Your best lap so far') : lapTime(e.time, 2), [...(!e.clean ? [lapTime(e.time, 2), 'stay inside the limits all the way'] : r.best ? [lapTime(e.time, 2)] : []), ...(e.clean && gap ? [gap] : []), ...(news?.ghost && by === null ? ['your ghost flies it from now on'] : [])].join(', '), clock + 3.5, e.clean && r.best ? YELLOW : undefined); if (r.best) { sound.kill(); controls.rumble(0.5, 160); } break;
      }
      if (e.lap >= c.laps) break;
      hud.say(e.lap === c.laps - 1 ? 'Last lap' : `Lap ${e.lap + 1} of ${c.laps}`, `${lapTime(e.time)}${r.best && r.was ? ', your best lap so far' : r.was ? `, your best is ${lapTime(r.was)}` : ''}`, clock + 3, r.best && r.was ? YELLOW : undefined); break;
    }
    case 'finished': {
      const r = who(e.id); hud.push([[r?.name ?? '', r?.id === s.myId ? YELLOW : '#ffffff'], [`finished ${nth(e.place)}`, '#c9d6df']], clock); if (e.id !== s.myId || !f.snap.race) break;
      const b = record(f.snap.race.course, 'race', e.time); hud.say(e.place === 1 ? 'You won the race' : `You finished ${nth(e.place)}`, `${lapTime(e.time)}${b.best && b.was ? ', your best race here' : ''}`, clock + 5, e.place < 4 ? YELLOW : undefined); sound.kill(); controls.rumble(0.6, 200); break;
    }
    case 'back': if (e.id === s.myId) { hud.say(e.why === 'missed' ? 'You missed a gate' : 'Too long off the course', 'Back to the last gate', clock + 2.2, RED); sound.denied(); } break;
    case 'refuelled': if (e.id === s.myId && !lessons) { if (e.full) hud.say('Tank full', '', clock + 2.4, YELLOW); else if (e.amount > 0.05 && !controls.formation.off) hud.say('Lost the boom', 'Get back behind the tanker for more', clock + 2.4); } break;
    case 'razed': {
      const o = GROUND_SITES[e.id - GROUND_ID], t = GROUND_ATTACK.targets[o.kind], ours = o.team === myTeam, by = who(e.by);
      hud.push([[by?.name ?? '', col(by)], ['destroyed', '#c9d6df'], [t.name.toLowerCase(), ours ? FRIEND : RED]], clock); const base = GROUND_BASES[o.base], place = BASE_NAMES[base.kind].toLowerCase(), fell = groundIn(f.snap).every((s) => s.base !== o.base || s.health <= 0 || s.id === o.id);
      if (fell) hud.say(ours ? `Your ${place} is lost` : `Enemy ${place} destroyed`, '', clock + 4, ours ? RED : YELLOW);
      else if (o.kind === 'radar') hud.say(ours ? 'Your radar is down' : 'Enemy radar is down', ours ? 'Your launchers see only half as far' : 'Their launchers see only half as far', clock + 4, ours ? RED : YELLOW);
      else if (e.by === s.myId) hud.say(`${t.name} destroyed`, `${t.points} for your team's score`, clock + 2.4, YELLOW);
      if (e.by === s.myId) { hud.hit(clock, e.id, 0, true); sound.kill(); controls.rumble(0.6, 160); } break;
    }
    case 'roundOver': {
      const ours = e.team === myTeam, side = ours ? 'Your team' : TEAM_NAMES[e.team];
      if (e.struck) hud.say(ours ? 'Bombs away' : 'The B-21 got through', `${side} scores ${e.points}: 100 for the target, ${e.points - 100} for the bomber's condition`, clock + 7, ours ? YELLOW : RED);
      else hud.say(bomberBy === s.myId ? 'You shot down the B-21' : ours ? 'Your B-21 is down' : 'The B-21 is down', `${side} scores ${e.points} for getting ${e.points}% of the way`, clock + 7, ours ? RED : YELLOW);
      break;
    }
  }
}

const battleOrders = (snap: Snapshot) => {
  const sites = !!snap.sites, lift = controls.spec.tiltrotor; if (sites && (lift || controls.rotor)) hud.say(lift ? 'Fly your soldiers to a missile site' : 'Take the missile sites', lift ? (session instanceof LocalSession ? 'Land next to the launcher. Or fly in low to the enemy carrier and board it' : 'Land next to the launcher. Once it is yours, it fires at the enemy carrier') : (snap.subs?.length ? 'Land next to a launcher and hold out. Or hunt the submarine' : 'Land next to a launcher and hold out. Then it fires at the enemy carrier'), clock + 7, YELLOW);
  else controls.rotor && snap.subs?.length ? hud.say('Hunt the submarine', 'It is near your carrier. Hover low to listen, then drop a torpedo', clock + 7, YELLOW) : hud.say('Sink the enemy carrier', `It is across the map. Anti-ship missiles hurt it the most${sites ? ', and missile sites help' : ''}`, clock + 6, YELLOW);
};

const groundOrders = () => {
  const strike = controls.carried.find((w) => MISSILES[w].targets.includes('ground')); if (strike !== undefined) controls.weapon = strike;
  hud.say('Destroy the enemy bases', 'Take out the radar and their launchers lose half their reach', clock + 6, YELLOW);
};

/** Slow orbit around the chosen jet, waiting on deck, or on the runway if it is too big for that. */
function menuShot(dt = 0): void {
  if (!building) stage.hasCockpit(settings.jet as JetId); // So that the cockpit is there by the time the flight starts
  const show = hangar.open, tall = innerHeight > innerWidth, wide = innerWidth / innerHeight, c = CARRIERS[0], a = 0.8 + Math.sin(clock * (show ? 0.16 : 0.09)) * (show ? 0.95 : 0.45), heli = !!JETS[settings.jet as JetId].helicopter, heavy = !!JETS[settings.jet as JetId].heavy, tilt = !!JETS[settings.jet as JetId].tiltrotor, deck = Structures.onDeck(0, CATAPULTS[1].x, heli ? handling(settings.jet as JetId).stand : GEAR_HEIGHT, CATAPULTS[1].z), strip = WIDE_POINTS[0][0], stands = standsAt(JETS[settings.jet as JetId]), pos = heavy ? v3(strip.pos.x, strip.pos.y - GEAR_HEIGHT + stands, strip.pos.z) : v3(deck.x, deck.y, deck.z), gear = heli ? 0 : heavy ? (JETS[settings.jet as JetId].stance!.pitch * Math.PI) / 180 : 0.012, face = heavy ? strip.heading : c.heading + CATAPULTS[1].turn;
  stage.placeJet(0, settings.jet as JetId, 0, pos, qMul(qAxis(v3(0, 1, 0), face), qAxis(v3(1, 0, 0), -gear)), true, 0, 1, dt, false, tilt ? 1 : 0, hangar.paint); stage.arm(0, settings.jet as JetId, loadout(), 0);
  closeUp += ((ui.has('loadout') ? 1 : 0) - closeUp) * (1 - Math.exp(-dt * 5)); // Low and near for the loadout, to see what hangs under the wings
  // In the hangar the jet is seen from higher up, and from far enough away to fit beside or above the panel.
  const r = (heavy ? 1.75 : tilt ? 1.4 : 1) * (show ? (tall ? 35 / Math.min(1, wide * 1.35) : 33) : 27 + closeUp * (tall ? 12 : -9)), h = face + a, from = v3(pos.x + Math.sin(h) * r, pos.y + (show ? r * 0.36 : 4.4 - closeUp * 4.6) + Math.sin(clock * 0.13) * (1.1 - closeUp * 0.9), pos.z + Math.cos(h) * r), q = lookRotation(sub(v3(pos.x, pos.y + 0.6, pos.z), from));
  // Shift the view so the jet sits right of the menu, or above the hangar or the loadout on a phone held upright.
  const half = Math.tan(0.4), mix = (from: number, to: number) => from + (to - from) * closeUp, beside = tall ? 0 : Math.atan((innerHeight > 500 ? 416 : 476) / innerWidth * wide * half);
  const side = mix(show && !tall ? Math.atan(Math.min(0.5, 390 / innerWidth) * wide * half) : innerWidth > 900 ? 0.12 : 0, beside), lift = mix(show && tall ? Math.atan(0.58 * half) : 0, tall ? 0.27 : 0), q2 = qMul(qMul(q, qAxis(v3(0, 1, 0), -side)), qAxis(v3(1, 0, 0), lift)); stage.camera.position.set(from.x, from.y, from.z); stage.camera.rotationQuaternion!.set(q2.x, q2.y, q2.z, q2.w); stage.camera.fov = 0.8; stage.render(1 / 60, pos);
}

function teach(t: Tutorial, s: Session, f: Frame, dt: number): void {
  t.update(dt); stage.placeRing(t.ring?.at ?? null, t.ring?.dir, t.ringSize); hud.marker = t.ring?.at ?? null; ui.coach(paused ? null : t.lesson());
  if (!t.finished || !(s instanceof LocalSession) || s.paused) return;
  if (!settings.trained) { profile.earn(AWARDS.lessons); ui.toast(`You earned ${points(AWARDS.lessons)}. Spend them in the hangar.`, 8000); }
  settings.trained = true; save(); s.paused = true; controls.active = false; controls.release(); ui.padReset(); ui.graduate(true, t.tips()); hud.marker = null;
}

/** The nearest passing jet, missile and firing gun, as heard from the camera. */
function heard(f: Pick<Frame, 'snap' | 'me'>, mine: number): Surroundings {
  const e = stage.camera.position, q = stage.camera.rotationQuaternion!, side = right(q), own = f.me?.vel ?? v3(), at = (pos: Vec3, vel: Vec3): Heard => { const r = sub(pos, e), d = Math.max(1, len(r)); return { d, pan: dot(r, side) / d, closing: -dot(sub(vel, own), r) / d }; };
  const near = (l: Heard[]) => l.reduce<Heard | null>((a, b) => (!a || b.d < a.d ? b : a), null), jets = f.snap.jets.filter((j) => j.alive && j.id !== mine);
  return { gun: !!f.me?.alive && f.me.firing, guns: near([...jets.filter((j) => j.firing).map((j) => at(j.pos, j.vel)), ...[...stage.ships.firing(), ...stage.bases.firing(), ...stage.sites.firing()].map((p) => at(p, v3()))]), jet: near(jets.filter((j) => j.engine > 0.3 && !j.turret).map((j) => at(j.pos, j.vel))), rotor: f.me?.alive && f.me.turret ? { d: 110, pan: 0, closing: 0 } : near(jets.filter((j) => j.turret).map((j) => at(j.pos, j.vel))), missile: near(f.snap.missiles.map((m) => at(m.pos, scale(m.dir, 700)))) };
}

/** The same for a film, where every jet is somebody else's. */
function hearFilm(): void { const snap = theatre.on ? (theatre.moving ? theatre.snap : null) : paused ? null : killCam.snap; sound.around(snap ? heard({ snap, me: undefined }, -1) : null); sound.fly(null, 0, null); sound.rain(!!snap && stage.environment.raining(stage.camera.position.y) > 0.3); }

/** The pilot has been told about the thermal view. */
let visored = false;
let crew: RosterEntry[] | null = null;
/** Who comes and goes, and whether the connection holds. */
function link(s: NetSession): void {
  if (s.roster !== crew) { crew = s.roster; online.crew(crew, s.myId); }
  if (s.reconnecting === ui.has('link')) return;
  ui.set('link', s.reconnecting ? el('div', { cls: 'toast glass link', role: 'status' }, s.downText) : null); if (!s.reconnecting) wasAlive = false; // Take the controls over from the bot
}

let tank = NO_LIMIT, hose = 0;
/** Says when the fuel gets low, and when the boom is in. */
function watchFuel(f: Frame): void {
  const now = f.self.flight.fuel, was = tank, at = hose; tank = now; hose = f.self.boom; if (now < 0 || !f.me?.alive || lessons) { if (hose === 1 && at < 1) sound.gate(); return; }
  if (hose === 1 && at < 1) sound.gate();
  if (was >= FUEL.low && now < FUEL.low && !controls.formation.off) hud.say('Fuel is low', controls.tanker ? 'Follow the arrow to the tanker, or land' : 'Land to fill up. The tanker is down', clock + 5, YELLOW); else if (was > 0 && now === 0) hud.say('Running on the reserve', 'No afterburner until you refuel', clock + 5, RED);
}

let spell: Spell | null = null;
/** Warns of a storm before it is there, and tells when it is over. Seconds of the match; 0 starts afresh. */
function forecast(s: Session, time: number): void {
  const now = time > 0 ? s.weather.forecast(time)?.spell ?? null : null; if (now === spell || (now && (hud.telling || !frame?.me?.alive))) return; const was = spell; spell = now; if (lessons) return;
  const lands = controls.boots.on || (!controls.racing && !controls.rotor && !isLarge(JETS[controls.jet]));
  if (now === 'building' || (now === 'storm' && !was)) hud.say(now === 'storm' ? 'Storm' : 'Storm coming in', lands ? 'Gusts and rough sea. The carrier deck will move' : 'Rain, gusts and low cloud', clock + 5, YELLOW);
  else if (now === 'passing') hud.say('The storm is passing', lands ? 'The deck will soon lie still' : 'The sky is clearing', clock + 5);
}

/** Half steps taken so far on foot, and when the next charge ticks. */
let stride = 0, ticksAt = 0;
/** Hands the controls over between the aircraft and its pilot's own legs. Returns what there is to know on foot. */
function afoot(f: Frame, team: Team): OnFoot | null {
  const b = f.snap.boarding, me = f.me, foot = (me?.alive && b?.foot) || null, was = controls.boots.on;
  if (foot && !was) { controls.boots.begin(b!.soldiers.find((s) => s.mine)?.heading ?? 0); controls.exit = null; stage.camera.fov = 1.12; stride = 0; } else if (!foot && was) { controls.boots.on = false; if (me?.alive) controls.reset(me); }
  const on = !foot && me?.alive && b && f.snap.phase === 'live' && controls.spec.tiltrotor && me.mode !== MODE.air && Math.hypot(me.vel.x, me.vel.z) < 1 ? footing(me.pos) : null, nose = me && forward(me.rot);
  controls.exit = on?.carrier && on.team !== team && nose ? Math.atan2(-nose.x, -nose.z) : null; controls.raid = !!b && !foot && !!controls.spec.tiltrotor; return foot;
}
function heardSteps(foot: OnFoot, dt: number, fuse: number): void { if (fuse > 0 && clock > ticksAt) { ticksAt = clock + (fuse < 3 ? 0.22 : 0.7); sound.tick(); } const was = Math.floor(stride); if (!foot.air && foot.speed > 0.6) stride += (dt * foot.speed) / (foot.speed > 5 ? 1.25 : 0.85); if (Math.floor(stride) !== was) sound.step(foot.speed > 5); }
function hands(foot: OnFoot, events: GameEvent[], team: Team): Hands {
  const turn = controls.boots.takeTurn(), shots = events.filter((e) => e.t === 'shot' && e.mine).length; for (let i = 0; i < shots; i++) controls.boots.recoil(foot.aim); if (shots) controls.rumble(0.25, 50); if (foot.reload > 0 && !reloading) sound.reload(); reloading = foot.reload > 0;
  return { aim: foot.aim, reload: foot.reload, sprint: foot.sprinting, speed: foot.speed, air: foot.air, turnX: turn.x, turnY: turn.y, fired: shots > 0, busy: foot.use === 'set' && foot.held > 0, team };
}
let reloading = false;

function play(s: Session, dt: number): void {
  const f = s.update(dt, (st, alive) => controls.tick(st, alive && !paused)); if (s.lost) { leave(s.lost, s instanceof NetSession && s.canReturn); return; } if (s instanceof NetSession) link(s); if (!f) { stage.render(dt, stage.camera.position); return; }
  frame = f; const team: Team = s.roster.find((r) => r.id === s.myId)?.team ?? 0; { const r = s.roster.find((o) => o.id === s.myId); if (r) controls.fit(s.mode, r.type, r.loadout, r.upgrades); } controls.cockpit = stage.hasCockpit(controls.jet); controls.fuel = f.self.flight.fuel; controls.boom = f.self.boom; watchFuel(f); forecast(s, f.snap.tick * DT); controls.wingmen = s.roster.filter((r) => r.wing === s.myId).length; controls.teamOf = (id) => s.roster.find((r) => r.id === id)?.team ?? 0;
  const me = f.me; if (me?.alive && !wasAlive) { controls.reset(me); deathCam = null; } const foot = afoot(f, team);
  const roster = new Map(s.roster.map((r) => [r.id, r])), known = f.snap.race ? f.snap : contacts.known(f, roster, team, clock, s.weather.view); controls.frame(dt, me, known, team);
  if (controls.ordered) { sound.click(); radio.answer(f, s.roster, s.myId, controls.wingOrder, clock); }
  if (me?.alive && controls.pressed.has('thermal')) { sound.click(); if (!controls.helmet) hud.say(sightsOf(controls.jet).length > 1 ? 'Only in the cockpit' : 'No thermal view here', SEATS[controls.jet]?.helmet ? `It is in the pilot's helmet. Switch to the cockpit with ${sayKey('view', controls.method)}` : `The ${JETS[controls.jet].name} has no helmet display`, clock + 3); }
  if (me?.alive && controls.helmet && !visored) { visored = true; if (!lessons) hud.say('Helmet display', sightsOf(controls.jet).length > 1 ? `Look through the plane with ${sayKey('thermal', controls.method)}. Again for night vision and thermal` : `Thermal view on or off with ${sayKey('thermal', controls.method)}`, clock + 4); }
  if (me?.alive && !controls.racing && controls.pressed.has('gear') && (!controls.rotor || handling(controls.jet).retracts)) { if (me.mode === MODE.air) sound.gear(); else sound.denied(); } if (me?.alive && controls.pressed.has('vtol') && JETS[controls.jet].hovers && !controls.racing) sound.gear();
  if (me?.alive && controls.active && !controls.racing && controls.triedMissile && ((f.self.lock < 1 && MISSILES[controls.weapon].class === 'missile') || f.self.ammo[controls.weapon] === 0) && !killCam.on) sound.denied(); if (controls.pressed.has('replays') && !lessons) { controls.pressed.clear(); setPaused(true); void theatre.enter(); }
  if (killCam.on && (controls.pressed.has('missile') || (me?.alive && (controls.pressed.has('faster') || controls.pressed.has('launch'))) || KillCam.busy(!!me?.alive, me?.mode ?? MODE.air) || f.snap.phase === 'ended' || theatre.open)) killCam.stop(stage); if (lessons) teach(lessons, s, f, paused ? 0 : dt); if (controls.trial && controls.active && controls.pressed.has('again') && s instanceof LocalSession) { s.again(); sound.click(); } controls.pressed.clear(); if (session !== s) return;

  const cam = stage.camera, st = stage; st.closeUp(!!foot && !killCam.on && !theatre.on); if (foot) heardSteps(foot, dt, Math.max(0, ...f.snap.boarding!.sites.map((o) => o.left)));
  if (foot && me) {
    const b = controls.boots, k = st.effects.shake * 0.05, j = () => (calm.matches ? 0 : (Math.random() - 0.5) * k), q = qMul(qAxis(v3(0, 1, 0), b.yaw + j()), qAxis(v3(1, 0, 0), -b.pitch + j())), bob = calm.matches || foot.air ? 0 : Math.sin(stride * Math.PI) * 0.022 * Math.min(1, foot.speed / 4) * (1 - foot.aim);
    cam.position.set(foot.eye.x, foot.eye.y + bob, foot.eye.z); cam.rotationQuaternion!.set(q.x, q.y, q.z, q.w); cam.fov += (1.12 - foot.aim * 0.36 + (foot.sprinting ? 0.07 : 0) - cam.fov) * (1 - Math.exp(-dt * 16));
    deathCam = { pos: { ...foot.eye }, vel: v3(0, 2, 0), look: { ...foot.eye }, away: v3(0, 0.3, 0), killer: -1 };
  } else if (me?.alive) {
    const speed = len(me.vel), v = controls.camera(me, speed), shake = st.effects.shake * 0.9 + (me.firing ? 0.16 : 0) + Math.max(0, me.engine - 1) * 0.05 + (me.g > 7 ? 0.08 : 0) + (me.mode === MODE.stroke || me.mode === MODE.trap ? speed * 0.0025 : 0), j = () => (calm.matches ? 0 : (Math.random() - 0.5) * shake);
    // Never let hills or deck swallow the camera.
    const inside = controls.view === 'cockpit', floor = inside ? -Infinity : Math.max(terrain.height(v.pos.x, v.pos.z) + 3, 3, (footing(v.pos)?.height ?? -9) + 1.2); let eye = v3(v.pos.x, Math.max(floor, v.pos.y), v.pos.z);
    // Nor the rock over a shortcut: come closer to the jet until there is air around the camera.
    if (!inside) for (let t = 0.1; t < 0.95 && terrain.inRock(eye, 1.5); t += 0.1) { eye = lerp3(v.pos, me.pos, t); eye.y = Math.max(eye.y, terrain.height(eye.x, eye.z) + 2, 2); }
    cam.position.set(eye.x + j(), eye.y + j(), eye.z + j()); cam.rotationQuaternion!.set(v.rot.x, v.rot.y, v.rot.z, v.rot.w);
    const want = (inside ? 1.18 : 0.98) + Math.min(0.2, Math.max(0, speed - 180) / 1200) + Math.max(0, me.engine - 1) * 0.09; cam.fov += (want - cam.fov) * (1 - Math.exp(-dt * 3));
    deathCam = { pos: v3(cam.position.x, cam.position.y, cam.position.z), vel: scale(me.vel, 0.55), look: { ...me.pos }, away: norm(sub(cam.position, me.pos)), killer: -1 };
  } else if (deathCam) { // Coast after the wreck while it falls, then look for whoever did it.
    const c = deathCam, wreck = st.wrecks.where(s.myId), by = f.snap.jets.find((j) => j.id === c.killer && j.alive), ease = Math.exp(-dt * 1.1); c.vel = scale(c.vel, ease);
    addScaled(c.pos, add(c.vel, add(scale(c.away, 22), v3(0, 7, 0))), dt); c.pos.y = Math.max(c.pos.y, terrain.surface(c.pos.x, c.pos.z) + 12);
    c.look = lerp3(c.look, wreck ?? (by && f.self.respawnIn < 1.8 ? by.pos : c.look), 1 - Math.exp(-dt * (wreck ? 9 : 3.5)));
    const q = lookRotation(sub(c.look, c.pos)); cam.position.set(c.pos.x, c.pos.y, c.pos.z); cam.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
  }
  if (f.snap.mission) { const m = f.snap.mission; hud.marker = m.ring?.at ?? m.marker; if (!killCam.on && !theatre.on) st.placeRing(m.ring?.at ?? null, m.ring?.dir, m.ring?.size); }
  if (f.snap.race && !paused) beat(f.snap.race); if (f.snap.race) hud.ghost?.frame(f.snap.race, f.snap.race.racers.find((r) => r.id === s.myId), me);
  wasAlive = !!me?.alive; const live = !(s instanceof LocalSession && s.paused);
  const flight = me?.alive && !foot && controls.view === 'cockpit' ? { me, self: f.self, snap: known, roster, target: controls.target, weapon: controls.weapon, throttle: controls.throttle, relayed: contacts.relayed } : null;
  const events = s.takeEvents(), mine = events.find((e) => e.t === 'kill' && e.victim === s.myId); recorder.add(live ? dt : 0, f.snap, events); if (!lessons) { if (events.some((e) => e.t === 'match' && e.phase === 'live')) moments.clear(); moments.note(events, f.snap, recorder, s.myId, s.roster); moments.update(recorder, about(s, f)); }
  if (mine?.t === 'kill' && mine.weapon !== 'rifle' && settings.killCam && !lessons && !f.snap.race) killCam.note(mine); if (!theatre.open && !paused) killCam.update(st, s.myId, f.self.ammo, s.roster, { key: label('missile', controls.method), press: controls.method === 'touch' ? () => killCam.stop(stage) : null });
  const film = theatre.on || killCam.on; if (!film) for (const e of events) if (e.t === 'kill' && e.weapon !== 'ground') st.shotDown(e.victim);
  if (!film) st.sync(f.snap, roster, me?.alive && !foot && controls.view === 'nose' ? s.myId : -1, live ? dt : 0, flight, { id: s.myId, ammo: f.self.ammo }, foot ? hands(foot, events, team) : null);
  st.sight = controls.helmet && !foot && !film ? controls.sight : null;
  if (f.snap.race?.trial && hud.ghost) st.phantom.show(hud.ghost.ghost?.jet ?? 'falcon', hud.showGhost && !film ? hud.ghost.pose : null, me?.pos ?? v3(cam.position.x, cam.position.y, cam.position.z), live ? dt : 0);
  if (!film && me?.alive && live && me.mode === MODE.air && !calm.matches) st.effects.rush(v3(cam.position.x, cam.position.y, cam.position.z), me.vel, len(me.vel) + f.self.flight.draft * 110, dt);
  for (const e of events) { if (!film) happen(e, f.snap, st, sound); onEvent(e, s, f); lessons?.onEvent(e); }
  if (theatre.on) theatre.frame(dt); else if (killCam.on) killCam.frame(st, terrain, live ? dt : 0, calm.matches); else st.render(live ? dt : 0, foot ? foot.eye : me?.alive ? me.pos : cam.position); hud.fps += (1 / Math.max(0.001, dt) - hud.fps) * 0.05;
  if (!heardPlane && s.roster.some((r) => JETS[r.type].radarPlane)) { heardPlane = true; sound.radarPlane(); }
  if (live && !paused && !ui.has('graduate') && !ui.has('debrief')) radio.update(f, s.roster, s.myId, me?.alive && !foot && !film ? hud.procedures.way : null, clock); hud.caption = radio.channel.caption;
  if (ui.has('pause') || ui.has('graduate') || ui.has('debrief') || film) { hud.clear(); st.glass.overlay = []; const you = !paused && killCam.you, p = you && st.project(you); if (p && p.front) { hud.text('You', p.x, p.y - 30, 15, YELLOW, 'center', undefined, 700); hud.line([[p.x - 6, p.y - 19], [p.x, p.y - 13], [p.x + 6, p.y - 19]], YELLOW, 2.2); } } else { hud.spotted = contacts.spotted; hud.relayed = contacts.relayed; hud.draw({ ...f, snap: known }, s, st, controls, clock); } touchPad.show(controls.active && controls.method === 'touch' && !killCam.on); touchPad.update(f.self, controls, foot?.use);
  if (!lessons) { // The score in the picture is final once the match has ended, even when it comes from a server
    if (f.snap.phase === 'live') { if (tally.closed) tally = new Tally(); if (live) { tally.time += dt; ladder.live(tally.time); } } else if (!tally.closed) {
      if (f.snap.race || f.snap.mission) tally.close(); else { const [us, them] = [f.snap.score[team], f.snap.score[team ? 0 : 1]]; ladder.decide(us > them ? 'win' : us < them ? 'loss' : 'draw', tally.total); reward(tally.finish(f.snap.score, team), false); if (us > them) cheer(daily.won(tally.time)); }
    }
  }
  if (f.snap.race?.trial) ui.trialBoard(controls.scoreboard && !paused, f.snap.race.course, hud.ghost?.laps ?? [], hud.best, tally.total ? { total: tally.total, parts: earnings() } : null);
  else if (f.snap.race) { const q = f.snap.race, over = f.snap.phase === 'ended', in1 = q.racers.find((r) => r.id === s.myId)?.finish ?? 0; ui.raceBoard((over || controls.scoreboard || (in1 > 0 && q.clock - in1 > 5)) && !paused, s.roster, s.myId, q, over, tally.total ? { total: tally.total, parts: earnings() } : null); }
  const done = f.snap.phase === 'ended', [a, b] = [f.snap.score[team], f.snap.score[team ? 0 : 1]];
  if (f.snap.mission) { campaign.board(controls.scoreboard && !paused && !done ? f.snap.mission : null); if (done && !ui.has('debrief') && s instanceof LocalSession) debrief(s, f.snap.mission); }
  else if (!f.snap.race) ui.board((done || controls.scoreboard) && !paused && !lessons && !ui.has('debrief'), s.roster, s.myId, f.snap.score, done ? (a > b ? 'Your team wins' : a < b ? 'Your team loses' : 'Draw') : 'Scores', done && tally.total ? { total: tally.total, parts: earnings() } : null, !!f.snap.ground);
  if (done && live && !paused && !ui.has('debrief') && s instanceof LocalSession && ladder.due(dt)) { halt(s); ladder.debrief(tally.total, earnings(), { next: () => { leave(); ui.menu(false); ladder.enter(); }, leave: () => leave() }); }
  ui.encore(done && !paused && !lessons && !f.snap.mission && !ui.has('debrief') ? moments.clips.filter((c) => !c.lost).length : 0, label('replays', controls.method), controls.method === 'touch' ? () => { setPaused(true); void theatre.enter(); } : null);
  const lockOn = f.self.lockTarget !== NO_TARGET && f.self.ammo[controls.weapon] > 0 && !done ? f.self.lock : 0;
  if (film) { hearFilm(); return; }
  sound.around(live ? heard(f, s.myId) : null); sound.rain(live && st.environment.raining(cam.position.y) > 0.3);
  sound.fly(me?.alive && live && !foot ? { rotor: controls.gunner, engine: me.engine, speed: len(me.vel), g: me.g, lift: controls.gunner ? 0 : me.vtol } : null, me?.alive && live && !foot ? lockOn : 0, live ? nearestThreat(f) : null);
}

async function boot(): Promise<void> {
  ui.loading('Fetching the ground'); await new Promise((r) => setTimeout(r, 30)); await Promise.allSettled([document.fonts.load('700 40px "Big Shoulders Stencil"'), document.fonts.load('600 20px "Inter Variable"'), document.fonts.load('700 20px "B612 Mono"')]);
  const code = invitedTo(), early = code && !wasHosting(code) ? exchange().then((x) => x.knock(code, () => {}, new AbortController().signal)) : null; early?.catch(() => {});
  const there = early && (await Promise.race([early.then((d) => d.card, () => null), new Promise<null>((r) => setTimeout(() => r(null), 5000))])); // Load the right map at once
  await travel(there?.map ?? mapPicked(), there?.sky ?? settings.sky); ui.menu(true); ladder.reckon(); answerInvite('', early ?? undefined); addEventListener('hashchange', () => answerInvite());
  // The time the browser gives a frame is evenly spaced; the moment our code happens to run is not, and flying by it shows as judder.
  const beat = () => Number(document.timeline?.currentTime ?? performance.now()); let last = beat();
  stage.engine.runRenderLoop(() => { const now = beat(), dt = Math.min(0.1, (now - last) / 1000); last = now; if (building) return; clock += dt; if (session) play(session, dt); else if (theatre.on) { theatre.frame(dt); hearFilm(); } else menuShot(dt); if (!controls.active) ui.padMenu(); document.body.classList.toggle('flying', controls.active && controls.method !== 'touch'); });
  // Switching apps on a phone must not leave the jet flying on its own.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (session && !session.online) setPaused(true); } else { sound.wake(); stayAwake(); if (session?.online) wasAlive = false; } });
  // For automated checks and the browser console.
  Object.assign(window, { levelflight: { get frame() { return frame; }, get session() { return session; }, get lessons() { return lessons; }, controls, sound, get stage() { return stage; }, get terrain() { return terrain; }, settings, travel, profile, hangar, campaign, ladder, daily, recorder, moments, killCam, theatre, shelf, idle: (dt = 0) => { clock += dt; menuShot(); }, play: (n: number, dt = 1 / 60) => { for (let i = 0; i < n && session; i++) { clock += dt; play(session, dt); } } } });
}
boot().catch((e) => { console.error(e); ui.loading('This browser could not start the 3D view. LevelFlight needs WebGL 2; try a current version of Chrome, Edge, Firefox or Safari.'); });
