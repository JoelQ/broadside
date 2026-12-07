// Run in the page (passed to page.evaluate, so each uses nothing from outside itself).
// look(): the HUD as drawn (text read off the page, only what is showing) and the rules' own numbers, for one frame.
export function look() {
  const $ = (s) => document.querySelector(s), shown = (el) => !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  const tx = (s) => { const el = typeof s === 'string' ? $(s) : s; return shown(el) ? el.textContent.replace(/\s+/g, ' ').trim() : null; };
  const num = (s) => { const v = tx(s); return v == null || v === '' ? null : isNaN(+v) ? v : +v; };
  // the band along the top (src/hud.js) draws bars, not numbers: each bar's fill, 0 to 1
  const bar = (k) => { const el = $(`#labRail [data-w="${k}"]`); return shown(el) || (el && shown(el.parentElement)) ? parseFloat(el.style.width) / 100 : null; };
  const band = (who) => (shown($('#labRail')) ? { name: tx(`#labRail [data-t="${who}.name"]`), hullR: bar(who + '.hull'), crewR: bar(who + '.crew') } : null);
  const hud = {
    objective: tx('#objText'), clock: tx('#clock') && tx('#clockText'),
    me: shown($('#pPanel')) ? { name: tx('#pName'), hull: num('#pHullN'), sails: num('#pSailN'), crew: num('#pCrewN'), status: tx('#pStatus') } : band('me'),
    foe: shown($('#ePanel')) ? { name: tx('#eName'), hull: num('#eHullN'), sails: num('#eSailN'), crew: num('#eCrewN'), oars: tx('#eOarN'), status: tx('#eStatus') } : band('her'),
    tag: tx('#tag .d'), board: tx('#tag .o') || null, boardGo: tx('#boardGo'),
    kn: num('#knots') ?? num('#labRail .spd b'), sail: tx('#sailName'), pos: tx('#pos') || null, wind: tx('#windName') || null, ammo: tx('#ammo .slot.sel'),
    pips: [...document.querySelectorAll('#pips .pip')].filter(shown).map((p) => tx(p.firstChild)),
    toasts: [...document.querySelectorAll('#toasts .toast,#labSay .toast,#labAlert .toast')].filter(shown).map((t) => t.textContent.trim()),
    coach: tx('#coach'), melee: tx('#mState'), screen: tx('#screen') && tx('#screen').slice(0, 120),
  };
  const P = G.player, E = G.enemy, ck = G.sc && G.sc.clock && (G.state === 'battle') ? G.sc.clock() : null;
  let clock = null;
  if (ck) { const timed = ck.frac == null, sec = Math.ceil(Math.max(0, (ck.at || 0) - G.battleT)); clock = timed ? `${ck.label} in ${(sec / 60) | 0}:${String(sec % 60).padStart(2, '0')}` : ck.label; }
  const ob = G.sc && G.sc.objective, side = (s) => s && { hull: Math.max(0, Math.ceil(s.hull)), hullMax: Math.round(s.hullMax), sails: Math.max(0, Math.ceil(s.sails)), sailsMax: Math.round(s.sailsMax), crew: Math.round(s.crew), crewMax: s.crewMax };
  const rules = {
    state: G.state, t: +(G.battleT || 0).toFixed(2), outcome: G.outcome || null,
    me: P && { ...side(P), kn: +(P.speed * 0.9).toFixed(1), name: P.name },
    foe: E && { ...side(E), name: E.name, fort: !!E.isFort, dist: Math.round(G.api.sep(P, E)), out: E.out || null },
    clock, clockAt: ck && ck.frac == null ? ck.at : null, objective: typeof ob === 'function' ? ob() : ob || '',
    ships: G.ships.map((s) => ({ name: s.name, out: s.out || null, gone: !!s.sinking })),
  };
  return { vw: innerWidth, vh: innerHeight, hud, rules, recent: window.__recent || [] };
}
// play(n): n steps of 1/30 s, drawn. The HUD redraws its panels every fourth step, so the rules' numbers for the
// last four steps are kept (window.__recent) to check a panel against the moment it was drawn.
export function play(n) {
  const nums = () => { const P = G.player, E = G.enemy, r = (s) => s && [Math.max(0, Math.ceil(s.hull)), Math.max(0, Math.ceil(s.sails)), Math.round(s.crew)]; return { me: r(P), foe: r(E) }; };
  const rec = (window.__recent = []);
  for (let i = 0; i < n; i++) { G.step(1 / 30, 1); if (i >= n - 5) rec.push(nums()); }
}
// listen(): from now on, note what comes up on screen and what is heard, stamped with the rules' clock, in window.__events
export function listen() {
  const ev = (window.__events = []), t = () => +(G.battleT || 0).toFixed(2);
  const watch = (sel, kind, opts = { childList: true }) => new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.textContent.trim()) ev.push({ t: t(), kind, text: n.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) });
  }).observe(document.querySelector(sel), opts);
  watch('#toasts', 'message'); for (const s of ['#labSay', '#labAlert']) if (document.querySelector(s)) watch(s, 'message'); watch('#floaters', 'floater');
  for (const [sel, kind] of [['#screen', 'screen'], ['#coach', 'coach']]) {
    let last = '';
    new MutationObserver(() => { const el = document.querySelector(sel), on = !el.classList.contains('hidden'), txt = on ? el.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : ''; if (txt !== last) { last = txt; ev.push({ t: t(), kind, text: txt || '(closed)' }); } })
      .observe(document.querySelector(sel), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  // sounds: only the calls the game makes (a cannon), not the tones and noise a sound is built from
  const sfx = G.api.sfx, proto = Object.getPrototypeOf(sfx);
  let depth = 0;
  for (const k of Object.getOwnPropertyNames(proto)) {
    if (k === 'constructor' || typeof sfx[k] !== 'function' || /^(init|update|set|tick)/.test(k)) continue;
    const fn = sfx[k].bind(sfx);
    sfx[k] = (...a) => { if (!depth) ev.push({ t: t(), kind: 'sound', text: k }); depth++; try { return fn(...a); } finally { depth--; } };
  }
}
