import { pointOfSail, wrap, AMMO } from './ship.js';

// The fight HUD: one band along the top for your ship and hers (with the gun and boarding forecasts between them),
// the chart a porthole hanging off it. It is laid over the HUD in index.html, moving the pieces it keeps and hiding
// the rest (the corner panels, the dial, the battery boxes, the keys box).
// What goes where, from asking what a captain needs to know, how often, and where the eye is at the time:
//   every second  can I fire, which side?   -> the arcs on the water turn gold, the FIRE button too, and the reload ring on the loaded shot
//                 is the rig about to go, am I aground, on fire?  -> under your own ship
//   every few s   how is she? can I trade broadsides, or board her?  -> the band
//                 which shot, does it reach?  -> one row of equal shot buttons, the loaded one saying how far it reaches
//   now and then  my hull, sails, crew; the orders; the clock; the chart
//   when it happens, by kind: someone speaking (a caption with their face), trouble (one big line), small news (quiet)
// On a phone held sideways, with two thumbs: nothing to press along the top; the right thumb has FIRE with the four
// shots fanned round it; the left thumb has the rudder with sail and camera above; rarer buttons sit higher.
const $ = (id) => document.getElementById(id);
let store = null, used = {}, hintNow = null, hintT = 0, offT = 0, sprintT = 0;
let G, project, root = null, binds = [], objWas = '', objT = 0, clockWas = null;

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
  const herHull = Math.max(1, e.hull); // she fights until it is gone
  const tMe = herHull / (gunRate(p) || 1e-6), tHer = Math.max(1, p.hull) / (gunRate(e) || 1e-6);
  const g = e.isFort ? null : tHer / (tMe + tHer); // over 0.5: you sink her first
  // Boarding: the deck fight's own tug (game.js: each side's strength is crew x melee x readiness)
  const sp = G.api.strength(p), se = G.api.strength(e), b = sp / (sp + se || 1);
  return { g, gq: tHer / tMe, b, odds: sp / (se || 1) };
}
// ---- verbs that appear when they apply ----
// One key hint at a time, in the chips under your ship, when the thing it does would help right now. Each retires
// once you have used its key enough times (remembered between visits), so a captain who knows the game sees none.
// A phone shows none: its buttons say what they do.
const HINTS = [
  // under oars: how to sprint (until she has sprinted)
  { id: 'shift', n: 1, text: 'Hold <kbd>Shift</kbd> to sprint', when: (p) => p.spec.oars && !p.spent },
  // she bears and the guns are loaded, but you have not fired yet this fight
  { id: ' ', n: 3, text: '<kbd>Space</kbd> fires the side that bears', after: 3, when: (p) => !G.fired && G.state === 'battle' && p.sides.some((sd) => p.reload[sd] <= 0 && G.api.foesOf(p).some((o) => G.api.inArc(p, sd, o, 1.05))) },
  // she has been off the screen a while: the camera that faces her
  { id: 'v', n: 2, text: '<kbd>V</kbd> turns the camera to face her', after: 4, when: (p, e) => e && e.active && G.cam.mode !== 'combat' && offT > 4 },
  // more than one foe, and the one you are watching is not the nearest
  { id: 't', n: 2, text: '<kbd>T</kbd> picks the next target', after: 5, when: (p, e) => { const fs = G.api.foesOf(p); if (fs.length < 2 || !e) return false; const d = G.api.sep(p, e); return fs.some((o) => o !== e && G.api.sep(p, o) < d - 120); } },
  // stopped in a calm with guns to bring round: the anchor and its spring
  { id: 'g', n: 1, text: '<kbd>G</kbd> drops anchor: steadier guns', after: 8, when: (p) => !p.spec.oars && !p.anchored && !p.aground && G.world.wind.str < 0.3 && p.speed < 2 && G.battleT > 10 },
];
function loadUsed(s) { store = s; try { used = JSON.parse(store.get('broadside.used') || '{}') || {}; } catch (e) { used = {}; } }
function hint(p, e, dt, touch) {
  // how long she has been off the screen (or behind the camera)
  if (e && e.active) { const q = project({ x: e.pos.x, y: 4, z: e.pos.z }); const off = q.behind || q.x < 0 || q.x > innerWidth || q.y < 0 || q.y > innerHeight; offT = off ? offT + dt : 0; } else offT = 0;
  if (touch || G.coach || !$('coach').classList.contains('hidden') || G.state !== 'battle') { hintNow = null; return null; } // never beside the coach
  if (hintNow && ((used[hintNow.id] || 0) >= hintNow.n || !hintNow.when(p, e))) { hintNow = null; hintT = -3; } // done, or no longer applies: a pause before the next
  hintT += dt;
  // none showing, or one has been up for six seconds and one ahead of it in the list now applies (Space before G)
  if ((!hintNow && hintT > 0) || (hintNow && hintT > 6)) {
    for (const h of HINTS) {
      if (h === hintNow) break;
      if ((used[h.id] || 0) >= h.n || !h.when(p, e)) { h.t = 0; continue; }
      if ((h.t = (h.t || 0) + dt) >= (h.after || 0)) { hintNow = h; hintT = 0; break; }
    }
  }
  return hintNow;
}
const get = (d, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), d);

// what sits under your ship, the messages by kind, the shot line, the thumb fan
const SHARED = `<div id="labMe" class="lab-float"><div id="labChips"></div><div id="labRig"></div></div>
  <div id="labTop"><div id="labSay" data-max="2"></div><div id="labAlert" data-max="1"></div></div><div id="labShot"></div><div id="labFan"></div>`;

const RAIL = `<div id="labRail"><div class="cell me"><b class="nm" data-t="me.name"></b><div class="mbs">${rows('me')}</div></div>
      <div class="cell spd"><div><b data-t="kn"></b> kn</div><div class="sailNm"></div><div id="labSails"></div></div>
      <div class="cell duel" id="labDuel"><div class="tw g"><span class="lb">Guns</span><div class="tug"><i></i><u></u></div><span class="vd"></span></div><div class="tw b"><span class="lb">Board</span><div class="tug"><i></i><u></u><u class="good"></u></div><span class="vd"></span></div></div>
      <div class="cell her"><div class="nm"><small class="ps" data-t="her.sailing"></small> <b data-t="her.name"></b></div><div class="mbs">${rows('her')}</div></div>
      <div id="labPort2"></div></div>`; // the chart, a porthole hanging off the band
const MOVES = [['radar', '#labPort2'], ['sailBars', '#labSails'], ['oarDial', '#labSails']];

function build() {
  document.body.classList.add('rail');
  root = document.createElement('div'); root.id = 'lab'; root.innerHTML = SHARED + RAIL;
  $('hud').appendChild(root);
  G.radarBig = 1.8; // the porthole chart draws its ships larger (view.js drawRadar)
  const touch = document.body.classList.contains('touch');
  // the rig gauge joins what sits under your ship; on a phone the shots fan round FIRE, on a desktop the shot line sits over them
  for (const [id, sel] of [...MOVES, ['rigTag', '#labRig'], touch ? ['ammo', '#labFan'] : ['labShot', '#guns']]) document.querySelector(sel).appendChild($(id));
  binds = [...document.querySelectorAll('#lab [data-w],#lab [data-t]')];
}

// a label on the water at a point beside your ship (x yards to starboard, z ahead), kept clear of the screen's edges
function pin(el, p, x, z, dy = 0) {
  const s = Math.sin(p.heading), c = Math.cos(p.heading);
  const q = project({ x: p.pos.x - c * x + s * z, y: 2, z: p.pos.z + s * x + c * z });
  const W = innerWidth, H = innerHeight, touch = document.body.classList.contains('touch'), w = el.offsetWidth / 2 + 8, h = el.offsetHeight / 2 + 4;
  const lx = touch ? 170 + w : w, rx = touch ? 240 + w : w, top = 90 + h;
  let floor = H - (touch ? 90 : 150); // off the thumbs, the band, the shot row, and whatever stands above it: the coach, small news, the Board button
  for (const o of [$('coach'), $('boardGo'), ...document.querySelectorAll('#toasts .toast')]) if (o && o.getClientRects().length && !o.classList.contains('hidden')) floor = Math.min(floor, o.getBoundingClientRect().top - 4);
  const bottom = H - floor + h;
  const x2 = Math.max(lx, Math.min(W - rx, q.x)), y2 = Math.max(top, Math.min(H - bottom, q.y + dy));
  el.style.display = q.behind ? 'none' : '';
  el.style.transform = `translate(-50%,-50%) translate(${x2}px,${y2}px)`;
}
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

export const HUD = {
  install(g, proj) {
    G = g; project = proj; G.hudForecast = forecast; // the balance tools check the forecast against fights
    loadUsed(g.view ? g.view.store || { get: () => null, set() {} } : { get: () => null, set() {} });
    build();
  },
  // a key the player pressed (view.js): the hints it answers retire once it has been used enough
  used(k) {
    if (k === 'tab') k = 't';
    if (k === 'arrowup' || k === 'arrowdown' || k === 'shift') return; // Shift counts once she has really sprinted (frame)
    used[k] = (used[k] || 0) + 1;
    if (store) store.set('broadside.used', JSON.stringify(used));
  },
  // has the player ever used this key (view.js: the nudge towards H stops once H has been found)
  knows: (k) => (used[k] || 0) > 0,
  forgetHints() { used = {}; hintNow = null; if (store) store.set('broadside.used', '{}'); }, // the playtest panel's reset  // where a toast goes (view.js): someone speaking, trouble, or small news
  box(el, cls) {
    if (!$('hud').classList.contains('m-battle')) { delete $('toasts').dataset.max; return $('toasts'); } // in port or a boarding: the plain stack
    if (el.classList.contains('said')) return $('labSay');
    if (cls === 'bad' || cls === 'big') return $('labAlert');
    $('toasts').dataset.max = 1;
    return $('toasts');
  },
  frame(tick, dt) {
    if (!G.player || !root) return;
    const p = G.player, e = G.enemy, battle = G.state === 'battle', dist = e ? G.api.sep(p, e) : 1e9, touch = document.body.classList.contains('touch');
    const o = $('tag').querySelector('.o'); if (o) o.style.display = dist < 75 && !touch ? '' : 'none'; // a phone: the Board button carries the odds // the boarding odds once close
    // under your ship (docked between the thumbs on a phone, where the sea is too small to spare)
    const me = $('labMe'), dock = touch && innerHeight <= 540;
    me.classList.toggle('dock', dock);
    if (dock) me.style.transform = ''; else pin(me, p, 0, -p.spec.L * 0.5 - 4, 30);
    // gold FIRE when a loaded side bears (the arc on the water turns gold too)
    let fire = false;
    for (const side in BAT_EL) if (p.bat[side] && battle && $(BAT_EL[side]).classList.contains('bear')) fire = true;
    const fb = $('tbFire');
    fb.classList.toggle('lab-go', fire);
    if (fb.innerHTML !== 'FIRE') fb.innerHTML = 'FIRE';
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
    // a ticking clock must not rewrap the orders: hold its width while its words stay the same (only the digits change)
    const ck = $('clock'), cw = $('clockText').textContent.replace(/\d/g, '0');
    if (cw !== clockWas) { clockWas = cw; ck.style.minWidth = ''; ck.style.minWidth = ck.offsetWidth + 6 + 'px'; }
    { const b2 = $('labRail').getBoundingClientRect().bottom + 4; document.querySelectorAll('.pip').forEach((el) => { if (el.style.display !== 'none' && el.getBoundingClientRect().top < b2) el.style.display = 'none'; }); } // other ships' labels: not under the band
    { // nothing hides under what stacks along the top (the band, the orders, someone speaking)
      let band = 0;
      // whoever is speaking sits where the orders are (they hide while someone speaks); trouble stacks under them both
      const ob = $('objective'), speaking = !!$('labSay').firstChild, obOn = ob.getClientRects().length && !ob.classList.contains('hidden');
      $('labTop').style.top = !speaking && obOn ? ob.getBoundingClientRect().bottom + 6 + 'px' : '';
      for (const id of ['labRail', 'objective', 'labSay', 'labAlert', 'pPanel']) { const el = $(id); if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue; const r = el.getBoundingClientRect(); if (r.height && r.top < innerHeight * 0.45 && r.left < innerWidth / 2 + 160 && r.right > innerWidth / 2 - 160) band = Math.max(band, r.bottom); }
      const tag = $('tag'); tag.style.marginTop = ''; const r = tag.getBoundingClientRect();
      if (band && r.height && r.top < band + 4) tag.style.marginTop = band + 4 - r.top + 'px';
    }
    const hn = hint(p, e, dt || 0, touch);
    if (tick % 4) return;
    duel(p, e, dist);
    const hr = $('labRail').querySelector('.her .mr'); hr.style.display = e && e.isFort ? 'none' : ''; // a fort has no hull to show
    const d = data();
    for (const el of binds) {
      if (el.dataset.w) el.style.width = pct(get(d, el.dataset.w) || 0);
      if (el.dataset.t) { const t = get(d, el.dataset.t) ?? ''; if (el.textContent !== String(t)) el.textContent = t; }
    }
    document.querySelectorAll('#lab .sailNm').forEach((el) => { if (el.textContent !== $('sailName').textContent) el.textContent = $('sailName').textContent; });
    // what is wrong with her: chips (the rig has its own gauge, from main, beside them), then the one key hint that applies now
    sprintT = p.sprinting ? sprintT + 4 * (dt || 0) : 0; // tapping Shift is not holding it: count a sprint held for a second and a half
    if (sprintT > 1.5 && !used.shift) { used.shift = 1; if (store) store.set('broadside.used', JSON.stringify(used)); }
    const chips = [$('pos').textContent.replace('!', ''), ...$('pStatus').textContent.split(' · ')].filter(Boolean).map((t) => t.replace(/^At anchor.*/, 'At anchor: A / D swing her'));
    const ch = chips.map((t) => `<span class="chip${/anchor/.test(t) ? '' : ' bad'}">${t}</span>`).join('') + (hn ? `<span class="chip hint">${hn.text}</span>` : '') + (d.gauge && !touch ? `<span class="chip ${d.gauge > 0 ? 'good' : 'worse'}">${d.gaugeTxt}</span>` : '') // a phone has no room: the floater says it when it changes;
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
#labMe{display:flex;flex-direction:column;align-items:center;gap:3px}
#labChips{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;max-width:420px} #labChips:empty{display:none}
.chip{font-size:12px;padding:1px 9px;border-radius:10px;background:rgba(8,14,22,.72);border:1px solid var(--line);text-shadow:none}
.chip.hint{border-color:var(--brass);color:#ffe9b0} .chip kbd{font-size:11px;padding:0 4px}
.chip.bad{border-color:#e0685c;color:#ffc9c2;animation:clockpulse 1.2s ease-in-out infinite} .chip.good{border-color:#7fce7a;color:#c9f5c4} .chip.worse{border-color:#c98a5c;color:#ffd9bf}
body.rail #rigTag{position:static;transform:none!important;width:170px;padding:3px 8px;border-radius:8px;background:rgba(8,14,22,.6)}
body.rail #rigTag:not(.on){display:none}
/* the orders: one line, in full while new */
body.rail #objText{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
body.rail #objective.fresh #objText{white-space:normal}
/* messages, by kind */
#labTop{position:absolute;left:50%;transform:translateX(-50%);top:68px;z-index:4;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
#labSay,#labAlert{display:flex;flex-direction:column;align-items:center;gap:4px} #labSay:empty,#labAlert:empty{display:none}
#labAlert{width:min(600px,80vw)} #labAlert .toast{background:rgba(40,8,6,.82);border-color:#e0685c;font:400 22px var(--head);letter-spacing:.5px;color:#ffd2ca;padding:3px 18px}
#labAlert .toast.big{background:rgba(8,14,22,.82);border-color:var(--brass);color:#ffe29a}
#labSay{width:min(560px,60vw)} #labSay .toast{font-size:15px;background:rgba(8,14,22,.86)}
body.rail #hud.m-battle #toasts{top:auto;bottom:118px;width:auto;max-width:60vw} body.rail #hud.m-battle #toasts .toast{font-size:13px;padding:2px 12px}
body.rail #hud.m-battle #toasts .toast:not(:last-child),#labSay .toast:nth-last-child(n+3),#labAlert .toast:nth-last-child(n+2){display:none}
/* the classic pieces no pitch keeps: the keys box, the battery boxes (the water says it now), the wind word, the corner status */
body.rail #help:not(.open),body.rail .battery,body.rail #ammoTip,body.rail #pStatus,body.rail #pos,body.rail #windName{display:none!important}
body.rail #hud.m-melee #lab{display:none}
/* the shot row (desktop): four equal buttons, the shot line over them */
body.rail:not(.touch) #guns{flex-direction:column;align-items:center;gap:4px;padding:6px 8px 7px;bottom:10px}
body.rail #ammo{gap:6px}
body.rail .slot{width:58px;height:54px;padding:5px 2px 3px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
body.rail .slot .n{display:none} body.rail .slot svg{width:24px;height:24px}
body.rail .slot .c{font-size:11px} .slot.far:not(.sel):not(.out) svg{opacity:.4}
#labShot{font-size:12.5px;white-space:nowrap;color:var(--cream)} #labShot b{color:#ff9a8a;font-weight:400}
body.touch #labShot{display:none}
#labFan{display:none}
/* the reload ring: two halves, port on the left, starboard on the right, each sweeping from the top */
body.rail .slot{position:relative}
body.rail .slot.sel::before{content:'';position:absolute;inset:-4px;border-radius:inherit;pointer-events:none;
  --cl:#ff6a5a;--cr:#ff6a5a;
  background:conic-gradient(var(--cr) 0deg calc(var(--rr,0) * 180deg),rgba(0,0,0,.45) calc(var(--rr,0) * 180deg) 180deg,rgba(0,0,0,.45) 180deg calc(360deg - var(--rl,0) * 180deg),var(--cl) calc(360deg - var(--rl,0) * 180deg) 360deg);
  -webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px))}
body.rail:not(.touch) .slot.sel::before{-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);padding:4px;-webkit-mask-composite:xor;mask-composite:exclude;border-radius:9px}
body.rail .slot.sel.rl-ok::before{--cl:#ffd86e} body.rail .slot.sel.rr-ok::before{--cr:#ffd86e}
body.rail .slot.sel{border-color:transparent!important}

/* ================= phones held sideways: two thumbs ================= */
@media (max-height:540px){
  body.touch.rail #guns{display:none!important}
  /* right thumb: FIRE, the four shots fanned round it, target and anchor above */
  body.touch.rail #labFan{display:block;position:absolute;right:calc(0px + var(--sr));bottom:0;width:0;height:0}
  body.touch.rail #labFan #ammo{display:block}
  body.touch.rail #labFan .slot{position:absolute;width:50px;height:50px;border-radius:50%;padding:0;pointer-events:auto;background:rgba(10,20,32,.7);border:1px solid var(--line)}
  body.touch.rail #labFan .slot svg{width:22px;height:22px} body.touch.rail #labFan .slot .c{font-size:9.5px;line-height:1}
  body.touch.rail #labFan .slot.sel{border:2px solid var(--brass);background:rgba(120,94,40,.75);box-shadow:0 0 12px rgba(215,178,90,.5)}
  #labFan .slot:nth-child(1){right:122px;bottom:12px} #labFan .slot:nth-child(2){right:110px;bottom:68px} #labFan .slot:nth-child(3){right:66px;bottom:116px} #labFan .slot:nth-child(4){right:16px;bottom:122px}
  body.touch.rail #tbFire{right:calc(10px + var(--sr));bottom:10px;width:78px;height:62px;border-radius:16px;font-size:17px;flex-direction:column;line-height:1.05}
  body.touch.rail #tbFire small{font-size:10px;opacity:.85}
  body.touch.rail #tbFire.lab-go{background:#e8b84a;color:#1b1404;border-color:#ffe39a;box-shadow:0 0 18px rgba(255,216,110,.7)}
  body.touch.rail #tbTgt,body.touch.rail #tbAnc{width:42px;height:42px;font-size:10.5px;right:calc(10px + var(--sr))}
  body.touch.rail #tbAnc{bottom:184px} body.touch.rail #tbTgt{bottom:184px;right:calc(60px + var(--sr))}
  /* left thumb: the rudder, sail and camera above it, pause and full screen higher */
  body.touch.rail #tbL,body.touch.rail #tbR{width:62px;height:62px;bottom:10px}
  body.touch.rail #tbL{left:calc(14px + var(--sl))} body.touch.rail #tbR{left:calc(84px + var(--sl))}
  body.touch.rail #tbUp,body.touch.rail #tbDn,body.touch.rail #tbCam{width:44px;height:44px;font-size:11px;bottom:84px}
  body.touch.rail #tbUp{left:calc(14px + var(--sl))} body.touch.rail #tbDn{left:calc(64px + var(--sl))} body.touch.rail #tbCam{left:calc(114px + var(--sl));right:auto}
  body.touch.rail #tbOar{width:44px;height:44px;font-size:11px;bottom:136px;left:calc(14px + var(--sl))}
  body.touch.rail .tb.mini{width:34px;height:34px;top:auto;bottom:188px;left:calc(14px + var(--sl));right:auto} body.touch.rail #tbFull{left:calc(56px + var(--sl))}
  /* between the thumbs, bottom centre: what is wrong with your ship, the rig gauge, small news above them */
  #labMe.dock{left:50%;top:auto;bottom:10px;transform:translateX(-50%)!important;width:calc(100vw - 420px);flex-direction:row;flex-wrap:wrap-reverse;justify-content:center;align-items:flex-end}
  #labMe.dock #labChips{max-width:100%;order:-1;width:100%}
  .chip{font-size:10px;padding:0 7px} body.rail #rigTag{width:140px;font-size:9.5px;padding:2px 6px} body.rail #rigTag .h{margin-top:0}
  body.rail #hud.m-battle #toasts{bottom:64px;max-width:calc(100vw - 400px)} body.rail #hud.m-battle #toasts .toast{font-size:11px}
  /* boarding: a big button for the right thumb, over the fan, where target and anchor were */
  body.touch.rail #boardGo{left:auto;right:calc(10px + var(--sr));bottom:182px;transform:none;font-size:19px;padding:4px 14px;border-radius:12px} body.rail #boardGo small{font-size:10px}
  body.touch.rail:has(#boardGo:not(.hidden)) #tbTgt,body.touch.rail:has(#boardGo:not(.hidden)) #tbAnc{visibility:hidden}
  body.rail #coach,body.touch.rail #coach{top:auto;bottom:112px;width:min(300px,calc(100vw - 400px));font-size:11px;line-height:1.25;padding:4px 8px}
  #labAlert .toast{font-size:16px;padding:2px 14px} #labSay .toast{font-size:11.5px} #labSay .toast .face svg{width:24px;height:24px}
}

/* ================= rail: one band along the top, the chart a porthole off it ================= */
body.rail #hud:not(.m-port) #pPanel,body.rail #ePanel,body.rail #dial{display:none!important} #hud.m-port #lab{display:none} /* the home port keeps its own panel */
body.rail #hud.m-melee #labRail,body.rail #hud.m-melee #labPort2{display:none}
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
body.rail #objective{top:70px;max-width:min(640px,54vw);font-size:13.5px;padding:3px 12px;display:flex;align-items:center;gap:10px;background:rgba(8,18,30,.6)}
body.rail #objective.hidden{display:none} body.rail #clock{margin:0;white-space:nowrap;flex:none;text-align:center} body.rail #clock .t{width:60px}
body.rail:has(#labSay .toast) #objective{visibility:hidden}
body.rail #coach{bottom:120px;top:auto;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body.rail #boardGo{bottom:112px;font-size:24px;padding:4px 20px}
@media (max-height:540px){
  #labRail{height:42px;gap:12px;padding-left:calc(98px + var(--sl))}
  #labRail .me,#labRail .her{width:120px} #labRail .nm{font-size:12.5px;margin-bottom:2px} #labRail .ps{display:none}
  #labRail .mr{grid-template-columns:26px 1fr;font-size:8.5px;line-height:8px;gap:4px} #labRail .her .mr{grid-template-columns:1fr 26px} #labRail .mr .mb{height:4px} #labRail .mbs{gap:1px}
  #labRail .spd{font-size:10px} #labRail .spd b{font-size:15px} #labRail .sailNm{display:none}
  #labRail #sailBars,#labRail #oarDial{height:9px} #labRail #sailBars i{width:7px} #labRail #oarDial b{width:13px;height:9px;font-size:7px;letter-spacing:-1px}
  #labPort2{top:4px;width:84px;height:84px}
  #labRail .duel{gap:2px;max-width:240px} .tw{grid-template-columns:30px 90px;gap:4px;font-size:9px} .tw .vd{display:none} .tug{height:6px} .tug u{height:10px;top:-2px}
  body.rail #objective,#labTop{top:46px} body.rail #objective{font-size:11px;padding:2px 9px;max-width:calc(100vw - 260px)} body.rail #clock{font-size:10.5px} body.rail #clock .t{width:40px}
  body.rail #labSay{width:calc(100vw - 260px)}
}
`,
};
