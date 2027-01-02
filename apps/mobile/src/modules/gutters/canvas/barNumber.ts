/**
 * The number a map writes at its scale bar («20 ft», «5 m», «10 м», «20 фут.», «20 pies») read from the same points the bar was found in (#5634, founder
 * 01.01.2027: «если приложение распознало… оно пишет… и я нажимаю чисто окей. Если не распознало, то поле пустое»). Pure, on the device, nothing is sent.
 * A wrong number makes a wrong house, an empty field only asks. So everything a map's number has is required at once:
 *  - it stands where that map writes it: Google Earth's app — over the line, from its left end; Google Maps in a browser — in the line's row, right before it;
 *    Google Maps' app — feet over the line and metres under it, both to the common end, and the two agree;
 *  - the line's own colour, digits of one height on one base line, a space, a unit — and nothing else of that colour beside them: a point («0.5 m»), a stick
 *    («1 mi»), another digit make it another number;
 *  - a number that map writes; every letter sure of itself, a lone digit more so. Two readings that differ — none.
 */
import { BAR_GLYPHS } from "./barGlyphs";
import type { Bar, Strip } from "./scaleBar";

export interface BarRead { n: number; unit: "ft" | "m"; /** where it begins, px of the picture from its left side */ x: number }

/** a letter's shape is compared at this size */
const W = 12, H = 16;
/** how far from the line's own colour a letter's points may be: read at each, the best of every place is taken */
const LEVELS = [10, 16, 24, 35, 55, 75, 95, 120] as const;
/** how alike a letter must be to its shape (1 — the same), all of them on the average, and a digit that stands alone: half a nought is a «3» */
const LIKE = 0.7;
const LIKE_ALL = 0.8;
const LIKE_ONE = 0.9;
/** …where its own place says that no other stood before it */
const LIKE_FROM = 0.84;
/** how much more alike than the next digit; where the number may be any — more */
const SURER = 0.03;
const SURER_ANY = 0.05;
/** numbers of Google Maps' bar: 1, 2 and 5 with noughts — so a number whose first digit was not seen is none of them. Google Earth writes any («9 м») */
const ROUND = /^[125]0{0,3}$/;
const ANY = /^[1-9]\d{0,2}$/;
const DIGIT = /^\d$/;
/** the gaps of a number, of a digit's height: between two digits; before the unit — a space, but not a digit more (0.73 on an iPhone); more after a narrow «1»; inside the unit; inside «pies», its «i» left out */
const GAP = { digit: 0.5, space: 0.15, unit: 0.8, one: 0.12, letter: 0.35, stick: 0.65 };
/** where Google Earth's number begins, from the line's left end, of its height: 0.9–1.06 on the founder's iPhone; a house's number runs up to 0.3, a second digit begins at 1.4 */
const FROM = [0.6, 1.15] as const;

/** more shapes than this round one bar — a ground of letters' colour and size: not read */
const MOST = 700;
/** rows between two pauses */
const PAUSE = 8;

interface Shape { c: string; a: number; v: Float32Array }
interface Box { x0: number; x1: number; y0: number; y1: number; /** the level it was seen at */ at: number }
interface Glyph extends Box { c: string; s: number; /** the next digit's likeness */ next: number }

/** taken off its mean and made of one length: then the sum of products is the likeness */
function even(v: Float32Array): Float32Array {
  let m = 0, n = 0;
  for (const x of v) m += x / v.length;
  for (let i = 0; i < v.length; i++) { v[i] = v[i]! - m; n += v[i]! * v[i]!; }
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] = v[i]! / n;
  return v;
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let shapes: Shape[] | null = null;
function allShapes(): Shape[] {
  return (shapes ??= BAR_GLYPHS.split("\n").map((row) => {
    const [c, a, d] = row.split(" ") as [string, string, string], v = new Float32Array(W * H);
    // 4 bits a point: three points in two signs of 6 bits
    for (let i = 0; i < v.length; i++) { const bit = i * 4, k = bit % 6, two = (B64.indexOf(d[(bit / 6) | 0]!) << 6) | Math.max(0, B64.indexOf(d[((bit / 6) | 0) + 1] ?? "A")); v[i] = (two >> (8 - k)) & 15; }
    return { c, a: Math.log(Number(a)), v: even(v) };
  }));
}

/** as a map's number would have it: letters that are one shape when their size is not known */
const SAME: Record<string, string> = { M: "м", T: "т", y: "у", Y: "у", S: "s", o: "0", O: "0", о: "0" };

function name(v: Float32Array, wide: number): { c: string; s: number; next: number } | null {
  even(v);
  const best = new Map<string, number>();
  for (const t of allShapes()) {
    const off = Math.abs(wide - t.a);
    if (off > 0.45) continue;
    let s = -0.35 * off;
    for (let i = 0; i < v.length; i++) s += v[i]! * t.v[i]!;
    const c = SAME[t.c] ?? t.c;
    if (s > (best.get(c) ?? -1)) best.set(c, s);
  }
  let c = "", s = -1, next = -1;
  for (const [k, q] of best) if (q > s) { c = k; s = q; }
  for (const [k, q] of best) if (k !== c && q > next && DIGIT.test(k)) next = q;
  return c ? { c, s, next } : null;
}

/** the letters round the bar, each place once — at the level it is most like a letter */
function* lettersOf(s: Strip, b: Bar): Generator<void, { letters: Glyph[]; /** everything of that colour, a letter or not */ marks: Box[] }> {
  const { a, b: e } = b, by = Math.round(a[1] - s.y0), ax = Math.round(a[0]), bx = Math.round(e[0]), d = s.data;
  const lum = (x: number, y: number) => { const j = (y * s.w + x) * 4; return (d[j]! * 77 + d[j + 1]! * 150 + d[j + 2]! * 29) >> 8; };
  const row = (dy: number) => { const q: number[] = []; if (by + dy >= 0 && by + dy < s.h) for (let x = ax + 4; x < bx - 4; x++) q.push(lum(x, by + dy)); q.sort((p, r) => p - r); return q[q.length >> 1] ?? NaN; };
  let level = row(0);
  // light or dark — by what lies close round the line, its own edge: a white one with a dark edge may stand on a white roof
  const round = [-7, -6, -5, -4, -3, 3, 4, 5, 6, 7].map(row).filter((v) => v >= 0);
  const pol = level - Math.min(level, ...round) >= Math.max(level, ...round) - level ? 1 : -1;
  // the line may be thinner than a letter's stroke: its purest row, and a dark one is darker still
  for (const dy of [-2, -1, 1, 2]) { const v = row(dy); if ((v - level) * pol > 0) level = v; }
  if (pol < 0) level = Math.max(20, level - 40);

  const X0 = Math.max(0, ax - 190), X1 = Math.min(s.w, bx + 110), Y0 = Math.max(0, by - 62), Y1 = Math.min(s.h, by + 62), w = X1 - X0, h = Y1 - Y0;
  // how far every point is from the letters' colour, on the picture's side
  const far = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) far[y * w + x] = Math.max(0, Math.min(255, (level - lum(X0 + x, Y0 + y)) * pol)); if (y % PAUSE === 0) yield; }
  const out: Glyph[] = [], marks: Box[] = [];
  const stack: number[] = [];
  let named = 0;
  for (const [lv, max] of LEVELS.entries()) {
    const seen = new Uint8Array(w * h); // 1 — of the letter now looked at, 2 — done
    for (let i = 0; i < far.length; i++) {
      if (i % (w * PAUSE) === 0) yield;
      if (seen[i] || far[i]! >= max) continue;
      const own: number[] = [];
      let x0 = w, x1 = 0, y0 = h, y1 = 0;
      stack.push(i);
      seen[i] = 1;
      while (stack.length) {
        const k = stack.pop()!, x = k % w, y = (k - x) / w;
        own.push(k);
        if (own.length % 2048 === 0) yield; // a white roof is one such shape
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const q = yy * w + xx;
          if (!seen[q] && far[q]! < max) { seen[q] = 1; stack.push(q); }
        }
      }
      const gw = x1 - x0 + 1, gh = y1 - y0 + 1, box = { x0: x0 + X0, x1: x1 + X0, y0: y0 + Y0 + s.y0, y1: y1 + Y0 + s.y0, at: lv };
      if (own.length >= 3 && gh <= 52) marks.push(box);
      if (gh >= 6 && gh <= 52 && gw >= 2 && gw <= gh * 1.9 && own.length >= 8) {
        // its own points and the half-toned ones beside them, 0..1; then 12 × 16
        const g = new Float32Array(gw * gh), soft = Math.min(215, max * 1.7);
        for (const k of own) {
          const x = k % w, y = (k - x) / w;
          for (let yy = Math.max(y0, y - 1); yy <= Math.min(y1, y + 1); yy++) for (let xx = Math.max(x0, x - 1); xx <= Math.min(x1, x + 1); xx++) g[(yy - y0) * gw + xx - x0] = Math.max(0, 1 - far[yy * w + xx]! / soft);
        }
        const v = new Float32Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const fx = Math.max(0, Math.min(gw - 1, ((x + 0.5) * gw) / W - 0.5)), fy = Math.max(0, Math.min(gh - 1, ((y + 0.5) * gh) / H - 0.5));
          const ix = Math.floor(fx), iy = Math.floor(fy), jx = Math.min(gw - 1, ix + 1), jy = Math.min(gh - 1, iy + 1), u = fx - ix, t = fy - iy;
          v[y * W + x] = (g[iy * gw + ix]! * (1 - u) + g[iy * gw + jx]! * u) * (1 - t) + (g[jy * gw + ix]! * (1 - u) + g[jy * gw + jx]! * u) * t;
        }
        const r = name(v, Math.log(gw / gh));
        if (r && r.s >= 0.5) out.push({ ...box, ...r });
        if (++named % 4 === 0) yield;
        if (named > MOST) return { letters: [], marks };
      }
      for (const k of own) seen[k] = 2;
    }
  }
  // one letter was met at several levels
  out.sort((p, q) => q.s - p.s);
  const kept: Glyph[] = [];
  for (const g of out) {
    const same = kept.find((k) => Math.min(k.x1, g.x1) - Math.max(k.x0, g.x0) + 1 > 0.5 * Math.min(k.x1 - k.x0 + 1, g.x1 - g.x0 + 1) && Math.min(k.y1, g.y1) - Math.max(k.y0, g.y0) + 1 > 0.5 * Math.min(k.y1 - k.y0 + 1, g.y1 - g.y0 + 1));
    if (!same) kept.push(g);
    // an «m» cut by the light behind it is an «n» and a stick: the whole letter is taken
    else if (g.s >= LIKE_ALL && g.s > same.s - 0.08 && g.x0 <= same.x0 && g.x1 >= same.x1 && g.x1 - g.x0 > (same.x1 - same.x0) * 1.3 && !DIGIT.test(g.c)) kept[kept.indexOf(same)] = g;
    // the same place, another digit nearly as like: not sure which
    else if (same.c !== g.c && DIGIT.test(g.c) && DIGIT.test(same.c)) same.next = Math.max(same.next, g.s);
  }
  return { letters: kept, marks };
}

/** the numbers at the bar: on a bar of feet and metres — one for each. Empty — none, or not sure */
export function* readBar(strips: readonly Strip[], b: Bar): Generator<void, BarRead[]> {
  const strip = strips.find((s) => b.a[1] >= s.y0 && b.a[1] < s.y0 + s.h);
  if (!strip || b.last) return []; // Apple's row of numbers is not read
  const seen = yield* lettersOf(strip, b), all = seen.letters.filter((g) => g.s >= LIKE).sort((p, q) => p.x0 - q.x0), tall = (g: Box) => g.y1 - g.y0 + 1;
  const found: (BarRead & { /** a lone digit not quite like itself: taken only when the other unit's number agrees */ weak: boolean })[] = [];
  for (const d of all) {
    if (!DIGIT.test(d.c)) continue;
    const h = tall(d), same = Math.max(1, h * 0.07);
    // where this map writes it
    const dy = (d.y0 + d.y1) / 2 - b.a[1], from = (d.x0 - b.a[0]) / h;
    const earth = !b.from && dy < -h * 0.6 && dy > -h * 2.6 && from >= FROM[0] && from <= FROM[1];
    const maps = !b.from && Math.abs(dy) < h * 1.3 && d.x0 < b.a[0];
    const app = !!b.from && Math.abs(dy) > h * 0.6 && Math.abs(dy) < h * 2.6;
    if (!earth && !maps && !app) continue;
    const row = all.filter((g) => g.x0 > d.x0 && (DIGIT.test(g.c) ? Math.abs(g.y1 - d.y1) <= same && Math.abs(tall(g) - h) <= same + 1 : "фуp".includes(g.c) ? g.y1 >= d.y1 && g.y1 - d.y1 <= h * 0.45 && tall(g) <= h * 1.6 : Math.abs(g.y1 - d.y1) <= Math.max(1, h * 0.15) && tall(g) >= h * 0.55 && tall(g) <= h * 1.4));
    const word = [d];
    for (const g of row) {
      const last = word[word.length - 1]!, gap = (g.x0 - last.x1) / h, digit = DIGIT.test(g.c);
      if (gap < 0) continue;
      if (digit && !DIGIT.test(last.c)) break; // past the unit — a house's number
      if (!DIGIT.test(last.c)) { if (gap < (last.c === "p" ? GAP.stick : GAP.letter)) word.push(g); else break; }
      else if (gap < (digit ? GAP.digit : GAP.unit) + (last.c === "1" ? GAP.one : 0) && (digit || gap > GAP.space)) word.push(g);
      else break;
    }
    // («pies»: an «i» is a plain stick, like nothing and everything — its place is left between its neighbours)
    const m = /^(\d{1,4})(ft|фт|фут|pes|m|м)$/.exec(word.map((g) => g.c).join(""));
    if (!m || !(earth ? ANY : ROUND).test(m[1]!)) continue;
    const digits = word.slice(0, m[1]!.length), last = word[word.length - 1]!, any = !ROUND.test(m[1]!);
    if (word.reduce((n, g) => n + g.s, 0) / word.length < LIKE_ALL || digits.some((g) => g.s - g.next < (any ? SURER_ANY : SURER))) continue;
    if (maps && !(last.x1 < b.a[0] && b.a[0] - last.x1 < h * 1.6)) continue;
    if (app && !(last.x1 < b.b[0] + h && b.b[0] - last.x1 < h * 1.3)) continue;
    // nothing else of its colour: before it, between its digits and right after it
    const beside = seen.marks.filter((k) => k.at === d.at && k.y1 >= d.y0 + h * 0.3 && k.y0 <= d.y1 && !word.some((g) => k.x0 <= g.x1 && k.x1 >= g.x0));
    const point = (k: Box) => tall(k) >= h * 0.08 && tall(k) <= h * 0.35 && k.x1 - k.x0 >= h * 0.06 && k.x1 - k.x0 < h * 0.35 && k.y0 >= d.y1 - h * 0.3;
    const unit = digits[digits.length - 1]!;
    // (Earth's own place says where the number begins: what runs into it from the left is a house's)
    if (!earth && beside.some((k) => k.x1 < d.x0 && (point(k) ? (d.x0 - k.x1) / h < 0.35 : tall(k) >= h * 0.85 && tall(k) <= h * 1.15 && Math.abs(k.y1 - d.y1) <= same && (d.x0 - k.x1) / h < 0.9 && all.some((g) => DIGIT.test(g.c) && g.x0 <= k.x1 && g.x1 >= k.x0)))) continue;
    if (beside.some((k) => k.x0 > d.x1 && k.x1 < unit.x0 && point(k))) continue;
    const after = seen.marks.some((k) => k.x0 > last.x1 && (k.x0 - last.x1) / h < 0.34 && k.y1 >= last.y1 - h * 0.15 && k.y0 <= last.y1 - h * 0.5 && tall(k) >= h * 0.5 && k.x1 - k.x0 < h * 0.3);
    if (after) continue;
    // a digit before it half seen: then it is the end of another number. Before the bar — asked of a lone digit; over it — of any, past where a house's number may reach
    const trace = (k: Box) => k.x1 < d.x0 && (d.x0 - k.x1) / h < 0.6 && tall(k) >= h * 0.4 && tall(k) <= h * 1.3 && k.y1 > d.y0 + h * 0.4 && k.y0 < d.y1 - h * 0.1;
    if (maps && digits.length === 1 && seen.marks.some(trace)) continue;
    if (earth && seen.marks.some((k) => trace(k) && (k.x1 - b.a[0]) / h > 0.35 && k.x1 - k.x0 >= h * 0.15)) continue;
    found.push({ n: Number(m[1]), unit: m[2] === "m" || m[2] === "м" ? "m" : "ft", x: d.x0, weak: digits.length === 1 && d.s < (earth ? LIKE_FROM : LIKE_ONE) });
  }
  const ft = found.filter((r) => r.unit === "ft"), m = found.filter((r) => r.unit === "m");
  for (const of of [ft, m]) if (of.some((r) => r.n !== of[0]!.n)) return [];
  // one line of two units has both; any other — only one
  if (ft.length && m.length && !(b.from && Math.abs(m[0]!.n / ft[0]!.n / b.from.mPerFt - 1) < 0.06)) return [];
  const two = !!ft.length && !!m.length;
  return [ft[0], m[0]].flatMap((r) => (r && (two || !r.weak) ? [{ n: r.n, unit: r.unit, x: r.x }] : []));
}
