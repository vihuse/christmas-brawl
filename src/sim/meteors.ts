// An experiment: a meteor now and then. To take it out, delete this file, `render/meteor.ts` and
// METEORS in `data/arena.ts`. The compiler then shows the few lines that use them.
import { METEORS } from '../data/arena';
import { TILE } from './map';
import type { Random } from './random';
import type { World } from './world';

const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/** How bad meteors are this many seconds after the start. */
export function meteorsAt(time: number): { least: number; most: number; damage: number } {
  const { grow, between, damage } = METEORS;
  const share = Math.max(0, Math.min(1, (time - grow.from) / (grow.to - grow.from)));
  return {
    least: mix(between.start[0], between.end[0], share),
    most: mix(between.start[1], between.end[1], share),
    damage: mix(damage.start, damage.end, share),
  };
}

export class Meteors {
  private time = 0;
  private wait = METEORS.first;

  constructor(private readonly world: World, private readonly random: Random) {}

  step(dt: number): void {
    const { world } = this;
    this.time += dt;
    this.wait -= dt;
    if (world.over || this.wait > 0 || world.arena.areas.some((a) => a.kind === 'meteor')) return;
    const { least, most, damage } = meteorsAt(this.time);
    this.wait = mix(least, most, this.random());
    const { warning, radius, breaksCover } = METEORS;
    // Anywhere inside the walls, whoever is there.
    const along = (half: number) => (this.random() * 2 - 1) * (half - TILE);
    world.mark({ kind: 'meteor', x: along(world.map.halfWidth), z: along(world.map.halfDepth), left: warning, radius, damage: Math.round(damage), breaksCover });
  }
}
