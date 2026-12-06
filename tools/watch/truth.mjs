// The truth checks: does what the game tells the player stay true as a fight goes on? Plays every campaign leg by
// each of its routes (tools/balance/legs.mjs) headless, and every second checks the rules' own words, the ones the
// HUD shows: the objective, the timer, the target.
//   node tools/watch/truth.mjs [leg-regex] [--hull brig] [--maxT 400] [--selftest]
// Fails (exit 1) when:
//   - a timer runs on past its event ("Dark in 0:00" still up after dark should have come);
//   - a timer has no words, or its bar is not a number;
//   - the objective or the timer names a ship that is not in this fight;
//   - the target stays on a ship that is out of the fight while others still fight.
// To check that the HUD shows these words and numbers as the rules have them, frame by frame, see watch.mjs.
import { load } from '../sim/headless.mjs';
import { LEGS } from '../balance/legs.mjs';
const args = process.argv.slice(2), opt = (n, d) => (args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : d);
const filter = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')), re = filter ? new RegExp(filter, 'i') : null;
const hull = opt('hull', 'brig'), maxT = +opt('maxT', 400);
const { G, H } = await load();

// every ship's name in the campaign, to spot one named where she is not
const everyone = new Set();
for (const L of LEGS) { H.setupLeg({ mission: L.mission, leg: L.leg, side: L.side, hull, seed: 1 }); for (const s of G.ships) if (s.name && s !== G.player) everyone.add(s.name); }
const named = (text) => [...everyone].filter((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(text));

// --selftest: Home waters with a timer that never goes and an objective naming a ship from another leg: both must be found
const SELFTEST = args.includes('--selftest');
const legs = SELFTEST ? [{ ...LEGS[0], routes: { guns: LEGS[0].routes.guns } }] : LEGS.filter((L) => !re || re.test(L.name));
const found = [];
for (const L of legs) for (const [rname, route] of Object.entries(L.routes)) {
  H.setupLeg({ mission: L.mission, leg: L.leg, side: L.side, hull, seed: 1, carry: L.carry });
  if (SELFTEST) { const stranger = [...everyone].find((n) => !G.ships.some((s) => s.name === n)); G.sc.clock = () => ({ at: 5, label: 'Dark' }); G.sc.objective = `Sink the ${stranger}`; }
  G.bot = H.bot(typeof route === 'function' ? route(G.sc.S) : route);
  const seen = new Set(), say = (k, why) => { if (!seen.has(k)) { seen.add(k); found.push(`${L.name} [${rname}] ${why}`); } };
  let t = 0, deadTarget = 0;
  while (t < maxT && (G.state === 'battle' || G.state === 'boarding')) {
    if (G.state === 'boarding') G.api.boardSwivel();
    G.tick(0.05, 20); t += 1;
    if (G.state !== 'battle') continue;
    const ob = typeof G.sc.objective === 'function' ? G.sc.objective() : G.sc.objective || '';
    const ck = G.sc.clock ? G.sc.clock() : null, here = new Set(G.ships.map((s) => s.name));
    if (ck) {
      if (ck.frac == null && G.battleT > ck.at + 1.5) say('late:' + ck.label, `the timer "${ck.label}" was due at ${ck.at}s and is still up at ${Math.round(G.battleT)}s`);
      if (ck.frac != null && !Number.isFinite(ck.frac)) say('frac:' + ck.label, `the timer "${ck.label}" has its bar at ${ck.frac} at ${Math.round(G.battleT)}s`); // (the HUD clamps it to 0-1)
      if (!ck.label) say('label', `a timer with no words at ${Math.round(G.battleT)}s`);
    }
    for (const n of named(ob + ' ' + (ck ? ck.label : ''))) if (!here.has(n)) say('name:' + n, `"${n}" is named (objective "${ob}"${ck ? `, timer "${ck.label}"` : ''}) at ${Math.round(G.battleT)}s but is not in the fight`);
    const E = G.enemy, others = G.ships.filter((s) => s !== E && s.side !== G.player.side && s.active);
    deadTarget = E && !E.active && others.length ? deadTarget + 1 : 0;
    if (deadTarget > 3) say('target', `the target stays on ${E.name} (${E.out || 'out'}) for ${deadTarget}s while ${others.map((s) => s.name).join(', ')} still fight`);
  }
  if (G.state === 'boarding') G.api.cutGrapples();
  G.bot = null; G.state = 'story'; G.outcome = null; G.fast = false;
  console.log(`${L.name.padEnd(22)} ${rname.padEnd(10)} ${String(Math.round(t)).padStart(4)}s  ${seen.size ? seen.size + ' wrong' : 'ok'}`);
}
for (const f of found) console.error('WRONG ' + f);
if (SELFTEST) { const ok = found.some((f) => f.includes('was due')) && found.some((f) => f.includes('not in the fight')); console.log(ok ? 'selftest: found the timer and the stranger' : 'SELFTEST FAILED'); process.exit(ok ? 0 : 1); }
console.log(`${found.length} things the game says that are not true`);
process.exit(found.length ? 1 : 0);
