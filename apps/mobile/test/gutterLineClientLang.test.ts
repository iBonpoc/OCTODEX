/** #4468 (правило 7): строка сметы клиенту — на языке клиента, даже когда позицию прайса модуль создал на языке приложения («Anchor · пластиковый»). */
import { describe, expect, it } from "vitest";
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { tFor } from "../src/i18n/translate";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { computeGutterParts } from "@octo/estimating-engine";
import { laborRows, materialRows, matchAttrs, missingItems, partName, sampleJob } from "../src/modules/gutters/prices";
import { moduleNamed } from "../src/modules/gutters/moduleNamed";

const anchor = { key: "anchor:plastic", kind: "material", unit: "ea", qty: "4", section: "hangers", use: "estimate", attrs: { part: "anchor", anchor: "plastic" } } as unknown as PartQty;
const ru = tFor("ru");
// позиция, созданная кнопкой «создать» на русском экране (missingItems + partName с переводчиком приложения)
const made = (name: string): CatalogItem => ({ id: "it-anchor", kind: "material", name, unit: "ea", priceCents: 50, attributes: matchAttrs(anchor) });
const lineName = (lang: "en" | "es" | "ru", it: CatalogItem) =>
  linesFromParts([anchor], [it], (p) => partName(tFor(lang), p), () => "l1", undefined, undefined, undefined, undefined, undefined, moduleNamed)[0]!.name;

describe("#4468: имя строки сметы — на языке клиента", () => {
  const ruName = partName(ru, anchor);
  it("позиция названа модулем по-русски — клиенту en/es своё слово, не «пластиковый»", () => {
    expect(ruName).toContain("пластиковый");
    // #4370 п.2: the specification in brackets
    expect(lineName("en", made(ruName))).toBe("Anchor (plastic)");
    expect(lineName("es", made(ruName))).toContain("de plástico");
    expect(lineName("ru", made(ruName))).toBe(ruName);
  });
  // #4370 п.2: an item the module named BEFORE the brackets («Anchor · пластиковый») is still the module's — the client's words, the new form
  it("#4370: позиция, названная модулем прежним видом (через « · »), — тоже модульная: клиенту новое имя на его языке", () => {
    const dotted = ruName.replace(/ \((.*)\)$/, (_m, x: string) => ` · ${x.split(", ").join(" · ")}`);
    expect(dotted).toBe("Anchor · пластиковый");
    expect(lineName("en", made(dotted))).toBe("Anchor (plastic)");
    expect(lineName("ru", made(dotted))).toBe(ruName);
  });
  it("позиция, названная человеком, — его имя на любом языке клиента", () => {
    expect(lineName("en", made("Анкер пластиковый 8 мм"))).toBe("Анкер пластиковый 8 мм");
  });
  it("строки с ценой позиции остаются привязаны к ней", () => {
    const l = linesFromParts([anchor], [made(ruName)], (p) => partName(tFor("en"), p), () => "l1", undefined, undefined, undefined, undefined, undefined, moduleNamed)[0]!;
    expect(l).toMatchObject({ catalogItemId: "it-anchor", unitPriceCents: 50 });
  });
  it("только имена: у всего образца работы цены, количества, позиции и сумма строк те же, что без правки", () => {
    const parts = computeGutterParts(sampleJob({})).parts;
    // the items «создать» makes on a Russian screen
    const catalog = missingItems("11111111-1111-4111-8111-111111111111", [...materialRows({}), ...laborRows()], [], (p) => partName(ru, p));
    const en = (p: PartQty) => partName(tFor("en"), p);
    const was = linesFromParts(parts, catalog, en, () => "l");
    const now = linesFromParts(parts, catalog, en, () => "l", undefined, undefined, undefined, undefined, undefined, moduleNamed);
    const money = (ls: typeof was) => ls.map((l) => [l.quantity, l.unitPriceCents, l.unitCostCents, l.catalogItemId, l.group, l.unit]);
    expect(money(now)).toEqual(money(was));
    expect(now.some((l, i) => l.name !== was[i]!.name)).toBe(true);
    expect(now.filter((l) => /[А-Яа-яЁё]/.test(l.name))).toEqual([]);
  });
});
