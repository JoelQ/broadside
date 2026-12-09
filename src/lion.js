// The winged lion of St Mark, as on the Republic's war banners: walking, haloed, wing raised, a sword held upright
// in one forepaw and the other forepaw on the open Gospel, his tail curled up behind him.
// Pure canvas 2D, drawn in a 200 x 160 box (ground at y 143, the lion facing left as on Venetian flags), so the sails,
// the flags and anything else can draw it at any size. `fill` is the lion, `ink` the lines that model him.

// ---------- the shapes, in the 200 x 160 box ----------
// body and legs: a deep chest and a tucked waist, the far foreleg planted on the book, the hind legs mid-stride
const BODY_D = `
  M 58 66 C 72 60 92 66 112 66
  C 132 66 150 58 164 64 C 174 69 176 82 172 92
  C 176 104 184 120 186 132 C 188 137 191 141 186 143 L 174 143 C 171 141 173 138 177 137
  C 174 126 168 116 164 110
  C 166 120 166 129 160 136 C 158 140 160 143 156 143 L 144 143 C 141 141 143 138 148 137
  C 151 128 152 120 146 110 C 142 104 134 98 126 96
  C 110 98 92 104 80 104
  C 77 115 76 125 76 131 C 79 134 78 138 73 138 L 59 138 C 55 136 57 132 62 131
  C 62 121 60 111 57 103 C 52 94 50 84 52 74 Z`;
// the near foreleg, raised forward to hold the sword
const ARM_D = `
  M 72 82 C 71 95 65 105 57 108 C 46 108 30 100 20 94 C 12 95 6 91 7 85 C 9 79 15 78 20 81
  C 32 87 44 93 53 93 C 58 89 59 84 57 77 Z`;
// his face, turned to look out at you, as on the banners: a broad oval inside the mane
const HEAD_D = `
  M 45 25 C 57 25 61 35 60 45 C 59 55 53 64 45 66 C 37 64 31 55 30 45 C 29 35 33 25 45 25 Z`;
// the open book under the planted paw, seen a little from above
const BOOK_D = 'M 36 134 L 64 128 L 92 134 L 92 146 L 64 140 L 36 146 Z';
// the sword, upright in the raised paw: blade, cross-guard, grip and pommel
const SWORD = { x: 12, tip: 3, guard: 74, pommel: 100 };

// ---------- shapes worked out in code ----------
// the mane: shaggy locks like flames all round the face, longest under the chin, where they make his beard
function mane() {
  const p = new Path2D(), cx = 45, cy = 46, n = 22, step = (Math.PI * 2) / n;
  const at = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.12];
  const rad = (i, a) => 24 + 3 * Math.sin(i * 1.9) + 9 * Math.max(0, Math.sin(a)) ** 3;
  const a0 = -Math.PI / 2;
  p.moveTo(...at(a0, rad(0, a0) - 7));
  for (let i = 0; i < n; i++) {
    const a = a0 + step * i, r = rad(i, a);
    const tip = at(a + step * 0.6, r + 6); // each lock curls round, the same way
    p.quadraticCurveTo(...at(a + step * 0.1, r - 1), ...tip);
    p.quadraticCurveTo(...at(a + step * 0.9, r - 3), ...at(a + step, rad(i + 1, a + step) - 7));
  }
  p.closePath();
  return p;
}
// the wing: raised from the shoulder to the wrist, its primaries hung from there and swept back over the lion's back
const ROOT = [80, 70], WRIST = [100, 12], FEATHERS = 10;
function feathers() {
  const out = [];
  for (let i = 0; i < FEATHERS; i++) {
    const t = i / (FEATHERS - 1), a = -0.5 + t * 0.85, len = 62 - t * 30;
    const px = WRIST[0] + t * 4, py = WRIST[1] + 8 + t * 42; // roots down the wing's back bone
    out.push({ root: [px, py], tip: [px + Math.cos(a) * len, py + Math.sin(a) * len], w: 6 - t * 1.5 });
  }
  return out;
}
function wing() {
  const p = new Path2D(), F = feathers();
  // leading edge: up from the shoulder, swelling forward, to the wrist, then over to the first primary
  p.moveTo(...ROOT);
  p.bezierCurveTo(64, 52, 70, 16, WRIST[0], WRIST[1]);
  p.bezierCurveTo(112, 4, 130, -2, F[0].tip[0], F[0].tip[1]);
  // the primaries' rounded ends, one after another down the back of the wing
  for (let i = 0; i < F.length; i++) {
    const f = F[i], n = F[i + 1];
    const dx = f.tip[0] - f.root[0], dy = f.tip[1] - f.root[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
    const nx = -uy, ny = ux; // across the feather, toward the next one
    p.quadraticCurveTo(f.tip[0] + ux * 5 + nx * f.w * 0.5, f.tip[1] + uy * 5 + ny * f.w * 0.5, f.tip[0] + nx * f.w, f.tip[1] + ny * f.w);
    if (n) p.lineTo(n.tip[0] - (n.tip[0] - n.root[0]) * 0.12, n.tip[1] - (n.tip[1] - n.root[1]) * 0.12);
  }
  p.quadraticCurveTo(118, 70, 104, 68);
  p.closePath();
  return p;
}
// the tail: up from the rump in an S, ending in a tuft
function tail() {
  const p = new Path2D();
  p.moveTo(170, 74);
  p.bezierCurveTo(188, 76, 192, 58, 184, 46);
  p.bezierCurveTo(178, 36, 182, 26, 190, 24);
  return p;
}
const TUFT_D = 'M 189 25 C 186 18 190 12 196 11 C 193 15 199 17 197 21 C 200 24 197 28 193 27 C 191 29 188 28 189 25 Z';

let cache = null;
// built on first use, so importing this file costs nothing where nothing is drawn
const shapes = () => cache || (cache = { body: new Path2D(BODY_D), arm: new Path2D(ARM_D), head: new Path2D(HEAD_D), book: new Path2D(BOOK_D), tuft: new Path2D(TUFT_D), mane: mane(), wing: wing(), tail: tail(), feathers: feathers() });

// points on his outline, in the box: the halo, sword, wing, tail, rump, feet and book, for fitting him inside a shape
export const LION_EDGE = [[9, 44], [45, 8], [81, 44], [45, 82], [12, 3], [2, 74], [22, 74], [12, 102], [100, 4], [150, 2], [160, 30], [197, 11], [176, 85], [36, 146], [92, 146], [144, 143], [188, 143], [7, 88]];

// draw the lion centred at (cx, cy), `k` units per box unit (k = 1: 200 wide), or [kx, ky] to draw him stretched
// (a negative kx faces him right); `book`, `halo` and `blade` in their own colours
export function drawLion(x, cx, cy, kk, { fill = '#d4a63a', ink = '#5a3a10', book = '#efe6cf', halo = null, blade = '#e4e4e0', outline = true } = {}) {
  const S = shapes(), { body: BODY, arm: ARM, head: HEAD, book: BOOK, tuft: TUFT } = S;
  x.save();
  const [kx, ky] = Array.isArray(kk) ? kk : [kk, kk], k = Math.min(Math.abs(kx), Math.abs(ky));
  x.translate(cx, cy); x.scale(kx, ky); x.translate(-100, -80);
  x.lineJoin = 'round'; x.lineCap = 'round';
  const lw = (px) => Math.max(px, 0.9 / k); // never thinner than about a pixel on the canvas
  const edge = (path, w = 4.5) => { if (outline) { x.strokeStyle = ink; x.lineWidth = lw(w); x.stroke(path); } };
  // halo behind the head
  x.beginPath(); x.arc(45, 44, 36, 0, Math.PI * 2);
  if (outline) { x.strokeStyle = ink; x.lineWidth = lw(7); x.stroke(); }
  x.strokeStyle = halo || fill; x.lineWidth = lw(3.5); x.stroke();
  // the book first: the paw stands on it
  edge(BOOK); x.fillStyle = book; x.fill(BOOK);
  x.strokeStyle = ink; x.lineWidth = lw(1.6); x.stroke(BOOK);
  x.beginPath(); x.moveTo(64, 128); x.lineTo(64, 140); x.stroke();
  x.lineWidth = lw(0.9);
  for (const y of [134, 138, 142]) { x.beginPath(); x.moveTo(40, y + 1); x.lineTo(59, y - 4); x.moveTo(69, y - 4); x.lineTo(88, y + 1); x.stroke(); }
  // a dark edge, all round, so the gold stands off any ground
  if (outline) {
    x.strokeStyle = ink; x.lineWidth = lw(4.5);
    x.stroke(S.wing); x.stroke(BODY); x.stroke(S.mane); x.stroke(HEAD);
    x.lineWidth = lw(9); x.stroke(S.tail); x.stroke(TUFT);
  }
  // the gold
  x.fillStyle = fill; x.strokeStyle = fill;
  x.fill(S.wing); x.fill(BODY);
  x.lineWidth = lw(4.8); x.stroke(S.tail); x.fill(TUFT);
  x.fill(S.mane); x.fill(HEAD);
  // ink: what makes him a lion and not a shape
  x.strokeStyle = ink;
  // feathers: the primaries' shafts and the coverts' scalloped rows
  x.lineWidth = lw(1.4);
  for (const f of S.feathers.slice(0, -1)) { const L = (t) => [f.root[0] + (f.tip[0] - f.root[0]) * t + (f.w * 0.5) * -(f.tip[1] - f.root[1]) / 60, f.root[1] + (f.tip[1] - f.root[1]) * t + (f.w * 0.5) * (f.tip[0] - f.root[0]) / 60]; x.beginPath(); x.moveTo(...L(0.38)); x.lineTo(...L(1.02)); x.stroke(); }
  for (let row = 0; row < 3; row++) { // coverts: rows of small round feathers below the leading edge
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const t = i / 6, sx = 80 + t * 22 + row * 9, sy = 60 - t * 46 + row * 4;
      x.moveTo(sx, sy); x.quadraticCurveTo(sx + 6, sy + 1, sx + 3.6, sy - 7.6);
    }
    x.stroke();
  }
  // the mane's locks, curling round the face
  x.lineWidth = lw(1.2);
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 16, r0 = 21, r1 = 28 + 8 * Math.max(0, Math.sin(a)) ** 3;
    const P = (aa, r) => [45 + Math.cos(aa) * r, 46 + Math.sin(aa) * r * 1.12];
    x.beginPath(); x.moveTo(...P(a, r0)); x.quadraticCurveTo(...P(a + 0.18, (r0 + r1) / 2), ...P(a + 0.12, r1)); x.stroke();
  }
  // face: frowning brows, eyes, the bridge of the nose, its pad, mouth and whiskers
  x.lineWidth = lw(1.6);
  x.beginPath(); x.moveTo(33, 36); x.quadraticCurveTo(37, 34, 42, 38); x.moveTo(57, 36); x.quadraticCurveTo(53, 34, 48, 38); x.stroke(); // brows
  x.fillStyle = ink;
  for (const ex of [38, 52]) { x.beginPath(); x.ellipse(ex, 41, 2.6, 1.6, 0, 0, Math.PI * 2); x.fill(); }
  x.lineWidth = lw(1.3);
  x.beginPath(); x.moveTo(42, 40); x.quadraticCurveTo(40, 46, 40, 51); x.moveTo(48, 40); x.quadraticCurveTo(50, 46, 50, 51); x.stroke(); // bridge
  x.beginPath(); x.moveTo(39, 50); x.lineTo(51, 50); x.lineTo(45, 56); x.closePath(); x.fill(); // nose
  x.beginPath(); x.moveTo(45, 56); x.lineTo(45, 59); x.moveTo(37, 59); x.quadraticCurveTo(41, 63, 45, 59); x.quadraticCurveTo(49, 63, 53, 59); x.stroke(); // mouth
  x.lineWidth = lw(0.9);
  x.beginPath(); x.moveTo(33, 49); x.quadraticCurveTo(37, 51, 38, 54); x.moveTo(57, 49); x.quadraticCurveTo(53, 51, 52, 54); x.moveTo(45, 28); x.lineTo(45, 33); x.stroke(); // cheeks, a furrow
  // body: ribs, thigh, the joints of the legs, claws
  x.lineWidth = lw(1.3);
  x.beginPath();
  x.moveTo(94, 72); x.quadraticCurveTo(100, 84, 98, 98); x.moveTo(106, 72); x.quadraticCurveTo(112, 84, 110, 96); // ribs
  x.moveTo(156, 66); x.bezierCurveTo(140, 76, 138, 96, 146, 108); // thigh
  x.moveTo(62, 122); x.lineTo(74, 122); x.moveTo(150, 128); x.lineTo(158, 128); x.moveTo(176, 126); x.lineTo(183, 125); // ankles
  x.moveTo(63, 138); x.lineTo(64, 134); x.moveTo(68, 138); x.lineTo(69, 134); // claws
  x.moveTo(148, 143); x.lineTo(149, 139); x.moveTo(153, 143); x.lineTo(154, 139);
  x.moveTo(178, 143); x.lineTo(179, 139); x.moveTo(183, 143); x.lineTo(184, 139);
  x.stroke();
  // the sword, behind the paw that grips it
  const { x: sx, tip, guard, pommel } = SWORD;
  const bladeP = new Path2D(`M ${sx - 3} ${guard} L ${sx - 3} ${tip + 10} L ${sx} ${tip} L ${sx + 3} ${tip + 10} L ${sx + 3} ${guard} Z`);
  const hilt = new Path2D(`M ${sx - 10} ${guard - 3} L ${sx + 10} ${guard - 3} L ${sx + 10} ${guard + 2} L ${sx - 10} ${guard + 2} Z M ${sx - 2} ${guard + 2} L ${sx + 2} ${guard + 2} L ${sx + 2} ${pommel - 3} L ${sx - 2} ${pommel - 3} Z`);
  edge(bladeP, 3); edge(hilt, 3);
  x.beginPath(); x.arc(sx, pommel, 3.2, 0, Math.PI * 2); if (outline) { x.strokeStyle = ink; x.lineWidth = lw(3); x.stroke(); }
  x.fillStyle = fill; x.fill();
  x.fillStyle = blade; x.fill(bladeP); x.fillStyle = fill; x.fill(hilt);
  x.strokeStyle = ink; x.lineWidth = lw(0.8); x.beginPath(); x.moveTo(sx, tip + 8); x.lineTo(sx, guard - 4); x.stroke(); // the fuller
  // the raised foreleg over the grip
  edge(ARM); x.fillStyle = fill; x.fill(ARM);
  x.strokeStyle = ink; x.lineWidth = lw(1.3);
  x.beginPath(); x.moveTo(13, 80); x.quadraticCurveTo(16, 85, 13, 91); x.moveTo(17, 81); x.quadraticCurveTo(20, 86, 17, 92); x.stroke(); // toes round the grip
  x.beginPath(); x.moveTo(64, 80); x.bezierCurveTo(66, 90, 62, 100, 56, 104); x.stroke(); // the shoulder
  x.restore();
}
