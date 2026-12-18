# M7: multiplayer with friends

**Status: M7.1 to M7.3 done. M7.4 built, waits for the user's test.** Plan written 2026-12-17, decisions taken the same day.

Friends on phones play together: create a room, share a short code, join, play. Bots fill
the empty places. Modes: duel, teams2v2, ffa. No accounts, no matchmaking.

## Decisions

The user agreed to all four on 2026-12-17, then changed the hosting the same day.

| # | Question | Decision |
|---|---|---|
| 1 | Hosting | ~~Fly.io~~. Changed the same day: no card, free for friends. **Proposed: Cloudflare Durable Objects**, Render free as plan B. Waits for OK |
| 2 | Library | No library for the connection. On Cloudflare: `wrangler` for development; with Render: `ws` |
| 3 | Hiding in bushes forever | After 90 s bushes stop hiding anyone. The real shrinking zone comes later |
| 4 | Public site | Multiplayer only on `main` until M7.3 is done, then "release" |

About 3: `roadmap.md` says the shrinking zone is needed before real multiplayer. People can
hide and never end a match; bots never do. The 90 s rule is small and solves it for now. Bot
free-for-alls last 21 s, the longest of 200 was 43 s, so it rarely matters in a normal match.

## How it works

```
phone                                         server, one Room per code
  touch -> Intent, numbered  ---- 30 Hz --->    queue per player
  predicts its own unit at once                 Match.step() at 30 Hz, bots included
  draws the others 100 ms late  <-- 15 Hz ---   state that this team may see
```

### Server
- Runs the same `src/sim`, unchanged in its rules: one `Match` per room, 30 steps per second.
- Every input is numbered with the step it is for, and each step runs exactly one, so nobody can
  run faster by sending more. Without one it repeats the last movement, without attack or
  special, for up to 0.25 s, then the unit stands. A late tap still attacks; a late step of
  running is dropped. (`src/net/inputQueue.ts`)
- Checks everything it gets: length, finite numbers, movement and aim at most length 1. Limits on
  how many messages per second come in M7.3.
- **Sends each team only what `canSee` allows**, events included, so a hidden enemy is not even in
  the data. Ammo, charge and timers go only to the unit's owner. A test checks it.

### Snapshots
- 15 per second: every second sim step. 20 does not divide 30, so it would come unevenly.
- JSON for now, easy to read while debugging. Binary only if the numbers ask for it.
- Each one also says when the player's last inputs arrived. The client uses that to send just
  early enough: 80% of them should be in time with half a step to spare. (`src/net/timeline.ts`)

### My own unit: prediction
- The phone runs the same `Unit.step` on its own unit as soon as the thumb moves.
- When a snapshot comes, it takes the server's state, repeats the inputs the server has not
  used yet, and compares. A small difference is blended away in about 0.1 s, a big one jumps.
- Predicted: movement, turning, the attack and special starting, ammo, and my own bolts.
- **Not predicted: hits, damage, HP, statuses, charge and death.** Only the server decides those,
  so a hit never has to be taken back. They show up one round trip later.
- Bumping into others is the weak spot, because they are drawn late. Small corrections come from
  there and from stuns, which the client learns about late.

### Everyone else: interpolation
- Drawn 100 ms behind the newest snapshot, between two of them. On a bad connection the delay
  grows a little instead of stuttering; when snapshots stop, units run on for 0.1 s, then wait.
- HP, statuses and hits are shown at the time of the newest snapshot, movements 100 ms later.
- A unit that comes out of hiding appears where it is. It does not slide there from its old place.
- Enemy bolts leave with their shooter and gain those 100 ms back in their first 0.2 s, so they
  hit at the moment the damage shows. My own bolts leave at once and fall back to the server's
  time while they fly. Auto-aim aims at where enemies probably are now, not where they are drawn.

### No rewinding for hits at first
Some shooters check hits against the past, as the attacker saw it. Our bolts are slow enough to
aim ahead anyway, and rewinding makes people get hit behind a rock. The Tank's swing could feel
unfair: at 5 units per second, 250 ms is 1.25 units. If it does, add it for melee only, M7.3.

### What changed in today's code for M7.1

| Where | What |
|---|---|
| `Unit`, `AttackState`, `StatusSet` | Save and load their state |
| `World` | The 90 s rule, and the id of a shot in `shotHit` events |
| `canSee` | Says no to a unit that the server did not send (`Unit.unseen`) |
| `autoAim`, `meleeAssist` | Can aim at where a unit probably is, instead of where it is drawn |
| `game.ts` | Plays a `Play`: `OfflinePlay` here, `OnlineMatch` with a server. Both draw the same way |
| `SmoothPose` | Jumps instead of sliding when something moves more than 2.5 in one step |

Still to do: `Match` must swap a person for a bot and back (M7.3). The fullscreen and
turn-your-phone prompts stop the frames, so online the unit stands still meanwhile; the server
does not wait. A hit stop freezes the animations online, not the clock.

New: `src/net/`, all without DOM or `ws`, so the same files run in the page and on the server.
M7.2 adds `server/main.ts`, a thin shell with the sockets that Vite can bundle.
Playing against bots offline stays as it is, and keeps working without a server.

## Fake lag, from day one
- `?lag=100` adds 100 ms to the round trip, `&jitter=40` up to 40 ms at random, `&stall=2` a pause of
  0.3 s about every 2 s.
- WebSockets never lose or reorder messages; a lost packet makes the next ones wait. The fake
  connection does the same, or it would test a problem we do not have and miss the one we do.
- `?net=local` runs the Room inside the page. With both, the netcode can be tried **on the phone,
  from Netlify, before there is any server**. It also works on top of the real server.
- The `?perf` panel also shows ping, snapshot delay, and how often and how far prediction was
  wrong. "Copy stats" includes them.

## M7.2 on Cloudflare: agreed, step 1 ready

On 2026-12-17 the user changed decision 1: no credit card, it must stay free for friends. So no
Fly.io. Cloudflare Workers with one Durable Object per room, on the free plan. Read on
developers.cloudflare.com the same day (pricing and limits of Durable Objects and Workers, the
WebSocket and lifecycle pages, account creation).

### The free limits that matter

| Limit | Free plan | What uses it here |
|---|---|---|
| Durable Object requests | 100,000 per day | Every message a phone sends. Messages to the phones are free |
| Durable Object duration | 13,000 GB-s per day, at 128 MB: about 28 h awake | A room is awake for its whole match, because the 30 Hz loop is a timer |
| Worker requests | 100,000 per day, apparently a separate count | One per connection, nothing per message |
| Storage | 5 GB, SQLite only | Nothing: rooms keep their state in memory |
| CPU | 30 s per message on the Durable Object page, 10 ms per request on the Workers page | A sim step takes 0.008 ms, so either is plenty |
| Per room | soft limit of 1,000 requests per second | Four players send 128 per second |

Limits reset at 00:00 UTC: 1:00 in Barcelona in winter, 2:00 in summer.

**One unclear point decides it.** For billing, Cloudflare counts 20 incoming WebSocket messages as
one request. The page calls this "billing-only", and the free daily limit is not billing, so it
does not say whether the free 100,000 counts messages or twentieths of them:

| A match with 4 people, each sending | Messages per second | Hours per day if 20 count as 1 | If each one counts |
|---|---|---|---|
| 30 inputs and 2 pings per second, as now | 128 | **4.3 h** | 13 min |
| 2 inputs per message, 15 per second, ping inside | 60 | **9.3 h** | 28 min |
| 3 inputs per message, 10 per second | 40 | 14 h | 42 min |

A duel or a 2 v 2 with fewer people and bots in the rest uses a quarter or half of that. Bots send
nothing. Duration is not the limit: 28 h of open rooms a day.

So **step 1 of M7.2 is a test, before the real server**: a tiny Worker that counts messages, and
a script from this computer that sends about 120,000 messages to it in 20 minutes. If it is still
answering afterwards, 20 count as 1 and Cloudflare fits well. If it stops at 100,000, Cloudflare
gives only about half an hour of four players a day, and the plan B below is better. The test
uses up that day's free requests and nothing else.

The user agreed on 2026-12-18 and asked for 2 inputs per message from the start. Built: a tap
(attack or Special) goes at once, with the input before it if there is one; pings ride on the
inputs in a match and go every 2 s in the menus. Measured with bots, the others are now drawn
180, 273 and 303 ms behind (no lag, `lag=100`, with `jitter=40`), 13 to 29 ms more than
before; corrections stayed the same.

Step 1, the test: `server/worker.ts` has a `Counter` Durable Object, and
`node scripts/count-test.ts wss://christmas-brawl.<name>.workers.dev/count` sends 120,000 game-like
messages in 20 minutes. It also runs a 30 Hz timer on the server for 10 s and reports the gaps.
Locally (`npm run dev:server`) all were counted, and the timer came every 42 ms instead of 33,
which may be Windows; Cloudflare's own will tell.

**Result, 2026-12-18 on Cloudflare: all 120,000 messages counted in 22 minutes, and the server
never refused one, so 20 messages count as one and Cloudflare fits: about 9 hours of four players
a day.** The 30 Hz timer on the server came every 33 ms, at most 33. One caveat: Cloudflare may
enforce the daily limit with some delay, so the first evenings with friends should still watch for
disconnects late in the day.

### When a limit is hit
- Over the requests or duration of a day, further requests "may fail with an error" until
  00:00 UTC: new rooms do not open, and a running match ends with a disconnect. The game then says
  "The server is resting until 1:00", from the error it gets.
- **It cannot cost money.** The free plan is what every account has, sign-up asks only for an
  email and a password, and paying needs an explicit change to the Paid plan ($5 a month) with a
  card. The pages do not say "never charged" in so many words; with no card on the account there
  is nothing to charge.

### How it is built
- `src/sim` and `src/net` stay as they are: no Cloudflare, Node or DOM in them. The Room already
  takes a `send` per seat and a `step()`.
- New `server/worker.ts`, about 150 lines: the Worker sends `/room/ABCD` to the Durable Object
  named ABCD. The object holds one `Room`, accepts WebSockets with the Hibernation API
  (`ctx.acceptWebSocket`), and runs `room.step()` 30 times per second only during a match.
- Between matches (room screen, champion choice, result) no timer runs, so the object
  hibernates after 10 s and costs no duration while the phones stay connected.
- The page stays on Netlify and connects to `wss://christmas-brawl.<name>.workers.dev`. That
  address is public anyway; no secret goes into the repo.
- New development dependency: `wrangler`, Cloudflare's tool to run and deploy. It replaces `ws`,
  `@types/ws` and `@types/node` from the old plan, which are not needed at all now.
- `npx wrangler dev` runs the same Worker on this computer, so the phone on the Wi-Fi can test it.
- Risk: Cloudflare picks where a room runs; "Western Europe" is only a hint. From Barcelona that is
  likely Paris, Frankfurt, Amsterdam or Madrid. The first real ping will tell.
- Risk: a 30 Hz timer inside a Durable Object is unusual. The test of step 1 also measures how
  evenly the steps come.

### What the user does once
1. Open https://dash.cloudflare.com/sign-up, enter an email and a password, Create Account, and
   confirm the email. No card. If it ever asks for one, stop there and tell Claude.
2. Nothing to set up in the dashboard: every account starts on the Workers Free plan.
3. In this folder, after Claude has added the Worker:
   - `npx wrangler login`: a browser page opens, Allow. The login stays on this computer, never in the repo.
   - `npm run deploy:server` (`wrangler deploy`). The first time it asks for a workers.dev name,
     such as your nickname; the address becomes `https://christmas-brawl.<name>.workers.dev`.
4. Afterwards Claude can deploy with the same command, because the login stays on this computer.
   Deploying ends running matches, so it is done by hand, not on every push.

### Plan B: Render, free
A normal Node server with `ws`, in Frankfurt. Free: 750 hours a month, so it is always on if
nothing else runs there. It sleeps after 15 minutes without visitors and then **takes about a
minute to wake**: the first friend waits on the room screen. Traffic: 5 GB a month included; at
10 KB per second per player that is about 35 hours of four players a month. Whether sign-up needs
a card was not checked yet; it must be before choosing it. No limit per message, so the
inputs could stay at 30 per second.

### M7.2 as built
- "With friends" in the menu: a name, then **New room** (a random code of 4 letters without I
  and O) or a code. The link `?room=ABCD` opens the same screen with the code filled in.
- The room screen: mode (host only, and only modes everyone fits in), the teams with names and
  champions, Bot in the free places, a tap on a team with room moves you there, champion pick,
  Start (host) and Send link (the phone's share sheet, or copy). A third person in a duel turns
  it into a free-for-all.
- After a match: the host gets Rematch and Room, the others Room. Rematch pulls everyone in,
  also from the room screen. ✕ in a match goes back to the room; the unit stands still.
- A lost line: the room screen says so and tries again after 1, 2, 4, 8, then every 10 s. A
  line that does not open within 8 s counts as lost. Back in, a player is new (M7.3 rejoins).
- Costs: no timer between matches, so the room hibernates after 10 s and costs nothing while
  phones wait in it; keep-alives every 30 s are answered by Cloudflare without waking it. A match
  without any input for 60 s ends, so locked phones do not keep it awake.
- Measured from this computer to Cloudflare: ping 83 ms, 0 corrections.

## Hosting: the first comparison

Fly.io was the first choice and is dropped: it needs a card. Kept for the numbers.


Measured with 200 bot free-for-alls on this computer: 0.008 ms per sim step, bots included, of the
33 ms there are. A snapshot is about 200 bytes of JSON for the others, plus about 450 for the
player's own unit, complete. M7.1 measured 10 to 11 KB per second per player, downwards. A shared server is much slower, but CPU is
no problem, and neither is 256 MB for a few rooms.

Estimated traffic: four phones use about 160 MB per hour, so 20 evenings of 2 hours are about
6 GB a month: 12 cents at Fly.io. Binary messages could make it a third, if it ever matters.

Prices without tax, read on the providers' own pages on 2026-12-17:

| | Fly.io | Render | Cloudflare Durable Objects |
|---|---|---|---|
| EU region | **Paris**, also Amsterdam and Frankfurt. Madrid is no longer listed | Frankfurt | "Western Europe" is only a hint, not a promise |
| Free | $5 of usage per month, card needed | 750 h and 5 GB per month | 100,000 requests and 13,000 GB-s per day |
| When nobody plays | Sleeps, wakes in about 2 s | Free: sleeps after 15 min, **wakes in about 1 min** | Nothing runs |
| Always on | $2.49 per month | $7 per month | Not needed |
| Traffic | $0.02 per GB | 5 GB included, then $0.15 per GB | Not charged |
| **A few friends, per month** | **$0**, inside the $5 | $0 with the slow start, $7 without | $0, up to about 4.5 h of four players a day |
| Code | Normal Node, a small Dockerfile | Normal Node | Made for Cloudflare only, harder to move |
| Watch out | No hard limit: above $5 the whole month is billed, at normal prices | A minute of waiting after tapping a link | Over the daily limit, it stops until midnight UTC |

**Was the suggestion: Fly.io in Paris.** It is the closest to Barcelona, it wakes while the room screen
loads, and the server stays a normal Node program, so moving to Render later is easy.
- Exactly one machine. Fly may create two by default, and then friends with the same code
  could land on different ones.
- **Stops when idle**, in `fly.toml`: `auto_stop_machines = "stop"`, `auto_start_machines = true`
  and `min_machines_running = 0`. Fly stops it a few minutes after the last connection closes;
  an open WebSocket counts as traffic, so it never stops during a match. The first visit wakes
  it in about 2 s, while the room screen loads. "suspend" wakes faster and is worth trying.
  A stopped machine costs only its disk: $0.15 per GB per month.
- **Spend alert:** in the Fly.io dashboard, Billing, the Spend Alert card: enter a whole dollar
  amount and Save. Or `fly billing alert set 3`. Suggested: **$3**, so the emails come at $2.70
  and $3, before the $5 of free usage run out. It counts usage before credits, so it can email
  even when the $5 cover everything. It only warns: it stops nothing and caps nothing.
- Going over $5 in a month moves the account to the Developer plan, and that whole month is billed
  at normal prices. With one stopping machine this should not happen.
- Deploying ends running matches, so it is done by hand, not on every push.
- A small own server, such as Hetzner, is about 6 euros a month according to reviews (not checked
  on their page) and needs updates and certificates by hand. Not worth it here.

## Library

| | Plain WebSockets (`ws`) | Colyseus 0.18 |
|---|---|---|
| What it is | Only the connection. No dependencies of its own | A framework for rooms |
| We get | Full control, small messages made for our sim | Rooms, reconnecting, state sync, per-player visibility, and since August 2026 prediction |
| We write | Rooms, codes, reconnecting, snapshots: a few hundred lines | The whole world state a second time, as Colyseus schema classes |
| In the browser | Nothing: every browser has WebSockets | Its SDK, plus four to six packages |
| Risk | Our own bugs | Prediction is four months old; 1.0 comes next and may change things |

**Suggestion: `ws`.** The hard part is prediction with our own `Unit.step`, which we have to
get right in both cases. What Colyseus saves is the easy part, and it costs a second copy of the
state. If rooms turn out to be harder than expected, the Room has its own file and can still move.

WebSockets run over TCP, so on a bad mobile connection one lost packet stops everything for a
moment. Alternatives without this (WebRTC, WebTransport) are much more work. Start simple; the
connection sits behind one small interface, so it can be replaced.

## Rooms

1. Menu: "Play with friends", then **Create** or **Join**.
2. Create shows a code of 4 letters, without ones that look alike, and a **Share** button. It sends
   a link with the code in it, so friends only tap it in WhatsApp.
3. In the room everyone picks a champion, and in 2 v 2 a team. A short name is optional, stored
   only on the phone. Bots show in the empty places.
4. The host picks the mode and starts. Modes with too few places for the people there are off.
5. After the match everyone is back in the same room, and the host starts the next one. Who is out
   early in a free-for-all sees the result and waits in the room.

At most 4 people. Who joins during a match waits in the room for the next one. Wrong codes are
limited per connection, so nobody can try them all.

## When something goes wrong

| What | What happens |
|---|---|
| Short hiccup | Under 0.25 s the unit keeps running, then it stands still |
| Nothing heard for 3 s (tunnel, call, other app) | **A bot takes over the unit.** The match never waits |
| Back again | The phone reconnects by itself with a secret key it kept, gets the whole state and takes the unit back from the bot. Also after closing the tab by accident |
| Unit died meanwhile | Back to the room, or watching the team mate |
| Leaves on purpose | The bot keeps the unit until the end; the place is free afterwards |
| Place kept for | The whole match, then 1 minute. In the room 1 minute |
| **Host leaves** | Nothing happens to the match: the server runs it, not the host's phone. The next person who joined becomes host, after 10 s if it was only a lost connection. It does not go back |
| Everyone gone | The code works for 10 more minutes |
| Server restarts | Rooms are in storage: everyone gets back in by themselves. Only the running match is lost |
| Old version open | Client and server compare versions, and the phone says "Reload the page" |

## Milestones
Three steps. Each ends with build, tests, a push to `main` and a test on the user's phone, then
waits for the OK.

### M7.1 The online game in the page, with prediction: DONE, phone test GO
Room, messages, snapshots without hidden enemies, interpolation, prediction of the own unit and
its shots, fake lag, numbers in the `?perf` panel. All in `src/net`, no server yet.
- **Phone:** `?lag=100` must feel almost like offline. This is the go or no-go.
- Measured with bots, 30 free-for-alls of 15 s per row, Tank running in circles and attacking:

| Line | Corrections per 10 s | Late inputs | Others drawn behind me |
|---|---|---|---|
| none | 0.2, all after a stun | 0% | 167 ms |
| `lag=100` | 0.3, after stuns and bumps | 0% | 244 ms |
| `lag=100&jitter=40` | 0.5 | 0% | 285 ms |
| `lag=100&jitter=40&stall=2` | 3 | 9% | 295 ms |
| `lag=200&jitter=40` | 1 | 0% | 393 ms |

  "Behind" is how far the others are drawn behind the player's own unit: the round trip, the
  100 ms of delay, and the head start of the inputs. Without any lag it is 167 ms, because the
  own unit runs ahead of the server by its inputs that are on their way.

### M7.2 Real server and rooms: BUILT 2026-12-18, waiting for the two-phone test
Cloudflare, see "M7.2 on Cloudflare" above: first the test of how messages count, then rooms
with a code of 4 letters, a share link, champions, teams, modes, bots and rematch. The user makes
the Cloudflare account first.
- **Phone:** send a friend the link and play three matches in a row, on Wi-Fi and on mobile data.
  Copy the stats: this gives the first real ping.

### M7.3 Lobby, disconnecting, feel and fairness: DONE
- **One lobby** instead of fixed modes: 2 to 8 places, free-for-all or teams of 2 or 3, bots per place. The
  same screen without a room plays offline. Alone in a room also plays offline.
- **Rejoining**, as in the table above. A match with whoever left goes on with a bot.
- **Others ran in small jumps.** Measured on the live server: its 33 ms timer skipped a step every 3 s, and
  the client had only 33 ms in reserve. Now each step has its own time (the longest gap between
  snapshots went from 100 ms to 71), and the client slides back from a wrong guess instead of jumping.
- **Enemy bolts** that come at your unit are drawn in your time.
- The Tank's swing against the past is **not** done: the first real test felt fair without it.

**Cloudflare budget**, 2 million messages from players per day. Measured with 8 players on the live server:
15.2 messages per second for each one still fighting, none after their result.

| Players in the match (people, not bots) | All fight until the end | Free-for-all, where people drop out |
|---|---|---|
| 4 | 8.7 h of play per day | about 10 h |
| 6 | 5.8 h | about 7 h |
| 8 | 4.3 h | about 5 h |

Since M7.4 team modes are near the first column, because the dead come back. Only time in matches counts, not the lobby. The day starts at 00:00 UTC. Time awake allows about 28 h.

### M7.4 Home screen, ready check, team respawn: BUILT, waits for the user's test
See [progress.md](progress.md). The countdown uses the room's alarm, so the server may sleep while people get ready.

## Risks
- **Mobile data.** The ping is not known until M7.3. If it is often above about 150 ms, hits will
  feel late whatever we do. The fake lag shows how that feels before paying for anything.
- **Frame rate.** Measured on the phone with the cartoon look: 90 fps on high, the screen's maximum.
  Online costs about 0.2 ms more JavaScript per frame on the computer.
- **Cheating.** The server decides everything and hides what is hidden, which is enough among friends.
  An auto-aim program would still be possible.

## Not in M7
Accounts, matchmaking, chat, people watching, the shrinking zone, power-ups, and saving match
stats on a server.

## Sources
- Cloudflare: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), [lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [account](https://developers.cloudflare.com/fundamentals/account/create-account/)
- Fly.io: [billing and spend alerts](https://fly.io/docs/about/billing/), [cost management](https://fly.io/docs/about/cost-management/), [prices](https://fly.io/pricing/), [regions](https://fly.io/docs/reference/regions/), [sleeping and waking](https://fly.io/docs/launch/autostop-autostart/)
- Render: [prices](https://render.com/pricing), [free plan](https://render.com/docs/free), [regions](https://render.com/docs/regions)
- Cloudflare: [prices](https://developers.cloudflare.com/durable-objects/platform/pricing/), [location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- [Colyseus 0.18](https://colyseus.io/blog/colyseus-018-is-here/)
- [Hetzner review](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/)
