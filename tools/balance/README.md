# Balance harness

Plays whole fights with nothing drawn, to answer balance questions with numbers.

A scripted captain takes the player's helm against the game's own AI (or, in a duel, another scripted captain). A
captain is a route of fight steps: a way of moving (`duel`, `kite`, `hug` the stern, `shadow`, `close` to board,
`bow`), a shot policy (`round`, `chain`, `grape`, `fire`, `combo`) and a boarding policy (`never`, `rush`, `odds`).
The stock captains are in `captains.mjs`.

It runs the game's rules in plain Node, straight from `src/`, one worker thread per core (`tools/sim/`): no build
and no browser. Run a jobs file:

```bash
node tools/balance/run.mjs tools/balance/legs.mjs 4 /tmp/legs.json
```

```bash
node tools/balance/legreport.mjs /tmp/legs.json
```

- `harness.js` runs on top of the game (in Node, or injected into a built page) and exposes `H.leg`, `H.duel`,
  `H.cruise` and `H.replay`.
- `run.mjs` plays a list of fights across every core (`play.mjs`) and prints one line per cell.
- `legs.mjs` is the campaign grid (see Campaign legs below); `matrix.mjs` and `counter.mjs` play hulls one on one.

About 9 campaign legs or 80 duels a second on 4 cores (a built page in Chromium managed about 2 legs a second). With 6 runs per cell each figure is rough (one fight is 17 points), so
confirm anything surprising with a focused jobs file at 20 runs per cell before changing numbers.
The captains are competent, not clever: a result of 0% means "not with these captains", and a
person may do better or worse.

## Seeds, replays and before/after

Every fight is seeded: shot fall, damage, fires, the AI's choices and wind shifts all come from one seeded
source (`src/rng.js`), and every result records its seed. Smoke, sparks and the crew stay on
`Math.random`, so whether anything is drawn never changes what happens.

Each fight also starts from a clean slate, whatever ran before it in the same worker: the harness stops the game's
own frame loop (fights tick the rules directly, with nothing drawn), and resets the one flag that used to carry
over (`G.canBoard`, which let a few fights open with an instant boarding). Runs made before November 2026 could
differ in a few fights in a hundred depending on run order, so don't compare them with newer ones.

- **Replay one fight.** `node tools/balance/replay.mjs <jobs.mjs> <label-regex> <seed> [trace-seconds]`
  plays it again exactly. For a campaign leg it also prints where every ship was every few seconds.
  `SEED=<n>` works with `trace.mjs` too.
- **Compare before and after a change.** Run the same jobs file with the same `SEED` on both versions.
  Run k of every cell is then played on seed `SEED + k`, so each fight faces the same luck both times,
  and `compare.mjs` pairs them up:

```bash
SEED=1000 node tools/balance/run.mjs tools/balance/legs.mjs 4 /tmp/before.json
# change the rules
SEED=1000 node tools/balance/run.mjs tools/balance/legs.mjs 4 /tmp/after.json
node tools/balance/compare.mjs /tmp/before.json /tmp/after.json
```

It lists the cells whose win rate moved, biggest first, with how many fights flipped each way. A fight
that flipped changed because of the rules, not the dice, so a small change shows up with far fewer runs
than comparing two unseeded win rates. It's still the same captains on the same few seeds, so confirm
anything that matters with more runs or a different `SEED`.

### Other versions of the game

`SRC=<checkout>` plays another checkout's `src/` (a `git worktree` of main, say) with this checkout's harness, so
both versions are played the same way. A version from before `tools/sim/` existed can only be played as a build, in
headless Chromium: build it, and pass `DIST=<its dist/index.html>`. That needs [Playwright](https://playwright.dev)
and its Chromium (`npm install --no-save playwright && npx playwright install chromium`). `BROWSER=1` plays this
checkout's `dist/index.html` the same way.

Node and Chromium agree on every fight's result to the last digit nearly always, but not quite always: their maths
libraries round `Math.sin`, `Math.exp` and the like differently in the last bit for a few inputs in a hundred, and
in a long fight that can grow into a different outcome (3 of 674 cells in the parity check below). So compare Node
with Node and a build with a build, as `checks.yml` does; never a Node run with a browser run.

## Trying other numbers without a rebuild

The game puts its tuning tables on `G.dials` (`HANDLING`, `AMMO`, `CAL`, `SAILS`, `HULLS`, `GRADE`, `OFFICERS`, and the
skirmish ladder's `PLAYER_SPEC`, `ENEMIES`, `KITS`). A cell's `dials` changes any number in them for that fight only,
and everything is put back when it ends:

```js
{ label: 'brig v xebec | prep | grape x3', duel: true, ..., dials: { 'AMMO.grape.kills': { mul: 3 } } }
```

- A key is a path into `G.dials`: `'AMMO.grape.hull'`, `'HULLS.sloop.crew'`, `'AMMO.grape.kills.1'`.
- `*` matches every key at that step: `'HULLS.*.crew'` is every campaign hull's crew.
- A plain value replaces what was there. `{ mul: 1.2 }` or `{ add: -3 }` scales or shifts it (a list of numbers too).
- A path that matches nothing stops the run with an error, so a typo can't quietly test the shipped numbers.
- `DIALS='{"AMMO.chain.sail":3}'` on `run.mjs`, `replay.mjs`, `matrix.mjs` or `counter.mjs` applies to every fight, under whatever a cell sets.

Seeds don't move, so a run with dials pairs up with one without in `compare.mjs`, fight by fight. Only numbers in
those tables can be dialled: a loose constant such as `BELOW` has to move into one of them first. Hull numbers reach
legs and duels through `HULLS`.

## Sweeping a number

`sweep.mjs` plays the same seeded fights at every value of one dial and draws each hull's win rate against it:

```bash
LEGS='m2 brothers' node tools/balance/sweep.mjs tools/balance/legs.mjs 'AMMO.grape.kills=x0.5:x2:0.5' --runs 6
```

```bash
HULLS=sloop,xebec node tools/balance/sweep.mjs tools/balance/legs.mjs 'HULLS.*.crew=x0.8,x1,x1.2' 'AMMO.grape.hull=0.3,0.6,1' --only board
```

- Values are a list (`0.1,0.2,0.4`), a range (`0.1:0.5:0.1`), multiples of the shipped number (`x0.5:x1.5:x0.25`,
  where `x1` is the game as it ships), or a JSON list for values that are lists (`'[[1,3],[2,4]]'`).
- `--by` picks what one line is (`hull`, `shipName`, `pirate`, `planName`, `routeName`, `legName`, `label`); the rest
  are averaged into it. `--metric` is `win`, `board` (won by boarding), `guns` or `t` (seconds). `--only` filters
  cells by label; the jobs file's own filters (`LEGS`, `HULLS`, `ROUTES`) work too.
- Two dials give a heatmap per line instead of a chart.
- It writes `out/sweep/<dial>/index.html` (chart, table, and the cliffs: cells that change most between neighbouring
  values, with the fights that flipped) and `data.json`, and prints the table.

Every value plays run k of every cell on seed `SEED + k` (`SEED` defaults to 1000), so a fight that changes outcome
between two values changed because of the number. Read a flat line as "this dial doesn't matter here", a cliff as
"a small change flips the game here", and look for the values where small, middling and big hulls all sit in a band
you like. It costs cells x values x runs fights at about 3 a second: it prints the estimate before it starts.

## How fights were won: fight stories

`STORY=1` makes every fight keep a record: both sides sampled every second, every hit booked to the shot that made
it, the time each side had the other under its guns, and a one-line cause (`captured: her crew boarding 80%, grape
14%`). `story.mjs` turns a run's records into tables and pictures:

```bash
STORY=1 SEED=1000 node tools/balance/run.mjs tools/balance/legs.mjs 4 /tmp/run.json
node tools/balance/story.mjs /tmp/run.json --only brothers
```

- **Wins decided by**: of the damage that decided each win (her crew for a capture, her hull for a sinking or a
  striking), the share done by each cause: the four shots, `burning`, `boarding` (the deck fight and the swivels),
  `other` (rocks, collisions). **Losses decided by** is the same for our side.
- **Alone**: the wins where one cause did at least 80% of it. This is the number for "does grape (or chain) decide
  fights on its own?"
- **Guns bearing**: the share of the fight with only our guns bearing, only hers, both, neither, or boarding, and the
  longest stretch where neither side could fire.
  The record also keeps `contact` (the second either side's guns first bore), `idle` (the share of the fight after that
  with neither bearing: dead time, not counting the approach) and `gauge` (the share each side held the weather gauge).
- `out/story/index.html` has the table, and the first few fights of each cell drawn as strips: hull, sails and crew
  for both ships, what bore, and what shot was loaded (`--fights 3`, `--out`).
- `STORY=1` works with `replay.mjs` too (the record is in its JSON line), and campaign legs keep it as well. Booking
  hits needs a build with `G.onHit` (any build from this change on).

## Is each hull viable, and distinct? The hull matrix

`matrix.mjs` plays every campaign hull against every other, one on one in open water (`H.duel`: Home waters with
the pirate swapped for the defender, in good hands under the game's AI), with 23 captains (`captains.mjs`): the plain plans (`guns`,
`kite`, `hug`, `burn`, `prep` (chain and grape, board at 1.25 to 1), `hugBoard`, `rush`, and for galleys `bow`) and
variants that keep off a stronger boarder (`wary`, `kiteWary`, `hugWary`, `prepWary`) or win the wind first
(`weather`, `hugWeather`, `prepWeather`, `hugBoardWeather`, `bowWeather`).

```bash
node tools/balance/matrix.mjs
```

```bash
node tools/balance/matrix.mjs --hulls sloop,brig,xebec --captains guns,hug,prep --runs 10
```

It answers three questions:

- **Viable?** The row hull's chance of beating the column hull with its best captain, each pair played both ways
  round (half its win as attacker, half its survival as defender), so each side has the scripted captain once. A
  pair under 15% is flagged: the row hull has no real way to win it.
- **How much skill matters.** As attacker, the typical captain (the median of all of hers) against the best. A big
  gap is a matchup where one plan wins and most lose.
- **Identity.** A card per hull: what did the deciding damage in her wins at her best (each shot, burning,
  boarding), the share of her hull damage done raking, the range her hits came from, how fast she wins, her plays
  (the kinds of fight that win her at least half her fights, and against whom), and the same for how she is beaten
  as defender. Hulls whose wins look much alike (fingerprint distance under 0.2) are flagged.

Also a capture table (the best boarding captain's share of fights ended by taking her, and how often she was taken
herself in the attempt): can each hull take each other in a real fight? For the boarding rules alone, with the
seamanship taken out (how many grape rounds and seconds it takes), use `boardlab.mjs`. `out/matrix/index.html` draws it all (hover a cell for every captain's figure); `data.json`
keeps every fight's seed and cause. `DIALS` and `SEED` work as with `run.mjs`. 20 fights per captain per pair by
default (`--runs`), about 15,000 fights, a little over two minutes on 4 cores.

- **Starts**: half of each pair's fights start the usual way, with the defender upwind, and half with the starts
  traded (a duel cell with `flip: true`); `--start usual` or `--start flipped` keeps to one. The start decides a lot,
  since nobody wins the wind back once the fight is on: on the plain captains the great ship is beaten 29% of the
  time from the usual start and 59% from the other.
- The attacker always has the scripted captains and the defender the game's AI, which sails some hulls (the great
  ship) far better than others. That is why the viable table plays each pair both ways round. Read rows, columns and
  cards, not single cells against 50%: even at 20 fights a cell moves 10 to 20 points between seeds.
- What the matrix does not say: anything about the campaign, where the wind, the coast, forts and enemy grades are
  part of each leg. That is `legs.mjs` and `rules.mjs`.

## Counterplay: plan against plan

The hull matrix puts the game's own AI on the defending side, a single plan that never answers anything. A tactic
that beats it can look like a sure win when a captain who saw it coming would counter it: a sloop that gets under a
great ship's stern, say, against a great ship that opens with chain before the sloop gets there. `counter.mjs` gives
both sides a scripted captain and plays every plan against every plan:

```bash
node tools/balance/counter.mjs
```

```bash
node tools/balance/counter.mjs --hulls sloop,flagship --runs 20
```

- **Game**: the row hull's chance of winning when both captains choose well, knowing the other may counter (the value
  of the zero-sum game between their plans, mixed plans allowed). Her best mix and the other side's answer are in
  the tooltips and the pair table.
- **Against the AI**: her best plan against the other hull under the game's AI, which is what the matrix sees.
- **Typical**: every plan against every plan, on average. A big gap to the game value is a matchup that rewards
  choosing well.
- **Hidden counters**: plans that beat the AI at least 60% of the time, and the answer that takes 30 points or more
  off them.

Both ships carry full shot lockers and the starts are traded for half the fights. The side with your helm still
has an edge in a boarding (her grapples bite at once where an enemy's take a few seconds to catch, and her swivel is
heavier), so a hull attacking herself wins well over half the time when boarding decides it: every pair is played
both ways round, which cancels it, and the mirror check prints how big it is. The plans are `captains.mjs` (shared with the matrix), including plans in
phases: a fight step with `until: { foeSails: 0.55 }` (or `t`, `foeCrew`, `foeHull`, `hull`, `crew`) gives way to the
next step as soon as it is met, so `chainOpen` fires chain until her sails are down to 55% and then fights with round
shot. A duel cell with `foeRoute` puts a scripted captain on the defender (through the game's `ship.bot` hook).
About 140,000 fights, 30 minutes on 4 cores, at the default 10 per plan against plan; the max and min over many noisy
plans lean a little optimistic and pessimistic, so confirm a surprising pair with `--hulls` and more `--runs`.

**Incremental runs.** A matchup's value rests on the few plans each side actually uses, so `--from <data.json>` takes
a previous run's output and plays, for each pair, only the plans in each side's mix last time plus the best
runners-up (up to `--keep`, default 5, a side): about 15,000 fights, 4 minutes, where the full run takes 30. The
values come out the same as the full run on the same seeds when nothing has changed. A tuning run plays the full
thing once and then incremental runs as it tries numbers (`DIALS`); each incremental run names the pairs that moved
15 points or more since the run it started from, which is when a full run is due again, since a change can make a
plan it dropped the best one.

```bash
node tools/balance/counter.mjs --out out/counter-full
DIALS='{"AMMO.chain.sail":{"mul":0.5}}' node tools/balance/counter.mjs --from out/counter-full/data.json --out out/counter-try
```

Duels (`H.duel`, both tools) man both ships fully, where Home waters, the first mission, would give your ship only
your 80 hands, and the defender fights to the last instead of striking at 15% hull. Duel results from before 27 November 2026
had both wrong: a great ship or a xebec attacked short-handed (80 of 220 or 135 men), and every defender gave 15% of
her hull away. Don't compare them with newer ones.

## Design rules as checks

`rules.mjs` checks the design rules in `docs/campaign.md` against a legs run, leg by leg, and with a second run on
the same seeds says which rules a change newly broke or now keeps:

```bash
STORY=lite SEED=1000 node tools/balance/run.mjs tools/balance/legs.mjs 2 /tmp/after.json
node tools/balance/rules.mjs /tmp/after.json /tmp/before.json
```

| Rule | Level |
| --- | --- |
| Winnable by at least three kinds of ship (rule 1) | fail |
| Winnable by at least three different routes (rule 1) | fail |
| A route for a heavy ship, a nimble one and an oared or boarding one (rule 5) | fail |
| Running is never the only answer (rule 5) | fail |
| No route works for every ship every time | warn |
| Some ship is in doubt | warn |
| Fights end: under 10% of a leg's fights time out | warn |
| Grape and chain set up wins, never finish them alone (needs fight records) | warn |

A route wins a leg for a hull at 50% of its fights (`WIN=<x>` to change). `--md` prints the Markdown table the pull
request job puts in its summary; `--strict` exits 1 on a broken "fail" rule. `STORY=lite` keeps each fight's record
without its second-by-second samples, which is all the rules need. A rule is a function over one leg's results in
the `RULES` list at the top of the file: add one there when a new design rule is written down.

## The best a captain can do: captain search

The stock captains are a handful of fixed plans, so a 0% means "not with these plans". `search.mjs` tries many more
for one matchup (how she moves, what she fires, whether and when she boards, the range she keeps, and on a leg
which of its routes' waypoints she sails first) and keeps the best:

```bash
node tools/balance/search.mjs duel galley flagship
```

```bash
node tools/balance/search.mjs leg 'm1O' sloop --budget 64
```

Candidates can also open with a first phase (chain until her sails are down, grape until her crew is, fire for 40
seconds...) before the main fight, keep off boarders, win the wind first, or sail `shadow`, and a duel is played half
from each start. `--foe chainOpen,weather` gives the defender those scripted captains (`captains.mjs`) instead of the
game's AI, and scores a candidate by its worst result over them: the search then looks for a plan that holds up
against a captain who answers it, which is the question after `counter.mjs` has found a matchup lost to a counter.

It plays every candidate on 2 seeds, the best quarter on 6, then the best three and every stock plan on 20
(`--seeds 2,6,20`), so most fights go to the promising plans: about 370 fights, a minute and a half, for the
default 48 candidates. Candidates are drawn from `SEED`, so a search repeats exactly. It prints the finalists, the
gap between the best found and the best stock plan, and the best plan's route to paste into a jobs file.

Read a big gap as "the stock captains undersell this hull here" (add the plan as a stock route) or "a tactic nobody
planned for dominates" (look at it with `STORY=1`). The first search found that a galley holding bow-on at close
range beats the great ship 75% of the time, where every stock captain lost all 20 fights. That plan is now the
matrix's `bow` captain.

## Fights a person played: recorded playtests

The playtest build (`npm run build:playtest`) can record a play session and every campaign fight in it. It is off
until you turn it on ("Recording" in the playtest panel or the pause menu). While it is on, a REC chip at the top shows
the session's clock (to line a video up with), and the session log takes down against that clock every screen and
story line shown, every button pressed, every message, pauses, the campaign's state as it moves, every ship once a
second of a fight (`shipCols` names the columns), numbered markers (N, or the chip under REC, flashed on screen) and
typed notes (the Note chip, or the pause menu). Each entry is `[ms since the session began, type, data]`. The session
stays in the browser, across reloads, until "Start a new session"; "Download session" in the playtest panel or the
pause menu saves it all as one JSON file, stamped with the build it was played on (`build`: commit, `+` if `src/`
had changes, time). The panel shows how big it has grown and warns before the browser runs out of room (about 5 MB:
an hour of fighting comes to about 2 MB).

Each fight recording holds the fight from the moment you engage: the seed the
rules run on from then, every ship's state at that moment, then each frame's time step, the rudder and every key
(HUD clicks are recorded as the keys that do the same). Copy one from the pause menu ("Copy this fight so far") or
from the playtest panel's Recorded fights, or use the downloaded session file as it is (it plays every fight in it),
and play it again headless:

```bash
node tools/balance/replay-play.mjs fight.json
STORY=1 node tools/balance/replay-play.mjs fight.json --out /tmp/played.json && node tools/balance/story.mjs /tmp/played.json
DIALS='{"AMMO.round.hull":{"mul":1.5}}' node tools/balance/replay-play.mjs fight.json
```

It reports the outcome against the recorded one, and whether the ship kept to the recorded track (checked every 60
frames). On the same rules it keeps to it exactly: a 55-second fight with hits on both sides replays with no drift.
It plays in Node by default; `DIST=<html>` plays it on a build in Chromium, as a recording made in Chromium will
replay there with no drift at all. With other rules (`DIALS`, `SRC=` another checkout, or `DIST=` an older or newer build) the replay shows where that very fight, played the
same way, would have gone differently. Inputs are replayed blind, so once a fight drifts, later keys land in a
different situation: read the outcome after a drift as a hint, not a verdict. A fight where the playtest controls
(win, heal, unsinkable) were used is marked and won't match.

## Campaign legs

The same harness plays campaign fights. `H.leg(cfg)` sets up one leg of one mission for a given
side and hull and follows a **route**: a list of steps such as "sail to this point", "fight that ship
this way", "board her", "anchor on a spring once in range".

```bash
node tools/balance/run.mjs tools/balance/legs.mjs 4 /tmp/legs.json
```

```bash
node tools/balance/legreport.mjs /tmp/legs.json
```

- `move: 'shadow'` sails as a person sails a small ship against a big one: it never crosses one of her loaded broadsides
  in reach (it darts across a battery that is still reloading) and works round to her stern. The plain `hug` sails
  straight for the stern and takes a broadside on the way, which had the sloop losing every fight to the great ship
  that a careful person wins. Captains `shadow` and `shadowFire`.
- A fight step can also take `keepOff: true` (bear away from a stronger boarder inside 75 yd rather than be grappled)
  and `windward: true` (beat up to a station upwind of her before fighting, whenever she holds the weather gauge).
- `legs.mjs` is the grid: every leg x six hulls x that leg's routes. Filter with `LEGS=<regex>`,
  `HULLS=sloop,brig`, `ROUTES=<regex>`; `FIT=1` fits every ship out fully.
- `legreport.mjs` prints a table per leg and flags any leg that fewer than three kinds of ship, or
  fewer than three routes, can win; it also flags a route that always works.
- How each hull sails on her own (tacks, turning circles, irons, leeway, chases) is `tools/handling/`, drawn as
  pictures with every hull's track laid over each other. The dials are `HANDLING` in `src/ship.js`.
- `drive.mjs` runs a script against the built page with screenshots, for checking flow and looks.

The design rule being checked is in `docs/campaign.md`: no mission is won by one quality alone.
