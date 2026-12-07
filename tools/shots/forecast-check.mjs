// Does the HUD's gun forecast (hudlab.js forecast) call duels right? Plays one hull against another with round shot
// and no boarding, reads the forecast at the first tick, and counts how often its call matches who won.
//   node tools/shots/forecast-check.mjs [seeds]
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const seeds = +(process.argv[2] || 3);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(here, '../../dist/playtest.html')).href);
await page.waitForTimeout(400);
await page.addScriptTag({ content: readFileSync(path.join(here, '../balance/harness.js'), 'utf8') });
const rows = await page.evaluate((seeds) => {
  const hulls = ['sloop', 'brig', 'xebec', 'merchantman', 'galliot', 'galley'], out = [];
  let f0 = null; const t0 = G.tick;
  G.tick = (...a) => { if (!f0 && G.enemy && G.state === 'battle') f0 = G.hudForecast(G.player, G.enemy); return t0(...a); };
  for (const a of hulls) for (const b of hulls) { if (a === b) continue;
    for (let seed = 1; seed <= seeds; seed++) {
      f0 = null;
      const r = H.duel({ a, b, seed, route: [{ kill: 'all', move: 'duel', ammo: 'round', board: 'never' }], foeStock: { chain: 0, grape: 0, fire: 0 } });
      out.push({ a, b, seed, o: r.o, how: r.how, q: f0 && f0.gq });
    } }
  return out;
}, seeds);
await browser.close();
let right = 0, wrong = 0, even = 0, other = 0; const bad = [];
for (const r of rows) {
  if (r.how === 'board' || (r.o !== 'won' && r.o !== 'lost')) { other++; continue; } // boarded, or ran out of time
  const call = r.q > 1.4 ? 'won' : r.q < 0.72 ? 'lost' : 'even';
  if (call === 'even') even++; else if (call === r.o) right++; else { wrong++; bad.push(`${r.a} v ${r.b} seed ${r.seed}: forecast ${r.q.toFixed(2)}, ${r.o}`); }
}
console.log(`${rows.length} duels: forecast right ${right}, wrong ${wrong}, called even ${even}, boarded or timed out ${other}`);
for (const b of bad) console.log('  wrong:', b);
const byPair = {};
for (const r of rows) { const k = `${r.a} v ${r.b}`; (byPair[k] ||= { q: r.q, w: 0, n: 0 }); if (r.o === 'won' || r.o === 'lost') { byPair[k].n++; if (r.o === 'won') byPair[k].w++; } }
for (const [k, v] of Object.entries(byPair)) console.log(`${k.padEnd(24)} forecast ${v.q.toFixed(2)}  won ${v.w}/${v.n}`);
