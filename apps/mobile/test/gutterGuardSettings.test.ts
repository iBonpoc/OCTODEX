/** Spec 73 PR-B (§4.4): «Защита и демонтаж» в настройках модуля Gutters — чтение, умолчания, правила движка. */
import { describe, expect, it } from "vitest";
import { computeGutterParts, DEFAULT_GUARD_KITS, GUARD_CHOICES, type MeasuredRun } from "@octo/estimating-engine";
import { guardChoices, readUse, toRulesOverride, USE_NUMS } from "../src/modules/gutters/settings";

const run: Omit<MeasuredRun, "lengthIn"> = { id: "1", profile: "k", size: "6", material: "alu_032", color: "white", story: 1, hanger: "hidden", ends: [{ kind: "cap" }, { kind: "cap" }], houseSide: "R" };
const parts = (raw: unknown, r: Partial<MeasuredRun>) => computeGutterParts({ runs: [{ ...run, lengthIn: 480, ...r }], corners: [], downspouts: [] }, toRulesOverride(raw)).parts;
const q = (ps: ReturnType<typeof parts>, key: string) => ps.find((p) => p.key === key)?.qty;

describe("умолчания (пустые настройки = как раньше)", () => {
  it("все 7 видов в выборе, винты по набору вида, для новых — без сетки и «Новый», вывоз и вопрос включены", () => {
    for (const raw of [undefined, {}, { use: "x" }]) {
      const u = readUse(raw);
      expect(guardChoices(raw)).toEqual([...GUARD_CHOICES]);
      for (const g of GUARD_CHOICES) expect(u.guardScrews[g], g).toBe(DEFAULT_GUARD_KITS[g]!.parts.find((p) => p.part === "screw")?.per ?? 0);
      expect(u.guardNew).toBe("none");
      expect(u.workNew).toBe("new");
      expect(u.haulLine).toBe(true);
      expect(u.askTearOff).toBe(true);
    }
  });
  it("мусор отбрасывается: чужой вид, винты вне пределов, неизвестная работа", () => {
    const u = readUse({ use: { guardScrews: { micromesh: 99, brush: -1, leafx: 3 }, guardNew: "leafx", workNew: "demolish", haulLine: "yes", guardOff: ["screen", "leafx", 5] } });
    expect(u.guardScrews.micromesh).toBe(3);
    expect(u.guardScrews.brush).toBe(0);
    expect(u.guardScrews).not.toHaveProperty("leafx");
    expect(u.guardNew).toBe("none");
    expect(u.workNew).toBe("new");
    expect(u.haulLine).toBe(true);
    expect(u.guardOff).toEqual(["screen"]);
    expect(USE_NUMS.guardScrews).toMatchObject({ min: 0, max: 6 });
  });
});

describe("выбор видов и «для новых»", () => {
  it("выключенный вид уходит из выбора; «для новых» выключенным видом быть не может", () => {
    const raw = { use: { guardOff: ["screen", "brush"], guardNew: "brush", workNew: "replace" } };
    expect(guardChoices(raw)).toEqual(GUARD_CHOICES.filter((g) => g !== "screen" && g !== "brush"));
    expect(readUse(raw).guardNew).toBe("none");
    expect(readUse(raw).workNew).toBe("replace");
    expect(readUse({ use: { guardNew: "hinged" } }).guardNew).toBe("hinged");
  });
  it("все виды выключить нельзя: последний остаётся в выборе", () => {
    expect(guardChoices({ use: { guardOff: [...GUARD_CHOICES] } })).toEqual(["micromesh"]);
  });
});

describe("правила движка из настроек (Н6, С4)", () => {
  it("винтов на кусок — из настроек: 30 ft микросетки, 8 кусков × 2 = 16 винтов; 0 — без винтов", () => {
    expect(q(parts({ use: { guardScrews: { micromesh: 2 } } }, { lengthIn: 360, guardsIn: 360, guardType: "micromesh" }), "screw.8x05")).toBe("16");
    expect(q(parts({ use: { guardScrews: { micromesh: 0 } } }, { lengthIn: 360, guardsIn: 360, guardType: "micromesh" }), "screw.8x05")).toBeUndefined();
    expect(q(parts({}, { lengthIn: 360, guardsIn: 360, guardType: "micromesh" }), "screw.8x05")).toBe("24");
  });
  it("щётка с винтами из настроек получает винты (у набора их нет)", () => {
    expect(q(parts({ use: { guardScrews: { brush: 1 } } }, { lengthIn: 84, guardsIn: 84, guardType: "brush" }), "screw.8x05")).toBe("3");
  });
  it("«Вывоз мусора отдельной строкой» выключен — строки вывоза нет, демонтаж остаётся", () => {
    expect(q(parts({ use: { haulLine: false } }, { tearOff: true }), "labor.haul")).toBeUndefined();
    expect(q(parts({ use: { haulLine: false } }, { tearOff: true }), "labor.tearoff.story1")).toBe("40");
    expect(q(parts({}, { tearOff: true }), "labor.haul")).toBe("1");
  });
});
