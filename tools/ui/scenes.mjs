// The fight moments the screen check measures and the watch tool films, set up the same way for both.
// A moment is { mission, leg, side, hull, route?, t, until?, near?, then?, oar?, says? }: sail the leg in with a
// scripted captain (route, from tools/balance/captains.mjs; broadsides if none) for t seconds or until `until`
// ('bears': her broadside bears within 200 yds) or `near` (yds) holds, then `then` sets the moment up: 'alongside',
// 'hurt' (on fire, hull at 24%), 'melee', 'coach', 'pause', 'won', 'lost'. oar: a galley sprinting. says: messages
// put up ([text, kind]).
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
export const harness = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../balance/harness.js'), 'utf8');

const SPEECH = ['Manolis: “The battery is on the western point and looks south-west. It was built to stop ships coming the obvious way.”', ''];
export const MOMENTS = {
  coach: { mission: 'm0', leg: 0, t: 2, then: 'coach' },
  approach: { mission: 'm1', leg: 0, side: 'ottoman', t: 6, says: [SPEECH] },
  broadside: { mission: 'm0', leg: 0, t: 90, until: 'bears', says: [['Target: Gorgona', '']] },
  alongside: { mission: 'm0', leg: 0, t: 25, then: 'alongside' },
  trouble: { mission: 'm0', leg: 0, t: 50, near: 160, then: 'hurt', says: [['Fires are spreading below!', 'bad'], ['Pilot: “Wind’s about to shift, veering.”', '']] },
  galley: { mission: 'm3', leg: 0, side: 'venice', hull: 'galley', t: 40, near: 170, oar: true, says: [['The galliot strikes her colours!', 'big']] },
  fort: { mission: 'm5', leg: 0, side: 'ottoman', t: 60, near: 420 },
  melee: { mission: 'm0', leg: 0, t: 20, then: 'melee' },
  paused: { mission: 'm0', leg: 0, t: 10, then: 'pause' },
  won: { mission: 'm0', leg: 0, t: 5, then: 'won' },
  lost: { mission: 'm0', leg: 0, t: 5, then: 'lost' },
};

// in the page (passed to page.evaluate, so it uses nothing from outside itself): sail in and set the moment up.
// The captain stays at the helm when sc.keep is set (the watch tool lets the fight go on), and the leg is drawn.
export function sailIn(sc) {
  H.setupLeg({ mission: sc.mission, leg: sc.leg, side: sc.side, hull: sc.hull || 'brig', seed: sc.seed ?? 1, draw: true });
  const route = sc.route || [{ kill: 'all', move: 'duel', ammo: 'round', board: 'never' }];
  G.bot = H.bot(route);
  const P = G.player, near = (d) => G.enemy && G.api.sep(P, G.enemy) < d;
  const bears = () => G.enemy && P.sides.some((sd) => G.api.inArc(P, sd, G.enemy, 1.0)) && near(200);
  const done = () => (sc.until === 'bears' ? bears() : sc.near ? near(sc.near) : false);
  let t = 0;
  while (t < (sc.t || 0) && G.state === 'battle' && !done()) { G.tick(0.05, 1); t += 0.05; }
  const E = G.enemy;
  if (sc.then === 'alongside' || sc.then === 'melee') { // close aboard her, both slow: the boarding moment
    const s = Math.sin(P.heading), c = Math.cos(P.heading);
    E.pos.x = P.pos.x - c * 26; E.pos.z = P.pos.z + s * 26; E.heading = P.heading + 0.2; E.speed = 2; P.speed = 2.5; P.sailLevel = 1; E.sails = E.sailsMax * 0.3;
  }
  if (sc.then === 'melee') G.api.startBoarding(P, E);
  if (sc.then === 'hurt') { P.fire = 2; P.fireT = 11; P.hull = P.hullMax * 0.24; }
  if (sc.then === 'coach') G.coach = { i: 0, t: 0 };
  if (sc.oar) { P.stroke = 1; P.sprinting = true; P.stamina = 0.55; }
  if (!sc.keep) G.bot = null;
  G.fast = false; G.paused = false;
  G.api.snapCamera();
}
// in the page, after sailIn: draw a moment of it and put the moment's messages and screens up
export function frameUp(sc) {
  G.step(1 / 30, 20);
  for (const s of sc.says || []) G.api.toast(s[0], s[1], 60000);
  if (sc.then === 'pause') G.api.tap('p');
  if (sc.then === 'won' || sc.then === 'lost') { G.api.endBattle(sc.then); G.step(1 / 30, 150); }
}
// in the page: a leg's opening, drawn
export function legOpening(cfg) { H.setupLeg({ ...cfg, hull: 'brig', seed: 1, draw: true }); G.fast = false; G.paused = false; G.bot = null; G.api.snapCamera(); G.step(1 / 30, 30); }
