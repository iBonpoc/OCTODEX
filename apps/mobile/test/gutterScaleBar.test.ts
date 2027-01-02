/**
 * unit:gutterScaleBar — the scale bar of a map's screenshot found by the program (#3557, founder 25.12). The pictures are drawn here (no real screenshot is
 * kept in the repository). Found where it is, within 2 px; not found where there is none — a roof's edge, a road, a frame, an underlined word: a wrong
 * bar is worse than none.
 */
import { describe, expect, it } from "vitest";
import { findScaleBar } from "../src/modules/gutters/canvas/scaleBar";
import { toScreen } from "../src/modules/gutters/canvas/scene";
import { peekView } from "../src/modules/gutters/canvas/sidePeek";
import type { P } from "../src/modules/gutters/geometry";
import { type C, DARK, edged, find, Pic, strip, two, WHITE } from "./gutterBarPics";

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

describe("equal light and dark pieces in a rim", () => {
  it("three, as Apple Maps draws them: the ends, and the last number is asked", () => { const p = strip(330, 80, 3, 128); at(p, 330, 570, 128); expect(find(p)!.last).toBe(true); });
  it("four; over a light map", () => { at(strip(200, 90, 4, 128), 200, 560, 128); at(strip(330, 80, 3, 128, new Pic(900, 1600, [236, 234, 228], 2)), 330, 570, 128); });
  it("a bar with ticks asks for no last number", () => expect(find(new Pic().bar(60, 460, 1540))!.last).toBeUndefined());
});

/** #5634: the founder's two pictures of Google Earth on an iPhone — the bar at 68 % of the height, one of them with a white wall behind */
describe("white with a dark edge, over the panel of a place (Google Earth on a phone)", () => {
  const Y = 1398, photo = (ground: C = [110, 104, 92]) => new Pic(945, 2048, ground).box(0, 1440, 944, 2047, [250, 250, 252]);
  it("over a dark ground", () => at(edged(photo(), 38, 345, Y), 38, 345, Y));
  it("a white wall behind it, a white wall with a dark band close under it, one at the ticks' tops", () => {
    at(edged(photo([240, 240, 238]), 37, 372, Y), 37, 372, Y);
    at(edged(photo().box(0, Y + 5, 600, Y + 16, [245, 245, 245]).box(0, Y + 17, 600, Y + 22, [40, 40, 40]), 37, 372, Y), 37, 372, Y);
    at(edged(photo().box(0, Y - 30, 944, Y - 17, [245, 245, 245]), 37, 372, Y), 37, 372, Y);
  });
  it("another light line on its row, a few points from its end", () => at(edged(photo().box(378, Y - 1, 520, Y + 1, [245, 245, 245]), 37, 372, Y), 37, 372, Y));
  it("it is Google Earth's (#5707: a camera's picture — the height of the storey counts); a bar at the top, a dark one, feet and metres on one line — not", () => {
    expect(find(edged(photo(), 38, 345, Y))!.earth).toBe(true);
    for (const p of [new Pic().bar(500, 800, 60), new Pic(900, 1600, [236, 234, 228], 2).bar(600, 840, 1540, { c: DARK, rim: WHITE }), two(600, 643, 840, 1500), strip(330, 80, 3, 128)]) { const b = find(p); expect(b).not.toBeNull(); expect(b!.earth).toBeUndefined(); }
  });
  it("a thin edge", () => at(edged(photo([240, 240, 238]), 37, 372, Y, { rim: 1 }), 37, 372, Y));
  it("surer than what only looks like a bar", () => at(edged(photo().bar(500, 800, 200, { c: [185, 185, 185], rim: null }), 37, 372, Y), 37, 372, Y));
  it("nothing dark round it, higher than 40 %, or not a bar — none", () => {
    for (const p of [
      photo([205, 205, 205]).bar(60, 460, Y, { rim: null }), edged(photo(), 37, 372, 1100), edged(photo(), 37, 372, Y, { right: 0 }), edged(photo(), 37, 372, Y, { up: 120 }),
      edged(photo(), 37, 372, Y).box(37, Y - 21, 372, Y - 19, [250, 250, 250]).box(41, Y - 18, 368, Y - 17, [45, 45, 45]), // a button's frame
      photo().bar(60, 460, 1330, { c: [185, 185, 185], rim: null }), // a plain one the old rules would take, were they asked so high
      photo().box(300, 1268, 460, 1292, [245, 245, 245]).box(300, 1290, 302, 1331, [245, 245, 245]).box(458, 1290, 460, 1331, [245, 245, 245]).box(300, 1329, 460, 1331, [245, 245, 245]).box(303, 1293, 457, 1328, [40, 40, 40]), // a window: thin trim, a wide white board over it
      edged(photo(), 100, 250, Y, { up: 46 }).box(99, Y - 60, 251, Y - 44, [250, 250, 250]), // a dialog: its title stands on the sides
      edged(photo(), 100, 900, Y), // wider than any map draws
    ]) expect(find(p)).toBeNull();
  });
  it("does not push out a bar that proves itself another way: two different — none, never the wrong one", () => {
    const bay = (p: Pic) => edged(p, 300, 460, 1330, { up: 40 });
    expect(find(bay(two(600, 643, 840, 1950, new Pic(945, 2048, [110, 104, 92]))))).toBeNull();
    expect(find(bay(strip(330, 80, 3, 128, new Pic(945, 2048, [110, 104, 92]))))).toBeNull();
  });
  it("a dark bar in a white rim: its own ends, not the rim's", () => {
    for (const [x1, g] of [[840, [110, 104, 92]], [680, [70, 92, 62]]] as const) {
      const b = find(new Pic(945, 2048, g, 4).bar(600, x1, 1950, { c: DARK, rim: [250, 250, 250] }))!;
      expect(Math.abs(b.a[0] - 600) + Math.abs(b.b[0] - x1)).toBeLessThanOrEqual(2);
    }
  });
  it("a plain bar where the old rows begin", () => at(new Pic(945, 2048, [110, 104, 92]).bar(60, 460, 1538, { rim: null, c: [185, 185, 185] }), 60, 460, 1538));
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
  expect(n).toBeGreaterThan(700); // 2 × 400 rows, each read and then searched: a pause every other one (#5634)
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
