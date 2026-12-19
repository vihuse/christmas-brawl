# Progress

One entry per milestone, newest first. How things work now is in `CLAUDE.md`.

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

## Phone and PC playtest after M6 (2026-12-16)

- Touch: the special button is further left and a bit higher, with about 54 px of free space to
  the attack stick on a 915 x 412 screen (it was about 12). The attack stick is 22 px further
  from the right edge.
- After a second look the special button went 27 px lower and 15 px further left, with the same gap.
- An uncharged special does nothing: no aim, no capture. On touch its area is then part of the
  attack stick; E and the right button are ignored. Pressing before it is charged and holding
  does not count either. The icon is dim until charged, then glows, pulses and sends out a ring.
- Mouse only, melee only: a click swings at a visible enemy within range + 1 and 45 degrees of
  the click (`meleeAssist` in `src/sim/targeting.ts`). Enemies hidden in a bush or behind a rock
  are ignored, so it gives nothing away.
- Tank basic range 2.6 to 3.0.

Balance, 1000 duels per row. Only the range is in the game, the rest was only tried on top of it:

| Change | Archer wins | Typical duel |
|---|---|---|
| before (range 2.6) | 41% | 15 s |
| **range 3.0** | **25%** | **15 s** |
| + Archer reload 1.0 s (suggested) | 45% | 14 s |
| + Tank HP 265 | 50% | 14 s |
| + Tank HP 275 | 36% | 14 s |
| + Tank pause between swings 0.45 s | 35% | 15 s |
| + Tank speed 5.1 | 31% | 15 s |
| + Tank damage 26 | 28% | 15 s |
| + Archer HP 190 | 28% | 15 s |

The user leaves the balance as it is and will tune it with real players.

Still open: the phone's fps on high and low, and whether the new layout feels right.

## After M6: Netlify, public repo, Archer HP (2026-12-16)

- Netlify builds from Git: `release` is production (https://capable-cocada.netlify.app), `main`
  is a free branch deploy for testing (https://main--capable-cocada.netlify.app). `release` only
  moves when the user says "release"; it is at `ccafc77`, with the Archer at 140 HP.
- Netlify blocked `main` at first: its plan does not build private repos for commits by
  unrecognised authors. The repo is public now. A scan of the whole history before that
  found no secrets.
- Archer HP 140 to 160 (`627392d`). 1000 duels: Archer wins 41%, typical duel just under 15 s.
- Rules as they are now: the Tank's special is immunity to damage for 1.5 s, no speed. Healing
  starts after 4 s; attacking (hit or miss, special included) or taking damage resets it.

Open, in this order:
1. Phone test of `main` on the OnePlus Nord 2: "Copy stats" on high (about 90 fps wanted) and on
   low (60), the fullscreen prompt, "Add to Home screen", and the new touch layout.
2. Fixes from that test, then "release" if the user says so.
3. M7, multiplayer, after `docs/roadmap.md`. Not before the user's OK.

## M6 part 2: cartoon look, hit feedback, public build (2026-12-14, `f7ea0ec`)

**Phone result of part 1** (OnePlus Nord 2, full battery, 90 Hz screen): 89 fps, at least 87,
slowest frame 16.9 ms, JS 2.6 ms, 20 draw calls, 83k triangles, quality high.

Fixes first:
- Enemy bolts flew sideways: the skeletons' arrow model points down its y axis, the crossbow
  bolt along z. Every bolt now uses the crossbow bolt, and a test checks model and turn.
- Touch: the attack stick is in the corner, the special a smaller button up and to its left.
  Both are smaller, follow the screen height and fade while idle. The camera keeps the player
  above the centre of the screen and away from the side edges.
- A phone in a browser asks "Tap to play fullscreen" first. The web app manifest makes
  "Add to Home screen" open the game fullscreen and in landscape.
- The special charges itself a little (`specialHitCharge`): Archer 0.5 basic hits per enemy,
  Tank 0. In a duel this changes nothing: half a hit still leaves 4 basic hits to land.
- The Tank's special is immunity for 1.5 s, without the speed. Statuses still work on it.
- The big numbers of the fps line close in the menus.

Balance, 1000 duels per row. The Archer had 140 HP here; since 2026-12-16 it has the 160 that
was suggested, and no other row is in the game:

| Change | Archer wins | Typical duel |
|---|---|---|
| none | 26% | 14 s |
| Archer special does not charge itself | 26% | 14 s |
| Tank shield 70% for 3 s | 34% | 14 s |
| Archer HP 160 (suggested) | 41% | 15 s |
| Archer reload 1.0 s | 43% | 13 s |
| Archer reload 0.95 s | 52% | 13 s |
| Tank HP 265 | 43% | 12 s |
| Tank damage 26 | 41% | 15 s |

Archer HP counts in steps: 130, 140 and 150 all die to 5 hits of 30, 160 needs a sixth.

Look and feedback:
- Units and rocks have light in three steps and a dark outline, a bigger copy drawn inside out.
- Hits flash white, show the damage ("Blocked" if a shield took it all), and a Stun Arrow
  stops the picture for 50 ms. A death leaves a cloud of dust.
- Low quality has no outlines.

The same free-for-all as in part 1, on the same computer at phone size. The camera is a bit
different now, so the counts are close but not exactly comparable:

| | Part 1 | Now, high | Now, low |
|---|---|---|---|
| Draw calls, average / most | 14 / 19 | 17 / 22 | 14 / 18 |
| Triangles, average / most | 73k / 88k | 91k / 107k | 71k / 80k |
| JS per frame, middle / slowest 5% | 0.3 / 0.5 ms | 0.3 / 0.5 ms | 0.2 / 0.4 ms |
| Waiting for the GPU, middle | 0.8 ms | 0.6 to 1.0 ms | 0.4 ms |

**Still to measure: the frame rate on the phone.** See the entry above.

## M6 part 1: performance first (2026-12-14, `1cc2244`)

Feedback round before it:
- Archer reload 1.1 s. The Tank has ammo too: 3 swings, 0.35 s apart, 0.8 s reload each.
  Its special blocks 45% for 3 s and gives +30% speed for the first 1.5 s.
- Healing starts after 4 s without attacking (hit or miss, special included) and without
  taking damage. Damage that lands later, such as poison on an enemy, no longer matters.
- Balance, 1000 duels per row. Not applied, only tried:

| Change | Archer wins | Typical duel |
|---|---|---|
| none | 36% | 13 s |
| Archer HP 160 | 44% | 14 s |
| Archer reload 1.05 s | 42% | 13 s |
| Tank HP 265 | 44% | 12 s |

Performance of the free-for-all. The same match (fixed seed, 720 frames at 60 per second)
before and after, 760 x 342 at pixel ratio 1.75, on a computer with an RTX 3060 Ti:

| | Before | After |
|---|---|---|
| Frame rate | not measured | 60 fps (screen limit) |
| Draw calls, average / most | 65 / 82 | 14 / 19 |
| Triangles, average / most | 130k / 142k | 73k / 88k |
| JS per frame, middle / slowest 5% | 0.6 / 0.8 ms | 0.3 / 0.5 ms |
| Waiting for the GPU, middle / slowest 5% | 0.9 / 1.1 ms | 0.8 / 2.2 ms |
| Garbage per sim step | 87 KB | 15 KB |

The frames were stepped by hand, so there is no frame rate from before; the one after is from
a normal run at 1280 x 640. This computer is far too fast to say anything about a phone; the
counts matter more here. GPU time did not clearly improve on it.

What did it:
- Body parts and weapons of a character are one mesh: 1 draw call instead of about 10.
- Only units are in the shadow map. The shadows of walls, rocks and bushes are painted on
  the ground once while loading.
- Bushes are drawn once instead of three times, twice while someone is see-through in one.
- No undersides, no unused texture coordinates, shared vertices and ring materials.
- Collisions and path search no longer create objects. Same results, checked with the same
  1000 duels. Some garbage is left, from the bots and from three.js animation.

New: the fps line in the corner of every build, with the full numbers, "Copy stats" and the
quality setting behind a tap. Low quality has fewer pixels (ratio 1.25 instead of 1.75 on
phones, about half) and a smaller shadow map. On auto, a phone goes to low after 3 s below 50 fps.

## Balance and feedback round 2 (2026-12-14, `76ec2e2`)

- Tank HP 290. The rest of balance pass 1 stays.
- The special charges per hit, not per damage: `chargeHits`, Archer 4 and Tank 3. Every
  enemy a basic attack hits counts as one, with or without a shield. Poison ticks do not count.
- Any damage taken in a bush, poison included, shows the unit for 1 s, like attacking does.
- The UI says "Special" everywhere. The names are now "Stun Arrow" and "Shield"; older
  entries and some code say Heavy Arrow and Bulwark.
- Champion cards show numbers only, written from `champions.ts` by `src/ui/championCard.ts`.

`npm run balance` with these values: the Archer wins 61%, typical duel 14 s. With the old
charge rule, 290 HP gave 48%. Shields no longer slow down the Archer's charge, which gives
that back. Tried with 1000 duels per row, not applied:

| Change | Archer wins | Typical duel |
|---|---|---|
| none | 63% | 14 s |
| Archer recharge 1.1 s | 45% | 14 s |
| Stun Arrow damage 30 | 52% | 15 s |
| Archer special after 5 hits | 39% | 14 s |
| Tank special after 2 hits | 39% | 14 s |

## Balance pass 1 (2026-12-14, `2eb2c97`)

The M5.5 playtest felt too fast, with a Tank that was too strong.
- Archer: speed 5, 22 damage, a shot back every 1 s, bolt speed 18.
- Tank: speed 5.3, 260 HP, 30 damage, one swing per 0.8 s.
- Both skills still need 4 and 3 hits, so a full charge is now 88 and 90 damage.
- Bulwark also gives 35% more move speed for its 3 s. A self skill now has a list of
  statuses. The new status `haste` speeds up running only; `frenzy` speeds up attacks too.
- The Tank bot also uses Bulwark to close in on a target within 8 units.
- Damage over time knows who caused it: that unit counts as fighting, gets the charge if
  a basic attack caused it, and is named in the `death` event (`by`).
- `npm run balance` plays 200 bot duels. `npm run balance tank.hp=290` also tries that one
  change, without touching `champions.ts`.

Result with these values: the Archer wins 61%, typical duel 12 s. The target is 40 to 55%
and 15 to 25 s. Tried with 1000 duels per row, not applied:

| Change | Archer wins | Typical duel |
|---|---|---|
| none | 61% | 12 s |
| Tank HP 290 | 49% | 13 s |
| Archer recharge 1.1 s | 46% | 13 s |
| Tank HP 330 and Archer HP 160 | 43% | 15 s |

No single change reached both targets. The first hit lands after about 5 s.

## M5.5: super charge, healing and calmer bots (2026-12-14, `478b76d`)

From the M5 playtest:
- Bots no longer shake at rocks. They used to change direction up to 31 times per second.
  Now they keep a direction for 0.3 s, turn smoothly, look for a path 5 times per second
  and keep the side they chose to dodge to. Left-right changes went from about 3 to 0.4
  per second. Tests check a rock corner and whole matches.
- A skill icon in the bottom right on computers and phones. On touch it is the face of the
  skill stick. It fills up, then glows and pulses with "READY".
- The 2 v 2 mode is now `teams2v2`. `?mode=duos` still works, but the name is reserved.

New rules:
- Super charge replaces skill cooldowns. Damage dealt with basic attacks fills it (Archer 4
  hits, Tank 3), the skill empties it and death resets it. A hit on a shield charges less.
- After 4 s without taking or dealing damage, units heal 8% of their HP per second, with
  green plus signs. Values are in `src/data/rules.ts`.
- Archer 140 HP and speed 5.6, Tank 308 HP and speed 6.2. Every stat is explained at the
  top of `champions.ts`.

Known, for the hand tuning: between bots, the Tank now wins 99% of 200 duels against the
Archer, and they last about 11 s. With the old speeds (6 and 4.6) and the new HP the Archer
won 40%, in 18 s. Catching the Archer matters much more than HP.

## M5: bots, teams and the full match flow (2026-12-14, `e7e3f97`)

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
