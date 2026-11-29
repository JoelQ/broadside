import { pointOfSail, wrap } from './ship.js';

// HUD prototypes, for the playtest build only (main.js and view.js reach this file behind __PLAYTEST__, so the public
// build drops it). Three pitches for a simpler HUD, picked with #hud=<name> in the address or from the pause menu:
// (#hud-<name> works too.)
//   trim  the HUD as it is, streamlined: one small panel for your ship, her numbers on her marker, one line for the orders
//   sea   no panels: everything sits on the water, next to the ship it is about
//   rail  one band along the top edge holds everything; one line under it for the orders, or the latest message
// Each reuses the classic HUD's own pieces (the guns bar, the radar, the toasts, the target marker), moved and
// restyled, plus a few new ones filled from `data()` below. 'classic' is the HUD as shipped.
export const LAYOUTS = ['classic', 'trim', 'sea', 'rail'];
const $ = (id) => document.getElementById(id);
let G, project, root = null, binds = [], cur = 'classic', home = null;

const pct = (v) => Math.max(0, Math.min(1, v)) * 100 + '%';
const rows = (who) => ['Hull', 'Sails', 'Crew'].map((l, i) => `<div class="mr"><span${i === 1 ? ` data-t="${who}.l2"` : ''}>${l}</span><span class="mb"><b class="${'hsc'[i]}" data-w="${who}.${['hull', 'sail', 'crew'][i]}"></b></span></div>`).join('');
const bars = (who, oars) => `<span class="mb"><b class="h" data-w="${who}.hull"></b></span>${oars ? '' : `<span class="mb"><b class="s" data-w="${who}.sail"></b></span>`}<span class="mb"><b class="c" data-w="${who}.crew"></b></span>`;
const GAUGE = { 1: 'You hold the weather gauge', '-1': 'She holds the weather gauge', 0: '' };

// what every layout shows, read from the game each tick
function data() {
  const p = G.player, e = G.enemy, w = G.world.wind;
  const her = e && {
    l2: e.isFort ? 'Guns' : e.spec.oars ? 'Oars' : 'Sails', name: e.name, hull: e.isFort ? e.gunsR : e.hullR, sail: e.isFort ? 0 : e.spec.oars ? e.stamina : e.sailR, crew: e.crewR,
    // how she sails: what she can do next (close-hauled, she cannot point any higher; running, she cannot turn up fast)
    pos: !e.active ? '' : e.spec.fixed ? 'Fixed battery' : e.spec.oars ? (e.spent ? 'Oarsmen spent' : e.speed < 1 ? 'Lying still' : 'Under oars') : e.anchored ? 'At anchor' : pointOfSail(wrap(e.heading - w.dir), e.spec.point),
    dist: Math.round(G.api.sep(p, e)) + ' yds',
  };
  const gauge = e && e.active && w.str > 0.3 ? G.gauge || 0 : 0;
  return {
    me: { l2: p.spec.oars ? 'Oars' : 'Sails', name: p.spec.name, hull: p.hullR, sail: p.spec.oars ? p.stamina : p.sailR, crew: p.crewR },
    her: her || {}, gauge, gaugeTxt: GAUGE[gauge], gaugeCls: gauge > 0 ? 'good' : gauge < 0 ? 'bad' : 'none',
    herLine: her ? [her.pos, gauge > 0 ? 'downwind of you' : gauge < 0 ? 'upwind of you' : ''].filter(Boolean).join(' · ') : '',
    kn: (p.speed * 0.9).toFixed(1),
  };
}
const get = (d, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), d);

// each layout: its own pieces (html), and where the classic pieces go (moves: [element id, new parent selector])
const LAYOUT = () => ({ // a function, so the public build (which never calls it) leaves it out
  trim: {
    html: `<div id="labGauge" data-t="gaugeTxt" data-c="gaugeCls"></div>`,
    moves: [['labGauge', '#sailInfo']],
  },
  sea: {
    html: `<div id="labMe" class="lab-float"><div class="kn"><b data-t="kn"></b> kn <span id="labSail"></span></div><div class="mbs">${bars('me')}</div></div>
      <div class="lab-bat" id="labPort"></div><div class="lab-bat" id="labStbd"></div><div class="lab-bat" id="labBow"></div><div class="lab-bat" id="labStern"></div>`,
    moves: [],
  },
  rail: {
    html: `<div id="labRail"><div class="cell me"><b class="nm" data-t="me.name"></b><div class="mbs">${rows('me')}</div></div>
      <div class="cell nav" id="labNav"></div>
      <div class="cell spd"><div><b data-t="kn"></b> kn</div><div id="labSails"></div><div class="gg" data-t="gaugeTxt" data-c="gaugeCls"></div></div>
      <div class="cell gunsC" id="labGuns"></div>
      <div class="cell her"><div class="nm"><small class="ps" data-t="herLine"></small> <b data-t="her.name"></b></div><div class="mbs">${rows('her')}</div></div></div>`,
    moves: [['radar', '#labNav'], ['sailBars', '#labSails'], ['oarDial', '#labSails'], ['guns', '#labGuns']],
  },
});
// her numbers on her marker (trim, sea): three bars and how she sails
const TAG = () => `<div class="lab-tag"><div class="mbs">${bars('her')}</div><div class="ps" data-t="herLine"></div></div>`;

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
  root = document.createElement('div'); root.id = 'lab'; root.innerHTML = L.html;
  $('hud').appendChild(root);
  if (name === 'trim' || name === 'sea') $('tag').insertAdjacentHTML('beforeend', TAG());
  home = [];
  for (const [id, sel] of L.moves) { const el = $(id); home.push([el, el.parentNode, el.nextSibling]); document.querySelector(sel).appendChild(el); }
  binds = [...document.querySelectorAll('[data-w],[data-t],[data-c]')];
}

// sea: a label on the water at a point beside your ship (x yards to starboard, z ahead)
function pin(el, p, x, z, dy = 0) {
  const s = Math.sin(p.heading), c = Math.cos(p.heading);
  const q = project({ x: p.pos.x - c * x + s * z, y: 2, z: p.pos.z + s * x + c * z });
  el.style.display = q.behind ? 'none' : '';
  el.style.transform = `translate(-50%,-50%) translate(${q.x}px,${q.y + dy}px)`;
}
const BATS = { port: ['labPort', -1, 0], stbd: ['labStbd', 1, 0], bow: ['labBow', 0, 1], stern: ['labStern', 0, -1] };

export const HUDLAB = {
  install(g, proj) {
    G = g; project = proj;
    const m = /hud[=-](\w+)/.exec(location.hash); // #hud=sea, or #hud-sea where only a plain #name passes
    let pick = m && m[1];
    try { pick = pick || localStorage.getItem('broadside.hudLab'); } catch {}
    apply(pick || 'classic');
  },
  get name() { return cur; },
  set: (n) => apply(n),
  next: () => LAYOUTS[(LAYOUTS.indexOf(cur) + 1) % LAYOUTS.length],
  // every frame of a fight, after the classic HUD has drawn
  frame(tick) {
    if (cur === 'classic' || !G.player) return;
    const p = G.player;
    // the boarding odds on her marker only once you are close enough to think of it
    const o = $('tag').querySelector('.o'); if (o) o.style.display = G.enemy && G.api.sep(p, G.enemy) < 75 ? '' : 'none';
    if (cur === 'sea') {
      pin($('labMe'), p, 0, -p.spec.L * 0.5 - 6, p.bat.stern ? 40 : 18);
      for (const side in BATS) {
        const [id, sx, sz] = BATS[side], el = $(id), on = !!p.bat[side] && G.state === 'battle';
        el.style.display = on ? '' : 'none';
        if (!on) continue;
        const d = sx ? p.spec.B * 0.5 + 24 : p.spec.L * 0.5 + 6;
        pin(el, p, sx * d, sz * d);
        const b = $({ port: 'bPort', stbd: 'bStbd', bow: 'bBow', stern: 'bStern' }[side]);
        el.className = 'lab-bat ' + (b.classList.contains('bear') ? 'bear' : b.classList.contains('ready') ? 'ready' : 'load');
        el.textContent = b.querySelector('.s').textContent;
      }
      // what is said: over your own masthead, as if called from your deck
      const q = project({ x: p.pos.x, y: p.y + p.mastH + 6, z: p.pos.z });
      $('toasts').style.transform = `translate(-50%,-100%) translate(${q.x}px,${q.y}px)`;
      $('labSail').textContent = $('sailName').textContent;
    }
    if (tick % 4) return;
    const d = data();
    for (const el of binds) {
      if (el.dataset.w) el.style.width = pct(get(d, el.dataset.w) || 0);
      if (el.dataset.t) { const t = get(d, el.dataset.t) ?? ''; if (el.textContent !== String(t)) el.textContent = t; }
      if (el.dataset.c) el.dataset.state = get(d, el.dataset.c);
    }
  },
  css: `
/* ---- shared: thin bars ---- */
.mbs{display:flex;flex-direction:column;gap:2px}
.mb{display:block;height:4px;width:100%;background:rgba(0,0,0,.5);border-radius:2px;overflow:hidden}
.mb b{display:block;height:100%;transition:width .25s} .mb .h{background:#d0864a} .mb .s{background:#efe4c4} .mb .c{background:#5fa3e0}
[data-state=good]{color:#a9e6a4} [data-state=bad]{color:#ff9a8a} [data-state=none]{display:none}
.lab-tag{margin:3px auto 0;width:max-content;min-width:70px} .lab-tag .mbs{width:70px;margin:0 auto} .lab-tag .ps{font-size:11px;font-style:italic;opacity:.9;margin-top:2px}
body[data-hud=trim] #tag .h,body[data-hud=sea] #tag .h{display:none}
body[data-hud=trim] #tag.off .lab-tag,body[data-hud=sea] #tag.off .lab-tag{display:none}

/* ---- trim ---- */
body[data-hud=trim] #ePanel,body[data-hud=trim] #help,body[data-hud=trim] #pPanel .sub,body[data-hud=trim] #pPanel .bar b,body[data-hud=trim] #windName:empty{display:none}
body[data-hud=trim] #pPanel{width:170px;padding:5px 9px}
body[data-hud=trim] #pPanel h3{font-size:16px}
body[data-hud=trim] #pPanel .bar{grid-template-columns:34px 1fr;font-size:10.5px;margin:1px 0} body[data-hud=trim] #pPanel .bar .t{height:6px}
body[data-hud=trim] #pStatus{font-size:11px}
body[data-hud=trim] #objective{font-size:13.5px;padding:4px 12px;max-width:min(520px,52vw);}
body[data-hud=trim] #objective{display:flex;align-items:center;gap:10px} body[data-hud=trim] #objective.hidden{display:none}
body[data-hud=trim] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=trim] #clock .t{width:70px}
body[data-hud=trim] #toasts{top:calc(var(--objB,52px) + 2px)} body[data-hud=trim] .toast:nth-last-child(n+3){display:none}
body[data-hud=trim] .toast{font-size:13px;padding:2px 12px} body[data-hud=trim] .toast.big{font-size:19px} body[data-hud=trim] .toast .face svg{width:28px;height:28px}
body[data-hud=trim] #dial{padding:4px 8px 4px 4px;gap:6px}
body[data-hud=trim] #radar{width:120px;height:120px}
body[data-hud=trim] #sailInfo{min-width:96px;font-size:12px;line-height:1.3} body[data-hud=trim] #sailInfo .big{font-size:22px}
body[data-hud=trim] #sailBars,body[data-hud=trim] #oarDial{height:26px;margin:2px 0} body[data-hud=trim] #sailBars i{width:13px} body[data-hud=trim] #oarDial b{width:24px;height:22px;font-size:11px}
body[data-hud=trim] #labGauge{font-size:11.5px;line-height:1.2;margin-top:3px;max-width:110px}
body[data-hud=trim] #guns{padding:4px 6px;gap:6px}
body[data-hud=trim] .slot{width:42px;padding:3px 1px} body[data-hud=trim] .slot .n{display:none} body[data-hud=trim] .slot svg{width:20px;height:20px}
body[data-hud=trim] .battery{width:70px;font-size:10px}
body[data-hud=trim] #coach{bottom:96px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=trim] #boardGo{bottom:150px}
@media (max-height:540px){
  body[data-hud=trim] #pPanel{width:140px;padding:2px 7px 3px} body[data-hud=trim] #pPanel h3{font-size:12px}
  body[data-hud=trim] #pPanel .bar{grid-template-columns:26px 1fr;font-size:8.5px;margin:0;line-height:9px} body[data-hud=trim] #pPanel .bar .t{height:4px}
  body[data-hud=trim] #objText{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  body[data-hud=trim] #objective{font-size:11.5px;padding:2px 9px;max-width:calc(100vw - 340px)} body[data-hud=trim] #clock{font-size:10.5px} body[data-hud=trim] #clock .t{width:46px}
  body[data-hud=trim] #toasts{width:calc(100vw - 340px)} body[data-hud=trim] .toast{font-size:11px} body[data-hud=trim] .toast.big{font-size:15px} body[data-hud=trim] .toast:nth-last-child(n+2){display:none}
  body[data-hud=trim] #dial,body.touch[data-hud=trim] #dial{top:56px;transform:scale(.5)}
  body[data-hud=trim] #sailName,body[data-hud=trim] #oars span{display:none}
  body[data-hud=trim] #guns,body.touch[data-hud=trim] #guns{transform:translateX(-50%) scale(.6)}
  body.touch[data-hud=trim] .tb{width:42px;height:42px;font-size:11.5px}
  body.touch[data-hud=trim] #tbL,body.touch[data-hud=trim] #tbR{width:52px;height:52px} body.touch[data-hud=trim] #tbR{left:calc(76px + var(--sl))}
  body.touch[data-hud=trim] #tbUp{bottom:68px} body.touch[data-hud=trim] #tbDn{left:calc(66px + var(--sl));bottom:68px} body.touch[data-hud=trim] #tbOar{bottom:116px}
  body.touch[data-hud=trim] #tbFire{width:58px;height:50px} body.touch[data-hud=trim] #tbAnc{right:calc(74px + var(--sr))}
  body.touch[data-hud=trim] #tbCam{bottom:66px} body.touch[data-hud=trim] #tbTgt{right:calc(58px + var(--sr));bottom:66px}
  body.touch[data-hud=trim] .tb.mini{width:30px;height:30px;top:6px;bottom:auto;right:calc(8px + var(--sr))} body.touch[data-hud=trim] #tbFull{right:calc(44px + var(--sr))}
}

/* ---- sea: nothing but the water ---- */
body[data-hud=sea] #pPanel,body[data-hud=sea] #ePanel,body[data-hud=sea] #dial,body[data-hud=sea] #help,body[data-hud=sea] .battery{display:none!important}
body[data-hud=sea] #hud.hidden #lab,body[data-hud=sea] #hud.m-melee #lab{display:none}
body[data-hud=sea] #guns{background:none;border:0;backdrop-filter:none;padding:0;bottom:8px}
body[data-hud=sea] #ammo{gap:4px} body[data-hud=sea] .slot{width:38px;padding:2px 0;background:rgba(8,14,22,.55);border-radius:19px} body[data-hud=sea] .slot .n,body[data-hud=sea] .slot kbd{display:none} body[data-hud=sea] .slot svg{width:20px;height:20px}
body[data-hud=sea] .slot .c{font-size:10px}
.lab-float{position:fixed;left:0;top:0;text-align:center;pointer-events:none;text-shadow:0 1px 3px #000,0 0 2px #000;white-space:nowrap}
#labMe .kn{font-size:12px} #labMe .kn b{font:400 17px var(--head);color:var(--brass)} #labMe .mbs{width:64px;margin:2px auto 0}
.lab-bat{position:fixed;left:0;top:0;font:400 14px var(--head);padding:0 8px;border-radius:10px;background:rgba(8,14,22,.45);letter-spacing:.5px;text-shadow:0 1px 3px #000,0 0 2px #000;white-space:nowrap;pointer-events:none}
.lab-bat.load{color:#ff9a8a;font-size:12px} .lab-bat.ready{color:#cfe9c8;font-size:12px} .lab-bat.bear{color:#ffd86e;font-size:17px}
body[data-hud=sea] #objective{top:8px;left:calc(8px + var(--sl));transform:none;max-width:min(380px,40vw);text-align:left;font-size:12.5px;padding:3px 10px;background:rgba(8,18,30,.5);border-color:rgba(201,162,74,.35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body[data-hud=sea] #objText{display:block;overflow:hidden;text-overflow:ellipsis} body[data-hud=sea] #clock{margin:2px 0 0;text-align:left;font-size:11.5px} body[data-hud=sea] #clock .t{margin:2px 0 0;width:120px}
body[data-hud=sea] #toasts{top:0;left:0;width:min(420px,70vw);gap:2px;flex-direction:column}
body[data-hud=sea] .toast{background:none;border:0;padding:0 6px;font:400 16px var(--head);letter-spacing:.4px;text-shadow:0 1px 3px #000,0 0 3px #000,0 0 8px rgba(0,0,0,.6)}
body[data-hud=sea] .toast.big{font-size:21px} body[data-hud=sea] .toast.said{font:italic 15px var(--body);padding:0} body[data-hud=sea] .toast .face svg{width:26px;height:26px}
body[data-hud=sea] .toast:nth-last-child(n+3){display:none}
body[data-hud=sea] #coach{bottom:60px;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=sea] #boardGo{bottom:110px}
@media (max-height:540px){
  body[data-hud=sea] .toast{font-size:13px} body[data-hud=sea] .toast.big{font-size:16px} body[data-hud=sea] .toast.said{font-size:12px} body[data-hud=sea] .toast:nth-last-child(n+2){display:none}
  body[data-hud=sea] #objective{font-size:11px;max-width:44vw}
  body[data-hud=sea] #guns,body.touch[data-hud=sea] #guns{transform:translateX(-50%) scale(.85)}
  body.touch[data-hud=sea] .tb{width:42px;height:42px;font-size:11.5px}
  body.touch[data-hud=sea] #tbL,body.touch[data-hud=sea] #tbR{width:52px;height:52px} body.touch[data-hud=sea] #tbR{left:calc(76px + var(--sl))}
  body.touch[data-hud=sea] #tbUp{bottom:68px} body.touch[data-hud=sea] #tbDn{left:calc(66px + var(--sl));bottom:68px} body.touch[data-hud=sea] #tbOar{bottom:116px}
  body.touch[data-hud=sea] #tbFire{width:58px;height:50px} body.touch[data-hud=sea] #tbAnc{right:calc(74px + var(--sr))}
  body.touch[data-hud=sea] #tbCam{bottom:66px} body.touch[data-hud=sea] #tbTgt{right:calc(58px + var(--sr));bottom:66px}
  body.touch[data-hud=sea] .tb.mini{width:30px;height:30px;top:6px;bottom:auto;right:calc(8px + var(--sr))} body.touch[data-hud=sea] #tbFull{right:calc(44px + var(--sr))}
  #labMe .kn{font-size:10px} #labMe .kn b{font-size:14px} #labMe .mbs{width:48px} .lab-bat.bear{font-size:14px} .lab-bat.load,.lab-bat.ready{font-size:10.5px}
}

@media (max-height:540px){
  body:not([data-hud=classic]) #coach,body.touch:not([data-hud=classic]) #coach{top:auto;bottom:6px;width:min(270px,48vw);font-size:11px;line-height:1.25;padding:4px 8px}
  body[data-hud=trim] #coach,body.touch[data-hud=trim] #coach{bottom:62px}
}
/* ---- rail: one band along the top ---- */
body[data-hud=rail] #pPanel,body[data-hud=rail] #ePanel,body[data-hud=rail] #dial,body[data-hud=rail] #help{display:none!important}
body[data-hud=rail] #hud.hidden #lab,body[data-hud=rail] #hud.m-melee #lab{display:none}
#labRail{position:absolute;top:0;left:0;right:0;height:70px;padding:0 calc(10px + var(--sr)) 0 calc(10px + var(--sl));display:flex;align-items:center;gap:14px;background:linear-gradient(rgba(8,16,26,.86),rgba(8,16,26,.7));border-bottom:1px solid var(--line);pointer-events:auto}
#labRail .cell{display:flex;flex-direction:column;justify-content:center;min-width:0}
#labRail .me,#labRail .her{width:190px;flex:none} #labRail .her{text-align:right}
#labRail .mbs{gap:1px} .mr{display:grid;grid-template-columns:34px 1fr;align-items:center;gap:5px;font-size:11px;line-height:13px} .mr .mb{height:6px} #labRail .her .mr{grid-template-columns:1fr 32px} #labRail .her .mr span:first-child{order:2;text-align:left}
#labRail .nm{font:400 16px/1.1 var(--head);color:var(--brass);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:3px}
#labRail .her .nm{color:#ffb4aa} #labRail .ps{font:italic 11px var(--body);color:var(--cream);opacity:.85;white-space:nowrap}
#labRail #radar{width:58px;height:58px}
#labRail .spd{font-size:12px;width:120px;flex:none} #labRail .spd b{font:400 20px var(--head);color:var(--brass)}
#labRail .gg{font-size:10.5px;line-height:1.15;white-space:nowrap}
#labRail #sailBars,#labRail #oarDial{height:14px;margin:1px 0;gap:2px} #labRail #sailBars i{width:9px} #labRail #oarDial b{width:18px;height:13px;font-size:9px}
#labRail .gunsC{flex:none;margin:0 auto}
body[data-hud=rail] #guns{position:static;transform:none!important;background:none;border:0;backdrop-filter:none;padding:0;gap:6px}
body[data-hud=rail] #ammoTip{display:none}
body[data-hud=rail] .slot{width:40px;padding:2px 0} body[data-hud=rail] .slot .n{display:none} body[data-hud=rail] .slot svg{width:20px;height:20px} body[data-hud=rail] .slot .c{font-size:10px}
body[data-hud=rail] .battery{width:66px;font-size:10px;gap:2px} body[data-hud=rail] .battery .g{height:7px}
body[data-hud=rail] #objective{top:76px;max-width:min(640px,70vw);font-size:13.5px;padding:3px 12px;display:flex;align-items:center;gap:10px;background:rgba(8,18,30,.6)}
body[data-hud=rail] #objective.hidden{display:none} body[data-hud=rail] #clock{margin:0;white-space:nowrap;flex:none} body[data-hud=rail] #clock .t{width:60px}
body[data-hud=rail] #objText{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* the line under the rail is the orders, or while someone is speaking, the latest thing said */
body[data-hud=rail] #toasts{top:74px;z-index:4} body[data-hud=rail] .toast:not(:last-child){display:none}
body[data-hud=rail] .toast{font-size:14px;padding:3px 14px;background:rgba(8,14,22,.92)} body[data-hud=rail] .toast.big{font-size:19px} body[data-hud=rail] .toast .face svg{width:26px;height:26px}
body[data-hud=rail]:has(#toasts .toast) #objective{visibility:hidden}
body[data-hud=rail] #coach{bottom:16px;top:auto;font-size:14px;width:min(520px,80vw);padding:6px 12px}
body[data-hud=rail] #boardGo{bottom:80px}
body[data-hud=rail] .tb.mini{top:auto;bottom:150px}
body[data-hud=rail] #ptBadge{top:auto;bottom:6px}
@media (max-height:540px){
  #labRail{height:44px;gap:8px}
  #labRail .me,#labRail .her{width:96px} #labRail .nm{font-size:12px;margin-bottom:2px} #labRail .ps{display:none} .mr{display:block} .mr span:not(.mb){display:none!important} .mr .mb{height:4px} #labRail .mbs{gap:2px}
  #labRail #radar{width:40px;height:40px}
  #labRail .spd{width:auto;font-size:10px} #labRail .spd b{font-size:15px} #labRail .gg{display:none}
  #labRail #sailBars,#labRail #oarDial{height:9px} #labRail #sailBars i{width:6px} #labRail #oarDial b{width:12px;height:9px;font-size:7px;letter-spacing:-1px}
  body[data-hud=rail] .slot{width:28px;padding:1px 0;border-radius:4px} body[data-hud=rail] .slot svg{width:15px;height:15px} body[data-hud=rail] .slot .c{font-size:8.5px;line-height:1}
  body[data-hud=rail] #ammo{gap:3px} body[data-hud=rail] #guns{gap:4px}
  body[data-hud=rail] .battery{width:44px;font-size:8px;letter-spacing:0;padding:1px} body[data-hud=rail] .battery .g{height:5px} body[data-hud=rail] .battery .s{font-size:8px}
  body[data-hud=rail] #objective,body[data-hud=rail] #toasts{top:47px} body[data-hud=rail] #objective{font-size:11px;padding:2px 9px;max-width:80vw} body[data-hud=rail] #clock{font-size:10.5px} body[data-hud=rail] #clock .t{width:40px}
  body[data-hud=rail] .toast{font-size:11.5px;padding:1px 10px} body[data-hud=rail] .toast.big{font-size:15px} body[data-hud=rail] .toast .face svg{width:20px;height:20px}
  body.touch[data-hud=rail] .tb{width:46px;height:46px;font-size:12px}
  body.touch[data-hud=rail] #tbL,body.touch[data-hud=rail] #tbR{width:56px;height:56px}
  body.touch[data-hud=rail] .tb.mini{width:30px;height:30px;bottom:126px}
}
`,
};
