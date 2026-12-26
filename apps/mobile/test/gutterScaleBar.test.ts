/**
 * unit:gutterScaleBar — the scale bar of a map's screenshot found by the program (#3557, founder 25.12). The pictures are drawn here (no real screenshot is
 * kept in the repository). Found where it is, within 2 px; not found where there is none — a roof's edge, a road, a frame, an underlined word: a wrong
 * bar is worse than none.
 */
import { describe, expect, it } from "vitest";
import { findScaleBar, STRIP_PART, type Bar, type Strip } from "../src/modules/gutters/canvas/scaleBar";
import { toScreen } from "../src/modules/gutters/canvas/scene";
import { peekView } from "../src/modules/gutters/canvas/sidePeek";
import type { P } from "../src/modules/gutters/geometry";

type C = readonly [number, number, number];
const WHITE: C = [235, 235, 235], DARK: C = [28, 28, 28];
class Pic {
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
    const part = Math.floor(this.h * STRIP_PART);
    return [0, this.h - part].map((y0) => ({ y0, w: this.w, h: part, data: this.data.subarray(y0 * this.w * 4, (y0 + part) * this.w * 4) }));
  }
}
const find = (p: Pic): Bar | null => {
  const g = findScaleBar(p.strips());
  for (;;) { const r = g.next(); if (r.done) return r.value; }
};
const at = (p: Pic, x0: number, x1: number, y: number) => {
  const b = find(p);
  expect(b).not.toBeNull();
  for (const [got, want] of [[b!.a[0], x0], [b!.b[0], x1]] as const) expect(Math.abs(got - want)).toBeLessThanOrEqual(2);
  expect(Math.abs(b!.a[1] - y)).toBeLessThanOrEqual(4);
};

describe("a scale bar is found", () => {
  it("light with a dark rim on a dark lawn; near the top as well", () => {
    at(new Pic().bar(60, 460, 1540), 60, 460, 1540);
    at(new Pic().bar(500, 800, 60), 500, 800, 60);
  });
  it("dark with a light rim on a light map", () => at(new Pic(900, 1600, [236, 234, 228], 2).bar(600, 840, 1540, { c: DARK, rim: WHITE }), 600, 840, 1540));
  it("light with a dark rim on white: its rim is not taken for another bar", () => at(new Pic(900, 1600, [250, 250, 250], 2).bar(60, 460, 1540), 60, 460, 1540));
  it("a small one with no rim, as a browser shows it", () => {
    const p = new Pic(1280, 720, [245, 245, 245], 2);
    p.box(1190, 711, 1255, 712, [80, 80, 80]).box(1190, 705, 1190, 712, [80, 80, 80]).box(1255, 705, 1255, 712, [80, 80, 80]);
    at(p, 1190, 1255, 711);
  });
  it("tilted by a row", () => at(new Pic().bar(60, 460, 1540, { tilt: 1 }), 60, 460, 1540));
  it("a line with a tick at each end and one more under it: the whole line", () => {
    const p = new Pic().bar(600, 840, 1500);
    p.box(599, 1500, 601, 1524, WHITE).box(796, 1500, 798, 1524, WHITE);
    at(p, 600, 840, 1500);
  });
});

/** feet and metres on one line, as Google Maps draws on a phone: a tick up at the left end, one down at `inner`, the right end bare */
const two = (x0: number, inner: number, x1: number, y: number, p = new Pic(), { first = -1, down = 24 } = {}) => {
  const tick = (x: number, dir: number, len: number, g: number, c: C) => p.box(x - 1 - g, Math.min(y, y + dir * len) - g, x + 1 + g, Math.max(y, y + dir * len) + g, c);
  for (const [g, c] of [[3, DARK], [0, WHITE]] as const) { p.box(x0 - 1 - g, y - 1 - g, x1 + 1 + g, y + 1 + g, c); tick(x0, first, 24, g, c); tick(inner, -first, down, g, c); }
  return p;
};
describe("feet and metres on one line", () => {
  const cases = [["5 m of 20 ft", 0.82, "ft"], ["1 m of 5 ft", 0.656, "ft"], ["5 ft of 2 m", 0.762, "m"], ["10 ft of 5 m", 0.61, "m"]] as const;
  for (const [name, part, long] of cases) it(`${name}: the whole line, and where each begins`, () => {
    const inner = Math.round(840 - 240 * part), p = two(600, inner, 840, 1500);
    at(p, 600, 840, 1500);
    const f = find(p)!.from!, short = long === "ft" ? "m" : "ft";
    expect(Math.abs(f[long][0] - 600)).toBeLessThanOrEqual(2);
    expect(Math.abs(f[short][0] - inner)).toBeLessThanOrEqual(2);
  });
  it("the first tick may go down", () => { at(two(600, 643, 840, 1500, new Pic(), { first: 1 }), 600, 840, 1500); expect(find(two(600, 643, 840, 1500, new Pic(), { first: 1 }))!.from).toBeDefined(); });
  it("one unit only: nothing to choose from", () => expect(find(new Pic().bar(60, 460, 1540))!.from).toBeUndefined());
});

/** Apple Maps: equal light and dark pieces, a rim `rim` px thick round them, round ends */
const strip = (x0: number, step: number, n: number, y: number, p = new Pic(), { light = [150, 152, 158], dark = [50, 51, 52], rim = [14, 14, 16], g = 3 }: { light?: C; dark?: C; rim?: C; g?: number } = {}) => {
  const r = 6, x1 = x0 + step * n - 1;
  for (let yy = y - r - g; yy <= y + r - 1 + g; yy++) for (let x = x0 - g; x <= x1 + g; x++) {
    const cx = Math.min(Math.max(x + 0.5, x0 + r), x1 + 1 - r), d = Math.hypot(x + 0.5 - cx, yy + 0.5 - y);
    if (d <= r + g) p.box(x, yy, x, yy, d > r ? rim : Math.floor((x - x0) / step) % 2 ? dark : light);
  }
  return p;
};
describe("equal light and dark pieces in a rim", () => {
  it("three, as Apple Maps draws them: the ends, and the last number is asked", () => { const p = strip(330, 80, 3, 128); at(p, 330, 570, 128); expect(find(p)!.last).toBe(true); });
  it("four; over a light map", () => { at(strip(200, 90, 4, 128), 200, 560, 128); at(strip(330, 80, 3, 128, new Pic(900, 1600, [236, 234, 228], 2)), 330, 570, 128); });
  it("a bar with ticks asks for no last number", () => expect(find(new Pic().bar(60, 460, 1540))!.last).toBeUndefined());
});

describe("where there is none — none", () => {
  const no = (name: string, p: () => Pic) => it(name, () => expect(find(p())).toBeNull());
  no("a lawn", () => new Pic());
  no("the light edge of a roof: a line with no ticks", () => new Pic().bar(100, 600, 1450, { up: 0 }));
  no("a line with one tick only", () => new Pic().bar(100, 600, 1450, { right: 0 }));
  no("ticks of different height", () => new Pic().bar(100, 600, 1450, { up: 12, right: 40 }));
  no("walls going far up from the ends: a house's outline", () => new Pic().bar(100, 600, 1500, { up: 200 }));
  no("a frame: a solar panel, a window", () => new Pic().bar(100, 400, 1450, { up: 40 }).box(99, 1409, 401, 1411, WHITE));
  no("a white road across the picture", () => new Pic(900, 1600, [236, 234, 228], 2).box(0, 1450, 899, 1475, [255, 255, 255]));
  no("a yellow marking with ends", () => new Pic().bar(100, 500, 1450, { c: [250, 205, 40], rim: null }));
  no("a line that changes its colour on the way", () => { const p = new Pic().bar(100, 500, 1450, { rim: null }); return p.box(103, 1449, 300, 1451, [150, 150, 150]); });
  no("two pieces: a switch, a button", () => strip(330, 80, 2, 128));
  no("pieces with no rim", () => strip(330, 80, 3, 128, new Pic(), { g: 0 }));
  no("pieces in a wide frame: a table, a bar of buttons", () => strip(330, 80, 3, 128, new Pic(), { g: 24 }));
  no("pieces of different length", () => strip(330, 80, 3, 128).box(380, 122, 409, 133, [50, 51, 52]));
  no("two ticks no round feet and metres could make", () => two(600, 700, 840, 1500)); // 0.58
  no("two ticks between two of the parts", () => two(600, 669, 840, 1500)); // 0.71
  no("two ticks of different height", () => two(600, 643, 840, 1500, new Pic(), { down: 44 }));
  no("two ticks and a third at the bare end", () => two(600, 643, 840, 1500).box(839, 1500, 841, 1524, WHITE));
  no("a zebra bar, a crossing: pieces of equal length", () => { const p = new Pic(900, 1600, [236, 234, 228], 2).box(39, 89, 341, 101, [120, 120, 120]); for (let i = 0; i < 4; i++) p.box(40 + i * 75, 90, 39 + (i + 1) * 75, 100, i % 2 ? [255, 255, 255] : [60, 60, 60]); return p; });
  no("a crossing: pieces too tall", () => { const p = new Pic(); for (let i = 0; i < 6; i++) p.box(100 + i * 40, 1400, 119 + i * 40, 1480, WHITE); return p; });
  no("in the middle of the picture", () => new Pic().bar(60, 460, 800));
  no("a line too tilted to be drawn by a map", () => new Pic().bar(60, 460, 1500, { tilt: 14 }));
  no("two different bars: not sure which", () => new Pic().bar(60, 460, 1540).bar(500, 700, 60));
});

it("works in small steps: no step is the whole search", () => {
  const g = findScaleBar(new Pic().bar(60, 460, 1540).strips());
  let n = 0;
  while (!g.next().done) n++;
  expect(n).toBeGreaterThan(50);
});

describe("the bar found is brought near (canvas/sidePeek.ts)", () => {
  const size = { w: 390, h: 844 }, band = { x: 24, y: 330, w: 342, h: 480 }, v = { k: 0.1, ox: 40, oy: 100 };
  const across = (w: { k: number }, s: { a: P; b: P }) => (s.b[0] - s.a[0]) * w.k;
  const side: { a: P; b: P } = { a: [100, -5000], b: [1300, -5000] };
  it("fills the free band, whole in it; a wall's own window only comes in sight", () => {
    const n = peekView(v, side, band, size, 0, true);
    expect(across(n, side)).toBeCloseTo(band.w, 5);
    for (const p of [side.a, side.b]) { const s = toScreen(n, p); expect(s[0]).toBeGreaterThanOrEqual(band.x - 0.01); expect(s[0]).toBeLessThanOrEqual(band.x + band.w + 0.01); expect(s[1]).toBeGreaterThanOrEqual(band.y - 0.01); expect(s[1]).toBeLessThanOrEqual(band.y + band.h + 0.01); }
    expect(peekView(v, side, band, size, 0).k).toBe(v.k);
  });
  it("a tiny one — four times, no more", () => expect(peekView(v, { a: [100, -5000], b: [200, -5000] }, band, size, 0, true).k).toBeCloseTo(v.k * 4, 9));
});
