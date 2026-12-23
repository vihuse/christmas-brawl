# Progress

One entry per milestone, newest first. How things work now is in `CLAUDE.md`.
Everything before M7 is in [progress-old.md](progress-old.md).

## Cancelling on touch (2026-12-23)
- On phones an aimed attack or special could hardly be cancelled: the zone was a quarter of the radius, 9 to 13 px, around where the thumb had landed. Now it is 20 px around the middle of the drawn circle,
  and holding for 0.4 s without a drag cancels too. The rules are in [game-rules.md](game-rules.md), the values in pixels in `src/input/stick.ts`, because thumbs do not shrink with the screen.
- Checked with real touch events at 800 x 360 with HikkenDJ, Judini and Gregor on both sticks: tap, tap off the middle, hold, aim, cancel. Cancelling kept ammo and charge every time.

## Less at the top of the screen (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). Only on the page.
- Checked at 800 x 360 and 740 x 333, in teams and in a free-for-all: playing, dead, watching, with a dead mate and the debug numbers. Nothing covers anything.

## Calm end, calmer rays, shorter table (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). Only on the page. The end camera of the entry below is gone again.
- Decided while building: who watches someone who dies at the very end is taken to the killer after 0.8 s instead of 1.5 s, or the table would cover the way there. A name of 12 very wide letters takes two lines in the table.
  The server still sends whom a trap caught, although no page shows it: taking that out would need a new server.
- Checks: every way a match can end, played against bots with the place of the camera written down. The rays on sand and on a floor painted white, as there is no snow yet.

## End camera, random starts, a mate's special (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). `PROTOCOL` 20: `starts` in the `start` message, `ready` in a snapshot.
- Decided while building: of several winners the camera takes who did the last kill, or else the nearest to it. The table comes 3 s after the end instead of 2, so that the winner is on the screen for about 1 s. From the end on nobody hides
  in a bush, or there would be no winner to see. The own special keeps its button and has no rays.
- The test for how often bots change plans allows 8 in 10 s instead of 7. In 60 matches each, the same few went over 7 with fixed starts (3) and with random ones (2).
- Checks: 3,200 bot matches in all setups, all ended, the longest after 313 s, a 3 v 3. 12 online matches with 6 clients: every page had the starts of the server, the rays of mates were right also for who came back, and no page ever knew
  the charge of an enemy.

## Screens during a match (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). Only on the page.
- Decided while building: Esc opens the settings menu in a match instead of leaving at once. Against bots the question is only "Leave the match?", as no bot plays on. Who watches still sees their K/D/A, so that the list of
  kills stays where it is. In the lucky box's message a long name is cut, never what happened.

## Longer respawns late in a match (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). `RESPAWN.later` in `rules.ts`. `PROTOCOL` 19, because an old page would count down the wrong time.
- Checks: 3,200 bot matches in all setups, all ended, the longest after 315 s, a 3 v 3. 15 online matches with 6 clients, 12 of them in teams, with someone who left and came back, also while others waited late in
  the match: every page had the wait of the server, and its countdown was at most about half a second off.

## Count at the start, grid of champions, lucky box, KDA (2026-12-23)
- What the user asked for on the day of the evening with friends, see step 6 in [release-plan.md](release-plan.md). `PROTOCOL` 18.
- Decided while building: the protection at the start still lasts its 3 s, and they begin after the count. Alone against bots the count is the same. If a meteor breaks the lucky box, or a barrel that nobody set off,
  nobody gets anything. A skeleton breaks it for its player. Big heads are for skeletons too. Shots of who breaks rocks end at the rock they break and fly on through bushes. The special for everybody is for those who are alive.
- Checks: 3,200 bot matches in all setups with everything switched on, all ended, the longest after 451 s, a 3 v 3. About 30 online matches with 6 clients with pings of 20 to 200 ms: all began within 120 ms of each other,
  showed the same places, rocks and lucky boxes as the server, and who left and came back saw no count. Also one with 6 players on the real server program.

## Cancelling, and points for the star (2026-12-23)
- What the user asked for, see step 6 in [release-plan.md](release-plan.md). Only on the page. The points are worked out there, so the server need not know them.
- Decided while building: the grey stick is there for every champion's special. One against one counts as a free-for-all, so deaths cost nothing there, as they are not in that table either. Nobody has the star while everyone has 0 points.
- E and the right button no longer let go of each other's special.

## List of kills, trap explosions in team colours (2026-12-23)
- Top right: who killed whom, the last 3 (`src/ui/killFeed.ts`). It follows the scores: if a meteor or barrel finishes someone whom a player hurt in the last 10 s, that player is shown, with the meteor or
  the explosion as the symbol. The `death` event has `killer` and `cause` for it. `PROTOCOL` stays 17.
- The explosion of a trap is blue for the own team and red for an enemy's, no longer green. The victims stay green.

## Last values before the release (2026-12-23)
- From the user: Gregor has 270 HP instead of 290 and does 22 damage instead of 30. Jatems' traps last 60 s instead of 30 and charge with 3 hits instead of 4. `PROTOCOL` stays 17.
- 896 bot matches in all setups ended, the longest after 431 s, a 3 v 3. HikkenDJ wins 67% of 200 bot duels against Gregor now, 46% before; a typical one takes 14 s.

## Release, step 6: the last round (2026-12-22)
- Aimed traps, and who is out stays in the match, see [release-plan.md](release-plan.md). `PROTOCOL` 17.
- Decided while building: on the PC a quick tap of the special puts a trap, and now also Judini's circle, at the own feet; holding aims, X cancels. If the killer is dead or in a bush the camera takes the nearest player
  that can be seen. If the last kill was off the screen, the camera goes there. Taps do nothing while the place is big.
- Found on the way: who quit a match straight to the room had a lobby in the colour of sand. It was so before, and is fixed.
- Checks: 1,840 bot matches in all setups, 1,200 at random and the rest of only Jatems, MissingNo or Judini: all ended, the longest after 385 s. 18 online matches with 6 players, 4 of them on the real server,
  in 3 v 3, 2 v 2 v 2 and free-for-all, with someone who lost their line or left every 7 s, watchers too: no bug found. Two were cut off by the time limit of the script, after about 3 and 4 minutes.
- Jatems wins as few duels in the hands of bots as before the aiming, 12% in the same test. Not tuned.

## Release, step 5: Jatems, new traps, Watch (2026-12-22)
- What the user asked for after the first test, see [release-plan.md](release-plan.md). `PROTOCOL` 16.
- Decided while building: a trap in a bush is seen while it is put only from as near as a unit in there. The explosion charges nothing, like the poison. Everyone may see it, but only the owner learns the names of
  victims whom his team does not see. Its aim circle is as big as the explosion now. Bots forget a trap once it is invisible.
- Watching needed no change of who gets what in the open: a team that is out has nobody near a bush, so the server already left out who hides. New: no traps at all for them. When the watched player hides, the
  camera stays where they were seen last for 3 s. Online there is only something to watch while another person plays: with only bots left the server ends the match, as before.
- Who loses the line or leaves while watching comes back to the room, not to the match. The reconnecting code is as it was.
- Checks: 1,840 bot matches in all setups, all ended, the longest after 305 s. 15 online matches with
  6 players on lines of up to 330 ms, 5 of them on the real server, in 3 v 3, 2 v 2 v 2 and free-for-all, most with someone who lost their line or left every 7 s, watchers too. The script read every
  snapshot: nobody who was out got an unseen unit in a bush or a trap, and nobody an enemy trap that works.
- Right after the deploy two of these runs did not get into their new room within 7 s, and the script, unlike the page, does not try again. Later 36 of 36 new rooms opened within about a second. The reason was not found; a server
  that had just been replaced is likely.
- One 3 v 3 of the online test took 7 minutes, with someone away every 7 s, and ended with a winner. One 2 v 2 v 2 was cut off by the time limit of the script after about 2 minutes. Jatems is still the weakest in the hands of bots: about 22% of duels.
- The limit for how often a bot may swing left and right in a second is 8 instead of 7: one Judini in 300 matches got there before too.

## Release, step 4: checks (2026-12-22)
- 2,160 bot matches in all setups, 1,200 at random and 320 each of only Trappers, Necromancers and Healers: all ended, the longest after 394 s.
- 17 online matches with 6 players on lines of up to 330 ms, 4 of them on the real server: all six champions in 3 v 3, 2 v 2 v 2 and free-for-all, and teams with three Trappers. In 14
  of them someone lost their line or went to the room and came back every 7 s. The same scores on all pages. No bug found.
- One of them was still going after 390 s, when the script stopped it. The script gives a player a new bot at every return, and bots get braver with their own clock, so they never tired.
  The same teams ended in all of 400 bot matches, with and without such resets, and in 5 more online. People have no such clock.
- The public site is still offline only, so the server does not matter to it. As a copy of `main` it fits the server. How to go back is in [release-plan.md](release-plan.md).

## Release, step 3: the Trapper (2026-12-22)
- A sixth champion, `trapper`, with everything from the plan. He plays offline, online, as a bot and at random. `PROTOCOL` 15.
- What the plan did not say, all in `champions.ts`: 4 stabs, one back every 0.5 s, 0.22 s between two, an arc of 90 degrees, and a trap catches within 0.9 of its middle.
- Traps are in snapshots and not in the `ArenaEvent`s, because all players get those. The prediction of the own unit did not change. In tests with lines of 80 and 200 ms the slow corrects it
  by less than 0.75 units, once, and no frame jumps.
- In the hands of bots he is the weakest: they win 33% of duels and hardly any free-for-all of 8 with him. Not tuned: that is the user's.

## Release, step 2: scores and end screen (2026-12-22)
- The simulation counts kills, deaths, assists, damage and healing (`src/sim/scores.ts`), so they are the same offline and online. The server sends only the own ones until the own team
  is out. `PROTOCOL` 14.
- Decided while building: damage is HP that enemy players really lost, so nothing for skeletons, shields or more than they had left. Healing is from circles and boxes, not what comes back by itself.
- The star goes to the most points: 100 per kill, 50 per assist, 1 per HP of damage or healing.
- The end screen no longer lies over the arena. It shows champions and the table. fps and Copy only with debug numbers on; "Last matches" keeps them anyway.

## Release, step 1: MissingNo online (2026-12-22)
The plan is [release-plan.md](release-plan.md).
- MissingNo plays in rooms with friends, for people, bots and at random. `BOTS_ONLY` is gone. Page and server make the same reserve of skeletons from the champions,
  and a skeleton is there on the page when a snapshot shows it. That way who reloads or comes back has them at once.
- Skeletons have no time limit. `LAST_STAND` and "Last chance" are gone. While only skeletons fight on nothing counts down, and the match does not count as idle for who watches.
- Tested with a script over the real room server on this PC, 6 players, each with a line of its own: 2 v 2 v 2 and a free-for-all of 8 with MissingNos only, lines of up to 330 ms with
  pauses, and every 7 s someone lost their line or went to the room and came back. 4 matches, all with the right end for everyone, corrections of the own unit as before.
- 1,280 bot matches in all setups ended, the longest after 5:35. Skeletons alone held a team for at most 14 s.

## Skeletons out of the way, and playing as a team (2026-12-22)
- Players walk through the skeletons of their own team. `PUSH` is gone. That also takes them out of the prediction online, which was the hard part of M9.2 step 2.
- Killing an enemy skeleton charges a third of a hit (`killCharge` in `helpers.ts`), for players only. The user had decided "nothing" before.
- The dead come back after 15 s in teams of 3, still 10 s in teams of 2 (`RESPAWN.delay`).
- Bots with a dead mate and more enemies than friends mostly keep away until the mate is back (`HOLD`). Of the time that they were short, closer than 6 to an enemy, 120 matches each, before and after:
  2 v 2 warriors 47% → 35%, shooters 46% → 38%; 3 v 3 warriors 50% → 42%, shooters 42% → 32%. Those who hold: 21% to 31%. They attack as often as before when someone is in range.
  They got over it 77% of the time instead of 69% in 2 v 2, and 82% instead of 77% in 3 v 3.
- 3 v 3 of bots lasts longer, 108 s on average instead of 80. Without `HOLD.tires` it was 133 s, and one lasted 626 s.
- What a player picks up also works for mates within 8 units (`shareWithin`), and its picture shows over everyone who got something.
- 840 bot matches all ended, the longest after 274 s.

## Skeletons rise towards the enemy (2026-12-22)
- In front of him they were in his way when he ran, and useless when he ran away. Now they rise between him and the nearest enemy that his team sees, 1.4 away instead of 1.1, so that they do not touch him.
- They step out of his way whatever they do, also in a fight. Pushing is only for when there is no room.
- 840 bot matches all ended, the longest after 8:08 (3 v 3 at random), four of them after more than 5 minutes, before this change three.

## Shooters keep warriors away (2026-12-22)
- Share of the time that a shooter was closer than 4 to a Gregor, of the time that it saw one within 9. 2 v 2, 150 matches each, same seeds before and after:

| | Two of them against two Gregors | One of them, everyone else at random but one Gregor |
| --- | --- | --- |
| Archer | 38% → 28% | 30% → 26% |
| Healer | 59% → 45% | 42% → 36% |
| Necromancer | 50% → 34% | 35% → 32% |

- Much of the rest cannot go: Gregor runs faster than all three, so once he is close, only a stun, a rock or a mate gets rid of him.
- Turning around takes a bot half a second, in which two that run at each other come 5 units closer. Looking 0.6 s ahead helped more than a longer distance.
- They win more: two Archers against two Gregors 31% → 57%, and their matches last longer, 27 s → 55 s. 840 bot matches all ended, the longest after 380 s.

## Livelier skeletons (2026-12-22)
- Without an enemy near they stood still around him. Now they help with his boxes, follow him spread out, and wander around him with stops, each with its own random numbers.
- They follow at his speed instead of running and stopping, so nothing shakes. In a bush they still keep still, also while he moves in it.
- New ones cannot be hurt for 1 s. It is the `shield` status, not `spawnShield`, because that one ends with an attack. A gold glow shows it.
- 24 skeletons cost 0.16 ms per step, as before. Fighting at 800 x 360 on the PC: 1.7 ms of JS per frame, 60 fps. 560 bot matches all ended.

## A quieter lobby (2026-12-22)
- The switches with "On" and "Off" were too busy. A place that is on has a small × in its corner, one that is off is a grey dashed outline with a +. The rules are the same.
- Champions in the menus: the frame fits the tallest hat, that of the Necromancer, also in his attack. Before, three heads were cut off at home.

## MissingNo after the first test (2026-12-22)
- Skeletons rise 1.1 in front of him instead of 2.2 behind, to take the next shot (`GUARD.riseAt`). Without space there, the nearest free spot to it. Team mates still come back behind.
- A hit of a skeleton on a player charges a third of a hit, not while he is dead. The user had decided "none" before, to keep him from summoning without end.
- The line of the last 10 s says "Last chance", in red. "Skeletons fight on" looked like a respawn countdown.
- The brown and the almost black team are yellow and light pink now: their HP bars could not be seen on black.
- Found on the way: a bot in an enemy healing circle stood still in it where rocks block the way out, before this change too. 6 of 2240 bots stood longer than a second, now none.
- 560 bot matches in ten setups all ended.

## M9.2 against bots: MissingNo and his skeletons, and new menus (2026-12-22)
- The user changed the order of M9.2: first steps 3, 4 and 5 against bots, then online. Until then nobody can pick the Necromancer in a room with others: the server refuses
  him, and a pick from before a friend came becomes random. Alone, random may give him. The test switch for skeletons is gone.
- Skeletons walk and fight. Bots no longer hide from them: in 2 v 2 they hide 13% of the time, before 20%, without skeletons 12%. Matches without skeletons were identical
  before and after that step.
- 560 bot matches in ten setups, with none to eight Necromancers, all ended, the longest after 5:11. Bots are weak with him: step 6.
- His hat is a loose part that hangs on a bone. `mergeCharacter` takes such parts along.
- Boxes no longer show what they hold. It is decided when they break, so nobody can know it.
- Champions in the menus face the player, are bigger, have no stand, and attack once when picked. The picker in the lobby stays 0.9 s for that.
- In team modes a friend goes to the team of the host first, also when another team is off. This changes the decision below.
- `PROTOCOL` stays 12: old pages show boxes without a sign, and in a room with friends no message has something new.
- `npm run balance` had picked from all champions since M9.1. It plays Archer against Tank again.

## A lobby that does not move (2026-12-22)
- All places of a mode are always there, in two rows of the same size: 8 places, 4 teams of 2 or 2 teams of 3. The host has a switch on each
  place or team instead of + and ×. Guests see the same without switches.
- Before, places that were removed disappeared and the teams after them moved up. Now numbers and colours stay, and `World` gives the
  first spawns to the teams that play, so that two teams still start opposite each other.
- The user decided that a friend takes a place that is off first. With a team of 2 off, the friend then plays against the host, where
  before friends always started together. With all teams on they still do.
- A new game starts full of bots. The setup that the player made as host is remembered, also with friends in the room. Setups from before are not read.
- `PROTOCOL` is 12: the setup is another one.

## Feedback from 1 v 1 tests (2026-12-22)
- Judini's circle hits each box and barrel in it once. On touch the middle of its stick is around her, and an X cancels. The camera stands still
  meanwhile. For that the touch camera shows a little more outside the far and side walls, for everyone.
- Gregor's shield needs 5 hits instead of 3. Timed box effects last 15 s instead of 10.
- Two new drops, a full special and ammo. Boxes show what they hold: it is decided when they appear. Bots know no more than that and only fetch what helps them.
- `PROTOCOL` is 11: old pages do not know the new drops.
- Found on the way: bots shook at the edge of healing circles, because the steering for circles went on with its direction from the last one. In 896 bot matches
  no bot turns to and fro more than 7 times in a second now, before it was 45 of 6080 units in 448 matches.
- These 896 matches, with and without skeletons, in all setups, ended, the longest after 4:58.

## M9.2, step 1: skeletons that only stand there (2026-12-22)
- Finding 5 of [review.md](review.md): a unit is a player or a helper, and one table says what counts. Helpers wait in a reserve from the start.
- The user decided that skeletons fight on after the death of their player, 10 s without any player in the team, and that they are solid.
  A player pushes the own ones aside at half speed, because nobody of the team could kill them.
- 150 matches without skeletons in all setups are identical to before. 310 bot matches with them all ended, the longest after 4:05 (3 v 3). They take about
  half a minute longer, partly because bots still hide from skeletons: step 4.
- Solid skeletons would jerk online: 18 to 21% of the snapshots would correct the own unit visibly. If the page also moves the pushed ones, 0.2 to 1%. The numbers are in [m9-plan.md](m9-plan.md).
- The first visit downloads about 0.3 MB more, the skeleton.

## Review, step 2: a smaller download (2026-12-22)
- Findings 3 and 10 of [review.md](review.md). The first visit downloads 2.83 MB instead of 8.45, the next ones almost nothing.
- Only the 19 clips that the manifest names are in `public/assets`, in one file. Skeletons and the effect pictures are loaded only for `?assets`.
- Browsers keep the files for a year, a "not found" too: a second try asks for a fresh address. A build puts a hash of the content into the name of each folder of `public/assets`, so nobody keeps an old file.

## Review, step 1: hidden pages, failed files, lost matches (2026-12-22)
- Findings 1, 2, 7 and 8 of [review.md](review.md). Before, friends waited 64 to 123 s for a locked phone, now 15 s. The host role lasts 60 s, because sending the
  link to a friend often takes longer than 15 s.
- One file that failed left the game at "37/38" for ever. Now it is tried three times, and then there is a message and a button.
- A match that a restart or an error ends says so in the room. An error no longer freezes the room.
- `PROTOCOL` stays 10: old servers ignore the new message, old pages the new field.

## M9.1: Barbarian and Healer (2026-12-20)
- L4k3met0: two axes, and a frenzy with two levels that follows his HP while it lasts. Judini: balls of light, and a circle that heals her team and
  hurts enemies, green with a plus for the own team and red with a cross for enemies.
- Circles of one team do not add up, and bots with a Healer use them less after 2 minutes. Before that 12 of 40 matches of six Healers were
  not over after 30 minutes. Now the longest of 200 matches with Healers only took 15 minutes, half of those of 3 v 3 about 5.
- 1,050 bot matches with random champions in all setups ended, the longest after 5:49 (3 v 3). Among bots Gregor wins most and L4k3met0 little
  in free-for-alls. That says little about people: the user tunes.
- Bots may change plans 7 times in 10 s in the test, instead of 6: one HikkenDJ in 480 does.
- `PROTOCOL` is 10: old pages do not know the two.

## Boxes count hits (2026-12-19)
- Boxes and barrels have no HP any more. 3 hits break them, the same for every champion, the special and the damage buff. Before, Gregor
  needed 2 and HikkenDJ 3.
- `PROTOCOL` is 9: an old page would show every box as cracked.
- 1,050 bot matches in all setups ended, the longest after 5:47 (3 v 3).

## Names, and meteors that stay the same (2026-12-19)
- Meteors always do 60 damage. Only their pace still grows.
- Players read "Gregor" for the Tank and "HikkenDJ" for the Archer. The code and the log of the server say `tank` and `archer`.
- Every unit in sight has its name above the HP bar. Bots get one from `src/data/botNames.ts`, never one twice. The server picks them, so
  a room sees the same ones. Names lie behind the bars: in a crowd the HP stays readable.
- `PROTOCOL` stays 8: old pages ignore the names.

## M8.1 after the third test (2026-12-19)
- Meteors get worse from 60 to 120 s. 6 boxes and 3 barrels, each with its own timer. Barrels break rocks and bushes.
- One settings button instead of three; the fps line only with debug numbers.
- Bots play as a team. It changes how they act, not how strong they are: 71% in 2 v 2 and 75% in 3 v 3 against the bots without plans, as before.
- 6,600 bot matches all ended, the longest after 6:14 (3 v 3). Bots get braver from 60 to 180 s now, or it would be longer.

## M8.1 after the second test (2026-12-19)
- The faces of dead mates have a fixed place below the fps line. Meteors get more frequent and harder from 2 to 4 minutes. Buffs last 10 s.
- Bots never stand around, hunt, and do different things when they are in trouble. Each is a little different.
- Running well made 3 v 3 matches endless, because mates always came back in time. Bots that get braver after 90 s solved it.
- 6,600 bot matches all ended, the longest after 3:48. The new ones win 58% of the duels against the old ones, 69% in 2 v 2 and 75% in 3 v 3.

## M8.1 after the first test (2026-12-19)
- Boxes and barrels show how broken they are, buffs are icons that empty beside the HP bar. Boxes are always there, bushes always
  hide. Barrels wait 0.25 s, the respawn circle 1 s. Meteors from 60 s, every 8 to 12 s.
- Bots have plans: they leave a fight once when low, hide while outnumbered, help mates, and Tanks go past cover to a shooter.
  One value goes back to the old ones, checked on 100 matches that came out identical.
- 4,400 bot matches all ended, the longest after 5:49 (3 v 3). Against the old bots the new ones win half of the duels and 54% in teams.

## M8.1: boxes and meteors (2026-12-19)
- Rocks and bushes can break, on every page at once. Their shadows are shapes of their own now, so nothing is painted again
  during a match.
- Boxes: heal, speed or damage inside, or a red barrel that explodes. Meteors: one now and then at a random place, as an
  experiment in its own files. Each has a switch in the lobby.
- The user changed the plan: no growing waves, nothing aimed at players who hide. The 90 s bush rule stays, as a value.
- Bots are normal, cautious or ambushers, leave circles on the floor and use boxes.
- Found by playing 4,200 bot matches: two bots that waited for each other for ever. Once two Archers with an explosive box between
  them, once two bots that turned back to a box each time they lost sight of each other.

## M7.7: the circle saves the team, team mates at the edge (2026-12-19)
The user's test of M7.6 on the PC went well. iPhone, iPad and several devices at once are still to come.

- **Respawn circle:** once it shows, that unit comes back whatever happens, and its team is not out before. If the last mate
  falls meanwhile, the one who comes back can save the team.
- **Countdown:** one line at the top, "Respawn in 5". The hint about team mates is gone, and other messages wait meanwhile.
- **Team mates off the screen:** a small face at the edge, in their direction, with their HP. The dead are grey with their
  countdown, until their circle is in sight. The faces move aside for sticks, buttons and texts (`edgeSpot.ts`).
- Who comes back into a match gets how long everyone has been dead, so `PROTOCOL` is 6.

- **An older bug, found on the way:** after a page was asleep, such as on a locked phone, the next online match could stand
  still on it for as long as it had slept. The wait counted as a ping. Such pings are ignored now, and a client that is far
  ahead of the server goes back to its time.

Tried in the browser at phone size in a match of 3 v 3 against bots, and online with the fake player.

## M7.6: avatars, hidden picks, random, respawn mark (2026-12-18)
From the user's test of M7.5 on the PC. Phone, iPad and the ghost match tests of M7.5 are still to come.

- **Bug:** letters that are game keys could not be typed in the name. All game keys now go through `onGameKey`, which
  leaves them alone while a text field has focus.
- **Home:** the numbers of a champion are a table, from the same data as before. "Random" is a third card.
- **Lobby:** every place shows a face. A tap on the own one opens the champions, and the host can do the same for bots.
  The name is only changed at home.
- **Hidden picks:** what a person of another team picked shows as "?" and is not in the messages of the server until the
  match starts. Who changes teams sees the picks of the new team and no longer those of the old one.
- **Random** for people and bots is decided by the seed of the match as it starts. For a person it is any champion, for a
  bot one that its team lacks. It stays "Random" for the next match.
- **Death:** a big number counts down to the respawn. The camera stays at the body for 0.8 s (it was 2.2 s), then is at the
  team mate in 0.3 s, and goes back as fast.
- **Respawn mark:** 2 s before, a glowing circle in the team's colour shows everyone where someone comes back. The place is
  chosen then and does not move, also when the team mate walks away or falls while another one lives. If the whole team
  falls, the mark goes. The unit pops up in a pillar of light, and a bush there does not hide it for the first second.
- `PROTOCOL` is 5: pages from before have to reload, rooms and the saved lobby setup start anew.

Tried in the browser at phone size against a server on this PC with two fake players; the death and the mark in a match
against bots.

## M7.5: live champions, whole teams, no ghost rooms (2026-12-18)
From the user's test of M7.4.

- **Home screen:** the champions stand there as small live models that turn slowly. A tap picks one, with its numbers
  below. The name is a field in place. The champion page and the name page are gone, also from the lobby, where the same
  models are smaller. The game's own renderer draws them into windows of the page at 30 pictures per second, and no
  longer draws the arena behind the menus.
- **Teams of 2 and 3** are always full and equal: bots fill the places without a person. "+" adds a team, "×" takes out a
  team of bots. A team with people in it has no "×", and two teams always stay. Free-for-all is as before, per place.
- **Stale matches.** What was wrong:
  - A page sends inputs all the time, also when nobody touches it, and so does a fake player. So the rule of 60 s
    without input hardly ever counted. Now only what a person does counts: moving, attacking, aiming elsewhere.
  - When the server ended such a match it did not say so. The page thought the line was dead, reconnected, and
    landed in the same room. Now it goes to the lobby and says why. Matches against bots follow the same rule.
  - The open line of a sleeping phone kept its room alive for hours, and after a sleep the server forgot when it last
    heard from anyone. Now a room expires 10 minutes after the last sign of life of a person, fake players or not.
  - The page tries for 30 s, then goes to the menu. It does not try while nobody looks at it.
  - Who comes back to their own room after it expired gets a new one with a new code at once.
- `PROTOCOL` is 4: pages from before have to reload.
- Decisions about direction and way of working are in [roadmap.md](roadmap.md).

Tried in the browser against a server on this PC: idle end alone and with a fake player, a server that goes away in
a match and in a match against bots, an expired room. The 10 minutes are only tested with a clock turned by hand.


## M7.4: home screen, ready check, team respawn (2026-12-18)
The user's test of M7.3 worked: phone and PC in one team against bots. 8 players on the PC: 60 fps, 171k triangles.

- **Home screen:** name and champion, both asked once and big on the screen, then Play or "Join with code".
- **Play always makes a room.** Alone in it the match runs on the device and starts at once. "Back to your game"
  is offered after closing the tab in that case too; it leads to the room, not into the offline match. If the
  server does not answer, the lobby works without a room.
- **Lobby:** teams are boxes, "+" adds a bot or a team, "×" takes a bot out. "Fill with bots" is gone. A friend takes
  an empty place, then that of a bot, then a new team.
- **Ready check** instead of the host's Start: 3 s after everyone is ready. It stops when someone is not, or comes in, and
  starts again when the teams change. Nobody waits for a lost line.
- **Invite:** "Copy link" on a computer, the share sheet on a phone.
- **Damage numbers** show the whole hit.
- **Team respawn** after 10 s beside a living team mate. A team is out when all of it is dead at once.
- **Spawn shield** of 3 s, gold, at the start and after a respawn. It also stops stuns and slows. Attacking ends it. Bots
  wait until the shield of an enemy is over.
- `PROTOCOL` is 3: pages from before have to reload.

Bot duels are as before: Archer wins 24%, typical duel 14 s.

## M7.3: lobby for 2 to 8, rejoining, reconnecting (2026-12-18)
After the first real test with a friend (PC against PC): smooth, but leaving a match broke the room,
and the friend's Archer jumped a little now and then.

- **Rooms rebuilt.** A player is known by a secret key of their device and gets their place and unit back. A
  bot plays meanwhile. The host passes on, a refused start is answered, rooms are kept in storage and
  expire after 10 empty minutes. A test replays what went wrong with the friend.
- **Jumps fixed on both ends**: the server skipped a step every 3 s, the client had too little in reserve.
- **"Create game"** replaces the modes: places, team size, bots per place, "Fill with bots". It is the same screen
  offline and online. Against bots nothing touches the server.
- **Menu:** "Back to your friends" for 10 minutes after leaving, and "Last matches" with Copy.
- **Reconnecting** by itself: at once, then after 1, 2, 4, 8, 10 s. The page also notices silent dead lines,
  and stays in the room while a phone is held upright.
- **8 players**, measured on the live server: snapshots 67 ms apart, 71 at most, corrections up to 0.5 units.
  Drawing 8 units: up to 29 draw calls, 152k triangles, about 0.5 ms more JavaScript than 4. The fps on
  the phone is still to be measured.
- **fake-player** fills up to 7 places and never keeps the host role from a person.
- Server time per day: see the table in [m7-plan.md](m7-plan.md).

## M7.2: fake player and iPhone check (2026-12-18)

- `npm run fake-player CODE` joins a room from the PC over the real Cloudflare server, like a
  phone, and plays with the game's own bot. The bot now takes a `BotView` (map, units, walls,
  paths), so it runs on the online client's copy of the world too. Tried on Cloudflare: a tab
  hosted room FAKE, the fake Archer joined, won the match in 30 s (ping 95 ms, corrections at
  most 0.07) and the rematch.
- iPhone and iPad Safari, checked in the code and in the Browser pane with fullscreen switched
  off; no real Apple device here. iPhone: the prompt gives the Home Screen tip and "Play here";
  the room screens fit at 667 x 320. Fixed: text fields could refuse typing on iOS (the page
  turns selection off), autocorrect on the name and code, and Safari's own sign of the Home
  Screen app (`navigator.standalone`). The build needs iOS 16.4 or newer.

## M7.2: rooms on Cloudflare (2026-12-18)

Rooms with codes, a share link, champion and team pick, bots in the free places, host and
rematch. `src/net/room.ts` holds all of it and runs in the page and in a Cloudflare Durable
Object (`server/worker.ts`, a thin adapter). Tried with two browser tabs on `wrangler dev`
and on Cloudflare itself: join, picks, 2 v 2 together, result, rematch from the room screen,
lost line and back. Details in `docs/m7-plan.md`.

Found on the way:
- `src/assets/manifest.ts` read Vite's `import.meta.env`, which does not exist on the server
  and would have crashed it at start. Now optional.
- A WebSocket to a server that hangs stays "connecting" forever. Now 8 s, then a new try.
- A match that nobody plays never ended, and kept the room awake: 60 s without input ends it.
- On Windows, stopping `wrangler dev` leaves `workerd.exe` running, and the next one then fights
  for the port. At first that looked like a bug in the room.

## M7.2 step 1: the message-counting test (2026-12-18)

The user agreed to Cloudflare, with `wrangler` as a development dependency. Inputs now go 2 per
message, 15 messages per second, a tap at once, and the ping inside: others are drawn 13 to 29 ms
later, corrections unchanged. `server/worker.ts` is for now only a counter, to learn whether the
free 100,000 requests a day count each WebSocket message or 20 of them as one. It ran locally;
the real test needs the user's `npx wrangler login` and `npm run deploy:server` first.

**Result:** deployed to Cloudflare, 120,000 messages in 22 minutes, all counted, none refused:
the free limit counts 20 messages as one. M7.2 stays on Cloudflare. The 30 Hz timer there ticks
every 33 ms. The workers.dev subdomain came out as `christmas-brawl` instead of the user's
`vihuse`: wrangler did not read the answer from a pipe. It can be changed in the dashboard.

npm held back the install scripts of `esbuild` and `workerd` (wrangler's own); `wrangler dev`,
`types` and the build work without them, so they stay unapproved.

## After the M7.1 phone test (2026-12-17)

The user's phone, OnePlus Nord 2: GO. `lag=100`: ping 115, 0 corrections, felt like offline.
`lag=200`: 1 correction of 1.12. Jitter and stalls: 3 corrections, at most 0.88, laggy but it
recovered. 85 to 89 fps throughout. Fixed after it:
- **Out of a bush**, a unit appears where it is and fades in over 0.2 s, instead of sliding there
  from where it was last seen. The fade drops pixels in a fine pattern (`DITHER` in `toon.ts`),
  so no material turns transparent and no shader is compiled during play.
- **Numbers of the whole match** on the result screen: fps average and lowest, slowest frame,
  ping, corrections, how late others are drawn. One Copy button copies them with the device.
  The fps line in a match stays closed until tapped; `?perf` no longer opens it.
- **Old builds:** the deployed CSS had the lower special button, so the phone probably showed an
  older page. The build now has a name (bottom left of the menu, and in every copy), and the page
  checks `version.json` every minute and when it comes back to the front. A newer build reloads
  the page, but only in the menus.
- **Hosting changed:** no credit card, so no Fly.io. M7.2 is planned on Cloudflare Durable Objects
  (free plan), with a first test of how its free limit counts WebSocket messages. Render free is
  plan B. Details in `docs/m7-plan.md`; it waits for the user's OK.
- Found on the way: after a pause, such as the fullscreen prompt at the start, all snapshots
  that came meanwhile arrived at once. The clock took them for a slow line and drew the others
  4 s late for 2 s. Now only the newest snapshot of each frame counts.

## M7.1: online in the page, with prediction (2026-12-17)

Phone with the cartoon look (OnePlus Nord 2, fullscreen 800 x 360): 90 fps on high, at least 86,
slowest frame 12 ms, 26 draw calls, 106k triangles. That is the screen's maximum, so low was not
needed. The user agreed to the M7 plan (Fly.io in Paris, plain `ws`, bushes stop hiding after
90 s, multiplayer only on `main`) and merged its steps into three.

New, all in `src/net` and without a server yet:
- A Room runs the match and sends each player 15 snapshots per second, without what their team
  cannot see. `?net=local` runs it in the page; `?lag=100&jitter=40&stall=2` makes the line bad
  in the way WebSockets are: late, never out of order.
- The own unit is predicted and corrected, the others are drawn 100 ms late. Details and the
  measurements are in `docs/m7-plan.md`.
- The `?perf` panel shows ping, how far behind the others are drawn, and the corrections.
- Bushes stop hiding anyone after 90 s, also offline, with a message on the screen.

Found on the way: the first inputs of a match came too late, because the client counted from step
1 while the server was already a few steps in. Now it starts at the present step, and nothing
needs correcting at the start.

Online JavaScript per frame on this computer: 0.6 ms in a free-for-all, against 0.4 offline.
