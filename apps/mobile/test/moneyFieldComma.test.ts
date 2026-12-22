/**
 * #869: the money and percent fields of sheets and forms (`MoneyField`, `PctField` in features/fields.tsx — payment, refund,
 * progress bill, catalog price and cost, lead budget, the estimate's fixed discount and deposit) read the text the way
 * NumberField does (DS А6.2): «12,50» is $12.50, never $1,250 (an iPhone in a region with a decimal comma has no «.» on its
 * number keyboard); «-5», «1e5» change nothing; a percent above its ceiling is an error, not a quiet cut to 100 %.
 * Before the fix the fields called the engine's `parseMoneyToCents` directly, which drops every comma: «12,50» → 125000.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseMoneyToCents } from "@octo/estimating-engine";
import { parseBps, parseBpsUpTo, parseCents, typedValue } from "../src/ui/numberInput";

const src = (p: string) => fs.readFileSync(path.join(__dirname, "../src", p), "utf8");
const ok = (value: number) => ({ state: "ok", value });
const BAD = { state: "bad" };

describe("#869 money text → cents (the fields' reading)", () => {
  it("a decimal comma is the decimal; the US thousands still read", () => {
    expect(parseCents("12,50")).toEqual(ok(1250));
    expect(parseCents("12,5")).toEqual(ok(1250));
    expect(parseCents("1,250.00")).toEqual(ok(125000));
    expect(parseCents("1,250")).toEqual(ok(125000));
    expect(parseCents("$ 40")).toEqual(ok(4000));
  });
  it("a minus, an exponent, letters are an error (the value stays), an unfinished «12,» waits", () => {
    for (const s of ["-5", "$ -5", "1e5", "abc", "12.345"]) expect(parseCents(s), s).toEqual(BAD);
    expect(parseCents("12,")).toEqual({ state: "partial" });
    expect(parseCents("")).toEqual({ state: "empty" });
  });
  it("the engine's raw parser is en-US only — this is why the fields must not call it on what a person types", () => {
    expect(parseMoneyToCents("12,50")).toBe(125000);
  });
});

describe("#869 what a typed text does to the value (the fields' hook, useParsedNumber)", () => {
  it("a number → the value; empty → 0; unfinished or bad → nothing (the value that stood stays, the screen is told)", () => {
    expect(typedValue(parseCents("12,50"))).toBe(1250);
    expect(typedValue(parseCents(""))).toBe(0);
    for (const s of ["12,", "-5", "1e5", "1.500,5", "0,5000"]) expect(typedValue(parseCents(s)), s).toBeNull();
    expect(typedValue(parseBpsUpTo("150", 10000))).toBeNull();
  });
});

describe("#869 percent with a ceiling", () => {
  it("above 100 % is an error, not 100 %", () => {
    expect(parseBpsUpTo("150", 10000)).toEqual({ state: "bad", over: true });
    expect(parseBpsUpTo("100", 10000)).toEqual(ok(10000));
    expect(parseBpsUpTo("8,25", 10000)).toEqual(ok(825));
    expect(parseBps("150")).toEqual(ok(15000));
  });
  it("more than two decimals is an error, not a quiet rounding (was 8.875 → 8.88)", () => {
    expect(parseBps("8.875")).toEqual(BAD);
  });
});

describe("#869 the fields use the shared reading (source guard)", () => {
  const fields = src("features/fields.tsx");
  it("MoneyField and PctField do not parse with the engine's en-US parsers", () => {
    expect(fields).not.toMatch(/parseMoneyToCents/);
    expect(fields).not.toMatch(/parsePctToBps/);
    expect(fields).toMatch(/useParsedNumber\(\{ value: cents, toText: centsToText, parse: parseCents, onChange, onBad, onTyped, row: unit \}\)/);
    expect(fields).toMatch(/parseBpsUpTo\(s, maxBps\)/);
  });
  it("the sheets that record money turn their button off while the field says its text is wrong", () => {
    expect(src("features/ContractStatement.tsx")).toMatch(/disabled=\{progress <= 0 \|\| badAmount\}/);
    // #4858 PR3б-2: and while no way is picked («Другое…» without its name)
    expect(src("features/payments/PaySheet.tsx")).toMatch(/disabled=\{amount <= 0 \|\| badAmount( \|\| !pick\.ready)?\}/);
    expect(src("features/payments/RefundSheet.tsx")).toMatch(/const valid = amount > 0 && amount <= max && !badAmount;/);
  });
  it("#3325: the estimate's discount and deposit in % — a ceiling and the words under the row, no quiet cut; the $ fields say it too", () => {
    const s = src("app/estimate/new.tsx");
    expect(s).not.toMatch(/Math\.min\(b, 10000\)/);
    expect(s.match(/<PctField unit [^>]*maxBps=\{10000\}[^>]*onTyped=/g)?.length).toBe(2);
    expect(s.match(/<MoneyField unit [^>]*onTyped=/g)?.length).toBe(2);
  });
  it("#5051: the estimate stops «Отправить», «Готово» and «Сохранить шаблон» before anything else they do", () => {
    const s = src("app/estimate/new.tsx");
    expect(s).toMatch(/const save = async \([^)]*\) => \{\n(\s*\/\/[^\n]*\n)*\s*if \(stopTyped\(send \? "send" : "save"\)\) return;/);
    expect(s).toMatch(/const saveTemplate = \(\) => \{\n\s*if \(!tplEdit \|\| stopTyped\("save"\)\) return;/);
  });
  it("#5051: every form with a money or percent field asks it before «Сохранить» (the supplier's order has its rate in a row of its own)", () => {
    for (const p of ["app/catalog/[id].tsx", "features/lead/LeadParts.tsx", "features/ContractStatement.tsx", "features/payments/PaySheet.tsx", "features/payments/RefundSheet.tsx", "features/payments/CreditNoteSheet.tsx"]) {
      const fields = src(p).match(/<(MoneyField|PctField)\b/g)?.length ?? 0;
      expect(fields, p).toBeGreaterThan(0);
      expect(src(p).match(/onBad=/g)?.length, p).toBe(fields);
    }
  });
  it("#3325: the supplier's purchase tax is read by the shared reading, not the engine's raw parser with a cut", () => {
    const s = src("app/suppliers/[id].tsx");
    expect(s).not.toMatch(/parsePctToBps|Math\.min\(b, 10000\)/);
    expect(s).toMatch(/readSupplierTax\(/);
  });
  it("the progress bill, the supplier tax of an item and the company's deposit do not cut a percent to 100 quietly", () => {
    for (const p of ["features/ContractStatement.tsx", "app/catalog/[id].tsx", "app/company/[section].tsx"]) {
      const s = src(p);
      expect(s, p).not.toMatch(/<PctField[^>]*Math\.min\(b, 10000\)/);
      // #4740: the company's deposit is `MarkupInput` (empty = none) with the same ceiling — over 100 % is an error, never a cut
      expect(s, p).toMatch(/<(PctField|MarkupInput)[^>]*maxBps=\{10000\}/);
    }
  });
});
