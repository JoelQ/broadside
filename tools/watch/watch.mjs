// The watch tool: films a few seconds of the built game and writes down what was on screen, frame by frame, so a
// change that plays out over time (a message that comes too late, a timer that hangs on, a label that lags, the
// camera swinging) can be checked without a person watching.
//   node tools/watch/watch.mjs <moment> [--for 8] [--fps 5] [--size desktop|phone] [--keys "q@1,e@2.5"] [--out dir]
//   node tools/watch/watch.mjs --selftest   (plants two wrong HUD readings, which it must find)
//   node tools/watch/watch.mjs --leg m2:islets[:venice] [--hull sloop] [--captain hug] [--at 30] [--until bears|near:200] ...
// Moments are in tools/ui/scenes.mjs (broadside, alongside, trouble, galley, fort, melee, ...). With --leg, the leg is
// sailed in by a captain from tools/balance/captains.mjs (default guns) for --at seconds or --until a test holds.
// The captain keeps the helm while filming (--hands-off takes it away); --keys taps keys at those seconds.
// Writes to out/watch/<name>/: frames/NNNN.png, sheet.png (every frame on one sheet, to look at), trace.json (each
// frame: the HUD as drawn and the rules' own numbers), events.json (messages, floaters, screens, coach, sounds),
// timeline.txt (the two together, readable), watch.mp4 (if ffmpeg is there) and index.html (a flipbook).
// Every frame's HUD is checked against the rules (agree.js): a wrong one is listed in timeline.txt, and exits 1.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
import { MOMENTS, harness, sailIn } from '../ui/scenes.mjs';
import { CAPTAINS } from '../balance/captains.mjs';
import { look, listen, play } from './look.js';
import { agree } from './agree.js';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (n, d) => (args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : d);
const moment = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));

let sc, name;
const SELFTEST = args.includes('--selftest'); // the broadside with her panel misnamed and a marker for a ship that isn't there: both must be found
if (SELFTEST) { sc = { ...MOMENTS.broadside }; name = 'selftest'; }
else if (opt('leg')) {
  const [mission, leg, side] = opt('leg').split(':'), cap = CAPTAINS[opt('captain', 'guns')];
  if (!cap) throw new Error(`no captain ${opt('captain')}: one of ${Object.keys(CAPTAINS).join(', ')}`);
  const until = opt('until', '');
  sc = { mission, leg: /^\d+$/.test(leg) ? +leg : leg, side, hull: opt('hull', 'brig'), route: cap.route, t: +opt('at', 0), until: until === 'bears' ? 'bears' : undefined, near: until.startsWith('near:') ? +until.slice(5) : undefined, seed: +opt('seed', 1) };
  name = `${mission}-${leg}${side ? '-' + side : ''}-${sc.hull}-${opt('captain', 'guns')}-${sc.t}s`;
} else {
  if (!MOMENTS[moment]) { console.error(`watch <moment> | --leg mission:leg[:side]. Moments: ${Object.keys(MOMENTS).join(', ')}`); process.exit(2); }
  sc = { ...MOMENTS[moment] }; name = moment;
}
sc.keep = !args.includes('--hands-off');
const secs = +opt('for', 8), fps = +opt('fps', 5), size = opt('size', 'desktop');
const keys = (opt('keys', '') || '').split(',').filter(Boolean).map((k) => { const [key, at] = k.split('@'); return { key: key === 'space' ? ' ' : key, at: +at }; });
const out = path.resolve(opt('out', path.join('out/watch', name)));
const page0 = pathToFileURL(path.resolve(opt('html', path.join(here, '../../dist/index.html')))).href;
const se = devices['iPhone SE'];
const SIZES = { desktop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }, phone: { ...se, viewport: { width: se.viewport.height, height: se.viewport.width } } };

const frameFile = (i) => path.join(out, 'frames', String(i).padStart(4, '0') + '.png');
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'frames'), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(SIZES[size]);
await ctx.addInitScript(() => localStorage.clear());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(page0);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);
await page.addScriptTag({ content: harness });
await page.evaluate(sailIn, sc);
await page.evaluate(listen);
if (SELFTEST) await page.evaluate(() => { document.getElementById('eName').textContent = 'Nobody'; const bn = document.querySelector('#labRail [data-t="her.name"]'); if (bn) { const d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); d.set.call(bn, 'Nobody'); Object.defineProperty(bn, 'textContent', { get: () => d.get.call(bn), set() {} }); } /* the band names someone else, and keeps saying so */ const p = document.createElement('div'); p.className = 'pip foe'; p.innerHTML = '<b>Ghost</b>'; p.style.cssText = 'transform:translate(300px,200px)'; document.getElementById('pips').appendChild(p); });
for (const s of sc.says || []) await page.evaluate((s) => G.api.toast(s[0], s[1], 60000), s);
if (sc.then === 'pause') await page.evaluate(() => G.api.tap('p'));
if (sc.then === 'won' || sc.then === 'lost') await page.evaluate((o) => G.api.endBattle(o), sc.then);

// film: each frame is 1/fps of play at 30 steps a second, drawn, then looked at and photographed
const per = Math.max(1, Math.round(30 / fps)), n = Math.round(secs * fps), trace = [];
for (let i = 0; i <= n; i++) {
  const t = i / fps;
  for (const k of keys.filter((k) => k.at > (i - 1) / fps && k.at <= t)) await page.evaluate((k) => G.api.tap(k), k.key);
  await page.evaluate(play, i ? per : 5); // (the first frame: just enough for the HUD to draw)
  const f = await page.evaluate(look);
  f.i = i; f.t = +t.toFixed(2); f.wrong = agree(f);
  trace.push(f);
  await page.screenshot({ path: frameFile(i) });
}
const events = await page.evaluate(() => window.__events);

// one sheet with every frame (or every other, past 24), small, each stamped with its time
const pick = trace.filter((f, i) => i % Math.ceil(trace.length / 24) === 0);
const sheet = await ctx.newPage();
await sheet.setViewportSize({ width: 1600, height: 900 });
const png = await sheet.evaluate(async ({ frames, w0, h0 }) => {
  const cols = 4, w = 400, h = Math.round((w * h0) / w0), c = Object.assign(document.createElement('canvas'), { width: cols * w, height: Math.ceil(frames.length / cols) * h }), x = c.getContext('2d');
  for (const [i, f] of frames.entries()) {
    const img = new Image(); img.src = f.src; await img.decode();
    const cx = (i % cols) * w, cy = Math.floor(i / cols) * h;
    x.drawImage(img, cx, cy, w, h);
    x.fillStyle = f.wrong ? 'rgba(160,20,20,.85)' : 'rgba(0,0,0,.7)'; x.fillRect(cx, cy, 64, 20);
    x.fillStyle = '#fff'; x.font = '13px sans-serif'; x.fillText(f.t.toFixed(1) + 's', cx + 6, cy + 15);
  }
  return c.toDataURL('image/png').split(',')[1];
}, { frames: pick.map((f) => ({ t: f.t, wrong: f.wrong.length, src: 'data:image/png;base64,' + readFileSync(frameFile(f.i)).toString('base64') })), w0: trace[0].vw, h0: trace[0].vh });
writeFileSync(path.join(out, 'sheet.png'), Buffer.from(png, 'base64'));
await browser.close();

// the timeline: what changed on screen frame to frame, what the rules said, and what came up
const lines = [], fmt = (v) => (v == null ? '-' : String(v));
let prev = {};
const evAt = (t0, t1) => events.filter((e) => e.t > t0 && e.t <= t1);
for (const f of trace) {
  const r = f.rules, changed = Object.entries(f.hud).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(prev[k])).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
  lines.push(`${f.t.toFixed(1).padStart(5)}s  ${r.state}  me h${fmt(r.me?.hull)} s${fmt(r.me?.sails)} c${fmt(r.me?.crew)} ${fmt(r.me?.kn)}kn | ${r.foe ? `${r.foe.name} h${fmt(r.foe.hull)} c${fmt(r.foe.crew)} ${r.foe.dist}yd${r.foe.out ? ' ' + r.foe.out : ''}` : 'no target'}${r.clock ? ` | clock ${r.clock}` : ''}`);
  for (const e of evAt(f.i ? trace[f.i - 1].rules.t : -1, r.t)) lines.push(`         + ${e.kind}: ${e.text}`);
  if (changed.length) lines.push(`         HUD ${changed.join('  ')}`);
  for (const w of f.wrong) lines.push(`         WRONG ${w}`);
  prev = f.hud;
}
for (const e of errors) lines.push(`PAGE ERROR ${e}`);
const wrong = trace.reduce((a, f) => a + f.wrong.length, 0);
writeFileSync(path.join(out, 'trace.json'), JSON.stringify(trace, null, 1));
writeFileSync(path.join(out, 'events.json'), JSON.stringify(events, null, 1));
writeFileSync(path.join(out, 'timeline.txt'), `${name}: ${secs}s at ${fps} fps, ${size}${keys.length ? ', keys ' + opt('keys') : ''}\n` + lines.join('\n') + '\n');
let video = false;
try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(out, 'frames', '%04d.png'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', path.join(out, 'watch.mp4')]); video = true; } catch { /* no ffmpeg: frames and the sheet are enough */ }
writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>watch: ${name}</title>
<style>body{background:#111;color:#ccc;font:13px system-ui;margin:12px;display:flex;gap:14px}img{width:900px;border:1px solid #333}pre{white-space:pre-wrap;max-height:90vh;overflow:auto;font-size:12px;flex:1}input{width:900px}</style>
<div><img id="f" src="frames/0000.png"><br><input id="s" type="range" min="0" max="${n}" value="0"><div id="l"></div>${video ? '<video src="watch.mp4" controls width="450"></video>' : ''}</div><pre id="tl"></pre>
<script>const T=${JSON.stringify(trace.map((f) => ({ t: f.t, hud: f.hud, wrong: f.wrong })))};const s=document.getElementById('s');
const show=()=>{const i=+s.value;document.getElementById('f').src='frames/'+String(i).padStart(4,'0')+'.png';document.getElementById('l').textContent=T[i].t+'s '+(T[i].wrong.join('; ')||'');document.getElementById('tl').textContent=JSON.stringify(T[i].hud,null,1)};
s.oninput=show;document.onkeydown=(e)=>{if(e.key==='ArrowRight')s.value=+s.value+1;if(e.key==='ArrowLeft')s.value=+s.value-1;show()};show();</script>`);
console.log(`${name}: ${trace.length} frames, ${events.length} events, ${wrong} HUD readings that disagree with the rules, ${errors.length} page errors -> ${path.relative(process.cwd(), out)}/ (timeline.txt, sheet.png${video ? ', watch.mp4' : ''})`);
if (SELFTEST) { const all = trace.flatMap((f) => f.wrong).join('\n'), ok = all.includes('names Nobody') && all.includes('Ghost'); console.log(ok ? 'selftest: found the wrong name and the ghost marker' : 'SELFTEST FAILED'); process.exit(ok ? 0 : 1); }
process.exit(wrong || errors.length ? 1 : 0);
