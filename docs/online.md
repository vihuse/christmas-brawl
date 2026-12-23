# Online play and the server

Read this before you change `src/net`, `server/`, the lobby, the ready check, messages or `scripts/fake-player.ts`.
The rules that always count are in `CLAUDE.md`. Change this file when you change how something here works.

## Where it runs
- Rooms on Cloudflare (free, no card), one Durable Object per room, at `wss://christmas-brawl.christmas-brawl.workers.dev`
  (the user keeps that subdomain). The plan and the reasons are in [m7-plan.md](m7-plan.md).
- The first real test with a friend, PC against PC, was smooth.

## Client and room
- `src/net` is online play. The same rule as `src/sim`: no three.js, DOM or input, because the
  Room also runs on the server. A test checks it.
  - `room.ts` runs a match on the server and sends each player 15 snapshots per second with only
    what their team may see. `messages.ts` checks everything a client sends.
  - `onlineMatch.ts` is the client: it predicts the own unit with the same `Unit.step` and
    corrects it from snapshots; others are drawn 100 ms late. Only the server decides hits,
    damage, charge and death.
  - `?net=local` runs the Room inside the page; `?lag=100&jitter=40&stall=2` makes the line bad.
  - `lobby.ts` has the rules for who plays where. The server's room and the game against bots share it. The places are always the same:
    8 teams of 1 (free-for-all), 4 of 2 or 2 of 3, and no team ever gets another number. A team is on, and then bots fill it, or off.
    The host turns teams on and off, never one with people, and two always play. Those that are off are left out of the match.
  - Who joins starts beside the host if there is room in that team, also when another team is off. Then comes a team that is off, then the place of the first bot.
    In a free-for-all it is a place that is off, then that of the first bot.
    A team that is off plays while a person is in it, with bots as mates, and is off again when they go (`LobbyPlan.off` keeps it).
  - A new game starts full of bots, later with the last setup that this player made as host (`plan` in the storage). Another team size starts full.
  - `LobbyPlan.bots` has the pick of every bot, per team. A pick (`src/data/picks.ts`) is a champion or 'random', which
    `Match` resolves from its seed. `tell()` sends each player the picks of their own team; those of people in other
    teams are null until `start`. Keep it so in every new message: nobody may pick against them.
  - `scores` is in a snapshot only when it changed: the own ones during the match, those of everyone once the receiver has a result. Before that they would tell what enemies do in secret.
  - Everyone learns of every `death`: who, by whom, who gets the kill (`killer`) and whether a meteor or an explosion did it (`cause`), for the list of kills. Never where.
  - `ready` in a snapshot has the team mates whose special is ready, and is not there without one. It is in every snapshot, so who comes back needs nothing more. Nothing ever tells the charge of an enemy: `ready.test.ts`.
  - `starts` in the `start` message says which start of the map each team got, so that a page puts everyone where the server has them.
  - Who is out can watch (`Game.watch`) as long as another person plays: the snapshots go on as before. Their team sees nobody in a bush, because none of it lives. They get no traps at all, and
    not whom one caught unless they see them. While watching, 4 s without a snapshot mean a dead line. Whoever loses the line or leaves then gets the table and the room, not the match. A test in `room.test.ts` checks what they get.
  - `traps` too: all that this team knows about, see `seesTrap`. The page adds and removes nothing itself, so who comes back has them at once. An enemy trap that works never leaves the server. The last number is how long one still takes to be put; it is not sent again while it only counts down.
    The slow is a normal status: the page does not know that it stepped on a trap until the server says so, and that correction fades out like any other.
  - Skeletons: page and server make the same reserve from the slots (`reserve` in `match.ts`), so ids agree and the start message says nothing about them.
    One is there on the page when a snapshot shows it: `OnlineMatch.hasRisen`. Its 'appear' only starts the animation. One that a team cannot see is in no message.
  - A player is the secret key of their device (`src/ui/deviceKey.ts`, one per open tab). The same key gets
    the same place back: 60 s in the room, the whole match in a match. A bot plays the unit of who leaves
    or is silent for 3 s. Never send a key to other players.
  - The host passes on at once when they leave, after 10 s on a lost line, and it does not go back. Guests
    (fake players) are host only while no person is there. The host only sets up teams and bots.
  - A page tells the server when it is hidden and when it is back (`hidden`), such as while its player sends the link to a friend.
    After 15 s (`HIDDEN`) nobody waits for that player any more. They keep their place, and the host role for 60 s, also when the phone
    closes the line meanwhile; then the place too lasts 60 s from there. If a match starts, a bot plays for them until they are back.
  - `src/ui/awake.ts` keeps the screen of a phone on in a room, until nobody has touched it for 5 minutes.
  - A match that the server loses ends without a result: after a restart, such as a deploy, or when an error stops it. `lost` in the room
    message says which match and why, and the page tells its player. `Room.step` catches errors only where someone takes them (`failed`,
    as the Worker does, which logs them): in tests they are thrown.
  - Ready check: `COUNTDOWN` (1 s, `START.room` in `rules.ts`) after everyone who is there is ready, and nobody still plays, the match starts. The match itself then counts down
    `START.count` seconds: `World.startsIn`, and online `begins` in the `start` message, the last step of the count. Who comes back later gets a `tick` past it, so no count.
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
    this PC and plays with the game's `Bot` on the client's copy of the world (`BotView`). It takes places as a friend does, and a champion its team lacks. Options:
    `count=1..7`, `champion=tank`, `name=`, `server=ws://localhost:8787`. Stopping its task leaves
    the node process running on Windows: end it by its process id.
  - `game.ts` plays a `Play` (`src/play.ts`): `OfflinePlay` or `OnlineMatch`. Draw from
    `play.world`, a `WorldView`, never from a `World` directly.

## Server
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
