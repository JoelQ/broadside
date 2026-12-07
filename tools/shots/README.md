# Screenshots

```bash
npm run build
node tools/shots/shots.mjs                 # every scene at every size
node tools/shots/shots.mjs strait --sizes phone
```

Takes the title, the campaign's first story screen, and the opening of every campaign leg (set up the way
the balance harness does, in a brig) at three sizes: `desktop` (1280x720), `phone` (an iPhone SE held
sideways, with touch controls) and `portrait` (the same phone upright, which should ask you to turn it).
Writes `out/shots/<size>/<scene>.png` and `out/shots/index.html` with each scene's sizes side by side.
Exits 1 if the page threw an error, or if a leg's shot looks like the title's or like another leg's (compared as
32x18 grey thumbnails; the same leg sailed from both sides may match). That catches the tool itself drawing the
wrong scene: it once showed the harbour behind the title screen for every leg, because the balance harness stops
the page's frame loop. Needs Playwright, like the balance harness.

For checking the layout rather than looking at it, see the screen check, `tools/ui/`.
