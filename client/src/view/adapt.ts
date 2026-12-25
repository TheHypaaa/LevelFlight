/** Keeps the game smooth on devices that turn out slower than expected, by leaving out one thing after another. */

/** `scale` draws fewer pixels. The others switch something off. */
export type Step = 'scale' | 'mirror' | 'shadows';
/** Cheapest to miss first. */
export const STEPS: Step[] = ['scale', 'scale', 'mirror', 'shadows', 'scale', 'scale'];
/** Frames to average before deciding anything. */
const WINDOW = 120;
/** Good enough: about 50 pictures a second. */
const SMOOTH = 20;

export class Adapt {
  private last = 0; private frames = 0; private total = 0; private left: Step[]; private trying: { step: Step; before: number } | null = null; private helped = 0;
  private apply: (step: Step, on: boolean) => void; private struggle: () => void;
  /** `apply` takes a step, or takes it back. `struggle` is told once when all that helped was not enough. */
  constructor(steps: Step[], apply: (step: Step, on: boolean) => void, struggle: () => void = () => {}) { this.left = [...steps]; this.apply = apply; this.struggle = struggle; }
  /** Something else held up the last frames, so they say nothing about the device. */
  pardon(): void { this.frames = this.total = 0; }
  /** Call for every frame, with the time in milliseconds. */
  frame(now: number): void {
    const took = now - this.last; this.last = now; if (took > 400) { this.pardon(); return; } // Loading, or the tab was hidden
    this.total += Math.min(took, 100); if (++this.frames < WINDOW) return;
    const mean = this.total / this.frames, t = this.trying; this.pardon(); this.trying = null;
    if (t) {
      // A step that doesn't help is taken back. The limit is elsewhere: a 30 Hz screen, or the processor, which has no use for fewer pixels.
      if (mean > t.before * 0.93) { this.apply(t.step, false); if (t.step === 'scale') this.left = this.left.filter((s) => s !== 'scale'); this.end(t.before); return; }
      this.helped++;
    }
    if (mean < SMOOTH) return; const step = this.left.shift(); if (!step) { this.end(mean); return; } this.trying = { step, before: mean }; this.apply(step, true);
  }
  private end(mean: number): void { if (!this.left.length && this.helped > 1 && mean > 25) { this.helped = 0; this.struggle(); } }
}
