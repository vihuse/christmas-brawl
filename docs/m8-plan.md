# M8.1: boxes and meteors

**Status: built 2026-12-19, waiting for the user's test.** All values to tweak are in
[src/data/arena.ts](../src/data/arena.ts), with a comment each. Those of the bots are in `src/data/bots.ts`. The user
balances by playing: never tune values from bot matches. Changed after the first test, see the end.

## Boxes
- 14 marked places on the map (`o`), mirrored. 6 boxes and 3 barrels at the start. Each kind has its own timer: a new one every 15 s while one is missing, on a free place away from living
  units. 3 hits break one. They block the way and shots.
- A broken one drops a heal, speed or damage for whoever walks over it first. A red barrel explodes instead,
  0.25 s after it breaks, and hurts everyone near, also who shot it. One sets off the next.
- They give no special charge.

## Meteors: an experiment
- An occasional event, not chaos. One at a time, now and then, anywhere on the map. Never aimed at anyone: hiding and healing
  in a bush is a valid strategy. A circle shows 1.5 s before it lands.
- They break only the rocks, bushes and boxes that they hit. Barrels do too. Most of the map is still there at the end.
- They may go, or a shrinking zone may take their place. So they live apart: `src/sim/meteors.ts`, `src/render/meteor.ts` and
  `METEORS` in the data. Delete those and the compiler shows the few lines left.

## The user's decisions
- Boxes at marked mirrored places; explosions hurt everyone; no charge from boxes; meteors on by default in every mode.
- Dropped: waves of meteors that grow, and meteors aimed at quiet players.

## After the first test (2026-12-19)
- Boxes and barrels break after 3 hits, whoever hits them, and show how broken they are. They have no switch any more. Barrels explode after 0.25 s.
- Meteors: the first at 60 s, then one every 8 to 12 s. From 1 to 2 minutes that goes down to 3 to 4 s. The damage is always 60.
- Bushes always hide, for the whole match.
- The respawn circle shows 1 s before. Speed and damage buffs show as icons beside the HP bar that empty.

