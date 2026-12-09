/** unit:recordLine — the record's line over its name (#3850, DS §12.13 «Строка вида»). */
import { describe, expect, it } from "vitest";
import { recordLine, recordOver } from "../src/ui/recordLine";

describe("recordLine", () => {
  it("«Вид · номер»; no number — the kind word alone, never a hanging « · »", () => {
    expect(recordLine("Работа", "JOB-0006")).toBe("Работа · JOB-0006");
    expect(recordLine("Работа", undefined)).toBe("Работа");
    expect(recordLine("Работа", "  ")).toBe("Работа");
    expect(recordLine("Выезд", "JOB-0006", "2 из 3")).toBe("Выезд · JOB-0006 · 2 из 3");
  });
});

describe("recordOver — the kind word never twice", () => {
  it("a name that is not the kind: the line is drawn", () => {
    expect(recordOver("Bathroom remodel", "Работа", "JOB-0006")).toBe("Работа · JOB-0006");
    expect(recordOver("Kitchen remodel", "Работа", "JOB-0012")).toBe("Работа · JOB-0012");
    expect(recordOver("Bathroom remodel", "Смета", undefined)).toBe("Смета");
  });
  it("a document named by its kind (#2843 (а)): no line", () => {
    expect(recordOver("Смета EST-0005", "Смета", "EST-0005")).toBeUndefined();
    expect(recordOver("Счёт INV-0004", "Счёт", "INV-0004")).toBeUndefined();
    expect(recordOver("Выезд · Fri, Nov 6", "Выезд")).toBeUndefined();
    expect(recordOver("Доп. работы №1", "Доп. работы", "CO-0001")).toBeUndefined();
    expect(recordOver("Estimate EST-0005", "estimate", "EST-0005")).toBeUndefined();
  });
});
