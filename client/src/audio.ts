/** Every sound is synthesised, so there are no audio files to license or download. */
export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private noise!: AudioBuffer; private volume = 0.6;
  private engine: { roar: GainNode; roarF: BiquadFilterNode; whine: GainNode; osc: OscillatorNode; burn: GainNode; wind: GainNode } | null = null;
  private tone: { osc: OscillatorNode; gain: GainNode } | null = null; private lastGun = 0; private lastBeep = 0;

  /** Browsers only allow sound after a click. */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    let c: AudioContext; try { c = new AudioContext(); } catch { return; }
    this.ctx = c; this.master = c.createGain(); this.master.gain.value = this.volume; const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.9 + (Math.random() * 2 - 1) * 0.42; d[i] = b; }
    const loop = (freq: number, type: BiquadFilterType, q: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(0, Math.random()); return { f, g }; };
    const roar = loop(320, 'lowpass', 0.4), burn = loop(110, 'lowpass', 1.2), wind = loop(1900, 'bandpass', 0.5), osc = c.createOscillator(), whine = c.createGain(); osc.type = 'sawtooth'; osc.frequency.value = 700; whine.gain.value = 0;
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2400; wf.Q.value = 3; osc.connect(wf); wf.connect(whine); whine.connect(this.master); osc.start();
    this.engine = { roar: roar.g, roarF: roar.f, whine, osc, burn: burn.g, wind: wind.g };
    const to = c.createOscillator(), tg = c.createGain(); to.type = 'square'; tg.gain.value = 0; const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 2200; to.connect(tf); tf.connect(tg); tg.connect(this.master); to.start(); this.tone = { osc: to, gain: tg };
  }
  setVolume(v: number): void { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }

  /** Continuous sounds, once per frame. Pass null when not flying. */
  fly(s: { engine: number; speed: number; g: number } | null, lock: number, threat: number | null): void {
    const c = this.ctx, e = this.engine; if (!c || !e || !this.tone) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.08) => p.setTargetAtTime(v, t, k);
    const dry = s ? Math.min(1, s.engine) : 0, ab = s ? Math.max(0, s.engine - 1) : 0;
    set(e.roar.gain, s ? 0.12 + dry * 0.26 : 0); set(e.roarF.frequency, 220 + dry * 420 + ab * 500); set(e.whine.gain, s ? 0.006 + dry * 0.012 : 0); set(e.osc.frequency, 420 + dry * 620); set(e.burn.gain, ab * 0.95); set(e.wind.gain, s ? Math.min(0.3, (s.speed / 420) ** 2 * 0.16 + Math.max(0, s.g - 3) * 0.025) : 0);
    // Growl while locking, solid tone when locked. A missile warning takes over.
    if (threat !== null) { const gap = threat < 700 ? 0.09 : threat < 1600 ? 0.17 : 0.3, on = t % gap < gap * 0.5; this.tone.osc.frequency.setValueAtTime(1180, t); set(this.tone.gain.gain, on ? 0.075 : 0, 0.004); }
    else if (lock >= 1) { this.tone.osc.frequency.setValueAtTime(860, t); set(this.tone.gain.gain, 0.035, 0.01); }
    else if (lock > 0.02) { this.tone.osc.frequency.setValueAtTime(560, t); set(this.tone.gain.gain, t % 0.2 < 0.1 ? 0.03 : 0, 0.005); }
    else set(this.tone.gain.gain, 0, 0.02);
  }
  private burst(dur: number, freq: number, gain: number, opts: { to?: number; type?: BiquadFilterType; q?: number; attack?: number } = {}): void {
    const c = this.ctx; if (!c || gain < 0.004) return; const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = opts.type ?? 'lowpass'; f.Q.value = opts.q ?? 0.7;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, opts.to ?? freq * 0.3), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (opts.attack ?? 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  private near = (d: number): number => 1 / (1 + (d / 260) ** 1.5);
  gun(d: number): void { const n = performance.now(); if (n - this.lastGun < 48) return; this.lastGun = n; this.burst(0.07, 1500, 0.75 * this.near(d), { to: 260 }); }
  launch(d: number): void { this.burst(1.5, 2600, 0.8 * this.near(d), { to: 300, attack: 0.03 }); }
  flare(d: number): void { for (let i = 0; i < 4; i++) setTimeout(() => this.burst(0.22, 3800, 0.42 * this.near(d), { to: 900, type: 'bandpass' }), i * 85); }
  boom(d: number, big: boolean): void { setTimeout(() => { this.burst(big ? 2.4 : 1.5, big ? 700 : 900, (big ? 2.2 : 1.5) * this.near(d * 0.45), { to: 40 }); }, Math.min(900, d / 1.2)); }
  catapult(d: number): void { this.burst(2.6, 900, 1.3 * this.near(d), { to: 3200, type: 'bandpass', attack: 0.05 }); this.burst(0.5, 160, 1.6 * this.near(d), { to: 50 }); }
  touchdown(d: number): void { this.burst(0.35, 2400, 0.7 * this.near(d), { to: 900, type: 'bandpass', q: 3 }); this.burst(0.3, 200, 1.4 * this.near(d), { to: 45 }); }
  trap(d: number): void { this.burst(1.9, 1700, 0.8 * this.near(d), { to: 240, type: 'bandpass', q: 5, attack: 0.03 }); }
  gear(): void { this.burst(2.6, 420, 0.4, { to: 300, type: 'bandpass', q: 6, attack: 0.15 }); setTimeout(() => this.burst(0.12, 300, 0.7, { to: 60 }), 2700); }
  hitMarker(): void { this.blip(1500, 0.05, 0.13); }
  hurt(): void { this.burst(0.25, 2000, 0.9, { to: 180 }); }
  kill(): void { this.blip(740, 0.09, 0.14); setTimeout(() => this.blip(1110, 0.16, 0.14), 90); }
  denied(): void { const n = performance.now(); if (n - this.lastBeep < 250) return; this.lastBeep = n; this.blip(190, 0.12, 0.12); }
  click(): void { this.blip(520, 0.04, 0.07); }
  private blip(f: number, dur: number, gain: number): void { const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02); }
}
