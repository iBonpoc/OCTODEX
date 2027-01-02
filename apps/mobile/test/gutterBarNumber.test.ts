/**
 * unit:gutterBarNumber — the number beside a map's scale bar read by the program (#5634, founder 01.01.2027: «если приложение распознало… оно пишет… Если не
 * распознало, то поле пустое»). A wrong number makes a wrong house: whatever is not sure is none. The words are drawn here with the same shapes they are read by;
 * on words of other fonts over live maps it was tried outside the repository (the numbers — in the PR).
 */
import { describe, expect, it } from "vitest";
import { readBar } from "../src/modules/gutters/canvas/barNumber";
import type { Bar } from "../src/modules/gutters/canvas/scaleBar";
import { type C, DARK, edged, find, Pic, strip, two, WHITE, words } from "./gutterBarPics";

const LAWN: C = [84, 98, 70];
const read = (p: Pic, b: Bar | null = find(p)) => {
  expect(b).not.toBeNull();
  const g = readBar(p.strips(), b!);
  for (;;) { const r = g.next(); if (r.done) return r.value.map((q) => `${q.n} ${q.unit}`).join(" + "); }
};
/** one unit, the number before the bar — Google Maps in a browser */
const before = (text: string, o: Parameters<typeof words>[4] = {}, ground = LAWN) => { const p = new Pic(945, 2048, ground); return words(p.bar(500, 760, 1950), text, 490 - text.length * (o.tall ?? 22) * 0.68, 1934, o); };
/** Google Earth's app: over the line, from its left end */
const over = (text: string, o: Parameters<typeof words>[4] = {}, ground = LAWN) => words(edged(new Pic(945, 2048, ground), 38, 345, 1398), text, 38 + (o.tall ?? 22) * 0.95, 1350, o);
/** Google Maps' app: feet over the line, metres under it */
const both = (ft: string, m: string, part: number, o: Parameters<typeof words>[4] = {}) => words(words(two(600, Math.round(840 - 240 * part), 840, 1900, new Pic(945, 2048, LAWN)), ft, 766, 1862, o), m, 782, 1912, o);

describe("the number is read", () => {
  for (const [text, want] of [["20 ft", "20 ft"], ["100 ft", "100 ft"], ["5 m", "5 m"], ["10 м", "10 m"], ["50 фт.", "50 ft"], ["200 фут.", "200 ft"], ["20 pies", "20 ft"], ["1 m", "1 m"], ["200 m", "200 m"]] as const) it(`${text} — over the line and before it, in several fonts`, () => {
    for (const font of [0, 3, 6]) { expect(read(over(text, { font }))).toBe(want); expect(read(before(text, { font }))).toBe(want); }
  });
  it("small and large", () => { for (const tall of [13, 17, 28, 34]) expect(read(words(edged(new Pic(945, 2048, LAWN), 38, 345, 1398), "20 ft", 38 + tall * 0.95, 1374 - tall, { tall }))).toBe("20 ft"); });
  it("white with a dark edge on a white roof; dark on a light map", () => {
    expect(read(over("50 ft", {}, [246, 246, 244]))).toBe("50 ft");
    expect(read(words(new Pic(945, 2048, [236, 234, 228], 2).bar(500, 760, 1950, { c: DARK, rim: WHITE }), "50 ft", 410, 1934, { c: [20, 20, 20], rim: null }))).toBe("50 ft");
  });
  it("feet and metres on one line: both", () => {
    expect(read(both("20 ft", "5 m", 0.82))).toBe("20 ft + 5 m");
    expect(read(both("10 фт.", "5 м", 0.61))).toBe("10 ft + 5 m");
  });
  it("other words beside it do not join it", () => expect(read(words(before("20 m"), "2027", 300, 1934))).toBe("20 m"));
  it("nor does one set close to it, as Google does", () => expect(read(before("p100 ft"))).toBe("100 ft"));
  it("Google Earth writes any number: 9 m, 15 m", () => { for (const [t, w] of [["9 м", "9 m"], ["15 m", "15 m"], ["60 ft", "60 ft"]] as const) expect(read(over(t))).toBe(w); });
  it("a house's number beside it, smaller: before, after and over it — the bar's own is read, or none", () => {
    for (const t of ["9 м", "20 м"]) {
      expect(read(words(over(t), "5901", 59 + 22 * 4, 1353, { tall: 17, font: 1 }))).toBe(t.replace("м", "m"));
      expect(read(words(over(t), "5901", 60, 1322, { tall: 17, font: 1 }))).toBe(t.replace("м", "m"));
      expect(["", t.replace("м", "m")]).toContain(read(words(over(t), "01", 22, 1354, { tall: 17, font: 1 })));
    }
  });
  it("on a light roof with the faintest edge, on cream with none", () => {
    expect(read(over("10 м", { rim: [205, 200, 190] }, [238, 232, 222]))).toBe("10 m");
    expect(read(over("10 м", { rim: null }, [226, 214, 190]))).toBe("10 m");
  });
  it("the places measured on the founder's iPhone (945 × 2048, the line at y 1811 from x 38, digits 19 high): 9 м, 20 м, 10 м", () => {
    const at = (parts: readonly (readonly [string, number])[], house?: number) => { const p = edged(new Pic(945, 2048, [226, 219, 205]), 38, 345, 1811); for (const [t, x] of parts) words(p, t, x, 1776, { tall: 19 }); return house ? words(p, "01", house, 1779, { tall: 16, font: 1 }) : p; };
    expect(read(at([["9", 55], ["м", 81]]))).toBe("9 m");
    expect(read(at([["20", 56], ["м", 96]]))).toBe("20 m");
    expect(read(at([["1", 57], ["0", 72], ["м", 97]]))).toBe("10 m");
    expect(read(at([["9", 55], ["м", 81]], 20), { a: [38, 1811], b: [345, 1811] })).toBe("9 m"); // «5901» of a house runs in from the left up to x 43
  });
  it("where it begins is told: it is brought in sight with the bar", () => { const p = before("20 ft"), g = readBar(p.strips(), find(p)!); for (;;) { const r = g.next(); if (r.done) { expect(Math.abs(r.value[0]!.x - (490 - 5 * 22 * 0.68))).toBeLessThanOrEqual(3); break; } } });
  it("works in small steps", () => { const p = over("20 ft"), g = readBar(p.strips(), find(p)!); let n = 0; while (!g.next().done) n++; expect(n).toBeGreaterThan(40); });
});

describe("not sure — none", () => {
  it("no number there", () => expect(read(edged(new Pic(945, 2048, LAWN), 38, 345, 1398))).toBe(""));
  it("a digit cannot be seen: never the rest of the number", () => {
    for (const t of ["_0 ft", "1_0 ft", "10_ ft", "_00 m", "2_ m", "_ ft", "_0 фт."]) { expect(read(over(t))).toBe(""); expect(read(before(t))).toBe(""); }
  });
  it("a part of one, thousands: never what stands after the point", () => {
    for (const t of ["0.5 m", "2.5 m", "1.5 ft", "0.5 м"]) { expect(read(over(t))).toBe(""); expect(read(before(t))).toBe(""); }
    expect(["", "1000 ft"]).toContain(read(over("1.000 ft")));
  });
  it("set without a space, its last digit not seen: none", () => { for (const t of ["10_ft", "20_ft", "10_m"]) { expect(read(over(t))).toBe(""); expect(read(before(t))).toBe(""); } });
  it("no unit, another unit, another word", () => { for (const t of ["20", "20 mm", "20 km", "20 fa", "ft", "1 mi", "20 mi"]) expect(read(over(t))).toBe(""); });
  it("a number no map writes at its bar", () => { for (const t of ["47 ft", "120 ft", "08 m", "0 m", "90 m", "30 m"]) expect(read(before(t))).toBe(""); for (const t of ["08 m", "0 m"]) expect(read(over(t))).toBe(""); });
  it("too far from the bar to be its own", () => { const p = edged(new Pic(945, 2048, LAWN), 38, 345, 1398); expect(read(words(p, "20 ft", 59, 1290))).toBe(""); expect(read(words(edged(new Pic(945, 2048, LAWN), 38, 345, 1398), "20 ft", 480, 1385))).toBe(""); });
  it("two different numbers; feet and metres that are not of one bar", () => {
    expect(read(words(over("20 ft"), "50 ft", 59, 1374))).toBe("");
    expect(read(both("20 ft", "2 m", 0.82))).toBe("");
    expect(read(words(over("20 ft"), "5 m", 60, 1410))).toBe("20 ft"); // Google Earth writes nothing under its line: that one is the picture's
  });
  it("Apple's row of numbers is not read", () => expect(read(words(strip(330, 80, 3, 128, new Pic(945, 2048, LAWN)), "75 ft", 540, 90))).toBe(""));
});
