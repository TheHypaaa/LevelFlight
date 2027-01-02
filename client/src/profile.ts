/** Points and purchases, kept in this browser. */
import { type Fit, type JetId, type Profile, cleanProfile, dayOf, type Daily, fitOf, turn } from '@levelflight/shared';

const KEY = 'levelflight-profile';
const read = (): Profile => { try { return cleanProfile(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return cleanProfile(null); } };

export class ProfileStore {
  data = read(); /** Called when another tab changed the profile. */ onChange: () => void = () => {};
  private waiting = 0; private kept = false;
  constructor() {
    addEventListener('storage', (e) => { if (e.key !== KEY) return; this.data = read(); this.onChange(); });
    addEventListener('pagehide', () => this.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }
  earn(points: number): void {
    if (points <= 0) return; this.data.points += points; this.data.earned += points; this.later(); // Ship damage comes in many small steps
  }
  /** Store it soon. */
  later(): void { this.waiting ||= window.setTimeout(() => this.flush(), 1500); }
  /** The challenges, on the page for today. */
  today(): Daily { turn(this.data.daily, dayOf(new Date())); return this.data.daily; }
  /** Runs a purchase from shared/src/progress.ts and stores the result. */
  buy(purchase: (p: Profile) => boolean): boolean {
    const ok = purchase(this.data); if (!ok) return false; this.save();
    // Ask the browser not to clear the save when it runs short of space. Some only agree once the page is in use.
    if (!this.kept) { this.kept = true; void navigator.storage?.persist?.().catch(() => {}); }
    return true;
  }
  save(): void { clearTimeout(this.waiting); this.waiting = 0; try { localStorage.setItem(KEY, JSON.stringify({ version: 1, ...this.data })); } catch { /* private browsing */ } }
  private flush(): void { if (this.waiting) this.save(); }
  fit(jet: JetId): Fit { return fitOf(this.data, jet); }
}
