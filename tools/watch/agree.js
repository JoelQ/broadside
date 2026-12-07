// Does a frame's HUD say what the rules say? f is one frame from look.js. Returns what disagrees, in words.
// The HUD redraws its panels every fourth step, so a number is checked against the last few steps (look.js play).
export function agree(f) {
  const { hud, rules: r } = f, wrong = [];
  if (r.state !== 'battle') return wrong;
  // a panel number is right if it matches the rules at any of the last few steps (it is redrawn every fourth)
  const near = (a, b, max, who, k) => a == null || b == null || Math.abs(a - b) <= 1 || (f.recent || []).some((n) => n[who] && Math.abs(n[who][k] - a) <= 1);
  const secs = (s) => { const m = s && s.match(/(\d+):(\d\d)$/); return m ? +m[1] * 60 + +m[2] : null; };
  if (hud.me && r.me && hud.me.hull !== undefined) {
    if (!near(hud.me.hull, r.me.hull, r.me.hullMax, 'me', 0)) wrong.push(`your hull shows ${hud.me.hull}, the rules have ${r.me.hull}`);
    if (!near(hud.me.crew, r.me.crew, r.me.crewMax, 'me', 2)) wrong.push(`your crew shows ${hud.me.crew}, the rules have ${r.me.crew}`);
    if (hud.me.sails != null && !near(hud.me.sails, r.me.sails, r.me.sailsMax, 'me', 1)) wrong.push(`your sails show ${hud.me.sails}, the rules have ${r.me.sails}`);
  }
  // the band's bars: a fill is right if it matches the rules' share at any of the last few steps
  const share = (a, who, k, max) => a == null || max == null || (f.recent || []).concat([{ [who]: [r[who].hull, r[who].sails, r[who].crew] }]).some((n) => n[who] && Math.abs(n[who][k] / max - a) <= 0.03);
  if (hud.me && r.me && hud.me.hullR !== undefined) {
    if (!share(hud.me.hullR, 'me', 0, r.me.hullMax)) wrong.push(`your hull bar shows ${Math.round(hud.me.hullR * 100)}%, the rules have ${r.me.hull} of ${r.me.hullMax}`);
    if (!share(hud.me.crewR, 'me', 2, r.me.crewMax)) wrong.push(`your crew bar shows ${Math.round(hud.me.crewR * 100)}%, the rules have ${r.me.crew} of ${r.me.crewMax}`);
  }
  if (hud.foe && r.foe && hud.foe.hullR !== undefined) {
    if (hud.foe.name !== r.foe.name) wrong.push(`the band names ${hud.foe.name}, the target is ${r.foe.name}`);
    if (!r.foe.fort && !share(hud.foe.hullR, 'foe', 0, r.foe.hullMax)) wrong.push(`her hull bar shows ${Math.round(hud.foe.hullR * 100)}%, the rules have ${r.foe.hull} of ${r.foe.hullMax}`);
    if (!share(hud.foe.crewR, 'foe', 2, r.foe.crewMax)) wrong.push(`her crew bar shows ${Math.round(hud.foe.crewR * 100)}%, the rules have ${r.foe.crew} of ${r.foe.crewMax}`);
  }
  if (hud.kn != null && r.me && Math.abs(hud.kn - r.me.kn) > 0.6) wrong.push(`speed shows ${hud.kn} kn, the rules have ${r.me.kn}`);
  if (hud.foe && r.foe && hud.foe.hull !== undefined) {
    if (hud.foe.name !== r.foe.name) wrong.push(`her panel names ${hud.foe.name}, the target is ${r.foe.name}`);
    if (!r.foe.fort && !near(hud.foe.hull, r.foe.hull, r.foe.hullMax, 'foe', 0)) wrong.push(`her hull shows ${hud.foe.hull}, the rules have ${r.foe.hull}`);
    if (!near(hud.foe.crew, r.foe.crew, r.foe.crewMax, 'foe', 2)) wrong.push(`her crew shows ${hud.foe.crew}, the rules have ${r.foe.crew}`);
  }
  if (hud.foe && !r.foe) wrong.push(`her panel shows ${hud.foe.name}, but there is no target`);
  if (hud.tag && r.foe) {
    const m = hud.tag.match(/^(.*) · (\d+) yds$/);
    if (m && m[1] !== r.foe.name) wrong.push(`her marker names ${m[1]}, the target is ${r.foe.name}`);
    if (m && Math.abs(+m[2] - r.foe.dist) > Math.max(6, r.foe.dist * 0.06)) wrong.push(`her marker says ${m[2]} yds, she is ${r.foe.dist}`);
  }
  if (hud.clock && !r.clock) wrong.push(`the timer shows "${hud.clock}" but the rules have no clock running`);
  if (!hud.clock && r.clock && hud.objective != null) wrong.push(`the rules have a clock ("${r.clock}") but no timer shows`);
  if (hud.clock && r.clock) { const a = secs(hud.clock), b = secs(r.clock); if (a != null && b != null ? Math.abs(a - b) > 1 : hud.clock.replace(/ in .*/, '') !== r.clock.replace(/ in .*/, '')) wrong.push(`the timer shows "${hud.clock}", the rules say "${r.clock}"`); }
  if (hud.objective != null && r.objective && hud.objective !== r.objective) wrong.push(`the objective shows "${hud.objective}", the rules say "${r.objective}"`);
  const names = new Set(r.ships.map((s) => s.name));
  for (const p of hud.pips) { const n = p && p.replace(/ · .*$/, ''); if (n && !names.has(n)) wrong.push(`a marker names ${n}, who is not in the fight`); }
  return wrong;
}
