import { wrap, clamp } from './ship.js';
import { rng } from './rng.js';

const SHORE = [], BANK = [];
// Pirate captain: picks ammo, steers for a broadside (or a boarding), fires when the arc bears.
export function updateAI(ai, me, foe, world, dt, api) {
  const P = me.spec.ai || DEFAULT;
  const dx = foe.pos.x - me.pos.x, dz = foe.pos.z - me.pos.z;
  // a heavy ship answers her helm late, so she steers for where a nimbler foe is about to be
  const ahead = clamp((me.mass - 0.8) * 2.2, 0, 3.2);
  const dist = Math.hypot(dx, dz), bearing = Math.atan2(dx + foe.fwdX * foe.speed * ahead, dz + foe.fwdZ * foe.speed * ahead);
  const upwind = world.wind.dir + Math.PI;

  ai.think -= dt;
  if (ai.think <= 0) {
    ai.think = 1.2 + rng();
    const adv = api.strength(me) / Math.max(1, api.strength(foe)); // fighting strength, not headcount
    // only your deck is ever fought over: ships under AI on both sides settle it with guns
    ai.wantBoard = ((P.boarder && adv > (P.boardAt || 1.05)) || (adv > 2.2 && foe.crewR < 0.5 && dist < 150)) && me.crew > 12 && foe.isPlayer && !me.spec.fixed && !me.anchored;
    // ammo doctrine
    let a = 'round';
    const st = foe.spec.oars ? { ...me.stock, chain: 0 } : me.stock; // chain shot is wasted on a ship with no sails to cut
    if (ai.wantBoard) {
      if (st.chain > 0 && foe.speed > 6.8 && dist < me.range('chain') * 1.08) a = 'chain'; // grapples will not hold a fast ship
      else if (st.grape > 0 && dist < me.range('grape') * 1.25) a = 'grape';
      else if (st.chain > 0 && foe.sailR > 0.45 && dist < me.range('chain') * 1.08) a = 'chain';
    } else if (P.plan === 'chain' && st.chain > 0 && foe.sailR > 0.5) a = 'chain';
    else if (P.plan === 'fire' && st.fire > 0 && foe.fire < 2) a = 'fire';
    else if (P.plan === 'grape' && st.grape > 0 && dist < me.range('grape') * 1.1) a = 'grape';
    else if (P.plan === 'mixed') {
      if (st.fire > 0 && foe.fire < 1 && dist > 90) a = 'fire';
      else if (st.grape > 0 && dist < me.range('grape') * 0.85 && foe.exposed > 10) a = 'grape';
      else if (st.chain > 0 && foe.sailR > 0.7 && foe.speed > me.speed + 1) a = 'chain';
    }
    if (P.manualAmmo) a = me.ammo; // a scripted captain is choosing the shot
    if (a !== 'round' && me.spec.fixed && dist > me.range(a) * 1.05) a = 'round';
    if (a !== me.ammo && me.sides.every((k) => me.reload[k] > 0.5)) me.setAmmo(a);
    else if (a !== me.ammo && rng() < 0.35) me.setAmmo(a);
    // side preference: present the loaded battery, with hysteresis
    const offP = Math.abs(wrap(bearing - Math.PI / 2 - me.heading)) + (me.reload.port || 0) * 0.12;
    const offS = Math.abs(wrap(bearing + Math.PI / 2 - me.heading)) + (me.reload.stbd || 0) * 0.12;
    const pick = offP < offS ? 1 : -1;
    if (pick !== ai.side && Math.abs(offP - offS) > 0.35) ai.side = pick;
  }

  if (me.spec.fixed) return gunnery(ai, me, foe, dist, dx, dz, dt, api);
  let desired, sail = 3;
  const bowOn = P.bowOn && me.bat.bow;
  // A boarder cannot grapple a ship at speed. Until her prey is slow she stands off on the beam
  // and cuts up its rigging with chain; only then does she run alongside.
  const closing = ai.wantBoard && (foe.speed < 7.5 || me.stock.chain <= 0 || !!foe.spec.oars);
  const range = ai.wantBoard && !closing ? Math.min(P.range, me.range('chain') * 0.7) : P.range;
  ai.rest = ai.back = ai.hurry = false; ai.ease = 0;
  if (me.anchored) {
    // at anchor: haul round on the spring until a broadside bears
    desired = bearing - ai.side * Math.PI / 2;
    if (P.cuts && (me.hullR < P.cuts || me.fire > 1) && me.weighT <= 0) { me.weighT = 0.5; if (api.onCut) api.onCut(me); } // too hot to stay: cut the cable
  } else if (closing) {
    const lead = clamp(dist / Math.max(me.speed, 6), 0, 4) * 0.8;
    let tx = foe.pos.x + foe.fwdX * foe.speed * lead, tz = foe.pos.z + foe.fwdZ * foe.speed * lead;
    if (dist < 70) {
      // slide alongside rather than T-boning
      const sgn = wrap(Math.atan2(-dx, -dz) - foe.heading) > 0 ? 1 : -1;
      tx += Math.cos(foe.heading) * sgn * 11; tz -= Math.sin(foe.heading) * sgn * 11;
    }
    desired = Math.atan2(tx - me.pos.x, tz - me.pos.z);
    if (dist < 34) {
      const same = Math.abs(wrap(foe.heading - me.heading)) < Math.PI / 2 ? foe.heading : foe.heading + Math.PI;
      desired = me.heading + wrap(same - me.heading) * 0.7 + wrap(desired - me.heading) * 0.3;
      sail = me.speed > foe.speed + 1.5 ? 0 : 2;
    } else if (dist < 80) sail = me.speed > foe.speed + 6 ? 2 : 3;
    ai.ease = 3 - sail; // under oars: ease the stroke as she would shorten sail
  } else if (dist > range * 1.7) {
    const lead = clamp(dist / 14, 0, 12) * 0.5;
    desired = Math.atan2(dx + foe.fwdX * foe.speed * lead, dz + foe.fwdZ * foe.speed * lead);
  } else if (bowOn && P.windward && me.spec.oars) {
    // the weather gauge, galley fashion: sprint past her into the wind's eye, then keep the range from there. A sailing
    // ship has to beat up to her; she rows away (her stern gun bearing) when it closes and turns her bow on when it opens
    const ux = -Math.sin(world.wind.dir), uz = -Math.cos(world.wind.dir), R = me.range(), fR = Math.max(...foe.sides.map((k) => foe.range(foe.ammo, k)));
    const above = -(dx * ux + dz * uz); // how far upwind of her she is
    // sprint only while her broadside bears: row the rest, and get the oarsmen's wind back
    const exposed = api.inArc && ['port', 'stbd'].some((k) => api.inArc(foe, k, me, 1.15));
    if (above < R * 0.3) { desired = Math.atan2(foe.pos.x + ux * R * 0.8 - me.pos.x, foe.pos.z + uz * R * 0.8 - me.pos.z); ai.hurry = exposed; }
    else if (dist < Math.min(R * 0.9, fR * 1.08)) { desired = world.wind.dir + Math.PI; ai.hurry = exposed || dist < fR * 0.6; } // inside her reach: open the range
    else if (dist < R * 0.95) ai.rest = true, desired = bearing; // outside her reach and inside ours: hold water and fire
    else desired = bearing;
  } else if (bowOn) {
    // a galley fights along her keel, guns ahead and astern and none on her sides. She keeps her bow on the enemy:
    // she rows in, holds water in range and turns on the spot to keep her guns bearing, and backs water, bow still on,
    // if the enemy comes too close
    desired = bearing;
    const R = Math.min(range, me.range() * 0.9), err = Math.abs(wrap(bearing - me.heading));
    // lying in her broadside is death to a galley's thin sides: row for the nearer end of her, where it does not bear
    const exposed = me.spec.oars && api.inArc && ['port', 'stbd'].some((k) => api.inArc(foe, k, me, 1.15));
    if (exposed) {
      const end = dx * foe.fwdX + dz * foe.fwdZ < 0 ? 1 : -1, lead = foe.speed * 2;
      desired = Math.atan2(foe.pos.x + foe.fwdX * (end * R * 0.7 + lead) - me.pos.x, foe.pos.z + foe.fwdZ * (end * R * 0.7 + lead) - me.pos.z);
      ai.hurry = true;
    } else if (me.spec.oars && dist < R * 0.45) { ai.back = err < 0.7; ai.rest = !ai.back; } // turn her bow on first, then back
    else if (me.spec.oars && dist < R) ai.rest = true;
    else if (!me.spec.oars && dist < 50) desired = bearing + Math.PI - ai.side * 0.9;
    if (foe.speed < 4 && !foe.spec.fixed && dist > R * 0.45 && !exposed) {
      // prey that cannot move: take station off her bow or stern, where her broadsides do not bear, and pound her
      const end = dx * foe.fwdX + dz * foe.fwdZ < 0 ? 1 : -1, R = Math.min(P.range, me.range() * 0.8);
      const offAxis = Math.abs(wrap(Math.atan2(-dx, -dz) - (foe.heading + (end > 0 ? 0 : Math.PI))));
      if (offAxis > 0.45) { desired = Math.atan2(foe.pos.x + foe.fwdX * end * R - me.pos.x, foe.pos.z + foe.fwdZ * end * R - me.pos.z); ai.rest = false; }
      else ai.rest = dist < R * 0.85;
    }
  } else {
    // broadside geometry: put the foe on the chosen beam, spiralling in or out to hold range
    let off = Math.PI / 2;
    if (dist > range * 1.1) off -= 0.55; else if (dist < range * 0.65) off += 0.5;
    desired = bearing - ai.side * off;
    if (P.battleSail && dist < range * 1.25) sail = 2;
    if (dist < 34) desired = bearing + Math.PI + ai.side * 0.6; // too close: sheer off
  }

  // a galley lying in a ship's path gets run down: if one bears down on her, pull clear of its track
  if (me.spec.oars && !closing && !me.anchored && foe.active) {
    const rvx = foe.fwdX * foe.speed - me.fwdX * me.speed, rvz = foe.fwdZ * foe.speed - me.fwdZ * me.speed, closingV = -(dx * rvx + dz * rvz) / Math.max(dist, 1);
    if (dist < 25 + foe.spec.L + me.spec.L * 0.5 && closingV > 3) {
      const side = wrap(Math.atan2(-dx, -dz) - foe.heading) > 0 ? 1 : -1;
      desired = foe.heading + side * Math.PI / 2; ai.rest = ai.back = false; ai.hurry = true;
    }
  }
  // don't stall in irons: fall off to a close-hauled tack
  const str = world.wind.str ?? 1;
  // galley captains drive their oarsmen hard: sprint to close, row to come on, hold water to fight. Pushed too long they
  // are spent, and she lies still
  if (me.spec.oars) {
    // a tired crew out of the thick of it gets a breather; in close action she pushes on, and may be spent
    if (me.stamina < 0.12 && dist > 140) ai.breather = true; else if (me.stamina > 0.4 || dist < 90) ai.breather = false;
    // closing to grapple, the last cable's length is worth the whole crew's wind: she sprints until they drop
    const lunge = closing && dist < 120;
    const push = (closing || ai.hurry || (dist > range * 1.4 && !P.windward)) && (lunge || me.stamina > (me.sprint ? 0.1 : 0.45));
    me.oar = ai.back ? -1 : ai.rest || ai.breather || ai.ease >= 3 ? 0 : 1;
    me.sprint = me.oar === 1 && push && !ai.ease;
  }
  const up = wrap(desired - upwind);
  if (Math.abs(up) < 0.68 && str > 0.3 && !me.anchored && !(me.spec.oars && me.stroke)) desired = upwind + (up >= 0 ? 1 : -1) * 0.78;
  sail = Math.max(Math.min(sail, 1), sail - easeRig(ai, me));

  // islands and the edge of the chart
  const look = 30 + me.speed * 4;
  for (const isl of world.islands) {
    const ix = isl.x - me.pos.x, iz = isl.z - me.pos.z, id = Math.hypot(ix, iz);
    if (id > isl.r + look + 20) continue;
    const rel = wrap(Math.atan2(ix, iz) - desired);
    const clear = Math.asin(clamp((isl.r + 24) / Math.max(id, isl.r + 24.01), 0, 1));
    if (Math.abs(rel) < clear) desired -= (rel >= 0 ? 1 : -1) * (clear - Math.abs(rel) + 0.15);
  }
  // a coast or a mole: many circles along one shore. Find the nearest heading that clears all of them,
  // keeping to the side she chose last time so she does not dither at a headland
  if (world.pieces && world.pieces.length) desired = steerClear(ai, 'shore', me, desired, world.shoreNear(me.pos.x, me.pos.z, look + 60, SHORE), 22, look + 20, dt);
  // shoal water she cannot float in: the same, round the circles along the edge of each bank she would stick on,
  // unless her blood is up in a chase and she looks too late
  const hot = P.reckless && dist > range * 1.1 ? 1 - P.reckless : 1;
  if (world.shoals.length && !me.anchored) {
    BANK.length = 0;
    const reach = (look + 20) * hot;
    for (const sh of world.shoals) {
      if (me.spec.D <= sh.depth) continue;
      const [x0, z0, x1, z1] = sh.box, ox = Math.max(x0 - me.pos.x, me.pos.x - x1, 0), oz = Math.max(z0 - me.pos.z, me.pos.z - z1, 0);
      if (Math.hypot(ox, oz) > reach + 40) continue;
      for (const p of sh.pieces) if (Math.hypot(p.x - me.pos.x, p.z - me.pos.z) - p.r < reach + 20) BANK.push(p);
    }
    desired = steerClear(ai, 'bank', me, desired, BANK, 18, reach, dt);
  }
  if (me.backOff) desired = Math.atan2(me.backOff[0] - me.pos.x, me.backOff[1] - me.pos.z);
  const edge = Math.hypot(me.pos.x, me.pos.z);
  if (edge > 900) desired = Math.atan2(-me.pos.x, -me.pos.z);

  me.input.turn = clamp(wrap(desired - me.heading) * 2.4, -1, 1);
  me.sailLevel = sail;

  gunnery(ai, me, foe, dist, dx, dz, dt, api);
}

const DEFAULT = { range: 120, plan: 'round', boarder: false, battleSail: true };
function gunnery(ai, me, foe, dist, dx, dz, dt, api) {
  ai.fireDelay -= dt;
  if (ai.fireDelay > 0 || !foe.active) return;
  const lt = dist / api.shotSpeed(me);
  const pb = Math.atan2(dx + foe.fwdX * foe.speed * lt, dz + foe.fwdZ * foe.speed * lt);
  for (const side of me.sides) {
    if (me.reload[side] > 0) continue;
    const off = wrap(pb - me.normal(side));
    if (Math.abs(off) < me.bat[side].arc * 0.85 && api.reach(me, foe) < me.range(me.ammo, side) * 1.02 && api.clearShot(me, foe)) {
      api.fire(me, side);
      ai.fireDelay = 0.4 + rng() * 0.8;
    }
  }
}

// Hold a course for a point and nothing else: fireships, prizes, anything with somewhere to be.
export function steerTo(me, x, z, world) {
  let desired = Math.atan2(x - me.pos.x, z - me.pos.z);
  const up = wrap(desired - (world.wind.dir + Math.PI));
  if (Math.abs(up) < 0.68 && !(me.spec.oars && me.stroke)) desired = world.wind.dir + Math.PI + (up >= 0 ? 1 : -1) * 0.78;
  me.input.turn = clamp(wrap(desired - me.heading) * 2.4, -1, 1);
  me.sailLevel = 3 - easeRig(me.ai || {}, me);
}
// a captain eases sail when he hears his rig groan, and sets it again once it has stopped: how many settings to take in
function easeRig(ai, me) {
  if (me.spec.oars) return 0;
  // headroom: how far a gust would have to lift her load to break her rig (RIG)
  const room = me.line - me.load;
  if (room < 0.3) ai.reef = 2; else if (room < 0.5) ai.reef = Math.max(ai.reef || 0, 1); else if (room > 0.8 && me.line > 1.8) ai.reef = 0;
  return ai.reef || 0;
}

export const newAI = () => ({ think: 0, side: 1, wantBoard: false, fireDelay: 2, grapple: 0 });

// The nearest heading to `desired` that clears every circle by `margin`, looking `reach` ahead. She keeps to
// the side she chose for a few seconds (memory under `key`), so she does not dither at a headland.
function steerClear(ai, key, me, desired, pieces, margin, reach, dt) {
  const cut = [];
  for (const p of pieces) {
    const ix = p.x - me.pos.x, iz = p.z - me.pos.z, id = Math.hypot(ix, iz), c = Math.asin(clamp((p.r + margin) / Math.max(id, p.r + margin + 0.01), 0, 1));
    if (id - p.r > reach) continue;
    const rel = wrap(Math.atan2(ix, iz) - desired);
    cut.push([rel - c, rel + c]);
  }
  const side = key + 'Side', T = key + 'T';
  if (cut.length) {
    const free = (a) => !cut.some((q) => a > q[0] && a < q[1]);
    if (!free(0)) {
      let l = 0, r = 0;
      for (let g = 0; g < 40 && !free(l); g++) l = Math.max(...cut.filter((q) => l > q[0] - 1e-6 && l < q[1]).map((q) => q[1])) + 1e-4;
      for (let g = 0; g < 40 && !free(r); g++) r = Math.min(...cut.filter((q) => r > q[0] && r < q[1] + 1e-6).map((q) => q[0])) - 1e-4;
      const pick = ai[side] && ai[T] > 0 ? ai[side] : Math.abs(l) < Math.abs(r) ? 1 : -1;
      ai[side] = pick; ai[T] = 3;
      desired += pick > 0 ? Math.min(l + 0.12, Math.PI) : Math.max(r - 0.12, -Math.PI);
    }
  }
  ai[T] = (ai[T] || 0) - dt;
  return desired;
}
