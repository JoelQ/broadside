import { wrap, clamp } from './util.js';
import { Vec3 } from './vec.js';
import { gunsOf } from './hull.js';

export { wrap, clamp };

// Speed fraction by angle off dead-downwind (deg).
// Close-hauled (about 115 to 145 degrees) is slow but workable; the wedge nearer the wind still stops her.
const POLAR = [[0, 0.76], [45, 1], [90, 0.9], [115, 0.74], [130, 0.55], [145, 0.22], [160, 0.06], [180, 0.02]];
// How a hull carries way and answers her helm. Each is one dial, so the feel can be tuned a piece at a time.
export const HANDLING = {
  gather: 0.42, // how quickly she gathers way toward what her sails give (per second, before mass)
  shed: 0.3, // how quickly she loses way when her sails give less: low numbers carry way through a tack
  helmAt: 0.3, // the share of her top speed at which she answers her helm fully
  helmFloor: 0.28, // how much helm she keeps with no way on, for a brig in a breeze (she can back a sail to pay off);
  // lighter hulls keep more, heavier less, and in a calm none: there the spring is the only way round
  drag: 0.06, // way lost per second with the helm hard over, for a brig; heavier hulls lose more
  spring: 0.2, // how fast the spring hauls her round at anchor (not while the anchor is coming up)
  rudder: 1.22, // how fast any hull turns at full way, times her own turn
  lightAir: [0.4, 0.4], // speed in light airs goes as strength ** (a + b * mass): heavy hulls need a breeze to move
  leeway: 1.6, // yd/s she slides to leeward broadside-on with no way on, for a brig in a breeze; way on and a deep keel cut it
  bare: 0.3, // a ship under bare poles still makes this share of her speed: masts, yards and rags still catch the wind
  // Shot takes a share of what is left: every kill or tear is scaled by the share of crew or canvas still there, to
  // this power. A full deck or a full suit of sail is easy to hit; a thinned crew and rags are hard. No floor: what
  // limits grape and chain is the rounds aboard and the time spent under the other ship's guns.
  cover: 1,
  backing: 1, // yd/s she is pushed straight downwind when head to wind with no way on (in irons, her sails aback)
  pivot: 0.8, // share of her full-way turn an oared ship keeps with no way on: one bank pulls, the other backs water
};
// Oars: an oared ship never sets sail. Her speed is her oarsmen's, and they tire. `oar` is the stroke she is set to
// (-1 back water, 0 hold water: she can still turn on the spot, 1 row ahead); while `sprint` is held she sprints
// whichever way she is rowing. Stamina is 0..1: sprinting spends it, anything else gets it back at one steady rate.
export const OARS = {
  stroke: [0.25, 0, 0.55], // share of her oar speed, for back water, hold, row ahead
  sprint: 1 / 0.55, // a sprint multiplies the stroke: ahead to her full oar speed, astern to 45% of it
  // a hull may sprint harder (`sprint` in fleet.js multiplies this) or tire slower (`drain` multiplies OARS.drain)
  surge: 1.6, // how quickly oars gather way (per second, before mass): a stroke bites at once, unlike canvas
  drain: 0.065, // stamina spent per second sprinting (about 15 s from fresh)
  refill: 0.03, // stamina back per second doing anything else (about 33 s from empty to full)
  spent: 0.3, // spent at 0, they stop dead until they are back to this (about 10 s)
  aim: [1, 0.9, 1], // her guns' spread for each stroke: steadiest holding water (a sailing ship's comes from her heel: RIG)
  sprintAim: 1.3, // and wilder at a sprint
  heavy: 0.8, // a hard wind cuts the stroke: by this much for each step of strength above a working breeze, down to half
};
// Pressure: the wind on her canvas, strength (gusts included) times the sail she has set. It drives her, and it loads
// her rig: her load is pressure over what the rig bears (lighter rigs bear less, a shot-up rig less again), so it
// rises and falls with every gust. Her rig breaks at a load well above 1, its break line; every second spent over 1
// fatigues it and brings that line down, and time under 1 lets it climb back. When her load touches the line a mast
// goes over the side: catastrophe (see Ship.dismast).
// Pressure also heels her: the part of it that pushes sideways (most on a reach, least running before it), less the
// more she weighs. Heel is what throws her guns off.
export const RIG = {
  bears: 1.05, // pressure a brig's rig bears without fatigue: full sail in a working breeze, just. A gust is too much
  massPow: 0.15, // bigger, heavier rigs bear a little more: times mass to this
  shot: 0.4, // a rig shot to rags bears this share less
  fresh: 2.1, // a sound rig breaks at this load: a hard squall on full sail in a hard blow, and nothing less
  fatigue: 0.03, // the break line comes down this much per second for each unit of load over 1
  mend: 0.05, // and climbs back this much per second for each unit of load under 1
  wreck: 6, // seconds the wreck of a mast drags alongside before it is cut away: she slews to it and all but stops
  wreckKill: 0.06, // share of her crew lost under the falling rig (and a few more)
  heelSide: 0.4, // share of pressure that heels her running dead before the wind; all of it on the beam
  aim: [0.4, 0.85], // her guns' spread is 0.8 up to this much heel, then grows this much per unit of heel more
};
export const rigBears = (s) => RIG.bears * s.mass ** RIG.massPow * (1 - RIG.shot * (1 - s.sailR));
export const STROKES = ['Back water', 'Holding water', 'Rowing']; // names of the strokes, -1 to 1
export const helmFloor = (mass) => clamp(HANDLING.helmFloor / mass ** 1.5, 0.06, 0.4);
// Sail settings: more canvas is faster, a bigger target for chain, and more pressure on her rig (RIG): it heels her,
// so her guns are wilder, and strains the rig. How much depends on the wind: in light airs full sail costs nothing.
// She turns tighter with less only because she is going slower. Canvas also drives her round when she has no way on,
// so a ship with her sails shot away, or furled, answers her helm worse when she is slow.
export const SAILS = [
  { name: 'Furled', spd: 0, dmg: 0.3 },
  { name: 'Reefed', spd: 0.4, dmg: 0.5 },
  { name: 'Battle sails', spd: 0.7, dmg: 0.75 },
  { name: 'Full sail', spd: 1, dmg: 1.15 },
];
// how much her canvas is pulling, 1 for whole battle sails: furled 0, chain-shot rags about half
export const drive = (s) => Math.min(1.2, SAILS[s.sailLevel].spd / 0.7) * (HANDLING.bare + (1 - HANDLING.bare) * s.sailR);
// wind strength as a hull feels it: light airs move a light hull, barely stir a heavy one; a gale adds a little
export const windFor = (str, mass) => (str <= 1 ? Math.max(0, str) ** (HANDLING.lightAir[0] + HANDLING.lightAir[1] * mass) : 1 + (str - 1) * 0.3);
export const TOP = SAILS.length - 1;
// `point` (radians) is how much closer to the wind a rig can sail than a square-rigger.
export function polar(a, point = 0) {
  let d = (Math.abs(a) * 180) / Math.PI;
  d -= ((point * 180) / Math.PI) * clamp((d - 60) / 60, 0, 1);
  for (let i = 1; i < POLAR.length; i++) {
    if (d <= POLAR[i][0]) {
      const [a0, v0] = POLAR[i - 1], [a1, v1] = POLAR[i];
      return v0 + ((v1 - v0) * (d - a0)) / (a1 - a0);
    }
  }
  return 0.05;
}
export function pointOfSail(a, point = 0) {
  const d = (Math.abs(a) * 180) / Math.PI - (point * 180) / Math.PI;
  if (d > 148) return 'In irons';
  if (d > 118) return 'Close-hauled';
  if (d > 75) return 'Beam reach';
  if (d > 25) return 'Broad reach';
  return 'Running';
}

export const AMMO = {
  round: { name: 'Round', long: 'Round shot', range: 250, speed: 128, hull: 6.2, sail: 0.6, crew: 0.3, reload: 1, tip: 'Smashes hulls at long range' },
  chain: { name: 'Chain', long: 'Chain shot', range: 175, speed: 108, hull: 1, sail: 4.5, crew: 0.1, reload: 1, tip: 'Shreds sails; rags are harder to hit than full canvas. Grapples only hold a ship that has been slowed' },
  grape: { name: 'Grape', long: 'Grapeshot', range: 100, speed: 98, hull: 0.6, sail: 0.5, crew: 0, kills: [2, 4], reload: 0.9, tip: 'Kills the crew on deck. The fewer are left, the harder they are to hit' },
  fire: { name: 'Heated', long: 'Heated shot', range: 185, speed: 112, hull: 4.2, sail: 2, crew: 0.2, ignite: 0.4, reload: 1.3, tip: 'Starts fires. The bigger the ship the more there is to burn, and she loads at half speed while it lasts' },
};
export const AMMO_KEYS = ['round', 'chain', 'grape', 'fire'];
// Gun weight. Heavier guns reach further and hit harder, and take longer to load.
export const CAL = [
  { name: 'light', pdr: '6-pdr', range: 0.8, dmg: 0.7, reload: 0.72 },
  { name: 'medium', pdr: '12-pdr', range: 1, dmg: 1, reload: 1 },
  { name: 'heavy', pdr: '24-pdr', range: 1.22, dmg: 1.45, reload: 1.4 },
];
// Mass, relative to a brig. Heavy ships gather way, lose way and answer the helm slowly.
export const massOf = (spec) => clamp(Math.sqrt((spec.L * spec.B) / 240) * 0.95 + 0.05, 0.6, 2.3);
export const noGoHalf = (spec) => Math.max(0.2, 0.6 - (spec.point || 0)); // half-width of the no-sail wedge
// Shot takes a share of what is left: see HANDLING.cover. A ship under bare poles: see HANDLING.bare.

// ---------- ship simulation ----------
export class Ship {
  constructor(spec, isPlayer) {
    this.spec = spec; this.isPlayer = isPlayer;
    const guns = gunsOf(spec);
    this.muzzles = guns.muzzles; this.mastH = guns.mastH; // where her guns are, and how tall her rig: see hull.js
    this.pos = new Vec3(); this.y = 0; this.heading = 0; this.speed = 0; this.rudder = 0;
    this.input = { turn: 0 };
    // an oared ship never sets sail: whatever asks for canvas, she keeps it furled
    if (spec.oars) Object.defineProperty(this, 'sailLevel', { get: () => 0, set: () => {}, enumerable: true });
    this.sailLevel = TOP;
    this.hullMax = this.hull = spec.hull; this.sailsMax = this.sails = spec.sails; this.crewMax = this.crew = spec.crew;
    // batteries: a broadside on each beam, and on a galley or a fort a battery that fires ahead
    const cal0 = CAL[spec.cal ?? 1];
    this.bat = {};
    if (spec.guns > 0) { this.bat.port = { cal: cal0, arc: spec.arc || 0.5, dir: Math.PI / 2 }; this.bat.stbd = { cal: cal0, arc: spec.arc || 0.5, dir: -Math.PI / 2 }; }
    if (spec.bow) this.bat.bow = { cal: CAL[spec.bow.cal ?? spec.cal ?? 1], arc: spec.bow.arc || 0.24, dir: 0 };
    if (spec.stern) this.bat.stern = { cal: CAL[spec.stern.cal ?? spec.cal ?? 1], arc: spec.stern.arc || 0.24, dir: Math.PI };
    this.sides = Object.keys(this.bat);
    this.main = this.bat[spec.bow && (spec.bow.main || !spec.guns) ? 'bow' : this.sides[0]];
    this.reload = {}; this.reloadMax = {};
    for (const k of this.sides) { this.reload[k] = 0; this.reloadMax[k] = 1; }
    this.side = isPlayer ? 0 : 1; this.ai = null; this.grapple = 0; this.out = null;
    this.str = 1; this.pressure = 0; this.heel = 0; this.load = 0; this.line = RIG.fresh; this.carried = 0; this.wreckT = 0; // see RIG
    this.oar = spec.oars ? 1 : 0; this.sprint = false; this.stamina = 1; this.anchored = !!spec.anchored; this.aground = 0; this.offT = 0; this.weighT = 0;
    this.ammo = 'round';
    this.stock = { chain: 0, grape: 0, fire: 0, ...(spec.stock || {}) };
    this.fire = 0; this.fireT = 0;
    this.cal = this.main.cal; this.arc = this.main.arc; this.mass = massOf(spec); this.yaw = 0;
    this.dmgMult = spec.dmg || 1; this.disp = spec.disp || 0.022; this.reloadMult = 1; this.melee = spec.melee || 1;
    this.sinking = 0; this.dead = false; this.struck = false;
    this.ramCd = 0; this.fxT = 0;
    this.target = null;
  }
  get fwdX() { return Math.sin(this.heading); }
  get fwdZ() { return Math.cos(this.heading); }
  get hullR() { return clamp(this.hull / this.hullMax, 0, 1); }
  get sailR() { return clamp(this.sails / this.sailsMax, 0, 1); }
  get crewR() { return clamp(this.crew / this.crewMax, 0, 1); }
  get exposed() { return this.crew * this.cover; } // how many men a broadside is likely to find on deck
  get cover() { return this.crewR ** HANDLING.cover; } // share of a full crew's losses a hit inflicts now
  get rigCover() { return this.sailR ** HANDLING.cover; } // share of a full suit's tearing a hit does now
  get active() { return !this.out && this.sinking <= 0 && !this.struck; } // still in the fight
  range(ammo = this.ammo, side) { return AMMO[ammo].range * (this.bat[side] || this.main).cal.range * (this.spec.reach || 1); }
  dmgOf(side) { return this.dmgMult * (this.bat[side] || this.main).cal.dmg; }
  normal(side) { return this.heading + this.bat[side].dir; }
  reloadTime(ammo = this.ammo, side) {
    return (this.spec.reload * (this.bat[side] || this.main).cal.reload * AMMO[ammo].reload * this.reloadMult) / (0.45 + 0.55 * this.crewR);
  }
  startReload(side, frac = 1) { this.reload[side] = this.reloadMax[side] = this.reloadTime(this.ammo, side) * frac; }
  setAmmo(a) {
    if (a === this.ammo) return false;
    if (a !== 'round' && this.stock[a] <= 0) return false;
    this.ammo = a;
    if (!this.quickShot) for (const s of this.sides) if (this.reload[s] <= 0) this.startReload(s, 0.6); // a good gunner draws the charge without losing the load
    return true;
  }
  // Speed under oars (see OARS), negative backing water. It owes nothing to the wind; only a gale troubles it.
  oarSpeed(world) {
    const k = this.oar;
    if (!this.spec.oars || !k || this.spent) return 0;
    const fresh = this.sprinting ? OARS.sprint * (this.spec.sprint || 1) * (0.75 + 0.25 * clamp(this.stamina / 0.4, 0, 1)) : 1; // a tiring crew pulls a slower sprint
    return this.spec.oars * OARS.stroke[k + 1] * Math.sign(k) * fresh * (0.3 + 0.7 * this.crewR) * clamp(1 - OARS.heavy * ((world.wind.base ?? world.wind.str ?? 1) - 1), 0.5, 1);
  }
  get stroke() { return this.spent ? 0 : this.oar; } // the stroke she is pulling: see OARS
  get sprinting() { return this.sprint && !this.spent && this.oar !== 0; } // sprinting ahead or astern
  get manned() { return !!this.spec.oars && !this.spent; } // her oars are in the water and answering
  toWorld(local, out = new Vec3()) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.pos.x + local.x * c + local.z * s, this.y + local.y, this.pos.z - local.x * s + local.z * c);
  }
  toLocal(p, out = new Vec3()) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading), dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    return out.set(dx * c - dz * s, p.y - this.y, dx * s + dz * c);
  }
  maxSpeedNow(world) {
    const off = wrap(this.heading - world.wind.dir);
    const str = this.str, windF = windFor(str, this.mass);
    const v = this.spec.speed * SAILS[this.sailLevel].spd * polar(off, this.spec.point) * (HANDLING.bare + (1 - HANDLING.bare) * this.sailR) * (this.hullR < 0.3 ? 0.82 : 1) * windF;
    if (this.spec.oars) return this.oarSpeed(world);
    return this.sailLevel > 0 ? Math.max(v, (this.spec.sweeps || 0) * this.crewR) : v; // sweeps: oars give a floor under the wind
  }

  update(dt, world, frozen) {
    const sp = this.spec;
    if (this.sinking > 0) {
      this.sinking += dt; this.speed *= Math.max(0, 1 - dt);
    } else if (sp.fixed) {
      if (!frozen) for (const s of this.sides) if (this.reload[s] > 0) this.reload[s] = Math.max(0, this.reload[s] - dt * (this.fire > 0 ? 0.5 : 1));
    } else if (!frozen) {
      const held = this.anchored || this.aground > 0;
      if (!sp.oars && this.sailLevel > this.sailCap) this.sailLevel = this.sailCap;
      this.leeSign = Math.sign(Math.sin(wrap(world.wind.dir - this.heading))) || 1;
      this.feel(world);
      const oars = this.oarSpeed(world), tgt = this.struck || held ? 0 : this.maxSpeedNow(world) * (this.wreckT > 0 ? 0.15 : 1); // a wreck alongside is a sea anchor
      const m = this.mass, rowing = !!oars;
      this.speed += (tgt - this.speed) * Math.min(1, (dt * (held ? 2.2 : rowing && Math.abs(tgt) > Math.abs(this.speed) ? OARS.surge : tgt > this.speed ? HANDLING.gather : HANDLING.shed)) / m ** 0.8);
      this.rudder += clamp(this.input.turn - this.rudder, -dt * 2.2, dt * 2.2);
      const str = this.str;
      const floor = helmFloor(m) * clamp(str, 0, 1) * drive(this), way = floor + (1 - floor) * clamp(this.speed / (HANDLING.helmAt * sp.speed), 0, 1);
      // the hull swings toward the rate the rudder asks for; a heavy hull takes longer to start and to stop swinging.
      // At anchor she is hauled round on a spring, slowly but whatever the wind; aground she does not answer at all.
      const rate = this.aground > 0 ? 0 : this.anchored ? (this.weighT > 0 ? 0 : (this.rudder * HANDLING.spring * (0.35 + 0.65 * this.crewR)) / this.mass ** 0.7) : this.rudder * sp.turn * Math.max(way, this.manned ? HANDLING.pivot : 0) * HANDLING.rudder;
      this.yaw += (rate - this.yaw) * Math.min(1, dt / (0.35 * m));
      this.heading = wrap(this.heading + this.yaw * dt);
      if (this.wreckT > 0) { this.wreckT -= dt; if (!held) this.heading = wrap(this.heading + this.wreckSide * 0.28 * dt); } // she slews round to the wreck
      this.speed *= 1 - Math.abs(this.rudder) * HANDLING.drag * m * dt;
      if (this.aground > 0) this.aground = Math.max(0, this.aground - dt);
      this.offT -= dt;
      if (this.weighT > 0 && (this.weighT -= dt) <= 0) this.anchored = false;
      if (sp.oars) {
        // sprinting spends the oarsmen; anything else gets their breath back. Spent, they stop until they have it
        const sprinting = !held && this.sprinting;
        this.stamina = clamp(this.stamina + dt * (sprinting ? -OARS.drain * (sp.drain || 1) : OARS.refill), 0, 1);
        if (!this.spent && this.stamina <= 0 && sprinting) this.spent = true;
        else if (this.spent && this.stamina >= OARS.spent) this.spent = false;
      }
      if (!sp.oars) this.strainRig(dt);
      // leeway: the wind pushes her to leeward, hardest close-hauled (her canvas pulls more sideways than ahead) and
      // when she is slow (her keel has no grip without way on); head to wind with her sails aback it pushes her astern.
      // High sides and tall rigs catch more wind; a deep keel holds her. It grows with the wind as her speed does, so
      // her leeway angle is the same in light airs, a breeze or a gale.
      if (!held && str > 0) {
        const wf = windFor(str, m), off = wrap(this.heading - world.wind.dir), ref = 0.35 * sp.speed * Math.max(wf * SAILS[this.sailLevel].spd, 0.1), slow = 1 / (1 + this.speed / ref), wd = sp.windage ?? 1;
        const side = HANDLING.leeway * wf * (wd / (sp.grip ?? 1)) * Math.abs(Math.sin(off)) * (1 - Math.cos(off)) * slow * (0.5 + 0.5 * drive(this));
        const back = HANDLING.backing * wf * wd * ((1 - Math.cos(off)) / 2) ** 2 * clamp(1 - this.speed / ref, 0, 1) * (0.4 + 0.6 * drive(this));
        const lx = Math.sin(world.wind.dir), lz = Math.cos(world.wind.dir), px = this.fwdZ, pz = -this.fwdX, sgn = Math.sign(px * lx + pz * lz) || 1;
        this.drift = [px * sgn * side + lx * back, pz * sgn * side + lz * back];
        this.pos.x += this.drift[0] * dt; this.pos.z += this.drift[1] * dt;
      } else this.drift = null;
      if (!held && world.currentAt) { const c = world.currentAt(this.pos.x, this.pos.z); this.pos.x += c[0] * dt; this.pos.z += c[1] * dt; }
      // while a ship burns her gun crews are fighting the fire: she loads at half speed
      for (const s of this.sides) if (this.reload[s] > 0) this.reload[s] = Math.max(0, this.reload[s] - dt * (this.fire > 0 ? 0.5 : 1));
    } else {
      this.speed *= Math.max(0, 1 - dt * 2);
    }
    this.pos.x += this.fwdX * this.speed * dt; this.pos.z += this.fwdZ * this.speed * dt;
    this.ramCd -= dt;
    this.float(world);
  }

  // the wind as she feels it here (gusts included), the pressure on her canvas and the heel it gives her: see RIG
  feel(world) {
    this.str = world.strAt ? world.strAt(this.pos.x, this.pos.z) : world.wind.str ?? 1;
    if (this.spec.oars || this.spec.fixed) { this.pressure = this.heel = 0; return; }
    this.pressure = this.str * SAILS[this.sailLevel].spd * (HANDLING.bare + (1 - HANDLING.bare) * this.sailR);
    const side = RIG.heelSide + (1 - RIG.heelSide) * Math.abs(Math.sin(wrap(this.heading - world.wind.dir)));
    this.heel = (this.pressure * side) / Math.sqrt(this.mass);
  }
  // how much her heel throws her guns off (1 for a brig under battle sails on a reach in a working breeze, about)
  get heelAim() { return 0.8 + RIG.aim[1] * Math.max(0, this.heel - RIG.aim[0]); }
  // how near her rig is to breaking, 0 (easy, at or under what it bears) to 1 (her load is at the break line)
  get strain() { return this.load <= 1 ? 0 : clamp((this.load - 1) / Math.max(0.01, this.line - 1), 0, 1); }
  // the highest sail she can still set: each mast lost takes the top setting, a one-masted ship's two (never below
  // reefed: the people rig something on the stump)
  get sailCap() { return Math.max(1, TOP - this.carried * ((this.spec.masts || 1) === 1 ? 2 : 1)); }
  // load against the break line (RIG); `carriedT` tells the game a mast went, for the news
  strainRig(dt) {
    if (this.struck || this.sinking > 0) return;
    this.load = this.pressure / rigBears(this);
    this.line = clamp(this.line + dt * (this.load > 1 ? -RIG.fatigue * (this.load - 1) : RIG.mend * (1 - this.load)), 1, RIG.fresh);
    if (this.load >= this.line) this.dismast();
  }
  // a mast goes over the side: its share of her canvas with it, her top sail setting for good, men under the wreck,
  // and the wreck itself dragging alongside to leeward until her people cut it away (`wreckT`, `wreckSide`)
  dismast() {
    const masts = Math.max(1, this.spec.masts || 1);
    this.sails = Math.max(0, this.sails - this.sailsMax / masts);
    this.carried++; this.carriedT = 1; this.line = RIG.fresh;
    this.crew = Math.max(1, this.crew - Math.round(this.crew * RIG.wreckKill + 2));
    this.wreckT = RIG.wreck; this.wreckSide = this.lee;
    this.sailLevel = Math.min(this.sailLevel, this.sailCap);
  }
  get lee() { return this.leeSign || 1; } // which side is to leeward: 1 port (heading + PI/2), -1 starboard
  // how high she rides on the waves (and how low, sinking): shot meets her hull where it is
  float(world) {
    if (this.spec.fixed) { this.y = 0; return; }
    const L = this.spec.L, fx = this.fwdX, fz = this.fwdZ;
    const hb = world.height(this.pos.x + fx * L * 0.35, this.pos.z + fz * L * 0.35);
    const hs = world.height(this.pos.x - fx * L * 0.35, this.pos.z - fz * L * 0.35);
    let y = (hb + hs) * 0.5 * 0.85;
    if (this.aground > 0) y += 0.4;
    if (this.sinking > 0) { const k = this.sinking; y -= k * k * 0.22; }
    this.y = y;
  }
}
