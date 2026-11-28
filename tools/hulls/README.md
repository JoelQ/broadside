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
node tools/hulls/model.mjs --ratio 2        # guns cost twice as much mass as crew, instead of fitting it
node tools/hulls/model.mjs --ratios 1,2,4   # the ratios compared in the sweep table
```

**The ratio** (how much more mass guns cost than crew) is the model's one design choice. By default the tool fits
it to today's numbers, which describes them but doesn't say they are right. `--ratio` sets it instead, and only
the overall scale is fitted. Every run also prints a sweep: each ship's predicted mass at several ratios, with
the ratio also given as how many men one medium gun weighs as much as. A higher ratio makes crew cheap, so
boarders stay light and shooters pay more.

It fits `a`, `c` and the powers to the ships inside the model (sloop, brig, xebec, merchantman), then shows
how far every ship's stats sit from what the model predicts. More than 10% off is flagged. The great ship is the
boss: she is judged against the line but left out of the fit, so the tool says how far she is allowed off it. The
galley and galliot get their way from oars and break the rules the model rests on, so they are shown greyed and
not judged.

A ship off the line is not a bug. It is either part of her identity (the xebec's thin hull and shallow draft) or a
stat that has drifted from it. Use it after changing hull numbers to see which.

With four ships fitted, the fit is loose: treat a few percent either way as noise. The wind table compares each
ship with the average for her rig, which only says something once two ships in the model share a rig.

Nothing is simulated and nothing in the game changes: it reads the numbers and draws `out/hulls/index.html`
(the chart and both tables) and `out/hulls/data.json`.
