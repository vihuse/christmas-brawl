# Plan for the release (2026-12-22)

On 2026-12-23 the user plays this with 5 friends: 6 people on phones. **Stability comes before features.** Written by the user. Built in this order, one
commit per point, a deploy to `main` after each step. `release` is not touched until the user says so.

## Step 1. MissingNo online
- [x] Step 2 of [M9.2](m9-plan.md), for everybody, also with Random. Finding 9 is skipped: the code for reconnecting is not moved or rewritten.
- [x] Skeletons have no time limit: they fight until killed, and only then is their team out. `LAST_STAND` and the text "Last chance" are gone.
- [x] Tested: several MissingNos, reloading, leaving and coming back, slow lines.

## Step 2. Scores and end screen
- [x] Kills, deaths, assists, damage and healing are counted in the simulation, the same offline and online.
  - Kill: the last player who hurt the victim in the last 10 s, also if a meteor or barrel finishes it.
  - Assist: others of the killer's team who hurt it in that time; in a free-for-all, every other player who did.
  - Skeletons count for their owner. Killing one is no kill.
- [x] In the match, small at the top: my K/D/A, and how many players (free-for-all) or teams are left. No deaths in a free-for-all.
- [x] End screen: big "Victory!", "2nd place" and so on, with my champion and my mates. Below, a table by place: face, name, kills, deaths, assists,
  damage, healing. My row marked, a star for the best. It fits 8 players on a 20:9 phone. fps numbers only with debug on. Pictures for the user.

## Step 3. New champion, key `trapper`, shown as "Trapper" until the user gives a name
- [x] Look: hooded Rogue in black, no cape, two daggers. The Shadow idea gets another look later.
- [x] 150 HP, speed 5.6. Basic: fast stabs, 16 damage, range 2.4.
- [x] Special: puts a trap at his feet, armed after 1 s. The first enemy who steps on it is poisoned (15 damage per second for 4 s) and 40% slower for
  2 s. It stays until used, at most 4, a fifth replaces the oldest. Charged by 4 hits. Poison charges nothing.
- [x] His team always sees his traps. Enemies see one only faintly within 2.5 units, and the server does not send them the others. Skeletons set them
  off, meteors and barrels destroy them. Bots only know what a player can see.
- [x] All values as data. He works everywhere the others do. The slow feels smooth online.

If something here gets risky, the Trapper is left out.

## Step 4. Before the release
- [x] Bot matches in all setups, and a full online test with 6 players: all 6 champions, 3 v 3, 2 v 2 v 2 and a free-for-all, with someone leaving and
  coming back. Only bugs are fixed, nothing new.
- [x] The public site and the room server fit together.
- [x] Then stop. The way back to the last good version, page and server, is written down.

## Step 5. Changes after the first test
- [x] The Trapper is "Jatems", speed 6.1. No deaths in the end table of a free-for-all.
- [x] Traps: enemies see one only in the first second, while it is put, and in a bush only from near. Then it is invisible, and the server does not send it. It explodes: 20 damage, then poison
  10 per second for 4 s and the slow, for every enemy within 2.5. It is gone after 30 s (60 s since step 6).
- [x] Feedback: a green explosion of the right size, a trap over everyone it caught, poison and slow easy to see, "Trap hit!" with the names for Jatems.
- [x] "Watch" for who is out, without anyone in a bush and without traps. The table comes by itself at the end.
- [x] Bot matches and the online test with 6 players again, also with watchers who leave and come back.

## Step 6. The last round
- [x] Traps are aimed like Judini's circle: a tap puts one at his feet, a drag up to 4 away, an X cancels. Never into a rock or wall. One takes 1 s to be put, which everyone who sees the place can see.
- [x] Shielded units set a trap off too, but only those without a shield are hurt. The trap itself bites, no more icon over the victims. Bots aim them simply.
- [x] Who is out stays in the match: the camera goes to the killer or the nearest player, "Results" opens the table. At the end everyone sees the last kill for 2 s, then the table comes.
- [x] Bot matches and the online test with 6 players again. Page and server are on `main`.
- [x] Last values from the user, 2026-12-23: Gregor has 270 HP instead of 290 and does 22 damage instead of 30, traps last 60 s instead of 30 and charge with 3 hits instead of 4.
- [x] Asked for on 2026-12-23: a list of the last kills at the top right, and trap explosions in blue or red.
- [x] The last changes, 2026-12-23, only on the page: the server is not deployed again and `PROTOCOL` stays 17.
  - Phone: letting go in the middle of the stick cancels every special, the X is gone. For Judini and Jatems, by share of the radius: up to 0.25 cancels, to 0.4 on themselves, then the distance grows to the full range.
  - Computer: a right click cancels while E is held, a left click while the right button is held. A small line says so.
  - Star and order in a team by points. Replaced by the KDA the same day.
- [x] Asked for on 2026-12-23, for the evening. `PROTOCOL` 18, page and server are on `main`, the public site is not touched:
  - A match starts with 3, 2, 1, "Go Olys go!" and the camera from the middle of the map to the player. The count in the room is 1 s now.
  - Champions in both menus as a grid of two rows. In a room a tap looks at one, "Choose" takes it.
  - The lucky box, with a switch in the lobby.
  - Lines of the kill list stay 5 s. The star and the order in a team go by KDA, no more points.
- [x] Asked for on 2026-12-23: the respawn takes 5 s more from 1:00 of a match and 10 s more from 2:00, so 10, 15, 20 s in teams of 2 and 15, 20, 25 s in teams of 3. `PROTOCOL` 19.
- [x] Asked for on 2026-12-23, only on the page: the controls stand in the settings, "teams left" has its own box in the top middle with every note below it, who watches sees only their place, "Results" and "Leave",
  and the settings have "Leave to room", "Main menu" and "Results". Leaving asks once while the own team still fights.
- [x] Asked for on 2026-12-23. `PROTOCOL` 20, page and server are on `main`, the public site is not touched:
  - At the end the camera shows the last kill for 1 s, then glides to a winner, for everyone. The table comes 3 s after the end.
  - The count and "Go Olys go!" stand in the exact middle of the screen.
  - Which team starts in which corner is by chance in every match.
  - Golden rays at the feet and at the small face of a team mate whose special is ready. Enemies never see it.
- [x] Asked for on 2026-12-23, only on the page, `PROTOCOL` stays 20. To undo it, the page `956d63a` goes with the same server:
  - The end of a match no longer moves the camera, and the table comes after 2 s.
  - The golden rays are smaller, calmer and partly transparent, and the own champion has them too.
  - The table has no KDA and no healing any more, bigger text and whole names. The star and the order are worked out as before.
  - No more "Trap hit!".
- [x] Asked for on 2026-12-23, only on the page, `PROTOCOL` stays 20: how many are left stands as "3/4" at the top left, beside a smaller settings button, and the top middle is empty unless something happens.
  To undo it, the page `1d51e93` goes with the same server.
- [x] Bug fixed on 2026-12-23, only on the page, `PROTOCOL` stays 20: both touch sticks cancel easily, within 20 px of the middle of the circle or by holding for 0.4 s.
  To undo it, the page `1d2e17e` goes with the same server.
- From here on only bugs are fixed. It waits for "release".

## The safe version for tonight
Page `9457bde` with server `edf2d9b9-605e-49af-ae3a-7756e6b55a0c`, `PROTOCOL` 17. The user tested with it on 2026-12-23. To go back to it, first the server, then the page:
1. Server: `npx wrangler rollback edf2d9b9-605e-49af-ae3a-7756e6b55a0c`
2. The page on `main`: `git revert --no-edit 9457bde..HEAD`, then `git push origin main`. Everything after it is undone in new commits, so nothing is lost.
3. Only if `release` is newer than that: `git push --force origin 9457bde:release`

A page takes about a minute. Matches that run at that moment end, and everyone reloads the page once.

## The way back
Page and server have to be from the same row, or players read "There is a new version of the game" and cannot join. From the newest to the oldest:

| Version | Page (commit) | Server (version id) | `PROTOCOL` |
|---|---|---|---|
| End camera, random starts, rays for a mate's special | `bd6fa6e` or later | `0d34b406-7452-4f90-8ddb-a20c547b1cf4` | 20 |
| Longer respawns from 1:00 and 2:00 | `8e17d86` to `989f253` | `24eb50ec-cc45-4e58-ac82-0d2a53426981` | 19 |
| Count at the start, lucky box, champions as a grid, star by KDA | `f4fad19` or `119f11b` | `fc429c52-686d-4508-90f8-c62ef7cba3f9` | 18 |
| **The safe version**: cancelling in the middle, points for the star | `9457bde` | `edf2d9b9-605e-49af-ae3a-7756e6b55a0c` | 17 |
| List of kills, trap explosions in team colours | `82e380f` or `0d3b6c9` | `edf2d9b9-605e-49af-ae3a-7756e6b55a0c` | 17 |
| Gregor 270 HP, traps charge with 3 hits | `a6a7c16` or `89522f0` | `343edd61-74d9-4e89-9e6e-77cb1a813c52` | 17 |
| Gregor 22 damage, traps 60 s | `f8776a2` or `a0beb91` | `d0f99c2d-321f-40ef-b3f1-cfa7aa903baa` | 17 |
| Aimed traps, who is out stays in the match | `8f5ad50` or `c63815e` | `18f80684-47c6-432f-9bb3-7adab8daa125` | 17 |
| Jatems, new traps, Watch | `1be0efe` to `9c67fb5` | `cf808599-0432-48c0-8b8d-a0111d0f9c64` | 16 |
| With the first Trapper, no Watch | `4fab771` or `d2f9fc2` | `1338abdf-7523-434c-a123-4325ac81a222` | 15 |
| Scores and end screen, no Trapper | `6954866` | `46f2b209-da75-4026-a72d-3150dd15f126` | 14 |
| MissingNo online, no scores | `21ebfda` | `9036e505-9d61-4d7a-9cac-40fd21445daf` | 13 |
| Before the release work, the last good version | `21021a7` | `b6682847-a841-4584-9240-411c9c81d5f1` | 12 |

The public site before the release is `ccafc77`. It has no rooms, so it works with any server.

To go back, for example to the last good version, one after the other. The page takes about a minute:
1. Server: `npx wrangler rollback b6682847-a841-4584-9240-411c9c81d5f1`
2. Page: `git push --force origin 21021a7:release`. Only `release` moves, `main` keeps everything.

Matches that run at that moment end. Everyone reloads the page once. During the evening nobody deploys the server for anything else.
