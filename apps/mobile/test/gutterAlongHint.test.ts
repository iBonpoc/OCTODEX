/**
 * #1330 PR-2 (spec 33 П48 С7–С8; founder 17.12, #4584 «А»): two gutters of a storey lying along each other (an old drawing, or a length /
 * an angle typed in) — a hint of the drawing check «Gutter лежит вдоль другого — материал посчитан дважды», where (the two gutters, the
 * common stretch) and what to do; never «Оставить так»; the drawing and the estimate are not changed by it. Gone once the overlap is gone.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
import { tFor } from "../src/i18n/translate";
import { hintText } from "../src/modules/gutters/draw/hintText";
import { drawingChecks, NO_OK_CODES, shownHints } from "../src/modules/gutters/canvas/checks";
import { setCornerAngle, setLength, swingEnd, HELD_ORIGINAL } from "../src/modules/gutters/canvas/edit";
import { findCorners, type Drawing, type DrawnRun, type P } from "../src/modules/gutters/geometry";

const attrs = { profile: "k" as const, size: "5", material: "aluminum", color: "white", story: 1, hanger: "hidden" as const };
const run = (id: string, a: P, b: P, extra: Partial<DrawnRun["attrs"]> = {}): DrawnRun => ({ id, a, b, attrs: { ...attrs, ...extra } });
const D = (...runs: DrawnRun[]): Drawing => ({ runs, downspouts: [] });
const along = (d: Drawing) => drawingChecks(d).filter((h) => h.code === "along_run");

describe("#1330 «Gutter лежит вдоль другого» (С7–С8)", () => {
  it("С8: an old drawing with a partial overlap — one hint, both gutters, the common stretch; words in ru / en / es", () => {
    const d = D(run("A", [0, 0], [400, 0]), run("B", [300, 0], [600, 0]));
    const hs = along(d);
    expect(hs).toHaveLength(1);
    expect(hs[0]!.runIds).toEqual(["A", "B"]);
    expect(hs[0]!.lengthIn).toBe(100);
    const ru = hintText(tFor("ru"), hs[0]!, d, "ftin");
    expect(ru.title).toBe("Gutter лежит вдоль другого — материал посчитан дважды");
    expect(ru.where).toMatch(/^Gutter 1 и gutter 2 · общий кусок 8′ 4″$/);
    expect(ru.est).toMatch(/Удалите лишний или оттяните конец/);
    for (const l of ["en", "es"] as const) {
      const x = hintText(tFor(l), hs[0]!, d, "ftin");
      expect(x.title).not.toMatch(/mod\.gutters/);
      expect(x.where).toMatch(/^Gutter 1 .+ gutter 2 · .+8′ 4″$/);
    }
    // shown on the canvas and the measurement card the same way as every other hint
    expect(shownHints(d).some((h) => h.code === "along_run")).toBe(true);
    // never «Оставить так»
    expect(NO_OK_CODES.has("along_run")).toBe(true);
  });
  it("С7: a typed length or a corner angle that lays a gutter along another is taken — and the hint says so", () => {
    const d = D(run("A", [0, 0], [200, 0]), run("B", [300, 0], [600, 0]));
    const typed = setLength(d, "A", 400);
    expect(typed.runs.find((r) => r.id === "A")!.lengthIn).toBe(400);
    expect(along(typed)).toHaveLength(1);
    const c = D(run("A", [0, 0], [200, 0]), run("B", [200, 0], [200, 200]), run("C", [300, 0], [500, 0]));
    expect(along(setCornerAngle(c, findCorners(c)[0]!, 180))).toHaveLength(1);
  });
  it("gone once the overlap is gone: the end pulled back out of the neighbour", () => {
    const d = D(run("A", [0, 0], [400, 0]), run("B", [300, 0], [600, 0]));
    const out = swingEnd(d, "A", 1, [250, 0], HELD_ORIGINAL, 10)!.drawing;
    expect(along(out)).toHaveLength(0);
  });
  it("no hint: a corner, a straight join at a point, another storey, a gutter that only comes off", () => {
    expect(along(D(run("A", [0, 0], [300, 0]), run("B", [300, 0], [300, 300])))).toHaveLength(0);
    expect(along(D(run("A", [0, 0], [300, 0]), run("B", [300, 0], [600, 0])))).toHaveLength(0);
    expect(along(D(run("A", [0, 0], [400, 0]), run("B", [300, 0], [600, 0], { story: 2 })))).toHaveLength(0);
    expect(along(D(run("A", [0, 0], [400, 0]), run("B", [300, 0], [600, 0], { install: false } as never)))).toHaveLength(0);
  });
  it("a short gutter lying whole on a long one is found either way, once", () => {
    const hs = along(D(run("L", [0, 0], [600, 0]), run("S", [100, 0], [160, 0])));
    expect(hs).toHaveLength(1);
    expect(hs[0]!.lengthIn).toBe(60);
  });
});
