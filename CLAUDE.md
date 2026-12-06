Credit Claude in commits with only `Co-Authored-By: Claude <noreply@anthropic.com>`. Don't add model names or session links to commits or pull requests.

When showing work to the user for them to try or validate, build with `npm run build:playtest` and share `dist/playtest.html` (for example, published as an artifact), not the public `dist/index.html`. The playtest build lets them jump straight to the mission, fight and ships the change affects; say which ones to pick.

Before asking the user to play anything, run the checks that cover the change (`npm test`, and after a build the screen check and screenshots, plus the balance, handling or map tools if the change touches them), look at the pictures, and fix what they find. Then, when you ask, say what the checks covered and name only what is left for a person to judge (how it feels, looks or reads), so the user's time goes to that.

## Tools

- `npm run map -- <leg>` draws a campaign leg from above and checks its layout (`--png` for images you can look at). Run it after changing any map in `src/missions.js`. See `tools/map/README.md`.
- `npm test` runs the map checker on every leg, and checks that the rules (`src/game.js`) load no drawing code.
- The rules run in plain Node with nothing drawn (`tools/sim/`): `src/game.js` holds the rules and must not import three.js or touch the page; anything seen or heard goes through its view (`src/view.js` in the browser). See `tools/sim/README.md`.
- `node tools/handling/run.mjs` sails standard manoeuvres (tack, wear, irons, beat, lee shore...) with every hull in three winds and draws the tracks laid over each other, plus polar roses and a chase table; `GHOST=<checkout or dist html>` draws a version from before a change dashed underneath. Run it after changing how ships sail (`src/ship.js`, hull numbers in `src/fleet.js`). See `tools/handling/README.md`.
- `tools/balance/` plays fights headless for win rates, in Node from `src/` (no build needed; `SRC=<checkout>` for another version, `DIST=<html>` for a build in Chromium). Every fight is seeded: `replay.mjs` plays one again, and `SEED=<n>` with `compare.mjs` compares before and after a rules change. See its README.
- `node tools/ui/check.mjs [scene]` (after `npm run build`) measures the HUD in every scene at desktop and phone sizes: overlapping or covered pieces, cut-off text, panels that jump, rows that don't apply to the ship. Fails on anything not in `tools/ui/known.json`. Run it after any change to the HUD, screens or what they show. See `tools/ui/README.md`.
- `node tools/shots/shots.mjs [scene]` screenshots the title and every leg's opening at desktop, phone and portrait sizes (after `npm run build`). Use it to check looks and the phone layout.
- `node tools/hulls/model.mjs` checks every hull's numbers in `src/fleet.js` against the hull model (the brig as baseline; guns and crew set mass, mass sets speed, turning, hull and draft, rig sets the wind stats) and draws how far each sits off it. Run it after changing hull numbers. See `tools/hulls/README.md`.
- `node tools/portraits/gallery.mjs` shows every character portrait (`src/portraits.js`) at dialog and bubble sizes. See `tools/portraits/README.md`.
- Every pull request runs `.github/workflows/checks.yml`: map checks, the whole campaign for both sides, screenshots, and every leg played on this branch and on the base branch with the same seeds. Results are in the job summaries and artifacts.
