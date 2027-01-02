/**
 * The pictures the scale bar's search is tried on, one set for the site and for the phone's app (#3557, #5634): drawn here, no real screenshot is kept in the
 * repository. `pngOf` — the same picture as a phone saves it: every way a PNG writes a row, 8 or 16 bits, with or without the transparent part.
 */
import { deflateSync } from "node:zlib";
import { BAR_GLYPHS } from "../src/modules/gutters/canvas/barGlyphs";
import { findScaleBar, stripsOfHeight, type Bar, type Strip } from "../src/modules/gutters/canvas/scaleBar";

export type C = readonly [number, number, number];
export const WHITE: C = [235, 235, 235], DARK: C = [28, 28, 28];
export class Pic {
  data: Uint8ClampedArray;
  constructor(public w = 900, public h = 1600, ground: C = [70, 92, 62], noise = 14) {
    this.data = new Uint8ClampedArray(w * h * 4);
    let s = 7;
    for (let i = 0; i < w * h; i++) {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      const n = ((s >> 8) % (noise * 2 + 1)) - noise;
      for (let k = 0; k < 3; k++) this.data[i * 4 + k] = ground[k]! + n;
      this.data[i * 4 + 3] = 255;
    }
  }
  box(x0: number, y0: number, x1: number, y1: number, c: C) {
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++) for (let k = 0; k < 3; k++) this.data[(y * this.w + x) * 4 + k] = c[k]!;
    return this;
  }
  /** a line 3 px thick with a tick `up` tall at each end; `rim` — the dark (light) edge round it; `tilt` — how many rows it falls to its right end */
  bar(x0: number, x1: number, y: number, { c = WHITE, rim = DARK, up = 24, right = up, tilt = 0 }: { c?: C; rim?: C | null; up?: number; right?: number; tilt?: number } = {}) {
    for (const [g, col] of [[3, rim], [0, c]] as const) {
      if (!col) continue;
      for (let x = x0 - 1; x <= x1 + 1; x++) { const yy = y + Math.round(((x - x0) / (x1 - x0)) * tilt); this.box(x - g, yy - 1 - g, x + g, yy + 1 + g, col); }
      if (up) this.box(x0 - 1 - g, y - up - g, x0 + 1 + g, y + g, col);
      if (right) this.box(x1 - 1 - g, y + tilt - right - g, x1 + 1 + g, y + tilt + g, col);
    }
    return this;
  }
  strips(): Strip[] {
    return stripsOfHeight(this.h).map((p) => ({ ...p, w: this.w, data: this.data.subarray(p.y0 * this.w * 4, (p.y0 + p.h) * this.w * 4) }));
  }
}
export const find = (p: Pic): Bar | null => {
  const g = findScaleBar(p.strips());
  for (;;) { const r = g.next(); if (r.done) return r.value; }
};
/** feet and metres on one line, as Google Maps draws on a phone: a tick up at the left end, one down at `inner`, the right end bare */
export const two = (x0: number, inner: number, x1: number, y: number, p = new Pic(), { first = -1, down = 24 } = {}) => {
  const tick = (x: number, dir: number, len: number, g: number, c: C) => p.box(x - 1 - g, Math.min(y, y + dir * len) - g, x + 1 + g, Math.max(y, y + dir * len) + g, c);
  for (const [g, c] of [[3, DARK], [0, WHITE]] as const) { p.box(x0 - 1 - g, y - 1 - g, x1 + 1 + g, y + 1 + g, c); tick(x0, first, 24, g, c); tick(inner, -first, down, g, c); }
  return p;
};
/** Apple Maps: equal light and dark pieces, a rim `rim` px thick round them, round ends */
export const strip = (x0: number, step: number, n: number, y: number, p = new Pic(), { light = [150, 152, 158], dark = [50, 51, 52], rim = [14, 14, 16], g = 3 }: { light?: C; dark?: C; rim?: C; g?: number } = {}) => {
  const r = 6, x1 = x0 + step * n - 1;
  for (let yy = y - r - g; yy <= y + r - 1 + g; yy++) for (let x = x0 - g; x <= x1 + g; x++) {
    const cx = Math.min(Math.max(x + 0.5, x0 + r), x1 + 1 - r), d = Math.hypot(x + 0.5 - cx, yy + 0.5 - y);
    if (d <= r + g) p.box(x, yy, x, yy, d > r ? rim : Math.floor((x - x0) / step) % 2 ? dark : light);
  }
  return p;
};

/** Google Earth's app on a phone: white, 3 px, a dark edge `rim` px thick all round, its left end at the picture's side */
export const edged = (p: Pic, x0: number, x1: number, y: number, { up = 20, rim = 2, right = up }: { up?: number; rim?: number; right?: number } = {}) => {
  for (const [g, c] of [[rim, [45, 45, 45]], [0, [250, 250, 250]]] as const) p.box(x0 - 1 - g, y - 1 - g, x1 + 1 + g, y + 1 + g, c).box(x0 - 1 - g, y - up - g, x0 + 1 + g, y, c).box(x1 - 1 - g, y - right - g, x1 + 1 + g, y, c);
  return p;
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** the `font`-th shape of a letter (12 × 16, 0..15) and its width ÷ height */
const shape = (c: string, font: number) => {
  const rows = BAR_GLYPHS.split("\n").filter((r) => r.startsWith(`${c} `)), [, a, d] = rows[font % rows.length]!.split(" ") as [string, string, string];
  const bits = [...d].map((x) => B64.indexOf(x).toString(2).padStart(6, "0")).join("");
  return { a: Number(a), v: Array.from({ length: 192 }, (_, i) => parseInt(bits.slice(i * 4, i * 4 + 4).padEnd(4, "0"), 2)) };
};
/** a map's words `tall` px high, their left top at `x`, `y`; `_` — a digit that cannot be seen; a dark edge round them, as maps draw */
export const words = (p: Pic, text: string, x: number, y: number, { tall = 22, font = 0, c = [250, 250, 250], rim = [40, 40, 40] }: { tall?: number; font?: number; c?: C; rim?: C | null } = {}) => {
  const low = (k: string) => "mмтуpes".includes(k) ? 0.74 : 1, ink = new Map<number, number>();
  let at = x;
  for (const k of text) {
    if (k === " ") { at += tall * 0.38; continue; }
    if (k === "_") { at += tall * 0.75; continue; }
    if (k === "i") { const w = Math.max(2, Math.round(tall * 0.12)); for (let j = Math.round(tall * 0.26); j < tall; j++) for (let i = 0; i < w; i++) ink.set((Math.round(y) + j) * p.w + Math.round(at) + i, 1); at += w + Math.max(2, tall * 0.1); continue; }
    const g = k === "." ? null : shape(k, font), down = k === "ф" ? 0.28 : k === "у" || k === "p" ? 0.26 : 0, h = Math.round(tall * (g ? low(k) + (k === "ф" ? 0.28 : down) : 0.14)), w = Math.max(2, Math.round(h * (g?.a ?? 1))), top = Math.round(y + tall * (1 + down) - h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const fx = Math.max(0, Math.min(11, ((i + 0.5) * 12) / w - 0.5)), fy = Math.max(0, Math.min(15, ((j + 0.5) * 16) / h - 0.5)), ix = Math.floor(fx), iy = Math.floor(fy), jx = Math.min(11, ix + 1), jy = Math.min(15, iy + 1), u = fx - ix, t = fy - iy;
      const q = (xx: number, yy: number) => (g ? g.v[yy * 12 + xx]! / 15 : 1);
      ink.set((top + j) * p.w + Math.round(at) + i, (q(ix, iy) * (1 - u) + q(jx, iy) * u) * (1 - t) + (q(ix, jy) * (1 - u) + q(jx, jy) * u) * t);
    }
    at += w + Math.max(2, tall * 0.1);
  }
  if (rim) for (const [i, k] of ink) if (k > 0.4) p.box((i % p.w) - 2, Math.floor(i / p.w) - 2, (i % p.w) + 2, Math.floor(i / p.w) + 2, rim);
  for (const [i, k] of ink) for (let n = 0; n < 3; n++) p.data[i * 4 + n] = p.data[i * 4 + n]! * (1 - k) + c[n]! * k;
  return p;
};

type Ways = { /** numbers a point has: 1 grey, 2 and its transparency, 3 colours, 4 and its transparency */ ch?: 1 | 2 | 3 | 4; bits?: 8 | 16; /** how a row is written, 0–4 */ how?: (y: number) => number; /** bytes in one IDAT */ piece?: number };
const chunk = (kind: string, d: Uint8Array) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(kind, 4, "latin1"); b.set(d, 8); return b; };
export function pngOf(s: Pick<Strip, "w" | "h" | "data">, { ch = 4, bits = 8, how = (y) => y % 5, piece = 8192 }: Ways = {}): Uint8Array {
  const wide = bits / 8, bpp = ch * wide, row = s.w * bpp, px = new Uint8Array(row * s.h), out = new Uint8Array((row + 1) * s.h);
  for (let i = 0; i < s.w * s.h; i++) for (let c = 0; c < ch; c++) {
    const at = (i * ch + c) * wide;
    px[at] = (ch === 2 && c === 1) || c === 3 ? 255 : s.data[i * 4 + c]!;
    if (wide === 2) px[at + 1] = (i * 7) & 255; // the finer half: not to be read
  }
  for (let y = 0; y < s.h; y++) {
    const f = how(y);
    out[y * (row + 1)] = f;
    for (let x = 0; x < row; x++) {
      const i = y * row + x, l = x >= bpp ? px[i - bpp]! : 0, t = y ? px[i - row]! : 0, c = x >= bpp && y ? px[i - row - bpp]! : 0, p = l + t - c;
      const near = Math.abs(p - l) <= Math.abs(p - t) && Math.abs(p - l) <= Math.abs(p - c) ? l : Math.abs(p - t) <= Math.abs(p - c) ? t : c;
      out[y * (row + 1) + 1 + x] = px[i]! - [0, l, t, (l + t) >> 1, near][f]!;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(s.w, 0); head.writeUInt32BE(s.h, 4); head[8] = bits; head[9] = [0, 4, 2, 6][ch - 1]!;
  const z = deflateSync(out), idat: Buffer[] = [];
  for (let i = 0; i < z.length; i += piece) idat.push(chunk("IDAT", z.subarray(i, i + piece)));
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("sRGB", new Uint8Array([0])), ...idat, chunk("IEND", new Uint8Array(0))]));
}
