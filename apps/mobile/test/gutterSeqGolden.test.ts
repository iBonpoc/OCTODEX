/**
 * #4230 Б (leader 11.12: «golden-тест движка до/после, с seq и без»): the numbers and the engine's whole output (parts, quantities,
 * reasons, advice) of existing drawings do not change. Frozen by main 16ce9ea + #4231 (bb071e8) before the ordinal — `fixtures/gutterSeqMain.json`.
 * Each drawing: the rows as written before (no seq) → the same; numbered on this phone → the same; numbered, read back in the server's
 * order (by id) → the same.
 * #4406: the one advice added since — `coil_blank_missing` of a pair without a blank width (no part or quantity changes); было | стало:
 * «mixed» — + half_round 6 (its coil had no width before either, silently); the others — none.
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

const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterSeqMain.json", import.meta.url), "utf8")) as { out: Record<string, unknown> };
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const BLANK_MISSING: Record<string, unknown[]> = { mixed: [{ code: "coil_blank_missing", profile: "half_round", size: "6" }] };
let blankSeen: unknown[] = [];
const outOf = (d: Drawing) => {
  const n = partNos(d);
  const out = json(computeGutterParts(toMeasurement(d, { method: readRules({}).corner }), toRulesOverride(OLD)));
  blankSeen = out.advice.filter((a) => a.code === "coil_blank_missing");
  return { nos: { run: [...n.run], ds: [...n.ds], outlet: [...n.outlet] }, parts: { ...out, advice: out.advice.filter((a) => a.code !== "coil_blank_missing") } };
};
const byId = (rows: readonly ElementRow[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));

describe("unit:gutterSeqGolden — no number and no estimate of an existing drawing changes (#4230 Б)", () => {
  it("every drawing is frozen", () => expect(Object.keys(frozen.out).sort()).toEqual(Object.keys(SEQ_GOLDEN).sort()));
  for (const [name, mk] of Object.entries(SEQ_GOLDEN)) {
    const old = json(toElements(mk(), "m"));
    it(`${name}: an old drawing (no seq) — the numbers and the engine's output to the letter`, () => {
      expect(old.every((r) => !("seq" in r.attrs))).toBe(true);
      expect(outOf(fromElements(old))).toEqual(frozen.out[name]);
      expect(blankSeen).toEqual(BLANK_MISSING[name] ?? []);
    });
    it(`${name}: numbered on this phone — the same`, () => {
      expect(outOf(numberMissing(fromElements(old)))).toEqual(frozen.out[name]);
    });
    it(`${name}: numbered, read on another phone in the server's order — the same`, () => {
      const rows = json(toElements(numberMissing(fromElements(old)), "m"));
      expect(rows.every((r) => typeof r.attrs.seq === "number")).toBe(true);
      expect(outOf(fromElements(byId(rows)))).toEqual(frozen.out[name]);
    });
  }
  it("mixed: the frozen output is not a test that passes by itself — the server's order without seq gives other numbers and another corner", () => {
    const rows = json(toElements(SEQ_GOLDEN.mixed!(), "m"));
    expect(outOf(fromElements(byId(rows)))).not.toEqual(frozen.out.mixed);
  });
});
