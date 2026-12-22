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
- [ ] In the match, small at the top: my K/D/A, and how many players (free-for-all) or teams are left. No deaths in a free-for-all.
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
- [ ] Bot matches in all setups, and a full online test with 6 players: all 6 champions, 3 v 3, 2 v 2 v 2 and a free-for-all, with someone leaving and
  coming back. Only bugs are fixed, nothing new.
- [ ] The public site and the room server fit together.
- [ ] Then stop. The way back to the last good version, page and server, is written down.
