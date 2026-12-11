/**
 * #4218: the crew is told a bottom's length — «Downspout Extension: 4′ × 2 · 6′ × 1» on the crew's PDF and the measurement's review
 * (one text, `bottomsText`; the name once — design-review); a bottom with none, or a kind with no length, as before («Splash Block × 1»).
 */
import { describe, expect, it } from "vitest";
import { addDownspout, addRun } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import type { Drawing } from "../src/modules/gutters/geometry";
import { bottomLenIn, bottomsText, dsTotals, measureSpec } from "../src/modules/gutters/view/spec";

const drawing = (bottoms: Drawing["downspouts"][number]["bottom"][]): Drawing =>
  bottoms.reduce<Drawing>((d, bottom, i) => addDownspout(d, `d${i}`, [40 + i * 40, 0], 36, { ...DEFAULT_DS_ATTRS, bottom }), addRun({ runs: [], downspouts: [] }, "r1", [0, 0], [480, 0], DEFAULT_RUN_ATTRS));
const totals = (d: Drawing) => dsTotals(measureSpec(d, []).ds);

describe("unit:gutterBottomText — the bottom's length for the crew (#4218)", () => {
  it("С1: bottoms grouped by kind AND length — two of 4 ft, one of 6 ft", () => {
    const g = totals(drawing([{ kind: "extension", lengthIn: 48 }, { kind: "extension", lengthIn: 48 }, { kind: "extension", lengthIn: 72 }]));
    expect(g).toHaveLength(1);
    expect(g[0]!.bottoms).toEqual([{ kind: "extension", lengthIn: 48, qty: 2 }, { kind: "extension", lengthIn: 72, qty: 1 }]);
  });
  it("С2: the text — the name once, the lengths up in the company's format, a pair never broken; none — as before (design-review 11.12)", () => {
    const name = (k: string) => ({ extension: "Downspout Extension", flex: "Flex extension", splash_block: "Splash Block" })[k] ?? k;
    const sp = (x: string[]) => x.map((y) => y.replace(/\u00a0/g, " "));
    expect(sp(bottomsText(name, [{ kind: "extension", lengthIn: 72, qty: 1 }, { kind: "extension", lengthIn: 48, qty: 2 }], "ftin"))).toEqual(["Downspout Extension: 4′ × 2 · 6′ × 1"]);
    expect(sp(bottomsText(name, [{ kind: "flex", lengthIn: 78, qty: 3 }], "ftin"))).toEqual(["Flex extension: 6′ 6″ × 3"]);
    expect(bottomsText(name, [{ kind: "splash_block", qty: 1 }, { kind: "extension", qty: 2 }], "ftin")).toEqual(["Splash Block × 1", "Downspout Extension × 2"]);
    expect(sp(bottomsText(name, [{ kind: "extension", lengthIn: 48, qty: 1 }, { kind: "extension", qty: 1 }], "mm"))).toEqual(["Downspout Extension: 1,219 mm × 1", "Downspout Extension × 1"]);
    // the pair holds together: no plain space inside «4′ × 2»
    expect(bottomsText(name, [{ kind: "extension", lengthIn: 48, qty: 2 }], "ftin")[0]).toBe("Downspout Extension: 4′\u00a0×\u00a02");
  });
  it("С3: a length only for Extension / Flex / Drain, whole inches > 0; a splash block's stray length, 0, NaN — none", () => {
    expect(bottomLenIn({ kind: "drain", lengthIn: 120.4 })).toBe(120);
    for (const b of [{ kind: "splash_block", lengthIn: 48 }, { kind: "extension", lengthIn: 0 }, { kind: "flex", lengthIn: Number.NaN }, { kind: "extension" }, undefined])
      expect(bottomLenIn(b)).toBeUndefined();
    const g = totals(drawing([{ kind: "extension" }, { kind: "splash_block" }]));
    expect(g[0]!.bottoms).toEqual([{ kind: "extension", qty: 1 }, { kind: "splash_block", qty: 1 }]);
  });
});
