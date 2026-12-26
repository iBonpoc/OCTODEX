/** Смета из замера (docs/specs/33-gutters-estimate.md П23, M8a): строки по разделам из прайса, деньги в центах, «Обновить смету». */
import { describe, expect, it } from "vitest";
import { computeCustomOption, computeGutterParts, dec, DEFAULT_TAX, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem } from "../src/data/types";
import { shiftLine } from "../src/features/sectionLayout";
import { billQty, goneLines, handChanges, linesFromParts, noPriceLines, resyncLines, sectionAt, SECTION_ORDER, testPriceLines, type LineSource, type ModuleLine } from "../src/modules/gutters/estimate";
import { findPriced, laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
const findIn = (c: CatalogItem[], p: PartQty) => !!findPriced(c, p).it;

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
let n = 0;
const uid = () => `l${++n}`;
const settings = { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" as const } };
const parts = computeGutterParts(sampleJob({})).parts;
/** the whole price list of the sample at real prices */
const list = (cents = 1234): CatalogItem[] => missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: cents, ...(it.kind === "material" ? { costCents: cents, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const ours = (l: ModuleLine) => l.source as LineSource;

describe("строки сметы из замера", () => {
  it("только то, за что платит клиент; одна строка на позицию (заглушки L и R вместе); разделы по порядку, работа последней", () => {
    const lines = linesFromParts(parts, list(), name, uid);
    const client = parts.filter((p) => p.use !== "purchase");
    expect(lines.length).toBeLessThan(client.length); // L + R caps → one
    const caps = lines.find((l) => l.name.includes("end_cap") || ours(l).key.includes("part=end_cap"))!;
    expect(caps.quantity).toBe("2");
    const order = lines.map((l) => SECTION_ORDER.indexOf(ours(l).section as never));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const firstLabor = lines.findIndex((l) => l.group === "labor");
    expect(lines.slice(firstLabor).every((l) => l.group === "labor")).toBe(true);
    expect(lines.filter((l) => l.group === "labor").map((l) => ours(l).key)).toEqual(expect.arrayContaining([expect.stringContaining("work=install"), expect.stringContaining("work=downspout")]));
  });
  it("цена — позиция прайса в целых центах, как в ядре; id позиции", () => {
    const lines = linesFromParts(parts, list(1234), name, uid);
    for (const l of lines) {
      expect(l.unitPriceCents).toBe(1234);
      expect(Number.isSafeInteger(l.unitPriceCents)).toBe(true);
      expect(l.catalogItemId).toBeTruthy();
      if (l.group === "material") expect(l.unitCostCents).toBe(1234);
      else expect(l.unitCostCents).toBeUndefined();
    }
  });
  it("материал: цена = закупка × налог поставщика × наценка (как строка из прайса в ядре), себестоимость = закупка × налог (ревью №1)", () => {
    const g = parts.find((p) => p.key.startsWith("gutter."))!;
    const base = list().find((x) => findIn([x], g))!;
    const it = { ...base, priceCents: 0, costCents: 1000, vendorTaxBps: 1025, markupBps: 1000 };
    const [l] = linesFromParts([g], [it], name, uid);
    expect(l!.unitPriceCents).toBe(1213); // $10.00 + 10.25 % + 10 % = $12.1275 → $12.13
    expect(l!.unitCostCents).toBe(1103); // $11.025 → $11.03
    expect(l!.source!.noPrice).toBeUndefined();
  });
  it("тестовая цена — пометка testPrice; тестовые $0 — «нет цены»; настоящие $0 компании — цена (ревью №2–3)", () => {
    // #4178: the items of the founder's list have a real cost — not a test price; the check below is of the samples alone
    const made0 = missingItems(C, [...materialRows({}), ...laborRows()], [], name);
    const withList = linesFromParts(parts, made0, name, uid);
    expect(testPriceLines(withList).length).toBeGreaterThan(0);
    expect(testPriceLines(withList).length).toBeLessThan(withList.length);
    const made = made0.map((x) => (x.placeholder ? x : { ...x, priceCents: 0, costCents: 0, placeholder: true }));
    const lines = linesFromParts(parts, made, name, uid);
    expect(testPriceLines(lines).length).toBe(lines.length);
    const zero = lines.filter((l) => l.unitPriceCents === 0);
    expect(zero.length).toBeGreaterThan(0); // hangers, straps: TEST_RATES 0
    expect(zero.every((l) => l.source!.noPrice)).toBe(true);
    const real = linesFromParts(parts, made.map((x) => ({ ...x, placeholder: false, priceCents: 0, ...(x.kind === "material" ? { costCents: 0 } : {}) })), name, uid);
    expect(noPriceLines(real)).toEqual([]);
    expect(testPriceLines(real)).toEqual([]);
    // a broken price in the list: «нет цены», never used
    const broken = linesFromParts(parts.slice(0, 3), made.map((x) => ({ ...x, placeholder: false, priceCents: 12.5, costCents: undefined, kind: "labor" as const })), name, uid);
    expect(broken.every((l) => l.unitPriceCents === 0)).toBe(true);
  });
  it("нет позиции — цена 0 с пометкой «нет цены», не тихие $0", () => {
    const lines = linesFromParts(parts, [], name, uid);
    expect(noPriceLines(lines).length).toBe(lines.length);
    expect(lines.every((l) => l.unitPriceCents === 0 && ours(l).noPrice)).toBe(true);
    expect(noPriceLines(linesFromParts(parts, list(), name, uid))).toEqual([]);
  });
  it("#5457 (основатель 26.12): футы — целые, вверх; 80 остаётся 80, хвост сложения дробей не фут; штуки — целые", () => {
    for (const [inches, ft] of [[1000, "84"], [230, "20"], [960, "80"], [961, "81"], [960 + 1 / 16, "81"], [0, "0"], [4, "1"]] as const) expect(billQty(String(inches / 12), "ft"), `${inches}″`).toBe(ft);
    expect(["80.0001", "79.9999", "80.00001"].map((q) => billQty(q, "ft"))).toEqual(["80", "80", "80"]);
    expect(billQty("3", "ea")).toBe("3");
  });
  it("смета версии до 18 (#817): 4 знака, половина вверх — длина до 1/16″ возвращается в дюймы с ошибкой < 1/32″", () => {
    expect([230 / 12, 485 / 12, 19.16665, 40].map((q) => billQty(String(q), "ft", "17"))).toEqual(["19.1667", "40.4167", "19.1667", "40"]);
    for (let s16 = 16; s16 <= 200 * 12 * 16; s16 += 1) {
      const inches = s16 / 16;
      expect(Math.abs(Number(billQty(String(inches / 12), "ft", "17")) * 12 - inches), `${inches}″`).toBeLessThan(1 / 32);
    }
  });
  it("деньги через движок: сумма = Σ floor(qty × цена + 0.5), в центах, без float", () => {
    const one = (qty: string): PartQty => ({ key: "gutter.x", section: "gutter", qty, unit: "ft", use: "estimate", kind: "material", attrs: { profile: "k" } });
    const item: CatalogItem = { id: "g", kind: "material", name: "Gutter", unit: "ft", priceCents: 1199, attributes: { part: "gutter", profile: "k" } };
    const lines = linesFromParts([one(String(230 / 12))], [item], name, uid);
    expect(lines[0]!.quantity).toBe("20");
    const t = computeCustomOption({ id: "o", name: "Good", lines }, settings);
    expect(t.total).toBe(23980); // 20 × 1199 (#5457; 19.1667 × 1199 = 22981 before version 18)
    // the whole sample at $12.34: the engine's total, whole cents
    const all = linesFromParts(parts, list(1234), name, uid);
    const tt = computeCustomOption({ id: "o", name: "Good", lines: all }, settings);
    expect(Number.isSafeInteger(tt.total)).toBe(true);
    // the sample: 100 ft gutter, 1 cap line × 2, … — the module's quantities are exact decimals; check one line by hand
    const gl = all.find((l) => ours(l).section === "gutter")!;
    expect(gl.quantity).toBe("90"); // 40 + 30 + 20 ft
    expect(tt.lineTotals[all.indexOf(gl)]).toBe(111060); // 90 × $12.34
  });
});

describe("«Обновить смету» — правки руками и свои строки целы", () => {
  const base = () => linesFromParts(parts, list(1000), name, uid);
  const longer = () => computeGutterParts({ ...sampleJob({}), runs: sampleJob({}).runs.map((r) => (r.id === "a" ? { ...r, lengthIn: 600 } : r)) }).parts;
  it("ничего не правили — новые количества; id и место строк те же", () => {
    const old = base();
    const next = linesFromParts(longer(), list(1000), name, uid);
    const r = resyncLines(old, next);
    expect(r.map((l) => l.id)).toEqual(old.map((l) => l.id));
    const g = r.find((l) => ours(l).section === "gutter")!;
    expect(g.quantity).toBe(next.find((l) => ours(l).key === ours(g).key)!.quantity);
  });
  it("#817 старая смета (2 знака): «Обновить» без правок руками — новое количество 4 знака, не ручная правка", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    const two = (q: Parameters<typeof dec>[0]) => dec(q).toDecimalPlaces(2).toString(); // how the app wrote feet before #817
    const was = old.map((l) => (l.id === g.id ? { ...l, quantity: two(l.quantity), source: { ...ours(l), qty: two(ours(l).qty) } } : l));
    const next = linesFromParts(parts, list(1000), name, uid);
    const r = resyncLines(was, next);
    const g2 = r.find((l) => l.id === g.id)!;
    const want = next.find((l) => ours(l).key === ours(g).key)!.quantity;
    expect(g2.quantity).toBe(want);
    expect(ours(g2).qty).toBe(want);
    expect(handChanges(g2 as never).qty).toBe(false);
  });
  it("#817 человек вписал 2 знака поверх 4 знаков модуля — это его правка, «Обновить» её не трогает", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    // the module wrote 40′ 5″ = 40.4167; the person typed 40.42 over it
    const edited = old.map((l) => (l.id === g.id ? { ...l, quantity: "40.42", source: { ...ours(l), qty: "40.4167" } } : l));
    expect(handChanges(edited.find((l) => l.id === g.id) as never).qty).toBe(true);
    const r = resyncLines(edited, linesFromParts(parts, list(1000), name, uid));
    expect(r.find((l) => l.id === g.id)!.quantity).toBe("40.42");
  });
  it("количество и цена руками остаются; имя руками остаётся; база для следующего раза — расчёт модуля", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    const edited = old.map((l) => (l.id === g.id ? { ...l, quantity: "101", unitPriceCents: 1500, name: "Мой желоб" } : l));
    const r = resyncLines(edited, linesFromParts(longer(), list(1000), name, uid));
    const g2 = r.find((l) => l.id === g.id)!;
    expect(g2).toMatchObject({ quantity: "101", unitPriceCents: 1500, name: "Мой желоб" });
    expect(handChanges(g2 as never)).toMatchObject({ qty: true, price: true, name: true });
  });
  it("своя строка — на месте и без изменений; часть, чью позицию уже взяла своя строка, не дублируется", () => {
    const old = base();
    const own: ModuleLine = { id: "own", name: "Вывоз мусора", group: "service", quantity: "1", unit: "ea", unitPriceCents: 5000 };
    const withOwn = [old[0]!, own, ...old.slice(1)];
    const r = resyncLines(withOwn, linesFromParts(longer(), list(1000), name, uid));
    expect(r[1]).toBe(own);
    // an own line with a part's item: that part is not added again
    const g = old.find((l) => ours(l).section === "gutter")!;
    const mine: ModuleLine = { id: "mine", name: "Мой желоб", group: "material", quantity: "10", unit: "ft", unitPriceCents: 900, catalogItemId: g.catalogItemId };
    const r2 = resyncLines([mine, ...old.filter((l) => l.id !== g.id)], linesFromParts(longer(), list(1000), name, uid));
    expect(r2.filter((l) => l.catalogItemId === g.catalogItemId)).toEqual([mine]);
  });
  it("старый телефон пересохранил: строка с той же позицией прайса без source (выбрана заново) — своя, не трогаем и не дублируем", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    const { source: _s, ...picked } = g; // an old phone re-picked the item: the line has no source
    const oldPhone = old.map((l) => (l.id === g.id ? { ...picked, quantity: "77" } : l));
    const r = resyncLines(oldPhone, linesFromParts(longer(), list(1000), name, uid));
    expect(r.find((l) => l.id === g.id)).toMatchObject({ quantity: "77" });
    expect(r.filter((l) => l.catalogItemId === g.catalogItemId)).toHaveLength(1);
  });
  it("старый телефон правил количество, source доехал (строки раскрываются) — правка видна и сохраняется", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    const json = JSON.parse(JSON.stringify(old.map((l) => (l.id === g.id ? { ...l, quantity: "55" } : l)))); // calc_inputs round trip
    const r = resyncLines(json, linesFromParts(longer(), list(1000), name, uid));
    expect(r.find((l) => l.id === g.id)!.quantity).toBe("55");
  });
  it("пропала из замера: нетронутая — убирается, тронутая — остаётся с пометкой «нет в замере»", () => {
    const old = base();
    const ds = old.filter((l) => ours(l).section === "downspouts");
    expect(ds.length).toBeGreaterThan(0);
    const noDs = computeGutterParts({ ...sampleJob({}), downspouts: [] }).parts;
    const r1 = resyncLines(old, linesFromParts(noDs, list(1000), name, uid));
    expect(r1.some((l) => l.id === ds[0]!.id)).toBe(false);
    const touched = old.map((l) => (l.id === ds[0]!.id ? { ...l, unitPriceCents: 999 } : l));
    const r2 = resyncLines(touched, linesFromParts(noDs, list(1000), name, uid));
    expect(r2.find((l) => l.id === ds[0]!.id)).toMatchObject({ unitPriceCents: 999, source: { gone: true } });
  });
  it("новая деталь — в конец раздела замера (после его последней строки; #4839: порядок строк — дело человека); цена из прайса", () => {
    const old = linesFromParts(computeGutterParts({ ...sampleJob({}), downspouts: [] }).parts, list(1000), name, uid);
    const r = resyncLines(old, linesFromParts(parts, list(1000), name, uid));
    // the old lines keep their places and the new ones stand after them
    expect(r.slice(0, old.length).map((l) => ours(l).key)).toEqual(old.map((l) => ours(l).key));
    expect(r.length).toBeGreaterThan(old.length);
    expect(r.some((l) => ours(l).section === "downspouts")).toBe(true);
    expect(r.slice(old.length).every((l) => l.unitPriceCents === 1000)).toBe(true);
  });
  it("цена появилась в прайсе — строка «нет цены» получает её, если руками не ставили; поставили руками — строка выходит из «нет цены»", () => {
    const old = linesFromParts(parts, [], name, uid);
    const r = resyncLines(old, linesFromParts(parts, list(1000), name, uid));
    expect(r.every((l) => l.unitPriceCents === 1000 && !ours(l).noPrice)).toBe(true);
    const hand = old.map((l, i) => (i === 0 ? { ...l, unitPriceCents: 700 } : l));
    expect(noPriceLines(hand).map((l) => l.id)).not.toContain(old[0]!.id);
  });
  it("копия строки детали (разбили работу) — не удаляется и не помечается пропавшей (ревью №4)", () => {
    const old = base();
    const g = old.find((l) => ours(l).section === "gutter")!;
    const copy = { ...g, id: "copy" };
    const r = resyncLines([...old, copy], linesFromParts(longer(), list(1000), name, uid));
    expect(r.find((l) => l.id === "copy")).toEqual(copy);
  });
  it("пропавшая тронутая строка — в goneLines (проверка перед отправкой, двойной счёт — ревью №6); описание и «доп.» — тоже правка (№7)", () => {
    const old = base();
    const ds = old.find((l) => ours(l).section === "downspouts")!;
    const noDs = computeGutterParts({ ...sampleJob({}), downspouts: [] }).parts;
    const r = resyncLines(old.map((l) => (l.id === ds.id ? { ...l, description: "у крыльца" } : l)), linesFromParts(noDs, list(1000), name, uid));
    expect(goneLines(r).map((l) => l.id)).toEqual([ds.id]);
    const r2 = resyncLines(old.map((l) => (l.id === ds.id ? { ...l, optional: true } : l)), linesFromParts(noDs, list(1000), name, uid));
    expect(goneLines(r2).map((l) => l.id)).toEqual([ds.id]);
  });
  it("позиция пропала из прайса, цену руками не ставили — «нет цены» и без ссылки на старую позицию (ревью №8)", () => {
    const old = base();
    const r = resyncLines(old, linesFromParts(parts, [], name, uid));
    expect(r.every((l) => l.catalogItemId === undefined && l.unitPriceCents === 0 && ours(l).noPrice)).toBe(true);
  });
  it("неизвестный раздел — перед работой: работа последней (ревью №9)", () => {
    expect(sectionAt("new_section")).toBeGreaterThan(sectionAt("consumables"));
    expect(sectionAt("new_section")).toBeLessThan(sectionAt("labor"));
  });
  it("новая деталь, когда строк модуля её раздела и ранее нет — перед первой строкой модуля позже, не в самое начало (ревью №10)", () => {
    const own: ModuleLine = { id: "own", name: "Вывоз", group: "service", quantity: "1", unit: "ea", unitPriceCents: 100 };
    const onlyLabor = base().filter((l) => ours(l).section === "labor");
    const r = resyncLines([own, ...onlyLabor], linesFromParts(parts, list(1000), name, uid));
    expect(r[0]).toBe(own);
    const firstLabor = r.findIndex((l) => l.source && ours(l).section === "labor");
    expect(r.slice(1, firstLabor).every((l) => l.source && ours(l).section !== "labor")).toBe(true);
    // no module lines at all: at the end
    const r2 = resyncLines([own], linesFromParts(parts, list(1000), name, uid));
    expect(r2[0]).toBe(own);
  });
  it("странное количество в строке не роняет «Обновить»: строка считается правленой и остаётся (ревью №11)", () => {
    const old = base();
    const odd = old.map((l, i) => (i === 0 ? { ...l, quantity: "1,5" } : l));
    const r = resyncLines(odd, linesFromParts(longer(), list(1000), name, uid));
    expect(r[0]!.quantity).toBe("1,5");
  });
  it("номер ревизии замера записывается в source", () => {
    expect(linesFromParts(parts, list(), name, uid, "rev-1").every((l) => l.source!.revisionId === "rev-1")).toBe(true);
  });
  it("клиенту: в source нет себестоимости", () => {
    const l = linesFromParts(parts, list(1000), name, uid)[0]!;
    expect(Object.keys(l.source!)).not.toContain("unitCostCents");
    expect(JSON.stringify(l.source)).not.toMatch(/cost/i);
  });
});

describe("порядок строк из замера, расставленный вручную (#4839, решение основателя 19.12, #4832)", () => {
  const key = (l: ModuleLine) => ours(l).key;
  it("«Обновить» оставляет ручной порядок; новая позиция замера — в конец раздела; ушедшая с чертежа — уходит, остальные не двигаются", () => {
    const all = linesFromParts(parts, list(), name, uid);
    const first = all.slice(0, 6);
    const extra = all[6]!;
    // the person turned the module's lines upside down (the section's order is theirs now)
    const byHand = [...first].reverse();
    const synced = resyncLines(byHand, [...first.slice(1), extra]); // `first[0]` left the drawing, `extra` is new
    // the removed line is gone (nobody changed it), the others keep their hand order, the new one is at the END of the section
    expect(synced.map(key)).toEqual([...byHand.filter((l) => l !== first[0]).map(key), key(extra)]);
  });
  it("новая позиция — ВСЕГДА в конец раздела, и без ручного порядка тоже (решение ревью: без условия)", () => {
    const all = linesFromParts(parts, list(), name, uid);
    const hole = all.findIndex((l, i) => i > 1 && i < all.length - 2);
    const without = all.filter((_, i) => i !== hole);
    const synced = resyncLines(without, all);
    expect(synced.map(key)).toEqual([...without.map(key), key(all[hole]!)]);
  });
  it("ручной порядок + новая позиция из САМОЙ РАННЕЙ группы — в конец раздела, не на место группы (красный до правки: было первой)", () => {
    const all = linesFromParts(parts, list(), name, uid);
    const early = all[0]!; // the earliest group: the module's own order puts it first
    const byHand = all.slice(1).reverse(); // the person turned the rest upside down
    const synced = resyncLines(byHand, all);
    expect(synced.map(key)).toEqual([...byHand.map(key), key(early)]);
  });
  it("ручной порядок: shiftLine переставляет строку замера и человека у соседа без раздела (старая смета, sectionId не задан)", () => {
    const mine = { id: "m", name: "m", group: "material" as const, quantity: "1", unit: "ea", unitPriceCents: 1, source: { module: "gutters", key: "k" } as never };
    const own = { id: "o", name: "o", group: "material" as const, quantity: "1", unit: "ea", unitPriceCents: 1 };
    const o = { id: "x", name: "Good", lines: [mine, own] } as never;
    expect((shiftLine(o, "m", 1) as { lines: { id: string }[] }).lines.map((l) => l.id)).toEqual(["o", "m"]);
    expect((shiftLine(o, "o", -1) as { lines: { id: string }[] }).lines.map((l) => l.id)).toEqual(["o", "m"]);
  });
});
