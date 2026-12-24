/**
 * #4225 (leader 11.12: «golden обязателен»): the gutter under an outlet and the engine's whole output (parts, quantities, reasons, advice)
 * of existing drawings do not change — but for the back porch 30 ft away (the error itself): no gutter under its outlet, no splash guard.
 * Frozen by main cfcdad0 before the limit — `fixtures/gutterBelowMain.json`.
 * #5149: «run_long_for_downspouts» is counted on the joined line, not on each run — that advice (shown nowhere, no money in it) is left out
 * on both sides; every part, quantity, reason and other advice is still the frozen one to the letter.
 * #5149 (the founder 23.12: 10 ft of downspout a storey): было | стало in the frozen output — «hard» 60 → 40 ft of downspout, 5 → 4 sticks,
 * 16 → 12 rivets (4 one-storey pipes, bent on site); every downspout line says `ds_per_story`; nothing else changes.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
import { readFileSync } from "node:fs";
import { computeGutterParts } from "@octo/estimating-engine";
import { outletNowhere, runBelow } from "@/modules/gutters/canvas/water";
import { toMeasurement, type Drawing } from "@/modules/gutters/geometry";
import { readRules, toRulesOverride } from "@/modules/gutters/settings";
/** #4334, #4335: the frozen output is of rivets and the wall's fasteners for the order only, the masonry anchor — the new defaults are tested apart (gutterJoinFasteners, gutterWallEstimate) */
const OLD = { use: { dsJoin: "rivet", joinInEstimate: false, wallInEstimate: false, anchor: "masonry" } };
import { BELOW_GOLDEN } from "./gutterBelowGoldenInputs";
import { V13_BENT, V13_WALL_KITS, withV13 } from "./gutterV13Defaults";

type Out = { below: [string, string | null, boolean][]; parts: { parts: { key: string; attrs: { part?: string } }[] } & Record<string, unknown> };
/** #5149: the frozen output without the one advice whose rule changed */
const calm = <T,>(x: T): T => JSON.parse(JSON.stringify(x), (k, v) => (k === "advice" && Array.isArray(v) ? v.filter((a) => a.code !== "run_long_for_downspouts") : v));
const frozen = calm(JSON.parse(readFileSync(new URL("./fixtures/gutterBelowMain.json", import.meta.url), "utf8")) as { out: Record<string, Out> });
// #4305: the frozen output predates «splash guard из катушки» (the module's default since): it is compared with a bought splash guard —
// the same engine output as before; the default changes the purchase coil only (the test at the end)
const BOUGHT = { rules: { splashCoil: false }, use: OLD.use };
const outOf = (d: Drawing, settings: unknown = BOUGHT): Out => ({
  below: d.downspouts.map((x) => [x.id, runBelow(d, x)?.id ?? null, outletNowhere(d, x)]),
  // #4704: frozen with the v13 defaults (gutterV13Defaults) — the output to the letter proves the formulas did not change
  parts: calm(JSON.parse(JSON.stringify(computeGutterParts(toMeasurement(d, { method: readRules(settings).corner }), { ...toRulesOverride(withV13(settings as { rules?: object; use?: object })), wallKits: V13_WALL_KITS, ...V13_BENT })))),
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
  it("#4305: «из катушки» (the default) changes only the purchase coil — every estimate part is the same", () => {
    for (const name of ["ref", "hard", "demo", "porch8", "near14", "far30"]) {
      const d = BELOW_GOLDEN[name]!();
      const client = (o: Out) => o.parts.parts.filter((p) => (p as { use?: string }).use !== "purchase");
      const coil = outOf(d, { use: OLD.use }), bought = outOf(d);
      expect(client(coil), name).toEqual(client(bought));
      const changed = coil.parts.parts.filter((p) => JSON.stringify(p) !== JSON.stringify(bought.parts.parts.find((x) => x.key === p.key)));
      expect(changed.every((p) => p.key.startsWith("coil.") || p.key.startsWith("section.")), name).toBe(true);
    }
  });
});
