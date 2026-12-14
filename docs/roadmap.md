# Roadmap: long-term vision

**None of this is to be built yet.** It is here so that today's code does not
get in its way. The current milestones are in `CLAUDE.md`.

## The game
- Mobile-first, landscape, played with friends on phones.
- Modes: 3v3, 2v2 teams, free-for-all, and duos (teams of two against everyone).
- Lobby with room codes, to create a match with friends.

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

## Online multiplayer
- An authoritative server over WebSockets, for example Colyseus on Fly.io or Render.
- The client is static files, hosted on Netlify or similar.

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

### Known gaps to close before multiplayer
- Teams are `player` and `enemy`, and a World has exactly one `player`.
  The modes above need numbered teams and several players.
- Maps have one `P` and some `E` spawns. Team modes need spawns per team.
- The time step follows the screen's frame rate. A server needs a fixed step,
  with the client interpolating between states.
