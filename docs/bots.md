# Bots

Read this before you change anything in `src/sim/bot*.ts`, `steering.ts`, `path.ts` or `src/data/bots.ts`.
The rules that always count are in `CLAUDE.md`. Change this file when you change how something here works.

## In short
They play the champions, skills included, through the same Intents as a person.
Search the bushes → chase a visible enemy → attack in range → keep more distance
under 30% HP (archer). They respect bushes, cover and statuses.

## How they work
- `src/sim/bot.ts` returns an Intent per step from what its team can see. No other access.
- They play champions, not skeletons. Shot skills: when a target is in range and in the
  clear. Self skills: after taking damage, and melee bots also to close in within 8 units. Skill level is data in `src/data/bots.ts`.
- A frenzy is for going in: once charged, they use it when an enemy is within 8 units and in the clear, never to run away. They do not retreat
  while it lasts, because it is strongest when they are hurt.
- Healing circles (`HEALING`): a Healer puts hers on a mate or herself, moved a little towards the enemy, where it is worth enough: HP that its
  team needs, more for who is low, and enemies in it. In long matches it has to be worth more, or teams of Healers would play for ever.
  Hurt bots go into a circle of their team and fight on in there. They go around one of the enemy, only melee bots with enough HP follow
  an enemy into it.
- Directions because of circles have a `Steering` of their own (`toCircle`). One for both turned to and fro.
  Use it through `circleMove`, which starts it from the way the bot is walking: its last direction from an earlier circle made bots shake.
- Aggressive is the base: the user prefers it to a bot that hesitates. `src/sim/botPlan.ts` picks a plan (fight, retreat, hide, hold, help, regroup) and keeps
  it 3 to 5 s. Only a dead mate, low HP, an almost dead enemy, the first enemy that comes near or losing its mates changes it earlier, each once.
  A test limits the changes.
- A shooter keeps a warrior away (`KITE`, `Bot.kite`): it stands near the end of its range, looks ahead at how fast he comes closer, and backs off while it shoots, to
  where it is first: behind a rock, to its mate, or away from the edge. Cornered, against one that is almost dead, after 2 s without an attack, and now and then by chance it fights as before.
  Most of the time the Archer saves the stun until he is within 5 units. Against other shooters nothing of this counts.
- They play as a team (`TEAM`, `ALONE_ODDS`), warriors above all: enemies that are alive and could be near soon count in part, from what
  everyone knows (who is dead) and where their team last saw each. Alone they mostly hide, go to a mate or wait for one.
- A mate is dead and an enemy team has more players left: most of them `hold` (`HOLD`, `Bot.hold`) until the mate is back. They keep 9 units away in teams of 2 and 11 in teams of 3, and shoot at
  whoever is in range. From enemies further away they hide like others in trouble. Decided by chance after each death. An almost dead enemy, or no way out, makes them fight. In long
  matches they do it less (`HOLD.tires`): without that a 3 v 3 of bots lasted ten minutes.
- In trouble (retreat, hide) `src/sim/botEscape.ts` picks by chance: bush, cover, open, bait, fight, heal, mate. Odds (`ODDS`, `CHARACTER_ODDS`) and
  the differences between bots (`NATURE`) are in `src/data/bots.ts`. `ESCAPE.braver` makes them fight on more in long matches: without it
  some 3 v 3 never end.
- Bots never stand around: they go from spot to spot, move around what they hit, and step back if stuck (`giveWay`). Only a short stop in a
  bush with no enemy near. A test limits how long one stands in the open or where a visible enemy can hit it.
- Nobody knows what a box holds before it breaks, bots neither. They take only drops that do something for them (`isUseful`: no heal with 90% HP or more, no
  full special when they have one). A hurt one breaks any box, hoping for a heal.
- With nobody in sight: boxes and drops, then `hunt`: the place where it last saw someone, then near bushes not looked into lately, often with an attack into
  them first (`HUNT`). With good HP the last place comes before boxes. They know only what their team sees.
- `PLANS.on = false` in `src/data/bots.ts` gives exactly the bots from before the plans, to compare. `npm run balance` always uses those.
- Each bot of a match is aggressive (half), cautious, an ambusher or loyal (stays with its mate), by chance (`CHARACTERS`). All of them leave circles on
  the floor, fetch boxes and drops when no enemy is in sight, and shooters use explosive boxes.
- Skeletons (`HELPERS`): how much one counts among enemies and friends is `counts` in `UnitKind`, 0.1. Players come first as targets, but a skeleton within 3 units
  gets hit. No special for a skeleton, and none of them is a team mate. A Necromancer bot raises one whenever it can and fewer than 3 live.
  Their own brain is `src/sim/skeletonBrain.ts`, not `Bot`.
- Traps (`TRAPS`): a Trapper bot puts one as soon as it can while an enemy player is near: halfway to that enemy (`ahead`), and at its own feet while it runs away. Bots see those of enemies only while they are put, like a player, notice 40% of them, walk around those
  as around a circle, and forget them once they are invisible.
- Two bots can wait for each other for ever. After a change to bots, sweep hundreds of matches in all setups.
- `src/sim/steering.ts` keeps movement calm: send every bot direction through `Steering.move`.
  Tests limit how often it may swing left and right.
- `src/sim/path.ts` finds the way around rocks. A test checks that bot matches always end.
