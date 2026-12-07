# The screen check

```bash
npm run build
node tools/ui/check.mjs                         # every scene at desktop, small phone and big phone
node tools/ui/check.mjs fight --sizes phone     # scenes matching a pattern, at some sizes
node tools/ui/check.mjs --accept                # write today's failures into known.json
node tools/ui/check.mjs --selftest              # break one of everything on purpose: the check must find it all
```

Puts the built game (`dist/index.html`, or `--html` another build) in each scene and measures the page instead of
looking at it. Scenes: the title, the first story screen, both home ports (a full stable and all officers, with a
shop open and a ship compared), the opening of every campaign leg, and the busy moments of a fight: the coach, an
approach with someone speaking, a broadside, alongside, trouble (fire, a battered hull, two messages), a galley
sprinting in a calm, a fort as the target, the melee, paused, won and lost. Fight scenes are sailed in by a scripted
captain (the balance harness), then a second is drawn.

Each scene is measured six times a moment apart (`measure.js`, run in the page). It **fails** on:

- **overlap**: two HUD pieces drawn over each other (the band along the top, what sits under your ship, guns, the shots round FIRE, objective, coach, messages, touch buttons, port panels, a card);
- **off-screen**: a HUD piece or a control not wholly on the screen (in a story screen that scrolls, below the fold is fine);
- **covered**: a control whose middle, tapped, lands on something else;
- **clipped**: text cut off, or a box that scrolls sideways;
- **spills**: text or a control sticking out of its panel;
- **jumps**: a panel changing size by more than 6px between the six looks;
- **wrong-stat**: a row or control that does not apply to the ship: Sails on a galley, Oars on a brig, a Hull row
  on a fort (in the band too), bow or stern guns she does not have, the melee strip outside a boarding.

It **warns** on taps under 40px on a phone, text under 11px, a ship's name, her marker or a shop's sign under a
panel, and a story screen taller than the screen.

`known.json` lists the failures that are already there, so the check passes on main and fails on a change that
makes something new go wrong. Fixing one prints `GONE`: take it out of the list. `--accept` rewrites the list
from what it finds, for when a failure is understood and is not going to be fixed now.

`--selftest` plays one broadside with every kind of failure planted (a panel moved over another, an Oars row on a
brig, a name too long for its panel, a sheet over every control, the guns panel jumping) and fails unless the check
finds each one, so a change to the check that blinds it shows up. CI runs it before the real check.

Writes `out/ui/report.json` and `out/ui/index.html`, every scene's pictures with each finding boxed (red new, dull
red known, yellow a warning) and listed underneath. Exits 1 on a new failure or a page error.

What it cannot judge: whether something looks good, reads well or feels right; whether a number on screen is the
true one (that is the truth checks' job); and anything that only happens over time, like a message that comes too
late. Those still need a person, or the watch tool.
