/** On-screen controls for phones and tablets. Writes to Controls.touch; the flying itself happens there. */
import { isLarge, MISSILES, handling, MODE, ORDER, LADDER, footing, type SelfState, clamp } from '@levelflight/shared';
import { type Action, label } from './bindings.ts';
import { type Controls, SLIDER } from './controls.ts';
import { el } from './ui.ts';
import { type Sight, sightsOf } from './view/cockpit.ts';

/** How far the thumb moves for full deflection, in CSS pixels. */
const REACH = 62;
/** How close to the middle the slider catches on the base speed. */
const CATCH = 0.08;

const SHORT: Record<Sight, string> = { clear: 'Clear', night: 'Night', thermal: 'Heat' };

export class TouchPad {
  private root = el('div', { cls: 'touch' }); private ctl: Controls; private counts = new Map<Action, HTMLElement>(); private buttons = new Map<Action, HTMLElement>();
  private base = el('div', { cls: 'stick' }, el('i')); private fill = el('i'); private slider!: HTMLElement; private shown = false;

  constructor(ctl: Controls) {
    this.ctl = ctl; this.root.hidden = true;
    const zone = el('div', { cls: 'zone' }); this.stick(zone); const slider = (this.slider = el('div', { cls: 'slider glass', ariaLabel: 'Speed' }, el('b'), this.fill)); this.throttle(slider);
    this.root.append(this.lookZone(), zone, this.base, slider, el('p', { cls: 'turn' }, 'Turn your phone sideways to see more'));
    const bar = el('div', { cls: 'tools glass' }); this.root.append(bar); for (const a of ['lookBack', 'scores', 'view', 'pause'] as const) this.button(a, 'tool', bar);
    for (const a of ['gun', 'missile', 'flare', 'swap', 'target', 'again'] as const) this.button(a, 'fire glass');
    for (const a of ['gear', 'hook', 'vtol', 'launch', 'order', 'regroup', 'call', 'thermal'] as const) this.button(a, 'small glass');
    for (const a of ['shoot', 'sights', 'crouch', 'jump', 'reload'] as const) this.button(a, 'boot glass'); this.button('use', 'small glass'); this.drag(this.buttons.get('shoot')!);
    // Before the menus, so they open on top.
    document.getElementById('ui')!.before(this.root);
  }

  show(on: boolean): void { if (on === this.shown) return; this.shown = on; this.root.hidden = !on; }

  /** Counts, lock and speed, once per frame. */
  update(self: SelfState, c: Controls, /** What the use button would do on foot. */ use: 'set' | 'enter' | null = null): void {
    const foot = c.boots.on; this.root.classList.toggle('afoot', foot); if (!this.shown) return; this.when('use', foot ? !!use : c.exit !== null); this.put('use', foot ? (use === 'enter' ? 'Get in' : use ? 'Hold' : '') : 'Get out'); this.buttons.get('use')!.classList.add('ready'); if (foot) { this.buttons.get('sights')!.classList.toggle('ready', c.boots.aiming); this.buttons.get('crouch')!.classList.toggle('ready', c.boots.crouched); return; }
    const m = self.flight.mode, spec = c.spec, w = c.weapon, ready = MISSILES[w].class !== 'missile' || self.lock >= 1;
    this.put('missile', `${self.ammo[w]}/${c.caps[w]}`); this.put('swap', c.carried.length ? MISSILES[w].short : 'Empty'); this.put('flare', `${self.flares}/${spec.flares}`); this.put('gun', self.jammed ? 'Hot' : '');
    this.buttons.get('missile')!.classList.toggle('ready', ready && self.ammo[w] > 0);
    this.put('gear', c.gear ? 'Down' : 'Up'); this.put('hook', c.hook ? 'Down' : 'Up'); this.put('vtol', c.hover ? 'On' : 'Off');
    for (const a of ['gun', 'missile', 'swap', 'target', 'gear'] as const) this.when(a, !c.racing && !(a === 'gun' && spec.noGun)); // A race has nothing to shoot with
    this.when('gear', !c.racing && (!c.rotor || !!handling(c.jet).retracts)); this.when('again', c.trial);
    this.when('hook', !c.racing && m === MODE.air && c.gear && !spec.hovers && !spec.heavy && !c.rotor); this.when('vtol', !!spec.hovers && !c.racing); this.buttons.get('vtol')!.classList.toggle('ready', c.hover); this.when('launch', !c.rotor && !isLarge(spec) && (m === MODE.catapult || m === MODE.trap || (m === MODE.roll && footing(self.flight.pos)?.kind === 'deck'))); this.buttons.get('launch')!.classList.toggle('ready', m !== MODE.catapult || self.flight.engine >= 0.95);
    this.when('order', c.wingmen > 0 && m === MODE.air && !c.racing); this.put('order', ['Cover', 'Attack', 'Free', 'Regroup'][c.wingOrder]); this.buttons.get('order')!.classList.toggle('ready', c.wingOrder === ORDER.attack);
    this.when('regroup', c.wingmen > 0 && m === MODE.air && !c.racing && !c.lessons); this.buttons.get('regroup')!.classList.toggle('ready', c.wingOrder === ORDER.regroup);
    const next = self.calls.at(-1); this.when('call', !!next && m === MODE.air && !c.racing); if (next) this.put('call', LADDER.find((r) => r.what === next)!.name); this.buttons.get('call')!.classList.add('ready');
    this.when('thermal', c.helmet); this.buttons.get('thermal')!.classList.toggle('ready', !!c.sight); const many = sightsOf(c.jet).length > 1, name = this.buttons.get('thermal')!.firstChild!, text = many ? 'Visor' : label('thermal', 'touch'); this.put('thermal', many ? (c.sight ? SHORT[c.sight] : 'Off') : ''); if (name.nodeValue !== text) name.nodeValue = text;
    const at = c.touch.throttle, flying = m === MODE.air || m === MODE.grid; this.fill.style.height = `${at * 100}%`; this.fill.className = !c.hovering && !c.rotor && at > SLIDER.burner ? 'hot' : ''; this.slider.classList.toggle('hover', c.hovering || c.rotor); this.slider.classList.toggle('mid', flying && !c.hovering && !c.rotor);
  }
  private put(a: Action, text: string): void { const e = this.counts.get(a)!; if (e.textContent !== text) e.textContent = text; }

  private when(a: Action, on: boolean): void { this.buttons.get(a)!.hidden = !on; }
  private button(a: Action, kind: string, into: HTMLElement = this.root): void {
    const count = el('small'), b = el('button', { type: 'button', cls: `${kind} ${a}` }, label(a, 'touch'), count), c = this.ctl; this.counts.set(a, count); this.buttons.set(a, b);
    const up = () => { c.touch.held.delete(a); b.classList.remove('on'); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (a === 'pause') { c.onEscape(); return; } c.touch.held.add(a); c.pressed.add(a); b.classList.add('on'); });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); b.dataset.glass = a; into.append(b);
  }

  /** Dragging on an empty spot on the right looks around. */
  private lookZone(): HTMLElement {
    let id = -1, x = 0, y = 0; const zone = el('div', { cls: 'look' }), held = this.ctl.touch.held;
    zone.addEventListener('pointerdown', (e) => { if (id >= 0) return; e.preventDefault(); id = e.pointerId; zone.setPointerCapture(id); x = e.clientX; y = e.clientY; held.add('look'); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dx = e.clientX - x, dy = e.clientY - y; if (this.ctl.boots.on) this.ctl.boots.turn(dx * 0.0062, dy * 0.005); else this.ctl.turnGaze(dx * 0.009, dy * 0.007); x = e.clientX; y = e.clientY; });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; held.delete('look'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end); return zone;
  }

  /** The thumb on the trigger looks around at the same time. */
  private drag(b: HTMLElement): void {
    let x = 0, y = 0; b.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; });
    b.addEventListener('pointermove', (e) => { if (!b.hasPointerCapture(e.pointerId)) return; this.ctl.boots.turn((e.clientX - x) * 0.0062, (e.clientY - y) * 0.005); x = e.clientX; y = e.clientY; });
  }

  /** The stick appears wherever the thumb lands. */
  private stick(zone: HTMLElement): void {
    let id = -1, x0 = 0, y0 = 0; const t = this.ctl.touch, knob = this.base.firstElementChild as HTMLElement;
    const draw = (x: number, y: number) => { this.base.style.translate = `${x0}px ${y0}px`; knob.style.translate = `${x}px ${y}px`; };
    zone.addEventListener('pointerdown', (e) => { if (id >= 0) return; e.preventDefault(); id = e.pointerId; zone.setPointerCapture(id); x0 = e.clientX; y0 = e.clientY; t.steering = true; this.base.classList.add('on'); draw(0, 0); });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return; let x = e.clientX - x0, y = e.clientY - y0; const l = Math.hypot(x, y);
      if (l > REACH) { x0 += x * (1 - REACH / l); y0 += y * (1 - REACH / l); x *= REACH / l; y *= REACH / l; } // Drag the base along, so turning back is instant.
      t.x = x / REACH; t.y = y / REACH; draw(x, y);
    });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; t.x = t.y = 0; t.steering = false; this.base.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  }

  private throttle(slider: HTMLElement): void {
    const t = this.ctl.touch, set = (e: PointerEvent) => { const r = slider.getBoundingClientRect(), v = clamp((r.bottom - e.clientY) / r.height, 0, 1); t.throttle = this.slider.classList.contains('mid') && Math.abs(v - 0.5) < CATCH ? 0.5 : v; };
    slider.addEventListener('pointerdown', (e) => { e.preventDefault(); slider.setPointerCapture(e.pointerId); t.sliding = true; set(e); }); slider.addEventListener('lostpointercapture', () => { t.sliding = false; }); slider.addEventListener('pointermove', (e) => { if (slider.hasPointerCapture(e.pointerId)) set(e); });
  }
}

/** Phones: fill the screen and lie down. iPhones allow neither, so failures are ignored. */
export function goFullscreen(): void {
  void (async () => { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await (screen.orientation as unknown as { lock(o: string): Promise<void> }).lock('landscape'); } catch { /* not supported */ } })();
}
