/**
 * A roof as a map's screenshot shows it, for the e2e of «Обвести по фото» (#3557): a grey-brown shingle roof with a ridge, hips and shadows on grass, a
 * drive and trees — so the lines and the picture are judged on what is really there, not on a white sheet. The house: (50, 90)–(190, 200) of 240 × 520.
 * Deterministic (its own noise), no picture of a real house. `bar` — a map's scale bar over it, white with a dark rim, a tick at each end: [x0, x1, y];
 * [x0, x1, y, inner] — feet and metres on one line, as Google Maps on a phone: a tick up at x0, one down at `inner`, none at x1;
 * [x0, x1, y, "strip"] — as Apple Maps: three equal pieces, light, dark, light, in a dark rim. `texts` — the numbers beside it (barText.cjs).
 */
const { rgbPng } = require("./planPng.cjs");
const { barText } = require("./barText.cjs");
function roofPng(w = 240, h = 520, S = 3, bar = null, texts = []) {
  const W = w * S, H = h * S, px = Buffer.alloc(W * H * 3);
  const noise = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295 - 0.5; };
  const trees = [[24, 60, 20], [214, 250, 24], [30, 300, 28], [205, 40, 18], [120, 420, 30], [40, 470, 24], [212, 440, 20]];
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const x = X / S, y = Y / S, n = noise(X, Y), soft = noise(X >> 3, Y >> 3);
    let c = [92, 108, 66], k = 18; // grass
    if (x > 95 && x < 150 && y >= 200) { c = [150, 146, 138]; k = 10; } // the drive
    if (y > 350 && y < 392) { c = [104, 104, 106]; k = 8; } // the road
    if (x > 44 && x < 200 && y > 92 && y < 214 && !(x <= 190 && y <= 200)) c = c.map((v) => v * 0.5); // the house's shadow
    for (const [tx, ty, r] of trees) { const d = Math.hypot(x - tx, y - ty) + soft * 6; if (d < r) { c = [48, 66, 38]; k = 30; } else if (Math.hypot(x - tx - 7, y - ty - 7) < r) c = c.map((v) => v * 0.62); }
    if (x >= 50 && x <= 190 && y >= 90 && y <= 200) { // a hip roof: four slopes, lit from the upper left
      const l = x - 50, r = 190 - x, t = y - 90, b = 200 - y, m = Math.min(l, r, t, b);
      c = m === t ? [142, 126, 112] : m === l ? [126, 111, 99] : m === b ? [98, 86, 77] : [84, 74, 67];
      k = 16;
      if (Math.floor(m * S) % 9 === 0) c = c.map((v) => v * 0.86); // the courses of shingles
      if (Math.abs(Math.min(l, r) - Math.min(t, b)) < 0.8 || (Math.abs(t - b) < 0.8 && m === t)) c = c.map((v) => v * 1.18); // hips and the ridge
      if (m < 1.2) c = c.map((v) => v * 0.7); // the eave
      if (x > 150 && x < 158 && y > 118 && y < 128) c = [120, 62, 48]; // a chimney
    }
    for (let i = 0; i < 3; i++) px[(Y * W + X) * 3 + i] = Math.max(0, Math.min(255, Math.round(c[i] + n * k + soft * k * 0.6)));
  }
  if (bar) {
    const [x0, x1, y, inner] = bar.map((v) => (typeof v === "number" ? v * S : v)), T = 8 * S;
    for (const [rim, v] of [[3, inner === "strip" ? 14 : 25], [0, inner === "strip" ? 152 : 235]]) {
      const fill = (l, t, r, b, c = v) => { for (let Y = t - rim; Y <= b + rim; Y++) for (let X = l - rim; X <= r + rim; X++) px.fill(c, (Y * W + X) * 3, (Y * W + X) * 3 + 3); };
      if (inner === "strip") { fill(x0, y - 6, x1 - 1, y + 5); if (!rim) fill(x0 + (x1 - x0) / 3, y - 6, x0 + ((x1 - x0) / 3) * 2 - 1, y + 5, 50); continue; }
      fill(x0 - 1, y - 1, x1 + 1, y + 1);
      fill(x0 - 1, y - T, x0 + 1, y);
      if (inner) fill(inner - 1, y, inner + 1, y + T);
      else fill(x1 - 1, y - T, x1 + 1, y);
    }
  }
  for (const q of texts) barText(px, W, S, q);
  return rgbPng(W, H, px);
}
/** the left half one colour, the right half another: a dark roof and a light yard, for what must be seen over both (#5537) */
function halvesPng(left, right, w = 240, h = 520) {
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) px.set(i % w < w / 2 ? left : right, i * 3);
  return rgbPng(w, h, px);
}
module.exports = { roofPng, halvesPng };
