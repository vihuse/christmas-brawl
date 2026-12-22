# Roadmap: long-term vision

**None of this is to be built yet.** It is here so that today's code does not
get in its way. The current milestones are in `CLAUDE.md`.

## Next milestones
**Target: about 2 minutes per match with real players.** A shrinking zone may take the place of the meteors, if they do not work out.

**Built**, the user tests and tunes it:
- **M8.1: boxes and meteors, bots with plans.** See [m8-plan.md](m8-plan.md).
- **M9.1: Barbarian and Healer.** See [m9-plan.md](m9-plan.md), also for the next.
- **M9.2 against bots: the Necromancer "MissingNo"** with skeletons that walk and fight, and bots that are not afraid of them (steps 1, 3, 4 and 5).
  In a room with friends nobody can play him yet.

**Then, in this order** (the user, 2026-12-22):
1. **Finding 9 of [review.md](review.md)**: tests for reconnecting. In its own session, once the user has tested locking the phone and coming back.
2. **M9.2 online** (step 2): the Necromancer with friends.
3. **M9.2, step 6**: bots that play him well.
4. **A list of friends online with an invite button**: the name from the home screen, busy if in a match, and an invitation into the room inside the game.
   Watch the free plan: the presence room should sleep between changes, as the rooms do.
5. **The big map**, see below.
6. **The Shadow and the second batch of champions**, see below.
7. **The lane mode**, see below.

**Later:**
- **Map editor** in the menu, which writes the ASCII format. The lobby already has a place for the choice of map.
- **Boss.**
- **Effects that hit everyone** (was M8.2): all tiny, all giant, lightning.
- **The limit of 10 minutes**, see below.
- Match stats per player and champion, and a simple ranking.

### Two map sizes
Fixed sizes, not one per number of players:
- **small**, today's: 1 v 1, 2 v 2 and a free-for-all of 4;
- **big**: 3 v 3, four teams of 2 and free-for-alls of 6 to 8.

Not said yet: free-for-alls of 3 and 5, and three teams of 2.

### Lane mode
One lane, like ARAM: two teams, a tower each, and respawns. Who destroys the tower wins. Maybe minions later.

### No match over 10 minutes
In every mode. How it ends then is not decided; maybe a zone that only comes late.

### Undecided
Damage that grows during a match, longer respawns, a collapsing arena, a longer mode with a score, a river, a dodge.

### Shared systems
Build each once, for everything that needs it:
- **Areas on the floor:** meteors, traps, healing, explosions.
- **Extra units:** minions, clones, the boss. They are helpers (`src/data/helpers.ts`), since M9.2.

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
- **Respawn** in team modes, 10 s with 2 and 15 s with 3: maybe too long in 2 v 2. The values stay in `src/data/rules.ts`.
- **Spawn shield** also blocks stuns and slows, and bots do not shoot at it. Decided: it stays so.

## The game
- Mobile-first, landscape, played with friends on phones.
- Built in M7.3: a lobby with room codes for 2 to 8 players, free-for-all or teams of 2 or 3.

## Match rules
- **Respawn in team modes.** Built in M7.4: beside a living team mate, and the last team
  standing still wins. Maybe later another mode: first to N kills, or most kills when the time is up.
- **Boxes** are reasons to move. **Meteors** are an occasional event and an experiment. See [m8-plan.md](m8-plan.md).
- **Free-for-all is winner-takes-all.** Later, against teaming up in it: a "truce breaker".
  Enemies who stay close for about 6 s without hurting each other get revealed.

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
Archer, Tank, Barbarian, Healer, Necromancer and Trapper exist. **Show a lineup of the looks from the game camera, and get an OK, before building any champion.**

**First batch (M9):**
| Champion | Look | What it does | |
| --- | --- | --- | --- |
| Necromancer | Purple Skeleton Mage | Summons up to 3 skeletons | built |
| Trapper | Hooded Rogue in black, two daggers | Traps that poison and slow | built, needs a name |
| Healer | Orange hair, white and green, open spellbook | A circle that heals team mates and hurts enemies | built |
| Shadow | Needs another look: the Trapper has the black one | Throws daggers from range; the special makes clones | later, special undecided |
| Barbarian | Bear hat, two axes | Frenzy that is stronger at low HP | built |

**Second batch**, specials not decided:
| Champion | Look |
| --- | --- |
| Paladin | Blonde, golden armour, blue cape, two swords |
| Sorceress | Dark purple hair, red clothes, staff |
| Brawler | Bald, beard, fists |

**Later ideas:** poison traps, werewolf, hook, reflect, root, walls, teleport.

### Looks
![The champions from near, with today's Tank](img/champion-looks.png)
![The same from above](img/champion-looks-from-above.png)

- These are mock-ups from an older version of the KayKit packs. Compare the models, parts and colours with
  [assets.md](assets.md) first.
- The women use the long-haired head of the Rogue on the body of another character. That mixes two textures, and
  `mergeCharacter` needs one per character: the head or the body has to be moved onto a shared picture first.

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
