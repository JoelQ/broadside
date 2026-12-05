// Every campaign leg x every hull x each of that leg's routes. A route is a way of winning the
// leg that a scripted captain can follow (see routeBot in harness.js). The point of this grid is
// the design rule that no mission has a single answer: each leg should be winnable by a heavy
// ship, a nimble one and an oared or boarding one, by different routes.
//   LEGS=<regex> HULLS=sloop,brig node tools/balance/run.mjs tools/balance/legs.mjs 4
const guns = [{ kill: 'all', move: 'duel', ammo: 'round' }];
const kite = [{ kill: 'all', move: 'kite', ammo: 'round' }];
const combo = [{ kill: 'all', move: 'duel', ammo: 'combo' }];
const hug = [{ kill: 'all', move: 'hug', ammo: 'round' }];
const burn = [{ kill: 'all', move: 'duel', ammo: 'fire' }];
const board = [{ kill: 'all', move: 'duel', ammo: 'combo', board: 'rush' }];
const prep = [{ kill: 'all', move: 'duel', ammo: 'combo', board: 'odds' }];
const bow = [{ kill: 'all', move: 'bow', ammo: 'round' }];
const std = { guns, kite, hug, burn, board, prep };
const run = (zone) => [{ go: 'zone:' + zone, r: 30 }];
const V = 'venice', O = 'ottoman';
const inshore = (x, zs) => zs.map((z) => ({ go: [x, z], r: 40 }));

export const LEGS = [
  { name: 'm0 Home waters', mission: 'm0', leg: 0, side: null, routes: { guns, hug, prep } },
  { name: 'm1V The run', mission: 'm1', leg: 0, side: V, routes: {
    guns, kite, run: run('harbour'),
    shoals: [{ go: [470, -430], r: 50 }, { go: [470, -170], r: 45 }, { go: [390, 110], r: 45 }, { go: [200, 55], r: 40 }, { go: [115, 75], r: 35 }, ...run('harbour')],
    boardBrig: [{ kill: 'brig', move: 'duel', ammo: 'combo', board: 'rush' }],
  } },
  { name: 'm1O The anchorage', mission: 'm1', leg: 0, side: O, routes: {
    guns,
    batter: [{ go: [-190, -40], r: 40, sail: 2 }, { kill: 'battery', move: 'duel', ammo: 'round', anchor: true, anchorAt: 1.2 }, { go: [-60, 60], r: 40, sail: 2 }, { kill: 'powder', move: 'duel', ammo: 'round', anchor: true, anchorAt: 0.9 }],
    direct: [{ kill: 'powder', move: 'duel', ammo: 'round' }],
    eastBurn: [{ go: [230, -100], r: 50 }, { go: [230, 40], r: 50 }, { go: [150, 170], r: 40 }, { kill: 'powder', move: 'kite', ammo: 'fire', range: 110 }],
    eastBoard: [{ go: [230, -100], r: 50 }, { go: [230, 40], r: 50 }, { go: [150, 170], r: 40 }, { kill: 'powder', move: 'duel', ammo: 'grape', board: 'rush' }],
  } },
  ...['brothers', 'leeShore', 'coveRaid', 'landing', 'islets', 'falseColours'].map((k) => ({ name: 'm2 ' + k, mission: 'm2', leg: k, side: V, routes: { guns, hug, burn, board, prep, ...(k === 'falseColours' ? { rakeBoard: [{ kill: 'a', move: 'close', ammo: 'grape', board: 'rush' }] } : {}) } })),
  { name: 'm2 tow', mission: 'm2', leg: 'tow', side: V, routes: {
    guns, board,
    takeBack: [{ kill: 'prize', move: 'duel', ammo: 'grape', board: 'rush' }],
    tug: [{ kill: 'b', move: 'duel', ammo: 'grape' }, { kill: 'prize', move: 'duel', ammo: 'grape', board: 'rush' }],
    kastorFirst: [{ kill: 'a', move: 'duel', ammo: 'grape' }, { kill: 'prize', move: 'duel', ammo: 'grape', board: 'rush' }],
  } },
  { name: 'm2 feud', mission: 'm2', leg: 'feud', side: V, routes: {
    guns, board, kite,
    wait: [{ go: [380, -330], r: 40, sail: 1 }, { go: [120, -130], r: 40, sail: 1 }, { kill: 'all', move: 'duel', ammo: 'round' }],
    waitLong: [{ go: [380, -330], r: 40, sail: 1 }, { go: [420, 0], r: 40, sail: 1 }, { go: [120, -130], r: 40, sail: 1 }, { kill: 'all', move: 'duel', ammo: 'round' }],
    sideK: [{ kill: 'l', move: 'duel', ammo: 'round' }, { kill: 'k', move: 'duel', ammo: 'round' }],
    sideL: [{ kill: 'k', move: 'duel', ammo: 'round' }, { kill: 'l', move: 'duel', ammo: 'round' }],
  } },
  { name: 'm2 bait', mission: 'm2', leg: 'bait', side: V, routes: {
    guns, board, prep,
    lurk: [{ lurk: 'a', near: 110 }, { kill: 'a', move: 'duel', ammo: 'round' }],
    lurkClose: [{ lurk: 'a', near: 60 }, { kill: 'a', move: 'duel', ammo: 'round' }],
    lurkGrape: [{ lurk: 'a', near: 70 }, { kill: 'a', move: 'duel', ammo: 'grape', board: 'odds' }],
    lurkBoard: [{ lurk: 'a', near: 60 }, { kill: 'a', move: 'close', ammo: 'grape', board: 'rush' }],
    ambush: [{ lurk: 'a', near: 5, sail: 1 }, { kill: 'a', move: 'duel', ammo: 'grape', board: 'odds' }],
    galliotFirst: [{ kill: 'g', move: 'duel', ammo: 'grape' }, { kill: 'a', move: 'duel', ammo: 'round' }],
  } },
  { name: 'm2 chase', mission: 'm2', leg: 'chase', side: V, routes: {
    guns, board, burn,
    chain: [{ kill: 'a', move: 'duel', ammo: 'combo' }],
    windward: [{ kill: 'a', move: 'windward', ammo: 'combo' }],
    cutOff: [{ go: [-250, -120], r: 60 }, { kill: 'a', move: 'duel', ammo: 'combo' }],
  } },
  { name: 'm3 Dead calm', mission: 'm3', leg: 0, side: V, maxT: 700, routes: {
    spring: [{ kill: 'all', move: 'duel', ammo: 'grape', anchor: true, anchorAt: 1.3 }],
    springSlip: [{ kill: 'g2', move: 'duel', ammo: 'grape', anchor: true, anchorAt: 1.3 }, { kill: 'g1', move: 'duel', ammo: 'grape' }, { go: 'zone:clear', r: 40, wait: true }],
    guns, kite, bow, board, prep,
    bowSlip: [{ kill: 'g2', move: 'bow', ammo: 'round' }, { kill: 'g1', move: 'bow', ammo: 'round' }, { go: 'zone:clear', r: 40, wait: true }],
  } },
  { name: 'm4V Up the strait', mission: 'm4', leg: 0, side: V, maxT: 800, routes: {
    middle: [{ go: [0, 40], r: 50 }, { kill: 'flag', move: 'duel', ammo: 'round', anchor: true, anchorAt: 1.0 }, { go: 'zone:out', r: 40, wait: true }],
    westBurn: [...[[-230, -520], [-290, -400], [-190, -240], [-125, -120], [-108, -40], [-160, 60], [-200, 150]].map((p) => ({ go: p, r: 40 })), { kill: 'flag', move: 'duel', ammo: 'fire', anchor: true, anchorAt: 0.85 }, { go: 'zone:out', r: 40, wait: true }],
    eastBoard: [...[[270, -560], [330, -400], [200, -240], [132, -120], [112, -30], [175, 80], [120, 200]].map((p) => ({ go: p, r: 40 })), { kill: 'flag', move: 'duel', ammo: 'grape', board: 'rush' }],
    silence: [{ go: [-30, -280], r: 40, sail: 2 }, { kill: 'west', move: 'duel', ammo: 'round', anchor: true, anchorAt: 0.9 }, { go: [-60, 120], r: 50 }, { kill: 'flag', move: 'duel', ammo: 'round', anchor: true, anchorAt: 1.0 }, { go: 'zone:out', r: 40, wait: true }],
    guardFirst: [{ go: [0, 100], r: 50 }, { kill: 'guard', move: 'duel', ammo: 'round' }, { kill: 'flag', move: 'duel', ammo: 'combo', board: 'odds' }, { go: 'zone:out', r: 40, wait: true }],
  } },
  { name: 'm4O Down the strait', mission: 'm4', leg: 0, side: O, maxT: 700, routes: {
    anchor: [{ go: [-105, -380], r: 40, sail: 2 }, { kill: 'heavy', move: 'duel', ammo: 'round', anchor: true, anchorAt: 1.05 }],
    guns: [{ kill: 'brig', move: 'duel', ammo: 'round' }],
    hug: [{ kill: 'brig', move: 'hug', ammo: 'round' }],
    burn: [{ kill: 'heavy', move: 'kite', ammo: 'fire' }],
    galleyFirst: [{ kill: 'picket', move: 'duel', ammo: 'round' }, { kill: 'brig', move: 'duel', ammo: 'round' }],
    board: [{ kill: 'brig', move: 'duel', ammo: 'grape', board: 'rush' }],
    boardHeavy: [{ kill: 'heavy', move: 'duel', ammo: 'grape', board: 'rush' }],
  } },
  { name: 'm5O The mole', mission: 'm5', leg: 0, side: O, routes: {
    batter: [{ go: [200, -130], r: 40, sail: 2 }, { kill: 'battery', move: 'duel', ammo: 'round', anchor: true, anchorAt: 1.2 }],
    batterClose: [{ go: [215, -40], r: 30, sail: 2 }, { kill: 'battery', move: 'duel', ammo: 'round', anchor: true, anchorAt: 0.75 }], // inside a brig's reach of it
    eastBurn: [{ go: [420, 20], r: 50 }, { go: [340, 140], r: 40 }, { kill: 'battery', move: 'kite', ammo: 'fire', range: 120 }],
    eastStorm: [{ go: [420, 20], r: 50 }, { go: [230, 95], r: 40 }, { kill: 'battery', move: 'duel', ammo: 'grape', board: 'rush' }],
    storm: [{ kill: 'battery', move: 'duel', ammo: 'grape', board: 'rush' }],
  } },
  { name: 'm5 The harbour', mission: 'm5', leg: 1, side: O, routes: { guns, kite, hug, board, prep } },
  { name: 'm5O The flagship', mission: 'm5', leg: 2, side: O, routes: { guns: [{ kill: 'flag', move: 'duel', ammo: 'round' }], kite: [{ kill: 'flag', move: 'kite', ammo: 'round' }], hug: [{ kill: 'flag', move: 'hug', ammo: 'round' }], burn: [{ kill: 'flag', move: 'kite', ammo: 'fire' }], prep: [{ kill: 'flag', move: 'duel', ammo: 'combo', board: 'odds' }] } },
  { name: 'm5V The sortie', mission: 'm5', leg: 0, side: V, routes: {
    guns: ['fs1', 'fs0', 'fs2'].map((k) => ({ kill: k, move: 'duel', ammo: 'round' })),
    burn: ['fs1', 'fs0', 'fs2'].map((k) => ({ kill: k, move: 'duel', ammo: 'fire' })),
    board: ['fs1', 'fs0', 'fs2'].map((k) => ({ kill: k, move: 'duel', ammo: 'grape', board: 'rush' })),
  } },
  { name: 'm5V The flagship', mission: 'm5', leg: 2, side: V, routes: { guns: [{ kill: 'flag', move: 'duel', ammo: 'round' }], kite: [{ kill: 'flag', move: 'kite', ammo: 'round' }], hug: [{ kill: 'flag', move: 'hug', ammo: 'round' }], burn: [{ kill: 'flag', move: 'kite', ammo: 'fire' }], prep: [{ kill: 'flag', move: 'duel', ammo: 'combo', board: 'odds' }] } },
];
export const HULLS = ['sloop', 'brig', 'xebec', 'merchantman', 'galley', 'flagship'];
const want = process.env.LEGS ? new RegExp(process.env.LEGS) : null, hulls = process.env.HULLS ? process.env.HULLS.split(',') : HULLS, rts = process.env.ROUTES ? new RegExp(process.env.ROUTES) : null, fit = process.env.FIT ? 'full' : null;
const cells = [];
for (const L of LEGS) {
  if (want && !want.test(L.name)) continue;
  for (const hull of hulls) for (const [rn, route] of Object.entries(L.routes)) {
    if (rts && !rts.test(rn)) continue;
    if (rn.startsWith('bow') && hull !== 'galley') continue;
    cells.push({ label: `${L.name} | ${hull}${fit ? '+' : ''} | ${rn}`, legName: L.name, mission: L.mission, leg: L.leg, side: L.side, hull, fit, route, routeName: rn, carry: L.carry, maxT: L.maxT || 600 });
  }
}
export default cells;
