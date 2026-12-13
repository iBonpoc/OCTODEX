/**
 * #4225 (leader 11.12: «golden обязателен»): the gutter under an outlet and the engine's whole output (parts, quantities, reasons, advice)
 * of existing drawings do not change — but for the back porch 30 ft away (the error itself): no gutter under its outlet, no splash guard.
 * Frozen by main cfcdad0 before the limit — `fixtures/gutterBelowMain.json`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
import { readFileSync } from "node:fs";
import { computeGutterParts } from "@octo/estimating-engine";
import { outletNowhere, runBelow } from "@/modules/gutters/canvas/water";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { readRules, toRulesOverride } from "@/modules/gutters/settings";
/** #4334: the frozen output is of rivets for the order only — the new defaults (screws, coloured, in the estimate) are tested apart (gutterJoinFasteners) */
const OLD = { use: { dsJoin: "rivet", joinInEstimate: false } };
import { BELOW_GOLDEN } from "./gutterBelowGoldenInputs";

type Out = { below: [string, string | null, boolean][]; parts: { parts: { key: string; attrs: { part?: string } }[] } & Record<string, unknown> };
const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterBelowMain.json", import.meta.url), "utf8")) as { out: Record<string, Out> };
const outOf = (d: Drawing): Out => ({
  below: d.downspouts.map((x) => [x.id, runBelow(d, x)?.id ?? null, outletNowhere(d, x)]),
  parts: JSON.parse(JSON.stringify(computeGutterParts(toMeasurement(d, { method: readRules({}).corner }), toRulesOverride(OLD)))),
});

describe("unit:gutterBelowGolden — no estimate changes but the far porch's (#4225)", () => {
  it("every drawing is frozen", () => expect(Object.keys(frozen.out).sort()).toEqual(Object.keys(BELOW_GOLDEN).sort()));
  for (const name of ["ref", "hard", "demo", "porch8", "near14"]) {
    it(`${name}: the gutter under each downspout and the engine's output to the letter`, () => {
      expect(outOf(BELOW_GOLDEN[name]!())).toEqual(frozen.out[name]);
    });
  }
  it("far30: the outlet has no gutter under it now (it had the back porch), and the estimate loses that splash guard only", () => {
    const now = outOf(BELOW_GOLDEN.far30!()), was = frozen.out.far30!;
    expect(was.below.find((x) => x[0] === "o1")).toEqual(["o1", "low", false]);
    expect(now.below.find((x) => x[0] === "o1")).toEqual(["o1", null, true]);
    const guard = (o: Out) => o.parts.parts.filter((p) => p.attrs.part === "splash_guard");
    expect([guard(was).length, guard(now).length]).toEqual([1, 0]);
    const drop = (o: Out) => ({ ...o.parts, parts: o.parts.parts.filter((p) => p.attrs.part !== "splash_guard") });
    expect(drop(now)).toEqual(drop(was));
  });
});
