/** Lights that matter in the dark: runway edges, the approach, tall buildings, bridges, and the edges of the carrier decks. */
import type { Scene } from '@babylonjs/core/scene';
import { AIRFIELDS, DECK_HEIGHT, RUNWAY_LENGTH, RUNWAY_WIDTH, SHIPS, type ShipSite, type Vec3, add, onShip, qAxis, rotate, v3 } from '@levelflight/shared';
import { PuffSystem } from './puffs.ts';
import type { Rgb } from './palette.ts';

const WHITE: Rgb = [2.6, 2.1, 1.4], GREEN: Rgb = [0.3, 2.4, 0.8], RED: Rgb = [2.8, 0.22, 0.1], BLUE: Rgb = [0.3, 0.7, 2.6];
export class Lamps {
  private puffs: PuffSystem; private strength: number;
  private tall: Vec3[]; private road: Vec3[];
  /** `tall` are the tops of buildings that carry a red light, and `road` lamps along bridges. */
  constructor(scene: Scene, strength: number, tall: Vec3[] = [], road: Vec3[] = []) { this.strength = strength; this.tall = tall; this.road = road; this.puffs = new PuffSystem('lamps', scene, 900, true, 28, true); this.place(SHIPS.map(() => true)); }
  /** `afloat` is in the order of `SHIPS`. A sunk ship goes dark. */
  place(afloat: boolean[]): void {
    this.puffs.clear(); const lamp = (p: Vec3, c: Rgb, size: number) => { const k = this.strength; this.puffs.add({ ...p, size, life: Infinity, r: c[0] * k, g: c[1] * k, b: c[2] * k, seed: 0 }); };
    for (const a of AIRFIELDS) {
      const turn = qAxis(v3(0, 1, 0), a.heading), at = (x: number, z: number, y = 0.8) => add(v3(a.x, a.elevation + y, a.z), rotate(turn, v3(x, 0, z))), W = RUNWAY_WIDTH / 2, L = RUNWAY_LENGTH / 2;
      for (let z = -L; z <= L; z += 60) for (const s of [-1, 1]) lamp(at(s * W, z), WHITE, 1.5);
      for (const end of [-1, 1]) { for (let x = -W; x <= W; x += W / 4) lamp(at(x, end * (L + 6)), end < 0 ? GREEN : RED, 1.4); for (let i = 1; i <= 7; i++) lamp(at(0, end * (L + i * 45), 2), WHITE, 2); }
      lamp(at(190, 130, 50), RED, 3);
    }
    for (const p of this.tall) lamp(p, RED, 3.4); for (const p of this.road) lamp(p, WHITE, 1.7);
    SHIPS.forEach((s: ShipSite, i) => {
      if (!afloat[i]) return; const at = (x: number, y: number, z: number) => onShip(s, v3(x, y, z));
      if (s.kind === 'destroyer') { lamp(at(0, 32, -9), RED, 1.8); lamp(at(0, 10, -90), WHITE, 1.2); return; }
      for (let z = -160; z <= 80; z += 16) lamp(at(z > 40 ? -30 : -37, DECK_HEIGHT + 0.5, z), BLUE, 0.7); for (let z = -160; z <= 160; z += 16) lamp(at(z > 84 ? 15 : 34, DECK_HEIGHT + 0.5, z), BLUE, 0.7);
      for (let i = 0; i < 6; i++) lamp(at(-12 + i * 5, DECK_HEIGHT + 0.5, -165), GREEN, 0.9); lamp(at(23.5, 63, -90), RED, 2.2); for (const z of [-80, -90, -100]) lamp(at(15.4, 38, z), WHITE, 1.3);
    });
    this.puffs.update(0, v3());
  }
  update(): void { this.puffs.light(); }
}
