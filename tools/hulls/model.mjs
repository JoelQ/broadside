// The hull model: every ship is the brig with her guns and crew pushed one way or the other, and her rig.
// Guns and crew decide her mass (guns weigh more than men); mass decides the size stats; rig decides the wind stats.
// This reads the hull numbers in src/fleet.js, fits the model to the ships inside it, and shows how far each stat
// sits from what the model predicts. Nothing in the game changes. See tools/hulls/README.md.
//
//   node tools/hulls/model.mjs              # tables on the terminal, chart and data in out/hulls/
//   node tools/hulls/model.mjs --out <dir>
//   node tools/hulls/model.mjs --ratio 2      # guns cost twice as much mass as crew (default 3)
//   node tools/hulls/model.mjs --ratio fit    # fit the ratio to today's numbers instead
//   node tools/hulls/model.mjs --ratios 1,1.5,2,3   # the ratios compared in the sweep table
//   SRC=<checkout> node tools/hulls/model.mjs   # another version's src/
//   GHOST=<checkout> node tools/hulls/model.mjs # draw that version's hulls faintly underneath, with arrows to where they moved

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const outDir = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : 'out/hulls');
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
// How much more mass a broadside's worth of guns costs than a brig's crew. A design choice, not a fit: crew is
// cheap so boarders stay light, guns are dear so shooters pay. 'fit' describes today's numbers instead.
const DEFAULT_RATIO = 3;
const RATIO = opt('--ratio') === 'fit' ? null : opt('--ratio') ? Number(opt('--ratio')) : DEFAULT_RATIO;
const RATIOS = (opt('--ratios') || '1,1.5,2,3').split(',').map(Number);
const src = resolve(process.env.SRC ? join(process.env.SRC, 'src') : 'src');
const { HULLS } = await import(pathToFileURL(join(src, 'fleet.js')));
const { CAL, massOf } = await import(pathToFileURL(join(src, 'ship.js')));

// Where each hull stands in the model. 'boss' ships are fitted against the line but left out of the fit:
// the boss is allowed to be off it, and the tool says by how much. 'outside' ships break the rules the model
// rests on (oars), so they are shown but not judged.
const ROLE = { brig: 'baseline', sloop: 'model', xebec: 'model', merchantman: 'model', flagship: 'boss', galley: 'outside', galliot: 'outside' };
const OFF = 0.1; // a stat more than this far (as a share) from the model's prediction is flagged
// Identity zones: the guns and crew (each a multiple of the brig's) each hull must stay within. Loose on purpose,
// like the one-line identities; they say nothing about calibre against number of guns, hull, rig or anything else.
// No two zones overlap, so ships inside their zones are distinct. Leaving a zone is allowed, but it changes who she is.
const ZONES = {
  brig: { label: 'all-rounder', guns: [0.8, 1.25], crew: [0.8, 1.25] },
  sloop: { label: 'mobility', guns: [0, 0.7], crew: [0, 0.7] },
  xebec: { label: 'boarder', guns: [0, 0.9], crew: [1.4, Infinity] },
  merchantman: { label: 'shooter', guns: [1.6, Infinity], crew: [0, 1] },
  flagship: { label: 'boss', guns: [2, Infinity], crew: [2, Infinity] },
};
// Two hulls closer than this, in doublings (log2 of guns and crew, straight-line), are too alike: 0.5 is about
// 1.4x apart in one stat. Hulls outside the model are listed but not judged.
const MIN_DIST = 0.5;

const B = HULLS.brig;
const broadside = (h) => h.guns * CAL[h.cal ?? 1].dmg + (h.bow ? h.bow.n * CAL[h.bow.cal ?? h.cal ?? 1].dmg : 0);
const rigOf = (h) => h.rig || 'square';
const ships = Object.entries(HULLS).map(([id, h]) => ({
  id, name: h.cls, role: ROLE[id] || 'model', rig: rigOf(h),
  guns: broadside(h) / broadside(B), crew: h.crew / B.crew, mass: massOf(h) / massOf(B),
  stat: { speed: h.speed / B.speed, turn: h.turn / B.turn, hull: h.hull / B.hull, draft: h.D / B.D },
  wind: { point: h.point || 0, windage: h.windage ?? 1, grip: h.grip ?? 1 },
}));
// GHOST: another version's hulls, placed the same way (relative to its own brig), to show what a change moved
const ghost = process.env.GHOST ? await (async () => {
  const gsrc = resolve(join(process.env.GHOST, 'src'));
  const G = (await import(pathToFileURL(join(gsrc, 'fleet.js')))).HULLS, GS = await import(pathToFileURL(join(gsrc, 'ship.js')));
  const gb = (h) => h.guns * GS.CAL[h.cal ?? 1].dmg + (h.bow ? h.bow.n * GS.CAL[h.bow.cal ?? h.cal ?? 1].dmg : 0);
  return Object.fromEntries(Object.entries(G).map(([id, h]) => [id, { h, guns: gb(h) / gb(G.brig), crew: h.crew / G.brig.crew, mass: GS.massOf(h) / GS.massOf(G.brig) }]));
})() : null;
const fitted = ships.filter((s) => s.role === 'model' || s.role === 'baseline');

// Mass = 1 + a (guns - 1) + c (crew - 1), least squares through the brig.
function fitMass(list) {
  let gg = 0, cc = 0, gc = 0, gm = 0, cm = 0;
  for (const s of list) { const g = s.guns - 1, c = s.crew - 1, m = s.mass - 1; gg += g * g; cc += c * c; gc += g * c; gm += g * m; cm += c * m; }
  const det = gg * cc - gc * gc;
  return { a: (gm * cc - cm * gc) / det, c: (cm * gg - gm * gc) / det };
}
// A size stat = mass ** e, a power law through the brig, least squares in logs.
function fitPower(list, key) {
  let xx = 0, xy = 0;
  for (const s of list) { const x = Math.log(s.mass), y = Math.log(s.stat[key]); xx += x * x; xy += x * y; }
  return xy / xx;
}
// With the ratio fixed, only the scale is fitted: mass = 1 + k (r (guns - 1) + (crew - 1)).
function fitScale(list, r) {
  let xx = 0, xy = 0;
  for (const s of list) { const x = r * (s.guns - 1) + (s.crew - 1); xx += x * x; xy += x * (s.mass - 1); }
  const k = xy / xx;
  return { a: k * r, c: k };
}
const FIT = fitMass(fitted);
const M = RATIO ? fitScale(fitted, RATIO) : FIT;
const menPerGun = (r) => (r * B.crew) / (2 * B.guns); // one medium gun costs the mass of this many men (a brig has guns a side, both sides)
const sweep = RATIOS.map((r) => { const f = fitScale(fitted, r); return { r, men: menPerGun(r), ...f, mass: Object.fromEntries(ships.map((s) => [s.id, 1 + f.a * (s.guns - 1) + f.c * (s.crew - 1)])) }; });
const E = Object.fromEntries(Object.keys(ships[0].stat).map((k) => [k, fitPower(fitted, k)]));
for (const s of ships) {
  s.massModel = 1 + M.a * (s.guns - 1) + M.c * (s.crew - 1);
  s.off = { mass: s.mass / s.massModel - 1 };
  for (const k of Object.keys(E)) s.off[k] = s.stat[k] / s.mass ** E[k] - 1;
}
// Zones and distances.
const inside = (v, [lo, hi]) => v >= lo && v <= hi;
for (const s of ships) { const z = ZONES[s.id]; s.zone = z ? (inside(s.guns, z.guns) && inside(s.crew, z.crew) ? 'in' : 'OUT') : '-'; }
const dist = (a, b) => Math.hypot(Math.log2(a.guns / b.guns), Math.log2(a.crew / b.crew));
const pairs = [];
for (let i = 0; i < ships.length; i++) for (let j = i + 1; j < ships.length; j++) {
  const a = ships[i], b = ships[j], judged = a.role !== 'outside' && b.role !== 'outside';
  pairs.push({ a: a.id, b: b.id, an: a.name, bn: b.name, d: dist(a, b), judged });
}
pairs.sort((x, y) => x.d - y.d);
const close = pairs.filter((p) => p.judged && p.d < MIN_DIST);
// Wind stats by rig: each ship against the average of the model ships with her rig (or of every ship with it).
const rigs = [...new Set(ships.map((s) => s.rig))];
const rigMean = {};
for (const r of rigs) {
  const pool = ships.filter((s) => s.rig === r && s.role !== 'outside');
  const use = pool.length ? pool : ships.filter((s) => s.rig === r);
  rigMean[r] = Object.fromEntries(Object.keys(ships[0].wind).map((k) => [k, use.reduce((t, s) => t + s.wind[k], 0) / use.length]));
}

// ---------- terminal ----------
const pct = (x) => (x >= 0 ? '+' : '') + Math.round(x * 100) + '%';
const flag = (x) => (Math.abs(x) > OFF ? '!' : ' ');
const pad = (t, n) => String(t).padEnd(n);
const how = RATIO ? `ratio set to ${RATIO}${RATIO === DEFAULT_RATIO ? ', the default' : ''}` : 'ratio fitted to today\'s numbers (a description, not a target)';
console.log(`Mass = 1 + ${M.a.toFixed(2)} x (guns - 1) + ${M.c.toFixed(2)} x (crew - 1): guns cost ${(M.a / M.c).toFixed(1)}x as much as crew, one medium gun = ${menPerGun(M.a / M.c).toFixed(0)} men (${how})`);
console.log(`Size stats against mass: ${Object.entries(E).map(([k, e]) => `${k} ~ mass^${e.toFixed(2)}`).join(', ')}`);
console.log(`Fitted on ${fitted.map((s) => s.id).join(', ')}. Everything relative to the brig; ! = more than ${Math.round(OFF * 100)}% off the model.\n`);
console.log(pad('hull', 13) + pad('role', 9) + pad('rig', 8) + pad('guns', 6) + pad('crew', 6) + pad('mass', 6) + pad('model', 7) + ['mass', ...Object.keys(E)].map((k) => pad(k, 8)).join(''));
for (const s of ships) {
  console.log(pad(s.id, 13) + pad(s.role, 9) + pad(s.rig, 8) + pad(s.guns.toFixed(2), 6) + pad(s.crew.toFixed(2), 6) + pad(s.mass.toFixed(2), 6) + pad(s.massModel.toFixed(2), 7) +
    ['mass', ...Object.keys(E)].map((k) => pad(pct(s.off[k]) + flag(s.off[k]), 8)).join(''));
}
console.log('\nIdentity zones (guns, crew as multiples of the brig):');
const rng = ([lo, hi]) => `${lo || 0}-${hi === Infinity ? 'up' : hi}`;
for (const s of ships) { const z = ZONES[s.id]; console.log(pad(s.id, 13) + (z ? pad(z.label, 13) + pad(`guns ${rng(z.guns)}`, 15) + pad(`crew ${rng(z.crew)}`, 15) + (s.zone === 'in' ? 'inside' : 'OUTSIDE: this changes her identity') : 'no zone (outside the model)')); }
console.log(`\nClosest hulls (doublings apart in guns and crew; under ${MIN_DIST} is too alike):`);
for (const p of pairs.slice(0, 6)) console.log(pad(`${p.a} - ${p.b}`, 26) + pad(p.d.toFixed(2), 6) + (p.judged ? (p.d < MIN_DIST ? 'TOO ALIKE' : '') : '(outside the model)'));
console.log('\nPredicted mass at each ratio (actual mass in brackets):');
console.log(pad('ratio', 7) + pad('men/gun', 9) + ships.map((s) => pad(s.id, 13)).join(''));
for (const w of sweep) console.log(pad(w.r, 7) + pad(w.men.toFixed(0), 9) + ships.map((s) => pad(`${w.mass[s.id].toFixed(2)} (${s.mass.toFixed(2)})`, 13)).join(''));
console.log('\nWind stats by rig (point = radians closer to the wind than a square rig):');
for (const s of ships) console.log(pad(s.id, 13) + pad(s.rig, 8) + Object.entries(s.wind).map(([k, v]) => `${k} ${v.toFixed(2)} (rig ${rigMean[s.rig][k].toFixed(2)})`).join('   '));

// ---------- page ----------
const esc = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const W = 760, H = 520, m = { l: 60, r: 30, t: 24, b: 50 };
const L2 = Math.log2, gLo = 0.25, gHi = 5, cLo = 0.35, cHi = 4;
const X = (g) => m.l + ((L2(Math.min(Math.max(g, gLo), gHi)) - L2(gLo)) / (L2(gHi) - L2(gLo))) * (W - m.l - m.r);
const Y = (c) => H - m.b - ((L2(Math.min(Math.max(c, cLo), cHi)) - L2(cLo)) / (L2(cHi) - L2(cLo))) * (H - m.t - m.b);
const R = (mass) => 14 * mass;
let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hulls by guns and crew on doubling scales, circles sized by mass, shaded identity zones">`;
for (const [id, z] of Object.entries(ZONES)) {
  const x1 = X(z.guns[0] || gLo), x2 = X(Math.min(z.guns[1], gHi)), y1 = Y(Math.min(z.crew[1], cHi)), y2 = Y(z.crew[0] || cLo);
  const out = ships.find((s) => s.id === id)?.zone === 'OUT';
  svg += `<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" class="zone${out ? ' out' : ''}"/><text x="${x1 + 6}" y="${y1 + 15}" class="zl">${esc(z.label)}</text>`;
}
for (const g of [0.25, 0.5, 1, 2, 4]) svg += `<line x1="${X(g)}" y1="${m.t}" x2="${X(g)}" y2="${H - m.b}" class="grid"/><text x="${X(g)}" y="${H - m.b + 18}" text-anchor="middle">${g}</text>`;
for (const c of [0.5, 1, 2, 4]) svg += `<line x1="${m.l}" y1="${Y(c)}" x2="${W - m.r}" y2="${Y(c)}" class="grid"/><text x="${m.l - 8}" y="${Y(c) + 4}" text-anchor="end">${c}</text>`;
svg += `<text x="${(m.l + W - m.r) / 2}" y="${H - 10}" text-anchor="middle" class="ax">Guns: broadside weight, brig = 1 (each step doubles)</text>`;
svg += `<text x="16" y="${(m.t + H - m.b) / 2}" text-anchor="middle" class="ax" transform="rotate(-90 16 ${(m.t + H - m.b) / 2})">Crew, brig = 1</text>`;
if (ghost) {
  svg += '<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" class="arrow"/></marker></defs>';
  for (const s of ships) {
    const g = ghost[s.id]; if (!g) continue;
    const gx = X(g.guns), gy = Y(g.crew), cx = X(s.guns), cy = Y(s.crew), d = Math.hypot(cx - gx, cy - gy);
    svg += `<circle cx="${gx}" cy="${gy}" r="${R(g.mass)}" class="ghost r-${s.role}"/>`;
    if (d > 4) { const k = Math.max(0, d - R(s.mass) - 3) / d; svg += `<line x1="${gx}" y1="${gy}" x2="${gx + (cx - gx) * k}" y2="${gy + (cy - gy) * k}" class="move" marker-end="url(#arr)"/>`; }
  }
}
for (const s of ships) {
  const cx = X(s.guns), cy = Y(s.crew), cls = 'r-' + s.role;
  svg += `<circle cx="${cx}" cy="${cy}" r="${R(s.massModel)}" class="model ${cls}"/>`;
  svg += `<circle cx="${cx}" cy="${cy}" r="${R(s.mass)}" class="ship ${cls}"/>`;
  const right = cx < (m.l + W - m.r) * 0.62;
  svg += `<text x="${cx + (right ? 1 : -1) * (R(Math.max(s.mass, s.massModel)) + 6)}" y="${cy + 5}" text-anchor="${right ? 'start' : 'end'}" class="name ${cls}">${esc(s.name)}</text>`;
}
svg += '</svg>';
const cell = (x) => `<td class="${Math.abs(x) > OFF ? 'off' : ''}">${pct(x)}</td>`;
const rows = ships.map((s) => `<tr class="r-${s.role}"><td>${esc(s.name)}</td><td>${s.role}</td><td>${s.rig}</td><td>${s.guns.toFixed(2)}</td><td>${s.crew.toFixed(2)}</td><td>${s.mass.toFixed(2)}</td><td>${s.massModel.toFixed(2)}</td>${['mass', ...Object.keys(E)].map((k) => cell(s.off[k])).join('')}</tr>`).join('');
const windRows = ships.map((s) => `<tr class="r-${s.role}"><td>${esc(s.name)}</td><td>${s.rig}</td>${Object.keys(s.wind).map((k) => `<td>${s.wind[k].toFixed(2)} <small>rig ${rigMean[s.rig][k].toFixed(2)}</small></td>`).join('')}</tr>`).join('');
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Hull model</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#111);--ink:light-dark(#141414,#e8e8e8);--soft:light-dark(#666,#999);--rule:light-dark(#ddd,#333);--acc:light-dark(#c2185b,#ff6fa8)}
body{margin:0;padding:24px max(4vw,16px);background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
h1{font-size:26px;margin:0 0 6px}p{max-width:75ch}
svg{width:100%;max-width:${W}px;height:auto;display:block}
svg text{font-size:12px;fill:var(--soft)}svg .ax{fill:var(--ink);font-weight:600}svg .name{fill:var(--ink);font-weight:700;font-size:13px}
.grid{stroke:var(--rule)}.ship{fill:color-mix(in srgb,var(--ink) 12%,transparent);stroke:var(--ink);stroke-width:2}
.zone{fill:color-mix(in srgb,var(--acc) 7%,transparent);stroke:color-mix(in srgb,var(--acc) 35%,transparent)}.zone.out{stroke:var(--acc);stroke-width:2}svg .zl{fill:var(--acc);font-size:12px;font-weight:600}
.ghost{fill:none;stroke:var(--soft);stroke-width:1.5;stroke-dasharray:2 3}.move{stroke:var(--ink);stroke-width:1.5}.arrow{fill:var(--ink)}
.model{fill:none;stroke:var(--acc);stroke-width:1.5;stroke-dasharray:5 4}
.ship.r-baseline{stroke:var(--acc)}.ship.r-outside,.model.r-outside{opacity:.35}.name.r-outside{fill:var(--soft)}
.scroll{overflow-x:auto}table{border-collapse:collapse;margin:8px 0 24px}th,td{padding:6px 10px;border-bottom:1px solid var(--rule);text-align:right;white-space:nowrap}
th:first-child,td:first-child,td:nth-child(2),td:nth-child(3){text-align:left}th{color:var(--soft);font-weight:600}
td.off{color:var(--acc);font-weight:700}tr.r-outside td{color:var(--soft)}small{color:var(--soft)}
</style></head><body>
<h1>Hull model</h1>
<p>Every ship is the brig with her guns and crew pushed, and her rig. Guns and crew decide her mass; mass decides speed, turning, hull and draft; rig decides how she sails to the wind.
Fitted on the ${fitted.map((s) => esc(s.name.toLowerCase())).join(', ')}: <b>mass = 1 + ${M.a.toFixed(2)} &times; (guns &minus; 1) + ${M.c.toFixed(2)} &times; (crew &minus; 1)</b>, so guns cost ${(M.a / M.c).toFixed(1)}&times; as much mass as crew: one medium gun costs as much as ${menPerGun(M.a / M.c).toFixed(0)} men.
${RATIO ? `That ratio is a design choice (${RATIO === DEFAULT_RATIO ? 'the default' : `<code>--ratio ${RATIO}</code>`}): crew is cheap so boarders stay light, guns are dear so shooters pay. Only the overall scale is fitted.` : 'That ratio is fitted to today&rsquo;s numbers (<code>--ratio fit</code>): a description of them, not a target.'}
The great ship is the boss: judged against the line, not fitted to it. The galley and galliot get their way from oars and sit outside the model (greyed).</p>
${svg}
<p><small>Shaded: each hull's identity zone. Solid circle: her mass. Dashed ring: the mass her guns and crew predict. A solid circle inside its ring is lighter than she should be.</small></p>
${ghost ? (() => {
  const keys = ['guns', 'cal', 'crew', 'hull', 'sails', 'reload', 'speed', 'turn', 'melee', 'oars', 'sprint', 'drain', 'grapple'];
  const val = (h, k) => (k === 'cal' ? ['light', 'medium', 'heavy'][h.cal ?? 1] : h[k] ?? '');
  const rowsC = ships.map((s) => { const g = ghost[s.id]; if (!g) return ''; const h = HULLS[s.id]; const ch = keys.filter((k) => String(val(g.h, k)) !== String(val(h, k))); return ch.length ? `<tr class="r-${s.role}"><td>${esc(s.name)}</td><td style="text-align:left">${ch.map((k) => `${k} ${esc(val(g.h, k) === '' ? '(none)' : val(g.h, k))} &rarr; <b>${esc(val(h, k))}</b>`).join(', ')}</td></tr>` : ''; }).join('');
  return `<h2>What changed</h2><p>Dotted rings and arrows on the chart: where each hull stood before (<code>${esc(process.env.GHOST)}</code>). Only guns and crew move a ship on the chart; the rest is listed here.</p><div class="scroll"><table><thead><tr><th>Hull</th><th style="text-align:left">Before &rarr; after</th></tr></thead><tbody>${rowsC || '<tr><td colspan="2">No hull numbers changed.</td></tr>'}</tbody></table></div>`;
})() : ''}
<h2>Identity and distinctness</h2>
<p>Each hull must stay inside her zone, which pins down only what she is made of. Leaving it is allowed, but it changes who she is. Distances are in doublings of guns and crew; under ${MIN_DIST} two hulls are too alike.</p>
<div class="scroll"><table><thead><tr><th>Hull</th><th>Identity</th><th>Guns zone</th><th>Crew zone</th><th>Guns</th><th>Crew</th><th>Zone</th></tr></thead><tbody>${ships.map((s) => { const z = ZONES[s.id]; const r2 = ([lo, hi]) => `${lo || 0}&ndash;${hi === Infinity ? '' : hi}`; return `<tr class="r-${s.role}"><td>${esc(s.name)}</td><td>${z ? esc(z.label) : 'outside the model'}</td><td>${z ? r2(z.guns) : ''}</td><td>${z ? r2(z.crew) : ''}</td><td>${s.guns.toFixed(2)}</td><td>${s.crew.toFixed(2)}</td><td class="${s.zone === 'OUT' ? 'off' : ''}">${s.zone === 'in' ? 'inside' : s.zone === 'OUT' ? 'outside' : ''}</td></tr>`; }).join('')}</tbody></table></div>
<div class="scroll"><table><thead><tr><th>Closest hulls</th><th>Apart</th><th></th></tr></thead><tbody>${pairs.slice(0, 6).map((p) => `<tr class="${p.judged ? '' : 'r-outside'}"><td>${esc(p.an)} and ${esc(p.bn)}</td><td>${p.d.toFixed(2)}</td><td class="${p.judged && p.d < MIN_DIST ? 'off' : ''}">${p.judged ? (p.d < MIN_DIST ? 'too alike' : 'distinct') : 'outside the model'}</td></tr>`).join('')}</tbody></table></div>
<h2>Off the line</h2>
<p>How far each stat sits from what the model predicts, as a share. Size stats are predicted from her actual mass: ${Object.entries(E).map(([k, e]) => `${k} &sim; mass<sup>${e.toFixed(2)}</sup>`).join(', ')}. Highlighted: more than ${Math.round(OFF * 100)}% off.</p>
<div class="scroll"><table><thead><tr><th>Hull</th><th>Role</th><th>Rig</th><th>Guns</th><th>Crew</th><th>Mass</th><th>Model</th><th>Mass</th>${Object.keys(E).map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
<h2>The ratio</h2>
<p>How heavy each ship should be if guns cost this many times as much mass as crew (the scale fitted at each ratio). Actual mass in the last row. A higher ratio makes crew cheap: boarders stay light and shooters pay more.</p>
<div class="scroll"><table><thead><tr><th>Guns cost</th><th>One gun =</th>${ships.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead><tbody>${sweep.map((w) => `<tr><td>${w.r}&times; crew</td><td>${w.men.toFixed(0)} men</td>${ships.map((s) => `<td>${w.mass[s.id].toFixed(2)}</td>`).join('')}</tr>`).join('')}<tr><td>actual</td><td></td>${ships.map((s) => `<td><b>${s.mass.toFixed(2)}</b></td>`).join('')}</tr></tbody></table></div>
<h2>Wind stats by rig</h2>
<p>Each ship's value beside the average for her rig among the ships in the model. Point is how much closer to the wind (radians) she sails than a square rig.</p>
<div class="scroll"><table><thead><tr><th>Hull</th><th>Rig</th>${Object.keys(ships[0].wind).map((k) => `<th>${k}</th>`).join('')}</tr></thead><tbody>${windRows}</tbody></table></div>
</body></html>`;
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'index.html'), html);
writeFileSync(join(outDir, 'data.json'), JSON.stringify({ mass: M, ratio: RATIO, fitted: FIT, zones: ZONES, minDist: MIN_DIST, pairs, sweep, power: E, off: OFF, rigMean, ships }, null, 1));
console.log(`\n${join(outDir, 'index.html')}`);
