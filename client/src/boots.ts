/** The player's legs, hands and eyes on foot, for every control method. `Controls` hands over to this while somebody is out of their aircraft. */
import { type Walk, clamp, standing } from '@levelflight/shared';
import type { Action, Method } from './bindings.ts';

/** What the rest of the controls tell it. */
export interface Limbs { method: Method; held(a: Action): boolean; pressed: Set<Action>; stick: { x: number; y: number }; pad: readonly number[] | null; key(code: string): boolean }
/** How much slower the view turns down the sights, how quickly a stick turns it in radians per second, and how far off a shot may be and still find its target. */
const SIGHTS = 0.55, STICK = { x: 3.1, y: 2 }, HELP = { touch: 0.055, gamepad: 0.035 };

export class Boots {
  /** Out of the aircraft. */ on = false; yaw = 0; pitch = 0; /** How far the view turned since this was last asked. */ private turned = { x: 0, y: 0 }; aiming = false; crouched = false;
  private sprint = false; private latch = { jump: 0, reload: 0, fire: 0 }; private push = { x: 0, y: 0 }; private settle = 0;
  /** Out through the ramp, looking along `yaw`. */
  begin(yaw: number): void { this.on = true; this.yaw = yaw; this.pitch = 0; this.aiming = this.crouched = this.sprint = false; this.latch = { jump: 0, reload: 0, fire: 0 }; this.settle = 0; this.turned = { x: 0, y: 0 }; }
  /** Look right by `x` and down by `y`, in radians. */
  turn(x: number, y: number): void { const k = this.aiming ? SIGHTS : 1; this.yaw = Math.atan2(Math.sin(this.yaw + x * k), Math.cos(this.yaw + x * k)); this.pitch = clamp(this.pitch - y * k, -1.4, 1.4); this.turned.x += x * k; this.turned.y += y * k; }
  takeTurn(): { x: number; y: number } { const t = this.turned; this.turned = { x: 0, y: 0 }; return t; }
  /** One's own shot pushes the view up, and most of that comes back. */
  recoil(aim: number): void { const up = 0.0085 - aim * 0.0035; this.pitch = clamp(this.pitch + up, -1.4, 1.4); this.settle += up * 0.7; this.yaw += (Math.random() - 0.5) * 0.006; }

  /** Once per drawn frame. */
  frame(dt: number, c: Limbs, invert: boolean): void {
    const p = c.pressed, touch = c.method === 'touch', back = this.settle * (1 - Math.exp(-dt * 7)); this.settle -= back; this.pitch -= back;
    if (p.has('jump')) { if (this.crouched) this.crouched = false; else this.latch.jump = 6; } if (p.has('reload')) this.latch.reload = 6; if (p.has('shoot')) this.latch.fire = 4; if (p.has('crouch')) { this.crouched = !this.crouched; this.sprint = false; }
    if (touch) { if (p.has('sights')) this.aiming = !this.aiming; } else this.aiming = c.held('sights');
    const dz = (v = 0) => (Math.abs(v) < 0.13 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.13) / 0.87)), k = (code: string) => (c.key(code) ? 1 : 0); let x = k('KeyD') - k('KeyA'), y = k('KeyW') - k('KeyS');
    if (c.pad) { x += dz(c.pad[0]); y -= dz(c.pad[1]); const f = (v: number) => Math.sign(v) * Math.abs(v) ** 1.8, a = f(dz(c.pad[2])) * STICK.x * dt, b = f(dz(c.pad[3])) * STICK.y * dt; if (a || b) this.turn(a, invert ? -b : b); }
    if (touch) { x += dz(c.stick.x); y -= dz(c.stick.y); } else if (c.method === 'keyboard' || c.method === 'mouse') { const a = k('ArrowRight') - k('ArrowLeft'), b = k('ArrowDown') - k('ArrowUp'); if (a || b) this.turn(a * dt * 2.3, (invert ? -b : b) * dt * 1.5); }
    const l = Math.hypot(x, y); this.push = l > 1 ? { x: x / l, y: y / l } : { x, y };
    // A stick is clicked once and a thumb pushed all the way, and both keep running until they come back.
    if (touch) this.sprint = this.push.y > (this.sprint ? 0.7 : 0.94) && !this.aiming; else if (c.pad) { if (p.has('sprint')) this.sprint = true; if (this.push.y < 0.5 || this.aiming) this.sprint = false; } else this.sprint = c.held('sprint');
    if (this.sprint && this.push.y > 0.5) this.crouched = false;
  }
  /** Once per simulation tick. */
  tick(c: Limbs, active: boolean, help: boolean): Walk {
    const i = standing(this.yaw); i.pitch = this.pitch; i.crouch = this.crouched; if (!active) return i; const l = this.latch, take = (k: keyof typeof l): boolean => l[k] > 0 && l[k]-- > 0;
    i.x = this.push.x; i.z = this.push.y; i.aim = this.aiming; i.sprint = this.sprint; i.jump = take('jump'); i.reload = take('reload'); i.fire = take('fire') || c.held('shoot'); i.use = c.held('use'); i.help = help ? HELP[c.method as 'touch'] ?? 0 : 0; return i;
  }
}
