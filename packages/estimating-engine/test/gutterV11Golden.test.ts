/**
 * #4197 PR-2b (leader 11.12: «чертёж без splashGuard → parts идентичны версии 11, кроме номера версии»): the engine of version 12 counts
 * a drawing without the outlet's splash guard (`splashGuardOn`) EXACTLY as version 11 did — every part, quantity, reason and advice.
 * The expected output was frozen by the engine of main c763974 (version 11) on the inputs of `fixtures/gutterGoldenInputs.ts`.
 * #4191 (version 13, founder 12.12: «Гибкий удлинитель штуками»): the one change since — a flex extension is one piece. Golden
 * было | стало: «bottom.flex.rect.3x4 · 4 ft» → «· 1 ea»; every other part, quantity, reason and advice — version 11's to the letter.
 * #4479 (founder 16.12, #4411): the coil line carries no blank width — the frozen output lost its `blankIn` attributes (было | стало:
 * 3 coil lines of K 5″/6″ without «blankIn»; no part, quantity, reason or advice changes); #4406's `coil_blank_missing` is gone with it.
 * #4704 (version 14): frozen with the v13 defaults — the engine counts the goldens with the defaults #4704 changed passed back
 * (`V13_DEFAULTS`: 10 ft of waste, corner rivets 6/8/8, the strap kits without anchors and colour); a match proves the formulas did not change.
 * #5149: «run_long_for_downspouts» is counted on the joined line, not on each run — that advice (shown nowhere, no money in it) is left out
 * on both sides; every part, quantity, reason and other advice is still the frozen one to the letter.
 * #5149 (version 16, the founder 23.12: 10 ft of downspout a storey): the downspout lines' reason is `ds_per_story` in the frozen output; their
 * feet here are the same (no part, quantity or advice changes).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeGutterParts, GUTTER_PARTS_VERSION, RULES_BEFORE_17 } from "../src/gutterParts.js";
import { GOLDEN } from "./fixtures/gutterGoldenInputs.js";
import { V13_DEFAULTS } from "./fixtures/gutterV13Defaults.js";

const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterV11Parts.json", import.meta.url), "utf8")) as { version: string; parts: Record<string, unknown> };
/** #5149: the frozen output without the one advice whose rule changed */
const calm = <T,>(x: T): T => JSON.parse(JSON.stringify(x), (k, v) => (k === "advice" && Array.isArray(v) ? v.filter((a) => a.code !== "run_long_for_downspouts") : v));
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
type Part = { key: string; unit: string; qty: string };
/** #4191: what version 13 changed in the frozen output — a flex extension's line by the piece (one a downspout), nothing else */
const flexByPiece = (out: { parts: Part[] }) => ({ ...out, parts: out.parts.map((p) => (p.key.startsWith("bottom.flex.") ? { ...p, unit: "ea", qty: "1" } : p)) });

describe("unit:gutterV11Golden — no estimate changes without the switch (#4197 PR-2b)", () => {
  it("the frozen parts are version 11's, the engine is 17 (#4704, #5149: new defaults, the goldens run on the v13 ones)", () => {
    expect(frozen.version).toBe("11");
    expect(GUTTER_PARTS_VERSION).toBe("17");
    expect(Object.keys(frozen.parts).sort()).toEqual(Object.keys(GOLDEN).sort());
  });
  for (const [name, input] of Object.entries(GOLDEN)) {
    it(`${name}: the parts, quantities, reasons and advice are version 11's to the letter (a flex extension by the piece, #4191)`, () => {
      // #4704: frozen with the v13 defaults — proves the formulas did not change
      const out = plain(computeGutterParts(structuredClone(input), V13_DEFAULTS));
      expect(calm(out)).toEqual(calm(flexByPiece(frozen.parts[name] as { parts: Part[] })));
    });
  }
  it("the same outlets with the switch on — one splash guard more (the frozen output is not a test that passes by itself)", () => {
    const on = structuredClone(GOLDEN.outlets!);
    on.downspouts = on.downspouts.map((d) => (d.id === "o1" ? { ...d, splashGuardOn: "low" } : d));
    const now = computeGutterParts(on).parts.find((p) => p.key === "splashguard.k.6")?.qty;
    const then = (frozen.parts.outlets as { parts: { key: string; qty: string }[] }).parts.find((p) => p.key === "splashguard.k.6")?.qty;
    expect([then, now]).toEqual(["1", "2"]);
  });
});

describe("unit:gutterV11Golden — #4191 golden было | стало: a flex extension by the piece", () => {
  it("было «bottom.flex.rect.3x4 · 4 ft» (version 11) → стало «· 1 ea»; its length (48″) stays in the drawing, not in the money", () => {
    const was = (frozen.parts.outlets as { parts: Part[] }).parts.find((p) => p.key === "bottom.flex.rect.3x4");
    const now = computeGutterParts(structuredClone(GOLDEN.outlets!)).parts.find((p) => p.key === "bottom.flex.rect.3x4");
    expect([was?.unit, was?.qty]).toEqual(["ft", "4"]);
    expect([now?.unit, now?.qty]).toEqual(["ea", "1"]);
  });
  it("a flex extension with no length (a drawing before #4193) — still one piece, not left out of the estimate", () => {
    const x = structuredClone(GOLDEN.outlets!);
    x.downspouts = x.downspouts.map((d) => (d.bottom.kind === "flex" ? { ...d, bottom: { kind: "flex" as const } } : d));
    const now = computeGutterParts(x).parts.find((p) => p.key === "bottom.flex.rect.3x4");
    expect([now?.unit, now?.qty]).toEqual(["ea", "1"]);
  });
  it("a drain: the adapter, no feet of it (#5457; before version 17 — by the foot)", () => {
    const x = structuredClone(GOLDEN.outlets!);
    x.downspouts = x.downspouts.map((d) => (d.bottom.kind === "flex" ? { ...d, bottom: { kind: "drain" as const, lengthIn: 120 } } : d));
    const parts = computeGutterParts(x, RULES_BEFORE_17).parts;
    expect(computeGutterParts(x).parts.some((p) => p.attrs.part === "drain")).toBe(false);
    expect(computeGutterParts(x).parts.find((p) => p.key === "bottom.drain_adapter.rect.3x4")?.qty).toBe("1");
    expect(parts.find((p) => p.key === "bottom.drain.rect.3x4")).toEqual(expect.objectContaining({ unit: "ft", qty: "10" }));
    expect(parts.find((p) => p.key === "bottom.drain_adapter.rect.3x4")?.qty).toBe("1");
  });
});
