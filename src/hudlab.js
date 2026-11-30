import { pointOfSail, wrap } from './ship.js';

// HUD prototypes, for the playtest build only (view.js and playtest.js reach this file behind __PLAYTEST__, so the
// public build drops it). Three pitches for a simpler HUD, picked from the pause menu, or with #hud=<name> (or
// #hud-<name>) in the address:
//   trim  the HUD as it is, streamlined: corners for your ship and the map, her numbers on her marker
//   sea   no panels: everything sits on the water, next to the ship it is about
//   rail  one band along the top edge for everything you check now and then; the water for what you check every second
// What all three share, from asking what a captain needs to know and how often:
//   every second  can I fire, and which side bears?   -> written on the water, at the end of each firing arc
//                 am I about to stall, run aground?   -> under your own ship, where you are already looking
//   every few s   how is she, can I board her?        -> on her marker
//                 what am I loaded with, does it reach -> the selected shot says its range, or that she is out of it
//   now and then  my hull, sails, crew; the orders; the clock; the map
//   when it happens, by kind: someone speaking (a caption with their face), trouble (one big line, centre), and
//                 small news (one quiet line by the guns). Before, all three shared one stack of toasts.
// Each layout reuses the classic HUD's own pieces (the guns bar, the radar, the target marker), moved and restyled.
export const LAYOUTS = ['classic', 'trim', 'sea', 'rail'];
const $ = (id) => document.getElementById(id);
let G, project, root = null, binds = [], cur = 'classic', home = null, objWas = '', objT = 0;

const pct = (v) => Math.max(0, Math.min(1, v)) * 100 + '%';
const rows = (who) => ['Hull', 'Sails', 'Crew'].map((l, i) => `<div class="mr"><span${i === 1 ? ` data-t="${who}.l2"` : ''}>${l}</span><span class="mb"><b class="${'hsc'[i]}" data-w="${who}.${['hull', 'sail', 'crew'][i]}"></b></span></div>`).join('');
// how she sails, in words a landsman follows: what the wind is doing to her
const SAILING = { 'In irons': 'Stalled, head to wind', 'Close-hauled': 'Sailing into the wind', 'Beam reach': 'Wind across her', 'Broad reach': 'Wind behind her', Running: 'Running downwind' };
// the weather gauge, as what it does to your aim (game.js: the upwind ship's spread is 0.75, the downwind 1.15)
const GAUGE = { 1: 'Upwind of her: steadier aim', '-1': 'Downwind: smoke in your eyes', 0: '' };

// what every layout shows, read from the game every few frames
function data() {
  const p = G.player, e = G.enemy, w = G.world.wind;
  const gauge = e && e.active && w.str > 0.3 ? G.gauge || 0 : 0;
  const her = e && {
    l2: e.isFort ? 'Guns' : e.spec.oars ? 'Oars' : 'Sails', name: e.name, hull: e.isFort ? 1 : e.hullR, sail: e.isFort ? e.gunsR : e.spec.oars ? e.stamina : e.sailR, crew: e.crewR,
    sailing: !e.active ? '' : e.spec.fixed ? '' : e.spec.oars ? (e.spent ? 'Oarsmen spent: she is stopped' : e.speed < 1 ? 'Lying still' : 'Under oars') : e.anchored ? 'At anchor' : SAILING[pointOfSail(wrap(e.heading - w.dir), e.spec.point)],
  };
  return {
    me: { l2: p.spec.oars ? 'Oars' : 'Sails', name: p.spec.name, hull: p.hullR, sail: p.spec.oars ? p.stamina : p.sailR, crew: p.crewR },
    her: her || {}, gauge, gaugeTxt: GAUGE[gauge], gaugeCls: gauge > 0 ? 'good' : gauge < 0 ? 'bad' : 'none',
    kn: (p.speed * 0.9).toFixed(1),
  };
}
const get = (d, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), d);

// the pieces every layout has: under your ship, the end of each arc, the three kinds of message
const SHARED = `<div id="labMe" class="lab-float"><div class="me-sea"><div class="kn"><b data-t="kn"></b> kn <span id="labSail"></span></div><div class="mbs">${rows('me')}</div></div><div id="labChips"></div></div>
  <div class="lab-arc" id="labPort"></div><div class="lab-arc" id="labStbd"></div><div class="lab-arc" id="labBow"></div><div class="lab-arc" id="labStern"></div>
  <div id="labSay" data-max="2"></div><div id="labAlert" data-max="2"></div>`;
// her card on her marker (trim, sea)
const TAG = () => `<div class="lab-tag"><div class="mbs">${rows('her')}</div><div class="ps" data-t="her.sailing"></div></div>`;

// each layout: its own pieces (html), and where the classic pieces go (moves: [element id, new parent selector])
const LAYOUT = () => ({ // a function, so the public build (which never calls it) leaves it out
  trim: { html: '', moves: [], tag: true },
  sea: { html: `<div id="labMini"></div>`, moves: [['radar', '#labMini']], tag: true },
  rail: {
    html: `<div id="labRail"><div class="cell me"><b class="nm" data-t="me.name"></b><div class="mbs">${rows('me')}</div></div>
      <div class="cell nav" id="labNav"></div>
      <div class="cell spd"><div><b data-t="kn"></b> kn <span id="labSail2"></span></div><div id="labSails"></div></div>
      <div class="cell gunsC" id="labGuns"></div>
      <div class="cell her"><div class="nm"><b data-t="her.name"></b></div><div class="mbs">${rows('her')}</div><div class="ps"><span data-t="her.sailing"></span></div></div></div>`,
    moves: [['radar', '#labNav'], ['sailBars', '#labSails'], ['oarDial', '#labSails'], ['guns', '#labGuns']],
  },
});

function apply(name) {
  if (!LAYOUTS.includes(name)) name = 'classic';
  // put every moved piece back where it came from, then take the last layout's pieces away
  if (home) for (const [el, parent, next] of home) parent.insertBefore(el, next);
  home = null;
  if (root) root.remove();
  document.querySelectorAll('.lab-tag').forEach((el) => el.remove());
  cur = name; document.body.dataset.hud = name;
  try { localStorage.setItem('broadside.hudLab', name); } catch {}
  binds = [];
  const L = LAYOUT()[name];
  if (!L) return;
  root = document.createElement('div'); root.id = 'lab'; root.innerHTML = SHARED + L.html;
  $('hud').appendChild(root);
  if (L.tag) $('tag').insertAdjacentHTML('beforeend', TAG());
  home = [];
  for (const [id, sel] of L.moves) { const el = $(id); home.push([el, el.parentNode, el.nextSibling]); document.querySelector(sel).appendChild(el); }
  binds = [...document.querySelectorAll('[data-w],[data-t],[data-c]')];
}

// a label on the water at a point beside your ship (x yards to starboard, z ahead), kept on the screen
function pin(el, p, x, z, dy = 0, pad = 30) {
  const s = Math.sin(p.heading), c = Math.cos(p.heading);
  const q = project({ x: p.pos.x - c * x + s * z, y: 2, z: p.pos.z + s * x + c * z });
  const W = innerWidth, H = innerHeight;
  el.style.display = q.behind ? 'none' : '';
  el.style.transform = `translate(-50%,-50%) translate(${Math.max(pad * 2, Math.min(W - pad * 2, q.x))}px,${Math.max(pad, Math.min(H - pad * 2.5, q.y + dy))}px)`;
}
const ARCS = { port: ['labPort', -1, 0, '◀ Port'], stbd: ['labStbd', 1, 0, 'Starboard ▶'], bow: ['labBow', 0, 1, '▲ Bow'], stern: ['labStern', 0, -1, '▼ Stern'] };
const BAT_EL = { port: 'bPort', stbd: 'bStbd', bow: 'bBow', stern: 'bStern' };

export const HUDLAB = {
  install(g, proj) {
    G = g; project = proj;
    const m = /hud[=-](\w+)/.exec(location.hash);
    let pick = m && m[1];
    try { pick = pick || localStorage.getItem('broadside.hudLab'); } catch {}
    apply(pick || 'classic');
  },
  get name() { return cur; },
  set: (n) => apply(n),
  next: () => LAYOUTS[(LAYOUTS.indexOf(cur) + 1) % LAYOUTS.length],
  // where a toast goes (view.js): a line someone says, trouble, or small news. null: the classic stack
  box(el, cls) {
    if (cur === 'classic' || !root) return null;
    if (el.classList.contains('said')) return $('labSay');
    if (cls === 'bad' || cls === 'big') return $('labAlert');
    $('toasts').dataset.max = 1;
    return $('toasts');
  },
  // every frame of a fight, after the classic HUD has drawn
  frame(tick, dt) {
    if (cur === 'classic' || !G.player || !root) return;
    const p = G.player, e = G.enemy, battle = G.state === 'battle', dist = e ? G.api.sep(p, e) : 1e9;
    // the boarding odds on her marker only once you are close enough to think of it
    const o = $('tag').querySelector('.o'); if (o) o.style.display = dist < 75 ? '' : 'none';
    // under your ship: what is wrong with her (and on the sea layout, her speed and state)
    // (on a phone the sea is too small for it: it docks at the bottom, between the thumbs)
    const me = $('labMe'), dock = innerHeight <= 540;
    me.classList.toggle('dock', dock);
    if (dock) me.style.transform = ''; else pin(me, p, 0, -p.spec.L * 0.5 - 4, 26);
    // at the end of each arc: whether that side can fire. On the sea layout always; elsewhere only when it bears and
    // is loaded, the one moment worth pulling your eye to
    for (const side in ARCS) {
      const [id, sx, sz, name] = ARCS[side], el = $(id), b = $(BAT_EL[side]);
      const st = b.classList.contains('bear') ? 'bear' : b.classList.contains('ready') ? 'ready' : 'load';
      const on = !!p.bat[side] && battle && (cur === 'sea' || st === 'bear');
      el.style.display = on ? '' : 'none';
      if (!on) continue;
      const r = Math.min(p.range(p.ammo, side) * 0.5, 75) + (sx ? p.spec.B * 0.5 : p.spec.L * 0.5);
      pin(el, p, sx * r, sz * r);
      el.className = 'lab-arc ' + st;
      const t = st === 'bear' ? `${name}: FIRE` : st === 'ready' ? `${name} loaded` : `${name} ${b.querySelector('.s').textContent}`;
      if (el.textContent !== t) el.textContent = t;
    }
    // the orders in full when they are new, then one line (tap or hover shows them again)
    const ob = $('objText').textContent;
    if (ob !== objWas) { objWas = ob; objT = 10; }
    objT -= dt || 0;
    $('objective').classList.toggle('fresh', objT > 0);
    if (tick % 4) return;
    if (cur === 'rail') { // nothing hides under the band: her marker drops below it, other ships' labels behind it are hidden
      const band = $('labRail').getBoundingClientRect().bottom + 4, tag = $('tag');
      tag.style.marginTop = ''; const r = tag.getBoundingClientRect();
      if (r.height && r.top < band) tag.style.marginTop = band - r.top + 'px';
      document.querySelectorAll('.pip').forEach((el) => { if (el.style.display !== 'none' && el.getBoundingClientRect().top < band) el.style.display = 'none'; });
    }
    const d = data();
    for (const el of binds) {
      if (el.dataset.w) el.style.width = pct(get(d, el.dataset.w) || 0);
      if (el.dataset.t) { const t = get(d, el.dataset.t) ?? ''; if (el.textContent !== String(t)) el.textContent = t; }
      if (el.dataset.c) el.dataset.state = get(d, el.dataset.c);
    }
    const sail = $('sailName').textContent; $('labSail').textContent = sail; if ($('labSail2')) $('labSail2').textContent = sail;
    // what is wrong with her, as chips under her: on fire, aground, at anchor, in irons...
    const chips = [$('pos').textContent.replace('!', ''), ...$('pStatus').textContent.split(' · ')].filter(Boolean).map((t) => t.replace(/^At anchor.*/, 'At anchor: A / D swing her'));
    // and the weather gauge, since it is about your own aim
    const ch = chips.map((t) => `<span class="chip${/anchor/.test(t) ? '' : ' bad'}">${t}</span>`).join('') + (d.gauge ? `<span class="chip ${d.gauge > 0 ? 'good' : 'worse'}">${d.gaugeTxt}</span>` : '');
    if ($('labChips').innerHTML !== ch) $('labChips').innerHTML = ch;
    // the shot you have loaded: its name and reach, and whether she is inside it
    document.querySelectorAll('#ammo .slot').forEach((el) => {
      const k = el.dataset.ammo, reach = p.range(k, p.sides[0]), far = e && e.active && dist > reach;
      el.classList.toggle('far', !!far);
      let rg = el.querySelector('.rg'); if (!rg) { rg = document.createElement('div'); rg.className = 'rg'; el.appendChild(rg); }
      const t = el.classList.contains('sel') ? (far ? 'out of range' : `reach ${Math.round(reach)} yds`) : '';
      if (rg.textContent !== t) rg.textContent = t;
    });
  },
  css: `
/* ---- shared ---- */
.mbs{display:flex;flex-direction:column;gap:2px}
.mb{display:block;height:4px;width:100%;background:rgba(0,0,0,.55);border-radius:2px;overflow:hidden}
.mb b{display:block;height:100%;transition:width .25s} .mb .h{background:#e08a4a} .mb .s{background:#f3ead2} .mb .c{background:#6fb1ee}
.mr{display:grid;grid-template-columns:30px 1fr;align-items:center;gap:5px;font-size:10px;line-height:11px} .mr .mb{height:5px}
[data-state=good]{color:#a9e6a4} [data-state=bad]{color:#ff9a8a} [data-state=none]{display:none}
.lab-float{position:fixed;left:0;top:0;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000,0 0 2px #000;white-space:nowrap}
#labMe .me-sea{display:none} #labChips{display:flex;gap:4px;justify-content:center;margin-top:3px}
.chip{font-size:12px;padding:1px 9px;border-radius:10px;background:rgba(8,14,22,.7);border:1px solid var(--line);text-shadow:none}
.chip.bad{border-color:#e0685c;color:#ffc9c2;animation:clockpulse 1.2s ease-in-out infinite} .chip.good{border-color:#7fce7a;color:#c9f5c4} .chip.worse{border-color:#c98a5c;color:#ffd9bf}
.lab-arc{position:fixed;left:0;top:0;font:400 15px var(--head);letter-spacing:.5px;padding:1px 10px;border-radius:12px;background:rgba(8,14,22,.55);text-shadow:0 1px 3px #000;white-space:nowrap;pointer-events:none}
.lab-arc.load{color:#ff9a8a;font-size:13px;opacity:.85} .lab-arc.ready{color:#e8f3e2;font-size:13px;opacity:.85} .lab-arc.bear{color:#1b1404;background:#ffd86e;font-size:17px;box-shadow:0 0 14px rgba(255,216,110,.6)}
/* her card on her marker */
.lab-tag{margin:3px auto 0;width:110px;padding:3px 6px;border-radius:6px;background:rgba(8,14,22,.55);text-align:left}
.lab-tag .mr{font-size:9.5px;grid-template-columns:28px 1fr} .lab-tag .ps,.lab-tag .gg{font-size:10.5px;font-style:italic;margin-top:2px;white-space:normal;line-height:1.15;text-align:center}
body[data-hud=trim] #tag .h,body[data-hud=sea] #tag .h,body[data-hud=trim] #tag.off .lab-tag,body[data-hud=sea] #tag.off .lab-tag{display:none}
/* the orders: one line, in full while new or on hover */
body:not([data-hud=classic]) #objText{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
body:not([data-hud=classic]) #objective.fresh #objText,body:not([data-hud=classic]) #objective:hover #objText{white-space:normal}
body:not([data-hud=classic]) #objective{pointer-events:auto}
/* messages, by kind */
#labSay,#labAlert{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none}
#labAlert{top:24%;width:min(600px,80vw)} #labAlert .toast{background:rgba(40,8,6,.8);border-color:#e0685c;font:400 22px var(--head);letter-spacing:.5px;color:#ffd2ca;padding:3px 18px}
#labAlert .toast.big{background:rgba(8,14,22,.8);border-color:var(--brass);color:#ffe29a}
#labSay{width:min(560px,70vw)} #labSay .toast{font-size:15px;background:rgba(8,14,22,.85)}
body:not([data-hud=classic]) #toasts{top:auto;bottom:96px;width:auto;max-width:60vw} body:not([data-hud=classic]) #toasts .toast{font-size:13px;padding:2px 12px;opacity:.95}
body:not([data-hud=classic]) #toasts .toast:not(:last-child),#labSay .toast:nth-last-child(n+3),#labAlert .toast:nth-last-child(n+2){display:none}
/* the shot loaded: its name and reach; one that does not reach her is dimmed */
body:not([data-hud=classic]) .slot .n{display:none} body:not([data-hud=classic]) .slot.sel .n{display:block}
.slot .rg{font-size:9.5px;opacity:.85;white-space:nowrap} .slot .rg:empty{display:none}
.slot.far:not(.out) svg{opacity:.45} .slot.sel.far .rg{color:#ff9a8a;opacity:1}
body:not([data-hud=classic]) .slot{width:44px} body:not([data-hud=classic]) .slot.sel{width:74px}
/* phones: rudder and FIRE stay big, the rare buttons (target, camera, anchor) shrink into a column */
@media (max-height:540px){
  body.touch:not([data-hud=classic]) #tbTgt,body.touch:not([data-hud=classic]) #tbCam,body.touch:not([data-hud=classic]) #tbAnc{width:38px;height:38px;font-size:10px;right:calc(8px + var(--sr))}
  body.touch:not([data-hud=classic]) #tbAnc{bottom:74px} body.touch:not([data-hud=classic]) #tbTgt{bottom:116px} body.touch:not([data-hud=classic]) #tbCam{bottom:158px}
  body.touch:not([data-hud=classic]) #tbFire{width:76px;height:58px;bottom:10px}
  body.touch:not([data-hud=classic]) #tbUp,body.touch:not([data-hud=classic]) #tbDn{width:44px;height:44px;font-size:11.5px;bottom:80px}
  body.touch:not([data-hud=classic]) #tbDn{left:calc(68px + var(--sl))} body.touch:not([data-hud=classic]) #tbOar{width:44px;height:44px;font-size:11px;bottom:130px}
  body.touch:not([data-hud=classic]) .tb.mini{width:30px;height:30px;top:auto;bottom:200px;right:calc(12px + var(--sr))} body.touch:not([data-hud=classic]) #tbFull{bottom:236px;right:calc(12px + var(--sr))}
  body:not([data-hud=classic]) #coach,body.touch:not([data-hud=classic]) #coach{top:auto;bottom:6px;width:min(270px,48vw);font-size:11px;line-height:1.25;padding:4px 8px}
  #labAlert{top:30%} #labAlert .toast{font-size:16px} #labSay{width:min(330px,58vw)} #labSay .toast{font-size:11.5px} #labSay .toast .face svg{width:24px;height:24px}
  body:not([data-hud=classic]) #toasts{bottom:62px} body:not([data-hud=classic]) #toasts .toast{font-size:11px}
  .chip{font-size:9.5px;padding:0 7px} #labChips{flex-wrap:wrap;max-width:46vw;margin:0 auto}
  #labMe.dock{left:50%;top:auto;bottom:52px;transform:translateX(-50%)!important} body[data-hud=rail] #labMe.dock{bottom:10px} body[data-hud=sea] #labMe.dock{bottom:74px} body[data-hud=sea] #labMe.dock .me-sea{display:flex;gap:8px;align-items:center;justify-content:center}
  body.touch[data-hud=trim] #coach{bottom:84px!important} body.touch[data-hud=rail] #coach{bottom:36px!important} .lab-arc{font-size:12px} .lab-arc.load,.lab-arc.ready{font-size:10.5px} .lab-arc.bear{font-size:13px}
  .lab-tag{width:84px;padding:2px 5px} .lab-tag .ps{font-size:9.5px} .lab-tag .mr:not(:first-child){display:none}
  body:not([data-hud=classic]) .slot{width:34px} body:not([data-hud=classic]) .slot.sel{width:62px}
}

/* ---- trim: the corners, smaller and fewer ---- */
body[data-hud=trim] #ePanel,body[data-hud=trim] #help,body[data-hud=trim] #pPanel .sub,body[data-hud=trim] #pPanel .bar b,body[data-hud=trim] #windName:empty,body[data-hud=trim] #pStatus,body[data-hud=trim] #pos{display:none}
body[data-hud=trim] #pPanel{width:170px;padding:5px 9px} body[data-hud=trim] #pPanel h3{font-size:16px}
body[data-hud=trim] #pPanel .bar{grid-template-columns:34px 1fr;font-size:10.5px;margin:1px 0} body[data-hud=trim] #pPanel .bar .t{height:6px}
body[data-hud=trim] #objective{font-size:13.5px;padding:4px 12px;max-width:min(560px,54vw);display:flex;align-items:center;gap:10px} body[data-hud=trim] #objective.hidden{display:none}
body[data-hud=trim] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=trim] #clock .t{width:70px}
body[data-hud=trim] #labSay{top:calc(var(--objB,52px) + 2px)}
body[data-hud=trim] #dial{padding:4px 8px 4px 4px;gap:6px} body[data-hud=trim] #radar{width:130px;height:130px}
body[data-hud=trim] #sailInfo{min-width:90px;font-size:12px;line-height:1.3} body[data-hud=trim] #sailInfo .big{font-size:22px}
body[data-hud=trim] #sailBars,body[data-hud=trim] #oarDial{height:26px;margin:2px 0} body[data-hud=trim] #sailBars i{width:13px} body[data-hud=trim] #oarDial b{width:24px;height:22px;font-size:11px}
body[data-hud=trim] #guns{padding:4px 6px;gap:6px} body[data-hud=trim] .battery{width:70px;font-size:10px}
body[data-hud=trim] #coach{bottom:96px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=trim] #boardGo{bottom:150px}
@media (max-height:540px){
  body[data-hud=trim] #pPanel{width:140px;padding:2px 7px 3px} body[data-hud=trim] #pPanel h3{font-size:12px}
  body[data-hud=trim] #pPanel .bar{grid-template-columns:26px 1fr;font-size:8.5px;margin:0;line-height:9px} body[data-hud=trim] #pPanel .bar .t{height:4px}
  body[data-hud=trim] #objective{font-size:11.5px;padding:2px 9px;max-width:calc(100vw - 330px)} body[data-hud=trim] #clock{font-size:10.5px} body[data-hud=trim] #clock .t{width:46px}
  body[data-hud=trim] #labSay{width:calc(100vw - 330px)}
  body[data-hud=trim] #dial,body.touch[data-hud=trim] #dial{top:56px;transform:scale(.5)}
  body[data-hud=trim] #sailName,body[data-hud=trim] #oars span{display:none}
  body[data-hud=trim] #guns,body.touch[data-hud=trim] #guns{transform:translateX(-50%) scale(.62)}
  body[data-hud=trim] #coach,body.touch[data-hud=trim] #coach{bottom:62px}
}

/* ---- sea: nothing but the water, and a small chart ---- */
body[data-hud=sea] #pPanel,body[data-hud=sea] #ePanel,body[data-hud=sea] #dial,body[data-hud=sea] #help,body[data-hud=sea] .battery{display:none!important}
body[data-hud=sea] #hud.m-melee #lab{display:none}
body[data-hud=sea] #labMe .me-sea{display:block} #labMe .kn{font-size:12px} #labMe .kn b{font:400 17px var(--head);color:var(--brass)} #labMe .mbs{width:96px;margin:2px auto 0;text-align:left}
body[data-hud=sea] #guns{background:none;border:0;backdrop-filter:none;padding:0;bottom:8px}
body[data-hud=sea] #ammo{gap:4px} body[data-hud=sea] .slot{padding:2px 0;background:rgba(8,14,22,.6);border-radius:12px} body[data-hud=sea] .slot kbd{display:none} body[data-hud=sea] .slot svg{width:20px;height:20px}
body[data-hud=sea] .slot .c{font-size:10px}
#labMini{position:absolute;left:calc(10px + var(--sl));bottom:10px;width:110px;height:110px;opacity:.9} #labMini #radar{width:100%;height:100%}
body[data-hud=sea] #objective{top:8px;left:calc(8px + var(--sl));transform:none;max-width:min(400px,38vw);text-align:left;font-size:12.5px;padding:3px 10px;background:rgba(8,18,30,.55);border-color:rgba(201,162,74,.35)}
body[data-hud=sea] #clock{margin:2px 0 0;text-align:left;font-size:11.5px} body[data-hud=sea] #clock .t{margin:2px 0 0;width:120px}
body[data-hud=sea] #labSay{bottom:84px}
body[data-hud=sea] #toasts{bottom:auto;top:10px}
body[data-hud=sea] #coach{bottom:84px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=sea] #boardGo{bottom:130px}
@media (max-height:540px){
  #labMini{left:auto;right:calc(56px + var(--sr));top:6px;bottom:auto;width:64px;height:64px}
  body[data-hud=sea] #objective{font-size:11px;max-width:46vw}
  body[data-hud=sea] #guns,body.touch[data-hud=sea] #guns{transform:translateX(-50%) scale(.9)}
  body[data-hud=sea] #coach,body.touch[data-hud=sea] #coach{bottom:50px}
  #labMe .kn{font-size:10px} #labMe .kn b{font-size:14px} #labMe .mbs{width:56px} #labMe .mr:not(:first-child){display:none} #labMe .mr{font-size:8px;grid-template-columns:22px 1fr}
  body[data-hud=sea] #labSay{bottom:auto;top:52px;left:calc(8px + var(--sl));transform:none;align-items:flex-start;width:min(300px,46vw)}
  body.touch[data-hud=sea] .tb.mini{top:6px;bottom:auto} body.touch[data-hud=sea] #tbFull{top:6px;bottom:auto;right:calc(126px + var(--sr))}
}

/* ---- rail: one band along the top ---- */
body[data-hud=rail] #pPanel,body[data-hud=rail] #ePanel,body[data-hud=rail] #dial,body[data-hud=rail] #help{display:none!important}
body[data-hud=rail] #hud.m-melee #labRail{display:none}
#labRail{position:absolute;top:0;left:0;right:0;height:70px;padding:0 calc(10px + var(--sr)) 0 calc(10px + var(--sl));display:flex;align-items:center;gap:14px;background:linear-gradient(rgba(8,16,26,.88),rgba(8,16,26,.72));border-bottom:1px solid var(--line);pointer-events:auto}
#labRail .cell{display:flex;flex-direction:column;justify-content:center;min-width:0}
#labRail .me,#labRail .her{width:190px;flex:none} #labRail .her{text-align:right}
#labRail .mbs{gap:1px} #labRail .mr{grid-template-columns:34px 1fr;font-size:11px;line-height:13px} #labRail .mr .mb{height:6px}
#labRail .her .mr{grid-template-columns:1fr 34px} #labRail .her .mr span:first-child{order:2;text-align:left}
#labRail .nm{font:400 16px/1.1 var(--head);color:var(--brass);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px}
#labRail .her .nm{color:#ffb4aa} #labRail .ps{font:italic 11px var(--body);opacity:.85;white-space:nowrap;margin-top:1px}
#labRail #radar{width:62px;height:62px}
#labRail .spd{font-size:12px;width:130px;flex:none} #labRail .spd b{font:400 20px var(--head);color:var(--brass)}
#labRail #sailBars,#labRail #oarDial{height:14px;margin:1px 0;gap:2px} #labRail #sailBars i{width:9px} #labRail #oarDial b{width:18px;height:13px;font-size:9px}
#labRail .gunsC{flex:none;margin:0 auto}
#labGauge{position:absolute;top:73px;right:calc(10px + var(--sr));font-size:12px;padding:1px 9px;border-radius:10px;background:rgba(8,14,22,.6)}
body[data-hud=rail] #guns{position:static;transform:none!important;background:none;border:0;backdrop-filter:none;padding:0;gap:6px}
body[data-hud=rail] #ammoTip{display:none}
body[data-hud=rail] .slot{padding:2px 0} body[data-hud=rail] .slot svg{width:20px;height:20px} body[data-hud=rail] .slot .c{font-size:10px}
body[data-hud=rail] .battery{width:66px;font-size:10px;gap:2px} body[data-hud=rail] .battery .g{height:7px}
body[data-hud=rail] #objective{top:76px;max-width:min(640px,60vw);font-size:13.5px;padding:3px 12px;display:flex;align-items:center;gap:10px;background:rgba(8,18,30,.6)}
body[data-hud=rail] #objective.hidden{display:none} body[data-hud=rail] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=rail] #clock .t{width:60px}
/* the line under the rail is the orders, or while someone is speaking, what they say */
body[data-hud=rail] #labSay{top:74px;z-index:4}
body[data-hud=rail]:has(#labSay .toast) #objective{visibility:hidden}
body[data-hud=rail] #toasts{bottom:16px}
body[data-hud=rail] #coach{bottom:16px;top:auto;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=rail] #boardGo{bottom:80px}
body[data-hud=rail] #ptBadge{top:auto;bottom:6px}
@media (max-height:540px){
  #labRail{height:44px;gap:8px}
  #labRail .me,#labRail .her{width:96px} #labRail .nm{font-size:12px;margin-bottom:2px} #labRail .ps{display:none}
  #labRail .mr{display:block} #labRail .mr span:not(.mb){display:none!important} #labRail .mr .mb{height:4px} #labRail .mbs{gap:2px}
  #labRail #radar{width:40px;height:40px}
  #labRail .spd{width:auto;font-size:10px} #labRail .spd b{font-size:15px} #labSail2{display:none}
  #labRail #sailBars,#labRail #oarDial{height:9px} #labRail #sailBars i{width:6px} #labRail #oarDial b{width:12px;height:9px;font-size:7px;letter-spacing:-1px}
  body[data-hud=rail] .slot{width:28px;padding:1px 0;border-radius:4px} body[data-hud=rail] .slot.sel{width:50px} body[data-hud=rail] .slot svg{width:15px;height:15px} body[data-hud=rail] .slot .c,body[data-hud=rail] .slot .n,body[data-hud=rail] .slot .rg{font-size:8px;line-height:1}
  body[data-hud=rail] #ammo{gap:3px} body[data-hud=rail] #guns{gap:4px}
  body[data-hud=rail] .battery{width:44px;font-size:8px;letter-spacing:0;padding:1px} body[data-hud=rail] .battery .g{height:5px} body[data-hud=rail] .battery .s{font-size:8px}
  body[data-hud=rail] #objective,body[data-hud=rail] #labSay{top:47px} body[data-hud=rail] #objective{font-size:11px;padding:2px 9px;max-width:66vw} body[data-hud=rail] #clock{font-size:10.5px} body[data-hud=rail] #clock .t{width:40px}
  #labGauge{top:48px;font-size:9.5px}
  body[data-hud=rail] #coach,body.touch[data-hud=rail] #coach{bottom:6px}
  body[data-hud=rail] #toasts{bottom:10px}
}
`,
};
