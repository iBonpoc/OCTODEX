/**
 * #4197 PR-2b (leader 11.12: «чертёж без splashGuard → parts идентичны версии 11, кроме номера версии»): the engine of version 12 counts
 * a drawing without the outlet's splash guard (`splashGuardOn`) EXACTLY as version 11 did — every part, quantity, reason and advice.
 * The expected output was frozen by the engine of main c763974 (version 11) on the inputs of `fixtures/gutterGoldenInputs.ts`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeGutterParts, GUTTER_PARTS_VERSION } from "../src/gutterParts.js";
import { GOLDEN } from "./fixtures/gutterGoldenInputs.js";

const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterV11Parts.json", import.meta.url), "utf8")) as { version: string; parts: Record<string, unknown> };
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

describe("unit:gutterV11Golden — no estimate changes without the switch (#4197 PR-2b)", () => {
  it("the frozen parts are version 11's, the engine is 12", () => {
    expect(frozen.version).toBe("11");
    expect(GUTTER_PARTS_VERSION).toBe("12");
    expect(Object.keys(frozen.parts).sort()).toEqual(Object.keys(GOLDEN).sort());
  });
  for (const [name, input] of Object.entries(GOLDEN)) {
    it(`${name}: the parts, quantities, reasons and advice are version 11's to the letter`, () => {
      expect(plain(computeGutterParts(structuredClone(input)))).toEqual(frozen.parts[name]);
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
