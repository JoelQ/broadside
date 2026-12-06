# Watching the game over time

Two tools for what a single screenshot can't show: things that play out over seconds.

## The watch tool

```bash
npm run build
node tools/watch/watch.mjs broadside                        # a named moment (tools/ui/scenes.mjs), 8 s at 5 fps
node tools/watch/watch.mjs trouble --for 12 --size phone
node tools/watch/watch.mjs --leg m2:islets:venice --hull sloop --captain hug --at 40 --for 10
node tools/watch/watch.mjs broadside --keys "e@1,2@3,q@4"    # tap keys at those seconds (space for the spacebar)
```

Sets the moment up the way the screen check does: a scripted captain sails the leg in, then the tool films it. The captain keeps the helm while filming, so the fight goes on; `--hands-off` takes it away. With `--leg mission:leg[:side]` a captain from `tools/balance/captains.mjs` sails in for `--at` seconds, or `--until bears` (her broadside bears within 200 yds) or `--until near:150`.

Writes `out/watch/<name>/`:

- `frames/NNNN.png`: every frame.
- `sheet.png`: up to 24 frames on one sheet, each stamped with its time (red if the HUD disagreed with the rules). This is the one to look at.
- `timeline.txt`: per frame, the rules' numbers (state, hulls, crews, speed, target and distance, clock), what changed on the HUD since the last frame, and what came up in between (messages, floaters, screens, the coach, sounds).
- `trace.json` and `events.json`: the same, whole.
- `watch.mp4` (if ffmpeg is installed) and `index.html`: a flipbook with the HUD's readings beside each frame.

Every frame's HUD is checked against the rules (`agree.js`): the panels' numbers, speed, the target's name and distance on her marker, the timer and the objective, and ships' markers naming ships in the fight. A panel is redrawn every fourth step, so a number passes if it matches any of the last few steps. A disagreement is listed in `timeline.txt` as `WRONG`, and the tool exits 1.

`--selftest` films the broadside with her panel misnamed and a marker for a ship that isn't there, and fails unless both are found. CI runs it, then films the broadside, trouble, galley and melee moments (the `watch` artifact).

`look.js` runs in the page: `look()` reads one frame, `listen()` notes messages, screens and sounds, `play(n)` steps and keeps the last few steps' numbers.

## The truth checks

```bash
node tools/watch/truth.mjs               # every leg, every route in tools/balance/legs.mjs, in about 25 s
node tools/watch/truth.mjs m3 --hull galley
node tools/watch/truth.mjs --selftest    # plants a timer that never ends and a stranger in the objective
```

Plays every campaign leg by each of its routes, headless in Node (no build), and checks once a second what the game tells the player. It fails when:

- a timer is still up after its event was due;
- a timer has no words, or its bar is not a number;
- the objective or the timer names a ship that is not in this fight;
- the target stays on a ship that is out of the fight while others still fight.

It runs in CI with the map checks.
