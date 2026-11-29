// node tools/forts/range.mjs   (N=<runs> HULLS=sloop,brig ONLY=<fort regex> DIST=<yd>)
// A firing range: one ship at anchor, broadside (or bow) on to one fort that does not shoot back, firing as fast as
// she loads until the fort falls. Round shot: time and volleys to silence it. Heated shot: time and volleys until the
// magazine goes or the fort is silenced anyway. Also: the chance one heated volley blows the magazine.
import { load } from '../sim/headless.mjs';
const { G, H } = await load();
const N = +process.env.N || 40, DIST = +process.env.DIST || 140;
const FORTS = [
  { name: 'Mole battery', mission: 'm5', leg: 0, side: 'ottoman', id: 'battery', bear: 0.6 },
  { name: 'Strait castle', mission: 'm4', leg: 0, side: 'venice', id: 'west', bear: +(process.env.CB || 1.57) },
  { name: 'Koules', mission: 'm5', leg: 0, side: 'ottoman', id: 'koules', bear: +(process.env.KB || 3.14) },
].filter((f) => !process.env.ONLY || new RegExp(process.env.ONLY).test(f.name));
const HULLS = (process.env.HULLS || 'sloop,brig,xebec,galley,merchantman,flagship').split(',');
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
function shoot(F, hull, ammo, seed) {
  H.setupLeg({ mission: F.mission, leg: F.leg, side: F.side, hull, seed });
  G.api.beginBattle();
  const f = G.sc.S.by[F.id], p = G.player, bow = hull === 'galley' || hull === 'galliot';
  for (const s of G.ships) if (s !== p) { s.ai = null; if (s !== f && !s.isFort) { s.out = 'fled'; s.struck = true; } }
  G.api.setTarget(f);
  p.pos.set(f.pos.x + Math.sin(F.bear) * DIST, 0, f.pos.z + Math.cos(F.bear) * DIST);
  const to = Math.atan2(f.pos.x - p.pos.x, f.pos.z - p.pos.z);
  p.heading = bow ? to : to - Math.PI / 2; p.speed = 0; p.anchored = true; p.sailLevel = 0;
  p.stock.fire = 999; p.setAmmo(ammo); for (const k of p.sides) p.reload[k] = 0;
  const side = bow ? 'bow' : 'port';
  let volleys = 0, hits = 0, t = 0, first = null;
  G.onHit = (b, s) => { if (s === f) hits++; };
  while (t < 900 && !f.out) {
    p.stock.fire = 999; if (p.ammo !== ammo) p.setAmmo(ammo);
    if (p.reload[side] <= 0 && G.api.fire(p, side)) { volleys++; if (first == null) first = t; }
    G.tick(0.05, 1); t += 0.05;
  }
  G.onHit = null;
  return { out: f.out || 'up', volleys, t: t - (first || 0), hits };
}
for (const F of FORTS) {
  console.log(`\n${F.name} at ${DIST} yd`);
  console.log('ship        | round: volleys  secs      | heated: volleys  secs   blown | hits/volley');
  for (const hull of HULLS) {
    const R = [], X = []; let one = 0, blownAll = 0;
    for (let k = 0; k < N; k++) { R.push(shoot(F, hull, 'round', 5000 + k)); const x = shoot(F, hull, 'fire', 5000 + k); X.push(x); if (x.out === 'blown') { blownAll++; if (x.volleys === 1) one++; } }
    const rv = R.map((r) => r.volleys), rt = R.map((r) => r.t), xv = X.map((r) => r.volleys), xt = X.map((r) => r.t);
    const up = R.filter((r) => r.out === 'up').length;
    console.log(`${hull.padEnd(11)} | ${String(med(rv)).padStart(4)} (${pct(rv, 0.1)}-${pct(rv, 0.9)})  ${String(Math.round(med(rt))).padStart(4)}s${up ? ` ${up} never` : ''} | ${(xv.reduce((a, b) => a + b, 0) / xv.length).toFixed(1).padStart(4)} avg, ${med(xv)} med (${pct(xv, 0.1)}-${pct(xv, 0.9)})  ${String(Math.round(med(xt))).padStart(4)}s  ${String(Math.round(100 * blownAll / N)).padStart(3)}% | ${(R.reduce((a, r) => a + r.hits, 0) / R.reduce((a, r) => a + r.volleys, 0)).toFixed(1)}`);
  }
}
