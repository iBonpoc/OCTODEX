/**
 * A map's number on the drawn roof (#5634): the words by the shapes the app reads them by (canvas/barGlyphs.ts), white with a dark edge. `text` at `x`, `y` of the
 * picture's 240 × 520, `tall` high. Shared by the specs that need a number beside the scale bar.
 */
const fs = require("fs"), path = require("path");
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const rows = fs.readFileSync(path.join(__dirname, "../src/modules/gutters/canvas/barGlyphs.ts"), "utf8").split("`")[1].split("\n");
const shape = (c) => {
  const [, a, d] = rows.find((r) => r.startsWith(c + " ")).split(" "), bits = [...d].map((x) => B64.indexOf(x).toString(2).padStart(6, "0")).join("");
  return { a: Number(a), v: Array.from({ length: 192 }, (_, i) => parseInt(bits.slice(i * 4, i * 4 + 4).padEnd(4, "0"), 2)) };
};
/** draws on `px` — the RGB points of a picture `W` wide, `S` of them to one of the picture's own */
exports.barText = (px, W, S, { text, x, y, tall = 9 }) => {
  const T = tall * S, ink = [];
  let at = x * S;
  for (const k of text) {
    if (k === " ") { at += T * 0.38; continue; }
    const g = shape(k), h = Math.round(T * (k === "m" ? 0.74 : 1)), w = Math.max(2, Math.round(h * g.a));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ink.push([Math.round(at) + i, Math.round(y * S + T - h) + j, g.v[Math.min(15, Math.floor((j * 16) / h)) * 12 + Math.min(11, Math.floor((i * 12) / w))] / 15]);
    at += w + Math.max(2, T * 0.1);
  }
  for (const [X, Y, q] of ink) if (q > 0.4) for (let j = -2; j <= 2; j++) px.fill(30, ((Y + j) * W + X - 2) * 3, ((Y + j) * W + X + 3) * 3);
  for (const [X, Y, q] of ink) for (let n = 0; n < 3; n++) { const i = (Y * W + X) * 3 + n; px[i] = Math.round(px[i] * (1 - q) + 245 * q); }
};
