/** Finding the tanker and staying behind it: what the controls do close to it, and what the screen shows. */
import {
  FUEL, type JetSnap, MODE, type SelfState, TANKER, TANKER_ID, DRONE_ID, type Team, type Vec3, add, angleBetween, clamp, contactPoint, dist, dot, forward, inBox, len, norm, offContact, qAxis, rotate, scale, sub, turnToward, unrotate, v3,
} from '@levelflight/shared';
import { say } from './bindings.ts';
import type { Controls } from './controls.ts';
import { type Hud, readoutEdge } from './hud.ts';
import { FONT, FRIEND, GREEN, INK, RED, YELLOW } from './look.ts';
import type { Stage } from './view/stage.ts';

/** From how far behind the jet starts to match the tanker's speed, how far to the side it may be, and where it waits for the pilot, in metres. */
const REACH = 700, ASIDE = 170, WAIT = 45;
/** How much faster or slower than the tanker the pilot can go while close to it, m/s. */
const CREEP = 14;

export const tankerOf = (jets: JetSnap[], team: Team, teamOf: (id: number) => Team): JetSnap | undefined => jets.find((j) => j.id >= TANKER_ID && j.id < DRONE_ID && j.alive && teamOf(j.id) === team);

/** Flying behind a tanker. The jet matches its speed and turns with it, and the pilot does the rest. */
export class Formation {
  /** Where the jet is, seen from the place where the boom reaches it, or null when it is not behind a tanker. */
  off: Vec3 | null = null;
  /** How fast the tanker turns to the right, in rad/s. */
  rate = 0;
  private heading = 0; private pace: number = TANKER.speed; private eased = { x: 0, y: 0 };
  /** A place on the way up to the boom, `z` metres ahead of it and so mostly less than 0. The way bends as the tanker turns. */
  way(t: JetSnap, z: number): Vec3 {
    const f = forward(t.rot), bend = z < 0 ? (this.rate / this.pace) * z * z * 0.5 : 0; return add(add(contactPoint(t), scale(f, z)), scale(norm(v3(f.z, 0, -f.x)), bend));
  }
  leave(): void { this.off = null; this.rate = 0; this.eased = { x: 0, y: 0 }; }
  /** Once per frame. `want` is whether the pilot has any use for the tanker. */
  frame(dt: number, me: JetSnap, tanker: JetSnap | undefined, want: boolean): void {
    if (!tanker || !want) { this.leave(); return; }
    const off = offContact(tanker, me.pos), k = this.off ? 1.4 : 1, f = forward(tanker.rot), aligned = dot(f, forward(me.rot)) > (this.off ? 0.75 : 0.88);
    if (!aligned || off.z < -REACH * k || off.z > 70 || Math.abs(off.x) > ASIDE * k || Math.abs(off.y) > ASIDE * k) { this.leave(); return; }
    const heading = Math.atan2(f.x, f.z), d = heading - this.heading, turned = Math.atan2(Math.sin(d), Math.cos(d));
    this.rate = this.off && dt > 0 ? this.rate + (clamp(turned / dt, -0.3, 0.3) - this.rate) * (1 - Math.exp(-dt * 4)) : 0; this.heading = heading; this.pace = len(tanker.vel);
    const side = unrotate(tanker.rot, sub(me.pos, this.way(tanker, off.z))); this.off = v3(side.x, side.y, off.z);
  }
  /** For the mouse. Turns the circle along with the tanker, and with `help` draws it gently toward the right place, by so many radians a second. */
  guide(aim: Vec3, dt: number, me: JetSnap, tanker: JetSnap, help: number): Vec3 {
    const off = this.off; if (!off || off.z < -260) return aim; let to = norm(rotate(qAxis(v3(0, 1, 0), this.rate * dt), aim));
    const spot = contactPoint(tanker), way = norm(sub(add(spot, scale(norm(tanker.vel), Math.max(130, -off.z + 60))), me.pos)); if (angleBetween(to, way) < 0.35) to = turnToward(to, way, help * dt);
    return to;
  }
  /**
   * Where to fly for a stick or thumb. Pushing it slides the jet sideways or up as the tanker sees it, slower the closer it is,
   * and letting go stays there. With `help` the jet also drifts to the right place by itself when nothing is pushed.
   */
  slide(pushX: number, pushY: number, dt: number, tanker: JetSnap, help: boolean): Vec3 {
    const k = 1 - Math.exp(-dt * 3), x = (this.eased.x += (pushX - this.eased.x) * k), y = (this.eased.y += (pushY - this.eased.y) * k); // A key goes all the way at once, a jet can't
    const off = this.off!, back = Math.max(0, -off.z), to = norm(rotate(qAxis(v3(0, 1, 0), (-this.rate / this.pace) * back), tanker.vel)), side = rotate(tanker.rot, v3(1, 0, 0)), high = rotate(tanker.rot, v3(0, 1, 0)), near = help && back < 320;
    const quick = clamp(back * 0.1, 6, 30), pull = (push: number, d: number) => push * quick + (near ? clamp(d * 0.3, -14, 14) * (1 - Math.min(1, Math.abs(push) * 1.5)) : 0);
    return norm(add(scale(to, this.pace), add(scale(side, pull(x, -off.x)), scale(high, pull(y, -off.y)))));
  }
  /** The speed to fly, m/s. `order` is what the pilot asks for, -1 to 1. */
  speed(order: number, help: boolean): number {
    const z = this.off!.z, own = z < -WAIT ? Math.min(65, Math.sqrt(6 * (-z - WAIT))) : z > TANKER.box.z ? -4 : help && z > -TANKER.box.z * TANKER.hold ? clamp(-z * 0.25, -3, 3) : 0; return this.pace + (order ? (z < -WAIT ? Math.max(0, own) : 0) + order * CREEP : own);
  }
}

const TIPS = { up: 'Go up', down: 'Go down', left: 'Go left', right: 'Go right' };
/** The most useful thing to change, seen from behind the tanker. */
export function refuelAdvice(off: Vec3): keyof typeof TIPS | 'closer' | 'back' | 'hold' {
  const b = TANKER.box, x = Math.abs(off.x) / b.x, y = Math.abs(off.y) / b.y; if (inBox(off)) return 'hold';
  if (off.z > b.z) return 'back'; if (Math.max(x, y) > 0.85) return x > y ? (off.x > 0 ? 'left' : 'right') : off.y > 0 ? 'down' : 'up'; return 'closer';
}

/** The fuel gauge, the way to the tanker, and the help close behind it. */
export class RefuelHelp {
  /** Whether it has something to say that other advice should make way for. */
  busy = false;
  private kilometres = (d: number): string => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`);
  /** Beside the health bar, from `x` on and `w` wide. */
  gauge(hud: Hud, fuel: number, x: number, y: number, w: number, h: number, size: number): void {
    const low = fuel < FUEL.low, name = hud.text('Fuel', x, y + h / 2, size, low ? YELLOW : INK, 'left', FONT, 600) + size * 0.6; hud.bar(x + name, y, w - name, h, fuel, fuel < FUEL.low / 2 ? RED : low ? YELLOW : INK);
  }
  draw(hud: Hud, me: JetSnap, self: SelfState, tanker: JetSnap | undefined, stage: Stage, ctl: Controls, u: number, W: number, H: number, quiet: boolean): void {
    this.busy = false; const fuel = self.flight.fuel; if (fuel < 0 || !tanker) return;
    const off = ctl.formation.off, d = dist(tanker.pos, me.pos), low = fuel < FUEL.low, col = low ? YELLOW : FRIEND, p = stage.project(add(tanker.pos, v3(0, 13, 0)));
    if (!off) {
      if (p.front && p.x > 24 && p.x < W - 24 && p.y > 24 && p.y < H - 24) { const y = p.y - 8 * u, s = 7 * u; hud.line([[p.x - s, y - s * 0.7], [p.x, y], [p.x + s, y - s * 0.7]], col, 2.2); hud.text(`Tanker  ${this.kilometres(d)}`, p.x, y - 18 * u, 13 * u, col, 'center', FONT, 650); }
      else if (low && me.mode === MODE.air) hud.arrow(stage, me.pos, tanker.pos, W, H, Math.min(W, H) * 0.32, YELLOW, 14 * u);
    }
    if (!off) return; this.busy = true;

    // Frames that lead up to the place behind the tail, drawn nearest last.
    const b = TANKER.box, corner = (x: number, y: number, z: number) => stage.project(add(ctl.formation.way(tanker, z), rotate(tanker.rot, v3(x, y, 0)))), on = self.boom > 0;
    for (const [z, k] of [[0, 1], [-70, 1.5], [-160, 2.2], [-300, 3.2], [-480, 4.4]]) {
      if (z < off.z + 6 && z !== 0) continue; const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => corner(x * b.x * k, y * b.y * k, z)); if (pts.some((q) => !q.front)) continue;
      if (z === 0 && ctl.view === 'chase' && off.z > -30) continue; // The jet itself is in the way
      hud.line(pts.map((q) => [q.x, q.y]), z ? `rgba(125,240,160,${clamp(1.05 - (z - off.z) / 520, 0.25, 0.9)})` : GREEN, z ? 1.6 : 2.4, true);
    }
    // The same from behind in small: the green square is where to be, the ball is the jet.
    const R = 40 * u, x = readoutEdge(W, u) - 34 * u, y = H * 0.5 + 168 * u, s = R / (b.x * 4), at = (v: number) => clamp(v * s, -R + 5 * u, R - 5 * u), tip = refuelAdvice(off), good = tip === 'hold' || on;
    hud.glass(x - R, y - R, R * 2, R * 2, 14 * u); const gx = b.x * s, gy = b.y * s; hud.line([[x - gx, y - gy], [x + gx, y - gy], [x + gx, y + gy], [x - gx, y + gy]], GREEN, 2.2, true); hud.circle(x + at(off.x), y - at(off.y), 5 * u, good ? GREEN : YELLOW, 4 * u);
    hud.text(off.z < -b.z ? `${Math.round(-off.z)} m behind` : off.z > b.z ? `${Math.round(off.z)} m too close` : 'Right distance', x, y + R + 14 * u, 13 * u, Math.abs(off.z) <= b.z ? GREEN : YELLOW, 'center');
    if (quiet) return;
    const faster = say('faster', ctl.method), slower = say('slower', ctl.method), slide = ctl.method === 'touch', top = ctl.view === 'cockpit' ? H * 0.14 : hud.telling ? H * 0.34 : H * 0.235, text = self.boom >= 1 ? `Refuelling, ${Math.round(fuel * 100)}%` : on ? 'Hold it there' : off.z < -320 ? 'Fly up behind the tanker' : tip === 'hold' ? 'Hold it there' : tip === 'closer' ? 'Closer' : tip === 'back' ? 'Too close' : TIPS[tip];
    const how = self.boom >= 1 ? 'Stay with the tanker' : on || tip === 'hold' ? 'The boom is coming' : off.z < -320 ? 'Through the green frames. Your jet matches its speed' : tip === 'closer' ? (slide ? 'Push the slider up a little' : `Hold ${faster}`) : tip === 'back' ? (slide ? 'Pull the slider down a little' : `Hold ${slower}`) : '';
    hud.text(text, W / 2, top, 22 * u, good ? GREEN : INK, 'center', FONT, 700); if (how) hud.text(how, W / 2, top + 25 * u, 15 * u, INK, 'center');
    if (on) { const w = 150 * u; hud.bar(W / 2 - w / 2, top + 42 * u, w, 5 * u, self.boom >= 1 ? fuel : self.boom, self.boom >= 1 ? GREEN : INK); }
  }
}
