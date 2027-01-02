/** The recordings of voices: one for every match and one for the campaign. */
export type Sheet = 'radio' | 'campaign' | 'radarplane';
/** Something heard from the camera: how far, which side from -1 to 1, and how fast it is coming closer in m/s. */
export interface Heard { d: number; pan: number; closing: number }
/** `gun` is your own; the rest is the nearest of each kind. */
export interface Surroundings { gun: boolean; guns: Heard | null; jet: Heard | null; /** A helicopter. */ rotor: Heard | null; missile: Heard | null }
interface Voice { gain: GainNode; filter: BiquadFilterNode; pan: StereoPannerNode }

/** Everything but the voices on the radio is synthesised. */
export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private noise!: AudioBuffer; private volume = 0.6;
  private engine: { roar: GainNode; roarF: BiquadFilterNode; whine: GainNode; osc: OscillatorNode; burn: GainNode; wind: GainNode } | null = null;
  private tone: { osc: OscillatorNode; gain: GainNode } | null = null; private voices: { gun: Voice; guns: Voice; jet: Voice; rotor: Voice; missile: Voice; rain: Voice } | null = null; private wasFiring = false; private lastBeep = 0;

  private radio: { gain: GainNode; sheets: Map<Sheet, AudioBuffer>; now: AudioBufferSourceNode | null } | null = null; private radioVolume = 0.8;

  /** Browsers only allow sound after a click. */
  start(): void {
    if (this.ctx) { this.wake(); return; }
    let c: AudioContext; try { c = new AudioContext(); } catch { return; }
    this.ctx = c; this.master = c.createGain(); this.master.gain.value = this.volume; const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.9 + (Math.random() * 2 - 1) * 0.42; d[i] = b; }
    const loop = (freq: number, type: BiquadFilterType, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(0, Math.random()); return { f, g }; };
    const roar = loop(320, 'lowpass', 0.4), burn = loop(110, 'lowpass', 1.2), wind = loop(1900, 'bandpass', 0.5), osc = c.createOscillator(), whine = c.createGain(); osc.type = 'sawtooth'; osc.frequency.value = 700; whine.gain.value = 0;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2400; wf.Q.value = 3; osc.connect(wf); wf.connect(whine); whine.connect(this.master); osc.start();
    this.engine = { roar: roar.g, roarF: roar.f, whine, osc, burn: burn.g, wind: wind.g };
    const to = c.createOscillator(), tg = c.createGain(); to.type = 'square'; tg.gain.value = 0; const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 2200; to.connect(tf); tf.connect(tg); tg.connect(this.master); to.start(); this.tone = { osc: to, gain: tg };
    const voice = (type: BiquadFilterType, freq: number, q: number): Voice => { const filter = c.createBiquadFilter(), gain = c.createGain(), pan = c.createStereoPanner(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q; gain.gain.value = 0; filter.connect(gain); gain.connect(pan); pan.connect(this.master); return { filter, gain, pan }; };
    const hiss = (into: AudioNode) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(into); s.start(0, Math.random()); };
    // A rotary cannon is a buzz: noise chopped 62 times a second over a low growl of the same pitch. Rotor blades are the same, only slower.
    const chopped = (freq: number, rate: number, hum: number): Voice => {
      const v = voice('lowpass', freq, 0.8), chop = c.createGain(), depth = c.createGain(), o = c.createOscillator(), growl = c.createGain(); chop.gain.value = 0.55; depth.gain.value = 0.55; growl.gain.value = hum; o.type = 'sawtooth'; o.frequency.value = rate;
      o.connect(depth); depth.connect(chop.gain); hiss(chop); chop.connect(v.filter); o.connect(growl); growl.connect(v.filter); o.start(); return v;
    };
    const jet = voice('lowpass', 600, 0.5), missile = voice('bandpass', 2200, 0.7); hiss(jet.filter); hiss(missile.filter); const rain = voice('highpass', 2600, 0.4); hiss(rain.filter); this.voices = { gun: chopped(2600, 62, 0.32), guns: chopped(1300, 62, 0.32), rotor: chopped(520, 19, 0.6), jet, missile, rain };
    const rg = c.createGain(); rg.gain.value = this.radioVolume; rg.connect(this.master); this.radio = { gain: rg, sheets: new Map(), now: null }; for (const s of this.wanted) void this.tune(s);
    addEventListener('pointerdown', () => this.wake());
  }
  /** Phones silence the game for calls and other apps, and only start it again when asked. */
  wake(): void { if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); }
  setVolume(v: number): void { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  /** Continuous sounds, once per frame. Pass null when not flying. */
  fly(s: { /** Under rotors, which drown the engine and have a voice of their own. */ rotor?: boolean; engine: number; speed: number; g: number; /** Lift fan, 0 to 1. */ lift: number } | null, lock: number, threat: number | null): void {
    const c = this.ctx, e = this.engine; if (!c || !e || !this.tone) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.08) => p.setTargetAtTime(v, t, k);
    const dry = s ? Math.min(1, s.engine) * (s.rotor ? 0.35 : 1) : 0, ab = s ? Math.max(0, s.engine - 1) : 0, fan = s?.lift ?? 0;
    set(e.roar.gain, s ? 0.12 + dry * 0.26 + fan * 0.16 : 0); set(e.roarF.frequency, 220 + dry * 420 + ab * 500); set(e.whine.gain, s ? 0.006 + dry * 0.012 + fan * 0.022 : 0); set(e.osc.frequency, 420 + dry * 620 + fan * 380); set(e.burn.gain, ab * 0.95); set(e.wind.gain, s ? Math.min(0.3, (s.speed / 420) ** 2 * 0.16 + Math.max(0, s.g - 3) * 0.025) : 0);
    // Growl while locking, solid tone when locked. A missile warning takes over.
    if (threat !== null) { const gap = threat < 700 ? 0.09 : threat < 1600 ? 0.17 : 0.3, on = t % gap < gap * 0.5; this.tone.osc.frequency.setValueAtTime(1180, t); set(this.tone.gain.gain, on ? 0.075 : 0, 0.004); }
    else if (lock >= 1) { this.tone.osc.frequency.setValueAtTime(860, t); set(this.tone.gain.gain, 0.035, 0.01); }
    else if (lock > 0.02) { this.tone.osc.frequency.setValueAtTime(560, t); set(this.tone.gain.gain, t % 0.2 < 0.1 ? 0.03 : 0, 0.005); }
    else set(this.tone.gain.gain, 0, 0.02);
  }
  /** Everything nearby, once per frame. Pass null when paused or in the menu. */
  around(s: Surroundings | null): void {
    const c = this.ctx, v = this.voices; if (!c || !v) return; const t = c.currentTime, set = (p: AudioParam, x: number, k = 0.06) => p.setTargetAtTime(x, t, k), firing = !!s?.gun;
    set(v.gun.gain.gain, firing ? 0.85 : 0, firing ? 0.006 : 0.02); if (this.wasFiring && !firing) this.burst(0.35, 900, 0.45, { to: 120 }); this.wasFiring = firing;
    const place = (x: Voice, h: Heard | null | undefined, loud: number, freq: number) => { set(x.gain.gain, h ? loud * this.near(h.d) : 0, h ? 0.05 : 0.12); if (!h) return; set(x.pan.pan, Math.max(-0.85, Math.min(0.85, h.pan))); set(x.filter.frequency, freq * Math.max(0.5, Math.min(1.9, 340 / Math.max(120, 340 - h.closing * 0.55)))); };
    place(v.guns, s?.guns, 0.7, 1300); place(v.jet, s?.jet, 0.95, 620); place(v.rotor, s?.rotor, 1.25, 520); place(v.missile, s?.missile, 1.1, 2200);
  }
  /** Recordings that this visit has needed so far, and those on their way. */
  private wanted = new Set<Sheet>(['radio']); private fetching = new Set<Sheet>();
  /** Fetches the voices, but only once somebody wants to hear them. */
  private async tune(sheet: Sheet): Promise<void> {
    if (!this.ctx || !this.radio || this.radio.sheets.has(sheet) || this.fetching.has(sheet) || !this.radioVolume) return; this.fetching.add(sheet);
    try { const r = await fetch(`${import.meta.env.BASE_URL}sound/${sheet}.mp3`); if (r.ok) this.radio.sheets.set(sheet, await this.ctx.decodeAudioData(await r.arrayBuffer())); } catch { /* The words are on the screen */ } this.fetching.delete(sheet);
  }
  /** Get the voices of the campaign, which nobody else needs. */
  story(): void { this.wanted.add('campaign'); void this.tune('campaign'); }
  /** Get the voice of the radar plane, for the modes that have one. */
  radarPlane(): void { this.wanted.add('radarplane'); void this.tune('radarplane'); }
  setRadio(v: number): void { this.radioVolume = v; if (this.ctx && this.radio) this.radio.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); for (const s of this.wanted) void this.tune(s); }
  /** Says one line of a recording, cutting off the one before. Without a length it only does the latter. */
  voice(start = 0, length = 0, sheet: Sheet = 'radio'): void {
    const c = this.ctx, r = this.radio; if (!c || !r) return; try { r.now?.stop(); } catch { /* It had not begun */ } r.now = null; const sound = r.sheets.get(sheet); if (!sound || !length || !this.radioVolume) return;
    const s = c.createBufferSource(); s.buffer = sound; s.connect(r.gain); s.start(0, Math.max(0, start - 0.03), length + 0.12); r.now = s; // A little more at both ends, since browsers disagree on where an MP3 begins
  }
  private burst(dur: number, freq: number, gain: number, opts: { to?: number; type?: BiquadFilterType; q?: number; attack?: number } = {}): void {
    const c = this.ctx; if (!c || gain < 0.004) return; const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = opts.type ?? 'lowpass'; f.Q.value = opts.q ?? 0.7;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to ?? freq * 0.3), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (opts.attack ?? 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private near = (d: number): number => 1 / (1 + (d / 260) ** 1.5);
  launch(d: number): void { this.burst(1.5, 2600, 0.8 * this.near(d), { to: 300, attack: 0.03 }); }
  flare(d: number): void { for (let i = 0; i < 4; i++) setTimeout(() => this.burst(0.22, 3800, 0.42 * this.near(d), { to: 900, type: 'bandpass' }), i * 85); }
  boom(d: number, big: boolean): void { setTimeout(() => { this.burst(big ? 2.4 : 1.5, big ? 700 : 900, (big ? 2.2 : 1.5) * this.near(d * 0.45), { to: 40 }); }, Math.min(900, d / 1.2)); }
  /** Thunder, `d` metres away: a crack when it is close, then a long roll. It arrives a while after the flash. */
  thunder(d: number): void { setTimeout(() => { const k = 1 / (1 + (d / 2600) ** 2); if (d < 3200) this.burst(0.5, 2400, 0.6 * k, { to: 200, attack: 0.02 }); this.burst(4.5, 260, 1.7 * k, { to: 45, attack: 0.25 }); setTimeout(() => this.burst(3.5, 150, 1.3 * k, { to: 38, attack: 0.6 }), 900); }, Math.min(5000, d * 1.1)); }
  /** Rain on the canopy, for as long as it is on. */
  rain(on: boolean): void { const c = this.ctx; if (!c || !this.voices) return; this.voices.rain.gain.gain.setTargetAtTime(on ? 0.075 : 0, c.currentTime, 0.4); }
  catapult(d: number): void { this.burst(2.6, 900, 1.3 * this.near(d), { to: 3200, type: 'bandpass', attack: 0.05 }); this.burst(0.5, 160, 1.6 * this.near(d), { to: 50 }); }
  touchdown(d: number): void { this.burst(0.35, 2400, 0.7 * this.near(d), { to: 900, type: 'bandpass', q: 3 }); this.burst(0.3, 200, 1.4 * this.near(d), { to: 45 }); }
  trap(d: number): void { this.burst(1.9, 1700, 0.8 * this.near(d), { to: 240, type: 'bandpass', q: 5, attack: 0.03 }); }
  gear(): void { this.burst(2.6, 420, 0.4, { to: 300, type: 'bandpass', q: 6, attack: 0.15 }); setTimeout(() => this.burst(0.12, 300, 0.7, { to: 60 }), 2700); }
  /** A helicopter's sonar: the ping, and the echo of what it found. 2 is a boat nearby, 1 something far off. */
  sonar(heard: 0 | 1 | 2): void { this.ring(1480, 1.1, 0.085); if (heard) setTimeout(() => this.ring(heard > 1 ? 1290 : 1180, heard > 1 ? 0.9 : 0.6, heard > 1 ? 0.075 : 0.03), heard > 1 ? 420 : 900); }
  private ring(f: number, dur: number, gain: number): void { const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.96, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02); }
  /** Something big goes off under water: less crack, more rumble. */
  depth(d: number): void { this.burst(2.8, 300, 2.4 * this.near(d * 0.4), { to: 35, attack: 0.03 }); setTimeout(() => this.burst(1.8, 1500, 0.5 * this.near(d), { to: 500, type: 'bandpass', attack: 0.2 }), 300); }
  /** A shot from a rifle, and the noises of somebody on foot. */
  rifle(d: number, own: boolean): void { if (own) { this.burst(0.05, 5200, 0.5, { to: 1400, type: 'highpass', attack: 0.001 }); this.burst(0.19, 1900, 0.95, { to: 130, attack: 0.002 }); return; } const k = this.near(d * 2.4); this.burst(0.16 + Math.min(0.2, d / 400), 1500, 0.55 * k, { to: 120, attack: 0.003 }); }
  step(run: boolean): void { this.burst(0.09, run ? 520 : 380, run ? 0.2 : 0.11, { to: 90 }); this.burst(0.05, 2600, run ? 0.05 : 0.025, { to: 1200, type: 'bandpass' }); }
  reload(): void { for (const [t, f, g] of [[180, 1500, 0.25], [1150, 1100, 0.34], [1650, 2300, 0.28]] as const) setTimeout(() => { this.burst(0.06, f, g, { to: f * 0.4, type: 'bandpass', q: 2 }); }, t); }
  /** A charge ticks, quicker toward its end. */
  tick(): void { this.blip(1900, 0.05, 0.1); }
  hitMarker(): void { this.blip(1500, 0.05, 0.13); }
  hurt(): void { this.burst(0.25, 2000, 0.9, { to: 180 }); }
  kill(): void { this.blip(740, 0.09, 0.14); setTimeout(() => this.blip(1110, 0.16, 0.14), 90); }
  denied(): void { const n = performance.now(); if (n - this.lastBeep < 250) return; this.lastBeep = n; this.blip(190, 0.12, 0.12); }
  /** A race: seconds before the start, the start, and a gate flown through. */
  count(): void { this.blip(440, 0.16, 0.16); }
  go(): void { this.blip(880, 0.5, 0.18); }
  gate(): void { this.blip(980, 0.07, 0.08); setTimeout(() => this.blip(1310, 0.1, 0.08), 60); }
  /** The afterburner gets a gift: close past a rival. */
  fill(): void { this.blip(620, 0.06, 0.09); setTimeout(() => this.blip(930, 0.12, 0.09), 50); }
  click(): void { this.blip(520, 0.04, 0.07); }
  private blip(f: number, dur: number, gain: number): void { const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02); }
}
