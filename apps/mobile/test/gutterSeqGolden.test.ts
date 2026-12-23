/**
 * #4230 Б (leader 11.12: «golden-тест движка до/после, с seq и без»): the numbers and the engine's whole output (parts, quantities,
 * reasons, advice) of existing drawings do not change. Frozen by main 16ce9ea + #4231 (bb071e8) before the ordinal — `fixtures/gutterSeqMain.json`.
 * Each drawing: the rows as written before (no seq) → the same; numbered on this phone → the same; numbered, read back in the server's
 * order (by id) → the same.
 * #4479 (founder 16.12, #4411): the coil line carries no blank width — the frozen output lost its 5 `blankIn` attributes (no part,
 * quantity, reason or advice changes); #4406's `coil_blank_missing` is gone with it.
 * #5149: «run_long_for_downspouts» is counted on the joined line, not on each run — that advice (shown nowhere, no money in it) is left out
 * on both sides; every part, quantity, reason and other advice is still the frozen one to the letter.
 * #5149 (the founder 23.12: 10 ft of downspout a storey): было | стало in the frozen output — «hard» 60 → 40 ft of downspout, 5 → 4 sticks,
 * 16 → 12 rivets (4 one-storey pipes, bent on site); every downspout line says `ds_per_story`; nothing else changes.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeGutterParts } from "@octo/estimating-engine";
import { fromElements, toElements, type ElementRow } from "@/modules/gutters/canvas/model";
import { partNos } from "@/modules/gutters/canvas/partNo";
import { numberMissing } from "@/modules/gutters/canvas/seq";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { readRules, toRulesOverride } from "@/modules/gutters/settings";
/** #4334, #4335: the frozen output is of rivets and the wall's fasteners for the order only, the masonry anchor — the new defaults are tested apart (gutterJoinFasteners, gutterWallEstimate) */
const OLD = { use: { dsJoin: "rivet", joinInEstimate: false, wallInEstimate: false, anchor: "masonry" } };
import { SEQ_GOLDEN } from "./gutterSeqGoldenInputs";
import { V13_BENT, V13_WALL_KITS, withV13 } from "./gutterV13Defaults";

const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterSeqMain.json", import.meta.url), "utf8")) as { out: Record<string, unknown> };
/** #5149: the frozen output without the one advice whose rule changed */
const calm = <T,>(x: T): T => JSON.parse(JSON.stringify(x), (k, v) => (k === "advice" && Array.isArray(v) ? v.filter((a) => a.code !== "run_long_for_downspouts") : v));
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const outOf = (d: Drawing) => {
  const n = partNos(d);
  // #4704: frozen with the v13 defaults (gutterV13Defaults) — the output to the letter proves the formulas did not change
  const out = json(computeGutterParts(toMeasurement(d, { method: readRules({}).corner }), { ...toRulesOverride(withV13(OLD)), wallKits: V13_WALL_KITS, ...V13_BENT }));
  return { nos: { run: [...n.run], ds: [...n.ds], outlet: [...n.outlet] }, parts: calm(out) };
};
const byId = (rows: readonly ElementRow[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));

describe("unit:gutterSeqGolden — no number and no estimate of an existing drawing changes (#4230 Б)", () => {
  it("every drawing is frozen", () => expect(Object.keys(frozen.out).sort()).toEqual(Object.keys(SEQ_GOLDEN).sort()));
  for (const [name, mk] of Object.entries(SEQ_GOLDEN)) {
    const old = json(toElements(mk(), "m"));
    it(`${name}: an old drawing (no seq) — the numbers and the engine's output to the letter`, () => {
      expect(old.every((r) => !("seq" in r.attrs))).toBe(true);
      expect(outOf(fromElements(old))).toEqual(calm(frozen.out[name]));
    });
    it(`${name}: numbered on this phone — the same`, () => {
      expect(outOf(numberMissing(fromElements(old)))).toEqual(calm(frozen.out[name]));
    });
    it(`${name}: numbered, read on another phone in the server's order — the same`, () => {
      const rows = json(toElements(numberMissing(fromElements(old)), "m"));
      expect(rows.every((r) => typeof r.attrs.seq === "number")).toBe(true);
      expect(outOf(fromElements(byId(rows)))).toEqual(calm(frozen.out[name]));
    });
  }
  it("mixed: the frozen output is not a test that passes by itself — the server's order without seq gives other numbers and another corner", () => {
    const rows = json(toElements(SEQ_GOLDEN.mixed!(), "m"));
    expect(outOf(fromElements(byId(rows)))).not.toEqual(calm(frozen.out.mixed));
  });
});
