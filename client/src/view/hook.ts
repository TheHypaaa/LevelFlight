/** Arrestor hooks that belong to the model: the `Hook` clip opens the fairing, then lets the hook fall. Jets without one get the plain hook of gear.ts. */
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';

/** Share of the clip that plays in one frame of the game. */
const STEP = 1 / 80;

/** Where the hook is after one more frame, 0 stowed to 1 down. */
export const hookStep = (at: number, down: boolean): number => Math.min(1, Math.max(0, at + (down ? STEP : -STEP)));

/** Holds the clip wherever the hook is, or nothing if the model has no hook of its own. */
export function hookClip(groups: AnimationGroup[]): ((down: boolean) => void) | undefined {
  const clip = groups.find((g) => g.name === 'Hook'); if (!clip) return undefined;
  let at = 0, started = false;
  return (down) => {
    const to = hookStep(at, down); if (to === at) return;
    if (!started) { started = true; clip.start(false, 1, clip.from, clip.to); clip.pause(); }
    at = to; clip.goToFrame(clip.from + (clip.to - clip.from) * at);
  };
}
