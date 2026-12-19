# M8.1 plan: boxes and meteors

**Status: waits for the user's OK.** Nothing of this is built. Written 2026-12-19.

Goal: reasons to leave the bushes, and matches of about 2 minutes with real players. All numbers below are first guesses
and will be data in `src/data/`, for the user to tune from real matches.

## Boxes
- About as big as a tile, 60 HP: 3 bolts of the Archer or 2 swings of the Tank. They block the way and shots, like rocks.
- A broken one drops one thing. Whoever walks over it first gets it, at once:
  - heal: 30% of full HP;
  - speed: +30% for 6 s;
  - damage: +25% for 6 s, a new status with a glow that everyone sees.
- About 1 in 4 is explosive: red, with a fuse. Anyone can shoot it. It glows for 0.5 s with a circle on the floor, then does
  60 damage within 3 units. It drops nothing. One explosion sets off the next.
- The packs have no box or barrel. Both will be simple shapes in the cartoon look, made in code like the walls.

## Meteors
- A circle on the floor for 1.5 s, then 60 damage within 2 units. They break rocks, bushes and boxes there, and set off the
  explosive ones. The spawn shield protects.

| From | Meteors |
| --- | --- |
| 30 s | 1 every 4 s |
| 60 s | 2 every 3 s |
| 90 s | 4 every 2 s |

- Half fall anywhere on the map. The other half fall near players who have been quiet for 15 s: no damage dealt or taken.
  With nobody quiet, those fall anywhere too. Nothing ever aims at a fight, but a random one can land in it.
- All come from the seed of the match, so the same match gives the same meteors.

## Bots
- Every bot gets a character from the seed: normal, cautious (backs off early, waits for its healing) or ambusher (waits in a
  bush until someone comes near, then moves to another one). The shares are data.
- All of them leave circles on the floor, do not stand beside an explosive box, and shoot it when an enemy does.
- All of them want boxes when no enemy is in sight, and a heal when they are low.
- Bot matches only look for crashes and matches that never end. They do not set the length of a match.

## Lobby
- Two switches for the host, "Boxes" and "Meteors", on the row of the team size. The choice is kept with the plan. The game
  against bots has the same.

## How it is built
1. **A world that breaks.** `World.solids` and the paths change when a rock or box goes. Online every page has to know this
   in the same step as the server, or the own unit bumps into things that are gone. Someone who comes back into a match gets
   the list of what is broken.
2. **Areas on the floor** (`src/sim/areas.ts`): a circle, a delay, what it does and to whom. Meteors and explosions
   use it now; traps and healing circles later. The server decides, everyone gets the marks.
3. **Boxes and what they drop.**
4. **Meteors**, with their own seeded random numbers.
5. **Bots, then the lobby switches.**

Drawing: the shadows of things that can break move from the painted ground to small meshes of their own. Painting the ground
again in a match would send a big picture to the graphics chip, and a phone would stutter.

Tests: breaking online and offline, the same seed gives the same match, nobody is quiet who fights, bots leave circles, bot
matches in all modes and with all switches end without an error. `PROTOCOL` goes up: server and page go out together.

## Decisions for the user
1. **Where boxes appear.** Proposal: marked places on the map, mirrored, so it is fair. 6 at the start, and a new one every
   15 s on a free place away from players. The other way is anywhere at random.
2. **Whom explosions hurt.** Proposal: everyone near, also who shot it and their team mates. The other way spares the team
   of the shooter.
3. **Marks and hiding.** A meteor aimed at someone in a bush tells everyone about where they are. Proposal: wanted, it ends the
   hiding, but it lands up to 2 units beside them.
4. **What counts as quiet.** Proposal: only damage between players ends it. Shooting boxes or being hit by a meteor does not,
   or hiders get 15 s of peace for each hit.
5. **Bushes after 90 s.** Today they stop hiding anyone then. Proposal: with meteors on this rule goes, because
   meteors take the bushes; with meteors off it stays.
6. **After 90 s.** Circles can be dodged and healing goes on, so two careful players could go on for very long. Proposal: one more
   meteor per wave every 15 s, up to 12. The other way is to stay at the 90 s level.
7. **Special charge from boxes.** Proposal: none, or the best start is to farm boxes.
8. **Defaults.** Proposal: both switches on, in every mode.
