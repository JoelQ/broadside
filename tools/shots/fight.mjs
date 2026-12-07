// Screenshots of the HUD in the thick of a fight, not at the opening: each scene plays a leg headless with a scripted
// captain until the ships are close, then draws a second of it with a couple of messages up.
//   node tools/shots/fight.mjs [scene-regex] [--hud a,b,c] [--out dir] [--sizes desktop,phone] [--html dist/playtest.html]
// --hud lists HUD layouts to shoot (classic, and any the build offers: see body[data-hud] in index.template.html).
// Writes <out>/<hud>/<size>/<scene>.png and <out>/index.html with them side by side.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (n, d) => (args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : d);
const filter = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const out = path.resolve(opt('out', 'out/fight')), re = filter ? new RegExp(filter, 'i') : null;
const page0 = pathToFileURL(path.resolve(opt('html', path.join(here, '../../dist/playtest.html')))).href;
const harness = readFileSync(path.join(here, '../balance/harness.js'), 'utf8');
const se = devices['iPhone SE'];
const SIZES = {
  desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  phone: { ...se, viewport: { width: se.viewport.height, height: se.viewport.width } }, // held sideways
};
const sizes = opt('sizes', 'desktop,phone').split(','), huds = opt('hud', 'classic').split(',');

// mission, leg, side, hull; how long to sail in before the picture (or until `until` holds); then `then` sets the moment
// up and `says` are the messages up when it is taken ([text, kind]: '' small news, 'bad' trouble, 'big' news; a line
// with "Name: “...”" is someone speaking)
const SCENES = [
  { name: 'approach', mission: 'm1', leg: 0, side: 'ottoman', hull: 'brig', t: 6, says: ['Manolis: “The battery is on the western point and looks south-west. It was built to stop ships coming the obvious way.”'] },
  { name: 'broadside', mission: 'm0', leg: 0, hull: 'brig', t: 90, until: 'bears', says: [['Target: Gorgona', '']] },
  { name: 'boarding', mission: 'm0', leg: 0, hull: 'brig', t: 25, then: 'alongside', says: [] },
  { name: 'trouble', mission: 'm0', leg: 0, hull: 'brig', t: 50, near: 160, then: 'hurt', says: [['Fires are spreading below!', 'bad'], 'Pilot: “Wind’s about to shift, veering.”'] },
  { name: 'calm-galley', mission: 'm3', leg: 0, side: 'venice', hull: 'galley', t: 40, near: 170, oar: true, says: [['The galliot strikes her colours!', 'big']] },
].filter((s) => !re || re.test(s.name));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let errors = 0;
for (const hud of huds) for (const size of sizes) {
  mkdirSync(path.join(out, hud, size), { recursive: true });
  const ctx = await browser.newContext(SIZES[size]);
  for (const sc of SCENES) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { errors++; console.error(`PAGE ERROR [${hud} ${size} ${sc.name}]`, e.message); });
    await page.goto(page0 + (hud === 'classic' ? '' : '#hud=' + hud));
    await page.waitForTimeout(400);
    await page.addScriptTag({ content: harness });
    await page.evaluate(async (sc) => {
      H.setupLeg({ mission: sc.mission, leg: sc.leg, side: sc.side, hull: sc.hull, seed: 1 });
      G.bot = H.bot([{ kill: 'all', move: 'duel', ammo: 'round', board: 'never' }]);
      let t = 0;
      const P = G.player, bears = () => G.enemy && P.sides.some((sd) => G.api.inArc(P, sd, G.enemy, 1.0)) && G.api.sep(P, G.enemy) < 200;
      const done = () => G.enemy && (sc.until === 'bears' ? bears() : G.api.sep(P, G.enemy) < (sc.near || 0));
      while (t < sc.t && G.state === 'battle' && !done()) { G.tick(0.05, 1); t += 0.05; }
      const E = G.enemy;
      if (sc.oar) { P.stroke = 1; P.sprinting = true; P.stamina = 0.55; }
      for (const sd of P.sides) P.reload[sd] = sc.until === 'bears' && G.api.inArc(P, sd, E, 1.0) ? 0 : Math.max(P.reload[sd], 1.6); // the side that bears loaded, the other loading
      if (sc.then === 'alongside') { // close aboard her, both slow: the boarding moment
        const s = Math.sin(P.heading), c = Math.cos(P.heading);
        E.pos.x = P.pos.x - c * 26; E.pos.z = P.pos.z + s * 26; E.heading = P.heading + 0.2; E.speed = 2; P.speed = 2.5; P.sailLevel = 1; E.sails = E.sailsMax * 0.3;
      }
      if (sc.then === 'hurt') { P.fire = 2; P.fireT = 11; P.hull = P.hullMax * 0.24; G.world.setWind(undefined, 1.7, true); P.sailLevel = 3; } // and a hard wind on full sail: the rig pressed
      G.bot = null; G.fast = false; G.paused = false;
      G.api.snapCamera();
      G.step(1 / 30, 20);
      for (const s of sc.says) Array.isArray(s) ? G.api.toast(s[0], s[1], 60000) : G.api.toast(s, '', 60000);
      G.step(1 / 30, 25);
    }, sc);
    await page.addStyleTag({ content: '#ptBadge,#ptRec{display:none!important}' }); // the playtest badge is not part of the HUD
    await page.waitForTimeout(800); // messages fade in
    await page.screenshot({ path: path.join(out, hud, size, sc.name + '.png') });
    if (process.env.DEBUG) console.log(sc.name, size, await page.evaluate((ids) => ids.split(',').map((id) => { const el = document.getElementById(id); if (!el) return id + ':-'; const r = el.getBoundingClientRect(); return `${id}:${r.left|0},${r.top|0} ${r.width|0}x${r.height|0} mt=${el.style.marginTop} vis=${el.offsetParent !== null}`; }), process.env.DEBUG));
    await page.close();
    console.log(`${hud.padEnd(8)} ${size.padEnd(8)} ${sc.name}`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Broadside HUD in a fight</title>
<style>body{background:#111;color:#ccc;font:13px system-ui;margin:12px}section{display:flex;gap:10px;align-items:flex-start;margin-bottom:18px}img{max-height:340px;border:1px solid #333}h3{margin:6px 0}</style>
${huds.map((h) => SCENES.map((s) => `<h3>${h} · ${s.name}</h3><section>${sizes.map((z) => `<img src="${h}/${z}/${s.name}.png" title="${z}">`).join('')}</section>`).join('\n')).join('\n')}`);
console.log(`${SCENES.length} scenes x ${sizes.length} sizes x ${huds.length} HUDs in ${path.relative(process.cwd(), out)}/, ${errors} page errors`);
process.exit(errors ? 1 : 0);
