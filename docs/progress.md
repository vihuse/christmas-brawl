# Progress

One entry per milestone, newest first. How things work now is in `CLAUDE.md`.

## M4: status system and both skills (2026-12-14)

From the first phone playtest (Archer: looks great, sticks work):
- Camera 12% closer. While a skill or attack is being aimed, it shifts so the whole range
  plus one tile is on screen, in about 0.25 s, and comes back on release or cancel.
- The console warns at startup if a range in `champions.ts` does not fit on a 20:9 phone.
- `arena01` grew from 21 x 17 to 23 x 20 tiles (29% more), with 6 bush patches and two
  rock blocks in the middle with a gap between them.

New:
- Status system: stun, root, sleep, poison, shield, frenzy, slow, heal. Only stun and
  shield are used so far; the rest have tests and a simple coloured puff.
- Archer, Heavy Arrow: 45 damage, pierces, stuns for 1.2 s. White bolt with a blue glow
  and trail, sparks and a small screen shake on each hit, stars over stunned units.
- Tank, Bulwark: 3 s bubble that blocks 60% of damage. He can move and attack inside it.
  The bubble blinks just before it ends.

Changed on the way:
- Heavy Arrow range went from 16 to 15, so that it fits on screen when aiming straight down.
- Skill shots are wide against units but thin against rocks, so corners do not eat them.

Not testable by playing yet: Bulwark's damage reduction, because enemies do not attack
until M5. Unit tests cover it.

## M3.5: mobile first (2026-12-14, `c422195`)
Touch sticks, simulation split from rendering, sand look, indestructible walls, phone
performance limits, roadmap.

## M3: combat (2026-12-14, `3476310`)
Mouse aim, basic attacks, projectiles, HP, death, restart.

## M2.5: maps (`a941593`)
ASCII maps, box collisions, only rocks and bushes.

## M2: movement (`42652be`)
Arena, top-down camera, Archer with idle and run.

## M1: assets (`292534a`)
Asset inspection script and manifest.
