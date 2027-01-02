/**
 * The scale bar of a map's screenshot found by the program itself (#3557, founder 25.12: «чтобы хотя бы он распознавал… что туда нужно поставить точки»).
 * Pure: pixels in, the two ends out — no AI, no network, nothing leaves the device. The number beside it is read by canvas/barNumber.ts, a person confirms it.
 * Three shapes are known, each from a real screenshot:
 *  - a line with a tick at each end — Google Earth. Its phone app draws it white with a thin dark edge all round, over the map's lower panel, so higher than the
 *    others: with that edge it is known over anything, a white wall as well (`outlined`, #5634).
 *  - feet and metres on one line — Google Maps on a phone: one end is shared and has no tick, each of the two has its own tick at its other end, on its own
 *    side of the line. Both numbers are round (1, 2 or 5 and noughts), so the shorter can be only one of four parts of the longer (`PAIRS`) — that both proves
 *    the bar and tells which tick is which.
 *  - a strip of equal light and dark pieces inside a thin rim — Apple Maps (shown there only while the map is being zoomed). Numbers stand over every joint,
 *    the whole length is the last one (`last`).
 * A bar found where there is none is worse than one missed, so everything a real bar has is required at once: it lies level near the top or the bottom, it
 * is thin, grey (no hue) and of one colour all along, both ticks are there, equal, on the same side and short, nothing closes them into a frame. Two
 * different bars that both pass — none is taken.
 */

/** a level strip of the picture, `y0` rows down from its top; RGBA */
export interface Strip { y0: number; w: number; h: number; data: Uint8ClampedArray; /** above this row of it only an outlined bar is looked for */ from?: number }
/** the bar's ends, px of the picture */
export interface Bar { a: [number, number]; b: [number, number]; /** feet and metres on one line: where each of them begins; `b` is the end of both, `a` — the longer's */ from?: { ft: [number, number]; m: [number, number]; /** metres' number ÷ feet's number */ mPerFt: number }; /** numbers go from 0 along it: the last one is the whole length */ last?: true; /** white, dark all round it: surer than a plain one without */ edged?: true; /** darker than the picture */ dark?: true; /** Google Earth's: one white line with a dark edge, one unit — its picture is a camera's, not a map's (planSide.ts, the height of the storey) */ earth?: true }

/** the bar is looked for in this part of the picture from its top and from its bottom */
export const STRIP_PART = 0.25;
/** an outlined one — in this part from the bottom: Google Earth's stands over the panel of a place */
const OUTLINED_PART = 0.4;
/** the rows of a picture `h` tall the search needs: its top and its bottom */
export const stripsOfHeight = (h: number): { y0: number; h: number; from?: number }[] => {
  const top = Math.floor(h * STRIP_PART), low = Math.floor(h * OUTLINED_PART);
  return [{ y0: 0, h: top }, { y0: h - low, h: low, from: low - top }];
};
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
/** how far a point of one colour may be from it after a JPEG */
const NOISE = 26;
const TICK_MIN = 4;
const TICK_MAX = 48;
/** rows between two pauses: a phone's engine is some ten times slower than a browser's, 16 rows held it for up to 60 ms (#5634) */
const PAUSE = 2;

const FT = 0.3048;
/** how much of the longer the shorter is, and which is the longer, when both are 1, 2 or 5 and noughts: 1 m of 5 ft, 5 m of 20 ft; 1 ft of 0.5 m, 5 ft of 2 m */
const PAIRS: readonly { part: number; long: "ft" | "m" }[] = [{ part: 0.2 / FT, long: "ft" }, { part: 0.5 / (2 * FT), long: "ft" }, { part: FT / 0.5, long: "m" }, { part: (5 * FT) / 2, long: "m" }];
/** how many metres the bar's metres say for one foot its feet say: 5 ft and 1 m — 0.2. A part and which is the longer have one such number (10 ft and 2 m are the same) */
const mPerFt = (part: number, long: "ft" | "m") => Math.round((long === "ft" ? part * FT : FT / part) * 100) / 100;
/** how far the tick may be from it: less than half the way between two of them */
const PART_OFF = 0.018;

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
    if (!closed) return { a: [a.x, y], b: [b.x, y], ...(pol < 0 ? { dark: true } : null) };
  }
  return pair(l, y, x0, x1, pol, level);
}

/** feet and metres on the line `x0`–`x1` of row `y`: a tick at its left end, the other one inside on the other side, the right end bare */
function pair(l: Lum, y: number, x0: number, x1: number, pol: number, level: number): Bar | null {
  const near = (x: number, yy: number) => yy >= 0 && yy < l.h && Math.abs(l.v[yy * l.w + x]! - level) <= EVEN;
  const mid = (x0 + x1) >> 1;
  let up = 0, dn = 0;
  while (up < THIN && near(mid, y - up - 1)) up++;
  while (dn < THIN && near(mid, y + dn + 1)) dn++;
  const thick = up + dn + 1, c = Math.round(y + (dn - up) / 2);
  let end = Math.min(l.w - 1, x1 + 3);
  while (end > mid && !near(end, c)) end--;
  end -= (thick - 1) / 2; // a tick is measured by its middle, the bare end is half the line's thickness further
  for (const dir of [-1, 1]) {
    const a = tickAt(l, x0, c, dir, pol, level);
    if (!a || tickAt(l, x0, c, -dir, pol, level) || tickAt(l, x1, c, dir, pol, level) || tickAt(l, x1, c, -dir, pol, level)) continue;
    const L = end - a.x;
    if (L < MIN_LEN || a.len > L / 3) continue;
    for (const { part, long } of PAIRS) {
      const b = tickAt(l, Math.round(end - part * L), c, -dir, pol, level);
      if (!b || Math.abs((end - b.x) / L - part) > Math.max(PART_OFF, 1 / L) || Math.abs(a.len - b.len) > Math.max(2, 0.25 * Math.max(a.len, b.len))) continue;
      const far: [number, number] = [a.x, c], close: [number, number] = [b.x, c];
      return { a: far, b: [end, c], from: { ...(long === "ft" ? { ft: far, m: close } : { ft: close, m: far }), mPerFt: mPerFt(part, long) } };
    }
  }
  return null;
}

/** the line's own white, and how far from a point of it its dark edge begins and may still be */
const WHITE = 200;
const RIM = [2, 3, 4] as const;
/** the white lines of row `y` with a dark edge over, under, at both ends and along both ticks: what is behind them does not matter */
function outlined(l: Lum, y: number): Bar[] {
  const out: Bar[] = [], o = y * l.w;
  const rim = (i: number, step: number) => { const c = l.v[i]! - CONTRAST; return l.v[i + step * RIM[0]]! < c || l.v[i + step * RIM[1]]! < c || l.v[i + step * RIM[2]]! < c; };
  const white = (i: number) => l.v[i]! >= WHITE && l.hue[i]! <= HUE;
  if (y < TICK_MAX + 6 || y + 5 >= l.h) return out;
  for (let x = 5, x0 = -1, last = -1; x < l.w - 4; x++) {
    const i = o + x;
    if (white(i) && rim(i, l.w) && rim(i, -l.w)) { if (x0 < 0) x0 = x; last = x; continue; }
    if (x0 < 0 || (x - last <= 2 && x < l.w - 5)) continue;
    const from = x0, to = last;
    x0 = -1;
    if (to - from + 1 < MIN_LEN - 6 || to - from + 1 > l.w * MAX_PART) continue;
    const at: number[] = [];
    for (let q = from + 3; q <= to - 3; q++) at.push(l.v[o + q]!);
    if (spread(at) > EVEN) continue;
    const level = [...at].sort((p, q) => p - q)[at.length >> 1]!;
    // a tick: white, dark at once on both its sides, up to its dark end
    const tick = (end: number) => {
      const cols: number[] = [];
      let len = 0;
      for (let c = Math.max(4, end - 5); c <= Math.min(l.w - 5, end + 5); c++) {
        let k = 0;
        for (let d = 1; d <= TICK_MAX + 2; d++) {
          const j = o - d * l.w + c;
          if (!white(j) || Math.abs(l.v[j]! - level) > EVEN || (d >= 4 && !(rim(j, 1) && rim(j, -1)))) break;
          k = d;
        }
        // its end is dark as well: a window's trim goes on into the wide white over it
        if (k < TICK_MIN * 2 || ![1, 2, 3, 4].some((d) => l.v[o - (k + d) * l.w + c]! < level - CONTRAST)) continue;
        if (k > len + 2) cols.length = 0;
        if (k >= len - 2) cols.push(c);
        len = Math.max(len, k);
      }
      return cols.length && len <= TICK_MAX ? { x: (cols[0]! + cols[cols.length - 1]!) / 2, len } : null;
    };
    const a = tick(from), b = a && tick(to);
    if (!a || !b || Math.abs(a.len - b.len) > Math.max(2, 0.25 * Math.max(a.len, b.len)) || Math.max(a.len, b.len) > (b.x - a.x) / 3) continue;
    // past its ends — its edge, not the line going on
    if (!rim(o + Math.round(a.x), -1) || !rim(o + Math.round(b.x), 1)) continue;
    // a frame: its other side is such a line too
    let closed = false;
    for (let d = Math.min(a.len, b.len) - 3; d <= Math.max(a.len, b.len) + 3 && !closed; d++) {
      let on = 0;
      for (let q = from + 6; q <= to - 6; q++) { const j = o - d * l.w + q; if (white(j) && rim(j, l.w) && rim(j, -l.w)) on++; }
      closed = on > (to - from - 11) * 0.6;
    }
    if (!closed) out.push({ a: [a.x, y], b: [b.x, y], edged: true });
  }
  return out;
}

/** the row `y` as the middle of a strip of equal light and dark pieces, a thin rim of one colour all round it */
function pieces(l: Lum, y: number): Bar | null {
  const o = y * l.w, v = (x: number, yy: number) => l.v[yy * l.w + x]!;
  const runs: { x0: number; x1: number; v: number }[] = [];
  for (let x = 1, x0 = 0, sum = l.v[o]!; x <= l.w; x++) {
    // a kept photo is a JPEG: every point is off its colour by some, their mean is not
    if (x < l.w && Math.abs(l.v[o + x]! - sum / (x - x0)) <= NOISE) { sum += l.v[o + x]!; continue; }
    if (x - x0 >= 12 && l.hue[o + ((x0 + x) >> 1)]! <= HUE) runs.push({ x0, x1: x - 1, v: sum / (x - x0) });
    x0 = x;
    sum = l.v[o + x]!;
  }
  for (let i = 0; i + 2 < runs.length; i++) {
    const r0 = runs[i]!, r1 = runs[i + 1]!, step = r1.x0 - r0.x0, tol = Math.max(3, step * 0.04);
    if (Math.abs(r0.v - r1.v) < 80 || step < MIN_LEN / 3) continue;
    let j = i + 1;
    while (j < runs.length && runs[j]!.x0 - runs[j - 1]!.x1 <= 5 && Math.abs(runs[j]!.x1 - runs[j]!.x0 + 1 - step) <= tol && Math.abs(runs[j]!.x0 - r0.x0 - step * (j - i)) <= tol && Math.abs(runs[j]!.v - ((j - i) % 2 ? r1 : r0).v) <= 14) j++;
    const n = j - i, x0 = r0.x0, x1 = runs[j - 1]!.x1, L = x1 - x0 + 1;
    if (n < 3 || n > 6 || Math.abs(r0.x1 - x0 + 1 - step) > tol || L < MIN_LEN || L > l.w * MAX_PART) continue;
    // how tall: the pieces' own colours in the middle of every one of them
    const mids = runs.slice(i, j), same = (yy: number) => yy >= 0 && yy < l.h && mids.every((r) => { let sum = 0; for (let d = -4; d <= 4; d++) sum += v(((r.x0 + r.x1) >> 1) + d, yy); return Math.abs(sum / 9 - r.v) <= NOISE; });
    let up = y, dn = y;
    while (y - up < 26 && same(up - 1)) up--;
    while (dn - y < 26 && same(dn + 1)) dn++;
    const tall = dn - up + 1;
    if (y !== (up + dn) >> 1 || tall < 4 || tall > Math.min(26, step / 2) || up < THIN + 3 || dn + THIN + 3 >= l.h || x0 < 4 || x1 + 4 >= l.w) continue;
    // the rim: one colour over, under and at both ends, darker (or lighter) than both pieces; past it — the picture again. It is as thin as 2 px, its
    // edges blurred: the furthest of three points is its colour
    const cols: number[] = [];
    for (let x = x0 + tall; x <= x1 - tall; x += 2) cols.push(x);
    const rimOf = (sign: number) => {
      const far = (f: (d: number) => number) => Math.max(f(1) * sign, f(2) * sign, f(3) * sign) * sign;
      const all = [...cols.flatMap((x) => [far((d) => v(x, up - d)), far((d) => v(x, dn + d))]), far((d) => v(x0 - d, y)), far((d) => v(x1 + d, y))], c = [...all].sort((p, q) => p - q)[all.length >> 1]!;
      return (c - r0.v) * sign >= 20 && (c - r1.v) * sign >= 20 && all.filter((q) => Math.abs(q - c) > NOISE).length <= all.length * 0.05 ? c : null;
    };
    const c = rimOf(-1) ?? rimOf(1);
    if (c === null) continue;
    const past = (from: number, dir: number) => cols.filter((x) => { for (let d = 3; d <= THIN + 2; d++) if (Math.abs(v(x, from + dir * d) - c) >= 20) return true; return false; }).length >= cols.length * 0.9;
    if (past(up, -1) && past(dn, 1)) return { a: [x0 - 0.5, y], b: [x1 + 0.5, y], last: true };
  }
  return null;
}

/** the bars of one strip, in the strip's own rows — a pause every few rows, so the screen lives meanwhile */
function* barsOf(s: Strip): Generator<void, Bar[]> {
  const l = yield* lumOf(s);
  const out: Bar[] = [];
  const most = l.w * MAX_PART;
  for (let y = 2; y < l.h - 2; y++) {
    if (y % PAUSE === 0) yield;
    out.push(...outlined(l, y));
    if (y < (s.from ?? 0)) continue;
    const strip = pieces(l, y);
    if (strip) out.push(strip);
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
  }
  const down = (q: [number, number]): [number, number] => [q[0], q[1] + s.y0];
  return out.map((b) => ({ ...b, a: down(b.a), b: down(b.b), ...(b.from ? { from: { ft: down(b.from.ft), m: down(b.from.m), mPerFt: b.from.mPerFt } } : null) }));
}

/** 1, 2 or 5 and noughts — what a map writes at its bar; null — it writes no such number */
const round125 = (n: number): number | null => {
  const ten = 10 ** Math.floor(Math.log10(n) + 0.005), v = [1, 2, 5, 10].map((d) => d * ten).find((q) => Math.abs(n / q - 1) < 0.01);
  return n > 0 && v !== undefined ? Number(v.toPrecision(1)) : null;
};
/** a map's bar has no number under this */
const LEAST = 0.5;
/**
 * The number entered on a bar of feet and metres against its other tick (#5515, founder 26.12: «написано 10 метров, но я случайно вбил 10 фут»): both of its
 * numbers are round, so were the entered one the other unit's, the picked unit's number would be this — it is on the bar or it is not, the person sees.
 * Null — it may only be the unit picked, or is of neither: nothing is made up.
 */
export function unitDoubt(mPerFt: number, n: number, unit: "ft" | "m"): { n: number; mine: number } | null {
  const own = round125(n), mine = own && round125(unit === "ft" ? n / mPerFt : n * mPerFt);
  return own && mine && mine >= LEAST ? { n: own, mine } : null;
}
/** how far an end of the line may stand from its tick to be that bar still, of the line's length */
const STRAY = 0.05;
/** does the line still stand on the bar's ticks: put right by hand — yes, taken to another thing — no, the bar says nothing of its length */
export const onTicks = (line: { a: readonly [number, number]; b: readonly [number, number] }, a: readonly [number, number], b: readonly [number, number]): boolean => {
  const off = (p: readonly [number, number], q: readonly [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  return Math.max(off(line.a, a), off(line.b, b)) <= off(a, b) * STRAY;
};

/** the picture's scale bar; null — none, or not sure. Every `next()` is a few milliseconds of work */
export function* findScaleBar(strips: readonly Strip[]): Generator<void, Bar | null> {
  let all: Bar[] = [];
  for (const s of strips) all.push(...(yield* barsOf(s)));
  if (!all.length) return null;
  const rimmed = all.filter((b) => b.edged);
  // a roof's edge that looks like a bar does not argue with one drawn with an edge; what proves itself otherwise (two units, equal pieces), and the dark line
  // of a bar whose white rim this is, is kept: two different ones — none is taken
  const near = (p: Bar, q: Bar) => Math.abs(p.a[1] - q.a[1]) <= 14 && Math.abs(p.a[0] - q.a[0]) <= 12 && Math.abs(p.b[0] - q.b[0]) <= 12;
  if (rimmed.length) all = all.filter((b) => b.edged || b.from || b.last || (b.dark && rimmed.some((e) => near(b, e))));
  const len = (b: Bar) => b.b[0] - b.a[0];
  const top = all.reduce((p, q) => (len(q) > len(p) ? q : p));
  // one bar says it many times: each of its rows, the light line and its dark rim, a shorter one of the two units
  if (!all.every((b) => b.a[0] >= top.a[0] - 12 && b.b[0] <= top.b[0] + 12 && Math.abs(b.a[1] - top.a[1]) <= 14)) return null;
  const same = all.filter((b) => !!b.from === !!top.from && b.last === top.last && b.a[0] - top.a[0] <= 12 && top.b[0] - b.b[0] <= 12).sort((p, q) => len(p) - len(q));
  const middle = (bs: Bar[]) => bs[bs.length >> 1];
  // a white line in a dark rim, or a dark one in a white rim: the line is the inner of the two
  const white = middle(same.filter((b) => b.edged)), black = middle(same.filter((b) => !b.edged && b.dark));
  const chosen = white && black ? (len(white) <= len(black) ? white : black) : middle(same)!;
  const { edged, dark: _d, ...bar } = chosen;
  const last = strips[strips.length - 1]!; // (Google Earth writes it at the bottom)
  return edged && !bar.from && !bar.last && bar.a[1] > (last.y0 + last.h) / 2 ? { ...bar, earth: true } : bar;
}
