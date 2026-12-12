# Hull model

Checks the hull numbers in `src/fleet.js` against one simple model of what a ship is:

- **The brig is the baseline.** Every other ship pushes her guns and crew one way or the other.
- **Guns and crew decide her mass**, and guns weigh more than men: mass = 1 + a × (guns − 1) + c × (crew − 1),
  with guns measured as broadside weight (number of guns × calibre damage, bow guns included) and everything
  relative to the brig.
- **Mass decides the size stats:** speed, turning, hull and draft, each a power of mass.
- **Rig decides the wind stats:** how close she points, how much wind her rig catches, how well her keel grips.

```
node tools/hulls/model.mjs                  # tables on the terminal, chart and data in out/hulls/
node tools/hulls/model.mjs --out <dir>
SRC=<checkout> node tools/hulls/model.mjs   # another version's src/
node tools/hulls/model.mjs --ratio 2        # guns cost twice as much mass as crew (default 3)
node tools/hulls/model.mjs --ratio fit      # fit the ratio to today's numbers instead
node tools/hulls/model.mjs --ratios 1,2,4   # the ratios compared in the sweep table
GHOST=<checkout> node tools/hulls/model.mjs  # that version's hulls drawn faintly underneath, arrows to where they moved, and a table of changed numbers
```

**The ratio** (how much more mass guns cost than crew) is the model's one design choice. The default is 3: crew
is cheap so boarders stay light, guns are dear so shooters pay, and the xebec should come out a little lighter
than the brig. Only the overall scale is fitted. `--ratio fit` fits the ratio to today's numbers instead, which
describes them but doesn't say they are right. Every run also prints a sweep: each ship's predicted mass at several ratios, with
the ratio also given as how many men one medium gun weighs as much as. A higher ratio makes crew cheap, so
boarders stay light and shooters pay more.

It fits `a`, `c` and the powers to the ships inside the model (sloop, brig, xebec, merchantman), then shows
how far every ship's stats sit from what the model predicts. More than 10% off is flagged. The great ship is the
boss: she is judged against the line but left out of the fit, so the tool says how far she is allowed off it. The
galley and galliot get their way from oars and break the rules the model rests on, so they are shown greyed and
not judged.

**Identity zones.** Each hull in the model has a zone, a range of guns and crew (as multiples of the brig's) she
must stay within: the sloop low on both (mobility), the xebec high crew and low guns (boarder), the merchantman
high guns and no more crew than the brig (shooter), the great ship high on both (boss), the brig near the middle
(all-rounder). They are in `ZONES` at the top of `model.mjs`. They pin down only what she is made of, and leave
calibre against number of guns, hull, rig and everything else free. No two zones overlap. A ship that leaves her
zone is flagged: that is allowed, but it changes who she is, so it should be a decision.

**Distinctness.** Every pair of hulls is measured apart in doublings of guns and crew (log2, straight-line). Under
0.5 (about 1.4x in one stat) they are too alike. Pairs with a ship outside the model are listed but not judged.
The chart's axes are on the same doubling scale, so distances read true.

These cover one layer of identity, what a ship is made of. How she actually wins (boarding, out-shooting,
mobility) is the other layer, and belongs to the fight tools. Identities that don't live in guns and crew (the
galley's oars, rig, draft, a kind of shot) aren't seen here.

A ship off the line is not a bug. It is either part of her identity (the xebec's thin hull and shallow draft) or a
stat that has drifted from it. Use it after changing hull numbers to see which.

With four ships fitted, the fit is loose: treat a few percent either way as noise. The wind table compares each
ship with the average for her rig, which only says something once two ships in the model share a rig.

Nothing is simulated and nothing in the game changes: it reads the numbers and draws `out/hulls/index.html`
(the chart and both tables) and `out/hulls/data.json`.
