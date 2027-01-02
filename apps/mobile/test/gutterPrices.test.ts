/** Цены модуля Gutters в прайсе компании (docs/specs/33-gutters-settings.md П22.10, M7d): поиск позиции, тестовые позиции без дублей, $ под рисунком. */
import { founderCostCents } from "../src/modules/gutters/founderPrices";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { TEST_RATES } from "../src/modules/gutters/canvas/testRates";
import {
  bindable, bindItem, findItem, LABOR_PARTS, laborRows, matchAttrs, matchKey, materialRows, missingItems, sampleJob, stableItemId, testPriceCents,
  PART_WORDS, WORK_WORDS, dsLine, partName,
} from "../src/modules/gutters/prices";
import { notSavedKey } from "../src/modules/gutters/settings";
import { linesFromParts, measurementTotal } from "../src/modules/gutters/estimate";
import { uuidV5 } from "../src/modules/gutters/uuid5";

const item = (o: Partial<CatalogItem>): CatalogItem => ({ id: "i", kind: "material", name: "x", unit: "ft", priceCents: 100, ...o });
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key} (тест)`;
const C = "11111111-1111-4111-8111-111111111111";

describe("какие свойства важны по виду детали", () => {
  const rows = materialRows({});
  const byPart = (part: string) => rows.find((r) => matchAttrs(r.part).part === part)!;
  it("у желоба — что он и цвет; у крепления — без цвета; у работы — работа и этаж", () => {
    expect(matchAttrs(byPart("gutter").part)).toEqual({ part: "gutter", profile: "k", size: "5", material: "aluminum", gauge: ".027", finish: "painted", color: "white" });
    const h = matchAttrs(byPart("hanger").part);
    expect(h.color).toBeUndefined();
    expect(h).toMatchObject({ part: "hanger", profile: "k", size: "5" });
    expect(matchAttrs(LABOR_PARTS[1]!)).toEqual({ work: "install", story: "2" });
  });
  it("заглушка левая и правая — одна позиция (side не важен)", () => {
    const caps = computeGutterParts(sampleJob({})).parts.filter((p) => p.attrs.part === "end_cap");
    expect(caps.map((p) => p.attrs.side).sort()).toEqual(["L", "R"]);
    expect(new Set(caps.map(matchKey)).size).toBe(1);
    expect(rows.filter((r) => matchAttrs(r.part).part === "end_cap")).toHaveLength(1);
  });
  it("даунспот и желоб без part у движка получают его по ключу: позиция заглушки не находится для желоба", () => {
    const g = byPart("gutter").part;
    const cap = item({ id: "cap", unit: "ft", attributes: { ...matchAttrs(g), part: "end_cap" } });
    expect(findItem([cap], g)).toBeUndefined();
    expect(matchAttrs(byPart("downspout").part).part).toBe("downspout");
  });
  it("образец работы: только то, за что платит клиент (без рулона, палок, заклёпок), без работы", () => {
    expect(rows.every((r) => r.part.use !== "purchase" && r.part.kind === "material")).toBe(true);
    expect(rows.map((r) => matchAttrs(r.part).part)).toEqual(expect.arrayContaining(["gutter", "end_cap", "hanger", "downspout", "elbow", "outlet", "extension"]));
    expect(laborRows().map((r) => r.part.attrs.work)).toEqual(["install", "install", "install", "install", "downspout", "downspout", "downspout", "downspout", "fabricate", "corner_cut", "bend", "solder", "system_removal", "haul", "tile", "cleaning", "flush", "guard_install"]);
  });
  it("образец — по умолчаниям компании: K6 медь → строки K6 медь; метод угла strip → угол strip", () => {
    const raw = { run: { profile: "k", size: "6", material: "copper" }, rules: { corner: "strip" } };
    const g = materialRows(raw).find((r) => matchAttrs(r.part).part === "gutter")!;
    expect(matchAttrs(g.part)).toMatchObject({ size: "6", material: "copper" });
    expect(sampleJob(raw).corners.every((c) => c.method === "strip")).toBe(true);
  });
});

describe("поиск позиции", () => {
  const p = LABOR_PARTS[0]!; // install, story 1, ft
  it("по свойствам и той же единице; лишние свойства позиции не мешают, ближайшая первой", () => {
    const a = item({ id: "a", kind: "labor", attributes: { work: "install", story: "1", note: "x" } });
    const b = item({ id: "b", kind: "labor", attributes: { work: "install", story: "1" } });
    expect(findItem([a, b], p)?.id).toBe("b");
    expect(findItem([item({ id: "c", unit: "ea", attributes: { work: "install", story: "1" } })], p)).toBeUndefined();
    expect(findItem([item({ id: "d", unit: " FT ", attributes: { work: "Install", story: "1" } })], p)?.id).toBe("d");
    expect(findItem([item({ id: "e", attributes: { work: "install", story: "2" } })], p)).toBeUndefined();
  });
  it("С5 (спека 73): демонтаж этажа берёт старую позицию «Демонтаж» без этажа, пока у компании нет своей позиции этажа", () => {
    // the work of versions 8–17: no row of the price list any more (#5457), its items price what those versions wrote
    const t2 = { key: "labor.tearoff.story2", unit: "ft", kind: "labor", attrs: { work: "tearoff", story: "2" } } as const;
    const plain = item({ id: "plain", kind: "labor", attributes: { work: "tearoff" } });
    const own = item({ id: "own", kind: "labor", attributes: { work: "tearoff", story: "2" } });
    expect(findItem([plain], t2)?.id).toBe("plain");
    expect(findItem([plain, own], t2)?.id).toBe("own");
    // only the tear-off borrows: an install of storey 2 never takes the storeyless install item
    expect(findItem([item({ id: "i", kind: "labor", attributes: { work: "install" } })], LABOR_PARTS.find((x) => x.key === "labor.install.story2")!)).toBeUndefined();
    // a storey-3 item is not storey 2's
    expect(findItem([item({ id: "s3", kind: "labor", attributes: { work: "tearoff", story: "3" } })], t2)).toBeUndefined();
  });
  it("набор (kit) не цена детали", () => {
    expect(findItem([item({ kind: "kit", attributes: { work: "install", story: "1" } })], p)).toBeUndefined();
  });
  it("«Привязать» — только к позиции без свойств и той же единицы; привязка пишет свойства детали", () => {
    const free = item({ id: "f" });
    const taken = item({ id: "t", attributes: { work: "tearoff" } });
    expect(bindable([free, taken, item({ id: "u", unit: "ea" })], p).map((x) => x.id)).toEqual(["f"]);
    const bound = bindItem(free, p);
    expect(bound).toEqual({ ...free, attributes: { work: "install", story: "1" } });
    expect(findItem([bound], p)?.id).toBe("f");
  });
});

describe("создать позиции сразу — тестовые цены, без дублей", () => {
  const rows = [...materialRows({}), ...laborRows()];
  it("каждая — образец (placeholder), цена в целых центах из TEST_RATES, свойства детали; #4178: позиция из прайса основателя — его себестоимость, не образец", () => {
    const made = missingItems(C, rows, [], name);
    expect(made.length).toBe(rows.length);
    for (const it of made) {
      const founder = it.kind === "labor" ? undefined : founderCostCents(it.attributes ?? {}, it.unit);
      expect(it.placeholder).toBe(founder === undefined);
      expect(Number.isSafeInteger(it.priceCents) && it.priceCents >= 0).toBe(true);
      expect(it.attributes && Object.keys(it.attributes).length).toBeTruthy();
    }
    const inst = made.find((x) => x.attributes?.work === "install" && x.attributes.story === "1")!;
    expect(inst).toMatchObject({ kind: "labor", unit: "ft", priceCents: TEST_RATES["labor.ft"] });
    expect(testPriceCents({ section: "nope" as never, unit: "ea" })).toBe(0);
    // #4704: a wall anchor (the consumables' sample rate is $0, the founder's list has no row) — its own sample, never «нет цены»
    expect(testPriceCents({ section: "consumables", unit: "ea", attrs: { part: "anchor", anchor: "plastic" } })).toBe(25);
    expect(testPriceCents({ section: "consumables", unit: "ea", attrs: { part: "screw" } })).toBe(0);
    // a material opens in the core's editor with the same price (cost × tax × no markup)
    // #4178: the default gutter (5″ K .027 aluminum) — the founder's coil cost, 435 ÷ 2.6 rounded up; the standard purchase tax 10.25 % on top (#5482), no markup (#2437)
    const gut = made.find((x) => x.attributes?.part === "gutter")!;
    expect(gut).toMatchObject({ kind: "material", unit: "ft", priceCents: 185, costCents: 168, vendorTaxBps: 1025, markupBps: 0, placeholder: false });
  });
  it("второе нажатие: всё найдено — ничего; найдено частично — только недостающие", () => {
    const made = missingItems(C, rows, [], name);
    expect(missingItems(C, rows, made, name)).toEqual([]);
    expect(missingItems(C, rows, made.slice(3), name).map((x) => x.id)).toEqual(made.slice(0, 3).map((x) => x.id));
  });
  it("id один и тот же на любом телефоне; у другой компании — другой; формат UUID", () => {
    const a = missingItems(C, rows, [], name).map((x) => x.id);
    const b = missingItems(C, rows, [], () => "другое имя").map((x) => x.id);
    expect(b).toEqual(a);
    expect(new Set(a).size).toBe(a.length);
    const other = missingItems("22222222-2222-4222-8222-222222222222", rows, [], name).map((x) => x.id);
    expect(other.some((id) => a.includes(id))).toBe(false);
    for (const id of a) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(stableItemId(C, "x")).toBe(stableItemId(C, "x"));
    expect(stableItemId(C, "x")).not.toBe(stableItemId(C, "y"));
    // uuid v5 of (company id, «gutters:» + the part key) — the director's rule
    expect(stableItemId(C, "k")).toBe(uuidV5(C, "gutters:k"));
    // demo data: the company id is not a UUID — still a v5 UUID, still per company
    expect(stableItemId("demo", "k")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5/);
    expect(stableItemId("demo", "k")).not.toBe(stableItemId("demo2", "k"));
  });
  it("uuid v5 — эталон RFC: www.example.com в пространстве DNS", () => {
    expect(uuidV5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "www.example.com")).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
    // Python's uuid.uuid5(NAMESPACE_DNS, "python.org") — a second known vector
    expect(uuidV5("6ba7b810-9dad-11d1-80b4-00c04fd430c8", "python.org")).toBe("886313e1-3b8a-5372-9b90-0c9aee199e5d");
    // a long name (several SHA-1 blocks) and non-ASCII
    expect(uuidV5(C, "ж".repeat(200))).toMatch(/^[0-9a-f-]{36}$/);
    expect(() => uuidV5("nope", "x")).toThrow();
  });
  it("позиция с этим id уже на телефоне (переименована, перепривязана) — не создаётся снова", () => {
    const [first] = missingItems(C, rows, [], name);
    const renamed = { ...first!, name: "Моя", attributes: { other: "1" } };
    expect(missingItems(C, rows, [renamed], name).some((x) => x.id === first!.id)).toBe(false);
  });
});

describe("$ под рисунком из прайса компании", () => {
  const parts = computeGutterParts(sampleJob({})).parts;
  it("без прайса — $0.00, как в смете: ставок-образцов нет, всё «нет цены» (#4133; было «ставки-образец»); признака «тестовая» нет (#3344)", () => {
    const r = measurementTotal(parts, []);
    expect(r.totalCents).toBe(0);
    expect(r.noPrice).toBeGreaterThan(0);
    expect("test" in r).toBe(false);
  });
  it("все детали в прайсе настоящими ценами — сумма из прайса", () => {
    const rows = [...materialRows({}), ...laborRows()];
    const real = missingItems(C, rows, [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0 } : {}) }));
    const r = measurementTotal(parts, real);
    // every line priced: Σ billed qty × $12.34 of the estimate's lines, half up (#4133: the card is the estimate's lines)
    expect(r.noPrice).toBe(0);
    const billed = linesFromParts(parts, real, name, () => "u");
    expect(r.totalCents).toBe(billed.reduce((s, l) => s + Math.round(Number(l.quantity) * 1234), 0));
  });
  it("позиции-образцы ($0) в прайсе: «нет цены», как в смете, без признака «тестовая» (#3344, #4133)", () => {
    // #4178: the items of the founder's list have a cost now — the samples alone, as they were before it
    const made = missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((x) => (x.placeholder ? x : { ...x, priceCents: 0, costCents: 0, placeholder: true }));
    const r = measurementTotal(parts, made);
    // $0 samples are «нет цены» in the estimate — so in the card (#4133)
    expect(r.noPrice).toBeGreaterThan(0);
    expect("test" in r).toBe(false);
  });
  it("#3344 (правило 9): ни одна надпись модуля Gutters ни на одном языке не говорит «тестовая цена»", async () => {
    for (const lang of ["ru", "en", "es"] as const) {
      const dict = (await import(`../src/i18n/${lang}.ts`))[lang] as Record<string, string>;
      const bad = Object.entries(dict).filter(([k, v]) => k.startsWith("mod.gutters.") && /тестов|\btest\b|de prueba/i.test(v)).map(([k]) => k);
      expect(bad, lang).toEqual([]);
    }
  });
});

describe("слова деталей и причина «не сохранено»", () => {
  it("у каждой детали образца любого профиля и материала есть своё слово (не код), у каждой работы — тоже", () => {
    for (const profile of ["k", "half_round", "euro", "fascia", "box"])
      for (const material of ["aluminum", "copper", "steel"]) {
        for (const r of materialRows({ run: { profile, material } })) expect(PART_WORDS.has(matchAttrs(r.part).part!), `${profile} ${material}: ${matchAttrs(r.part).part}`).toBe(true);
      }
    for (const r of laborRows()) expect(WORK_WORDS.has(r.part.attrs.work!)).toBe(true);
  });
  it("saveModuleSettings → null: модуль активен — «перечитывается»; не подключён или пробный кончился — «не подключён»", () => {
    expect(notSavedKey("trial")).toBe("rereading");
    expect(notSavedKey("paid")).toBe("rereading");
    expect(notSavedKey("unlimited")).toBe("rereading"); // #2410: the developer's company, the demo
    for (const a of ["expired", "off", "never", undefined]) expect(notSavedKey(a)).toBe("notActive");
  });
});

describe("цена материала — как в ядре (ревью M8a №1)", () => {
  it("материал с закупкой: цена = закупка × налог поставщика × наценка (catalogUnitPrice), а не копия priceCents", () => {
    const parts = computeGutterParts(sampleJob({})).parts;
    const g = parts.find((p) => p.key.startsWith("gutter."))!;
    const it: CatalogItem = { id: "g", kind: "material", name: "G", unit: "ft", priceCents: 0, costCents: 1000, vendorTaxBps: 1025, markupBps: 1000, attributes: matchAttrs(g) };
    const r = measurementTotal([g], [it]);
    // $10.00 + 10.25 % + 10 % = $12.1275 → $12.13 a foot
    expect(r.totalCents).toBe(Math.round(Number(g.qty) * 1213));
  });
});

// #814 (audit Q-04): «Детали» speaks words, not codes, and shows no zero rows
describe("#814 the details in words", () => {
  const t = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ""}`;
  it("every part code the engine can put out has a word (PART_WORDS) — a source guard, so a new part can not reach a person as a code", () => {
    const dir = join(__dirname, "../../../packages/estimating-engine/src");
    const codes = new Set<string>();
    for (const f of readdirSync(dir).filter((n) => /\.ts$/.test(n))) for (const m of readFileSync(join(dir, f), "utf8").matchAll(/\bpart: "([a-z_]+)"/g)) codes.add(m[1]!);
    expect(codes.size).toBeGreaterThan(20);
    expect([...codes].filter((c) => !PART_WORDS.has(c)), "add the part to PART_WORDS and mod.gutters.pr.p.<code> in ru/en/es").toEqual([]);
  });
  it("a downspout's line (#1747, #1766): «колена» once, elbows by style, offsets by length; only what it has — nothing at all is \"\"", () => {
    const el = (style: string, n: number) => `mod.gutters.view.dsElbow{"style":"${style}","n":${n}}`;
    expect(dsLine(t as never, { elbows: [{ style: "A", qty: 3 }], offsets: [] })).toBe(`mod.gutters.view.dsElbows${JSON.stringify({ list: el("A 75°", 3) })}`);
    expect(dsLine(t as never, { elbows: [{ style: "A", qty: 2 }, { style: "B", qty: 1 }], offsets: [{ lengthIn: 2, qty: 1 }] })).toBe(
      `mod.gutters.view.dsElbows${JSON.stringify({ list: `${el("A 75°", 2)}, ${el("B 75°", 1)}` })} · mod.gutters.view.dsOffset{"len":"2″","n":1}`,
    );
    expect(dsLine(t as never, { shape: "round", elbows: [{ style: "45", qty: 2 }], offsets: [] })).toBe(`mod.gutters.view.dsElbows${JSON.stringify({ list: el("45°", 2) })}`);
    expect(dsLine(t as never, { elbows: [{ style: "A", qty: 0 }], offsets: [] })).toBe("");
  });
});

describe("#1747 the parts' properties in words: no raw value in «Детали»", () => {
  it("the sample job: a hanger kind is a word (not «hidden»), a downspout size reads «2×3» (not «2x3»)", () => {
    const t = (k: string) => ({ "mod.gutters.attr.k.hidden": "Скрытое", "mod.gutters.attr.st.plain": "Гладкий" } as Record<string, string>)[k] ?? k;
    const names = materialRows({}).map((r) => partName(t as never, r.part));
    expect(names.filter((n) => /\bhidden\b|\bplain\b|\bcorrugated\b/.test(n))).toEqual([]);
    expect(names.filter((n) => /\b\d+x\d+\b/.test(n))).toEqual([]); // nor a screw «10x1.5» — «#10 × 1½″»
  });
});
