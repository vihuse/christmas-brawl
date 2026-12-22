# M9: the first four champions

**M9.1 is built: Barbarian ("L4k3met0") and Healer ("Judini").** How they work is in [game-rules.md](game-rules.md), their values in
`src/data/champions.ts`. The Necromancer is M9.2, planned at the end of this file, and waits
for the user's OK. The Shadow comes after him. The ideas are from [roadmap.md](roadmap.md), the numbers are first
guesses to tune by playing.

![From near, and from the game camera](img/m9-lineup.png)

The real models with the game's look, light and camera. Purple, orange, green and black are new colours on the models of the packs.

## Next to the Archer and the Tank
Damage per second is one hit divided by its reload: what they do for a long time if everything hits.

| | HP | Speed | Basic attack | Damage | Range | Reload | Per second | Charged by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Archer (now) | 160 | 5.0 | bolt | 22 | 11 | 1.1 s | 20 | 4 hits |
| Tank (now) | 290 | 5.3 | sword, 120° | 30 | 3.0 | 0.8 s | 38 | 3 hits |
| Necromancer | 150 | 4.9 | slow bolt from the staff | 18 | 9 | 1.1 s | 16 | 3 hits |
| Healer | 170 | 5.0 | bolt of light from the book | 17 | 9 | 1.1 s | 15 | 4 hits |
| Shadow | 130 | 5.6 | thrown dagger, fast | 17 | 8 | 0.8 s | 21 | 4 hits |
| Barbarian | 240 | 5.5 | two axes, 110° | 26 | 2.7 | 0.75 s | 35 | 4 hits |

All have 3 shots or swings, as now.

## The specials
- **Necromancer, "MissingNo"**: keep the purple hat, as in the lineup. Each special brings 1 skeleton, at most 3, a new one replaces the oldest.
  They stay until killed, die in 1 hit, attack the nearest enemy, and wander near him if nobody is there. Charged by 3 hits.
- **Healer, Healing Circle.** Aimed, up to 7 away, radius 3, for 5 s. Team mates and the Healer get 18 HP per second, enemies lose 14 per second.
- **Shadow**: still open. Idea A: 2 clones that move and throw like a bot, gone in 1 hit. Idea B: 1 clone, and Shadow is invisible for 1.5 s.
- **Barbarian, Frenzy.** 4 s of faster running and attacks: 20% more, 40% while below 50% HP. Only these two levels, and it changes live.
  The second one has a bigger red glow. Damage per hit stays.

## Decisions
Each with what is proposed, if the user has no other wish.
1. **Looks:** Barbarian and Healer built as proposed, the Necromancer keeps the purple hat. Open: The Shadow has the same body and hood as the Archer, in black and with daggers. Proposed: keep.
2. **Skeletons:** decided, see above.
3. **Do hits on skeletons charge a special?** Decided: no. For clones it is open, proposed: no.
4. **Do hits by skeletons charge the Necromancer?** Open, see A in the plan for M9.2.
5. **Healer alone:** the circle also heals the Healer, so that it works in duels and free-for-alls. Decided: yes.
6. **Clones:** is a hit on one harmless for who attacks, and are their daggers harmless? Proposed: yes, only a trick.
7. **Frenzy:** decided: live, two levels.
8. **Order:** decided: M9.1 Barbarian and Healer, M9.2 Necromancer, then the Shadow.

# M9.2: the Necromancer (plan of 2026-12-22, waits for the user's OK)

First what findings 4, 5 and 6 of [review.md](review.md) ask for, then "MissingNo" and his skeletons. The Shadow comes later, the boss with M10, but
what is built here has to carry both. No code is written yet.

## The idea: helpers
A unit is a **player** or a **helper**. Skeletons, clones and the boss are helpers.

**1. A reserve from the start.** All helpers of a match exist from its first step, but wait outside the map: 4 skeletons per Necromancer, of
which 3 can be alive. The fourth is there so that a replaced one can still fall while the new one rises. A special brings one of them in, and a dead
one goes back to the reserve.
- The review proposed a "unit appeared" event. The reserve is simpler: numbers of units never change during a match, server and page make the same
  list, and nothing new is made during play, which would stutter. Players who come back from the dead already work like this.
- A helper needs no spawn tile. That is what stopped a fourth unit in a team, and a boss in a team of its own.

**2. One table says what counts.** The rules ask the table and never "is this a skeleton?". So a new kind is one new row:

| | Player | Skeleton | Clone (later) | Boss (later) |
| --- | --- | --- | --- | --- |
| Keeps its team alive, comes back by itself, others come back beside it | yes | no | no | no |
| A hit on it charges a special | yes | **no** (decided) | open | open |
| Breaks boxes and barrels, picks things up | yes | no | no | open |
| Pushes others away | yes | no, see D | yes, or it gives itself away | yes |
| Finds enemies in bushes | yes | no, see F | open | open |
| Has a face at the edge, and the camera can go to it after a death | yes | no | no | no |
| Counts for bots as | 1 player | much less | 1 for enemies, 0 for its team | more than 1 |

**3. Each helper has a brain** that returns an Intent per step, as `Bot` does. Skeletons get a small one of their own. A clone can use `Bot`, a boss gets its own.

**4. The page believes the snapshots.** A helper is there when a snapshot shows it. Enemies are told that one appears or dies only if they see it.

### What it means for clones and the boss
- **Clones:** enemies must not be able to tell from the data which one is real, but a unit from the reserve has a number that gives it away. When the
  clones appear, the server can shuffle the numbers of the three for the other teams. For that, everything that a player is sent has to go through one
  place in `room.ts`. That place comes in step 2, the shuffling with the Shadow.
- **Boss:** a helper without an owner, in a team that is not in the ranking. Its size is a question for M10: many ways on today's map are one tile wide.

## Steps
Each one ends with tests, build, a push to `main`, and the server if it changed. **Then I stop until you have tested it.**

Steps 1 to 4 need skeletons before the Necromancer exists. For that there is a **test switch in the lobby**, "Skeletons (test)", next to Meteors and off by
default: everyone starts with 3 skeletons. Step 5 removes it, and nothing goes to `release` before that.

### 1. Skeletons that only stand there, against bots
- **Built:** the kinds of units and the reserve (finding 5). The skeleton as in the lineup, with a ring, but without name, HP bar or damage numbers. It rises
  out of the floor with `Spawn_Ground`, which is already in the game.
- **Tests:** one for each line of finding 5: a skeleton does not keep a team alive, does not bring back its master, does not come back itself,
  charges nothing, and needs no spawn tile. The same with a made-up clone and boss. Without skeletons, matches with the same seeds must be
  identical to those before this step.
- **You test:**
  - A skeleton dies in one hit, and your special does not charge.
  - You die: the match ends as it should, also with skeletons left.
  - 2 v 2: only your mate has a face at the edge, and the camera goes to your mate, never to a skeleton.
  - **On the phone, free-for-all of 8 with the switch on.** These are 24 skeletons, the worst case. "Copy" on the result screen has the numbers. If it is too
    slow, we know it before the rest is built. Then: no shadows for skeletons, a simpler model, or 2 instead of 3 in big matches.

### 2. The same with friends
- **Built:** finding 4. The start message lists the reserve, so that who comes back into a match has it too. `PROTOCOL` goes up to 11: server and page go out
  together, and open pages have to reload.
- **Tests:** a skeleton appears and dies in the middle of a match, in sight and in a bush, and while a player is away. Nothing about a skeleton that a team
  cannot see is in its messages.
- **You test:** phone and PC in one room with the switch on. Reload the page in the middle of a match, lock the phone and come back. Running
  through your own skeletons must feel as smooth as without them.

### 3. Skeletons that fight
- **Built:** the brain. It attacks the nearest enemy that its team sees, enemy skeletons too, goes around rocks, and wanders near its master if nobody is
  there. It runs out of circles on the floor, as bots do.
- **Tests:** they never get stuck, do not shake, stay within their distance, and use only what their team sees.
- **You test:** do they feel alive and useful, are they in your way, is it fair to fight against them? Against bots and online.

### 4. Bots that are not afraid of them
- **Built:** finding 6. Skeletons count little when a bot counts enemies and friends. Bots prefer players as targets, but hit a skeleton that is right in front
  of them. They never take one for a team mate: today a bot alone in a free-for-all would start to play as a team with its own skeletons.
- **Tests:** the measurement of the review again. With 3 skeletons, bots hide about as often as without (12%, not 39%). Matches without skeletons stay
  identical. Hundreds of matches in all setups come to an end.
- **You test:** a few matches with the switch on: bots stay aggressive and do not waste all their shots on skeletons.

### 5. The Necromancer
- **Built:** MissingNo with purple hat and staff, his slow bolt, the special with its icon, his card, his face. The hat is a loose part, so
  `mergeCharacter` has to learn to take it along. The test switch goes. Bots can already pick him and use the special when fewer than 3 skeletons live.
- **Tests:** never more than 3, a new one replaces the oldest, only his own hits on players charge, 3 of them.
- **You test:** him, in all modes, and against him with each champion. Pictures from the game camera come with the step.

### 6. Bots that play him well, and the end
- **Built:** a Necromancer bot keeps its skeletons between itself and the enemy, and is braver with them. Docs and status brought up to date.
- **Tests:** a sweep of hundreds of matches, also with 8 Necromancers. It only looks for crashes and endless matches, not for balance.
- **You test:** a free-for-all of 8 Necromancers on the phone, once more for speed. Then you tune the values.

## Decisions for the user
Hits **on** skeletons charge nothing: decided. "OK" to all proposals is enough as an answer.

| | Question | Proposed | Needed for |
| --- | --- | --- | --- |
| A | Do hits **by** skeletons charge him? | No, or he would summon without end. | 5 |
| B | He dies. What happens to his skeletons? | They fall with him. "Until killed" could also mean that they fight on, but then a team that is out would still hurt others. | 1 |
| C | How far do they go for an enemy? | Up to 10 units from him, about the range of the Archer. Otherwise they run across the whole map. | 3 |
| D | Are they in the way? | Everyone runs through them, or he would get stuck among his own, and online it would jerk. But they **stop shots**, except those that pierce. | 1 |
| E | Does a tap aim at them? | Yes, at the nearest enemy, as now. So they really protect him, and who wants to hit him has to aim by hand. | 1 |
| F | Skeletons and bushes? | They do not find enemies in bushes. If he is in one without an enemy near, they wait in it with him, so that they do not give him away. | 3 |
| G | Does he aim the special? | No: a tap, and the skeleton rises beside him. Aimed would be stronger, but one more thing to do on a phone. | 5 |
| H | First values of a skeleton | 1 HP, 8 damage once per second, reach 1.6, speed 4.6. All champions are faster, so one can run from them. Three of them do 24 per second. | 3 |

One result of "1 hit": a Healer's circle kills every enemy skeleton in it after half a second.
