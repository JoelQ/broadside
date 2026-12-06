// The screen check: puts the built game in many states (title, story, ports, every leg's opening, the busy moments
// of a fight) at desktop and phone sizes, and measures the page instead of looking at it.
//   node tools/ui/check.mjs [scene-regex] [--sizes desktop,phone,phone-big] [--out out/ui] [--html dist/index.html]
// Fails (exit 1) on anything new that is wrong; tools/ui/known.json lists what is wrong already, so the check passes
// on main and fails on a change that makes something new go wrong. See tools/ui/README.md.
// Writes <out>/report.json, <out>/<size>/<scene>.png and <out>/index.html with every finding boxed on its picture.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
import { LEGS } from '../balance/legs.mjs';
import { measure } from './measure.js';
import { MOMENTS, harness, sailIn, frameUp, legOpening } from './scenes.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (n, d) => (args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : d);
const filter = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const out = path.resolve(opt('out', 'out/ui')), re = filter ? new RegExp(filter, 'i') : null;
const page0 = pathToFileURL(path.resolve(opt('html', path.join(here, '../../dist/index.html')))).href;
const knownFile = path.join(here, 'known.json'), known = JSON.parse(readFileSync(knownFile, 'utf8'));

const se = devices['iPhone SE'], big = devices['iPhone 13'];
const SIZES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  phone: { ...se, viewport: { width: se.viewport.height, height: se.viewport.width } }, // the smallest phone held sideways
  'phone-big': { ...big, viewport: { width: big.viewport.height, height: big.viewport.width } },
};
const sizes = opt('sizes', 'desktop,phone,phone-big').split(',');

// Each scene sets the game up in the page. A fight scene (scenes.mjs) plays a leg headless with a scripted captain
// until the moment comes, then draws a second of it; the harness has stopped the page's own frame loop, so the check
// steps frames itself (live: false). The other scenes run on the page's loop (live: true).
const act = (a) => (page) => page.evaluate((a) => G.api.act(a), a);
const port = (side, shop) => async (page) => {
  await page.evaluate(({ side, shop }) => {
    const C = G.CAMP; G.mode = 'campaign'; const st = (C.st = C.fresh()); st.side = side; st.stage = 4;
    st.officers = ['pilot', 'carpenter', 'gunner', 'marines'];
    st.stable = ['brig', 'sloop', 'xebec', 'galley', 'merchantman'].map((hull, i) => ({ id: 's' + (i + 1), hull, name: hull, fit: {} }));
    C.rebuild(); G.api.showPort(); G.api.snapCamera();
    if (shop) document.querySelector(shop)?.click();
  }, { side, shop });
};
const fight = (sc) => async (page) => { await page.addScriptTag({ content: harness }); await page.evaluate(sailIn, sc); await page.evaluate(frameUp, sc); };
const legScene = (L) => async (page) => { await page.addScriptTag({ content: harness }); await page.evaluate(legOpening, { mission: L.mission, leg: L.leg, side: L.side, carry: L.carry }); };
const SCENES = [
  { name: 'title', live: true, run: async () => {} },
  { name: 'prologue', live: true, run: async (page) => { await page.evaluate(() => localStorage.clear()); await act('camp:new')(page); } },
  { name: 'port-suda', live: true, run: port('venice') },
  { name: 'port-chania', live: true, run: port('ottoman') },
  { name: 'port-shop', live: true, run: port('venice', '#spots .spot') },
  { name: 'port-compare', live: true, run: port('ottoman', '#fleetList .spot') },
  ...LEGS.map((L) => ({ name: 'leg-' + L.name.replace(/[^\w]+/g, '-').toLowerCase(), run: legScene(L) })),
  ...Object.entries(MOMENTS).map(([k, sc]) => ({ name: 'fight-' + k, run: fight(sc) })),
].filter((s) => !re || re.test(s.name));
// --selftest: one broadside with something broken of every kind the check fails on, which it must all find
const SELFTEST = args.includes('--selftest');
const BROKEN = ['overlap', 'wrong-stat', 'clipped', 'covered', 'jumps'];
if (SELFTEST) SCENES.splice(0, SCENES.length, { name: 'selftest', run: async (page) => {
  await fight({ ...MOMENTS.broadside, says: [] })(page);
  await page.evaluate(() => {
    const css = document.createElement('style');
    css.textContent = '#ePanel{left:60px!important;right:auto!important} #eOarRow{display:grid!important}'; // over your panel; Oars on a brig
    document.head.appendChild(css);
    document.getElementById('eName').textContent = 'A name far too long to fit in its panel, however wide';
    const lid = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;pointer-events:auto;z-index:99' }); // a sheet over every control
    document.body.appendChild(lid);
    const step = G.step; let n = 0; G.step = (...a) => { document.getElementById('guns').style.paddingTop = (n++ % 2) * 20 + 'px'; return step(...a); }; // the guns panel jumping
  });
} });
if (SELFTEST) sizes.splice(0, sizes.length, 'desktop');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const found = [], shots = {};
let errors = 0;
for (const size of sizes) {
  mkdirSync(path.join(out, size), { recursive: true });
  const ctx = await browser.newContext(SIZES[size]);
  await ctx.addInitScript(() => localStorage.clear()); // every scene starts as a first visit: hints not yet seen, no saved campaign
  for (const sc of SCENES) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { errors++; console.error(`PAGE ERROR [${size} ${sc.name}]`, e.message); });
    await page.goto(page0);
    await page.evaluate(() => document.fonts.ready); // the web fonts set every width
    await page.waitForTimeout(400);
    await sc.run(page);
    await page.waitForTimeout(sc.live ? 1200 : 700); // messages fade in, the camera settles
    // a few looks a moment apart: what changes size between them is a panel jumping about
    const looks = [];
    for (let i = 0; i < 6; i++) {
      looks.push(await page.evaluate(measure));
      if (sc.live) await page.waitForTimeout(150); else await page.evaluate(() => G.step(1 / 30, 3));
    }
    await page.screenshot({ path: path.join(out, size, sc.name + '.png') });
    await page.close();
    const issues = judge(looks);
    for (const f of issues) found.push({ scene: sc.name, size, ...f, key: [sc.name, size, f.kind, f.a, f.b || ''].join(' | ') });
    shots[size + '/' + sc.name] = { w: looks[0].vw, h: looks[0].vh };
    console.log(`${size.padEnd(9)} ${sc.name.padEnd(28)} ${issues.filter((f) => f.level === 'fail').length} fail, ${issues.filter((f) => f.level === 'warn').length} warn`);
  }
  await ctx.close();
}
await browser.close();

// what one look found, plus what changed between looks
function judge(looks) {
  const first = looks[0], res = [...first.issues];
  const seen = new Set(res.map((f) => f.kind + f.a + (f.b || '')));
  for (const L of looks.slice(1)) for (const f of L.issues) if (!seen.has(f.kind + f.a + (f.b || ''))) { seen.add(f.kind + f.a + (f.b || '')); res.push(f); }
  for (const [id, r0] of Object.entries(first.panels)) {
    let dw = 0, dh = 0;
    for (const L of looks) { const r = L.panels[id]; if (!r) continue; dw = Math.max(dw, Math.abs(r.w - r0.w)); dh = Math.max(dh, Math.abs(r.h - r0.h)); }
    if (dw > 6 || dh > 6) res.push({ level: 'fail', kind: 'jumps', a: id, why: `changes size by ${Math.round(dw)}x${Math.round(dh)}px from one moment to the next`, r: r0 });
  }
  return res;
}

if (SELFTEST) {
  const missed = BROKEN.filter((k) => !found.some((f) => f.kind === k && f.level === 'fail'));
  console.log(missed.length ? `SELFTEST FAILED: the check missed ${missed.join(', ')}` : `selftest: found all of ${BROKEN.join(', ')}`);
  process.exit(missed.length || errors ? 1 : 0);
}
const knownKeys = new Set(known.map((k) => k.key)), now = new Set(found.map((f) => f.key));
const fresh = found.filter((f) => f.level === 'fail' && !knownKeys.has(f.key));
const ran = new Set(found.map((f) => f.scene + '|' + f.size)), gone = known.filter((k) => { const [s, z] = k.key.split(' | '); return (!re || re.test(s)) && sizes.includes(z) && !now.has(k.key); });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'report.json'), JSON.stringify({ scenes: SCENES.map((s) => s.name), sizes, found, fresh: fresh.map((f) => f.key), gone: gone.map((k) => k.key) }, null, 1));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const box = (f, w, h, color) => [f.r, f.r2].filter(Boolean).map((r) => `<i style="left:${(r.x / w) * 100}%;top:${(r.y / h) * 100}%;width:${(r.w / w) * 100}%;height:${(r.h / h) * 100}%;border-color:${color}" title="${esc(f.kind + ': ' + f.a + (f.b ? ' / ' + f.b : ''))}"></i>`).join('');
writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Broadside screen check</title>
<style>body{background:#111;color:#ccc;font:13px system-ui;margin:12px}section{display:flex;gap:14px;align-items:flex-start;margin-bottom:22px;flex-wrap:wrap}
figure{margin:0;max-width:640px}.pic{position:relative}.pic img{width:100%;display:block;border:1px solid #333}.pic i{position:absolute;border:2px solid;box-sizing:border-box}
li{margin:2px 0}.fail{color:#ff7b6b}.warn{color:#e8c25a}.known{opacity:.55}h3{margin:6px 0}</style>
<h2>${fresh.length} new failures, ${found.filter((f) => f.level === 'fail').length - fresh.length} known, ${new Set(found.filter((f) => f.level === 'warn').map((f) => [f.size, f.kind, f.a].join())).size} distinct warnings</h2>
${SCENES.map((s) => `<h3>${s.name}</h3><section>${sizes.map((z) => {
  const fs = found.filter((f) => f.scene === s.name && f.size === z), sh = shots[z + '/' + s.name] || { w: 1, h: 1 };
  return `<figure><div class="pic"><img src="${z}/${s.name}.png">${fs.map((f) => box(f, sh.w, sh.h, f.level === 'fail' ? (knownKeys.has(f.key) ? '#a66' : '#ff3b2b') : '#e8c25a')).join('')}</div>
<figcaption>${z}<ul>${fs.map((f) => `<li class="${f.level}${knownKeys.has(f.key) ? ' known' : ''}">${f.level === 'fail' && !knownKeys.has(f.key) ? '<b>NEW</b> ' : ''}${esc(f.kind)}: ${esc(f.a)}${f.b ? ' / ' + esc(f.b) : ''}: ${esc(f.why)}</li>`).join('')}</ul></figcaption></figure>`;
}).join('')}</section>`).join('\n')}`);

for (const f of fresh) console.error(`NEW  ${f.key}: ${f.why}`);
for (const k of gone) console.log(`GONE ${k.key} (no longer found: take it out of tools/ui/known.json)`);
if (args.includes('--accept')) { // write every failure found into the baseline (after deciding they are not worth failing on now)
  const keep = known.filter((k) => now.has(k.key) || !ran.has(k.key.split(' | ').slice(0, 2).join('|')));
  for (const f of found) if (f.level === 'fail' && !keep.some((k) => k.key === f.key)) keep.push({ key: f.key, why: f.why });
  writeFileSync(knownFile, JSON.stringify(keep.sort((a, b) => a.key.localeCompare(b.key)), null, 1) + '\n');
  console.log(`known.json: ${keep.length} entries`);
}
const warns = new Set(found.filter((f) => f.level === 'warn').map((f) => [f.size, f.kind, f.a].join(' | ')));
console.log(`${SCENES.length} scenes x ${sizes.length} sizes: ${fresh.length} new failures, ${found.filter((f) => f.level === 'fail').length - fresh.length} known, ${warns.size} distinct warnings, ${errors} page errors. Report: ${path.relative(process.cwd(), out)}/index.html`);
process.exit(errors || (fresh.length && !args.includes('--accept')) ? 1 : 0);
