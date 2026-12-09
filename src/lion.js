// The winged lion of St Mark, walking, with his halo, a raised wing, a curled tail and one forepaw on the open Gospel.
// Pure canvas 2D, drawn in a 200 x 160 box (ground at y 143, the lion facing left as on Venetian flags), so the sails,
// the flags and anything else can draw it at any size. `fill` is the lion, `ink` the lines that model him.

// ---------- the shapes, in the 200 x 160 box ----------
// body and legs: the far foreleg planted, the near one raised onto the book, the hind legs mid-stride
const BODY_D = `
  M 44 66 C 38 76 39 88 46 97
  C 42 104 34 110 26 113 L 17 115 C 12 117 13 122 19 123 L 30 123 C 40 121 50 115 57 109
  L 58 134 C 56 138 56 141 61 142 L 72 142 C 75 141 74 137 70 135 L 69 113
  C 86 117 108 117 124 111
  C 129 120 128 130 124 136 C 120 140 121 143 127 143 L 139 143 C 142 142 141 138 136 137
  C 139 127 145 119 150 112
  C 155 123 162 132 166 137 C 165 141 168 143 173 143 L 182 143 C 184 141 182 138 177 136
  C 171 124 168 108 166 96
  C 166 81 158 71 143 69 C 122 66 99 71 81 66 C 71 63 63 59 57 55 Z`;
// the head in profile: brow, muzzle, open jaw, chin, back into the mane
const HEAD_D = `
  M 52 31 C 44 28 36 30 31 35 C 28 38 24 40 20 42 C 16 44 15 48 18 51 L 22 52
  C 24 54 23 57 26 58 L 32 56 C 31 60 34 64 40 64 C 46 64 53 60 56 54 C 60 46 59 36 52 31 Z`;
// the open book under the raised paw, seen a little from above
const BOOK_D = ('M 0 126 L 27 119 L 55 126 L 55 143 L 27 136 L 0 143 Z');

// ---------- shapes worked out in code ----------
// the mane: locks like flames, round the back of the head and down onto the chest
function mane() {
  const p = new Path2D(), cx = 47, cy = 54, n = 15;
  const at = (a, r) => [cx + Math.cos(a) * r * 1.0, cy + Math.sin(a) * r * 1.25];
  const a0 = -1.75, a1 = 2.1; // from over the brow, round the back, to under the chin
  p.moveTo(...at(a0, 10));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 0.5)) / n, c = a0 + ((a1 - a0) * (i + 1)) / n;
    const r = 21 + 3 * Math.sin(i * 1.7) + 3 * Math.min(1, i / 5);
    if (i === n) break;
    const tip = at(b + 0.22, r + 5); // each lock curls back toward the tail
    p.quadraticCurveTo(...at(a, r - 2), ...tip);
    p.quadraticCurveTo(...at(c - 0.05, r - 4), ...at(c, r - 7));
  }
  p.lineTo(...at(a1, 6)); p.lineTo(cx, cy); p.closePath();
  return p;
}
// the wing: raised from the shoulder to the wrist, its primaries hung from there and swept back over the lion's back
const ROOT = [80, 74], WRIST = [100, 14], FEATHERS = 10;
function feathers() {
  const out = [];
  for (let i = 0; i < FEATHERS; i++) {
    const t = i / (FEATHERS - 1), a = -0.5 + t * 0.85, len = 62 - t * 30;
    const px = WRIST[0] + t * 4, py = WRIST[1] + 8 + t * 44; // roots down the wing's back bone
    out.push({ root: [px, py], tip: [px + Math.cos(a) * len, py + Math.sin(a) * len], w: 6 - t * 1.5 });
  }
  return out;
}
function wing() {
  const p = new Path2D(), F = feathers();
  // leading edge: up from the shoulder, swelling forward, to the wrist, then over to the first primary
  p.moveTo(...ROOT);
  p.bezierCurveTo(62, 56, 70, 18, WRIST[0], WRIST[1]);
  p.bezierCurveTo(112, 6, 130, 0, F[0].tip[0], F[0].tip[1]);
  // the primaries' rounded ends, one after another down the back of the wing
  for (let i = 0; i < F.length; i++) {
    const f = F[i], n = F[i + 1];
    const dx = f.tip[0] - f.root[0], dy = f.tip[1] - f.root[1], d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
    const nx = -uy, ny = ux; // across the feather, toward the next one
    p.quadraticCurveTo(f.tip[0] + ux * 5 + nx * f.w * 0.5, f.tip[1] + uy * 5 + ny * f.w * 0.5, f.tip[0] + nx * f.w, f.tip[1] + ny * f.w);
    if (n) p.lineTo(n.tip[0] - (n.tip[0] - n.root[0]) * 0.12, n.tip[1] - (n.tip[1] - n.root[1]) * 0.12);
  }
  p.quadraticCurveTo(118, 74, 104, 72);
  p.closePath();
  return p;
}
// the tail: up from the rump in an S, ending in a tuft
function tail() {
  const p = new Path2D();
  p.moveTo(163, 84);
  p.bezierCurveTo(182, 86, 186, 66, 178, 54);
  p.bezierCurveTo(172, 44, 178, 32, 188, 30);
  return p;
}
const TUFT_D = ('M 186 31 C 184 24 188 19 194 18 C 191 22 197 24 195 28 C 199 30 196 35 192 34 C 190 36 186 35 186 31 Z');

let cache = null;
// built on first use, so importing this file costs nothing where nothing is drawn
const shapes = () => cache || (cache = { body: new Path2D(BODY_D), head: new Path2D(HEAD_D), book: new Path2D(BOOK_D), tuft: new Path2D(TUFT_D), mane: mane(), wing: wing(), tail: tail(), feathers: feathers() });

// points on his outline, in the box: the halo, wing, tail, rump, feet and book, for fitting him inside a shape
export const LION_EDGE = [[11, 44], [42, 13], [73, 44], [100, 6], [150, 4], [160, 30], [194, 20], [170, 90], [3, 143], [60, 143], [128, 143], [180, 143], [38, 96], [0, 126]];

// draw the lion centred at (cx, cy), `k` units per box unit (k = 1: 200 wide), or [kx, ky] to draw him stretched
// (a negative kx faces him right); `book` and `halo` in their own colours
export function drawLion(x, cx, cy, kk, { fill = '#d4a63a', ink = '#5a3a10', book = '#efe6cf', halo = null, outline = true } = {}) {
  const S = shapes(), { body: BODY, head: HEAD, book: BOOK, tuft: TUFT } = S;
  x.save();
  const [kx, ky] = Array.isArray(kk) ? kk : [kk, kk], k = Math.min(Math.abs(kx), Math.abs(ky));
  x.translate(cx, cy); x.scale(kx, ky); x.translate(-100, -80);
  x.lineJoin = 'round'; x.lineCap = 'round';
  const lw = (px) => Math.max(px, 0.9 / k); // never thinner than about a pixel on the canvas
  // halo behind the head
  x.beginPath(); x.arc(42, 44, 31, 0, Math.PI * 2);
  if (outline) { x.strokeStyle = ink; x.lineWidth = lw(7); x.stroke(); }
  x.strokeStyle = halo || fill; x.lineWidth = lw(3.5); x.stroke();
  // a dark edge first, all round, so the gold stands off any ground
  if (outline) {
    x.strokeStyle = ink; x.lineWidth = lw(4.5);
    x.stroke(S.wing); x.stroke(BODY); x.stroke(S.mane); x.stroke(HEAD); x.stroke(BOOK);
    x.lineWidth = lw(9); x.stroke(S.tail); x.stroke(TUFT);
  }
  // the gold
  x.fillStyle = fill; x.strokeStyle = fill;
  x.fill(S.wing); x.fill(BODY);
  x.lineWidth = lw(4.8); x.stroke(S.tail); x.fill(TUFT);
  x.fill(S.mane); x.fill(HEAD);
  // the book over the paw's shadow, then the paw over the book
  x.fillStyle = book; x.fill(BOOK);
  x.strokeStyle = ink; x.lineWidth = lw(1.6); x.stroke(BOOK);
  x.beginPath(); x.moveTo(27, 119); x.lineTo(27, 136); x.stroke();
  x.lineWidth = lw(0.9);
  for (const y of [127, 131, 135]) { x.beginPath(); x.moveTo(4, y + 2); x.lineTo(23, y - 3); x.moveTo(31, y - 3); x.lineTo(51, y + 2); x.stroke(); }
  x.fillStyle = fill;
  x.beginPath(); x.moveTo(26, 113); x.bezierCurveTo(14, 115, 12, 123, 22, 124); x.lineTo(32, 123); x.bezierCurveTo(38, 121, 40, 116, 36, 112); x.closePath(); x.fill();
  // ink: what makes him a lion and not a shape
  x.strokeStyle = ink;
  // feathers: the primaries' shafts and the coverts' scalloped rows
  x.lineWidth = lw(1.4);
  for (const f of S.feathers.slice(0, -1)) { const L = (t) => [f.root[0] + (f.tip[0] - f.root[0]) * t + (f.w * 0.5) * -(f.tip[1] - f.root[1]) / 60, f.root[1] + (f.tip[1] - f.root[1]) * t + (f.w * 0.5) * (f.tip[0] - f.root[0]) / 60]; x.beginPath(); x.moveTo(...L(0.38)); x.lineTo(...L(1.02)); x.stroke(); }
  for (let row = 0; row < 3; row++) { // coverts: rows of small round feathers below the leading edge
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const t = i / 6, sx = 80 - row * 0 + t * 22 + row * 9, sy = 64 - t * 46 + row * 4;
      x.moveTo(sx, sy); x.quadraticCurveTo(sx + 6, sy + 1, sx + 3.6, sy - 7.6);
    }
    x.stroke();
  }
  // the mane's locks
  x.lineWidth = lw(1.2);
  for (let i = 0; i < 9; i++) {
    const a = -1.9 + i * 0.42, r0 = 12, r1 = 22;
    x.beginPath(); x.moveTo(47 + Math.cos(a) * r0, 54 + Math.sin(a) * r0 * 1.25);
    x.quadraticCurveTo(47 + Math.cos(a + 0.25) * (r0 + r1) / 2, 54 + Math.sin(a + 0.25) * (r0 + r1) / 2 * 1.25, 47 + Math.cos(a + 0.1) * r1, 54 + Math.sin(a + 0.1) * r1 * 1.25);
    x.stroke();
  }
  // face: eye, brow, nostril, mouth, the line of the cheek
  x.lineWidth = lw(1.5);
  x.beginPath(); x.moveTo(30, 40); x.quadraticCurveTo(35, 37, 40, 39); x.stroke(); // brow
  x.fillStyle = ink; x.beginPath(); x.ellipse(35, 42, 2.2, 1.5, -0.2, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.moveTo(19, 46); x.lineTo(22, 47); x.stroke(); // nostril
  x.beginPath(); x.moveTo(22, 52); x.quadraticCurveTo(28, 53, 33, 51); x.stroke(); // mouth
  x.beginPath(); x.moveTo(41, 47); x.quadraticCurveTo(44, 54, 40, 60); x.stroke(); // cheek
  // body: shoulder, ribs, thigh, the joints of the legs
  x.lineWidth = lw(1.3);
  x.beginPath();
  x.moveTo(62, 74); x.bezierCurveTo(70, 86, 70, 100, 64, 110); // shoulder
  x.moveTo(84, 92); x.quadraticCurveTo(90, 100, 88, 110); x.moveTo(96, 92); x.quadraticCurveTo(102, 100, 100, 112); // ribs
  x.moveTo(146, 76); x.bezierCurveTo(132, 86, 130, 104, 140, 116); // thigh
  x.moveTo(60, 128); x.lineTo(66, 128); x.moveTo(126, 132); x.lineTo(132, 131); x.moveTo(166, 128); x.lineTo(171, 127); // ankles
  x.moveTo(62, 142); x.lineTo(63, 138); x.moveTo(66, 142); x.lineTo(67, 138); // claws
  x.moveTo(128, 143); x.lineTo(129, 139); x.moveTo(133, 143); x.lineTo(134, 139);
  x.moveTo(174, 143); x.lineTo(175, 139); x.moveTo(178, 143); x.lineTo(179, 139);
  x.stroke();
  x.restore();
}
