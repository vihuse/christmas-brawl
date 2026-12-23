# Project: christmas-brawl, a top-down hero brawler prototype (three.js)

Playable browser prototype of a top-down arena brawler: short matches, twin-stick controls, stylised low-poly 3D
characters with distinct skills. A DEMO to validate feel and visuals, not a production game.
Original game: NEVER use Supercell names, characters or art.

**The target is mobile, landscape.** Design for touch first; keyboard and mouse are for development.

## Read when needed
Before you work on one of these, read its file. Change it too when you change how something in it works.
- [docs/game-rules.md](docs/game-rules.md): map, boxes, controls, URL options, combat, respawns, statuses, skills, champions, names.
- [docs/online.md](docs/online.md): `src/net`, `server/`, lobby, ready check, messages, fake player.
- [docs/bots.md](docs/bots.md): anything that bots do.
- [docs/rendering.md](docs/rendering.md): camera, look, menus, phones, effects, animation, performance.
- [docs/assets.md](docs/assets.md) (generated) and [docs/assets-notes.md](docs/assets-notes.md): names of files, clips and bones. Search, do not
  read it whole.
- [docs/roadmap.md](docs/roadmap.md): the long-term vision. Not to build yet, but not to design against either. Also ideas and unused
  assets for champions.
- [docs/progress.md](docs/progress.md): history and reasons since M7. Only the latest entry, unless you look for a reason. Before M7:
  [docs/progress-old.md](docs/progress-old.md).
- Plans: [M7](docs/m7-plan.md), [M8](docs/m8-plan.md), [M9](docs/m9-plan.md).

## Status
- **M1 to M7.4 done.** M7 is multiplayer: rooms on Cloudflare, one lobby for 2 to 8, home screen, ready check, team respawn.
- **M7.5 to M7.7 built**: live champions, whole teams, no ghost rooms; avatars, hidden picks, random, respawn mark; the respawn
  circle saves the team, faces of team mates at the edge. Good on the PC (M7.5, M7.6). **The user tests all of it on iPhone, iPad and several
  devices**; ghost matches are still to be tested.
- **M8.1 built**, changed after the user's tests: boxes, meteors, bots with plans. **The user tests it and tunes
  `src/data/arena.ts` by playing**: never tune it from bot matches. Meteors are an experiment that may go.
- **M9.1 built**: Barbarian and Healer. **The user tests them and tunes their values.**
- **Now: the release** ([docs/release-plan.md](docs/release-plan.md)): 6 friends on phones on 2026-12-23. Stability before features. The plan says what is done.
- **M9.2, steps 1 to 5 built** ([docs/m9-plan.md](docs/m9-plan.md)): the Necromancer, against bots and online. **The user tests him and tunes his values.**
- **Built, the user tests it:** walking through own skeletons, a charge for killing enemy ones, 15 s respawn in teams of 3, bots that hold back while a mate is dead, pickups shared with near mates.
- **Feedback from 1 v 1 built**: Judini's circle (boxes, stick, still camera), Gregor's 5 hits, two new drops, 15 s effects.
  **The user tests it on the PC and the phone.**
- **New lobby and menus built**: a fixed grid with a small × or a + on every place or team, champions that face the player and attack when picked. **The user tests it on the phone.**
- **Review done** ([docs/review.md](docs/review.md)): findings 1, 2, 3, 7, 8 and 10 are built, **the user tests them on the phone**. 4, 5 and 6 are built
  with M9.2.
- **Release steps 1 to 6 done**: MissingNo online, scores, the new end screen, the Trapper with invisible traps that explode, aimed traps, who is out stays in the match, checks, cancelling in the middle of the stick. Only bugs are fixed now. It waits for the user to say "release". The way back is in the plan. **The user tests them on the phone, tunes the Trapper.**
- **Built for the evening of 2026-12-23**: the count at the start, champions as a grid with "Choose" in a room, the lucky box, the star by KDA, longer respawns late in a match, new menus in a match, random starts, rays for a special that is ready. **The user tests them on the phone.** The safe version before it is in the release plan.
- **Next, after the release:** finding 9 in its own session, once the user has tested locking the phone and coming back. Then M9.2 step 6, and the order in
  [docs/roadmap.md](docs/roadmap.md). Target: about 2 minutes per match with real players, tuned by the
  user from real matches. Bot matches only find crashes and endless matches.
- The public site is behind `main`: `release` still has the Archer at 140 HP.

## Working rules
- Keep it simple and readable. No new libraries without asking. No game engine, no physics library: only circle-vs-circle
  and circle-vs-box collisions.
- **Direction:** not a Brawl Stars clone. New modes and champions come from the user's own ideas: ask before adding any.
  Show the user a lineup from the game camera, and get an OK, before building a champion.
- Feel (controls, netcode, camera) in small steps. Content in big batches once its system exists: tests, balance sim, one
  playtest by the user.
- The user mostly tests alone: phone and PC, fake-player, "Last matches". Friends only when it is polished.
- After each milestone: build, tests, no console errors, show it in the Browser pane, then commit and push `main` to the GitHub repo
  `vihuse/christmas-brawl`. Wait for the user's OK before the next one. Add an entry to `docs/progress.md` and bring the Status here up to date.
- **The repo is public** since 2026-12-16, because Netlify blocked builds of the private one. Never
  commit secrets, tokens, account ids, personal data or local addresses. `assets_raw/` stays ignored.
- Push to `release` only when the user says "release": bring it up to `main` then. It costs Netlify credits. Normal work goes to `main`.
- Use native Windows Node and Git, not WSL. Do not run git or npm on this folder from WSL. Line endings are LF everywhere.

## Commands
Vite + TypeScript + three.js.
- `npm run dev` to play, `npm run dev:phone` to also open it from a phone on the same Wi-Fi. `npm test`, `npm run build`.
- `npm run balance` plays 200 Archer against Tank bot duels; `npm run balance tank.hp=290` also tries that change, `a=1+b=2` two at once.
- `npm run copy-clips` copies the animation clips that the manifest names out of `assets_raw/`.
- `npm run dev:server` runs the room server here, `npm run check:server` type-checks it, `npm run deploy:server` publishes it.
- `npm run fake-player CODE` joins a room with a bot, over the real server.
- On Windows, stopping `dev:server` leaves `workerd.exe` running, and stopping `fake-player` its node process: end those by process id.
- `?net=local` runs online play inside the page, `?mode=ffa8&champion=tank` skips the menu, `?touch` shows the sticks on a computer. The
  other options are in `docs/game-rules.md`.
- Deploy: Netlify builds from Git, less than a minute after a push. `main` is a free branch deploy for testing,
  https://main--capable-cocada.netlify.app; `release` is the public site, https://capable-cocada.netlify.app.
- Rooms use the server's copy of `src/sim`, `src/net` and `src/data`: after a change there, deploy the server too, just before the push.

## Code
`src/`: `main.ts` (renderer, loop), `game.ts` (connects the parts), `play.ts` (one match, offline or online), `sim/` (the game), `net/` (online),
`render/` (three.js), `input/` (devices to an `Intent`), `ui/` (HTML and CSS), `assets/`, `data/` (all values), `debug/`. `server/` is the Worker.

### Architecture rules
- `src/sim` is the game: `World.step(intents)` advances it by `STEP` (1/30 s, always) and returns events. `src/sim` and `src/net` never
  import three.js, the DOM, rendering or input, because they also run on the server. Tests check this.
- `src/render` and `src/ui` only read the world and its events. No game logic there. Draw from `play.world`, a `WorldView`, never from a
  `World`, and use `UnitView.pose`, not `unit.x`.
- Same seed and Intents, same match. No `Math.random` in the sim; use `random.ts`.
- `src/sim/match.ts` sets up one match: people in their teams, bots in the rest, and by chance which team gets which start. The server and the game against bots share it.
- `FixedClock` turns frames into steps. Frame time is capped at 0.1 s, so below 10 fps the game slows down instead of skipping.
- What stands on the map changes only through an `ArenaEvent` (`World.change`). Never change the parsed map: all matches share
  it. `solids` is always the same array.
- Use an `Area` (`World.mark`) for everything that announces itself on the floor. One with a `field` lasts, and heals its team and hurts others.
- Values to tune are data in `src/data`, those of camera, shake and quality in `src/render/config.ts`.
- Nothing that runs every frame or sim step should create objects without need: reuse them. `src/sim/collision.ts` matters most.

### Online
- `room.ts` runs a match on the server and sends 15 snapshots per second. `onlineMatch.ts` is the client: it predicts the own unit with the
  same `Unit.step`, and draws the others 100 ms late. `server/` is only a thin adapter around `src/net`, one Durable Object per room.
- `lobby.ts` has the rules for who plays where. The server's room and the game against bots share it. All places are always
  there: 8, 4 teams of 2 or 2 of 3. The host turns teams on (bots fill them) or off, and switches such as meteors and the lucky box (`EXTRAS` in `modes.ts`).
- A player is the secret key of their device, and the same key gets the same place back. A bot plays for who leaves or is silent for 3 s.
- A match starts 1 s after everyone who is there is ready, then counts down 3 s in which nothing happens (`START` in `rules.ts`). Nobody waits longer than 15 s for a hidden page; its player keeps the place, and the host role for 60 s. It ends when everyone there has a result, or after 60 s in which no person did
  anything. A room lasts until 10 minutes after the last sign of life of a person.
- Only the server decides hits, damage, charge and death. What a team cannot see never leaves it. `messages.ts` checks everything a client
  sends.
- `ready` in a snapshot says which team mates have their special ready. Never send the charge of an enemy.
- In every new message: never send the key of a player to others, and keep the picks of other teams hidden until `start`.
- Between matches a room runs no timer, so that it may hibernate: a timer or menu pings would use up the free time.
- Clients send 2 inputs per message, 15 per second, because the free plan counts messages. Keep it that way.
- `PROTOCOL` in `messages.ts` goes up when old pages cannot play with a new server. Deploy the server and push the page together then.
- Only matches with friends use the server. Alone in a room, a match runs offline.

### Map, boxes and bushes
- Maps are ASCII grids in `src/data/maps/`: `X` wall, `#` rock, `B` bush, `o` place for a box, `.` floor, `1` to `9` spawn of that team. The
  border must be all `X`. A tile is 2 x 2 units.
- Walls never break. Only meteors, barrels and who has it from the lucky box break rocks and bushes. Meteors always do 60 damage.
- What a player picks up also works for mates within 8 units (`shareWithin`).
- What a box holds is decided when it breaks. Nothing shows it before, and bots cannot know it.
- Boxes and barrels have no HP: `hits` in `src/data/arena.ts` break them, the same for every champion. Players read "box", the code says `Crate`.
- `canSee` in `targeting.ts` is the only visibility rule: drawing, auto-aim and bots use it. A bush hides a unit from other teams unless one of
  them is within 2.5 units or it attacked or took damage in the last second. Bushes hide for the whole match: hiding and healing there is valid.

### Combat and champions
- Stats are data in `src/data/champions.ts`; its top comment explains each one. The user tunes balance by hand: do not change
  those values unasked. Every range must fit on a 20:9 phone, about 15 units; a test fails if not.
- The Archer is ranged and stuns, the Tank is melee and has a shield, the Barbarian is melee and has a frenzy, the Healer is ranged and puts a
  circle that heals her team, the Necromancer is ranged and raises up to 3 skeletons, the Trapper is melee and leaves traps. Circles of one team do not add up, or matches of Healers would never end. Specials charge by hits; there are no cooldowns.
- Using a special empties its charge, and so does death. An uncharged one does nothing, also not to the controls.
- Healing: after 4 s without attacking and without taking damage, 8% of max HP per second. Dealing damage does not reset it.
- The last team standing wins. In teams the dead come back after 10 s, in teams of 3 after 15 s, beside a living mate; 5 s later from 1:00 of the match, 10 s later from 2:00 (`RESPAWN.later`). A team is out
  when all are dead at once and no respawn circle is there yet. `spawnShield` protects for 3 s, until the unit attacks. Values are in `src/data/rules.ts`, kinds of
  match in `modes.ts`. Teams are numbers.
- A unit is a player or a helper (skeleton, later clone and boss). `UnitKind` in `src/data/helpers.ts` says what counts: ask it, never "is this a skeleton?".
  Helpers wait in a reserve from the start (`World.summon`), so numbers of units never change. Skeletons have no time limit: their
  team is out only once they are dead too. Players walk through the helpers of their own team (`collide`), enemies do not.
- Any shield keeps all of a trap away, but whoever has it still sets it off. Traps are known only to their own team, and to enemies during the second in which they are put (`seesTrap`). Never tell others about them, so no `ArenaEvent`s.
- Give `applyStatus` a source for anything that deals damage over time.
- A skill is data plus one function per effect kind in `src/sim/skills.ts`. Add a kind there for new sorts of skill.

### Bots
- They play the champions through the same Intents as a person. `botPlan.ts` picks a plan, `botEscape.ts` what to do in trouble; values
  are in `src/data/bots.ts`.
- `src/sim/bot.ts` returns an Intent per step from what its team can see. No other access.
- Aggressive is the base: the user prefers it to a bot that hesitates. They never stand around.
- Tests limit how often they change plans, turn and stand still, and check that their matches end.
- Send every bot direction through `Steering.move`, which keeps movement calm.
- Two bots can wait for each other for ever. After a change to bots, sweep hundreds of matches in all setups.

### Controls and screens
- Touch: floating move stick on the left, attack stick and a smaller skill stick on the right. Tap = auto-aim at the nearest visible enemy, drag and
  release = fire, back to the middle of the drawn circle, or holding without a drag for 0.4 s = cancel, and the stick is grey then. The specials of Judini and Jatems aim at themselves a little off the centre. Mouse: left click attacks, hold E or the right button for the special; X or the other mouse button cancels. R restarts, Esc opens the settings menu.
- The settings button in the corner has Continue, Restart, Results, Leave to room, Main menu, Fullscreen, Debug numbers and on a computer the controls. Leaving asks once while the own team still fights. Against bots the match waits meanwhile,
  online it goes on.
- The page reloads itself in the menus when there is a newer build. The result screen has the scores, and with debug numbers on those that playtesters copy.
- Listen to keys with `onGameKey` (`src/input/gameKeys.ts`) only: it leaves them to text fields. A test checks it.
- Thumbs cover the lower corners: the player stays at or above the centre of the screen. Keep the fps line and everything new clear of the sticks.
- The lobby has the same size in every mode, and nothing in it may move when something changes.
- Who is out watches the others, and "Results" opens the table. It comes by itself 2 s after the end of the match, which does not move the camera. Until the end nobody in a bush and no trap may show there, or leave the server: they could tell friends.
- Notes at the top during a match go into the column `.top-middle` (`src/ui/topMiddle.css`), so nothing covers anything. It is empty while nothing happens: only short things go there.
- New things on the screen during a match belong in `BLOCKS` of `src/ui/mateFaces.ts`, so that faces keep clear of them.
- The champions in the menus are drawn on the canvas behind the page: nothing around such a window may have a background.
- Text fields need `user-select: text`, because the page turns selection off.

### Text that players see
- "Special", never skill or super. The Tank is "Gregor", the Archer "HikkenDJ", the Barbarian "L4k3met0", the Healer "Judini", the Necromancer "MissingNo" and the Trapper "Jatems". Code, docs
  and logs keep `tank`, `archer`, `barbarian`, `healer`, `necromancer`, `trapper` and their own names.
- A champion shows a name, numbers and one "Special" line, all written from the data by `src/ui/championCard.ts`. No descriptions
  or flavour text. A new status kind needs its words there.
- The user edits the names of bots in `src/data/botNames.ts`.

### Look and performance
- Cartoon look: toon shading and outlines. The floor is light sand, where pale colours disappear. Own team and its shots blue, enemy shots red.
- Bushes do not sway, because it hid projectiles. Units fade in by dropping pixels (`DITHER`), never with transparency.
- All shaders compile while loading. Do not toggle a material's `transparent` during play, and do not dispose unit materials between
  matches: both stutter.
- Walls, rocks and bushes are instanced. Only units, boxes and the meteor cast live shadows.
- Quality is low or high and may only change what needs no new shaders. A phone goes to low by itself below 50 fps.
- A healing circle of the own team is green with a plus, one of an enemy red with a cross.
- A character, its weapons and loose parts such as a hat must share one texture (`mergeCharacter.ts`, and `repaint.ts` for new colours). Share materials; pool projectiles and particles.
- Target 60 fps on a phone. The Browser pane draws about 1 frame per second while it is covered, so its frame rate means nothing: compare
  draw calls, triangles and JS time there.

### Assets (all CC0, in `assets_raw/`, used files copied to `public/assets/`)
- KayKit Adventurers, Skeletons, Character Animations and Forest Nature Pack; Kenney Particle Pack and Brackeys VFX Bundle.
- Never guess file or clip names; use `docs/assets.md` and `src/assets/manifest.ts`. If something does not exist in the packs, say so and propose
  the closest substitute.
- After a new clip in the manifest run `npm run copy-clips`: only named clips are in `public/assets`, and a test fails until then.
- Browsers keep `/assets/` for a year. A build adds a hash to each folder of `public/assets` (`scripts/assetFolders.ts`): put files into folders,
  name them only through `manifest.ts`, and add no other path to `public/_headers`.
- `docs/assets.md` is generated: edit `docs/assets-notes.md`, then run `npm run inspect-assets`.
