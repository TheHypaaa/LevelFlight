import '@fontsource-variable/inter/wght.css';
import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import '@fontsource/big-shoulders-stencil/700.css';
import '@fontsource/big-shoulders-stencil/800.css';
import './style.css';
import {
  CARRIERS, GEAR_HEIGHT, MODE, type Mishap, type GameEvent, JETS, JET_IDS, type JetId, NO_TARGET, type RosterEntry, type Team, Terrain, type Vec3, dist, footing, len, lookRotation, qAxis, qMul, sub, v3,
} from '@levelflight/shared';
import { Controls, type Settings } from './controls.ts';
import { Hud, nearestThreat } from './hud.ts';
import { type Frame, LocalSession, NetSession, type Session } from './session.ts';
import { FRIEND, RED, YELLOW } from './look.ts';
import { Sound } from './audio.ts';
import { TouchPad, goFullscreen } from './touch.ts';
import { Tutorial } from './tutorial.ts';
import { Ui } from './ui.ts';
import { QUALITY, Stage } from './view/stage.ts';
import { Structures } from './view/structures.ts';
import { loadSurfaces } from './view/textures.ts';

const saved = (() => { try { return JSON.parse(localStorage.getItem('levelflight') ?? '{}') as Partial<Settings>; } catch { return {}; } })();
const query = new URLSearchParams(location.search);
const settings: Settings = { sensitivity: 1, invert: false, volume: 0.6, quality: 'medium', name: '', server: '', method: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', autoLevel: true, trained: false, takeoff: 'manual', ...saved, jet: JET_IDS.includes(saved.jet as JetId) ? saved.jet! : 'raptor' };
if (['low', 'medium', 'high'].includes(query.get('quality') ?? '')) settings.quality = query.get('quality') as Settings['quality'];
const save = () => { try { localStorage.setItem('levelflight', JSON.stringify(settings)); } catch { /* private browsing */ } };

/** Same host in production; the Vite dev server runs beside a match server on 2567. */
const serverUrl = query.get('server') ?? ((import.meta.env.VITE_SERVER as string | undefined) || null) ?? (import.meta.env.DEV ? `ws://${location.hostname}:2567` : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
const soloOnly = import.meta.env.VITE_SOLO === '1' && !query.has('server');

const canvas = document.getElementById('view') as HTMLCanvasElement;
const sound = new Sound(); sound.setVolume(settings.volume);
const controls = new Controls(canvas, settings), touchPad = new TouchPad(controls); let lessons: Tutorial | null = null;
let session: Session | null = null, stage: Stage, hud: Hud, terrain: Terrain;
let paused = false, wasAlive = false, clock = 0, deathCam: { pos: Vec3; look: Vec3 } | null = null, frame: Frame | null = null;

const ui = new Ui(settings, {
  learn: () => { sound.start(); const s = new LocalSession(terrain, settings.name.trim() || 'You', settings.jet as JetId, 0, true); begin(s); lessons = new Tutorial(s.world, s.myId, controls, terrain); hud.training = controls.lessons = true; },
  skip: () => controls.pressed.add('skip'), padName: () => controls.padName,
  solo: () => { sound.start(); begin(new LocalSession(terrain, settings.name.trim() || 'You', settings.jet as JetId, 5)); },
  online: (code) => { sound.start(); void joinOnline(code); },
  jet: (id) => { session?.setJet(id); if (session) ui.toast(`You will launch in the ${JETS[id].name} next time.`); },
  changed: () => { sound.setVolume(settings.volume); save(); },
  resume: () => setPaused(false), quit: () => leave(), click: () => sound.click(),
});

async function joinOnline(code: string): Promise<void> {
  ui.joining(true); controls.capture();
  try { begin(await NetSession.join(serverUrl, settings.name.trim() || 'Pilot', settings.jet as JetId, code)); }
  catch (e) { controls.release(); console.warn(e); ui.joining(false, code ? 'No match with that code. Check it, or leave the box empty to join any match.' : 'Could not reach the match server. Start it with "npm run dev", or fly against bots.'); }
}
function begin(s: Session): void {
  if (settings.method === 'touch') goFullscreen(); lessons = null; controls.lessons = false; hud.training = false; ui.graduate(false); ui.coach(null); controls.pressed.clear();
  session = s; frame = null; wasAlive = false; deathCam = null; paused = false; stage.clearJets(); hud.reset(); ui.menu(false); controls.active = true; controls.capture(); canvas.focus();
  setTimeout(() => { if (session === s && controls.captureFailed && controls.method === 'mouse') ui.toast('Mouse capture is blocked here. Move the cursor away from the middle to steer.', 7000); }, 800);
}
function leave(message = ''): void {
  session?.leave(); session = null; lessons = null; hud.training = false; ui.coach(null); ui.graduate(false); touchPad.show(false); ui.padReset(); frame = null; controls.active = false; controls.release(); ui.pause(false); ui.board(false); ui.menu(true, !soloOnly); hud.reset(); stage.glass.overlay = []; stage.clearJets(); sound.fly(null, 0, null); if (message) ui.toast(message, 6000);
}
function setPaused(on: boolean): void {
  if (!session || paused === on) return; paused = on; controls.active = !on; if (session instanceof LocalSession) session.paused = on;
  if (on) { controls.release(); ui.padReset(); ui.pause(true, { training: !!lessons, online: session.online, code: session instanceof NetSession ? session.code : null, jet: settings.jet as JetId }); } else { ui.pause(false); controls.capture(); canvas.focus(); }
}
controls.onEscape = () => setPaused(true);

const WEAPON: Record<string, string> = { gun: 'gun', heat: 'heat seeker', radar: 'radar missile', ground: 'forced down', bounds: 'chased out' };
const MISHAP: Record<Mishap, string> = { gear: 'The landing gear was not down', sink: 'You came down too fast', attitude: 'The wings or nose were not level' };
function onEvent(e: GameEvent, s: Session, f: Frame): void {
  const who = (id: number): RosterEntry | undefined => s.roster.find((r) => r.id === id), myTeam = who(s.myId)?.team ?? 0, col = (r?: RosterEntry) => (r?.id === s.myId ? YELLOW : r?.team === myTeam ? FRIEND : RED);
  const eye = stage.camera.position, away = (p: Vec3) => dist(p, eye), jet = (id: number) => f.snap.jets.find((j) => j.id === id);
  switch (e.t) {
    case 'boom': stage.effects.boom(e.kind, e.pos, eye); if (e.kind !== 'bullet') sound.boom(away(e.pos), e.kind === 'jet'); break;
    case 'flare': { const j = jet(e.id); if (j) { stage.effects.flare(j); sound.flare(away(j.pos)); } break; }
    case 'launch': { const j = jet(e.id); if (j) sound.launch(away(j.pos)); break; }
    case 'hit': if (e.by === s.myId) { hud.hit(clock); sound.hitMarker(); } if (e.victim === s.myId) { hud.hurt(clock, jet(e.by)?.pos ?? null); sound.hurt(); } break;
    case 'kill': {
      const v = who(e.victim), k = who(e.killer);
      hud.push(k ? [[k.name, col(k)], [WEAPON[e.weapon] ?? '', '#c9d6df'], [v?.name ?? '', col(v)]] : [[v?.name ?? '', col(v)], [e.weapon === 'bounds' ? 'left the combat area' : 'crashed', '#c9d6df']], clock);
      if (e.killer === s.myId) { hud.say(`${v?.name} is down`, '', clock + 2.4, YELLOW); sound.kill(); }
      if (e.victim === s.myId) hud.say(k ? `Shot down by ${k.name}` : e.weapon === 'bounds' ? 'You left the combat area' : 'You crashed', k ? JETS[k.type].name : e.why ? MISHAP[e.why] : '', clock + 3.6, RED);
      break;
    }
    case 'spawn': if (e.id === s.myId && !lessons) hud.say(e.from === 'carrier' ? 'On the catapult' : 'On the runway', JETS[who(e.id)?.type ?? 'falcon'].name, clock + 2.2); break;
    case 'catapult': { const j = jet(e.id); if (j) sound.catapult(away(j.pos)); break; }
    case 'touch': { const j = jet(e.id); if (j) { stage.effects.touchdown(j); sound.touchdown(away(j.pos)); } break; }
    case 'trap': { const j = jet(e.id); if (j) sound.trap(away(j.pos)); break; }
    case 'match': if (e.phase === 'live') hud.say('New match', 'First team to 25 kills wins', clock + 3); break;
  }
}

/** Slow orbit around the chosen jet, waiting on deck. */
function menuShot(): void {
  const c = CARRIERS[0], a = 0.8 + Math.sin(clock * 0.09) * 0.45, p = Structures.onDeck(0, -9, GEAR_HEIGHT, 36), pos = v3(p.x, p.y, p.z), gear = 0.012;
  stage.placeJet(0, settings.jet as JetId, 0, pos, qMul(qAxis(v3(0, 1, 0), c.heading), qAxis(v3(1, 0, 0), -gear)), true, 0, 1);
  const r = 27, h = c.heading + a, from = v3(pos.x + Math.sin(h) * r, pos.y + 4.4 + Math.sin(clock * 0.13) * 1.1, pos.z + Math.cos(h) * r), q = lookRotation(sub(v3(pos.x, pos.y + 0.6, pos.z), from));
  // Shift the view so the jet sits right of the menu.
  const shift = innerWidth > 900 ? -0.12 : 0, q2 = qMul(q, qAxis(v3(0, 1, 0), shift)); stage.camera.position.set(from.x, from.y, from.z); stage.camera.rotationQuaternion!.set(q2.x, q2.y, q2.z, q2.w); stage.camera.fov = 0.8; stage.render(1 / 60, pos);
}

function teach(t: Tutorial, s: Session, f: Frame, dt: number): void {
  t.update(dt); stage.placeRing(t.ring?.at ?? null, t.ring?.dir, t.ringSize); hud.marker = t.ring?.at ?? null; ui.coach(paused ? null : t.lesson());
  if (!t.finished || !(s instanceof LocalSession) || s.paused) return;
  settings.trained = true; save(); s.paused = true; controls.active = false; controls.release(); ui.padReset(); ui.graduate(true, t.tips()); hud.marker = null;
}

function play(s: Session, dt: number): void {
  const f = s.update(dt, (st, alive) => controls.tick(st, alive && !paused)); if (s.lost) { leave(s.lost); return; } if (!f) { stage.render(dt, stage.camera.position); return; }
  frame = f; const team: Team = s.roster.find((r) => r.id === s.myId)?.team ?? 0; controls.jet = s.roster.find((r) => r.id === s.myId)?.type ?? 'falcon'; controls.cockpit = stage.hasCockpit(controls.jet); controls.teamOf = (id) => s.roster.find((r) => r.id === id)?.team ?? 0;
  const me = f.me; if (me?.alive && !wasAlive) { controls.reset(me); deathCam = null; } controls.frame(dt, me, f.snap, team);
  if (me?.alive && controls.pressed.has('gear')) { if (me.mode === MODE.air) sound.gear(); else sound.denied(); }
  if (me?.alive && controls.active && controls.triedMissile && (f.self.lock < 1 || f.self.ammo[controls.weapon] === 0)) sound.denied(); if (lessons) teach(lessons, s, f, paused ? 0 : dt); controls.pressed.clear(); if (session !== s) return;

  const cam = stage.camera, st = stage;
  if (me?.alive) {
    const speed = len(me.vel), v = controls.camera(me, speed), shake = st.effects.shake * 0.9 + (me.firing ? 0.16 : 0) + Math.max(0, me.engine - 1) * 0.05 + (me.g > 7 ? 0.08 : 0) + (me.mode === MODE.stroke || me.mode === MODE.trap ? speed * 0.0025 : 0), j = () => (Math.random() - 0.5) * shake;
    // Never let hills or deck swallow the camera.
    const inside = controls.view === 'cockpit', floor = inside ? -Infinity : Math.max(terrain.surface(v.pos.x, v.pos.z) + 3, (footing(v.pos)?.height ?? -9) + 1.2); cam.position.set(v.pos.x + j(), Math.max(floor, v.pos.y) + j(), v.pos.z + j()); cam.rotationQuaternion!.set(v.rot.x, v.rot.y, v.rot.z, v.rot.w);
    const want = (inside ? 1.18 : 0.98) + Math.min(0.16, Math.max(0, speed - 180) / 1500) + Math.max(0, me.engine - 1) * 0.06; cam.fov += (want - cam.fov) * (1 - Math.exp(-dt * 3));
    deathCam = { pos: v3(cam.position.x, cam.position.y, cam.position.z), look: { ...me.pos } };
  } else if (deathCam) { // Hold where it happened, then drift up.
    deathCam.pos.y += dt * 9; const q = lookRotation(sub(deathCam.look, deathCam.pos)); cam.position.set(deathCam.pos.x, deathCam.pos.y, deathCam.pos.z); cam.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
  }
  wasAlive = !!me?.alive; const live = !(s instanceof LocalSession && s.paused);
  const roster = new Map(s.roster.map((r) => [r.id, r])), flight = me?.alive && controls.view === 'cockpit' ? { me, self: f.self, snap: f.snap, roster, target: controls.target, weapon: controls.weapon, throttle: controls.throttle } : null;
  st.sync(f.snap, roster, me?.alive && controls.view === 'nose' ? s.myId : -1, live ? dt : 0, flight);
  for (const e of s.takeEvents()) { onEvent(e, s, f); lessons?.onEvent(e); }
  st.render(live ? dt : 0, me?.alive ? me.pos : cam.position); hud.fps += (1 / Math.max(0.001, dt) - hud.fps) * 0.05;
  if (ui.has('pause') || ui.has('graduate')) { hud.clear(); st.glass.overlay = []; } else hud.draw(f, s, st, controls, clock); touchPad.show(controls.active && controls.method === 'touch'); touchPad.update(f.self, controls, (s.roster.find((r) => r.id === s.myId)?.type ?? 'falcon'));
  const done = f.snap.phase === 'ended', [a, b] = [f.snap.score[team], f.snap.score[team ? 0 : 1]];
  ui.board((done || controls.scoreboard) && !paused && !lessons, s.roster, s.myId, f.snap.score, done ? (a > b ? 'Your team wins' : a < b ? 'Your team loses' : 'Draw') : 'Scores');
  const lockOn = f.self.lockTarget !== NO_TARGET && f.self.ammo[controls.weapon] > 0 && !done ? f.self.lock : 0;
  sound.fly(me?.alive && live ? { engine: me.engine, speed: len(me.vel), g: me.g } : null, me?.alive && live ? lockOn : 0, live ? nearestThreat(f) : null);
}

async function boot(): Promise<void> {
  ui.loading('Raising the islands'); await new Promise((r) => setTimeout(r, 30)); await Promise.allSettled([document.fonts.load('700 40px "Big Shoulders Stencil"'), document.fonts.load('600 20px "Inter Variable"'), document.fonts.load('700 20px "B612 Mono"')]);
  const ready = loadSurfaces(QUALITY[settings.quality].ground); terrain = new Terrain(); ui.loading('Launching the fleet'); const surfaces = await ready; await new Promise((r) => setTimeout(r, 30));
  stage = new Stage(canvas, terrain, settings.quality, surfaces); await stage.loadModels(); hud = new Hud(document.getElementById('hud') as HTMLCanvasElement, stage.environment.mapImage, terrain); hud.showNet = query.has('net') || import.meta.env.DEV;
  menuShot(); await Promise.race([stage.scene.whenReadyAsync(true), new Promise((r) => setTimeout(r, 12000))]); menuShot(); ui.loading(null); ui.menu(true, !soloOnly);
  let last = performance.now();
  stage.engine.runRenderLoop(() => { const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt; if (session) play(session, dt); else menuShot(); if (!controls.active) ui.padMenu(); });
  // For automated checks and the browser console.
  Object.assign(window, { levelflight: { get frame() { return frame; }, get session() { return session; }, get lessons() { return lessons; }, controls, stage, terrain, play: (n: number, dt = 1 / 60) => { for (let i = 0; i < n && session; i++) { clock += dt; play(session, dt); } } } });
}
boot().catch((e) => { console.error(e); ui.loading('This browser could not start the 3D view. LevelFlight needs WebGL 2; try a current version of Chrome, Edge, Firefox or Safari.'); });
