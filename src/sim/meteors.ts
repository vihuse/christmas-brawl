// An experiment: a meteor now and then. To take it out, delete this file, `render/meteor.ts` and
// METEORS in `data/arena.ts`. The compiler then shows the few lines that use them.
import { METEORS } from '../data/arena';
import { TILE } from './map';
import type { Random } from './random';
import type { World } from './world';

export class Meteors {
  private wait = METEORS.first;

  constructor(private readonly world: World, private readonly random: Random) {}

  step(dt: number): void {
    const { world } = this;
    this.wait -= dt;
    if (world.over || this.wait > 0 || world.arena.areas.some((a) => a.kind === 'meteor')) return;
    const [least, most] = METEORS.between;
    this.wait = least + (most - least) * this.random();
    const { warning, radius, damage, breaksCover } = METEORS;
    // Anywhere inside the walls, whoever is there.
    const along = (half: number) => (this.random() * 2 - 1) * (half - TILE);
    world.mark({ kind: 'meteor', x: along(world.map.halfWidth), z: along(world.map.halfDepth), left: warning, radius, damage, breaksCover });
  }
}
