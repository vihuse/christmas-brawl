# Rules of the game

Read this before you change the map, boxes, controls, combat, respawns, statuses, skills or champions.
The rules that always count are in `CLAUDE.md`. Change this file when you change how something here works.

## The match
- Arena with Forest pack cover (blocks movement and projectiles) and 4–6 bush
  patches. Bushes: a unit inside is hidden from enemies (semi-transparent to the
  player) unless an enemy is within 2.5 units.
- Camera: top-down ~55° tilt, framed for landscape phones (16:9 to 20:9), smooth
  follow, slight look-ahead toward the aim.
- Controls, touch first: floating move stick (left), attack and skill sticks (right)
  with tap to auto-aim and drag to aim. For development: WASD/arrows, mouse aim,
  left click = attack, right click or E = skill, R = restart.
- Match: 2 to 8 players, free-for-all or teams of 2 or 3. The host turns places or teams of bots on and off.
- Flow: home (name, champion), Play or "Join with code", the lobby, Ready, match, result, then Ready again or back.

## World and events
- `src/sim` is the game: `World.step(intents)` advances it by `STEP` (1/30 s, always) and returns events.
  It never imports three.js, the DOM, rendering or input; `world.test.ts` checks this.
- `src/sim/arena.ts` holds what stands on the map now: rocks and bushes left, boxes, drops, circles on the floor. It changes
  only through an `ArenaEvent` (`World.change`), and everyone gets every one of them. `OnlineMatch` applies them at once and plays
  their effects later. `saved()` gives the events for someone who comes back into a match. Never change the parsed map:
  all matches share it. `solids` is always the same array.
- A circle on the floor is an `Area`, set by `World.mark`: what it looks like, size, time, damage, whether it breaks cover.
  Use it for everything that announces itself on the floor.
- `src/sim/match.ts` sets up one match: people in their teams, bots in the rest. Same seed and
  Intents, same match. No `Math.random` in the sim; use `random.ts`.
- `FixedClock` turns frames into steps. `render/pose.ts` draws the way between the last two
  steps, so views use `UnitView.pose`, not `unit.x`.

## Map and arena
- Maps are ASCII grids in `src/data/maps/`, one character per tile:
  `X` wall, `#` rock, `B` bush, `o` place for a box, `.` floor, `1` to `9` spawn of that team, one tile per member.
  `src/sim/map.ts` parses them and reports the row of any mistake. The border must be all `X`.
- A tile is 2 x 2 units. `arena01` is 23 x 20 tiles, 6 bush patches, mirror symmetry on both axes, with
  3 spawns for each of teams 1 to 4 in the corners and one for teams 5 to 8 at the sides. Teams that are off leave no gap: 3 teams that
  play share spawns 1 to 3, and two always 1 and 2, opposite each other. Which team gets which is by chance in every match (`shuffledStarts` in `match.ts`). A `World` made without `starts` gives them out in order, for tests.
- WALL: regular dark purple blocks, indestructible. ROCK: grey boulders. Only meteors and barrels break
  rocks and bushes (`World.breakCover`). Both block movement, projectiles and swings.
- Boxes and barrels have no HP: they break after a number of hits (`hits` of each kind in `BOXES`, both 3), the same for every champion, special and
  buff. Meteors and explosions break them at once. They look whole, cracked, and about to break before the last hit (`crateState`).
- BOX: players read "box", the code says `Crate` (`src/sim/crates.ts`), because a `Box` is a shape in `collision.ts`. All values of
  boxes, drops, explosions, meteors and the bush rule are in `src/data/arena.ts`.
- `World.solids` merges walls and rocks into few boxes; crates stay apart in it.
- What a box holds is a surprise: it is decided when the box breaks, so no bot and no message to a page can give it away.
- Drops: `heal`, `speed`, `damage`, `ammo` (refills all shots, then they reload twice as fast) and `special` (a full charge, half as likely as
  the others). What lasts, lasts 15 s. Their pictures and colours are in `src/render/dropIcons.ts`.
  Living mates within `BOXES.shareWithin` (8) of who takes it get the same, also behind a rock. A `got` event tells of each unit for which it did something.
- A match begins with a count (`START` in `rules.ts`): `World.step` does nothing until `startsIn` is 0, so nobody acts or is hurt and no timer runs. A `World` or `Match` has none unless it gets `countdown`.
- The lucky box (`LUCKY` in `arena.ts`, `Crates.stepLucky`) is a `Crate` with `lucky`. One at a time, near the middle, a switch like the meteors. Who breaks it is told to everyone with the `lucky` event, without the place.
  What it does: slow enemies, big heads (`Arena.bigHeads`, only drawn), the status `breaker` (basic attacks break rocks and bushes, never walls), or a full special for all. Bots know nothing of what is in it, and do not look for a heal there.
- Meteors always do 60 damage; only the time between them gets shorter. They are a switch in the plan (`EXTRAS` in `modes.ts`), for the host, on by default. Boxes are always there.
- `canSee` in `src/sim/targeting.ts` is the only visibility rule: a bush hides a unit from
  other teams unless one of them is within 2.5 units or it attacked or took damage in the last second (`Unit.reveal`).
  Drawing, auto-aim and bots all use it. A team shares what it sees.
  Bushes hide for the whole match. Hiding and healing in a bush is a valid strategy.

## Controls
- Touch: floating move stick on the left half; attack stick near the corner takes any touch on
  the right half except on the skill stick, a smaller button up and to its left with a clear gap. Tap = auto-aim at the nearest visible enemy, drag and
  release = fire, back to the centre = cancel. Rules are in `src/input/stick.ts`.
- Both sticks cancel the same way for all champions, and it costs no ammo and no charge. While letting go would cancel, the stick is grey and the aim is gone:
  - after a drag, within 20 px (`CANCEL_ZONE`) of the middle of the circle on the screen, wherever the thumb landed first;
  - without a drag, after 0.4 s (`TAP_TIME`). A shorter touch is a tap.
- A thumb that lands off the middle does not aim until it has moved 14 px (`ROLL`). Then it aims from the middle of the circle.
- The specials of Judini and Jatems on touch (`tapOnSelf`, `Stick.middleAims`): from 20 to 30 px (`ON_SELF`) the circle is exactly around her, or the trap at his feet. From there the distance
  grows evenly from 0 to the full range at 66 px (`SPOT_REACH`). That is outside the drawn circle, which is too small to aim precisely in, and the knob goes there too.
- Mouse: left click attacks; hold E or the right button to see the skill's aim, release to use it. X cancels, and so does a right click while E is held, or a left click while the right button is held, which then does not attack. A small line says so meanwhile (`src/ui/cancelNote.ts`). A press shorter than 0.2 s is a tap, which matters for `tapOnSelf` only: at the own feet, wherever the mouse is.
- An uncharged special does nothing: no aim, no capture. Its touch area then belongs to the attack
  stick (`pickStick`), and E or the right button is ignored (`src/input/skillPress.ts`).
- A tap that reaches no enemy goes for the nearest box in reach (`boxInReach`), never an explosive one that would hurt the player.
- Mouse only: a melee click swings at a visible enemy within range + 1 and 45 degrees of it
  (`meleeAssist` in `targeting.ts`). Not on touch, not for ranged attacks.
- Each skill has an `aim` shape (line, cone, circle, self) in its data, drawn by
  `src/render/aimIndicator.ts`. Basic attacks derive theirs.
- An attack keeps the direction it started with, and one asked for up to 0.25 s too early still happens.
- The mouse aims on a plane at weapon height, so shots go to what is under the cursor.
- R restarts, Esc goes to the menu.
- `src/ui/skillIcon.ts` shows the super charge on computers and phones. On touch it lies
  exactly under the skill stick: both use the `--special` sizes set in `touch.css`.
- URL options: `?mode=duel|teams2v2|teams3v3|duos|ffa|ffa6|ffa8` and `?champion=tank` skip the menu, `?touch` (sticks on a computer), `?assets`, `?room=ABCD` (join a room), `?server=ws://localhost:8787` (rooms on `npm run dev:server`), `?net=local` and `?lag=`, `&jitter=`, `&stall=` (online in the page).

## Combat
- Stats are data in `src/data/champions.ts`; its top comment explains each one. The user
  tunes balance by hand: do not change those values unasked.
- `npm run balance` plays 200 Archer against Tank bot duels; `npm run balance tank.hp=290`
  also tries that one change, `a=1+b=2` tries two at once. Plain bots, no boxes or meteors. Target: Archer wins 40 to 55%, typical duel 15 to 25 s.
- Balance on 2026-12-16: Archer 160 HP, 22 per bolt, 1.1 s reload; Tank 290 HP, 30 per swing,
  0.8 s reload, range 3.0, special immune for 1.5 s without any speed. 1000 duels: Archer wins 25%,
  typical duel 15 s. The user keeps this and will tune with real players. `champions.ts` has the truth if this line is old.
  Since 2026-12-23 the Tank has 270 HP and does 22 per swing: 200 duels, Archer wins 67%, typical duel 14 s.
- Healing: after 4 s without attacking and without taking damage, 8% of max HP per second
  (`src/data/rules.ts`). Using a basic attack or the special resets it, hit or miss; dealing
  damage does not.
- What kind of match it is is data in `src/data/modes.ts`: places and team size. `matchName` names it.
- Teams are numbers. `teamColors.ts` gives colours as the viewer sees them: own team blue,
  each other team its own warm colour. Enemy shots are red.
- The last team standing wins. In teams the dead come back after `RESPAWN.delay` (10 s in a team of 2, 15 s in one of 3) beside a living mate
  (`World.bringBack`), so a team is out when all are dead at once and none has a circle yet. `world.all` has everyone. `world.units` loses a unit when its body is
  gone and gets the same object back. Views stay hidden meanwhile. Values in `rules.ts`.
- Late in a match it takes longer: 5 s more from 1:00, 10 s more from 2:00 (`RESPAWN.later`, `respawnWait` in `world.ts`). The time of the death counts, from the end of the count at the start, and
  `Unit.respawnDelay` keeps that wait. Online the server sends it, as `wait` in the `death` event and in `gone` for who comes back: a page never works it out.
- `RESPAWN.telegraph` (1 s) before it the place is chosen and fixed, and a `respawnSoon` event tells everyone, enemies too.
  From then on the unit comes back whatever happens, and its team is not out.
  `src/render/spawnMarks.ts` draws the circle.
- Helpers (`src/data/helpers.ts`) are units that nobody plays: skeletons now. `World.all` has the players first, then all helpers of the match; `World.players` only the
  first. A helper in reserve is dead and not in `World.units`. `World.summon` puts one near its owner and gives an `appear` event, `World.bringIn` puts one anywhere.
  `World.riseSpot` chooses the place, `GUARD.riseAt` from him: towards the nearest enemy that his team sees, so behind him when he runs away. If he runs towards that enemy, `GUARD.riseBeside` degrees
  to the side of his way. Without an enemy in sight, beside him. Without room there, the nearest free spot that is not in his way (`Unit.heading`).
  With too many alive the oldest falls for the new one. `Match` makes the reserve, one more than the special allows, so that both have a body.
  - `src/sim/skeletonBrain.ts` moves them. Each does the first of these that applies: step out of his way if he runs at them (`GUARD.makeWay`), attacking meanwhile; attack the weakest enemy within `GUARD.distance` (10) of him; help with the box that he began
    (`Unit.box`, only if `helpsWithBoxes`); stay in his bush and keep still; follow him side by side while he runs; wander around him with stops,
    never all at once. Once he is dead they hunt the nearest enemy anywhere. They keep away from a barrel that the next hit sets off, but not in a fight. Values are in `GUARD`.
  - Nothing hurts a new one for `GUARD.shield` (1 s), also if it attacks: a `shield` status that `World.summon` gives. It stops shots meanwhile. Swings go through it, as through every unit.
  - A team is out without living players and skeletons. Skeletons have no time limit: they fight until something kills them. They bring nobody back. Two teams that are gone in the same step share the place, so it can be a draw.
  - They are solid for enemies and for each other. Players of their own team walk through them, without a push or a loss of speed (`collide` in `unit.ts`). They step aside only for the look.
  - Hits on them charge nothing, but killing one charges the special of the player who did it by a third of a hit (`killCharge`), also with a special, a circle or a barrel. Not if a skeleton did it. They take no drops, start no box, never hit a barrel and find nobody in bushes. A tap aims at them like at everyone; `TAP.prefersPlayers` in `rules.ts` changes that.
  - They have no spawn shield, name, HP bar, damage number or face, and the camera never follows one.
- Scores (`src/sim/scores.ts`, `World.scores`): the last enemy player who hurt someone within `CREDIT_TIME` (10 s) before their death gets the kill, whatever finished it. Others of
  the killer's team who hurt them in that time get an assist, in a free-for-all every other player. A skeleton counts for its owner, and what is done to one counts nothing.
  Damage is HP that enemy players really lost. Healing is HP from the own circle or from a box that the player took, for all who got it, not what comes back by itself. They stop with the match.
- `spawnShield` is a status of 3 s at the start and after a respawn: no damage, no harmful status. `Unit.step` ends it when an
  attack or the special starts. `Match` gives it, not `World`, so most tests are without it.
  `World.places` has the order.
- Every damage gives a `hit` event with the amount after shields, 0 if all was blocked, also if the unit had less left; a
  `death` follows the last one.
- A heavy hit stops the picture for `HIT_STOP` in `game.ts`. The sim only gets no time, so
  taps are kept and its rules do not know about it.
- Projectiles sweep their whole path each step, so they cannot skip through walls.

## Statuses and skills
Generic, unit-tested: stun, root (can't move, can attack), sleep (broken by
damage), poison (DoT), shield (damage reduction), frenzy (attack + move speed), haste (move speed),
slow, heal. Each status has a visual hook.

- `src/sim/status.ts` holds the statuses of one unit. Values are data (`StatusEffect`); the
  same kind twice keeps the longer time and the higher amount. Poison and heal tick every 0.5 s.
- `strength` is more damage on attacks and the special, not on explosions.
- `reload` makes shots come back faster (`AttackState.step`), attacks themselves stay the same.
- `haste` speeds up running only, `frenzy` running and attacks.
- A status may have a second amount, `low: { below, amount }`, for while its unit has less than that share of its HP. `StatusSet` looks at
  the HP each time, so it changes live, also in the prediction and for the others online. `isLow` tells the looks.
- Give `applyStatus` a source for anything that deals damage over time. The source
  is `by` in the `death` event.
- Super charge, no cooldowns: `Unit.superCharge` goes from 0 to 1 per hit.
  `skill.chargeHits` is a full charge. Every enemy a basic attack hits counts as one, shield
  or not; damage over time ticks do not count. Every enemy the skill itself hits counts as
  `skill.specialHitCharge` (Archer 0.5, Tank 0). Using the skill empties it, death resets it,
  and damage taken does not charge it.
- A skill is data: charge, windup, aim shape and an effect. `src/sim/skills.ts` has one function per
  effect kind (`shot`, `self`, `area`). Add a kind there for new sorts of skill.
- Being stunned cancels a skill that has not gone off yet and gives the charge back.
- `Shot.heavy` turns on the glow, the trail and the screen shake.

## Champions
Stats and skills are data (hp, speed, radius, model, tint, scale, basic, skill)
+ one skill function each. Implemented now:
1. ARCHER: hooded Rogue, 2H crossbow.
   Basic: fast bolt, medium range, 3 ammo recharging one by one (pips UI).
   Special "Stun Arrow" (Heavy Arrow in some code): big slow glowing bolt, pierces, high damage,
   STUN 1.2 s, charged by 4 basic hits. Anims: 2H ranged shoot / aim → shoot.
2. TANK: Knight, scale 1.25, shield (left hand) + 1H sword, high HP, faster than the Archer.
   Basic: short melee arc, 3 ammo like the Archer. Special "Shield" (Bulwark in some code): immune to damage for 1.5 s,
   not to statuses, charged by 5 basic hits. Anims: 1H melee / block loop.

3. BARBARIAN: scale 1.12, bear hat, an axe in each hand. Between the two others in HP, the fastest.
   Basic: both axes sweep outwards, 3 ammo. Special "Frenzy": 4 s of faster running and attacks, 20% more, 40% while below half of the HP.
   Usable whenever it is charged, by 4 basic hits. Only two levels, and damage per hit stays. A red glow, clearly bigger at the second level.

4. HEALER: Mage body, Rogue head, orange hair, white and green, an open book in the left hand.
   Basic: ball of light, medium range, 3 ammo. Special: a circle on the floor for 5 s, radius 3, up to 7 away, charged by 4 basic hits. It heals
   her team and herself, and hurts enemies. Aimed like a throw; a tap puts it around herself (`tapOnSelf`). The spot is fixed when she starts.
   - It is an `Area` with a `field`: `World.pulse` heals and hurts every 0.5 s, and it ends without a blast.
   - Each box and barrel that it touches gets one hit as it appears (`boxHits` in its data), not one per tick.
   - Its damage does not charge the special, but a kill by it is hers. Shields block it like any damage.
   - Circles of one team do not add up: each unit gets the strongest it stands in. Otherwise two teams of Healers could never beat each other.
     Those of different enemies do add up.

5. NECROMANCER: Skeleton Mage in purple, with hat and staff.
   Basic: a slow ball of light, medium range, 3 ammo. Special: raises a skeleton between him and the nearest enemy, never in his way, charged by 3 basic hits on players. Not aimed: a tap. Up to 3 live, a new one
   replaces the oldest. A hit by a skeleton on a player counts as a third of his own (`specialHitCharge`), not while he is dead. They fight on after his death.

6. TRAPPER: hooded Rogue in black, no cape, two daggers.
   Basic: fast stabs, short range, 4 in a row. Special: a trap at his feet or up to 4 away, charged by 3 basic hits. Aimed like Judini's circle, see Controls.
   - It never goes into a rock, wall or box, but to the nearest place where he could stand (`trapSpot`). The aim circle shows that place.
   - `src/sim/traps.ts`. It works after `arm` seconds, wherever it lands. The first enemy on it (`radius`), also a skeleton, sets it off: every enemy within `blast` gets the damage and the
     `statuses` (poison and slow), also behind a rock. Someone with a shield (Gregor's, after a respawn, a new skeleton) sets it off too, but gets nothing of it: `isShielded`. Without that it is gone after `lasts` seconds. Meteors and barrels
     destroy those that they touch, without an explosion. It stays after his death. He has at most 4, a fifth replaces the oldest.
   - His team always sees it. Enemies see it only while it is put, until it works, and in a bush only from within 2.5 units: `seesTrap` in `targeting.ts` is the only rule. That is why traps are not in the `Arena`, whose events everyone gets.
   - Everyone may see the explosion (`trapBlast`). Whom it caught, its owner always learns, others only for those that their team sees.
   - Damage and poison are his, and a kill by them his kill, but they charge nothing, also not by killing a skeleton.

## Names and text
- Players see "Special", never skill or super. Code names can stay.
- Players see the Tank as "Gregor", the Archer as "HikkenDJ", the Barbarian as "L4k3met0", the Healer as "Judini", the Necromancer as
  "MissingNo" and the Trapper as "Jatems" (`name` in `champions.ts`). Code, docs and logs say `tank`, `archer`, `barbarian`, `healer`, `necromancer` and `trapper`.
- Names over the units: `Match.names` (`src/sim/names.ts`), by unit id, for the whole match. Those of bots come from `src/data/botNames.ts`, which
  the user edits. Online the server picks them and sends them in `start`. `Hud` draws them behind all HP bars, only for units in `shown`, so never for someone hidden.
- A champion shows a name, numbers and one "Special" line, all written from the data by
  `src/ui/championCard.ts`. No descriptions or flavour text. A new status kind needs its words there.
