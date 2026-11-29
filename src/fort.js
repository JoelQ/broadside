import { Ship } from './ship.js';

// A shore battery or sea fort: the rules. (Its model is fortview.js.)
// A fort is not a ship that cannot move. It has guns mounted on carriages behind embrasures and a garrison to serve
// them; it has no rig and nothing to sink. So it is fought differently:
// - What silences it is its guns. Every solid hit batters the gun nearest where it lands (its carriage, its
//   embrasure, the parapet in front of it), and a gun battered enough is dismounted. It fires only the guns still
//   mounted, so each one you knock out takes a ball out of its every volley. Masonry turns most of a ball aside:
//   light shot does little, heavy shot a lot.
// - Its gunners stand behind a parapet, so grapeshot finds few of them. Chain shot has nothing to cut.
// - Stone does not burn: heated shot only fires its stores and gun carriages, but that empties its guns while the
//   garrison fights the fire, and a fire is what reaches a magazine.
// It is silenced when its last gun is dismounted or its garrison is too thin to serve the guns.
// In a fort's spec (fleet.js FORTS) `crew` is its garrison, `bow` its one battery and `gun` how much battering
// each of its guns takes before it is dismounted.
export const FORT = {
  // how much of the damage a ball would do a ship's side reaches a gun behind masonry, by weight of ball
  stone: { light: 0.63, medium: 0.7, heavy: 0.75 },
  grape: 0.4, // share of the men grape would kill on an open deck that it finds behind a parapet
  ignite: 1, // share of heated shot that finds something to burn, against a ship's
  silent: 0.2, // a garrison below this share of its strength cannot serve the guns
};

export class Fort extends Ship {
  constructor(spec) {
    super(spec, false);
    this.isFort = true;
    this.sails = this.sailsMax = 0; this.sailLevel = 0; this.speed = 0;
    this.gunsMax = this.muzzles.bow.length;
    this.gunHpMax = spec.gun || 30;
    this.gunHp = new Array(this.gunsMax).fill(this.gunHpMax); // how much more battering each gun takes; 0 is dismounted
  }
  get sailR() { return 0; } // no rig to shoot at
  get rigCover() { return 0; }
  get down() { return this.gunHp.map((h) => h <= 0); } // which guns are off their carriages
  get guns() { return this.gunHp.reduce((n, h) => n + (h > 0 ? 1 : 0), 0); } // guns still mounted
  get gunsR() { return this.gunsMax ? this.gunHp.reduce((a, h) => a + Math.max(0, h), 0) / (this.gunsMax * this.gunHpMax) : 0; } // the whole battery's state, for its bar
  // the muzzles of the guns still mounted, by index
  mounted() { const out = []; for (let i = 0; i < this.gunsMax; i++) if (this.gunHp[i] > 0) out.push(i); return out; }
  // a ball lands at world point p and does dmg: it batters the mounted gun nearest it. Returns true if that dismounts it
  batter(p, dmg, tmp) {
    let best = -1, bd = 1e9;
    for (const i of this.mounted()) { const m = this.toWorld(this.muzzles.bow[i], tmp), d = (m.x - p.x) ** 2 + (m.z - p.z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return false;
    this.gunHp[best] -= dmg;
    if (this.gunHp[best] <= 0) { this.gunHp[best] = 0; return true; }
    return false;
  }
  // begin a fight with only this share of its guns mounted, the dismounted ones spread along the battery
  startWith(share) {
    const n = this.gunsMax, k = n - Math.round(n * share);
    for (let j = 0; j < k; j++) this.gunHp[Math.floor(((j + 0.5) * n) / k)] = 0;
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
