# Progress

One entry per milestone, newest first. How things work now is in `CLAUDE.md`.

## M5: bots, teams and the full match flow (2026-12-14)

From the second phone playtest (M4 feels great):
- Bushes fade evenly. They are drawn once into the depth buffer and once in colour, so
  overlapping leaves no longer add up. Only about 2 tiles around your own unit fade.
- Friends in a bush stay solid: slightly less colour and a soft pale edge. Enemies in a
  bush are not drawn at all, unless a unit of your team is within 2.5 units or they
  attacked in the last second.
- After an aimed skill shot the camera waits until the shot is gone (1 s at most).

New:
- Three modes: 1 v 1, 2 v 2 and free-for-all of four. A mode is only a list of team sizes.
- Screens: mode, champion, match, result, then rematch or back. In 2 v 2 you watch your
  team mate after you are out.
- Bots fill every empty place. They play the champions, see only what a person would see,
  and act only through Intents. How good they are is data in `src/data/bots.ts`.

Ready for multiplayer:
- Teams are numbers, and maps have spawn tiles per team (`1` to `9`).
- The sim always runs at 30 steps per second; the screen draws the way between two steps.
  A test plays the same match at 144, 60, 20 and uneven fps and compares every unit.

Changed on the way:
- Bots are Archers and Tanks, not skeletons, because they have to use skills. The skeleton
  models stay in the manifest for the Phantom's minions.
- Enemy heavy arrows glow red.
- A rematch used to stutter (78 ms), because the unit shader was thrown away and rebuilt.

Measured with 300 bot-only matches: they last about 15 s, and Archer and Tank win about
equally often.

## M4: status system and both skills (2026-12-14, `056f5db`)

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
