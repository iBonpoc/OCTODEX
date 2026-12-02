/**
 * Правило 32 (решение основателя 01.12.2026, #3241: «Для каждого пункта своя иконка должна быть»; DS §18.1 «Свой значок у пункта»):
 * в одном меню, списке или панели два пункта с одинаковым РИСУНКОМ не стоят. Сравниваем рисунки, а не имена:
 * в icons.json есть одинаковые рисунки под разными именами (`route` = `navigate`, `estimate` = `clipboard`…).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { icons, iconLayers } from "../../../packages/design-tokens/src/icons";
import { FAB_SETS, SECTIONS, fabItems, type FabSet } from "../src/nav/sections";
import type { Role } from "../src/data/types";

const drawing = (name: string): string => {
  const d = (icons as Record<string, string>)[name];
  if (d === undefined) throw new Error(`нет значка «${name}» в icons.json`);
  return JSON.stringify([d, (iconLayers as Record<string, unknown>)[name] ?? null]);
};

/** пары пунктов одного набора с одинаковым рисунком: «a=b» */
export function sameDrawings(items: readonly { id: string; icon: string }[]): string[] {
  const seen = new Map<string, string>();
  const out: string[] = [];
  for (const it of items) {
    const k = drawing(it.icon);
    const prev = seen.get(k);
    if (prev) out.push(`${prev}=${it.id} (${it.icon})`);
    else seen.set(k, `${it.id}`);
  }
  return out;
}

const ROLES: Role[] = ["director", "dispatcher", "sales", "tech"];
const src = (f: string) => fs.readFileSync(path.join(__dirname, "../src", f), "utf8");
/** значки-литералы `icon: "x"` внутри куска исходника */
const literalIcons = (code: string) => [...code.matchAll(/icon:\s*"(\w+)"/g)].map((m, i) => ({ id: `#${i + 1}`, icon: m[1] }));

describe("правило 32: у каждого пункта свой значок (по рисунку)", () => {
  it("сравнение — по рисунку: псевдонимы ловятся", () => {
    expect(sameDrawings([{ id: "a", icon: "route" }, { id: "b", icon: "navigate" }])).toEqual(["a=b (navigate)"]);
    expect(sameDrawings([{ id: "a", icon: "route" }, { id: "b", icon: "pin" }])).toEqual([]);
  });

  it("меню разделов (боковое, «Ещё», нижняя панель)", () => {
    expect(sameDrawings(SECTIONS)).toEqual([]);
  });

  it("каждый набор «＋» для каждой роли", () => {
    const ctx = { customerId: "c", propertyId: "p", leadId: "l", jobId: "j", visitId: "v", inspection: true };
    for (const set of Object.keys(FAB_SETS) as FabSet[])
      for (const role of ROLES) expect(sameDrawings(fabItems(set, role, ctx)), `${set} · ${role}`).toEqual([]);
  });

  it("группы поиска", () => {
    const code = src("app/search.tsx");
    const group = code.slice(code.indexOf("const GROUP"), code.indexOf("};", code.indexOf("const GROUP")));
    const items = literalIcons(group);
    expect(items.length).toBeGreaterThan(5);
    expect(sameDrawings(items)).toEqual([]);
  });

  it("лента истории работы", () => {
    const items = literalIcons(src("features/jobHistory.ts"));
    expect(items.length).toBeGreaterThan(5);
    expect(sameDrawings(items)).toEqual([]);
  });

  it("шторка угла Gutters (#3071: «Разъединить» — свой рисунок `unlink`, внешний и внутренний угол — разные)", () => {
    const items = literalIcons(src("modules/gutters/draw/CornerSheet.tsx"));
    expect(items.map((x) => x.icon)).toEqual(["cornerOut", "cornerIn", "unlink"]);
    expect(sameDrawings(items)).toEqual([]);
  });
});
