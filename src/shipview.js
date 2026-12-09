import * as THREE from 'three';
import { wrap, clamp } from './geo.js';
import { buildShipModel } from './model.js';
import { buildFortModel } from './fortview.js';
import { CrewFigures } from './crew.js';
import { SAILS, polar } from './ship.js';

// A ship drawn: her model, her crew on deck, her rig braced to the wind and her flag, following a Ship (ship.js),
// which holds the rules. sync() is called after every tick of the rules.
export class ShipView {
  constructor(ship) {
    this.ship = ship;
    this.model = ship.spec.fixed ? buildFortModel(ship.spec) : buildShipModel(ship.spec);
    this.group = this.model.group;
    this.roll = 0; this.sailTier = 0;
    this.figs = ship.spec.fixed ? null : new CrewFigures(ship, this.model);
    // her masts, for when one goes over the side (Ship.dismast): the one with the most canvas first
    const canvasOn = (g) => { let n = 0; g.traverse((o) => { if (this.model.sails.includes(o)) n++; }); return n; };
    this.mastOrder = ship.spec.fixed ? [] : [...this.model.masts].sort((a, b) => canvasOn(b) - canvasOn(a));
    // the wreck of a mast alongside: a spar and its canvas in the water, until it is cut away
    if (!ship.spec.fixed) {
      const L = ship.spec.L, w = new THREE.Group();
      const wood = new THREE.MeshLambertMaterial({ color: 0x5a4430 }), H = ship.mastH * 0.8;
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, H, 6), wood);
      spar.rotation.x = Math.PI / 2 - 0.1; spar.position.set(0, 0.2, -L * 0.05);
      for (const k of [0.15, -0.2]) { const y = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, ship.spec.B * 1.6, 5), wood); y.rotation.set(0.2, 0, Math.PI / 2 + 0.25); y.position.set(0.5, 0.1, -L * 0.05 + k * H); w.add(y); }
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(ship.spec.B * 1.5, H * 0.5), new THREE.MeshLambertMaterial({ color: 0xd8d0bc, side: THREE.DoubleSide }));
      cloth.rotation.set(-Math.PI / 2 + 0.2, 0, 0.3); cloth.position.set(1.5, 0.05, -L * 0.05);
      w.add(spar, cloth); w.visible = false; this.group.add(w); this.wreck = w;
    }
    this.lost = 0;
    // a fireship's grapnel chains, drawn to the ship she holds while she holds her
    if (ship.spec.fireship) {
      const n = this.model.hooks.length, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
      this.chains = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x15110e }));
      this.chains.visible = false; this.chains.frustumCulled = false; this.group.add(this.chains);
    }
  }
  // a fireship's crew take to the boat once she is fired, and pull away from her upwind, clear of the blaze
  fireshipSync(dt, world) {
    const s = this.ship, boat = this.model.boat;
    if (s.litT != null && !this.boatLoose && boat && this.group.parent) {
      this.group.parent.attach(boat); this.boatLoose = boat; boat.userData.crew.visible = true; this.boatT = 0;
      const up = world.wind.dir + Math.PI, side = Math.sign(Math.sin(up - s.heading)) || 1;
      this.boatDir = s.heading + side * 1.2; // off her quarter, on the windward side
      boat.rotation.set(0, this.boatDir, 0);
    }
    if (this.boatLoose) {
      const b = this.boatLoose, t = (this.boatT += dt), v = t < 1 ? t * 3 : 3;
      b.position.x += Math.sin(this.boatDir) * v * dt; b.position.z += Math.cos(this.boatDir) * v * dt;
      b.position.y = world.height(b.position.x, b.position.z) * 0.85;
      for (const m of b.children[1] ? [b.children[1]] : []) m.rotation.x = Math.sin(t * 3) * 0.04;
      if (t > 45) { b.visible = false; }
    }
    const c = this.chains, o = s.lashed;
    c.visible = !!o;
    if (o) {
      const a = c.geometry.attributes.position, hk = this.model.hooks, side = Math.sign(o.toLocal(s.pos).x || 1);
      const inv = new THREE.Matrix4().copy(this.group.matrixWorld).invert(), w = new THREE.Vector3();
      hk.forEach((h, i) => {
        a.setXYZ(i * 2, h[0], h[1], h[2]);
        const zz = (i / Math.max(1, hk.length - 1) - 0.5) * o.spec.L * 0.6;
        const pw = o.toWorld({ x: -side * 0 + side * o.spec.B * 0.45, y: o.spec.D + 2.5 + (i % 2) * 3, z: zz }, w);
        w.set(pw.x, pw.y, pw.z).applyMatrix4(inv); a.setXYZ(i * 2 + 1, w.x, w.y, w.z);
      });
      a.needsUpdate = true;
    }
  }
  dispose() { if (this.boatLoose && this.boatLoose.parent) this.boatLoose.parent.remove(this.boatLoose); }
  // the falling mast hits the water: gone, and the wreck alongside takes its place
  endFall() {
    const f = this.falling; if (!f) return;
    this.group.add(f.g); f.g.position.set(0, 0, 0); f.g.rotation.set(0, 0, 0); f.g.visible = false;
    this.group.remove(f.piv); this.falling = null; this.splashed = true;
  }
  sync(dt, world) {
    const s = this.ship;
    const g = this.group, L = s.spec.L, fx = s.fwdX, fz = s.fwdZ;
    const hb = world.height(s.pos.x + fx * L * 0.35, s.pos.z + fz * L * 0.35);
    const hs = world.height(s.pos.x - fx * L * 0.35, s.pos.z - fz * L * 0.35);
    const hp = world.height(s.pos.x + fz * 4, s.pos.z - fx * 4), hq = world.height(s.pos.x - fz * 4, s.pos.z + fx * 4);
    const relWind = wrap(world.wind.dir - s.heading);
    const set = SAILS[s.sailLevel].spd;
    // she heels to leeward with the pressure on her canvas (RIG in ship.js), less the more she weighs
    let roll = (hp - hq) / 8 * 0.6 - s.rudder * clamp(s.speed / 12, 0, 1) * 0.07 + Math.sin(relWind) * 0.11 * (s.pressure || 0) / Math.sqrt(s.mass);
    let y = (hb + hs) * 0.5 * 0.85, pitch = -Math.atan2(hb - hs, L * 0.7) * 0.8;
    if (s.aground > 0 && !s.spec.fixed) { roll += 0.13 * (s.spec.seedSign || 1); pitch -= 0.05; y += 0.4; }
    if (s.sinking > 0) {
      const k = s.sinking;
      y -= k * k * 0.22; roll += Math.min(0.6, k * 0.09) * (s.spec.seedSign || 1); pitch += Math.min(0.35, k * 0.04);
    }
    if (s.isFort) {
      g.position.set(s.pos.x, 0, s.pos.z); g.rotation.set(0, s.heading, 0); this.model.flag.visible = !s.struck;
      // blown up: the walls slumped to a broken stump, settling over the first seconds
      const slump = s.out === 'blown' ? 0.45 : 1;
      g.scale.y += (slump - g.scale.y) * Math.min(1, dt * 2.5); g.rotation.z = (1 - g.scale.y) * 0.12;
      // a dismounted gun lies muzzle-down and askew in its embrasure
      this.model.guns.forEach((m, i) => { const d = s.gunHp[i] <= 0 || (s.out === 'silenced' && s.silenced !== 'garrison'); m.rotation.x = d ? 0.45 : 0; m.rotation.z = d ? 0.5 : 0; m.position.y = m.userData.y - (d ? 0.55 : 0); });
      return;
    }
    this.roll += (roll - this.roll) * Math.min(1, dt * 3);
    g.position.set(s.pos.x, s.y, s.pos.z); // the sim works out how she rides (Ship.float)
    // a rig at the edge of what it bears shudders, more the nearer it is to carrying away
    const shake = clamp((s.strain - 0.3) / 0.7, 0, 1) ** 1.5, t = world.time + (s.spec.seedSign || 1) * 3.1;
    const shud = shake * (Math.sin(t * 17) * 0.6 + Math.sin(t * 29) * 0.4);
    g.rotation.set(pitch + shud * 0.012, s.heading, this.roll + shud * 0.03, 'YXZ');
    for (const m of this.model.masts) if (m !== (this.falling && this.falling.g)) m.rotation.z = shud * 0.012; // the masts whip

    // rig: brace yards to the wind, furl by sail level, tatter by damage
    const brace = clamp(Math.sin(relWind) * 0.85, -0.8, 0.8) * (Math.cos(relWind) > -0.5 ? 1 : 0.5);
    for (const yd of this.model.yards) yd.rotation.y += (brace - yd.rotation.y) * Math.min(1, dt * 1.5);
    const swing = clamp(-Math.sin(relWind) * 0.5, -0.45, 0.45) * (0.4 + 0.6 * set);
    for (const bm of this.model.booms) bm.rotation.y += (swing - bm.rotation.y) * Math.min(1, dt * 1.5);
    const fill = 0.35 + 0.65 * polar(wrap(s.heading - world.wind.dir)) + Math.sin(world.time * 3 + s.pos.x) * 0.04;
    const tier = s.sailR > 0.66 ? 0 : s.sailR > 0.3 ? 1 : 2;
    const gone = s.sailR <= 0.02;
    const lee = clamp(Math.sin(relWind) * 5, -1, 1), draw = 0.3 + 0.7 * fill;
    const lv = s.sailLevel, flog = shake * 0.3;
    if ((s.carried || 0) < this.lost) { this.endFall(); for (const g of this.mastOrder) g.visible = true; this.lost = 0; } // a new fight, her rig whole again
    if (this.lost < Math.min(s.carried || 0, this.mastOrder.length)) { // a mast goes: it falls to leeward, pivoting where it is stepped
      this.endFall();
      const g = this.mastOrder[this.lost++], piv = new THREE.Object3D();
      piv.position.fromArray(g.userData.step); this.group.add(piv); piv.attach(g);
      this.falling = { g, piv, t: 0, side: s.wreckSide || 1 };
    }
    if (this.falling) {
      const f = this.falling, u = Math.min(1, (f.t += dt) / 1.1);
      f.piv.rotation.z = -f.side * 1.45 * u * u; f.piv.rotation.x = -0.15 * u * u; // slow to start, then all at once
      if (u >= 1) this.endFall();
    }
    if (this.wreck) { this.wreck.visible = s.wreckT > 0 && !this.falling; if (s.wreckT > 0) this.wreck.position.set((s.wreckSide || 1) * (s.spec.B * 0.5 + 3.5), -0.6 - this.roll, 0); }
    this.model.sails.forEach((m, i) => {
      const fl = 1 + flog * Math.sin(t * 23 + i * 1.7); // straining canvas flogs
      const u = m.userData;
      const want = u.fa ? (lv >= 2 ? 1 : lv === 1 ? 0.5 : 0.08) : lv === 3 ? 1 : lv === 2 ? (u.course ? 0.1 : 1) : lv === 1 ? (u.course ? 0.1 : 0.5) : 0.1;
      u.furl += (want - u.furl) * Math.min(1, dt * 1.6);
      u.lee = (u.lee || 0) + (lee - (u.lee || 0)) * Math.min(1, dt * 2); // fore-and-aft canvas bellies to leeward
      if (u.jib) { m.scale.x = u.lee * draw * fl; m.visible = lv > 1 && !gone; }
      else if (u.fa) { m.scale.set(u.lee * draw * fl, u.furl, 1); m.visible = !gone; }
      else { m.scale.set(1, u.furl, (0.25 + 0.75 * fill) * (0.12 + 0.88 * u.furl) * fl); m.visible = !(gone && i % 2 === 0); }
      if (tier !== this.sailTier) m.material = this.model.mats[tier][u.emblem];
    });
    this.sailTier = tier;
    const fl = this.model.flag;
    fl.visible = !s.struck;
    fl.rotation.y = relWind - Math.PI / 2;
    const fp = fl.geometry.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); fp.setZ(i, Math.sin(x * 2.2 - world.time * 9) * 0.12 * x); }
    fp.needsUpdate = true;
    this.figs.update(dt, world.time, s.boardView || null);
    // at anchor: the cable runs from the bow down into the water, with the spring led aft
    if (s.anchored && !this.cable) {
      const L = s.spec.L, g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 2.5, L * 0.48), new THREE.Vector3(0, -4, L * 0.48 + 16), new THREE.Vector3(s.spec.B * 0.4, 2.2, -L * 0.3)]);
      this.cable = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x2a1e12 })); this.group.add(this.cable);
    }
    if (this.cable) this.cable.visible = s.anchored;
    if (this.model.oars) {
      // the oars: a long pull and a quick recovery when rowing, run backwards to back water, and held level when
      // resting, unless she is pivoting: then one bank pulls and the other backs
      const ok = !s.spent && !s.anchored && s.aground <= 0 && s.sinking <= 0 && !s.struck;
      const k = s.stroke, pivot = ok && !k && Math.abs(s.rudder) > 0.15 ? Math.sign(s.rudder) : 0, on = ok && (k || pivot);
      const rate = (k === -1 ? -2.6 : 3.2) * (s.sprinting ? 1.7 : 1) * (0.6 + 0.4 * clamp(s.stamina / 0.4, 0, 1));
      this.oarPh = (this.oarPh || 0) + dt * (on ? rate : 0);
      for (const o of this.model.oars) {
        const e = o.matrix.elements, sx = o.userData.sx, ph = pivot ? this.oarPh * pivot * -sx : this.oarPh;
        e[2] = (on ? Math.sin(ph) * 0.42 : 0) * sx; e[1] = (on ? Math.max(0, Math.cos(ph)) * 0.16 : 0.2) * sx;
      }
    }
  }
}
