# M9: the first four champions

**M9.1 is built: Barbarian ("L4k3met0") and Healer ("Judini").** How they work is in [game-rules.md](game-rules.md), their values in
`src/data/champions.ts`. The Necromancer is M9.2, planned at the end of this file:
he is built against bots, online comes later. The Shadow comes after him. The ideas are from [roadmap.md](roadmap.md), the numbers are first
guesses to tune by playing.

![From near, and from the game camera](img/m9-lineup.png)

The real models with the game's look, light and camera. Purple, orange, green and black are new colours on the models of the packs.

## Next to the Archer and the Tank
Damage per second is one hit divided by its reload: what they do for a long time if everything hits.

| | HP | Speed | Basic attack | Damage | Range | Reload | Per second | Charged by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Archer (now) | 160 | 5.0 | bolt | 22 | 11 | 1.1 s | 20 | 4 hits |
| Tank (now) | 290 | 5.3 | sword, 120° | 30 | 3.0 | 0.8 s | 38 | 5 hits |
| Necromancer | 150 | 4.9 | slow bolt from the staff | 18 | 9 | 1.1 s | 16 | 3 hits |
| Healer | 170 | 5.0 | bolt of light from the book | 17 | 9 | 1.1 s | 15 | 4 hits |
| Shadow | 130 | 5.6 | thrown dagger, fast | 17 | 8 | 0.8 s | 21 | 4 hits |
| Barbarian | 240 | 5.5 | two axes, 110° | 26 | 2.7 | 0.75 s | 35 | 4 hits |

All have 3 shots or swings, as now.

## The specials
- **Necromancer, "MissingNo"**: keep the purple hat, as in the lineup. Each special brings 1 skeleton, at most 3, a new one replaces the oldest.
  They stay until killed and die in 1 hit. Whom they attack, and what they do when he dies, is decided in M9.2 below. Charged by 3 hits.
- **Healer, Healing Circle.** Aimed, up to 7 away, radius 3, for 5 s. Team mates and the Healer get 18 HP per second, enemies lose 14 per second.
- **Shadow**: still open. Idea A: 2 clones that move and throw like a bot, gone in 1 hit. Idea B: 1 clone, and Shadow is invisible for 1.5 s.
- **Barbarian, Frenzy.** 4 s of faster running and attacks: 20% more, 40% while below 50% HP. Only these two levels, and it changes live.
  The second one has a bigger red glow. Damage per hit stays.

## Decisions
Each with what is proposed, if the user has no other wish.
1. **Looks:** Barbarian and Healer built as proposed, the Necromancer keeps the purple hat. Open: The Shadow has the same body and hood as the Archer, in black and with daggers. Proposed: keep.
2. **Skeletons:** decided, see above.
3. **Do hits on skeletons charge a special?** Decided: no. For clones it is open, proposed: no.
4. **Do hits by skeletons charge the Necromancer?** Decided: no. Changed after the user's test: a third of a hit each.
5. **Healer alone:** the circle also heals the Healer, so that it works in duels and free-for-alls. Decided: yes.
6. **Clones:** is a hit on one harmless for who attacks, and are their daggers harmless? Proposed: yes, only a trick.
7. **Frenzy:** decided: live, two levels.
8. **Order:** decided: M9.1 Barbarian and Healer, M9.2 Necromancer, then the Shadow.

# M9.2: the Necromancer (plan of 2026-12-22, decided by the user)

**Steps 1, 3, 4 and 5 are built: he can be played against bots, and the user tests him.** Then finding 9, then step 2 (online), then step 6.

First what findings 4, 5 and 6 of [review.md](review.md) ask for, then "MissingNo" and his skeletons. The Shadow comes later, the boss with M10, but
what is built here has to carry both.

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
| Comes back by itself, others come back beside it | yes | no | no | no |
| Its team is not out while it lives | yes | yes, 10 s at most once all players of the team are dead | proposed: no | no |
| A hit on it charges a special | yes | **no** | open | open |
| Breaks boxes and barrels, picks things up | yes | no, but helps with a box that its player began | no | open |
| Solid for everyone, and stops enemy shots | yes | yes | yes, or it gives itself away | yes |
| Its own team walks through it | no | yes | yes | has no team |
| Finds enemies in bushes | yes | no | open | open |
| Has a face at the edge, and the camera can go to it after a death | yes | no | no | no |
| Counts for bots as | 1 player | much less | 1 for enemies, 0 for its team | more than 1 |

**3. Each helper has a brain** that returns an Intent per step, as `Bot` does. Skeletons get a small one of their own. A clone can use `Bot`, a boss gets its own.

**4. The page believes the snapshots.** A helper is there when a snapshot shows it. Enemies are told that one appears or dies only if they see it.

### What it means for clones and the boss
- **Clones:** enemies must not be able to tell from the data which one is real, but a unit from the reserve has a number that gives it away. When the
  clones appear, the server can shuffle the numbers of the three for the other teams. For that, everything that a player is sent has to go through one
  place in `room.ts`. That place comes in step 2, the shuffling with the Shadow.
- **Boss:** a helper without an owner, in a team that is not in the ranking. Its size is a question for M10: many ways on today's map are one tile wide.

The table is `UnitKind` in `src/data/helpers.ts`. It has the rows that step 1 needs.

### Solid skeletons online
**Yes, they would cause a problem, and it can be solved in step 2.** The page moves the own unit ahead of the server, 0.1 to 0.3 s, against the places
that others had in the last snapshot. Champions are solid too, but one touches them rarely. The own skeletons are always near, and they move when they
are pushed, which the page would not know. Measured with a player who runs around at random for 20 minutes with 3 skeletons behind them. "Visible" is a
correction of more than 0.05 units:

| What the page knows | 0.13 s ahead | 0.27 s ahead |
| --- | --- | --- |
| No skeletons at all | 0.1% of the snapshots visible | 0.2% |
| Skeletons are solid, no more | 18% | 21% |
| Also that the own unit can push them | 2.2% | 7.1% |
| Also moves the pushed ones itself | **0.2%** | **1.0%** |

**No longer needed:** since 2026-12-22 players walk through the skeletons of their own team, so they are not in the prediction at all (`collide`, which the page already asks). Enemy skeletons
are solid, like enemy champions today. This is a calculation with a simple brain for the skeletons. The phone has the last word.

## Steps
Each one ends with tests, build, a push to `main`, and the server if it changed. **Then I stop until you have tested it.**

**Order**, changed by the user on 2026-12-22: first everything against bots (1, 3, 4, 5). Then **finding 9 of [review.md](review.md)** (reconnecting gets a class of
its own, with tests), alone and in its own session, once the user has tested locking the phone and coming back. Then step 2, which changes the same part of the code. Then step 6.

Until step 2, nobody can pick him in a room with other people, and random never gives him there (`BOTS_ONLY` in `src/data/picks.ts`). Steps 1 to 4 had a test switch in the
lobby, "Skeletons". Step 5 took it out.

### 1. Skeletons that only stand there, against bots (built)
- **Built:** the kinds of units and the reserve (finding 5). The skeleton as in the lineup, with a ring, but without name, HP bar or damage numbers. It rises
  out of the floor with `Spawn_Ground`, which is already in the game. Also the 10 s after the last
  player of a team died (`LAST_STAND`), in `src/data/rules.ts`.
- **Tests:** one for each line of finding 5: a skeleton does not bring back its master, does not come back itself, charges nothing,
  and needs no spawn tile. It keeps its team in for 10 s without players, as long as it lives with a mate, wins if the last enemy dies, and both teams gone in one
  step are a draw. It stops enemies and their shots, not those of its team. No champion can be locked in by three that push back, in a corner or a passage. The same with a made-up clone and boss. Without skeletons, matches with the same seeds must be
  identical to those before this step.
- **You test:**
  - A skeleton dies in one hit, and your special does not charge.
  - You die in a free-for-all: your skeletons stay for 10 s, with a countdown at the top, then you are out. Kill an enemy: the same for theirs.
  - Run into your own skeletons, also in a corner: you walk through them. Those of enemies stop you.
  - 2 v 2: only your mate has a face at the edge, and the camera goes to your mate, never to a skeleton.
  - **On the phone, free-for-all of 8 with the switch on.** These are 24 skeletons, the worst case. "Copy" on the result screen has the numbers. If it is too
    slow, we know it before the rest is built. Then: no shadows for skeletons, a simpler model, or 2 instead of 3 in big matches.

### 2. The same with friends (next, after finding 9)
- **First:** take the Necromancer out of `BOTS_ONLY`, and what `lobby`, `room` and the picker do because of it.
- **Built:** finding 4. The start message lists the reserve, so that who comes back into a match has it too. The own unit is predicted
  without the skeletons of its team, and that is already so, see above. The seconds of `LAST_STAND` are shown online too. `PROTOCOL` goes up: server and page go out
  together, and open pages have to reload.
- **Tests:** a skeleton appears and dies in the middle of a match, in sight and in a bush, and while a player is away. Nothing about a skeleton that a team
  cannot see is in its messages. A player who runs through their skeletons with a slow line gets as few corrections as one without.
- **You test:** phone and PC in one room, both as MissingNo. Reload the page in the middle of a match, lock the phone and come back. Running
  through your own skeletons must feel as smooth as without them.

### 3. Skeletons that fight (built)
- **Built:** the brain. While he lives, it attacks the enemy with the lowest HP within 10 units of him, otherwise it comes back to him. When he is dead, it hunts
  the nearest enemy anywhere. The distance is a value, and without a limit it means "always hunting". It never sees into bushes, waits in his with him, and goes around rocks. It runs out of circles on the floor, as bots do.
- **Tests:** they never get stuck, do not shake, stay within their distance while he lives, hunt when he is dead, and use only what their team sees.
- **You test:** do they feel alive and useful, are they in your way, is it fun to watch them after your death, is it fair to fight against them? Against bots and online.

### 4. Bots that are not afraid of them (built)
- **Measured**, share of the time that bots hide, before and after, and without skeletons: 2 v 2 20%, 13% and 12%; 3 v 3 20%, 16% and 15%.
- **Built:** finding 6. Skeletons count little when a bot counts enemies and friends. Bots prefer players as targets, but hit a skeleton that is right in front
  of them. They never take one for a team mate: today a bot alone in a free-for-all would start to play as a team with its own skeletons.
- **Tests:** the measurement of the review again. With 3 skeletons, bots hide about as often as without (12%, not 39%). Matches without skeletons stay
  identical. Hundreds of matches in all setups come to an end.
- **You test:** a few matches as MissingNo: bots stay aggressive and do not waste all their shots on skeletons.

### 5. The Necromancer (built)
- **Built:** MissingNo with purple hat and staff, his slow bolt, the special with its icon, his card, his face. The hat is a loose part, so
  `mergeCharacter` has to learn to take it along. The test switch goes. One value says whether a tap prefers players over skeletons; it starts with "no",
  the nearest enemy. Bots can already pick him and use the special when fewer than 3 skeletons live.
- **Tests:** never more than 3, a new one replaces the oldest, only his own hits on players charge, 3 of them. The tap with both settings of the value.
- **You test:** him, in all modes, and against him with each champion. Pictures from the game camera come with the step.

### 6. Bots that play him well, and the end
- **Today** they are weak with him: in the sweep of step 5 they won 7 of 20 duels, and 1 of 39 free-for-alls of 8, where 1 of 8 would be normal.
- **Built:** a Necromancer bot keeps its skeletons between itself and the enemy, and is braver with them. Docs and status brought up to date.
- **Tests:** a sweep of hundreds of matches, also with 8 Necromancers. It only looks for crashes and endless matches, not for balance.
- **You test:** a free-for-all of 8 Necromancers on the phone, once more for speed. Then you tune the values.

## Decisions
All made by the user on 2026-12-22. Hits **on** skeletons charge nothing. Changed after the user's tests: killing one charges a third of a hit, for players only.

| | Question | Decided |
| --- | --- | --- |
| A | Do hits **by** skeletons charge him? | No, or he would summon without end. Changed after the user's test: a third of a hit each, not while he is dead. |
| B | He dies. What happens to his skeletons? | They fight on. A team is out only without living players and skeletons, and if its skeletons kill the last enemy, it wins. Once all its players are dead they have 10 s, a value. While a mate lives, they stay until killed. They bring nobody back. Both teams gone in the same step: a draw. |
| C | How far do they go for an enemy? | While he lives: the enemy with the lowest HP within 10 units of him, otherwise back to him. When he is dead: the nearest enemy anywhere. The distance is a value. |
| D | Are they in the way? | Solid for enemies, like champions, and they stop enemy shots. Their own team shoots and walks through them. Changed after the user's tests: before, he and his mates had to push them aside. |
| E | Does a tap aim at them? | Yes, at the nearest enemy, as now. From step 5 one value can make it prefer players. |
| F | Skeletons and bushes? | They do not find enemies in bushes. If he is in one without an enemy near, they wait in it with him. |
| G | Does he aim the special? | No: a tap, and the skeleton rises beside him. Changed after the user's tests: between him and the nearest enemy, but never in his way. |
| H | First values of a skeleton | 1 HP, 8 damage once per second, reach 1.6, speed 4.6. |

One result of "1 hit": a Healer's circle kills every enemy skeleton in it after half a second, or once its shield of 1 s is over.
