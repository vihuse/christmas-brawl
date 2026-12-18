# Roadmap: long-term vision

**None of this is to be built yet.** It is here so that today's code does not
get in its way. The current milestones are in `CLAUDE.md`.

## Next milestones
- **Online players list** (after M7.4). The name from the home screen; a small presence room on the server shows who
  is online, busy if in a match, and lets a player invite them into their room inside the game, besides links and codes.
  Watch the free plan: the presence room should sleep between changes, as the rooms do.
- **M8: Showdown loop**, for free-for-all and teams. A shrinking zone and breakable power-up boxes, starting
  with one kind: more HP and damage that stack. A bigger map for 6 to 8 players. Later more kinds
  of box: heal, traps, debuffs. The zone replaces the rule that bushes stop hiding after 90 s.
- **M9: new champions in one batch**, with tests and the balance sim. Which ones comes from the user's own ideas,
  see below; the table of champions is only a first list. Ask first.
- **M10: map editor in the menu** that writes the ASCII format, plus new maps and kinds of obstacle. The lobby
  already has a place for the choice of map.
- **Later:** match stats per player and champion, and a simple ranking.

## Direction: its own game (decided 2026-12-18)
- It should stop feeling like a Brawl Stars clone. New modes and champions come from the user's own ideas.
  **Ask before adding or designing any.**
- **Lobby switches** for fun rules, set by the host. First ideas: giant heads, ice floor.

## Way of working (decided 2026-12-18)
- Feel (controls, netcode, camera): small steps, each tested by the user.
- Content (champions, maps, boxes), once its system exists: big batches, with tests, the balance sim and one
  playtest by the user.
- The user mostly tests alone: phone and PC, `npm run fake-player`, "Last matches". The time of friends is for when it
  is polished.
- No release until the user says so, to save Netlify credits.

## To watch
- **Respawn of 10 s** in team modes: maybe too long in 2 v 2. The value stays in `src/data/rules.ts`.
- **Spawn shield** also blocks stuns and slows, and bots do not shoot at it. Decided: it stays so.

## The game
- Mobile-first, landscape, played with friends on phones.
- Built in M7.3: a lobby with room codes for 2 to 8 players, free-for-all or teams of 2 or 3.

## Match rules
- **Respawn in team modes.** Built in M7.4: after 10 s beside a living team mate, and the last team
  standing still wins. Maybe later another mode: first to N kills, or most kills when the time is up.
- **Shrinking zone in elimination modes.** Needed before real multiplayer, or players hide
  in bushes forever and matches never end. It deals damage over time and pushes everyone
  to the centre in about 60 to 90 s.
- **Power-up boxes.** Breakable boxes on the map that drop power-ups (more max HP, more
  damage, maybe speed), so players leave the bushes and take risks. Fits with rocks that break.
- **Free-for-all is winner-takes-all.** Later, against teaming up in it: a "truce breaker".
  Enemies who stay close for about 6 s without hurting each other get revealed, or the
  zone puts pressure on them.

## Bots
Personalities by role. Today they all rush straight in, which makes matches short and predictable.
Real players are much more careful: when the user played with a friend, both hid. So some bots should be cautious and
some should wait in bushes.
- Aggressive: rushes.
- Cautious: keeps away until it has the advantage.
- Kiter: keeps its maximum range.
- Ambusher: waits in bushes.
- Support: stays near a team mate.

## Champions
| Champion | Skill |
| --- | --- |
| Archer | Heavy arrow that stuns |
| Tank | Shield |
| Support | Root |
| Healer | Heal |
| Phantom | Summons minions |
| Mage | Sleep |
| Knight | Frenzy aura |
| Rogue | Traps and poison |

### Unused assets for future champions
All in `assets_raw`, checked against [assets.md](assets.md). Names are files of KayKit Adventurers unless said otherwise.
- **Barbarian:** `mug_full`, `mug_empty`, `axe_1handed`, `axe_2handed`, `shield_round_barbarian`.
- **Mage:** `staff`, `wand`, `spellbook_open`, `spellbook_closed`.
- **Ranger:** a real bow, `bow` and `bow_withString`, with `arrow_bow` and `quiver`.
- **Rogue:** `dagger`, one for each hand, and `smokebomb`.
- **For anyone:** `sword_2handed`, `axe_2handed`, and shields with spikes, `shield_spikes` and `shield_spikes_color`.
- **Mannequin:** `Mannequin_Medium`, with the clip `T-Pose`.
- **Four skeletons:** Mage, Minion, Rogue, Warrior.
- **Animation sets** `Rig_Medium_Special`, `Rig_Medium_Tools` and `Rig_Medium_Simulation`. All fit every character here.

## Online multiplayer
- An authoritative server over WebSockets. The plan is in [m7-plan.md](m7-plan.md).
- The client is static files on Netlify, already running. Only the server is missing.

## Match stats, to tune balance with real players
Later, recorded by the multiplayer server, because it sees every match and cannot be fooled by a client.
- Win rate per champion and per matchup (Archer against Tank, and so on), per mode.
- Damage dealt, specials used, match length.
- Keep matches with bots, or with a player who left, apart from the rest: they say little about balance.
- No names or other personal data, only champions and numbers.

Bot duels (`npm run balance`) stay useful to compare changes, but people play differently.

## Maps
- Rocks (`#`) break under some skills. Boundary walls (`X`) never do.
- A map editor in the browser that writes the ASCII format.

## Look and presentation
- Possible art upgrade to a more serious medieval-fantasy style.
- A website or landing page for the game.

## What this means for today's code
- `src/sim` takes Intents and a time step and updates the state. It never touches
  rendering, input devices or the DOM, so a server can run it. A test checks its imports.
- An `Intent` is plain data, so it can be sent over the network as it is.
- Auto-aim is resolved to a direction before it enters the Intent.
- Models are only named in `src/assets/manifest.ts`, so art can be swapped there.

- Teams are numbers and spawns belong to teams, so new modes are only data.
- The sim runs in fixed steps of 1/30 s and uses seeded random numbers: the same seed and
  Intents give the same match. The client interpolates between steps.
- `Match` takes any number of people in any team and fills the rest with bots.

### Known gaps to close before multiplayer
- The client runs the sim itself. Online it has to show states from a server, and hide
  the delay of its own movement.
- A server must not send the position of enemies that a team cannot see.
