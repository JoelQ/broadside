import * as THREE from 'three';

const P_VS = `
attribute vec4 aColor; attribute float aSize;
uniform float uScale;
varying vec4 vColor;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix*vec4(position, 1.);
  gl_PointSize = aSize*uScale/max(-mv.z, 0.1);
  gl_Position = projectionMatrix*mv;
}`;
const P_FS = `
varying vec4 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.12, d)*vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(scene, max, additive) {
    this.max = max; this.next = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max); this.grav = new Float32Array(max);
    this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.uScale = { value: 600 };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: P_VS, fragmentShader: P_FS, uniforms: { uScale: this.uScale },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, r, g, b, a, size, life, grow = 0, grav = 0, drag = 0) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    this.a0[i] = a; this.size[i] = size; this.life[i] = this.maxLife[i] = life;
    this.grow[i] = grow; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const { pos, vel, col, size, life, maxLife, grow, grav, drag, a0 } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
      const k = Math.max(0, 1 - drag[i] * dt);
      vel[i * 3] *= k; vel[i * 3 + 2] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      size[i] += grow[i] * dt;
      const t = life[i] / maxLife[i];
      col[i * 4 + 3] = a0[i] * Math.min(1, t * 2.2);
    }
    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.aColor.needsUpdate = g.aSize.needsUpdate = true;
  }
}

const R = (a = 1) => (Math.random() - 0.5) * 2 * a;

export class FX {
  constructor(scene) {
    this.soft = new Pool(scene, 5000, false);
    this.glow = new Pool(scene, 1500, true);
  }
  setScale(s) { this.soft.uScale.value = s; this.glow.uScale.value = s; }
  update(dt) { this.soft.update(dt); this.glow.update(dt); }

  cannon(p, dx, dz) {
    for (let i = 0; i < 9; i++) {
      const s = 5 + Math.random() * 14, g = 0.75 + Math.random() * 0.2;
      this.soft.spawn(p.x + dx * 1.5, p.y + R(0.3), p.z + dz * 1.5, dx * s + R(2), 1 + Math.random() * 2, dz * s + R(2), g, g, g, 0.42, 1.6 + Math.random() * 1.2, 2.2 + Math.random() * 1.8, 2.2, -0.3, 1.6);
    }
    this.glow.spawn(p.x + dx * 1.2, p.y, p.z + dz * 1.2, dx * 6, 0, dz * 6, 1, 0.75, 0.3, 1, 5, 0.12, 20);
    for (let i = 0; i < 4; i++) this.glow.spawn(p.x + dx, p.y, p.z + dz, dx * (20 + R(8)) + R(4), R(4), dz * (20 + R(8)) + R(4), 1, 0.6, 0.2, 1, 0.7, 0.25, 0, 6);
  }
  splash(p, big = 1) {
    for (let i = 0; i < 14 * big; i++) {
      this.soft.spawn(p.x + R(0.6), p.y, p.z + R(0.6), R(3.2), 7 + Math.random() * 9 * big, R(3.2), 0.92, 0.97, 1, 0.8, 1.1 + Math.random() * 1.2, 1.1 + Math.random() * 0.6, 1, 20, 0.2);
    }
    this.soft.spawn(p.x, p.y + 0.2, p.z, 0, 0.2, 0, 1, 1, 1, 0.5, 2.5, 1.8, 4);
  }
  wood(p, n = 10) {
    for (let i = 0; i < n; i++) {
      const c = 0.35 + Math.random() * 0.3;
      this.soft.spawn(p.x, p.y, p.z, R(9), 3 + Math.random() * 9, R(9), c, c * 0.72, c * 0.42, 1, 0.45 + Math.random() * 0.5, 1 + Math.random() * 0.7, 0, 24, 0.3);
    }
    for (let i = 0; i < 4; i++) this.soft.spawn(p.x, p.y, p.z, R(2), 1 + Math.random(), R(2), 0.3, 0.27, 0.24, 0.5, 2.5, 1.6, 3, -0.5, 1);
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, 1, 0.7, 0.35, 0.9, 4, 0.1, 10);
  }
  // a ball into masonry: chips of stone and a cloud of grey dust
  stone(p, n = 10) {
    for (let i = 0; i < n; i++) {
      const c = 0.55 + Math.random() * 0.25;
      this.soft.spawn(p.x, p.y, p.z, R(7), 2 + Math.random() * 7, R(7), c, c * 0.95, c * 0.82, 1, 0.35 + Math.random() * 0.4, 1 + Math.random() * 0.6, 0, 26, 0.3);
    }
    for (let i = 0; i < 6; i++) this.soft.spawn(p.x, p.y, p.z, R(2.5), 0.6 + Math.random(), R(2.5), 0.72, 0.68, 0.6, 0.6, 3.2, 2.2, 3.5, -0.3, 1);
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, 1, 0.75, 0.45, 0.7, 3, 0.08, 8);
  }
  canvas(p, col) {
    for (let i = 0; i < 9; i++) this.soft.spawn(p.x, p.y, p.z, R(6), R(4), R(6), col.r, col.g, col.b, 0.95, 0.7 + Math.random() * 0.6, 1.4 + Math.random(), 0, 5, 1.2);
  }
  grape(p) {
    for (let i = 0; i < 8; i++) this.soft.spawn(p.x + R(2), p.y + R(1), p.z + R(2), R(4), 2 + Math.random() * 4, R(4), 0.6, 0.12, 0.1, 0.85, 0.5, 0.6 + Math.random() * 0.4, 0, 14);
    this.soft.spawn(p.x, p.y, p.z, 0, 1, 0, 0.5, 0.45, 0.4, 0.45, 2.5, 1.2, 3);
  }
  flame(x, y, z) {
    this.glow.spawn(x + R(0.8), y, z + R(0.8), R(0.8), 3 + Math.random() * 3, R(0.8), 1, 0.3 + Math.random() * 0.3, 0.06, 0.7, 1.5 + Math.random() * 1.1, 0.5 + Math.random() * 0.4, -1.5);
  }
  smoke(x, y, z, dark = 0.2, wx = 0, wz = 0) {
    const c = dark + Math.random() * 0.1;
    this.soft.spawn(x + R(0.6), y, z + R(0.6), wx + R(0.6), 3.5 + Math.random() * 2, wz + R(0.6), c, c, c, 0.5, 2.5, 3.5 + Math.random() * 2, 2.6, 0, 0.1);
  }
  // the pall over a burnt-out wreck: thick, black and climbing high before the wind takes it
  pall(x, y, z, wx = 0, wz = 0) {
    const c = 0.04 + Math.random() * 0.07;
    this.soft.spawn(x + R(1), y, z + R(1), wx * 0.6 + R(0.8), 5 + Math.random() * 4, wz * 0.6 + R(0.8), c, c * 0.95, c * 0.9, 0.62, 4 + Math.random() * 2, 7 + Math.random() * 4, 3.6, -0.15, 0.05);
  }
  foam(x, y, z, vx, vz, size = 2.2, life = 2.6) {
    this.soft.spawn(x, y, z, vx, 0, vz, 0.93, 0.97, 0.98, 0.42, size, life, 1.3, 0, 0.8);
  }
  trail(p, r, g, b, glow) {
    (glow ? this.glow : this.soft).spawn(p.x, p.y, p.z, 0, 0.3, 0, r, g, b, glow ? 0.7 : 0.35, glow ? 1.4 : 0.9, glow ? 0.35 : 0.5, 0.8);
  }
  // a magazine going up: a flash, a fireball that swells and climbs, timbers flung high, a ring of spray on the
  // water and a column of black smoke. k is the size: about 1 for a ship, more for a fort's powder room
  explosion(p, k = 1) {
    const g = this.glow, s = this.soft;
    g.spawn(p.x, p.y + 2, p.z, 0, 0, 0, 1, 0.95, 0.8, 1, 26 * k, 0.25, 60 * k);
    for (let i = 0; i < 110 * k; i++) { // the fireball: swelling, climbing, going from white-yellow to deep orange
      const a = Math.random() * 6.283, v = (3 + Math.random() * 14) * Math.sqrt(k), up = 6 + Math.random() * 22 * k, hot = Math.random();
      g.spawn(p.x + R(3), p.y + Math.random() * 5, p.z + R(3), Math.cos(a) * v, up, Math.sin(a) * v, 1, 0.3 + hot * 0.55, 0.04 + hot * 0.2, 0.9, (6 + Math.random() * 8) * k, 0.9 + Math.random() * 1.3, 5 * k, -3, 1.6);
    }
    for (let i = 0; i < 90 * k; i++) { // timbers and burning brands on long arcs
      const a = Math.random() * 6.283, v = 6 + Math.random() * 22 * k, c = 0.25 + Math.random() * 0.25, hot = Math.random() < 0.3;
      (hot ? g : s).spawn(p.x, p.y + 2, p.z, Math.cos(a) * v, 10 + Math.random() * 28 * k, Math.sin(a) * v, hot ? 1 : c, hot ? 0.5 : c * 0.75, hot ? 0.1 : c * 0.45, 1, 0.6 + Math.random() * 0.9, 2 + Math.random() * 2, 0, 22, 0.15);
    }
    for (let i = 0; i < 90 * k; i++) { // the cloud: black, rising and spreading into a mushroom over the wreck
      const a = Math.random() * 6.283, v = Math.random() * 7 * k, c = 0.04 + Math.random() * 0.08, h = Math.random();
      s.spawn(p.x + R(4), p.y + 3 + h * 14 * k, p.z + R(4), Math.cos(a) * v, 4 + h * 12 * k, Math.sin(a) * v, c, c * 0.95, c * 0.9, 0.85, (7 + Math.random() * 7) * k, 8 + Math.random() * 6, 4.5 * k, -0.4, 0.45);
    }
    for (let i = 0; i < 48; i++) { // spray thrown up all round
      const a = (i / 48) * 6.283, r = 6 * k;
      s.spawn(p.x + Math.cos(a) * r, 0.5, p.z + Math.sin(a) * r, Math.cos(a) * 14 * k, 6 + Math.random() * 8, Math.sin(a) * 14 * k, 0.92, 0.96, 1, 0.75, 2.2 + Math.random() * 1.5, 1.6 + Math.random() * 0.8, 2, 16, 0.6);
    }
  }
  musket(x, y, z) {
    this.soft.spawn(x, y, z, R(2), 1 + Math.random(), R(2), 0.85, 0.85, 0.85, 0.5, 1.2, 1.4, 2.2, -0.2, 1);
    this.glow.spawn(x, y, z, 0, 0, 0, 1, 0.8, 0.4, 0.9, 1.5, 0.08, 8);
  }
}

// ---------- synthesized audio ----------
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; }
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.ambient();
    } catch (e) { this.ctx = null; }
  }
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.value = this.muted ? 0 : 0.7; return this.muted; }
  noise(dur, type, f0, f1, vol, q = 1, when = 0) {
    const c = this.ctx; if (!c || vol <= 0.003) return;
    const t = c.currentTime + when;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  tone(dur, wave, f0, f1, vol, when = 0) {
    const c = this.ctx; if (!c || vol <= 0.003) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = wave;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  cannon(v = 1) {
    this.noise(0.9 + Math.random() * 0.4, 'lowpass', 1500 + Math.random() * 900, 70, 0.9 * v);
    this.tone(0.45, 'sine', 95 + Math.random() * 30, 32, 0.9 * v);
  }
  // a magazine: a crack, then a long low roar that rolls on
  boom(v = 1) {
    this.noise(0.25, 'highpass', 3000, 600, 0.6 * v);
    this.noise(3.2, 'lowpass', 900, 40, 1 * v, 0.8);
    this.tone(1.8, 'sine', 70, 22, 1 * v);
    this.noise(2.2, 'lowpass', 400, 50, 0.6 * v, 1, 0.35);
  }
  splash(v = 1) { this.noise(0.5, 'bandpass', 2400, 500, 0.22 * v, 0.7); }
  thud(v = 1) { this.noise(0.22, 'lowpass', 2600, 200, 0.6 * v); this.tone(0.2, 'triangle', 170, 55, 0.5 * v); }
  rip(v = 1) { this.noise(0.35, 'highpass', 900, 3200, 0.25 * v); }
  clang() { const f = 1400 + Math.random() * 1500; this.tone(0.28, 'square', f, f * 0.97, 0.05); this.tone(0.2, 'sine', f * 1.5, f * 1.45, 0.07); }
  musket() { this.noise(0.18, 'bandpass', 1800, 500, 0.35, 0.8); }
  ui() { this.tone(0.07, 'triangle', 660, 520, 0.12); }
  coin() { this.tone(0.12, 'sine', 1320, 1320, 0.1); this.tone(0.25, 'sine', 1760, 1760, 0.1, 0.08); }
  horn(win) {
    const n = win ? [392, 494, 587, 784] : [330, 294, 262, 196];
    n.forEach((fq, i) => { this.tone(0.5, 'sawtooth', fq, fq, 0.07, i * 0.22); this.tone(0.5, 'triangle', fq / 2, fq / 2, 0.1, i * 0.22); });
  }
  creak() { this.tone(0.3, 'sawtooth', 70 + Math.random() * 30, 55, 0.05); }
  // a gust: wind rising in the rigging and dying away
  gust(v = 1) {
    const c = this.ctx; if (!c || v <= 0.02) return;
    const t = c.currentTime, src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 0.8;
    // shaped like the front itself (GUST.shape in sea.js): hits in under half a second, holds, eases off
    fl.frequency.setValueAtTime(300, t); fl.frequency.exponentialRampToValueAtTime(1000 + 600 * v, t + 0.4); fl.frequency.setValueAtTime(1000 + 600 * v, t + 1.4); fl.frequency.exponentialRampToValueAtTime(320, t + 3.2);
    const g = c.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.4 * Math.min(1.4, v), t + 0.4); g.gain.setValueAtTime(0.4 * Math.min(1.4, v), t + 1.4); g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
    src.connect(fl); fl.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 3.3);
  }
  // the rig under too much: a deep groan of timber
  groan(k = 1) { this.tone(0.9, 'sawtooth', 52 + Math.random() * 10, 38, 0.08 * k); this.tone(0.6, 'triangle', 110, 70, 0.05 * k, 0.1); }
  // a mast going: the crack of the spar, canvas tearing, and the crash of it into the sea
  crack() {
    this.noise(0.12, 'highpass', 3000, 1200, 1.0); this.tone(0.25, 'square', 240, 60, 0.35);
    this.noise(1.2, 'lowpass', 1800, 80, 0.9, 1, 0.05); this.tone(0.9, 'sine', 70, 28, 0.9, 0.05);
    this.noise(0.8, 'highpass', 900, 3600, 0.35, 1, 0.25);
    this.noise(1.4, 'bandpass', 1600, 300, 0.6, 0.6, 1.1); this.tone(0.5, 'sine', 90, 35, 0.5, 1.1);
  }
  ambient() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 420;
    const g = c.createGain(); g.gain.value = 0.11;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.13;
    const lg = c.createGain(); lg.gain.value = 0.05;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(fl); fl.connect(g); g.connect(this.master);
    src.start(); lfo.start();
  }
}
