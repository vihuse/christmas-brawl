// An experiment: a meteor now and then. To take it out, delete this file, `render/meteor.ts` and
// METEORS in `data/arena.ts`. The compiler then shows the few lines that use them.
import { METEORS } from '../data/arena';
import { TILE } from './map';
import type { Random } from './random';
import type { World } from './world';

const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/** The shortest and longest time to the next meteor, this many seconds after the start. */
export function meteorGap(time: number): { least: number; most: number } {
  const { grow, between } = METEORS;
  const share = Math.max(0, Math.min(1, (time - grow.from) / (grow.to - grow.from)));
  return {
    least: mix(between.start[0], between.end[0], share),
    most: mix(between.start[1], between.end[1], share),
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
    const { least, most } = meteorGap(this.time);
    this.wait = mix(least, most, this.random());
    const { warning, radius, damage, breaksCover } = METEORS;
    // Anywhere inside the walls, whoever is there.
    const along = (half: number) => (this.random() * 2 - 1) * (half - TILE);
    world.mark({ kind: 'meteor', x: along(world.map.halfWidth), z: along(world.map.halfDepth), left: warning, radius, damage, breaksCover });
  }
}
