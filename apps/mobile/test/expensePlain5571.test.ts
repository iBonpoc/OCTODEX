/**
 * #5571 (founder 31.12: «это обыкновенные позиции, ничего не надо с ними делать»): «Нет цены» stands only by a line whose price was
 * forgotten; an expense is a plain line, hidden by the person or not; «−800» in the cost field is 800. The money does not move.
 */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "../src/data/types";
import { clientDoc, DEFAULT_SETTINGS, forgotPrice, linesFromCatalog, noPriceMark, optionResult, optionTotals, sendIssues, issueCount } from "../src/features/estimateDoc";
import { applyPatch, clearLine, duplicateLine, noPrice, replaceLine, setHidden } from "../src/features/estimateRows";
import { fromTemplate, toTemplateDoc } from "../src/features/estimateTemplate";
import { resyncLines } from "../src/modules/gutters/estimate";
import { itemMoney, putTakenBack, takeFromCatalog } from "../src/features/estimate/fromCatalogNow";
import { docProblems, lineProblems } from "../src/features/estimate/lineProblems";
import { finished, parseCents, parseSpent, typedEvent } from "../src/ui/numberInput";

const line = (x: Partial<CustomLine> = {}): CustomLine => ({ id: "l", group: "service", name: "Wages", quantity: "1", unit: "ea", unitPriceCents: 0, ...x });
const item = (x: Partial<CatalogItem>): CatalogItem => ({ id: "c", kind: "service", name: "Ads", unit: "ea", priceCents: 0, ...x }) as CatalogItem;
const src = (x: object = {}) => ({ module: "gutters", key: "k", ...x }) as CustomLine["source"];
const own = { costsVisible: true };

describe("unit:#5571 «Нет цены» — only where the price was forgotten", () => {
  it("a line typed by hand: with a cost or without, shown or hidden — no «Нет цены»", () => {
    for (const l of [line(), line({ unitCostCents: 80000 }), line({ unitCostCents: 80000, clientVisible: false }), line({ clientVisible: false })]) {
      expect(noPrice(l)).toBe(false);
      expect(lineProblems(l, own)).not.toContain("noPrice");
    }
  });
  it("an expense of the catalog: hidden as it comes, or shown by the person", () => {
    const ads = item({ costCents: 5000 });
    const [l] = linesFromCatalog(ads, [ads]);
    expect(l!.clientVisible).toBe(false);
    const shown = setHidden([l!], l!.id, "show") as CustomLine[];
    for (const x of [l!, ...shown]) expect(lineProblems(x, { ...own, catalog: [ads] })).toEqual([]);
  });
  it("a line of an item that HAS a price — a service, a material counted from its cost, by today's list", () => {
    const l = line({ catalogItemId: "c" });
    expect(lineProblems(l, { costsVisible: false, catalog: [item({ priceCents: 5000 })] })).toEqual(["noPrice"]);
    expect(lineProblems(l, { costsVisible: false, catalog: [item({ kind: "material", costCents: 1000, markupBps: 1500 })] })).toEqual(["noPrice"]);
    // hidden by the person — his word; deleted from the list since, or the list is not here — the line stays as it was
    expect(noPrice({ ...l, clientVisible: false }, [item({ priceCents: 5000 })])).toBe(false);
    expect(noPrice(l, [])).toBe(false);
    expect(noPrice(l)).toBe(false);
  });
  it("a module's line at $0 and the core's own mark; not a priced one, nor one that waits for a choice", () => {
    for (const s of [src({ noPrice: true }), src(), src({ gone: true }), noPriceMark()]) expect(noPrice(line({ source: s }))).toBe(true);
    expect(noPrice(line({ source: src(), unitPriceCents: 100 }))).toBe(false);
    expect(forgotPrice(line({ source: src({ open: ["color"] }) }))).toBe(true);
    expect(noPrice(line({ source: src({ open: ["color"] }) }))).toBe(false); // «Не выбрано» says it
  });
  it("an item found with no price: no cost either — its price is forgotten, a sample too; a cost — an expense", () => {
    const l = line({ catalogItemId: "c" });
    for (const it of [item({}), item({ costCents: 0 }), item({ kind: "material" }), item({ placeholder: true })]) expect(noPrice(l, [it])).toBe(true);
    for (const it of [item({ costCents: 5000 }), item({ costCents: 5000, placeholder: true })]) expect(noPrice(l, [it])).toBe(false);
  });
  it("a template's line to be checked («Нет в каталоге, проверьте цену»): forgotten after the save too, and the send is as before", () => {
    const tpl = { settings: DEFAULT_SETTINGS, options: [{ id: "o", name: "", lines: [line({ id: "gone", catalogItemId: "deleted" }), line({ id: "typed" }), line({ id: "hid", catalogItemId: "deleted", clientVisible: false }), line({ id: "paid", catalogItemId: "deleted", unitPriceCents: 900 })] }] } as unknown as EstimateDoc;
    const say = (module: boolean) => {
      const doc = JSON.parse(JSON.stringify(fromTemplate(tpl, [], {}, true, module).doc)) as EstimateDoc; // as saved and read again
      expect(issueCount(sendIssues(doc))).toBe(0);
      expect(JSON.stringify(clientDoc(doc))).not.toMatch(/forgot/);
      return docProblems(doc, { costsVisible: false, catalog: [] }).noPrice.map((x) => doc.options[0]!.lines.findIndex((l) => l.id === x.lineId));
    };
    expect(say(false)).toEqual([0]); // the company's own template: a $0 line is meant
    expect(say(true)).toEqual([0, 1]); // a module's starter: the price list lacked it
    const [l] = fromTemplate(tpl, [], {}, true).doc.options[0]!.lines;
    expect(noPrice(duplicateLine([l!], l!.id)!.lines[1]!)).toBe(true);
    // an expense put in its place, or the line begun anew — the person's own
    const ads = item({ costCents: 5000 });
    expect(noPrice({ ...replaceLine(l!, linesFromCatalog(ads, [ads])[0]!), clientVisible: undefined }, [ads])).toBe(false);
    expect(noPrice(clearLine(l!))).toBe(false);
    expect(toTemplateDoc({ ...tpl, options: [{ ...tpl.options[0]!, lines: [l!] }] }, true).options[0]!.lines[0]).not.toHaveProperty("forgot");
  });
  it("a template's $0 line with a known cost: an expense whose item was deleted — nothing to check in it", () => {
    const tpl = { settings: DEFAULT_SETTINGS, options: [{ id: "o", name: "", lines: [line({ id: "ads", catalogItemId: "deleted" }), line({ id: "free", catalogItemId: "deleted" })] }] } as unknown as EstimateDoc;
    const made = fromTemplate(tpl, [], { ads: 5000, free: 0 }, true).doc.options[0]!.lines;
    expect(made.map((l) => noPrice(l, []))).toEqual([false, true]);
  });
  it("a price typed: no longer forgotten — $0 again is the person's, a copy of the priced line carries nothing", () => {
    const l = line({ forgot: true });
    const paid = applyPatch(l, { unitPriceCents: 900 }).line;
    expect(duplicateLine([paid], "l")!.lines[1]!).not.toHaveProperty("forgot");
    expect(noPrice(applyPatch(paid, { unitPriceCents: 0 }).line)).toBe(false);
    // another field — still forgotten
    expect(noPrice(applyPatch(l, { name: "New" }).line)).toBe(true);
    // the price came from the price list: the same, «Вернуть» brings the mark back
    const was = item({ priceCents: 0 }), now = item({ priceCents: 900 });
    const doc = { settings: DEFAULT_SETTINGS, options: [{ id: "o", name: "", lines: [{ ...l, catalogItemId: "c" }] }] } as unknown as EstimateDoc;
    const took = takeFromCatalog(doc, { visited: [itemMoney(was)], catalog: [now], module: () => undefined })!;
    expect(took.doc.options[0]!.lines[0]).toMatchObject({ unitPriceCents: 900 });
    expect(took.doc.options[0]!.lines[0]).not.toHaveProperty("forgot");
    expect(putTakenBack(took.doc, took.lines)).toEqual(doc);
  });
  describe("a line of the drawing at $0 whose item has a cost and no price", () => {
    const ads = item({ costCents: 5000 }), blind = item({}); // the technician's list has no costs
    const drawn = line({ id: "d", name: "Gutter", catalogItemId: "c", source: src({ priceCents: 0, name: "Gutter", qty: "1", section: "gutter", unit: "ea" }) });
    it("written by the module: forgotten — for the owner and the technician", () => {
      for (const list of [[ads], [blind], undefined]) expect(noPrice(drawn, list)).toBe(true);
    });
    it("an expense the person put in its place, shown: none — for both; another item of the module's in the line again — forgotten", () => {
      const was = { ...drawn, catalogItemId: "gutter", unitPriceCents: 1200, source: src({ priceCents: 1200, name: "Gutter", qty: "1", section: "gutter", unit: "ea" }) };
      const put = replaceLine(was, linesFromCatalog(ads, [ads])[0]!);
      expect(put.clientVisible).toBe(false);
      const shown = (setHidden([put], "d", "show") as CustomLine[])[0]!;
      for (const list of [[ads], [blind], undefined]) expect(noPrice(shown, list)).toBe(false);
      expect(noPrice({ ...shown, catalogItemId: "gutter" }, [ads])).toBe(true);
      // «Обновить смету»: the person's line stays his
      const [after] = resyncLines([shown as never], [was as never], undefined as never, [ads]);
      expect(after).toMatchObject({ unitPriceCents: 0, catalogItemId: "c" });
      expect(noPrice(after as CustomLine, [blind])).toBe(false);
    });
  });
  it("a copy of a forgotten line is a forgotten one, of an expense — an expense", () => {
    expect(noPrice(duplicateLine([line({ source: noPriceMark() })], "l")!.lines[1]!)).toBe(true);
    expect(noPrice(duplicateLine([line({ unitCostCents: 80000 })], "l")!.lines[1]!)).toBe(false);
  });
  it("«Нет цены: N» counts the forgotten ones of every option", () => {
    const doc = { options: [{ id: "a", name: "", lines: [line({ id: "w", unitCostCents: 100 }), line({ id: "f", catalogItemId: "c" })] }, { id: "b", name: "", lines: [line({ id: "m", source: src({ noPrice: true }) })] }] } as unknown as EstimateDoc;
    expect(docProblems(doc, { ...own, catalog: [item({ priceCents: 5000 })] }).noPrice.map((x) => x.lineId)).toEqual(["f", "m"]);
  });
});

describe("unit:#5571 nothing else moves", () => {
  const settings = { ...DEFAULT_SETTINGS, discount: { kind: "pct" as const, value: "0.05" }, tax: { enabled: true, rateBps: 1025, ratePpm: 102500, groups: { service: true, labor: true, material: true } }, deposit: { kind: "pct" as const, bps: 1000 } };
  const doc = (wages: Partial<CustomLine>) => ({ settings, options: [{ id: "o", name: "", lines: [line({ id: "g", name: "Gutter", unitPriceCents: 184233, unitCostCents: 95601 }), line({ id: "w", unitCostCents: 80000, ...wages })] }] }) as unknown as EstimateDoc;
  it("the total, the tax, the deposit and the profit — the same to the cent, hidden or shown", () => {
    const [shown, hidden] = [doc({}), doc({ clientVisible: false })];
    expect(optionTotals(hidden, hidden.options[0]!)).toEqual(optionTotals(shown, shown.options[0]!));
    // 1842.33 − 5 % (92.12) = 1750.21; + 10.25 % (179.40) = 1929.61; deposit 10 % = 192.96; 1750.21 − 956.01 − 800.00 = −5.80
    expect(optionTotals(hidden, hidden.options[0]!)).toMatchObject({ net: 175021, tax: 17940, total: 192961, deposit: 19296 });
    for (const d of [shown, hidden]) expect(optionResult(d.options[0]!, d.settings)!.profit.whole.profitCents).toBe(-580);
  });
  it("the send asks nothing about it; hidden, it never reaches the client, his cost neither", () => {
    for (const d of [doc({}), doc({ clientVisible: false })]) expect(issueCount(sendIssues(d))).toBe(0);
    expect(JSON.stringify(clientDoc(doc({ clientVisible: false })))).not.toMatch(/Wages|80000/);
  });
});

describe("unit:#5571 «Ваш расход» takes a minus", () => {
  it("«-800», «−800», «–800», «- $800», «$-800», «-1,234.50» — the number without it", () => {
    for (const s of ["-800", "−800", "–800", "- $800", "$-800", "$ −800", " -800 ", "800"]) expect(parseSpent(s)).toEqual({ state: "ok", value: 80000 });
    expect(parseSpent("-1,234.50")).toEqual({ state: "ok", value: 123450 });
  });
  it("a minus alone is unfinished; two, or one inside — still an error; empty — empty", () => {
    expect(parseSpent("-")).toEqual({ state: "partial" });
    expect(parseSpent("$−")).toEqual({ state: "partial" });
    for (const s of ["--800", "8-00", "800-", "-abc"]) expect(parseSpent(s)).toEqual({ state: "bad" });
    expect(parseSpent("")).toEqual({ state: "empty" });
  });
  it("left with no number in it («-», «$-», «-.»): an error, never a quiet old cost", () => {
    for (const s of ["-", "−", "$-", "-.", "-,"]) {
      expect(finished(s, parseSpent)).toEqual({ state: "bad" });
      expect(typedEvent(s, parseSpent)).not.toBe("right");
    }
    for (const s of ["-8.", "-800"]) expect(typedEvent(s, parseSpent)).toBe("right");
    expect(finished("-8.", parseSpent)).toEqual({ state: "ok", value: 800 });
  });
  it("the client's price is as it was: a minus is an error", () => {
    for (const s of ["-800", "−800"]) expect(parseCents(s)).toEqual({ state: "bad" });
  });
});
