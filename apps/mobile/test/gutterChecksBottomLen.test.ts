/**
 * #5457: since version 17 a drain has no feet in the estimate and its length is not asked — nothing is said; for a document of a version before it — as
 * it was (`OLD`).
 * #4189 (spec 79 §5.6): a downspout's Drain with no length — the engine counts it by the foot, a zero line leaves the estimate
 * (#4191, founder 12.12: a Flex extension is one piece — counted with no length too, never said). The drawing's check says it (`ds_bottom_no_len`), never fills it in; the check and the engine agree on every case (С1–С4).
 */
import { describe, expect, it } from "vitest";
import { computeGutterParts, RULES_BEFORE_17 } from "@octo/estimating-engine";
import { bottomLenOf, drawingChecks, ESTIMATE_CODES, markOk, shownHints } from "../src/modules/gutters/canvas/checks";
import { toMeasurement, type Drawing, type DrawnDownspout, type DrawnRun, type P } from "../src/modules/gutters/geometry";
import { addDownspout, addRun } from "../src/modules/gutters/canvas/edit";
import { DEFAULT_DS_ATTRS, DEFAULT_RUN_ATTRS } from "../src/modules/gutters/canvas/model";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const run = (id: string, a: P, b: P, attrs: Partial<DrawnRun["attrs"]> = {}): DrawnRun =>
  ({ id, a, b, attrs: { profile: "k", size: "5", material: "aluminum", story: 1, ...attrs } }) as DrawnRun;
const ds = (id: string, runId: string, bottom: DrawnDownspout["bottom"] | undefined, extra: Partial<DrawnDownspout> = {}): DrawnDownspout =>
  ({ id, runId, atIn: 0, shape: "rect", size: "2x3", material: "aluminum", story: 1, ...(bottom ? { bottom } : {}), ...extra }) as unknown as DrawnDownspout;
const R1 = run("r1", [0, 0], [360, 0]);
const OLD = { counts17: false };
const hints = (x: Drawing) => drawingChecks(x, 40, false, OLD).filter((h) => h.code === "ds_bottom_no_len");
/** the engine's lines of the bottom, by the kind */
const bottomLines = (x: Drawing, kind: string) => computeGutterParts(toMeasurement(x), RULES_BEFORE_17).parts.filter((p) => p.key.startsWith(`bottom.${kind}.`));

describe("unit:gutterChecksBottomLen — С1: a drain with no length is said", () => {
  it.each(["drain"] as const)("%s with no length: one hint on the downspout, its gutter, the kind in the key", (kind) => {
    const x: Drawing = { runs: [R1], downspouts: [ds("d1", "r1", { kind })] };
    expect(hints(x)).toEqual([{ code: "ds_bottom_no_len", key: `ds_bottom_no_len:d1:${kind}`, runIds: ["r1"], downspoutId: "d1" }]);
  });
  it.each([0, 0.4, -12, Number.NaN])("a length the engine takes as 0 (%s) is no length", (lengthIn) => {
    expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", { kind: "drain", lengthIn })] })).toHaveLength(1);
    expect(bottomLenOf(lengthIn)).toBe(0);
  });
  it("#4191: a flex extension with no length — no hint (one piece in the estimate, its length is the crew's)", () => {
    expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", { kind: "flex" })] })).toEqual([]);
  });
  it("first in the list (it changes the estimate), and counted by «Проверить» and the review's banner (`shownHints`)", () => {
    const x: Drawing = { runs: [R1, run("r2", [0, 600], [360, 600])], downspouts: [ds("d1", "r1", { kind: "drain" })] };
    expect(shownHints(x).map((h) => h.code)).toEqual(["no_ds"]); // by the rules of now
    const all = shownHints(x, 40, OLD);
    expect(all.map((h) => h.code)).toEqual(["ds_bottom_no_len", "no_ds"]);
    expect(ESTIMATE_CODES.has("ds_bottom_no_len")).toBe(true);
  });
});

describe("unit:gutterChecksBottomLen — С2: nothing said where the estimate is right or counts nothing", () => {
  it("a length of 1″ and more; extension and splash block (by the piece); no bottom", () => {
    for (const b of [{ kind: "flex", lengthIn: 48 }, { kind: "drain", lengthIn: 1 }, { kind: "extension" }, { kind: "splash_block" }, { kind: "none" }] as const) {
      expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", b)] })).toEqual([]);
    }
    expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", undefined)] })).toEqual([]);
  });
  it("an outlet only, a downspout that only comes off, one on a gutter that only comes off — the engine puts no bottom", () => {
    const flex = { kind: "drain" as const };
    expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", flex, { outletOnly: true } as Partial<DrawnDownspout>)] })).toEqual([]);
    expect(hints({ runs: [R1], downspouts: [ds("d1", "r1", flex, { install: false } as Partial<DrawnDownspout>)] })).toEqual([]);
    expect(hints({ runs: [run("r1", [0, 0], [360, 0], { install: false })], downspouts: [ds("d1", "r1", flex)] })).toEqual([]);
  });
  it("a downspout off every gutter: only «Downspout не стоит на gutter», not two hints on one downspout", () => {
    const x: Drawing = { runs: [R1], downspouts: [ds("d1", "r1", { kind: "drain", lengthIn: 48 }), ds("d2", "gone", { kind: "drain" })] };
    expect(drawingChecks(x, 40, false, OLD).map((h) => h.code)).toEqual(["ds_off_run"]);
  });
});

describe("unit:gutterChecksBottomLen — С3: the check and the engine agree", () => {
  // a drawing as the canvas makes it (the engine needs the whole kind: material, gauge …)
  const real = (bottom: DrawnDownspout["bottom"]): Drawing =>
    addDownspout(addRun({ runs: [], downspouts: [] }, "r1", [0, 0], [240, 0], DEFAULT_RUN_ATTRS), "d1", [120, 0], 36, { ...DEFAULT_DS_ATTRS, bottom });
  const cases: [string, DrawnDownspout["bottom"]][] = [
    ["flex none", { kind: "flex" }], ["flex 0", { kind: "flex", lengthIn: 0 }], ["flex 0.4", { kind: "flex", lengthIn: 0.4 }], ["flex 48", { kind: "flex", lengthIn: 48 }],
    ["drain none", { kind: "drain" }], ["drain 1", { kind: "drain", lengthIn: 1 }], ["drain 120", { kind: "drain", lengthIn: 120, pipe: "4" }],
  ];
  it.each(cases)("%s: a hint exactly when the estimate has no line of it", (_n, bottom) => {
    const x = real(bottom);
    expect(hints(x).length === 1).toBe(bottomLines(x, bottom.kind).length === 0);
  });
  it("the drain's adapter stays in the estimate with no drain — the money the hint is about", () => {
    const x = real({ kind: "drain" });
    expect(hints(x)).toHaveLength(1);
    expect(bottomLines(x, "drain")).toEqual([]);
    expect(bottomLines(x, "drain_adapter")).toHaveLength(1);
  });
});

describe("unit:gutterChecksBottomLen — С4: no «Оставить так»; the words in three languages", () => {
  it("a «Оставить так» key never hides it (none is ever written; even a stray one: the kind is part of the key)", () => {
    const x: Drawing = { runs: [R1], downspouts: [ds("d1", "r1", { kind: "drain" })] };
    // a stray key of another kind (an old flex one, before #4191) — the drain is a new place, said
    const kept = markOk(x, { key: "ds_bottom_no_len:d1:flex", downspoutId: "d1" });
    expect(hints(kept).map((y) => y.key)).toEqual(["ds_bottom_no_len:d1:drain"]);
  });
  it("RU / EN / ES: the finding names the bottom, where — the downspout and its gutter, the estimate's line; the group «Смета»", () => {
    for (const dict of [ru, en, es] as Record<string, string>[]) {
      expect(dict["mod.gutters.check.ds_bottom_no_len"]).toContain("{b}");
      expect(dict["mod.gutters.check.ds_bottom_no_lenWhere"]).toBe("Downspout D{n} · Gutter №\u00a0{m}");
      expect(dict["mod.gutters.check.ds_bottom_no_lenEst"]).toBeTruthy();
      expect(dict["mod.gutters.check.estimate"]).toBeTruthy();
      expect(dict["mod.gutters.check.prices"]).toBeUndefined();
    }
    expect(ru["mod.gutters.check.estimate"]).toBe("Смета");
  });
});
