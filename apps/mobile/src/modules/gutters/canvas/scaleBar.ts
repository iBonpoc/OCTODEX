/**
 * The scale bar of a map's screenshot found by the program itself (#3557, founder 25.12: «чтобы хотя бы он распознавал… что туда нужно поставить точки»).
 * Pure: pixels in, the two ends out — no AI, no network, nothing leaves the device. The number beside the bar is NOT read: a person enters it.
 * Two shapes are known:
 *  - a line with a tick at each end — Google Earth and Google Maps;
 *  - a bar of equal light and dark pieces — as Apple's MapKit draws it.
 * A bar found where there is none is worse than one missed, so everything a real bar has is required at once: it lies level near the top or the bottom, it
 * is thin, grey (no hue) and of one colour all along, both ticks are there, equal, on the same side and short, nothing closes them into a frame. Two
 * different bars that both pass — none is taken.
 */

/** a level strip of the picture, `y0` rows down from its top; RGBA */
export interface Strip { y0: number; w: number; h: number; data: Uint8ClampedArray }
/** the bar's ends, px of the picture */
export interface Bar { a: [number, number]; b: [number, number] }

/** the bar is looked for in this part of the picture from its top and from its bottom */
export const STRIP_PART = 0.25;
/** how much lighter (darker) than the picture on both sides of it the line is, of 255 */
const CONTRAST = 50;
/** how many rows from the line's own the picture must be another colour: the line is thinner than this */
const THIN = 7;
const MIN_LEN = 56;
const MAX_PART = 0.7;
/** grey: the spread of R, G, B */
const HUE = 40;
/** one colour all along: the spread of the middle 80 % of its points */
const EVEN = 36;
const TICK_MIN = 4;
const TICK_MAX = 48;
/** rows between two pauses */
const PAUSE = 16;

interface Lum { w: number; h: number; v: Uint8Array; hue: Uint8Array }

function* lumOf(s: Strip): Generator<void, Lum> {
  const n = s.w * s.h, v = new Uint8Array(n), hue = new Uint8Array(n), d = s.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = d[j]!, g = d[j + 1]!, b = d[j + 2]!;
    v[i] = (r * 77 + g * 150 + b * 29) >> 8;
    hue[i] = Math.max(r, g, b) - Math.min(r, g, b);
    if (i % (s.w * PAUSE) === 0) yield;
  }
  return { w: s.w, h: s.h, v, hue };
}

/** the spread of the middle 80 % */
function spread(xs: number[]): number {
  const s = [...xs].sort((p, q) => p - q);
  return s.length ? s[Math.floor(s.length * 0.9)]! - s[Math.floor(s.length * 0.1)]! : 255;
}

/** is there a colour `CONTRAST` further on `pol`'s other side within THIN rows, up (`dir` −1) or down */
function edge(l: Lum, x: number, y: number, dir: number, pol: number): boolean {
  const c = l.v[y * l.w + x]! * pol;
  for (let d = 2; d <= THIN; d++) {
    const yy = y + d * dir;
    if (yy < 0 || yy >= l.h) return false;
    if (c - l.v[yy * l.w + x]! * pol > CONTRAST) return true;
  }
  return false;
}

/** the tick standing on the line at its end `x`: its column and how far it goes up (`dir` −1) or down; null — none */
function tickAt(l: Lum, x: number, y: number, dir: number, pol: number, level: number): { x: number; len: number } | null {
  const cols: number[] = [];
  let len = 0;
  for (let c = Math.max(3, x - 5); c <= Math.min(l.w - 4, x + 5); c++) {
    let k = 0;
    // the line itself is up to a few rows thick: the tick counts from its middle, its sides are looked at from the third row on
    for (let d = 1; d <= TICK_MAX + 2; d++) {
      const i = (y + dir * d) * l.w + c;
      const more = (l.v[i]! - level) * pol; // a thin tick made smaller is sharper, or paler, than the line
      if (y + dir * d < 0 || y + dir * d >= l.h || more < -EVEN || more > EVEN * 2) break;
      if (d >= 3 && (l.v[i]! * pol - l.v[i - 3]! * pol < CONTRAST || l.v[i]! * pol - l.v[i + 3]! * pol < CONTRAST)) { k = 0; break; } // its colour goes on but it is no thin line: not a tick with an end
      k = d;
    }
    if (k < TICK_MIN) continue;
    if (k > len + 2) cols.length = 0;
    if (k >= len - 2) cols.push(c);
    len = Math.max(len, k);
  }
  return cols.length && len <= TICK_MAX ? { x: (cols[0]! + cols[cols.length - 1]!) / 2, len } : null;
}

/** the line `x0`–`x1` of row `y` as a bar with two ticks; null — it is a roof's edge, a road, a frame, an underlined word */
function bracket(l: Lum, y: number, x0: number, x1: number, pol: number): Bar | null {
  const at: number[] = [];
  let hued = 0;
  for (let x = x0 + 3; x <= x1 - 3; x++) {
    // a picture made smaller tilts or blurs the line by a row: the better of the two
    const i = y * l.w + x, j = y + 1 < l.h && l.v[i + l.w]! * pol > l.v[i]! * pol ? i + l.w : i;
    at.push(l.v[j]!);
    if (l.hue[j]! > HUE) hued++;
  }
  if (spread(at) > EVEN || hued > at.length * 0.1) return null;
  const level = [...at].sort((p, q) => p - q)[at.length >> 1]!;
  for (const dir of [-1, 1]) {
    const a = tickAt(l, x0, y, dir, pol, level), b = a && tickAt(l, x1, y, dir, pol, level);
    if (!a || !b) continue;
    const L = b.x - a.x;
    if (L < MIN_LEN || Math.abs(a.len - b.len) > Math.max(2, 0.25 * Math.max(a.len, b.len)) || Math.max(a.len, b.len) > L / 3) continue;
    // a frame (a window, a solar panel, a button) has its other side where the ticks end
    let closed = false;
    for (let d = Math.min(a.len, b.len) - 3; d <= Math.max(a.len, b.len) + 3 && !closed; d++) {
      const yy = y + dir * d;
      if (d < 4 || yy < 0 || yy >= l.h) continue;
      let on = 0;
      for (let x = x0 + 6; x <= x1 - 6; x++) if (Math.abs(l.v[yy * l.w + x]! - level) <= EVEN && (edge(l, x, yy, -1, pol) || edge(l, x, yy, 1, pol))) on++;
      closed = on > (x1 - x0 - 11) * 0.4;
    }
    if (!closed) return { a: [a.x, y], b: [b.x, y] };
  }
  return null;
}

/** equal light and dark pieces, four or more, in row `y` */
function pieces(l: Lum, y: number, out: Bar[]): void {
  const o = y * l.w;
  const runs: { x0: number; x1: number; v: number }[] = [];
  for (let x = 1, x0 = 0; x <= l.w; x++) {
    if (x < l.w && Math.abs(l.v[o + x]! - l.v[o + x0]!) <= 14) continue;
    if (x - x0 >= 9) {
      const m = (x0 + x) >> 1;
      if (l.hue[o + m]! <= HUE) runs.push({ x0, x1: x - 1, v: l.v[o + m]! });
    }
    x0 = x;
  }
  for (let i = 0; i + 3 < runs.length; ) {
    let j = i + 1;
    const r0 = runs[i]!, r1 = runs[i + 1]!, step = r1.x0 - r0.x0, tol = Math.max(2, step * 0.06);
    while (
      j < runs.length && runs[j]!.x0 - runs[j - 1]!.x1 <= 5 && Math.abs(runs[j]!.x1 - runs[j]!.x0 + 1 - step) <= tol + 3 &&
      Math.abs(runs[j]!.x0 - r0.x0 - step * (j - i)) <= tol && Math.abs(runs[j]!.v - ((j - i) % 2 ? r1 : r0).v) <= 16
    ) j++;
    const n = j - i, last = runs[j - 1]!, L = last.x1 - r0.x0 + 1;
    if (n >= 4 && n <= 10 && Math.abs(r0.v - r1.v) >= 90 && Math.abs(r0.x1 - r0.x0 + 1 - step) <= tol + 3 && L >= MIN_LEN && L <= l.w * MAX_PART) {
      // how tall it is: the same colours up and down in the middle of every piece, then another one under and over all of it
      const same = (yy: number) => yy >= 0 && yy < l.h && runs.slice(i, j).every((r) => Math.abs(l.v[yy * l.w + ((r.x0 + r.x1) >> 1)]! - r.v) <= 16);
      let up = y, dn = y;
      while (y - up < 30 && same(up - 1)) up--;
      while (dn - y < 30 && same(dn + 1)) dn++;
      const tall = dn - up + 1;
      if (tall >= 3 && tall <= Math.min(26, step / 2)) out.push({ a: [r0.x0 - 0.5, y], b: [last.x1 + 0.5, y] });
    }
    i = n > 1 ? j - 1 : i + 1;
  }
}

/** the bars of one strip, in the strip's own rows — a pause every few rows, so the screen lives meanwhile */
function* barsOf(s: Strip): Generator<void, Bar[]> {
  const l = yield* lumOf(s);
  const out: Bar[] = [];
  const most = l.w * MAX_PART;
  for (let y = 2; y < l.h - 2; y++) {
    if (y % PAUSE === 0) yield;
    for (const pol of [1, -1]) {
      // the row or the one under it: see `bracket`
      let x0 = -1, last = -1, on = 0;
      for (let x = 0; x <= l.w; x++) {
        const hit = x < l.w && ((edge(l, x, y, -1, pol) && edge(l, x, y, 1, pol)) || (y + 3 < l.h && edge(l, x, y + 1, -1, pol) && edge(l, x, y + 1, 1, pol)));
        if (hit) { if (x0 < 0) { x0 = x; on = 0; } last = x; on++; continue; }
        if (x0 < 0 || (x < l.w && x - last <= 6)) continue;
        const L = last - x0 + 1;
        if (L >= MIN_LEN - 6 && L <= most && on >= L * 0.92) { const b = bracket(l, y, x0, last, pol); if (b) out.push(b); }
        x0 = -1;
      }
    }
    pieces(l, y, out);
  }
  return out.map((b) => ({ a: [b.a[0], b.a[1] + s.y0], b: [b.b[0], b.b[1] + s.y0] }));
}

/** the picture's scale bar; null — none, or not sure. Every `next()` is a few milliseconds of work */
export function* findScaleBar(strips: readonly Strip[]): Generator<void, Bar | null> {
  const all: Bar[] = [];
  for (const s of strips) all.push(...(yield* barsOf(s)));
  if (!all.length) return null;
  const len = (b: Bar) => b.b[0] - b.a[0];
  const top = all.reduce((p, q) => (len(q) > len(p) ? q : p));
  // one bar says it many times: each of its rows, the light line and its dark rim, the shorter one of feet and metres drawn together
  if (!all.every((b) => b.a[0] >= top.a[0] - 12 && b.b[0] <= top.b[0] + 12 && Math.abs(b.a[1] - top.a[1]) <= 14)) return null;
  const same = all.filter((b) => b.a[0] - top.a[0] <= 12 && top.b[0] - b.b[0] <= 12).sort((p, q) => len(p) - len(q));
  return same[same.length >> 1]!;
}
