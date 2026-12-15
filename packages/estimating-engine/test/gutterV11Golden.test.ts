/**
 * #4197 PR-2b (leader 11.12: «чертёж без splashGuard → parts идентичны версии 11, кроме номера версии»): the engine of version 12 counts
 * a drawing without the outlet's splash guard (`splashGuardOn`) EXACTLY as version 11 did — every part, quantity, reason and advice.
 * The expected output was frozen by the engine of main c763974 (version 11) on the inputs of `fixtures/gutterGoldenInputs.ts`.
 * #4191 (version 13, founder 12.12: «Гибкий удлинитель штуками»): the one change since — a flex extension is one piece. Golden
 * было | стало: «bottom.flex.rect.3x4 · 4 ft» → «· 1 ea»; every other part, quantity, reason and advice — version 11's to the letter.
 * #4406: a coil of a profile × size without a blank width is said — advice `coil_blank_missing` (once a pair). No part or quantity
 * changes; было | стало: «rich» — + advice half_round 6 (its coil had no `blankIn` before either, silently); the others — none.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeGutterParts, GUTTER_PARTS_VERSION } from "../src/gutterParts.js";
import { GOLDEN } from "./fixtures/gutterGoldenInputs.js";

const frozen = JSON.parse(readFileSync(new URL("./fixtures/gutterV11Parts.json", import.meta.url), "utf8")) as { version: string; parts: Record<string, unknown> };
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));
type Part = { key: string; unit: string; qty: string };
/** #4191: what version 13 changed in the frozen output — a flex extension's line by the piece (one a downspout), nothing else */
const flexByPiece = (out: { parts: Part[] }) => ({ ...out, parts: out.parts.map((p) => (p.key.startsWith("bottom.flex.") ? { ...p, unit: "ea", qty: "1" } : p)) });
/** #4406: the one advice added since — no blank width of these pairs (the parts are the frozen ones) */
const BLANK_MISSING: Record<string, { code: "coil_blank_missing"; profile: string; size: string }[]> = { rich: [{ code: "coil_blank_missing", profile: "half_round", size: "6" }] };
const withoutBlank = (out: { advice: { code: string }[] }) => ({ ...out, advice: out.advice.filter((a) => a.code !== "coil_blank_missing") });

describe("unit:gutterV11Golden — no estimate changes without the switch (#4197 PR-2b)", () => {
  it("the frozen parts are version 11's, the engine is 13", () => {
    expect(frozen.version).toBe("11");
    expect(GUTTER_PARTS_VERSION).toBe("13");
    expect(Object.keys(frozen.parts).sort()).toEqual(Object.keys(GOLDEN).sort());
  });
  for (const [name, input] of Object.entries(GOLDEN)) {
    it(`${name}: the parts, quantities, reasons and advice are version 11's to the letter (a flex extension by the piece, #4191)`, () => {
      const out = plain(computeGutterParts(structuredClone(input)));
      expect(withoutBlank(out)).toEqual(flexByPiece(frozen.parts[name] as { parts: Part[] }));
      expect(out.advice.filter((a: { code: string }) => a.code === "coil_blank_missing")).toEqual(BLANK_MISSING[name] ?? []);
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
  it("a drain stays by the foot with its adapter (not asked)", () => {
    const x = structuredClone(GOLDEN.outlets!);
    x.downspouts = x.downspouts.map((d) => (d.bottom.kind === "flex" ? { ...d, bottom: { kind: "drain" as const, lengthIn: 120 } } : d));
    const parts = computeGutterParts(x).parts;
    expect(parts.find((p) => p.key === "bottom.drain.rect.3x4")).toEqual(expect.objectContaining({ unit: "ft", qty: "10" }));
    expect(parts.find((p) => p.key === "bottom.drain_adapter.rect.3x4")?.qty).toBe("1");
  });
});
