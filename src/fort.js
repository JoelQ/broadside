import { Ship } from './ship.js';

// A shore battery or sea fort: the rules. (Its model is fortview.js.)
// A fort is not a ship that cannot move. It has guns mounted on carriages behind embrasures and a garrison to serve
// them; it has no rig and nothing to sink. So it is fought differently:
// - What silences it is its guns: every solid hit has a chance to dismount one (smash the carriage, choke the
//   embrasure), and it fires only the guns still mounted. Masonry turns most balls aside, so light shot rarely
//   dismounts a gun and heavy shot often does.
// - Its gunners stand behind a parapet, so grapeshot finds few of them. Chain shot has nothing to cut.
// - Stone does not burn: heated shot only fires its stores and gun carriages, but that empties its guns while the
//   garrison fights the fire, and a fire is what reaches a magazine.
// It is silenced when its last gun is dismounted or its garrison is too thin to serve the guns.
// In a fort's spec (fleet.js FORTS) `crew` is its garrison and `bow` its one battery.
export const FORT = {
  // chance that a solid hit from a ball of each weight dismounts a gun, for a fort with guard 1
  dismount: { light: 0.03, medium: 0.08, heavy: 0.13 },
  grape: 0.4, // share of the men grape would kill on an open deck that it finds behind a parapet
  ignite: 0.5, // share of heated shot that finds something to burn
  silent: 0.2, // a garrison below this share of its strength cannot serve the guns
};

export class Fort extends Ship {
  constructor(spec) {
    super(spec, false);
    this.isFort = true;
    this.sails = this.sailsMax = 0; this.sailLevel = 0; this.speed = 0;
    this.gunsMax = this.muzzles.bow.length;
    this.down = new Array(this.gunsMax).fill(false); // which guns are off their carriages
  }
  get sailR() { return 0; } // no rig to shoot at
  get rigCover() { return 0; }
  get guns() { return this.down.reduce((n, d) => n + (d ? 0 : 1), 0); } // guns still mounted
  get gunsR() { return this.gunsMax ? this.guns / this.gunsMax : 0; }
  // the muzzles of the guns still mounted, by index
  mounted() { const out = []; for (let i = 0; i < this.gunsMax; i++) if (!this.down[i]) out.push(i); return out; }
  // the chance one solid hit dismounts a gun: heavier balls make it likelier
  dismountChance(calName) { return FORT.dismount[calName] * (this.spec.guard ?? 1); }
  // dismount one of the guns still mounted (r: a number from the seeded source picks which); returns its index
  dismount(r) {
    const up = this.mounted();
    if (!up.length) return -1;
    const i = up[Math.min(up.length - 1, Math.floor(r * up.length))];
    this.down[i] = true;
    return i;
  }
  // begin a fight with only this share of its guns mounted, the dismounted ones spread along the battery
  startWith(share) {
    const n = this.gunsMax, k = n - Math.round(n * share);
    for (let j = 0; j < k; j++) this.down[Math.floor(((j + 0.5) * n) / k)] = true;
  }
  // loads, at half speed while a fire burns
  update(dt, world, frozen) {
    this.y = 0;
    if (frozen || this.sinking > 0 || this.out) return;
    for (const s of this.sides) if (this.reload[s] > 0) this.reload[s] = Math.max(0, this.reload[s] - dt * (this.fire > 0 ? 0.5 : 1));
  }
  float() { this.y = 0; }
  // why it has fallen silent, or null while it can still fight
  silencedBy() {
    if (this.guns === 0) return 'dismounted';
    if (this.crew < this.crewMax * FORT.silent) return 'garrison';
    return null;
  }
}
