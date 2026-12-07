// One look at the page, run inside it (check.mjs passes this function to page.evaluate, so it must use nothing from
// outside itself). Returns the viewport, the rectangles of the panels that should hold still, and every issue seen:
//   { level: 'fail' | 'warn', kind, a, b?, why, r, r2? }   a and b name the elements, r and r2 are their rectangles.
// Kinds that fail: overlap (two HUD pieces on top of each other), off-screen, covered (a control another element sits
// on), clipped (text cut off), spills (something sticking out of its panel), wrong-stat (a row or control that does
// not apply to this ship). Kinds that warn: small-tap, small-text, label-under (a ship or shop label under a panel),
// scrolls (a story or result screen taller than the screen).
export function measure() {
  const vw = innerWidth, vh = innerHeight, issues = [], $ = (s) => document.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const R = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const shown = (el) => !!el && el.isConnected && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && +getComputedStyle(el).opacity > 0.05 && (() => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; })();
  const text = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const name = (el) => {
    if (el.id) return '#' + el.id;
    const host = el.parentElement?.closest('[id]'), cls = [...el.classList].filter((c) => !/^(on|sel|out|need|spent|good|bad|hidden)$/.test(c)).slice(0, 2).map((c) => '.' + c).join('');
    const t = text(el).slice(0, 28);
    return `${host ? '#' + host.id + ' ' : ''}${el.tagName.toLowerCase()}${cls}${t ? ` "${t}"` : ''}`;
  };
  const meet = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 2 && h > 2 ? { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), w, h } : null; };
  const add = (level, kind, a, why, b, r, r2) => issues.push({ level, kind, a: typeof a === 'string' ? a : name(a), ...(b ? { b: typeof b === 'string' ? b : name(b) } : {}), why, r: r || (typeof a === 'string' ? null : R(a)), ...(r2 || (b && typeof b !== 'string') ? { r2: r2 || R(b) } : {}) });

  if (shown($('#rotate'))) return { vw, vh, panels: {}, issues }; // a phone held upright is asked to turn: nothing else to see
  const screen = $('#screen'), sr = shown(screen) ? R(screen) : null;
  const overlay = sr && sr.w * sr.h > vw * vh * 0.5; // a story or result screen over everything: the HUD behind it does not count
  const HUD = ['#pPanel', '#ePanel', '#dial', '#guns', '#help', '#objective', '#coach', '#boardGo', '#mStrip', '#toasts .toast', '#touch .tb', '#portTop', '#shop', '#fleetList', '#portGo',
    '#labRail', '#labMe', '#labSay .toast', '#labAlert .toast', '#labFan .slot']; // the band along the top (with the chart), what sits under your ship, messages by kind, the shots round FIRE
  const LABELS = ['#pips .pip', '#tag .d', '#tag .o', '#spots .spot'];
  const boxes = overlay ? [] : HUD.flatMap((s) => $$(s)).filter(shown);
  if (sr && !overlay) boxes.push(screen); // a card (a leg card, an offer) is part of the layout like a panel
  const labels = overlay ? [] : LABELS.flatMap((s) => $$(s)).filter(shown);
  const roots = overlay ? [screen] : boxes;

  // overlap: two pieces of the HUD drawn on top of each other
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.contains(b) || b.contains(a)) continue;
    const m = meet(R(a), R(b));
    if (m) add('fail', 'overlap', a, `overlaps by ${m.w}x${m.h}px`, b);
  }
  // off-screen: a piece of the HUD, or a control, not wholly on the screen
  const off = (r) => r.x < -1 || r.y < -1 || r.x + r.w > vw + 1 || r.y + r.h > vh + 1;
  for (const b of boxes) if (b !== screen && off(R(b))) add('fail', 'off-screen', b, 'runs off the edge of the screen');
  // covered: tap the middle of every control and see what is hit
  const CONTROLS = 'button,[data-act],[data-tap],[data-tapkey],[data-key],[data-fire],[data-spot],[data-ammo]';
  const controls = (overlay ? $$(CONTROLS, screen) : roots.flatMap((r) => [r, ...$$(CONTROLS, r)]).filter((el, i, a) => el.matches(CONTROLS) && a.indexOf(el) === i))
    .filter((el) => shown(el) && getComputedStyle(el).pointerEvents !== 'none' && !el.disabled);
  for (const el of controls) {
    const r = R(el), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    if (overlay && off(r)) { // in a scrolling screen, a control below the fold is fine if the screen scrolls to it
      if (r.x < -1 || r.x + r.w > vw + 1 || !(screen.scrollHeight > screen.clientHeight)) add('fail', 'off-screen', el, 'runs off the edge of the screen');
      continue;
    }
    if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
    // in a list that scrolls (your other ships in port), a button scrolled out of view is reached by scrolling
    let away = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(a).overflowY)) continue;
      const ar = R(a);
      if (cy < ar.y || cy > ar.y + ar.h || cx < ar.x || cx > ar.x + ar.w) away = true;
    }
    if (away) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (hit && !el.contains(hit) && !hit.contains(el)) add('fail', 'covered', el, 'a tap on it lands on something else', hit);
    if (document.body.classList.contains('touch') && Math.min(r.w, r.h) < 40) add('warn', 'small-tap', el, `${r.w}x${r.h}px, hard to hit with a thumb (under 40px)`);
  }
  // clipped and spills: text cut off inside a box, or a child sticking out of it
  for (const root of roots) {
    const rr = R(root), rs = getComputedStyle(root);
    for (const el of [root, ...$$('*', root)]) {
      if (!shown(el) || el.tagName === 'CANVAS' || el.tagName === 'svg' || el.closest('svg')) continue;
      const cs = getComputedStyle(el), hidden = /hidden|clip/.test(cs.overflowX + cs.overflowY), scroll = /auto|scroll/.test(cs.overflowX + cs.overflowY);
      // (a tight line height lets glyphs poke a pixel or two out of the box: only a good part of a line counts)
      if (text(el) && hidden && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + Math.max(3, parseFloat(cs.fontSize) * 0.35)) && el.clientWidth > 0) {
        // bars and fills clip their insides on purpose; text that does not fit is the trouble
        const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || [...el.children].some((c) => text(c) && getComputedStyle(c).display !== 'block');
        if (words) add('fail', 'clipped', el, `text cut off: needs ${el.scrollWidth}x${el.scrollHeight}px, has ${el.clientWidth}x${el.clientHeight}px`);
      }
      if (scroll && el.scrollWidth > el.clientWidth + 1 && text(el)) add('fail', 'clipped', el, `scrolls sideways: ${el.scrollWidth}px of content in ${el.clientWidth}px`);
      if (el === screen && overlay && el.scrollHeight > el.clientHeight + 1) add('warn', 'scrolls', el, `${el.scrollHeight}px tall on a ${el.clientHeight}px screen: the player has to scroll`);
      if (el !== root && !/hidden|clip|auto|scroll/.test(rs.overflowX + rs.overflowY) && (text(el) || el.matches(CONTROLS)) && el.children.length === 0) {
        const r = R(el), out = Math.max(rr.x - r.x, rr.y - r.y, r.x + r.w - rr.x - rr.w, r.y + r.h - rr.y - rr.h);
        if (out > 2 && root !== screen) add('fail', 'spills', root, `"${text(el).slice(0, 30)}" sticks out ${out}px`, el);
      }
      // small text: any element with words of its own
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(cs.fontSize) < 11) add('warn', 'small-text', el, `${parseFloat(cs.fontSize).toFixed(1)}px text`);
    }
  }
  // a ship's name, her marker or a shop's sign under a panel
  for (const l of labels) for (const b of boxes) { if (b === screen) continue; const m = meet(R(l), R(b)); if (m) add('warn', 'label-under', l, `under ${name(b)} by ${m.w}x${m.h}px`, b); }

  // rows and controls that must match the ship: a Sails row on a galley, Oars on a brig, a Hull row on a fort
  const G = window.G, P = G && G.player, E = G && G.enemy;
  const must = (sel, want, why) => { const el = $(sel); if (!el) return; const on = shown(el); if (on !== want) add('fail', 'wrong-stat', sel, `${on ? 'shown' : 'hidden'}, but ${why}`, null, on ? R(el) : R(el.closest('.panel') || el)); };
  if (P && !overlay) {
    if (shown($('#pPanel'))) must('#pSailRow', !P.spec.oars, P.spec.oars ? 'she is rowed' : 'she is under sail');
    if (shown($('#dial'))) must('#oars', !!P.spec.oars, P.spec.oars ? 'she is rowed' : 'she has no oars');
    if (shown($('#touch'))) must('#tbOar', !!P.spec.oars, P.spec.oars ? 'she is rowed' : 'she has no oars');
    // the HUD may hide every battery box (the arcs on the water say it): only a row of them that shows must match
    if (shown($('#guns')) && P.bat && [...document.querySelectorAll('#guns .battery')].some(shown)) { must('#bBow', !!P.bat.bow, P.bat.bow ? 'she has bow guns' : 'she has no bow guns'); must('#bStern', !!P.bat.stern, P.bat.stern ? 'she has stern chasers' : 'she has no stern guns'); }
    must('#melee', G.state === 'boarding' || (G.state === 'ending' && !!G.bd), `the game is in "${G.state}"`);
  }
  // the band: its second row says Sails, Oars, or a fort's Guns; a fort shows no Hull row
  if (P && E && !overlay && shown($('#labRail'))) {
    const row = (who, i) => $(`#labRail .${who} .mr:nth-child(${i})`), l2 = (who) => text(row(who, 2).querySelector('span'));
    if (l2('me') !== (P.spec.oars ? 'Oars' : 'Sails')) add('fail', 'wrong-stat', '#labRail .me', `says ${l2('me')}, but she is ${P.spec.oars ? 'rowed' : 'under sail'}`);
    const want = E.isFort ? 'Guns' : E.spec.oars ? 'Oars' : 'Sails';
    if (E.active && l2('her') !== want) add('fail', 'wrong-stat', '#labRail .her', `says ${l2('her')}, but should say ${want}`);
    if (E.active && shown(row('her', 1)) === !!E.isFort) add('fail', 'wrong-stat', '#labRail .her', E.isFort ? 'a Hull row, but a fort has no hull to show' : 'no Hull row, but she has a hull');
  }
  if (E && !overlay && shown($('#ePanel'))) {
    must('#eOarRow', !!E.spec.oars, E.spec.oars ? 'she is rowed' : 'she has no oars');
    must('#eSailRow', !E.spec.oars, E.isFort ? 'a fort shows its guns there' : E.spec.oars ? 'she is rowed' : 'she is under sail');
    must('#ePanel .bar.hull', !E.isFort, E.isFort ? 'a fort has no hull to show' : 'she has a hull');
  }

  const panels = {};
  for (const s of ['#pPanel', '#ePanel', '#dial', '#guns', '#objective', '#mStrip', '#portTop', '#portGo', '#shop', '#labRail']) { const el = $(s); if (!overlay && shown(el)) panels[s] = R(el); }
  return { vw, vh, panels, issues };
}
