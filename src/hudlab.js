import { pointOfSail, wrap, AMMO } from './ship.js';

// HUD prototypes, for the playtest build only (view.js and playtest.js reach this file behind __PLAYTEST__, so the
// public build drops it). Three pitches for a simpler HUD, picked from the pause menu, or with #hud=<name> (or
// #hud-<name>) in the address:
//   trim  the HUD as it is, streamlined: corners for your ship and the chart, her numbers on her marker
//   sea   no panels: your ship's numbers under her, the chart small in a corner
//   rail  one band along the top for your ship and hers, the chart hanging off it as a porthole
// What all three share, from asking what a captain needs to know, how often, and where the eye is at the time:
//   every second  can I fire, which side?   -> on the water at the end of each arc, and on the FIRE button itself
//                 is the rig about to go, am I aground, on fire?  -> under your own ship (the rig gauge from main too)
//   every few s   how is she?   -> her card, on her marker (rail: the band)
//                 which shot, does it reach?  -> one row of equal shot buttons, the loaded one saying how far it reaches
//   now and then  my hull, sails, crew; the orders; the clock; the chart
//   when it happens, by kind: someone speaking (a caption with their face), trouble (one big line), small news (quiet)
// And on a phone held sideways, with two thumbs: nothing to press along the top; the right thumb has FIRE with the
// four shots fanned round it; the left thumb has the rudder with sail and camera above; rarer buttons sit higher.
export const LAYOUTS = ['classic', 'trim', 'sea', 'rail'];
const $ = (id) => document.getElementById(id);
let G, project, root = null, binds = [], cur = 'classic', home = null, objWas = '', objT = 0;

const pct = (v) => Math.max(0, Math.min(1, v)) * 100 + '%';
const rows = (who) => ['Hull', 'Sails', 'Crew'].map((l, i) => `<div class="mr"><span${i === 1 ? ` data-t="${who}.l2"` : ''}>${l}</span><span class="mb"><b class="${'hsc'[i]}" data-w="${who}.${['hull', 'sail', 'crew'][i]}"></b></span></div>`).join('');
// how she sails, in words a landsman follows
const SAILING = { 'In irons': 'Stalled, head to wind', 'Close-hauled': 'Sailing into the wind', 'Beam reach': 'Wind across her', 'Broad reach': 'Wind behind her', Running: 'Running downwind' };
// the weather gauge, as what it does to your aim (game.js: the upwind ship's spread is 0.75, the downwind 1.15)
const GAUGE = { 1: 'Upwind of her: steadier aim', '-1': 'Downwind: smoke in your eyes', 0: '' };

function data() {
  const p = G.player, e = G.enemy, w = G.world.wind;
  const gauge = e && e.active && w.str > 0.3 ? G.gauge || 0 : 0;
  const her = e && {
    l2: e.isFort ? 'Guns' : e.spec.oars ? 'Oars' : 'Sails', name: e.name, hull: e.isFort ? 1 : e.hullR, sail: e.isFort ? e.gunsR : e.spec.oars ? e.stamina : e.sailR, crew: e.crewR,
    sailing: !e.active ? '' : e.spec.fixed ? '' : e.spec.oars ? (e.spent ? 'Oarsmen spent: she is stopped' : e.speed < 1 ? 'Lying still' : 'Under oars') : e.anchored ? 'At anchor' : SAILING[pointOfSail(wrap(e.heading - w.dir), e.spec.point)],
  };
  return {
    me: { l2: p.spec.oars ? 'Oars' : 'Sails', name: p.spec.name, hull: p.hullR, sail: p.spec.oars ? p.stamina : p.sailR, crew: p.crewR },
    her: her || {}, gauge, gaugeTxt: GAUGE[gauge], kn: (p.speed * 0.9).toFixed(1),
  };
}
// ---- head to head: the questions a captain weighs, answered as comparisons (rail) ----
// Guns: how long each ship would take to sink the other with round shot at the rate she can fire now. Absolute times
// depend on hits, so only the ratio is shown: hull left, against weight of broadside per second, steadied by her crew.
function gunRate(s) {
  let best = 0;
  for (const side of s.sides || []) {
    const n = side === 'bow' ? s.spec.bow?.n || 0 : side === 'stern' ? s.spec.stern?.n || 0 : s.spec.guns || 0;
    const acc = 1 / Math.sqrt((s.spec.disp || 1) * (1.25 - 0.25 * s.crewR)); // a short-handed crew shoots wider (game.js fire)
    best = Math.max(best, (n * s.dmgOf(side) * AMMO.round.hull * acc) / s.reloadTime('round', side));
  }
  return best;
}
export function forecast(p, e) {
  if (!p || !e || !e.active) return null;
  const herHull = Math.max(1, e.hull - (e.spec.noStrike || e.isFort ? 0 : 0.15 * e.hullMax)); // she strikes at 15%
  const tMe = herHull / (gunRate(p) || 1e-6), tHer = Math.max(1, p.hull) / (gunRate(e) || 1e-6);
  const g = e.isFort ? null : tHer / (tMe + tHer); // over 0.5: you sink her first
  // Boarding: the deck fight's own tug (game.js: each side's strength is crew x melee x readiness)
  const sp = G.api.strength(p), se = G.api.strength(e), b = sp / (sp + se || 1);
  return { g, gq: tHer / tMe, b, odds: sp / (se || 1) };
}
const get = (d, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), d);

// every layout: what sits under your ship, the arc labels, the messages by kind, the shot line, the thumb fan
const SHARED = `<div id="labMe" class="lab-float"><div class="me-sea"><div class="kn"><b data-t="kn"></b> kn <span class="sailNm"></span></div><div class="mbs">${rows('me')}</div></div><div id="labChips"></div><div id="labRig"></div></div>
  <div class="lab-arc" id="labPort"></div><div class="lab-arc" id="labStbd"></div><div class="lab-arc" id="labBow"></div><div class="lab-arc" id="labStern"></div>
  <div id="labSay" data-max="2"></div><div id="labAlert" data-max="1"></div><div id="labShot"></div><div id="labFan"></div>`;
const TAG = () => `<div class="lab-tag"><div class="mbs">${rows('her')}</div><div class="ps" data-t="her.sailing"></div></div>`;

const LAYOUT = () => ({ // a function, so the public build (which never calls it) leaves it out
  trim: { html: '', moves: [], tag: true, radar: 1.6 },
  sea: { html: `<div id="labMini"></div>`, moves: [['radar', '#labMini']], tag: true, radar: 1.8 },
  rail: {
    html: `<div id="labRail"><div class="cell me"><b class="nm" data-t="me.name"></b><div class="mbs">${rows('me')}</div></div>
      <div class="cell spd"><div><b data-t="kn"></b> kn</div><div class="sailNm"></div><div id="labSails"></div></div>
      <div class="cell duel" id="labDuel"><div class="tw g"><span class="lb">Guns</span><div class="tug"><i></i><u></u></div><span class="vd"></span></div><div class="tw b"><span class="lb">Board</span><div class="tug"><i></i><u></u><u class="good"></u></div><span class="vd"></span></div></div>
      <div class="cell her"><div class="nm"><small class="ps" data-t="her.sailing"></small> <b data-t="her.name"></b></div><div class="mbs">${rows('her')}</div></div></div>
      <div id="labPort2"></div>`,
    moves: [['radar', '#labPort2'], ['sailBars', '#labSails'], ['oarDial', '#labSails']], radar: 1.8,
  },
});

function apply(name) {
  if (!LAYOUTS.includes(name)) name = 'classic';
  if (home) for (const [el, parent, next] of home.reverse()) parent.insertBefore(el, next);
  home = null;
  if (root) root.remove();
  document.querySelectorAll('.lab-tag').forEach((el) => el.remove());
  cur = name; document.body.dataset.hud = name;
  try { localStorage.setItem('broadside.hudLab', name); } catch {}
  binds = []; if (G) G.radarBig = 1;
  const L = LAYOUT()[name];
  if (!L) return;
  root = document.createElement('div'); root.id = 'lab'; root.innerHTML = SHARED + L.html;
  $('hud').appendChild(root);
  if (L.tag) $('tag').insertAdjacentHTML('beforeend', TAG());
  if (G) G.radarBig = L.radar || 1;
  home = [];
  const touch = document.body.classList.contains('touch');
  // the rig gauge joins what sits under your ship; on a phone the shots fan round FIRE, on a desktop the shot line sits over them
  const moves = [...L.moves, ['rigTag', '#labRig'], touch ? ['ammo', '#labFan'] : ['labShot', '#guns']];
  for (const [id, sel] of moves) { const el = $(id); home.push([el, el.parentNode, el.nextSibling]); document.querySelector(sel).appendChild(el); }
  binds = [...document.querySelectorAll('[data-w],[data-t]')];
}

// a label on the water at a point beside your ship (x yards to starboard, z ahead), kept clear of the screen's edges
function pin(el, p, x, z, dy = 0, clampOnly = true) {
  const s = Math.sin(p.heading), c = Math.cos(p.heading);
  const q = project({ x: p.pos.x - c * x + s * z, y: 2, z: p.pos.z + s * x + c * z });
  const W = innerWidth, H = innerHeight, touch = document.body.classList.contains('touch'), w = el.offsetWidth / 2 + 8, h = el.offsetHeight / 2 + 4;
  const lx = touch ? 170 + w : w, rx = touch ? 240 + w : w, top = (cur === 'rail' ? 90 : 60) + h;
  const board = !touch && !$('boardGo').classList.contains('hidden'), bottom = (touch ? 90 : board ? 200 : 120) + h; // off the thumbs, the band, the shot row, the Board button
  const x2 = Math.max(lx, Math.min(W - rx, q.x)), y2 = Math.max(top, Math.min(H - bottom, q.y + dy));
  const off = q.behind || Math.abs(x2 - q.x) > 4 || Math.abs(y2 - q.y - dy) > 4;
  el.style.display = q.behind || (off && !clampOnly) ? 'none' : ''; // a label that is not where it belongs is better gone, unless it must be seen
  el.style.transform = `translate(-50%,-50%) translate(${x2}px,${y2}px)`;
}
const ARCS = { port: ['labPort', -1, 0, '◀ Port'], stbd: ['labStbd', 1, 0, 'Starboard ▶'], bow: ['labBow', 0, 1, '▲ Bow'], stern: ['labStern', 0, -1, '▼ Stern'] };
const BAT_EL = { port: 'bPort', stbd: 'bStbd', bow: 'bBow', stern: 'bStern' };

const GUNS_V = (q) => (q > 1.4 ? ['You sink her first', 'good'] : q < 0.72 ? ['She sinks you first', 'bad'] : ['An even trade', '']);
const BOARD_V = (r, closing) => (r >= 0.615 ? ['Strong: board her', 'good'] : r >= 0.535 ? ['Good odds', 'good'] : r >= 0.465 ? ['Even: grape her first', ''] : closing ? ['She would take you: keep off', 'bad'] : ['She would win: grape her', 'bad']);
function duel(p, e, dist) {
  const f = forecast(p, e), box = $('labDuel');
  box.style.visibility = f ? '' : 'hidden';
  if (!f) return;
  const row = (cls, v, [txt, c], on) => {
    const el = box.querySelector('.' + cls); el.style.display = on ? '' : 'none';
    if (!on) return;
    el.querySelector('i').style.width = pct(v); const vd = el.querySelector('.vd');
    if (vd.textContent !== txt) vd.textContent = txt; vd.className = 'vd ' + c; el.querySelector('.lb').className = 'lb ' + c;
  };
  row('g', f.g, GUNS_V(f.gq), f.g != null);
  // the deck fight only matters once she is near: inside 220 yds, or when she is a boarder closing on you
  const closing = e.spec.ai && e.spec.ai.boarder && dist < 320;
  row('b', f.b, BOARD_V(f.b, closing), dist < 220 || closing);
}

export const HUDLAB = {
  install(g, proj) {
    G = g; project = proj; G.hudForecast = forecast; // the balance tools check the forecast against fights
    const m = /hud[=-](\w+)/.exec(location.hash);
    let pick = m && m[1];
    try { pick = pick || localStorage.getItem('broadside.hudLab'); } catch {}
    apply(pick || 'classic');
  },
  get name() { return cur; },
  set: (n) => apply(n),
  next: () => LAYOUTS[(LAYOUTS.indexOf(cur) + 1) % LAYOUTS.length],
  // where a toast goes (view.js): someone speaking, trouble, or small news. null: the classic stack
  box(el, cls) {
    if (cur === 'classic' || !root) return null;
    if (el.classList.contains('said')) return $('labSay');
    if (cls === 'bad' || cls === 'big') return $('labAlert');
    $('toasts').dataset.max = 1;
    return $('toasts');
  },
  frame(tick, dt) {
    if (cur === 'classic' || !G.player || !root) return;
    const p = G.player, e = G.enemy, battle = G.state === 'battle', dist = e ? G.api.sep(p, e) : 1e9, touch = document.body.classList.contains('touch');
    const o = $('tag').querySelector('.o'); if (o) o.style.display = dist < 75 && !touch ? '' : 'none'; // a phone: the Board button carries the odds // the boarding odds once close
    // under your ship (docked between the thumbs on a phone, where the sea is too small to spare)
    const me = $('labMe'), dock = touch && innerHeight <= 540;
    me.classList.toggle('dock', dock);
    if (dock) me.style.transform = ''; else pin(me, p, 0, -p.spec.L * 0.5 - 4, 30);
    // the end of each arc: loading, loaded, or FIRE when she is in it
    let fire = null;
    for (const side in ARCS) {
      const [id, sx, sz, name] = ARCS[side], el = $(id), b = $(BAT_EL[side]);
      const st = b.classList.contains('bear') ? 'bear' : b.classList.contains('ready') ? 'ready' : 'load';
      if (st === 'bear' && p.bat[side] && battle) fire = name;
      const on = false; // the arc on the water already turns gold; the reload ring on the shot says the rest (labels kept for now, unused)
      el.style.display = on ? '' : 'none';
      if (!on) continue;
      const r = Math.min(p.range(p.ammo, side) * 0.5, 70) + (sx ? p.spec.B * 0.5 : p.spec.L * 0.5);
      el.className = 'lab-arc ' + st;
      const t = st === 'bear' ? `${name}: FIRE` : st === 'ready' ? name : `${name} ${b.querySelector('.s').textContent}`;
      if (el.textContent !== t) el.textContent = t;
      pin(el, p, sx * r, sz * r, 0, st === 'bear');
      if (st === 'bear') fire = name;
    }
    // the FIRE button says the same: gold when a loaded side bears, the time to go when the side that bears is loading
    const fb = $('tbFire'), ft = 'FIRE';
    fb.classList.toggle('lab-go', !!fire); fb.classList.remove('lab-wait');
    if (fb.innerHTML !== ft) fb.innerHTML = ft;
    // the reload ring round the loaded shot: its left half is the port battery, its right half starboard (a galley: the
    // bow guns, all round). Each half sweeps up from the top as its guns load, red, and turns gold-green when ready
    const sel = document.querySelector('#ammo .slot.sel');
    if (sel) {
      const f = (sd) => (p.bat[sd] ? (p.reload[sd] <= 0 ? 1 : 1 - p.reload[sd] / p.reloadMax[sd]) : null);
      const L = p.bat.port ? f('port') : f('bow'), R = p.bat.stbd ? f('stbd') : f('bow') ?? L;
      sel.style.setProperty('--rl', Math.max(0, Math.min(1, L ?? 0)).toFixed(3)); sel.style.setProperty('--rr', Math.max(0, Math.min(1, R ?? 0)).toFixed(3));
      sel.classList.toggle('rl-ok', L === 1); sel.classList.toggle('rr-ok', R === 1);
      document.querySelectorAll('#ammo .slot:not(.sel)').forEach((el) => el.classList.remove('rl-ok', 'rr-ok'));
    }
    // the orders in full when they are new, then one line
    const ob = $('objText').textContent;
    if (ob !== objWas) { objWas = ob; objT = 10; }
    objT -= dt || 0;
    $('objective').classList.toggle('fresh', objT > 0);
    if (cur === 'rail') { const b2 = $('labRail').getBoundingClientRect().bottom + 4; document.querySelectorAll('.pip').forEach((el) => { if (el.style.display !== 'none' && el.getBoundingClientRect().top < b2) el.style.display = 'none'; }); } // other ships' labels: not under the band
    if (true) { // nothing hides under what stacks along the top (the band, the orders, someone speaking)
      let band = 0;
      const sayB = ['labRail', 'objective', 'labSay'].map((id) => $(id)).filter((el) => el && el.getClientRects().length && el.getBoundingClientRect().height).reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
      $('labAlert').style.top = sayB + 6 + 'px'; // trouble right under the orders and whoever is speaking
      for (const id of ['labRail', 'objective', 'labSay', 'labAlert', 'pPanel']) { const el = $(id); if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue; const r = el.getBoundingClientRect(); if (r.height && r.top < innerHeight * 0.45 && r.left < innerWidth / 2 + 160 && r.right > innerWidth / 2 - 160) band = Math.max(band, r.bottom); }
      const tag = $('tag'); tag.style.marginTop = ''; const r = tag.getBoundingClientRect();
      if (band && r.height && r.top < band + 4) tag.style.marginTop = band + 4 - r.top + 'px';
    }
    if (tick % 4) return;
    if (cur === 'rail') duel(p, e, dist);
    const d = data();
    for (const el of binds) {
      if (el.dataset.w) el.style.width = pct(get(d, el.dataset.w) || 0);
      if (el.dataset.t) { const t = get(d, el.dataset.t) ?? ''; if (el.textContent !== String(t)) el.textContent = t; }
    }
    document.querySelectorAll('#lab .sailNm').forEach((el) => { if (el.textContent !== $('sailName').textContent) el.textContent = $('sailName').textContent; });
    // what is wrong with her: chips (the rig has its own gauge, from main, beside them)
    const chips = [$('pos').textContent.replace('!', ''), ...$('pStatus').textContent.split(' · ')].filter(Boolean).map((t) => t.replace(/^At anchor.*/, 'At anchor: A / D swing her'));
    const ch = chips.map((t) => `<span class="chip${/anchor/.test(t) ? '' : ' bad'}">${t}</span>`).join('') + (d.gauge && !touch ? `<span class="chip ${d.gauge > 0 ? 'good' : 'worse'}">${d.gaugeTxt}</span>` : '') // a phone has no room: the floater says it when it changes;
    if ($('labChips').innerHTML !== ch) $('labChips').innerHTML = ch;
    // the shot loaded: its name and reach, and whether she is inside it. Shot that would not reach her is dimmed
    const reach = (k) => p.range(k, p.sides[0]), far = (k) => e && e.active && dist > reach(k);
    document.querySelectorAll('#ammo .slot').forEach((el) => el.classList.toggle('far', !!far(el.dataset.ammo)));
    const k = p.ammo, sl = `${AMMO[k].long} · ${far(k) ? `<b>she is out of range</b> (${Math.round(reach(k))} yds)` : `reaches ${Math.round(reach(k))} yds`}`;
    if ($('labShot').innerHTML !== sl) $('labShot').innerHTML = sl;
  },
  css: `
/* ================= shared ================= */
.mbs{display:flex;flex-direction:column;gap:2px}
.mb{display:block;height:5px;width:100%;background:rgba(0,0,0,.55);border-radius:3px;overflow:hidden}
.mb b{display:block;height:100%;transition:width .25s} .mb .h{background:#e08a4a} .mb .s{background:#f3ead2} .mb .c{background:#6fb1ee}
.mr{display:grid;grid-template-columns:32px 1fr;align-items:center;gap:6px;font-size:10.5px;line-height:12px}
.lab-float{position:fixed;left:0;top:0;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000,0 0 2px #000;white-space:nowrap}
#labMe{display:flex;flex-direction:column;align-items:center;gap:3px} #labMe .me-sea{display:none}
#labChips{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;max-width:420px} #labChips:empty{display:none}
.chip{font-size:12px;padding:1px 9px;border-radius:10px;background:rgba(8,14,22,.72);border:1px solid var(--line);text-shadow:none}
.chip.bad{border-color:#e0685c;color:#ffc9c2;animation:clockpulse 1.2s ease-in-out infinite} .chip.good{border-color:#7fce7a;color:#c9f5c4} .chip.worse{border-color:#c98a5c;color:#ffd9bf}
body:not([data-hud=classic]) #rigTag{position:static;transform:none!important;width:170px;padding:3px 8px;border-radius:8px;background:rgba(8,14,22,.6)}
body:not([data-hud=classic]) #rigTag:not(.on){display:none}
/* arc labels */
.lab-arc{position:fixed;left:0;top:0;font:400 14px var(--head);letter-spacing:.5px;padding:1px 10px;border-radius:12px;background:rgba(8,14,22,.5);text-shadow:0 1px 3px #000;white-space:nowrap;pointer-events:none;transition:opacity .2s}
.lab-arc.load{color:#ff9a8a;opacity:.8} .lab-arc.ready{color:#e8f3e2;opacity:.55} .lab-arc.bear{color:#1b1404;background:#ffd86e;font-size:18px;padding:2px 14px;box-shadow:0 0 16px rgba(255,216,110,.65);text-shadow:none}
/* her card on her marker */
.lab-tag{margin:3px auto 0;width:118px;padding:4px 7px;border-radius:7px;background:rgba(8,14,22,.6);text-align:left}
.lab-tag .mr{font-size:10px;grid-template-columns:30px 1fr} .lab-tag .ps{font-size:11px;font-style:italic;margin-top:3px;white-space:normal;line-height:1.15;text-align:center}
body[data-hud=trim] #tag .h,body[data-hud=sea] #tag .h,body[data-hud=trim] #tag.off .lab-tag,body[data-hud=sea] #tag.off .lab-tag{display:none}
/* the orders: one line, in full while new */
body:not([data-hud=classic]) #objText{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
body:not([data-hud=classic]) #objective.fresh #objText{white-space:normal}
/* messages, by kind */
#labSay,#labAlert{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none}
#labAlert{top:90px;width:min(600px,80vw)} #labAlert .toast{background:rgba(40,8,6,.82);border-color:#e0685c;font:400 22px var(--head);letter-spacing:.5px;color:#ffd2ca;padding:3px 18px}
#labAlert .toast.big{background:rgba(8,14,22,.82);border-color:var(--brass);color:#ffe29a}
#labSay{width:min(560px,60vw)} #labSay .toast{font-size:15px;background:rgba(8,14,22,.86)}
body:not([data-hud=classic]) #toasts{top:auto;bottom:118px;width:auto;max-width:60vw} body:not([data-hud=classic]) #toasts .toast{font-size:13px;padding:2px 12px}
body:not([data-hud=classic]) #toasts .toast:not(:last-child),#labSay .toast:nth-last-child(n+3),#labAlert .toast:nth-last-child(n+2){display:none}
/* the classic pieces no pitch keeps: the keys box, the battery boxes (the water says it now), the wind word, the corner status */
body:not([data-hud=classic]) #help,body:not([data-hud=classic]) .battery,body:not([data-hud=classic]) #ammoTip,body:not([data-hud=classic]) #pStatus,body:not([data-hud=classic]) #pos,body:not([data-hud=classic]) #windName{display:none!important}
body:not([data-hud=classic]) #hud.m-melee #lab{display:none}
/* the shot row (desktop): four equal buttons, the shot line over them */
body:not([data-hud=classic]):not(.touch) #guns{flex-direction:column;align-items:center;gap:4px;padding:6px 8px 7px;bottom:10px}
body:not([data-hud=classic]) #ammo{gap:6px}
body:not([data-hud=classic]) .slot{width:58px;height:54px;padding:5px 2px 3px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
body:not([data-hud=classic]) .slot .n{display:none} body:not([data-hud=classic]) .slot svg{width:24px;height:24px}
body:not([data-hud=classic]) .slot .c{font-size:11px} .slot.far:not(.sel):not(.out) svg{opacity:.4}
#labShot{font-size:12.5px;white-space:nowrap;color:var(--cream)} #labShot b{color:#ff9a8a;font-weight:400}
body.touch #labShot{display:none}
#labFan{display:none}
/* the reload ring: two halves, port on the left, starboard on the right, each sweeping from the top */
body:not([data-hud=classic]) .slot{position:relative}
body:not([data-hud=classic]) .slot.sel::before{content:'';position:absolute;inset:-4px;border-radius:inherit;pointer-events:none;
  --cl:#ff6a5a;--cr:#ff6a5a;
  background:conic-gradient(var(--cr) 0deg calc(var(--rr,0) * 180deg),rgba(0,0,0,.45) calc(var(--rr,0) * 180deg) 180deg,rgba(0,0,0,.45) 180deg calc(360deg - var(--rl,0) * 180deg),var(--cl) calc(360deg - var(--rl,0) * 180deg) 360deg);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px))}
body:not([data-hud=classic]):not(.touch) .slot.sel::before{-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);padding:4px;-webkit-mask-composite:xor;mask-composite:exclude;border-radius:9px}
body:not([data-hud=classic]) .slot.sel.rl-ok::before{--cl:#ffd86e} body:not([data-hud=classic]) .slot.sel.rr-ok::before{--cr:#ffd86e}
body:not([data-hud=classic]) .slot.sel{border-color:transparent!important}

/* ================= phones held sideways: two thumbs ================= */
@media (max-height:540px){
  body.touch:not([data-hud=classic]) #guns{display:none!important}
  /* right thumb: FIRE, the four shots fanned round it, target and anchor above */
  body.touch:not([data-hud=classic]) #labFan{display:block;position:absolute;right:calc(0px + var(--sr));bottom:0;width:0;height:0}
  body.touch:not([data-hud=classic]) #labFan #ammo{display:block}
  body.touch:not([data-hud=classic]) #labFan .slot{position:absolute;width:50px;height:50px;border-radius:50%;padding:0;pointer-events:auto;background:rgba(10,20,32,.7);border:1px solid var(--line)}
  body.touch:not([data-hud=classic]) #labFan .slot svg{width:22px;height:22px} body.touch:not([data-hud=classic]) #labFan .slot .c{font-size:9.5px;line-height:1}
  body.touch:not([data-hud=classic]) #labFan .slot.sel{border:2px solid var(--brass);background:rgba(120,94,40,.75);box-shadow:0 0 12px rgba(215,178,90,.5)}
  #labFan .slot:nth-child(1){right:122px;bottom:12px} #labFan .slot:nth-child(2){right:110px;bottom:68px} #labFan .slot:nth-child(3){right:72px;bottom:108px} #labFan .slot:nth-child(4){right:16px;bottom:122px}
  body.touch:not([data-hud=classic]) #tbFire{right:calc(10px + var(--sr));bottom:10px;width:78px;height:62px;border-radius:16px;font-size:17px;flex-direction:column;line-height:1.05}
  body.touch:not([data-hud=classic]) #tbFire small{font-size:10px;opacity:.85}
  body.touch:not([data-hud=classic]) #tbFire.lab-go{background:#e8b84a;color:#1b1404;border-color:#ffe39a;box-shadow:0 0 18px rgba(255,216,110,.7)}
  body.touch:not([data-hud=classic]) #tbFire.lab-wait{background:rgba(90,40,34,.75);font-size:15px}
  body.touch:not([data-hud=classic]) #tbTgt,body.touch:not([data-hud=classic]) #tbAnc{width:42px;height:42px;font-size:10.5px;right:calc(10px + var(--sr))}
  body.touch:not([data-hud=classic]) #tbAnc{bottom:184px} body.touch:not([data-hud=classic]) #tbTgt{bottom:184px;right:calc(60px + var(--sr))}
  /* left thumb: the rudder, sail and camera above it, pause and full screen higher */
  body.touch:not([data-hud=classic]) #tbL,body.touch:not([data-hud=classic]) #tbR{width:62px;height:62px;bottom:10px}
  body.touch:not([data-hud=classic]) #tbL{left:calc(14px + var(--sl))} body.touch:not([data-hud=classic]) #tbR{left:calc(84px + var(--sl))}
  body.touch:not([data-hud=classic]) #tbUp,body.touch:not([data-hud=classic]) #tbDn,body.touch:not([data-hud=classic]) #tbCam{width:44px;height:44px;font-size:11px;bottom:84px}
  body.touch:not([data-hud=classic]) #tbUp{left:calc(14px + var(--sl))} body.touch:not([data-hud=classic]) #tbDn{left:calc(64px + var(--sl))} body.touch:not([data-hud=classic]) #tbCam{left:calc(114px + var(--sl));right:auto}
  body.touch:not([data-hud=classic]) #tbOar{width:44px;height:44px;font-size:11px;bottom:136px;left:calc(14px + var(--sl))}
  body.touch:not([data-hud=classic]) .tb.mini{width:34px;height:34px;top:auto;bottom:188px;left:calc(14px + var(--sl));right:auto} body.touch:not([data-hud=classic]) #tbFull{left:calc(56px + var(--sl))}
  /* between the thumbs, bottom centre: what is wrong with your ship, the rig gauge, small news above them */
  #labMe.dock{left:50%;top:auto;bottom:10px;transform:translateX(-50%)!important;width:calc(100vw - 420px);flex-direction:row;flex-wrap:wrap-reverse;justify-content:center;align-items:flex-end}
  #labMe.dock #labChips{max-width:100%;order:-1;width:100%}
  body:not([data-hud=classic]) #objective.fresh #objText{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal}
  .chip{font-size:10px;padding:0 7px} body:not([data-hud=classic]) #rigTag{width:140px;font-size:9.5px;padding:2px 6px} body:not([data-hud=classic]) #rigTag .h{margin-top:0}
  body:not([data-hud=classic]) #toasts{bottom:64px;max-width:calc(100vw - 400px)} body:not([data-hud=classic]) #toasts .toast{font-size:11px}
  /* boarding: a big button for the right thumb, over the fan, where target and anchor were */
  body.touch:not([data-hud=classic]) #boardGo{left:auto;right:calc(10px + var(--sr));bottom:182px;transform:none;font-size:19px;padding:4px 14px;border-radius:12px} body:not([data-hud=classic]) #boardGo small{font-size:10px}
  body.touch:not([data-hud=classic]):has(#boardGo:not(.hidden)) #tbTgt,body.touch:not([data-hud=classic]):has(#boardGo:not(.hidden)) #tbAnc{visibility:hidden}
  body:not([data-hud=classic]) #coach,body.touch:not([data-hud=classic]) #coach{top:auto;bottom:112px;width:min(300px,calc(100vw - 400px));font-size:11px;line-height:1.25;padding:4px 8px}
  #labAlert .toast{font-size:16px;padding:2px 14px} #labSay .toast{font-size:11.5px} #labSay .toast .face svg{width:24px;height:24px}
  .lab-arc{font-size:11.5px;padding:0 8px} .lab-arc.bear{font-size:14px;padding:1px 10px}
  .lab-tag{width:90px;padding:2px 5px} .lab-tag .ps{font-size:9.5px;margin-top:1px} .lab-tag .mr:not(:first-child){display:none} .lab-tag .mr{font-size:8.5px;grid-template-columns:22px 1fr}
}

/* ================= trim: the corners, smaller and fewer ================= */
body[data-hud=trim] #ePanel,body[data-hud=trim] #pPanel .sub,body[data-hud=trim] #pPanel .bar b{display:none}
body[data-hud=trim] #pPanel{width:180px;padding:5px 10px} body[data-hud=trim] #pPanel h3{font-size:16px}
body[data-hud=trim] #pPanel .bar{grid-template-columns:36px 1fr;font-size:11px;margin:2px 0} body[data-hud=trim] #pPanel .bar .t{height:6px}
body[data-hud=trim] #objective{font-size:14px;padding:4px 12px;max-width:min(580px,54vw);display:flex;align-items:center;gap:10px} body[data-hud=trim] #objective.hidden{display:none}
body[data-hud=trim] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=trim] #clock .t{width:70px}
body[data-hud=trim] #labSay{top:calc(var(--objB,52px) + 2px)}
body[data-hud=trim] #dial{padding:5px 10px 5px 5px;gap:8px} body[data-hud=trim] #radar{width:150px;height:150px}
body[data-hud=trim] #sailInfo{width:96px;font-size:12px;line-height:1.3} body[data-hud=trim] #sailInfo .big{font-size:22px}
body[data-hud=trim] #sailBars,body[data-hud=trim] #oarDial{height:28px;margin:3px 0}
body[data-hud=trim] #coach{bottom:120px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=trim] #boardGo{bottom:112px;font-size:24px;padding:4px 20px}
@media (max-height:540px){
  body[data-hud=trim] #pPanel{width:150px;padding:3px 8px} body[data-hud=trim] #pPanel h3{font-size:13px}
  body[data-hud=trim] #pPanel .bar{grid-template-columns:30px 1fr;font-size:9px;margin:1px 0} body[data-hud=trim] #pPanel .bar .t{height:5px}
  body[data-hud=trim] #objective{font-size:11.5px;padding:2px 9px;max-width:calc(100vw - 340px)} body[data-hud=trim] #clock{font-size:10.5px} body[data-hud=trim] #clock .t{width:46px}
  body[data-hud=trim] #labSay{width:calc(100vw - 340px)}
  body[data-hud=trim] #dial,body.touch[data-hud=trim] #dial{left:auto;right:calc(6px + var(--sr));top:6px;bottom:auto;transform:none;padding:3px 6px 3px 3px;gap:5px}
  body[data-hud=trim] #radar{width:92px;height:92px} body[data-hud=trim] #sailInfo{width:56px;font-size:10px} body[data-hud=trim] #sailInfo .big{font-size:17px}
  body[data-hud=trim] #sailName,body[data-hud=trim] #oars span{display:none} body[data-hud=trim] #sailBars,body[data-hud=trim] #oarDial{height:18px}
  body[data-hud=trim] #sailBars i{width:10px} body[data-hud=trim] #oarDial b{width:16px;height:16px;font-size:8px;letter-spacing:-1px}
}

/* ================= sea: nothing but the water, and a small chart ================= */
body[data-hud=sea] #pPanel,body[data-hud=sea] #ePanel,body[data-hud=sea] #dial{display:none!important}
body[data-hud=sea] #labMe .me-sea{display:block;padding:3px 8px 4px;border-radius:8px;background:rgba(8,14,22,.45)}
#labMe .kn{font-size:12px} #labMe .kn b{font:400 18px var(--head);color:var(--brass)} #labMe .me-sea .mbs{width:120px;margin:2px auto 0;text-align:left}
body[data-hud=sea] #guns{background:rgba(8,14,22,.45);border-color:rgba(215,178,90,.3)}
#labMini{position:absolute;left:calc(10px + var(--sl));bottom:10px;width:150px;height:150px} #labMini #radar{width:100%;height:100%}
body[data-hud=sea] #objective{top:8px;left:calc(8px + var(--sl));transform:none;max-width:min(420px,38vw);text-align:left;font-size:13px;padding:4px 11px;background:rgba(8,18,30,.6);border-color:rgba(201,162,74,.4)}
body[data-hud=sea] #clock{margin:2px 0 0;text-align:left;font-size:12px} body[data-hud=sea] #clock .t{margin:2px 0 0;width:130px}
body[data-hud=sea] #labSay{top:8px;left:auto;right:calc(10px + var(--sr));transform:none;align-items:flex-end;width:min(440px,38vw)}
body[data-hud=sea] #coach{bottom:120px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=sea] #boardGo{bottom:112px;font-size:24px;padding:4px 20px}
@media (max-height:540px){
  #labMini{left:auto;right:calc(6px + var(--sr));top:6px;bottom:auto;width:96px;height:96px}
  body[data-hud=sea] #objective{font-size:11px;padding:3px 9px;max-width:calc(100vw - 130px - var(--sl))}
  body[data-hud=sea] #labSay{top:auto;bottom:auto;left:calc(8px + var(--sl));right:auto;top:calc(var(--objB,40px) + 4px);align-items:flex-start;width:min(330px,50vw)}
  body[data-hud=sea] #labMe.dock .me-sea{display:flex;gap:8px;align-items:center;padding:2px 8px}
  body[data-hud=sea] #labMe .me-sea .mbs{width:56px;margin:0} body[data-hud=sea] #labMe .me-sea .mr:not(:first-child){display:none} body[data-hud=sea] #labMe .mr{font-size:8.5px;grid-template-columns:22px 1fr;gap:4px}
  #labMe .kn{font-size:10px} #labMe .kn b{font-size:15px}
}

/* ================= rail: one band along the top, the chart a porthole off it ================= */
body[data-hud=rail] #pPanel,body[data-hud=rail] #ePanel,body[data-hud=rail] #dial{display:none!important}
body[data-hud=rail] #hud.m-melee #labRail,body[data-hud=rail] #hud.m-melee #labPort2{display:none}
#labRail{position:absolute;top:0;left:0;right:0;height:62px;padding:0 calc(14px + var(--sr)) 0 calc(150px + var(--sl));display:flex;align-items:center;gap:22px;background:linear-gradient(rgba(8,16,26,.9),rgba(8,16,26,.76));border-bottom:1px solid var(--line);pointer-events:none}
#labRail .cell{display:flex;flex-direction:column;justify-content:center;min-width:0}
#labRail .me,#labRail .her{width:250px;flex:none} #labRail .her{margin-left:auto;text-align:right}
#labRail .mbs{gap:2px} #labRail .mr{grid-template-columns:36px 1fr;font-size:11px;line-height:12px} #labRail .mr .mb{height:6px}
#labRail .her .mr{grid-template-columns:1fr 36px} #labRail .her .mr span:first-child{order:2;text-align:left}
#labRail .nm{font:400 17px/1.1 var(--head);color:var(--brass);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:3px}
#labRail .her .nm{color:#ffb4aa} #labRail .ps{font:italic 11px var(--body);color:var(--cream);opacity:.8;margin-right:4px}
#labRail .spd{font-size:12px;flex:none;line-height:1.2} #labRail .spd b{font:400 21px var(--head);color:var(--brass)} #labRail .sailNm{font-size:12px;opacity:.85}
#labRail #sailBars,#labRail #oarDial{height:14px;margin:2px 0 0;gap:3px} #labRail #sailBars i{width:10px} #labRail #oarDial b{width:20px;height:14px;font-size:9px}
#labRail .duel{flex:1;align-items:center;gap:5px;max-width:330px;margin:0 auto}
.tw{display:grid;grid-template-columns:40px 130px 1fr;align-items:center;gap:7px;width:100%;font-size:11px}
.tw .lb{text-align:right;opacity:.85} .tw .lb.good{color:#a9e6a4;opacity:1} .tw .lb.bad{color:#ff9a8a;opacity:1} .tw .vd{white-space:nowrap;font-size:11.5px} .tw .vd.good{color:#a9e6a4} .tw .vd.bad{color:#ff9a8a}
.tug{position:relative;height:8px;border-radius:4px;background:#c4473a;box-shadow:0 1px 3px rgba(0,0,0,.6)} .tug i{display:block;height:100%;border-radius:4px 0 0 4px;background:#e8c46a;transition:width .4s}
.tug u{position:absolute;left:50%;top:-3px;width:2px;height:14px;margin-left:-1px;background:rgba(255,255,255,.75)} .tug u.good{left:53.5%;background:#7fce7a;width:2px;height:14px}
#labPort2{position:absolute;left:calc(10px + var(--sl));top:6px;width:128px;height:128px;border-radius:50%;box-shadow:0 3px 12px rgba(0,0,0,.55)} #labPort2 #radar{width:100%;height:100%}
body[data-hud=rail] #objective{top:70px;max-width:min(640px,54vw);font-size:13.5px;padding:3px 12px;display:flex;align-items:center;gap:10px;background:rgba(8,18,30,.6)}
body[data-hud=rail] #objective.hidden{display:none} body[data-hud=rail] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=rail] #clock .t{width:60px}
body[data-hud=rail] #labSay{top:68px;z-index:4} body[data-hud=rail]:has(#labSay .toast) #objective{visibility:hidden}
body[data-hud=rail] #coach{bottom:120px;top:auto;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=rail] #boardGo{bottom:112px;font-size:24px;padding:4px 20px}
body[data-hud=rail] #ptBadge{top:auto;bottom:6px}
@media (max-height:540px){
  #labRail{height:42px;gap:12px;padding-left:calc(98px + var(--sl))}
  #labRail .me,#labRail .her{width:120px} #labRail .nm{font-size:12.5px;margin-bottom:2px} #labRail .ps{display:none}
  #labRail .mr{grid-template-columns:26px 1fr;font-size:8.5px;line-height:8px;gap:4px} #labRail .her .mr{grid-template-columns:1fr 26px} #labRail .mr .mb{height:4px} #labRail .mbs{gap:1px}
  #labRail .spd{font-size:10px} #labRail .spd b{font-size:15px} #labRail .sailNm{display:none}
  #labRail #sailBars,#labRail #oarDial{height:9px} #labRail #sailBars i{width:7px} #labRail #oarDial b{width:13px;height:9px;font-size:7px;letter-spacing:-1px}
  #labPort2{top:4px;width:84px;height:84px}
  #labRail .duel{gap:2px;max-width:240px} .tw{grid-template-columns:30px 90px;gap:4px;font-size:9px} .tw .vd{display:none} .tug{height:6px} .tug u{height:10px;top:-2px}
  body[data-hud=rail] #objective,body[data-hud=rail] #labSay{top:46px} body[data-hud=rail] #objective{font-size:11px;padding:2px 9px;max-width:calc(100vw - 260px)} body[data-hud=rail] #clock{font-size:10.5px} body[data-hud=rail] #clock .t{width:40px}
  body[data-hud=rail] #labSay{width:calc(100vw - 260px)}
}
`,
};
