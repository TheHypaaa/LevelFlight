/** Lights that matter in the dark: runway edges, the approach, tall buildings, bridges, and the edges of the carrier decks. */
import type { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, DECK_HEIGHT, SEA, RUNWAY_LENGTH, RUNWAY_WIDTH, SHIPS, type ShipSite, type Vec3, add, onShip, qAxis, rotate, swayOf, v3 } from '@levelflight/shared';
import { PuffSystem } from './puffs.ts';
import { AIR, type Rgb } from './palette.ts';

const WHITE: Rgb = [2.6, 2.1, 1.4], GREEN: Rgb = [0.3, 2.4, 0.8], RED: Rgb = [2.8, 0.22, 0.1], BLUE: Rgb = [0.3, 0.7, 2.6];
const light = (to: PuffSystem, p: Vec3, c: Rgb, size: number) => to.add({ ...p, size, life: Infinity, r: c[0], g: c[1], b: c[2], seed: 0, rot: 0 });
export class Lamps {
  private puffs: PuffSystem; /** Those on ships, which move in a rough sea. */ private afloat: PuffSystem; private on: boolean[] = []; private swaying = false;
  private tall: Vec3[]; private road: Vec3[];
  /** `tall` are the tops of buildings that carry a red light, and `road` lamps along bridges. */
  constructor(scene: Scene, tall: Vec3[] = [], road: Vec3[] = []) { this.tall = tall; this.road = road; this.puffs = new PuffSystem('lamps', scene, 900, true, 28, true); this.afloat = new PuffSystem('shiplamps', scene, 240, true, 28, true); this.place(SHIPS.map(() => true)); }
  /** `afloat` is in the order of `SHIPS`. A sunk ship goes dark. */
  place(afloat: boolean[]): void {
    this.on = afloat; this.puffs.clear(); const lamp = (p: Vec3, c: Rgb, size: number) => light(this.puffs, p, c, size);
    for (const a of AIRFIELDS) {
      const turn = qAxis(v3(0, 1, 0), a.heading), at = (x: number, z: number, y = 0.8) => add(v3(a.x, a.elevation + y, a.z), rotate(turn, v3(x, 0, z))), W = RUNWAY_WIDTH / 2, L = RUNWAY_LENGTH / 2;
      for (let z = -L; z <= L; z += 60) for (const s of [-1, 1]) lamp(at(s * W, z), WHITE, 1.5);
      for (const end of [-1, 1]) { for (let x = -W; x <= W; x += W / 4) lamp(at(x, end * (L + 6)), end < 0 ? GREEN : RED, 1.4); for (let i = 1; i <= 7; i++) lamp(at(0, end * (L + i * 45), 2), WHITE, 2); }
      lamp(at(190, 130, 50), RED, 3);
    }
    for (const p of this.tall) lamp(p, RED, 3.4); for (const p of this.road) lamp(p, WHITE, 1.7);
    this.puffs.update(0, v3()); this.ships();
  }
  private ships(): void {
    this.afloat.clear(); const lamp = (p: Vec3, c: Rgb, size: number) => light(this.afloat, p, c, size);
    SHIPS.forEach((s: ShipSite, i) => {
      if (!this.on[i]) return; const w = swayOf(i % 3, SEA.time, SEA.rough), at = (x: number, y: number, z: number) => onShip(s, v3(x - w.roll * y, y + w.heave + w.pitch * z + w.roll * x, z - w.pitch * y));
      if (s.kind === 'destroyer') { lamp(at(0, 32, -9), RED, 1.8); lamp(at(0, 10, -90), WHITE, 1.2); return; }
      for (let z = -160; z <= 80; z += 16) lamp(at(z > 40 ? -30 : -37, DECK_HEIGHT + 0.5, z), BLUE, 0.7); for (let z = -160; z <= 160; z += 16) lamp(at(z > 84 ? 15 : 34, DECK_HEIGHT + 0.5, z), BLUE, 0.7);
      for (let i = 0; i < 6; i++) lamp(at(-12 + i * 5, DECK_HEIGHT + 0.5, -165), GREEN, 0.9); lamp(at(23.5, 63, -90), RED, 2.2); for (const z of [-80, -90, -100]) lamp(at(15.4, 38, z), WHITE, 1.3);
    });
    this.afloat.update(0, v3());
  }
  update(): void {
    const rough = SEA.rough > 0; if (rough || this.swaying) this.ships(); this.swaying = rough;
    for (const p of [this.puffs, this.afloat]) { p.light(); p.show(AIR.lamps > 0.01); }
  }
}
