# Review of the project (2026-12-22)

State reviewed: commit `d8588a9` (M9.1). No code was changed. Ten findings, the most valuable first.

How it was measured: temporary tests against the real `Room`, `World` and `OnlineMatch`, the real Worker running on the PC, and the
built page in the desktop browser with a slowed-down network. All of that is removed again.
**Nothing here was measured on an iPhone or iPad.** What only a phone can answer is listed at the end.

| # | Finding | Size | When |
|---|---|---|---|
| 1 | A locked phone in the room makes friends wait 1 to 2 minutes | small | **done** |
| 2 | One file that fails to load stops the game for good, without a message | small | **done** |
| 3 | 8.5 MB to download, 3.0 MB would do | medium | **done** |
| 4 | The page crashes on a unit that was not there at the start | medium | before the first skeleton |
| 5 | The rules take every unit for a player | medium | before the first skeleton |
| 6 | Bots fear skeletons as much as players | medium | with the first skeleton |
| 7 | One error on the server freezes a room for good | small | **done** |
| 8 | A server restart ends a match without a word | small | **done** |
| 9 | Reconnecting has no tests on the side of the page | medium | before the next online feature |
| 10 | Every visit asks the server again about all files | small | **done** |

## 1. A locked phone in the room makes friends wait 1 to 2 minutes
**Done on 2026-12-22**, with a change by the user: after 15 s hidden, a player no longer blocks the others, but keeps their place, and the host role for
60 s. If a match starts meanwhile, a bot plays for them until they are back. In a room the screen stays on, until nobody touches it for 5 minutes.

- **Problem:** in the room, the server only notices a sleeping phone by its missing sign of life. It looks once per minute, and waits for
  75 s of silence (`LOOK_EVERY` and `SILENT` in `src/net/room.ts`). Until then that player counts as there, so "everyone is ready" is never true.
- **Proof:** two players in a room, one locks the phone, the other presses Ready. The match started after **64, 83, 103 and 123 s**, depending
  on when the server last looked. If the host locks the phone, the friend becomes host after 120 s.
  This is for a line that stays open. If the phone closes the line, the server knows at once.
- **Fix:** the page tells the server when it is hidden and when it is back. After about 15 s hidden, the player counts as away. Also keep the screen
  on while someone waits in a room (Wake Lock; the code does not use it today).
- **Risk:** low. Players leave the page for a moment to send the link to a friend, so the 15 s must stay, or the host loses their place. It
  costs two messages and one wake-up, no timer that runs all the time.
- **Size:** small.

## 2. One file that fails to load stops the game for good, without a message
**Done on 2026-12-22.** Three tries per file, then a message with a "Try again" button. A model whose picture is missing counts as failed too.

- **Problem:** `loadAssets` needs all 38 files and asks for each one only once. The error message is shown, but the next file that arrives
  writes "Loading assets" over it.
- **Proof:** I let one request fail once, for `trace_01.png`, which the game never uses. The page stayed at **"Loading assets: 37/38"**, with no
  error and no button.
- **Fix:** try each file again two or three times. If it still fails, stop counting, and show the error with a "Try again" button.
- **Risk:** very low.
- **Size:** small.

## 3. 8.5 MB to download, 3.0 MB would do
**Done on 2026-12-22.** The first visit now downloads **2.83 MB** (measured as below: 3.9 s instead of 8.4 s). `npm run copy-clips` writes the 19 clips into one
file of 0.5 MB; all their tracks are identical to the originals. A test fails if a clip is named in the code but not copied.

- **Problem:** yes, models that the game does not use yet are loaded too.

  | What | Now | Needed |
  |---|---|---|
  | Animations: 81 clips, 19 named in the code | 4.25 MB | 0.58 MB |
  | Effect pictures: 14, none used (`vfx.ts` draws its own shapes) | 0.92 MB | 0 |
  | Skeleton Warrior and Rogue, only for the `?assets` page | 0.70 MB | 0 |
  | Three weapons of the skeletons | under 0.1 MB | 0 |

  The animation files also contain 6 models each that nobody sees. Netlify sends `.glb` files without compression.
- **Proof:** I built a copy with only the used clips and files, and played a match in it: it looks and works the same. Measured at 10 Mbit/s and
  80 ms delay, without cache:

  | | Requests | Download | Loaded after |
  |---|---|---|---|
  | Now | 66 | 8.45 MB | 8.4 s |
  | Trimmed | 41 | 3.02 MB | 4.2 s |

- **Fix:** a small script that writes the used clips into `public/assets`, run by hand like `inspect-assets`. Load skeletons and
  effect pictures only for `?assets`. No new library is needed: the script I tried has about 25 lines.
- **Risk:** low. A clip that is used but was not copied is found at once, because `validateManifest` stops the game while loading. The script
  must run again when a champion gets a new clip; a test can check that. `?assets` would show only the copied clips, unless it loads the full files.
- **Size:** medium.

## 4. The page crashes on a unit that was not there at the start
- **Problem:** `OnlineMatch` makes its list of units once, from the start message, and finds them by their place in that list. The server does the same with
  `defs` and `teams` in `room.ts`. A skeleton that appears later is in no list.
- **Proof:** I added one unit to a running match on the server. The page stopped with
  **"Cannot read properties of undefined (reading 'def')"**.
- **Fix:** a "unit appeared" event with id, kind, team and owner, as the map already has its `ArenaEvent`s. Find units by id. The start message must
  also list the extra units, or who reconnects crashes. The pictures of the units should be made while loading and reused: a new one
  during play stutters, as `unitView.ts` already says.
- **Risk:** medium. It touches prediction and what each team may see. `PROTOCOL` goes up, so server and page go out together.
- **Size:** medium.

## 5. The rules take every unit for a player
- **Problem:** `World` has one kind of unit. Whatever is in the list keeps a team alive, comes back, charges specials and needs a spawn place.
- **Proof:** one skeleton added to a match of 1 against 1:
  - The player is dead and only the skeleton lives: the team is **still "playing"**.
  - The player, who has no team mate, **comes back** beside the skeleton. In this mode a death should be final.
  - The dead skeleton **comes back by itself** too.
  - One hit on the skeleton gives **25% of a special**.
  - A fourth unit in a team, or a ninth team, stops with "The map has no spawn tile". A boss in a team of its own would need one.
- **Fix:** say what a unit is: a player or a helper, and who owns it. Then ask that in one place for each rule: who counts for the win, who
  respawns, who is a mate. Build it together with 4, with a test for each line above.
- **Risk:** medium, because it is the heart of the rules. All present tests must pass without changes. Whether a hit on a skeleton charges a special
  is a game decision, so it is yours.
- **Size:** medium.

## 6. Bots fear skeletons as much as players
- **Problem:** `botPlan.ts` counts every enemy as a full player, and `look` in `bot.ts` takes the nearest one as target.
- **Proof:** 60 matches of 2 against 2, with and without 3 weak skeletons (40 HP) that only walk beside one team and never attack. What the bots of the
  other team did:

  | | Fight | Hide | Retreat | Other |
  |---|---|---|---|---|
  | No skeletons | 72% | 12% | 12% | 4% |
  | 3 skeletons | 50% | **39%** | 5% | 6% |

  They hid three times as often from units that do nothing. That is the opposite of "aggressive is the base".
- **Fix:** give each kind of unit a weight for the counting (a player 1, a skeleton much less), and prefer players as targets. Skeletons themselves need
  only a very simple brain, not the class `Bot`.
- **Risk:** medium: bots are sensitive. With weight 1 for players, matches without skeletons must stay exactly the same, and a test can check that.
- **Size:** medium.

## 7. One error on the server freezes a room for good
**Done on 2026-12-22.** The error goes to the log, the match ends, everyone is back in the room with a note, and the next match can start.
The page already checked the line after 4 s without a snapshot (`OnlineClient.dead`). My test missed that, because the covered Browser pane draws too rarely.

- **Problem:** in `run()` in `server/worker.ts`, an error in one step ends the timer, but the room still believes that a match runs. Nothing steps it,
  ends it or lets it expire.
- **Proof:** I put one error into a step of a local copy of the Worker. No more snapshots came, the lines stayed open, and the page showed a still
  picture for 40 s without any message. After reloading, the page went **straight back into the frozen match**.
  Leaving it did not help: both players pressed Ready, the countdown began, and 8 s later there was still no new match. Only a new room helps.
- **How likely:** I found no such error today: 9,000 random actions in 150 rooms, with 222 server restarts between matches, gave none. But 4 and 5 are
  exactly the kind of work that brings such errors.
- **Fix:** catch the error, write it to the log, end the match, and send everyone to the room with a short note. In the page: if no snapshot
  comes for some seconds during a match, check the line.
- **Risk:** low. The error must stay visible in the log, or bugs would hide.
- **Size:** small.

## 8. A server restart ends a match without a word
**Done on 2026-12-22.** The page says "The server restarted. The match is lost."

- **Problem:** a match lives only in the memory of the server. Each `npm run deploy:server` ends all matches, and so does a restart by Cloudflare. The room itself
  survives. That is a good choice, but nobody tells the players.
- **Proof:** I restarted the local server while the page was in a match. The page reconnected by itself and showed the room, with **no text about
  what happened**. The code has such a note, but only for a match that ended because nobody played.
- **Fix:** if the page comes back from a match and the server no longer knows it, show "The server restarted. The match is lost."
- **Risk:** very low. Do not try to save running matches: too much work and too many writes for a match of 2 minutes.
- **Size:** small.

## 9. Reconnecting has no tests on the side of the page
- **Problem:** `game.ts` has 807 lines. Most of it only connects parts, which is its job. But about 150 lines are a small machine of their own:
  `connect`, `lost`, `stopTrying`, `wake`, `leaveRoom`, `forgetRoom`, `rememberRoom`. Sleeping phones and lost lines are decided there.
- **Proof:** no test imports `game.ts`, because it needs the page and three.js. It is also the file that changed most often: 21 of 66 commits. The
  server side of the same topic has many tests.
- **Fix:** move only this part into a class of its own, in `src/net`, that gets its timers and its line from outside, as `Room` does. Then 1, 7 and 8 can be
  tested without a phone.
- **Leave the others whole:** `room.ts` (642 lines) is long but has one job and good tests. `bot.ts` (653 lines) is already split where it helps
  (`botPlan`, `botEscape`). Splitting them would not make skeletons, clones or a boss easier.
- **Risk:** medium: feel does not change, but a mistake breaks reconnecting. Do it alone, without new features, and test on a phone.
- **Size:** medium.

## 10. Every visit asks the server again about all files
**Done on 2026-12-22.** A second visit makes 2 small requests instead of 66. Each folder of files has a hash of its content in its name, so a changed file
always has a new address, and the page itself is still asked for every time.

- **Problem:** the files are in the cache of the phone, but Netlify tells the browser to ask each time whether they are still good
  (`max-age=0, must-revalidate`, read from the test site).
- **Proof:** a second visit made **66 requests, 64 of them answered "not changed"**. With 80 ms delay that took 1.2 s for almost no data. On a slow
  mobile network it takes longer, and each request can fail as in 2.
- **Fix:** a `public/_headers` file that lets the browser keep `/assets/` for a long time, and names or folders that change when a file changes.
- **Risk:** low, but only with changing names. Without them, players would keep old files after an update.
- **Size:** small.

## Checked, and not a problem
- **Speed of the simulation with more units.** On this PC, one step of 8 players with all bots takes 0.10 ms, and 0.74 ms with 24 more units that all
  think like full bots. There are 33 ms for it. Do not optimise this now.
- **Network with more units.** A match of 8 sends 13 kB per second to each player. One more visible unit costs 44 bytes per snapshot, about 0.7 kB per second.
- **Drawing.** About 29 draw calls in a match of 8 at the start corner.
- **Losing the graphics context**, which phones do under pressure: the picture comes back by itself when the browser gives the context back.
- **Long messages.** The longest message to open a room has 256 characters, 272 with a "necromancer". The limit is 400.
- **Waking with an open line:** after 45 s, 945 old events are played in one frame. I did not see what that looks like on a phone. Look for a flash of
  effects when you unlock it; if you see one, dropping old events is a small fix.

## Good, and should stay
- **The simulation knows nothing of drawing or the page.** The same code runs in the page, on the server and in tests. It made most of this review possible.
- **One set of rules for online and offline** (`Match`, `lobby.ts`).
- **What a team cannot see never leaves the server.** Skeletons and clones must keep this. A clone must also not be told apart by its data.
- **`room.ts` has a clock that tests can turn.** Host changes and lost lines held in 150 random rooms.
- **`validateManifest`** stops at once when a clip or bone is missing.
- **Values as data, `ArenaEvent` as the only way to change the map, pooled effects, instanced rocks and bushes.**

## Only a phone can tell
- Battery and heat after 10 minutes, and the memory of the page in Safari.
- Whether iOS closes the line of a locked phone, and how fast (finding 1).
- Loading time on mobile data.

## Suggested order
1. Findings 1, 2, 7 and 8: small, and friends notice them. **Done.**
2. Findings 3 and 10 together. **Done.**
3. Finding 9.
4. Findings 4, 5 and 6 as the first step of the work on skeletons, not before.
