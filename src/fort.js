import { Ship } from './ship.js';

// A shore battery or sea fort: the rules. (Its model is fortview.js.)
// A fort is not a ship that cannot move. It has walls, not a hull; a garrison, not a crew; and guns that are
// mounted on carriages behind embrasures, not a rig. So it is fought differently:
// - Its masonry shrugs off light shot and takes a long battering from heavy (game.js, hullHit).
// - What silences it is its guns: every hit has a chance to dismount one (smash the carriage, choke the embrasure),
//   and a battery with no gun mounted is silent. Hits that knock the parapet about expose the guns behind it.
// - Its gunners stand behind a parapet, so grapeshot finds few of them. Chain shot has nothing to cut.
// - Stone does not burn: heated shot only fires its stores and gun carriages, which costs it no walls, but empties
//   its guns while the garrison fights the fire, and a fire is what reaches a magazine.
// - Its garrison remounts a dismounted gun on a spare carriage given time, so a battery left alone comes back.
// It is silenced when its last gun is dismounted, its walls are breached, or its garrison is too thin to serve the guns.
// In a fort's spec (fleet.js FORTS) `hull` is its walls, `crew` its garrison and `bow` its one battery.
export const FORT = {
  // chance that a hit from a ball of each weight dismounts a gun, for a fort with whole walls and guard 1
  dismount: { light: 0.025, medium: 0.06, heavy: 0.1 },
  breach: 1, // how much more often guns are dismounted with the walls knocked down (0 none, 1 twice as often at no walls)
  // masonry against each weight of ball, times the damage it would do a ship's side
  stone: { light: 0.35, medium: 0.7, heavy: 1.1 },
  grape: 0.4, // share of the men grape would kill on an open deck that it finds behind a parapet
  ignite: 0.5, // share of heated shot that finds something to burn
  remount: 45, // seconds for the garrison to remount one gun, with at least half of it left and no fire
  silent: 0.2, // a garrison below this share of its strength cannot serve the guns
};

export class Fort extends Ship {
  constructor(spec) {
    super(spec, false);
    this.isFort = true;
    this.sails = this.sailsMax = 0; this.sailLevel = 0; this.speed = 0;
    this.gunsMax = this.muzzles.bow.length;
    this.down = new Array(this.gunsMax).fill(false); // which guns are off their carriages
    this.remountT = 0;
  }
  get sailR() { return 0; } // no rig to shoot at
  get rigCover() { return 0; }
  get walls() { return this.hull; }
  get guns() { return this.down.reduce((n, d) => n + (d ? 0 : 1), 0); } // guns still mounted
  get gunsR() { return this.gunsMax ? this.guns / this.gunsMax : 0; }
  // the muzzles of the guns still mounted, by index
  mounted() { const out = []; for (let i = 0; i < this.gunsMax; i++) if (!this.down[i]) out.push(i); return out; }
  // the chance one hit dismounts a gun: heavier balls, and walls already knocked about, make it likelier
  dismountChance(calName) {
    return FORT.dismount[calName] * (this.spec.guard ?? 1) * (1 + FORT.breach * (1 - this.hullR));
  }
  // dismount one of the guns still mounted (r: a number from the seeded source picks which); returns its index
  dismount(r) {
    const up = this.mounted();
    if (!up.length) return -1;
    const i = up[Math.min(up.length - 1, Math.floor(r * up.length))];
    this.down[i] = true; this.remountT = FORT.remount;
    return i;
  }
  // begin a fight with only this share of its guns mounted, the dismounted ones spread along the battery
  startWith(share) {
    const n = this.gunsMax, k = n - Math.round(n * share);
    for (let j = 0; j < k; j++) this.down[Math.floor(((j + 0.5) * n) / k)] = true;
  }
  // loads (at half speed while a fire burns), and the garrison works a dismounted gun back onto a carriage
  update(dt, world, frozen) {
    this.y = 0;
    if (frozen || this.sinking > 0 || this.out) return;
    for (const s of this.sides) if (this.reload[s] > 0) this.reload[s] = Math.max(0, this.reload[s] - dt * (this.fire > 0 ? 0.5 : 1));
    if (this.guns < this.gunsMax && this.guns > 0 && this.crewR >= 0.5 && this.fire <= 0 && (this.remountT -= dt) <= 0) {
      this.down[this.down.indexOf(true)] = false; this.remountT = FORT.remount; this.remounted = true;
    }
  }
  float() { this.y = 0; }
  // why it has fallen silent, or null while it can still fight
  silencedBy() {
    if (this.hull <= 0) return 'breached';
    if (this.guns === 0) return 'dismounted';
    if (this.crew < this.crewMax * FORT.silent) return 'garrison';
    return null;
  }
}
