/**
 * #5381 PR 3 (orchestrator's decisions, 25.12): the drawing's section shown kind by kind (a view only), «Отправить снова», one word
 * «Обновить смету» and «Ваши изменения сохранятся».
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import { viewRows } from "../src/features/sectionLayout";
import { rowKey } from "../src/features/sortable";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const line = (id: string, group: CustomLine["group"], sectionId = "m"): CustomLine => ({ id, group, name: id, quantity: "1", unit: "ea", unitPriceCents: 100, sectionId });
const said = (rows: ReturnType<typeof viewRows>) => rows.map((r) => (r.type === "line" ? r.line.id : r.type === "kind" ? `K:${r.group}` : r.type));

describe("#5381: «Материалы» / «Работа» inside a section of the drawing", () => {
  const module = { id: "m", kind: "module" as const, title: "Drawing" };

  it("two kinds — a heading over each, materials first; the data is not touched", () => {
    const lines = [line("a", "material"), line("b", "labor"), line("c", "material")];
    const before = JSON.stringify(lines);
    expect(said(viewRows({ lines, sections: [module] }, new Set(), true, true))).toEqual(["section", "K:material", "a", "c", "K:labor", "b", "add"]);
    expect(JSON.stringify(lines)).toBe(before);
  });

  it("one kind, a person's own section, a folded one or another reader of the list — no heading", () => {
    const two = [line("a", "material"), line("b", "labor")];
    expect(said(viewRows({ lines: [line("a", "material")], sections: [module] }, new Set(), false, true))).toEqual(["section", "a"]);
    expect(said(viewRows({ lines: two, sections: [{ id: "m", title: "Mine" }] }, new Set(), false, true))).toEqual(["section", "a", "b"]);
    expect(said(viewRows({ lines: two, sections: [module] }, new Set(["m"]), false, true))).toEqual(["section"]);
    expect(said(viewRows({ lines: two, sections: [module] }))).toEqual(["section", "a", "b"]);
  });

  it("a heading has its own key in the dragged list", () => {
    const keys = viewRows({ lines: [line("a", "material"), line("b", "labor")], sections: [module] }, new Set(), false, true).map(rowKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("#5381: words", () => {
  it("«Отправить снова», not «Отправить изменения»", () => {
    expect([ru["r1.est.sendChanges"], en["r1.est.sendChanges"], es["r1.est.sendChanges"]]).toEqual(["Отправить снова", "Send again", "Enviar de nuevo"]);
  });

  it("one word «Обновить смету» on the drawing and on the lead, and «Ваши изменения сохранятся» by it", () => {
    for (const d of [ru, en, es]) expect(d["mod.gutters.est.staleUpdate"]).toBe(d["mod.gutters.est.update"]);
    for (const k of ["mod.gutters.est.keeps", "mod.gutters.est.staleKeeps", "mod.gutters.est.engineKeeps", "mod.gutters.est.staleHint", "mod.gutters.now.update"] as const)
      expect(ru[k]).toContain("Ваши изменения сохранятся");
  });
});
