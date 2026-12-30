import { describe, expect, it } from "vitest";
import { drawingPrint as DP } from "@octo/design-tokens";
import { SQUARE } from "../src/modules/gutters/canvas/dsMark";
import { blueprint } from "../src/modules/gutters/view/blueprint";
import { tFor } from "../src/i18n/translate";
import { DEMO_HOUSES, demoHouseOf } from "./fixtures/gutterHouses";

/** #5149: «D4 · 10′» on the client's sheet lay on its own mark and on a gutter's number (the house h05 on the wide sheet): it stands beside its mark, on nothing */
type Box = { x0: number; y0: number; x1: number; y1: number };
const hit = (a: Box, b: Box) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const sheet = (h: (typeof DEMO_HOUSES)[number], w: number, lang: "en" | "ru" | "es", rules: object | null = {}) => {
  const d = demoHouseOf(h), items = blueprint(d, tFor(lang), { company: "C", address: "1 Main", date: "1/1/2026", rough: false, rules }, w).items;
  const texts = items.flatMap((i) => { if (i.t !== "x") return []; const W = i.s.length * i.fs * 0.55, x0 = i.anchor === "middle" ? i.x - W / 2 : i.anchor === "end" ? i.x - W : i.x; return [{ s: i.s, box: { x0, x1: x0 + W, y0: i.y - i.fs * 0.72, y1: i.y } }]; });
  // (a downspout's square is filled, #5521: four strokes of its outline, one after another)
  const edge = items.flatMap((i) => (i.t === "l" && i.ink === "ink" && i.sw === DP.thinW * 1.5 && Math.abs(Math.hypot(i.x2 - i.x1, i.y2 - i.y1) - 2 * DP.dsR * SQUARE) < 0.3 && (i.x1 === i.x2 || i.y1 === i.y2) ? [i] : []));
  const marks = edge.flatMap((_, k) => { if (k % 4) return []; const q = edge.slice(k, k + 4), xs = q.flatMap((l) => [l.x1, l.x2]), ys = q.flatMap((l) => [l.y1, l.y2]); return [{ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }]; });
  const circles = items.flatMap((i) => (i.t === "c" ? [{ x0: i.cx - i.r, y0: i.cy - i.r, x1: i.cx + i.r, y1: i.cy + i.r }] : []));
  return { d, texts, marks, circles };
};
const isDs = (s: string) => /^D\d+( · |$)/.test(s);

describe("the words of the downspouts on paper", () => {
  it.each([DP.sheetW, DP.pageW])("15 houses, a sheet of %d: on no mark, no other word, no number of a gutter, and none lost", (w) => {
    const bad: string[] = [];
    let n = 0, long = 0;
    for (const lang of ["en", "ru", "es"] as const) for (const h of DEMO_HOUSES) {
      const { d, texts, marks, circles } = sheet(h, w, lang), ds = texts.filter((x) => isDs(x.s));
      expect(marks.length, h).toBe(d.downspouts.length);
      expect(ds.length, h).toBe(d.downspouts.length);
      for (const x of ds) {
        n++;
        if (/ · /.test(x.s)) long++;
        if (marks.some((m) => hit(m, x.box))) bad.push(`${h} ${x.s} on a mark`);
        if (circles.some((c) => hit(c, x.box))) bad.push(`${h} ${x.s} on a number`);
        for (const y of texts) if (y !== x && hit(x.box, y.box)) bad.push(`${h} ${x.s} on ${y.s}`);
      }
    }
    expect(bad).toEqual([]);
    expect(long / n).toBeGreaterThan(0.9);
  });
  it("a paper that says no lengths is as it was: the number alone", () => {
    for (const h of DEMO_HOUSES) expect(sheet(h, DP.sheetW, "en", null).texts.filter((x) => isDs(x.s)).every((x) => !/ · /.test(x.s))).toBe(true);
  });
});
