# Project: christmas-brawl, a top-down hero brawler prototype (three.js)

## Status
- **M1 done** (`292534a`): asset inspection and manifest.
- **M2 done** (`42652be`): arena, top-down camera, Archer moving with idle/run.
- **M2.5 done** (`a941593`): ASCII maps, box collisions, only rocks and bushes.
- **M3 done** (`3476310`): mouse aim, basic attacks, projectiles, HP, death, restart.
- **M3.5 done** (`c422195`): touch controls, sim split from rendering, wider camera, sand look, indestructible walls.
- **M4 done** (`056f5db`): status system, Heavy Arrow, Bulwark, camera that shows the whole range while aiming.
- **M5 done** (`e7e3f97`): numbered teams, fixed sim step, bots, three modes, menus, bush hiding.
- **M5.5 done** (`478b76d`): super charge, healing outside combat, skill icon, calmer bots, balance pass.
- **Balance passes 1 (`2eb2c97`), 2 (`76ec2e2`) and 3 done**; the user goes on tuning with `npm run balance`.
- **M6 part 1 done** (`1cc2244`): performance, quality setting, fps line.
- **M6 part 2 done** (`f7ea0ec`): cartoon look, hit feedback, new touch layout, fullscreen. Netlify since `ccafc77`.
- **Phone result after M6:** 90 fps on high with the cartoon look, the screen's maximum.
- **M7, multiplayer**, after [docs/m7-plan.md](docs/m7-plan.md), in four steps. **M7.1 to M7.3 done**:
  rooms on Cloudflare (free, no card), one Durable Object per room, at
  `wss://christmas-brawl.christmas-brawl.workers.dev` (the user keeps that subdomain). The first real
  test with a friend, PC against PC, was smooth. **M7.3 done**: one lobby for 2 to 8 players instead of
  fixed modes, rejoining, reconnecting, last matches. **M7.4 done**: home screen, ready check, team
  respawn, spawn shield. **M7.5**: live champions on the home screen, whole teams, no
  ghost rooms; good on the PC, its tests on phone and iPad and of ghost matches are still to come. **M7.6**: avatars,
  hidden picks, random, respawn mark; good on the PC. **M7.7 built**: the respawn circle saves the team, faces of team
  mates at the edge. **Now: the user tests all of it on iPhone, iPad and several devices**, from https://main--capable-cocada.netlify.app/.
- **M8.1 built**, and changed after the user's first test: boxes, meteors, bots with plans. See [docs/m8-plan.md](docs/m8-plan.md). **The user
  tests it and tunes `src/data/arena.ts` by playing**: never tune it from bot matches. Meteors are an experiment that may go.
- **M9 is planned, not built:** [docs/m9-plan.md](docs/m9-plan.md), with a lineup. Wait for the user's OK and decisions.
- **Next:** M8.2 to
  M10 in [docs/roadmap.md](docs/roadmap.md). Target: about 2 minutes per match with real players, tuned by the user from real
  matches. Bot matches only find crashes and endless matches.
- **Direction:** not a Brawl Stars clone. New modes and champions come from the user's own ideas: ask before adding any.
  Later, lobby switches (giant heads, ice floor). Unused assets for champions are listed in the roadmap.
- The public site is behind `main`: `release` still has the Archer at 140 HP.
- History and reasons per milestone: [docs/progress.md](docs/progress.md). Add an entry at each milestone.

### Way of working
- Feel (controls, netcode, camera) in small steps. Content in big batches once its system exists: tests, balance sim, one
  playtest by the user.
- The user mostly tests alone: phone and PC, fake-player, "Last matches". Friends only when it is polished.
- No release until the user says "release": it saves Netlify credits.

**The target is mobile, landscape.** Design for touch first; keyboard and mouse are
for development. Long-term vision, not to build yet but not to design against
either: [docs/roadmap.md](docs/roadmap.md).

### Architecture rule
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
- `src/render` and `src/ui` only read the world and its events. No game logic there.
- `src/net` is online play. The same rule as `src/sim`: no three.js, DOM or input, because the
  Room also runs on the server. A test checks it.
  - `room.ts` runs a match on the server and sends each player 15 snapshots per second with only
    what their team may see. `messages.ts` checks everything a client sends.
  - `onlineMatch.ts` is the client: it predicts the own unit with the same `Unit.step` and
    corrects it from snapshots; others are drawn 100 ms late. Only the server decides hits,
    damage, charge and death.
  - `?net=local` runs the Room inside the page; `?lag=100&jitter=40&stall=2` makes the line bad.
  - `lobby.ts` has the rules for who plays where: places (2 to 8), team size (1, 2, 3), people and bots. The server's
    room and the game against bots share it. In a free-for-all a place may be empty; it is left out of the match, and
    from the third on it disappears. Teams of 2 and 3 are always full and equal: bots fill them, and the host
    adds and removes whole teams, never one with people and never the second last.
  - Meteors always do 60 damage; only the time between them gets shorter. They are a switch in the plan (`EXTRAS` in `modes.ts`), for the host, on by default. Boxes are always there.
  - `LobbyPlan.bots` has the pick of every bot, per team. A pick (`src/data/picks.ts`) is a champion or 'random', which
    `Match` resolves from its seed. `tell()` sends each player the picks of their own team; those of people in other
    teams are null until `start`. Keep it so in every new message: nobody may pick against them.
  - A player is the secret key of their device (`src/ui/deviceKey.ts`, one per open tab). The same key gets
    the same place back: 60 s in the room, the whole match in a match. A bot plays the unit of who leaves
    or is silent for 3 s. Never send a key to other players.
  - The host passes on at once when they leave, after 10 s on a lost line, and it does not go back. Guests
    (fake players) are host only while no person is there. The host only sets up teams and bots.
  - Ready check: `COUNTDOWN` (3 s) after everyone who is there is ready, and nobody still plays, the match starts.
    `tell()` in `room.ts` starts and stops the countdown, `upkeep()` ends it. Lost lines do not count.
  - A room exists after someone made it, and until 10 minutes after the last sign of life of a person. Open lines of
    sleeping phones and fake players do not keep it. Who comes back to their own expired room gets a new one. `PROTOCOL` in
    `messages.ts` goes up when old pages cannot play with a new server; they are told to reload.
    Deploy the server and push the page together then.
  - A match ends when everyone there has a result, or after 60 s in which no person did anything (`idle.ts`, also
    against bots). Pages send inputs without pause, so only moving, attacking or aiming elsewhere counts.
  - Play always makes a room. Someone alone in it plays offline, at once: only matches with friends use the server.
  - An enemy shot that comes at the own unit is drawn in the time of that unit (`onlineShots.ts`), so
    what you dodge on the screen does not hurt later.
  - `socket.ts` is the WebSocket of the client. It notices a line that died in silence. The page
    retries: at once, then after 1, 2, 4, 8, then 10 s, and goes to the menu after 30 s. Hidden pages do not retry.
  - `npm run fake-player CODE` (`scripts/fake-player.ts`) joins a room over the real server from
    this PC and plays with the game's `Bot` on the client's copy of the world (`BotView`). It takes the free places and a champion its team lacks. Options:
    `count=1..7`, `champion=tank`, `name=`, `server=ws://localhost:8787`. Stopping its task leaves
    the node process running on Windows: end it by its process id.
  - `game.ts` plays a `Play` (`src/play.ts`): `OfflinePlay` or `OnlineMatch`. Draw from
    `play.world`, a `WorldView`, never from a `World` directly.
- `server/` is the Cloudflare Worker (`wrangler.jsonc` at the top): only a thin adapter around
  `src/net`. `/room/ABCD` goes to the Durable Object `GameRoom` named ABCD. Between matches it
  runs no timer, so it may hibernate: the room is in storage as JSON (`Room.save`), each WebSocket keeps
  the id of its player, and one alarm wakes it for what `Room.due` says. Keep it so: a timer or menu
  pings would keep it awake and use the free time. Steps have absolute times; with a plain 33 ms timer
  the others stutter. It logs one line per match, without names.
  `npm run dev:server` leaves `workerd.exe` running on Windows when stopped: end those processes. `npm run dev:server` runs it here, `npm run check:server` type-checks it,
  `npm run deploy:server` publishes it. Never commit an account id or token.
- Clients send 2 inputs per message, 15 per second, because the free plan counts messages from
  players (`INPUTS_PER_MESSAGE` in `messages.ts`). Keep it that way.
- `src/input` turns devices into an `Intent`. `src/game.ts` connects the parts;
  `src/main.ts` sets up the renderer and the loop.

### Map and arena
- Maps are ASCII grids in `src/data/maps/`, one character per tile:
  `X` wall, `#` rock, `B` bush, `o` place for a box, `.` floor, `1` to `9` spawn of that team, one tile per member.
  `src/sim/map.ts` parses them and reports the row of any mistake. The border must be all `X`.
- A tile is 2 x 2 units. `arena01` is 23 x 20 tiles, 6 bush patches, mirror symmetry on both axes, with
  3 spawns for each of teams 1 to 4 in the corners and one for teams 5 to 8 at the sides.
- WALL: regular dark purple blocks, indestructible. ROCK: grey boulders. Only meteors and barrels break
  rocks and bushes (`World.breakCover`). Both block movement, projectiles and swings.
- Boxes and barrels have no HP: they break after a number of hits (`hits` of each kind in `BOXES`, both 3), the same for every champion, special and
  buff. Meteors and explosions break them at once. They look whole, cracked, and about to break before the last hit (`crateState`).
- BOX: players read "box", the code says `Crate` (`src/sim/crates.ts`), because a `Box` is a shape in `collision.ts`. All values of
  boxes, drops, explosions, meteors and the bush rule are in `src/data/arena.ts`.
- `World.solids` merges walls and rocks into few boxes; crates stay apart in it.
- BUSH: walkable, green, waist-high. Fades about 2 tiles around the player's unit and
  squashes once on entering; no other movement, because sway hid projectiles.
  `src/render/bushes.ts` draws them in two passes (depth, then colour) while faded, so
  overlaps do not add up. Units in them stay opaque, with a soft pale edge (`unitMaterial.ts`).
  An enemy that comes out of hiding appears where it is and fades in over 0.2 s by dropping
  pixels (`DITHER` in `toon.ts`), never with transparency.
- `canSee` in `src/sim/targeting.ts` is the only visibility rule: a bush hides a unit from
  other teams unless one of them is within 2.5 units or it attacked or took damage in the last second (`Unit.reveal`).
  Drawing, auto-aim and bots all use it. A team shares what it sees.
  Bushes hide for the whole match. Hiding and healing in a bush is a valid strategy.
- The floor is light sand. Player bolts and aim shapes are blue, enemy bolts red;
  pale colours disappear on the sand.

### Controls
- Touch: floating move stick on the left half; attack stick near the corner takes any touch on
  the right half except on the skill stick, a smaller button up and to its left with a clear gap. Tap = auto-aim at the nearest visible enemy, drag and
  release = fire, back to the centre = cancel. Rules are in `src/input/stick.ts`.
- Mouse: left click attacks; hold E or the right button to see the skill's aim, release to use it.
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

- The champions in the menus are live models (`src/render/championStage.ts`). The game's renderer draws them into the
  empty `data-champion` elements of the screen, on the canvas behind it. So menus have no background of their
  own, and nothing around such a window may have one. The arena is not drawn meanwhile.
- The name is changed at home only. In the lobby a tap on the own face, or as host on that of a bot, opens the champion
  grid. Faces are pictures that `ChampionStage.takeFaces` takes once, as `--face-tank` and so on in the styles.
- Listen to keys with `onGameKey` (`src/input/gameKeys.ts`) only: it leaves them to text fields. A test checks it.
- `src/ui/mobileShell.ts` asks for fullscreen on a phone held sideways, and the match waits.
  `public/manifest.webmanifest` does the same for "Add to Home screen" (needs https).
- iPhone Safari has no fullscreen for pages: the prompt there says Share, then Add to Home Screen,
  and offers "Play here". iPad Safari has it. The build needs iOS 16.4 or newer. A shared link
  opens in Safari, not in the Home Screen app: there, type the code. Text fields need
  `user-select: text`, because the page turns selection off.

### Camera and performance
- On touch the player stays at or above the centre of the screen and away from the side edges
  (`CAMERA.touch`), because thumbs cover the lower corners.
- After a death the camera stays 0.8 s at the body, then moves to a living mate in 0.3 s (`changeTime`), and back as fast.
- Team mates off the screen show as faces at its edge (`src/ui/mateFaces.ts`). The dead show with their countdown below the settings button, always there. New things on the
  screen during a match belong in its `BLOCKS`, so that faces keep clear of them.
- All camera, shake and quality values are in `src/render/config.ts`.
- While aiming, the camera shifts so the whole range plus one tile is on screen (0.25 s in and
  out). The maths is in `src/render/framing.ts`. Every range in `champions.ts` must fit on a
  20:9 phone: the console warns and a test fails if not. The limit is about 15 units.
- Quality is low or high (`QUALITY` in `config.ts`): pixel ratio, shadow map size and outlines,
  which can all change without new shaders. Auto is high; a phone goes to low after 3 s of
  play below 50 fps, until the page reloads (`src/render/quality.ts`).
- `src/ui/settings.ts` is the one button in the corner, on every device: top left in a match, top right in the menus. Its menu has Continue,
  Restart (only against bots), Fullscreen, Debug numbers and Quit. Against bots the match waits while it is open, online it goes on.
- `src/ui/perf.ts` is the fps line of every build, beside that button. Hidden unless debug numbers are on; it measures anyway. A tap opens all numbers, the quality button and "Copy stats". They close in menus
  and at the start of each match. Keep it clear of the sticks.
- The result screen shows the numbers of the whole match (`src/ui/matchReport.ts`) with one Copy
  button: what playtesters send. The last 10 are kept on the device (`src/ui/lastMatches.ts`),
  under "Last matches" in the menu.
- Every build has a name (`__BUILD__`, set in `vite.config.ts`), shown in the menu. The page
  reloads itself in the menus when `version.json` names a newer one (`src/ui/updater.ts`).
- Only units, boxes and the meteor cast live shadows. `src/render/ground.ts` paints those of the walls on the ground once.
  Rocks and bushes have flat shapes of their own (`coverShadows.ts`), because they can break.
- `src/assets/mergeCharacter.ts` makes one mesh of a character and its weapons. They must
  share one texture.
- Nothing that runs every frame or sim step should create objects without need: reuse them, as
  `SmoothPose`, `ParticlePool` and `PathFinder` do. `src/sim/collision.ts` matters most.
- After an aimed skill shot the shift holds until the shot is gone, 1 s at most (`aimHold.ts`).
- `src/render/toon.ts` has the cartoon look of units and rocks: light in steps and outlines. An
  outline is a bigger copy drawn inside out, on `OUTLINE_LAYER`, which the quality setting
  switches. `dressUnit` in `unitMaterial.ts` puts it on a character, also in the menus.
- Walls, rocks and bushes are instanced. Walls, bushes and ground are Lambert. About 17 to 22
  draw calls and 90k to 110k triangles in a free-for-all of 4 on high, up to 29 and 152k with 8.
- All shaders compile while loading. Do not toggle a material's `transparent` during play:
  it compiles a new shader and stutters.
- Do not dispose unit materials between matches: that drops the shader and stutters too.
- Frame time is capped at 0.1 s, so below 10 fps the game slows down instead of skipping.
- The match waits while the turn-your-phone or the fullscreen prompt shows.
- The Browser pane draws about 1 frame per second while it is covered, so its frame rate means
  nothing. Compare draw calls, triangles and JS time there; real fps comes from the phone.

### Combat
- Stats are data in `src/data/champions.ts`; its top comment explains each one. The user
  tunes balance by hand: do not change those values unasked.
- `npm run balance` plays 200 Archer against Tank bot duels; `npm run balance tank.hp=290`
  also tries that one change, `a=1+b=2` tries two at once. Plain bots, no boxes or meteors. Target: Archer wins 40 to 55%, typical duel 15 to 25 s.
- Balance on 2026-12-16: Archer 160 HP, 22 per bolt, 1.1 s reload; Tank 290 HP, 30 per swing,
  0.8 s reload, range 3.0, special immune for 1.5 s without any speed. 1000 duels: Archer wins 25%,
  typical duel 15 s. The user keeps this and will tune with real players. `champions.ts` has the truth if this line is old.
- Healing: after 4 s without attacking and without taking damage, 8% of max HP per second
  (`src/data/rules.ts`). Using a basic attack or the special resets it, hit or miss; dealing
  damage does not.
- What kind of match it is is data in `src/data/modes.ts`: places and team size. `matchName` names it.
- Teams are numbers. `teamColors.ts` gives colours as the viewer sees them: own team blue,
  each other team its own warm colour. Enemy shots are red.
- The last team standing wins. In teams the dead come back after `RESPAWN.delay` (10 s) beside a living mate
  (`World.bringBack`), so a team is out when all are dead at once and none has a circle yet. `world.all` has everyone. `world.units` loses a unit when its body is
  gone and gets the same object back. Views stay hidden meanwhile. Values in `rules.ts`.
- `RESPAWN.telegraph` (1 s) before it the place is chosen and fixed, and a `respawnSoon` event tells everyone, enemies too.
  From then on the unit comes back whatever happens, and its team is not out.
  `src/render/spawnMarks.ts` draws the circle.
- `spawnShield` is a status of 3 s at the start and after a respawn: no damage, no harmful status. `Unit.step` ends it when an
  attack or the special starts. `Match` gives it, not `World`, so most tests are without it.
  `World.places` has the order.
- Every damage gives a `hit` event with the amount after shields, 0 if all was blocked, also if the unit had less left; a
  `death` follows the last one.
- A heavy hit stops the picture for `HIT_STOP` in `game.ts`. The sim only gets no time, so
  taps are kept and its rules do not know about it.
- Attacks have a windup, then land. Units face the aim while attacking or standing,
  and their running direction otherwise.
- Projectiles sweep their whole path each step, so they cannot skip through walls.
- `src/render/animator.ts` splits clips into upper and lower body, so units attack
  while running. Attack clips turn the hips, so that turn is moved to the spine.

### Bots
- `src/sim/bot.ts` returns an Intent per step from what its team can see. No other access.
- They play champions, not skeletons. Shot skills: when a target is in range and in the
  clear. Self skills: after taking damage, and melee bots also to close in within 8 units. Skill level is data in `src/data/bots.ts`.
- Aggressive is the base: the user prefers it to a bot that hesitates. `src/sim/botPlan.ts` picks a plan (fight, retreat, hide, help, regroup) and keeps
  it 3 to 5 s. Only a dead mate, low HP, an almost dead enemy, the first enemy that comes near or losing its mates changes it earlier, each once.
  A test limits the changes.
- They play as a team (`TEAM`, `ALONE_ODDS`), warriors above all: enemies that are alive and could be near soon count in part, from what
  everyone knows (who is dead) and where their team last saw each. Alone they mostly hide, go to a mate or wait for one.
- In trouble (retreat, hide) `src/sim/botEscape.ts` picks by chance: bush, cover, open, bait, fight, heal, mate. Odds (`ODDS`, `CHARACTER_ODDS`) and
  the differences between bots (`NATURE`) are in `src/data/bots.ts`. `ESCAPE.braver` makes them fight on more in long matches: without it
  some 3 v 3 never end.
- Bots never stand around: they go from spot to spot, move around what they hit, and step back if stuck (`giveWay`). Only a short stop in a
  bush with no enemy near. A test limits how long one stands in the open or where a visible enemy can hit it.
- With nobody in sight: boxes and drops, then `hunt`: the place where it last saw someone, then near bushes not looked into lately, often with an attack into
  them first (`HUNT`). With good HP the last place comes before boxes. They know only what their team sees.
- `PLANS.on = false` in `src/data/bots.ts` gives exactly the bots from before the plans, to compare. `npm run balance` always uses those.
- Each bot of a match is aggressive (half), cautious, an ambusher or loyal (stays with its mate), by chance (`CHARACTERS`). All of them leave circles on
  the floor, fetch boxes and drops when no enemy is in sight, and shooters use explosive boxes.
- Two bots can wait for each other for ever. After a change to bots, sweep hundreds of matches in all setups.
- `src/sim/steering.ts` keeps movement calm: send every bot direction through `Steering.move`.
  Tests limit how often it may swing left and right.
- `src/sim/path.ts` finds the way around rocks. A test checks that bot matches always end.

### Statuses and skills
- `src/sim/status.ts` holds the statuses of one unit. Values are data (`StatusEffect`); the
  same kind twice keeps the longer time and the higher amount. Poison and heal tick every 0.5 s.
- `strength` is more damage on attacks and the special, not on explosions.
- `haste` speeds up running only, `frenzy` running and attacks.
- Give `applyStatus` a source for anything that deals damage over time. The source
  is `by` in the `death` event.
- Super charge, no cooldowns: `Unit.superCharge` goes from 0 to 1 per hit.
  `skill.chargeHits` is a full charge. Every enemy a basic attack hits counts as one, shield
  or not; damage over time ticks do not count. Every enemy the skill itself hits counts as
  `skill.specialHitCharge` (Archer 0.5, Tank 0). Using the skill empties it, death resets it,
  and damage taken does not charge it.
- A skill is data: charge, windup, aim shape and an effect. `src/sim/skills.ts` has one function per
  effect kind (`shot`, `self`). Add a kind there for new sorts of skill.
- Being stunned cancels a skill that has not gone off yet and gives the charge back.
- `Shot.heavy` turns on the glow, the trail and the screen shake.
- Effects are pooled particles in `src/render/vfx.ts`, drawn in two draw calls. They fade by
  shrinking. Soft glows use a generated disc, because the Kenney glow looks dirty on sand.

### UI text
- Players see "Special", never skill or super. Code names can stay.
- Players see the Tank as "Gregor" and the Archer as "HikkenDJ" (`name` in `champions.ts`). Code, docs and logs say `tank` and `archer`.
- Names over the units: `Match.names` (`src/sim/names.ts`), by unit id, for the whole match. Those of bots come from `src/data/botNames.ts`, which
  the user edits. Online the server picks them and sends them in `start`. `Hud` draws them behind all HP bars, only for units in `shown`, so never for someone hidden.
- A champion shows a name, numbers and one "Special" line, all written from the data by
  `src/ui/championCard.ts`. No descriptions or flavour text. A new status kind needs its words there.

### Animation choices
- Crossbows are mounted turned 90 degrees (`rotY` in the manifest); without it the 2H
  clips aim sideways.
- Crossbow users idle with `Melee_2H_Idle` and run with `Running_HoldingRifle`; in
  `Idle_A` the crossbow goes through the floor.
- 1H melee is `Melee_1H_Attack_Slice_Diagonal`, because a sideways swing matches the hit arc.
- Archer skill: `Ranged_2H_Aiming` plays once and holds, then `Ranged_2H_Shoot` from
  0.3 s. `Ranged_2H_Shooting` is rapid fire, not a single shot.
- Tank skill: `Melee_Blocking`, which loops seamlessly.
- The loader fails at startup if a clip or bone in the manifest is missing.
- `docs/assets.md` is generated. Edit `docs/assets-notes.md`, then run `npm run inspect-assets`.
## Goal
Playable browser prototype of a top-down, Brawl-Stars-style arena brawler:
short matches, twin-stick controls, stylised low-poly 3D characters with
distinct skills. A DEMO to validate feel and visuals, not a production game.
Original game: NEVER use Supercell names, characters or art.

## Tech stack
- Vite + TypeScript + three.js, GLTFLoader + SkeletonUtils for cloning animated
  models. No game engine, no physics library: circle-vs-circle and circle-vs-box
  collisions only.
- `npm run dev` to play, `npm run dev:phone` to also open it from a phone on the same Wi-Fi.
  Rooms need the Cloudflare server; `?net=local` runs online play inside the page.
- Deploy: Netlify builds from Git with `netlify.toml`, less than a minute after a push.
  - `release` is production, the public site: https://capable-cocada.netlify.app. Only when the
    user says "release".
  - `main` is a free branch deploy, for testing: https://main--capable-cocada.netlify.app.
  - The build uses relative links, so any address works.

## Local tooling
- Use native Windows Node and Git, not WSL. Do not run git or npm on this folder
  from WSL.
- Line endings are LF everywhere, set in `.gitattributes`.

## Assets (all CC0, in ./assets_raw → used files copied to ./public/assets)
- KayKit Adventurers (characters + weapons)
- KayKit Skeletons (enemies/minions)
- KayKit Character Animations (combat, ranged, spellcast clips)
- KayKit Forest Nature Pack (trees, rocks, bushes for arena cover)
- Kenney Particle Pack + Brackeys VFX Bundle (particle sprites, flipbooks)

Rules: never guess file or clip names; use docs/assets.md (generated by the
inspection script) and src/assets/manifest.ts. Hand-written notes live in
docs/assets-notes.md. If something doesn't exist in the packs, say so and
propose the closest substitute.

## Gameplay MVP
- Arena with Forest pack cover (blocks movement and projectiles) and 4–6 bush
  patches. Bushes: a unit inside is hidden from enemies (semi-transparent to the
  player) unless an enemy is within 2.5 units.
- Camera: top-down ~55° tilt, framed for landscape phones (16:9 to 20:9), smooth
  follow, slight look-ahead toward the aim.
- Controls, touch first: floating move stick (left), attack and skill sticks (right)
  with tap to auto-aim and drag to aim. For development: WASD/arrows, mouse aim,
  left click = attack, right click or E = skill, R = restart.
- Match: 2 to 8 players, free-for-all or teams of 2 or 3. The host adds and removes bots and teams.
- Flow: home (name, champion), Play or "Join with code", the lobby, Ready, match, result, then Ready again or back.

## Champions (data-driven: src/data/champions.ts)
Stats and skills are data (hp, speed, radius, model, tint, scale, basic, skill)
+ one skill function each. Implemented now:
1. ARCHER: hooded Rogue, 2H crossbow.
   Basic: fast bolt, medium range, 3 ammo recharging one by one (pips UI).
   Special "Stun Arrow" (Heavy Arrow in some code): big slow glowing bolt, pierces, high damage,
   STUN 1.2 s, charged by 4 basic hits. Anims: 2H ranged shoot / aim → shoot.
2. TANK: Knight, scale 1.25, shield (left hand) + 1H sword, high HP, faster than the Archer.
   Basic: short melee arc, 3 ammo like the Archer. Special "Shield" (Bulwark in some code): immune to damage for 1.5 s,
   not to statuses, charged by 3 basic hits. Anims: 1H melee / block loop.

Next ones, after the roadmap: Necromancer, Healer, Shadow, Barbarian. Show the user a lineup from the game
camera before building any. Animation slots already reserved: spellcast_shoot,
spellcast_charge, 2h_spin, dualwield_stab, throw.

## Status effect system (src/sim/status.ts)
Generic, unit-tested: stun, root (can't move, can attack), sleep (broken by
damage), poison (DoT), shield (damage reduction), frenzy (attack + move speed), haste (move speed),
slow, heal. Each status has a visual hook.

## Bots
They play the champions, skills included, through the same Intents as a person.
Search the bushes → chase a visible enemy → attack in range → keep more distance
under 30% HP (archer). They respect bushes, cover and statuses.

## Visual style
- Toon shading (MeshToonMaterial or a cel shader) + inverted-hull outlines.
- Per-champion tint by swapping/tinting the KayKit gradient atlas.
- Readability: team ring under each unit, HP bar, damage numbers, hit flash,
  light screen shake on heavy hits.
- Pooled sprite-particle VFX: bolt trails, impacts, death puff, stun stars,
  fresnel shield bubble; hooks for root vines, Zzz, poison clouds, frenzy aura.
- One directional light with soft shadows, warm ambient light. Target 60 fps;
  pool projectiles and particles, share materials.

## Code structure
src/ main.ts, game.ts · sim/ (rules: world, match, bot, unit, combat, collision, map, path, targeting, status, skills) ·
render/ (three.js views, camera, framing, config, vfx) · input/ (touch, keyboard, controls) ·
ui/ (HTML/CSS overlay) · assets/ · data/ · debug/

## Milestones (commit after each; show it in the Browser pane; wait for OK)
- M1 asset inspection + manifest — DONE
- M2 arena + camera + Archer movement — DONE
- M2.5 ASCII maps, rocks and bushes only — DONE
- M3 basic attacks, projectiles, collisions, HP, death — DONE
- M3.5 mobile controls, sim/render split, camera, look, walls — DONE
- M4 status system + both skills, aimed with the skill stick's indicators + VFX hooks — DONE
- M5 bots + bush hiding + numbered teams + fixed step + modes and screens — DONE
- M5.5 super charge, healing, skill icon, calmer bots, balance — DONE
- M6 part 1: mobile performance, quality setting, fps line — DONE
- M6 part 2: toon shading, outlines, hit feedback + the vs-bots version on Netlify — DONE
- M7.1 online game in the page: prediction, interpolation, fake lag — DONE
- M7.2 Cloudflare server and rooms — DONE
- M7.3 lobby for 2 to 8, rejoining, reconnecting, last matches — DONE
- M7.4 home screen, ready check, team respawn, spawn shield — DONE
- M7.5 live champions, whole teams, stale matches and rooms — BUILT, tested on the PC only
- M7.6 avatars, hidden picks, random, respawn mark — BUILT, tested on the PC only
- M7.7 respawn circle saves the team, team mates at the edge — BUILT, waiting for the user's test
- M8.1 boxes and meteors — BUILT, waiting for the user's test
- M8.2 rare effects, M9 new champions, M10 boss and bigger map: see docs/roadmap.md
## Working rules
- Keep it simple and readable. No new libraries without asking.
- After each milestone: build, tests, no console errors, then commit and push `main`
  to the GitHub repo `vihuse/christmas-brawl`.
- **The repo is public** since 2026-12-16 (Netlify blocked builds of the private one). Never
  commit secrets, tokens, personal data or local addresses. `assets_raw/` stays ignored.
- Push to `release` only when the user says "release": bring it up to `main` then. Normal work
  goes to `main`.
- Keep this file's Status section up to date at the end of each milestone.
