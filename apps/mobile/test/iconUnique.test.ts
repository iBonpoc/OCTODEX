/**
 * Правило 32 (решение основателя 01.12.2026, #3241: «Для каждого пункта своя иконка должна быть»; DS §18.1 «Свой значок у пункта»):
 * в одном меню, списке или панели два пункта с одинаковым РИСУНКОМ не стоят. Сравниваем рисунки, а не имена:
 * в icons.json есть одинаковые рисунки под разными именами (`route` = `navigate`, `estimate` = `clipboard`…).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { icons, iconLayers } from "../../../packages/design-tokens/src/icons";
import { statusGlyph, statusIcon, type StatusName } from "@octo/design-tokens";
import { FAB_SETS, SECTIONS, fabItems, type FabSet } from "../src/nav/sections";
import type { Role } from "../src/data/types";
import { SCREENS as SHOWCASE } from "../src/features/showcase/registry";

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

  // слово основателя 02.12.2026 (#2541): «Пунктир и круг с чертой» — черновик пунктиром, «нет сметы / отменён» кругом с чертой;
  // шесть значков статуса стоят рядом в одном списке (плашки строк, витрина «Значки» → «Статусы») — рисунки разные
  it("значки статуса: пять тонов и черновик — шесть разных рисунков", () => {
    const items = [...(Object.keys(statusIcon) as StatusName[]).map((k) => ({ id: k, icon: statusGlyph(k) })), { id: "draft", icon: statusGlyph("neutral", true) }];
    expect(items.map((x) => x.icon)).toEqual(["ok", "info", "warn", "bad", "neutral", "draft"]);
    expect(sameDrawings(items)).toEqual([]);
  });

  // слово основателя 02.12.2026 (#2528): «Значок таймера. Как в iOS системе» — циферблат с делениями и стрелкой, свой рисунок:
  // не песочные часы (было), не секундомер (`stopwatch`, «Движение» витрины), не часы срока (`clock`), не статусы
  it("таймер выезда: свой рисунок «как в iOS», строка таймера берёт его", () => {
    const near = ["timer", "stopwatch", "hourglass", "clock", "ok", "info", "bad", "neutral", "draft", "minusCircle"].map((k) => ({ id: k, icon: k }));
    expect(sameDrawings(near)).toEqual([]);
    expect(src("ui/figures.tsx")).toMatch(/export function TimerLine[\s\S]*?<Icon name="timer"/);
    expect(src("ui/figures.tsx")).not.toMatch(/name="hourglass"/);
  });

  it("разделы витрины «Дизайн-система» (у «Движения» — секундомер, не таймер выезда)", () => {
    expect(sameDrawings(SHOWCASE.filter((x) => x.icon).map((x) => ({ id: x.id, icon: x.icon! })))).toEqual([]);
    expect(SHOWCASE.find((x) => x.id === "motion")?.icon).toBe("stopwatch");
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
