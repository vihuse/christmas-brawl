# Camera, look, menus and performance

Read this before you change `src/render`, `src/ui`, models, animations, effects, or anything about speed on a phone.
The rules that always count are in `CLAUDE.md`. Change this file when you change how something here works.

## Visual style
- Toon shading (MeshToonMaterial or a cel shader) + inverted-hull outlines.
- Per-champion tint by swapping/tinting the KayKit gradient atlas.
- Readability: team ring under each unit, HP bar, damage numbers, hit flash,
  light screen shake on heavy hits.
- Pooled sprite-particle VFX: bolt trails, impacts, death puff, stun stars,
  fresnel shield bubble; hooks for root vines, Zzz, poison clouds, frenzy aura.
- One directional light with soft shadows, warm ambient light. Target 60 fps;
  pool projectiles and particles, share materials.

## Camera
- On touch the player stays at or above the centre of the screen and away from the side edges
  (`CAMERA.touch`), because thumbs cover the lower corners.
- After a death the camera stays 0.8 s at the body, then moves to a living mate in 0.3 s (`changeTime`), and back as fast.
- All camera, shake and quality values are in `src/render/config.ts`.
- While aiming, the camera shifts so the whole range plus one tile is on screen (0.25 s in and
  out). The maths is in `src/render/framing.ts`. Every range in `champions.ts` must fit on a
  20:9 phone: the console warns and a test fails if not. The limit is about 15 units.
- Aiming a circle (the specials of Judini and Jatems) does not move the camera, nor does the mouse meanwhile; it only goes on following the player. The whole
  `castRange` has to be on the screen as it is: `camera.test.ts` checks it from every place of the map, while running too.
- After an aimed skill shot the shift holds until the shot is gone, 1 s at most (`aimHold.ts`).

## Screen during a match
- Team mates off the screen show as faces at its edge (`src/ui/mateFaces.ts`). The dead show with their countdown below the settings button, always there. New things on the
  screen during a match belong in its `BLOCKS`, so that faces keep clear of them.
- The player and every team mate whose special is ready have golden rays that turn slowly around the ring at the feet (`UnitView.buildRays`), partly transparent with a dark edge, and a mate's face at the edge a golden border and the same rays. Enemies' never show, not even against bots.
- `src/ui/settings.ts` is the one button in the corner, on every device: top left in a match, top right in the menus. Its menu has Continue,
  Fullscreen, Debug numbers, and on a computer the controls. In a match also Restart (only against bots), "Leave to room", "Main menu", which leaves the room too, and "Results" for who watches.
  Leaving asks once while the own team still fights (`Game.leaveQuestion`). Esc opens this menu in a match. Against bots the match waits while it is open, online it goes on.
- `src/ui/perf.ts` is the fps line of every build, beside that button, in a match a bit below. Hidden unless debug numbers are on; it measures anyway. A tap opens all numbers, the quality button and "Copy stats". They close in menus
  and at the start of each match. Keep it clear of the sticks.
- `src/render/trapViews.ts`: traps, instanced. While one is put its jaws open and a ring fills up, blue for the own team, red for an enemy's. Then it snaps with a white flash. That of the own team
  stays open with a full ring; that of an enemy is gone. Online the server says only once how long it still takes, and the page counts on.
- A trap that goes off (`trapBlast`): a circle as big as the explosion, blue for a trap of the own team and red for that of an enemy (`TrapViews.explode`), clouds that stop at its edge (`Vfx.venom`), and big jaws that shut in its middle (`BITE`), so that everyone sees what it was.
  Poison makes a unit green (`uPoison` in `unitMaterial.ts`), slow puts a blue glow at its feet, and both have an icon beside the HP bar with the time left.
- `src/ui/scoreLine.ts`: own kills, deaths (not in a free-for-all, here nor in the end table) and assists in a box at the top right, and in one at the top left, beside the settings button, how many teams or players are left of how many started, such as 3/4.
  That button is as high as the boxes during a match (`--score-line`) and a bit transparent, but takes taps on 62 x 62 px as ever. In the menus and on the result it is bigger. The fps line is below the box then.
- The top middle is one column (`src/ui/topMiddle.css`), empty while nothing happens. It has whatever shows just now, one below the other: a status such as "Ana joined your room", the respawn countdown, the lucky box, the place and the bar of who watches.
  A new note goes in there and needs no place of its own. Only the start count stands by itself, numbers and words in the exact middle of the screen.
- `src/ui/killFeed.ts` below it, also for who watches: the last 3 kills of players, the newest first, each for about 3 s. It shows who gets the kill in the scores, so the owner of a skeleton, and with a meteor or an
  explosion as the symbol if that finished it. Without a killer only the symbol and the victim. Lines about the own team are lighter. It never says where. It is never wider than 29% of the screen and the notes in the middle than 41%, so they fit beside each other.
- The result screen is a menu, so the arena is not drawn: my champion and my mates as live models, and a table of everyone (`src/ui/scoreTable.ts`) that goes on while others still
  fight: place, name, kills, deaths, assists, damage. Names are never cut. Eight rows fit on a phone 330 px high, also with debug numbers. The star: of those whose KDA is within `STAR.close` (`rules.ts`) of the best, who has the most damage and healing; nobody if nobody did anything. A team is ordered by KDA, then damage and healing. Deaths do not count in a free-for-all.
- Who is out while others still fight (`Game.goesOn`) stays in the arena: the table does not open by itself. Their place is big for `PLACE_TIME`, then small in `src/ui/watchBar.ts`, which stands there instead of the
  controls. Its "Results" opens the table, where "Watch" goes back. "Leave", here and there, goes to the room. Nothing says whom they watch. The phase is `result` all that time. In teams nothing of this happens while the player can still come back.
- The camera of who is out (`src/render/watch.ts`) stays `CAMERA.stayWhenOut` at the body, then glides in `glideTime` to the killer, or to the nearest player if the killer is dead or in a bush. For a skeleton it is
  its player. A tap takes the next one, but not while the place is big: such taps were meant for the fight. It shows only players whom the own team sees. If one goes into a bush it stays where they were seen last, for
  `stayAtBush`, then takes another.
- The end of a match does not move the camera, and the table comes 2 s after it (`RESULT_DELAY` in `game.ts`). Who is dead goes to a living mate as always, and nobody goes back to who respawns just then. Who watches stays with the same player; if that one
  just died, the camera goes to who did it, after `stayAtBody` instead of `stayWhenOut`, so that it is there before the table. From the end on nobody hides in a bush, and the server sends everyone.
- With debug numbers on, the result screen also shows the numbers of the whole match (`src/ui/matchReport.ts`) with one Copy
  button: what playtesters send. The last 10 are kept on the device (`src/ui/lastMatches.ts`),
  under "Last matches" in the menu.
- The match waits while the turn-your-phone or the fullscreen prompt shows.

## Menus and phones
- At the start the camera shows the middle of the map from `CAMERA.start.distance` and glides to the player (`TopDownCamera.open`). The numbers are in `src/ui/startCount.ts`, the words in `START.text`.
- Both menus show the champions with `championGrid`: two rows, so 8 and Random fit a phone of 800 x 360. In a room a tap only looks, "Choose" takes it.
- What a lucky box did is told by `src/ui/luckyNote.ts`, with the words from `LUCKY.texts`.
- The champions in the menus are live models (`src/render/championStage.ts`). The game's renderer draws them into the
  empty `data-champion` elements of the screen, on the canvas behind it. So menus have no background of their
  own, and nothing around such a window may have one. The arena is not drawn meanwhile.
  They face the player and stand in their idle clip, never turned away. A tap marks a window with `data-attack`, and its champion attacks once,
  as in a match. Over the lobby the champions stay for `PICKED_TIME` after a tap, so that this is seen.
- Home has the champions over the whole width, so that six and Random fit on a 20:9 phone, and the numbers and the ways into a game below.
- The lobby has the same size in every mode, and nothing in it moves: `.teams` always has the same size, with 4 x 2 places, 4 teams of 2 or 2 teams of 3
  side by side. The host has a small × in the corner of a place or team that is on, with 44 px to tap, and a dashed one with a + that is tapped as a whole when it is off. Guests see
  the same without them. The crown, "ready" and "away" sit on the face, so that nothing moves when they come. Text that changes must not change the width of anything.
- The name is changed at home only. In the lobby a tap on the own face, or as host on that of a bot, opens the champion
  grid. Faces are pictures that `ChampionStage.takeFaces` takes once, as `--face-tank` and so on in the styles.
- `src/ui/mobileShell.ts` asks for fullscreen on a phone held sideways, and the match waits.
  `public/manifest.webmanifest` does the same for "Add to Home screen" (needs https).
- iPhone Safari has no fullscreen for pages: the prompt there says Share, then Add to Home Screen,
  and offers "Play here". iPad Safari has it. The build needs iOS 16.4 or newer. A shared link
  opens in Safari, not in the Home Screen app: there, type the code. Text fields need
  `user-select: text`, because the page turns selection off.
- Every build has a name (`__BUILD__`, set in `vite.config.ts`), shown in the menu. The page
  reloads itself in the menus when `version.json` names a newer one (`src/ui/updater.ts`).

## Look
- BUSH: walkable, green, waist-high. Fades about 2 tiles around the player's unit and
  squashes once on entering; no other movement, because sway hid projectiles.
  `src/render/bushes.ts` draws them in two passes (depth, then colour) while faded, so
  overlaps do not add up. Units in them stay opaque, with a soft pale edge (`unitMaterial.ts`).
  An enemy that comes out of hiding appears where it is and fades in over 0.2 s by dropping
  pixels (`DITHER` in `toon.ts`), never with transparency.
- The floor is light sand. Player bolts and aim shapes are blue, enemy bolts red;
  pale colours disappear on the sand.
- Only units, boxes and the meteor cast live shadows. `src/render/ground.ts` paints those of the walls on the ground once.
  Rocks and bushes have flat shapes of their own (`coverShadows.ts`), because they can break.
- `src/assets/mergeCharacter.ts` makes one mesh of a character and its weapons. They must
  share one texture.
- `src/render/toon.ts` has the cartoon look of units and rocks: light in steps and outlines. An
  outline is a bigger copy drawn inside out, on `OUTLINE_LAYER`, which the quality setting
  switches. `dressUnit` in `unitMaterial.ts` puts it on a character, also in the menus.
- A character may borrow the head of another and get new colours (`borrows`, `dyes` in the manifest). `src/assets/repaint.ts` paints both pictures
  into one while loading, so it stays one mesh with one texture.
- Circles on the floor (`areaMarks.ts`): orange and filling up where something is about to happen. A healing circle runs empty: green with a plus for
  the player's own team, red with a cross for all others, so that shape tells them apart too. Pluses rise from it, or red smoke.
- Effects are pooled particles in `src/render/vfx.ts`, drawn in two draw calls. They fade by
  shrinking. What a unit got from a box shows big over it for 1.4 s (`Vfx.gift`), so that mates see that they got it too. Soft glows use a generated disc, because the Kenney glow looks dirty on sand. The shield of a new skeleton is such a glow behind it, no bubble (`Vfx.status`).

## Performance
- Quality is low or high (`QUALITY` in `config.ts`): pixel ratio, shadow map size and outlines,
  which can all change without new shaders. Auto is high; a phone goes to low after 3 s of
  play below 50 fps, until the page reloads (`src/render/quality.ts`).
- Nothing that runs every frame or sim step should create objects without need: reuse them, as
  `SmoothPose`, `ParticlePool` and `PathFinder` do. `src/sim/collision.ts` matters most.
- Walls, rocks and bushes are instanced. Walls, bushes and ground are Lambert. About 17 to 22
  draw calls and 90k to 110k triangles in a free-for-all of 4 on high, up to 29 and 152k with 8.
- All shaders compile while loading. Do not toggle a material's `transparent` during play:
  it compiles a new shader and stutters.
- Do not dispose unit materials between matches: that drops the shader and stutters too.
- Frame time is capped at 0.1 s, so below 10 fps the game slows down instead of skipping.
- The Browser pane draws about 1 frame per second while it is covered, so its frame rate means
  nothing. Compare draw calls, triangles and JS time there; real fps comes from the phone.
- Phone result after M6: 90 fps on high with the cartoon look, the screen's maximum.

## Animation
- Attacks have a windup, then land. Units face the aim while attacking or standing,
  and their running direction otherwise.
- `src/render/animator.ts` splits clips into upper and lower body, so units attack
  while running. Attack clips turn the hips, so that turn is moved to the spine.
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
