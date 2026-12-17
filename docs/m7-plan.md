# M7: multiplayer with friends

**Status: a plan, waiting for the user's OK. Nothing here is built.** Written 2026-12-17.

Friends on phones play together: create a room, share a short code, join, play. Bots fill
the empty places. Modes: duel, teams2v2, ffa. No accounts, no matchmaking.

## Decisions for the user

| # | Question | Suggestion |
|---|---|---|
| 1 | Hosting | Fly.io, Paris. Needs an account and a card, made by the user |
| 2 | Library | `ws` on the server, nothing new in the browser. Plus `@types/ws` and `@types/node` for development |
| 3 | Hiding in bushes forever | After 90 s bushes stop hiding anyone. The real shrinking zone comes later |
| 4 | Public site | Multiplayer only on `main` until M7.6 is done, then "release" |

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
- Each step takes one Intent per player from a short queue. Never two, so nobody can run faster
  by sending more. If the queue is empty it repeats the last movement, without attack or
  special, for up to 0.25 s. If it grows too long, it drops the oldest movement but keeps taps.
- Checks everything it gets: size, rate, finite numbers, movement and aim at most length 1.
- **Sends each team only what `canSee` allows**, events included, so a hidden enemy is not even in
  the data. Ammo, charge and timers go only to the unit's owner.

### Snapshots
- 15 per second: every second sim step. 20 does not divide 30, so it would come unevenly.
- JSON at first, easy to read while debugging. Binary only if the numbers ask for it.
- Each one has the number of the last Intent the server used, which prediction needs.

### My own unit: prediction
- The phone runs the same `Unit.step` on its own unit as soon as the thumb moves.
- When a snapshot comes, it takes the server's state, repeats the Intents the server has not
  seen yet, and compares. A small difference is blended away in about 0.1 s, a big one jumps.
- Predicted: movement, turning, the attack and special starting, ammo, and how my own bolt looks.
- **Not predicted: hits, damage, HP, statuses, charge and death.** Only the server decides those,
  so a hit never has to be taken back. They show up one round trip later.
- Bumping into others is the weak spot, because they are drawn late. Expect small corrections there.

### Everyone else: interpolation
- Drawn about 100 ms in the past, between two snapshots. On a bad connection the delay grows a
  little instead of stuttering.
- A unit that comes out of hiding appears where it is. It does not slide there from its old place.
- Enemy bolts fly straight, so they can be drawn closer to the present. If not, a bolt seems to
  hit where I no longer am. Tuned in M7.6 on real phones.

### No rewinding for hits at first
Some shooters check hits against the past, as the attacker saw it. Our bolts are slow enough to
aim ahead anyway, and rewinding makes people get hit behind a rock. The Tank's swing could feel
unfair: at 5 units per second, 150 ms is 0.75 units. If it does, add it for melee only, M7.6.

### What has to change in today's code

| Where | What |
|---|---|
| `Unit`, `AttackState`, `StatusSet` | Save and restore their state. Some of it is private today |
| `Match` | Swap a person for a bot and back during a match |
| `canSee` | The 90 s rule, if decision 3 is a yes |
| `MatchView` | Show units that come and go, and take what is visible from the server |
| `game.ts` | A hit stop may freeze the picture but not the online clock. No restart key online. The fullscreen and turn-your-phone prompts cannot pause an online match |
| `FixedClock` | Online, the phone's clock has to follow the server's, a little faster or slower |

New: `src/net/` (messages, connection, prediction, and the Room, all without DOM or `ws`) and
`server/main.ts`, a thin shell with the sockets. Vite already here can bundle it.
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

## Hosting

Measured with 200 bot free-for-alls on this computer: 0.008 ms per sim step, bots included, of the
33 ms there are. A snapshot is about 200 bytes of JSON. A shared server is much slower, but CPU is
no problem, and neither is 256 MB for a few rooms.

Estimated traffic: four phones use about 80 MB per hour with overhead, so 20 evenings of
2 hours are about 3 GB a month.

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
| Watch out | No hard limit: above $5 it bills the card | A minute of waiting after tapping a link | Over the daily limit, it stops until midnight UTC |

**Suggestion: Fly.io in Paris.** It is the closest to Barcelona, it wakes while the room screen
loads, and the server stays a normal Node program, so moving to Render later is easy.
- Exactly one machine. Fly may create two by default, and then friends with the same code
  could land on different ones.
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
| Place kept for | The whole match, then 2 minutes |
| **Host leaves** | Nothing happens to the match: the server runs it, not the host's phone. The next person who joined becomes host, after 10 s if it was only a lost connection. It does not go back |
| Everyone gone | The room closes after 2 minutes |
| Server restarts | Rooms live in memory and are lost. Everyone sees "The room has closed" and the menu |
| Old version open | Client and server compare versions, and the phone says "Reload the page" |

## Milestones
Each ends with build, tests, a push to `main` and a test on the user's phone, then waits for the OK.

### M7.1 The online game without a server
Messages, Room, snapshots with hidden enemies left out, interpolation, fake lag, all in the page.
- **Phone:** `?net=local` should play like today, except that the own unit reacts slightly late.
  `?net=local&lag=100` should feel bad. That is the old prototype, and what M7.2 has to beat.
- Tests: a hidden enemy is in no message; the same Intents give the same match as offline; bad
  messages are refused.

### M7.2 Prediction
- **Phone:** `?net=local&lag=100` should feel almost like offline. Compare with `&lag=0` and with
  `&jitter=40&stall=2`, and copy the stats.
- Tests: without lag nothing is ever corrected; with lag the unit ends where the server says; no
  attack is lost or done twice.
- **This is the real go or no-go.** If it does not feel good here, it will not with friends.

### M7.3 A real server
Fly.io, `ws`, one room per code in the address, no lobby yet. The user makes the account first.
- **Phone:** phone and computer, then two phones, in the same match with `?room=TEST`, on Wi-Fi and
  on mobile data. Copy the stats: this gives the first real ping.

### M7.4 Rooms
Create, share, join, champion, team, mode, bots, rematch.
- **Phone:** send a friend the link and play three matches in a row without touching the address bar.

### M7.5 Disconnecting
The whole table above.
- **Phone:** switch to another app for 10 s, use flight mode, close the tab and come back, and let the
  host leave during a match.

### M7.6 Feel and fairness
Enemy bolts closer to the present, melee rewinding if needed, the 90 s rule, limits on rooms and
messages. One log line per match, as a first step to the match stats in `roadmap.md`.
- **Phone:** an evening with friends. Then "release", if the user says so.

## Risks
- **Mobile data.** The ping is not known until M7.3. If it is often above about 150 ms, hits will
  feel late whatever we do. The fake lag shows how that feels before paying for anything.
- **Frame rate.** There is still no fps number from the phone with the cartoon look. Prediction adds
  a little work per snapshot, so "Copy stats" on high and low should come before M7.1.
- **Cheating.** The server decides everything and hides what is hidden, which is enough among friends.
  An auto-aim program would still be possible.

## Not in M7
Accounts, matchmaking, chat, people watching, respawns, the shrinking zone, power-ups, more than 4
players, and saving match stats.

## Sources
- Fly.io: [prices](https://fly.io/pricing/), [regions](https://fly.io/docs/reference/regions/), [sleeping and waking](https://fly.io/docs/launch/autostop-autostart/)
- Render: [prices](https://render.com/pricing), [free plan](https://render.com/docs/free), [regions](https://render.com/docs/regions)
- Cloudflare: [prices](https://developers.cloudflare.com/durable-objects/platform/pricing/), [location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- [Colyseus 0.18](https://colyseus.io/blog/colyseus-018-is-here/)
- [Hetzner review](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/)
