/**
 * unit:hiddenPriced5571 (#5571 PR 3): a line with a price hidden from the client — nobody hides one any more (founder 01.01.2027), but those hidden 31.12–01.01 stay so. Its sum stays in the total; he reads «Other materials / labor / services» with the sum, in his
 * own language, and its name goes to him nowhere. Every name that must not go out has SECRET in it. Test prices.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("expo-clipboard", () => ({}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import { portalFromEstimate } from "../src/cloud/portal";
import { HIDDEN_CHOICE, rejectedOf } from "../src/data/outboxRejected";
import { diffEstimates } from "../src/data/estimateConflict";
import { normalizeDB } from "../src/data/normalize";
import { makeSeed } from "../src/data/seed";
import type { Estimate, EstimateDoc, EstimateTemplate } from "../src/data/types";
import { withRestWords } from "../src/features/clientLayout";
import { clientDoc, DEFAULT_SETTINGS, estimateTitle, normalizeDoc, optionResult, optionTotals, sendIssues, titleToSave } from "../src/features/estimateDoc";
import { estimateHtml } from "../src/features/estimatePdf";
import { applyPatch, replaceLine, setHidden } from "../src/features/estimateRows";
import { compareOptions, includedNames } from "../src/features/estimate/compareOptions";
import { copyTemplate, editedTemplate, fromTemplate, splitCosts, templateForEdit, toTemplateDoc, validTemplateDoc } from "../src/features/estimateTemplate";
import { docWithoutPrices } from "../src/cloud/repo";
import { tFor, type DocLang } from "../src/i18n/translate";

const line = (id: string, over: Partial<CustomLine> = {}): CustomLine => ({ id, name: id, group: "material", quantity: "1", unit: "ea", unitPriceCents: 1000, ...over });
const LINES = [
  line("Gutter", { quantity: "40", unit: "ft", unitPriceCents: 1250, unitCostCents: 400 }),
  line("SECRET screws", { quantity: "3", unit: "box", unitPriceCents: 1167, unitCostCents: 600 }),
  line("SECRET glue", { quantity: "0.3333", unitPriceCents: 1005, unitCostCents: 100 }),
  line("SECRET helper", { group: "labor", quantity: "2.5", unit: "hr", unitPriceCents: 3333, unitCostCents: 2000 }),
  line("SECRET permit", { group: "service", unitPriceCents: 7500, unitCostCents: 7500 }),
];
const settings = { ...DEFAULT_SETTINGS, discount: { kind: "pct", value: "7.5" }, tax: { enabled: true, rateBps: 888, ratePpm: 88750, groups: { material: true, labor: false, service: false } }, deposit: { kind: "pct", bps: 1000 } } as unknown as EstimateDoc["settings"];
const docOf = (lines: CustomLine[], over: Partial<CustomOption> = {}): EstimateDoc => ({ options: [{ id: "o", name: "Only", recommended: true, lines, ...over }], settings }) as EstimateDoc;
/** as they were kept while it was allowed */
const hide = (lines: CustomLine[]) => lines.map((l) => (l.name.startsWith("SECRET") ? { ...l, bundled: true as const } : l));
const page = (doc: EstimateDoc, lang: DocLang = "en", status: Estimate["status"] = "sent") => {
  const db = makeSeed(), c = db.customers[0]!;
  db.customers = db.customers.map((x) => (x.id === c.id ? { ...x, people: [{ id: "m", name: "Rosa", role: "main" as const, phones: [], emails: [], language: lang }] } : x));
  const e = { ...db.estimates[0]!, id: "E", customerId: c.id, status, title: estimateTitle(doc, "Estimate"), doc } as Estimate;
  return { p: portalFromEstimate(db, e, "Acme"), lang };
};

describe("unit:hiddenPriced5571 — the money", () => {
  it("hidden or not: the same subtotal, discount, tax, total, deposit and profit", () => {
    const open = docOf(LINES), hid = docOf(hide(LINES));
    expect(hid.options[0]!.lines.filter((l) => l.bundled)).toHaveLength(4);
    expect(optionTotals(hid, hid.options[0]!)).toEqual(optionTotals(open, open.options[0]!));
    expect(optionResult(hid.options[0]!, settings)).toEqual(optionResult(open.options[0]!, settings));
  });
  it("what the client reads adds up to the same total, tax and deposit", () => {
    const hid = docOf(hide(LINES)), his = clientDoc(hid), a = optionTotals(hid, hid.options[0]!), b = optionTotals(his, his.options[0]!);
    for (const k of ["subtotal", "discount", "tax", "total", "deposit"] as const) expect(b[k], k).toBe(a[k]);
  });
});

describe("unit:hiddenPriced5571 — what the client reads", () => {
  const WORDS: Record<DocLang, string[]> = { en: ["Other materials", "Other labor", "Other services"], es: ["Otros materiales", "Otra mano de obra", "Otros servicios"], ru: ["Прочие материалы", "Прочие работы", "Прочие услуги"] };
  it.each(["en", "es", "ru"] as const)("the document and the PDF, %s: the word with the sum, never the name, no quantity and no unit price", (lang) => {
    const { p } = page(docOf(hide(LINES)), lang);
    const said = withRestWords(clientDoc(p.doc!), tFor(lang)).options[0]!.lines;
    expect(said.map((l) => [l.name, l.unitPriceCents])).toEqual([["Gutter", 1250], [WORDS[lang][0], 3836], [WORDS[lang][1], 8333], [WORDS[lang][2], 7500]]);
    const html = estimateHtml(p, { lang });
    expect(JSON.stringify(p)).not.toMatch(/SECRET/);
    expect(html).not.toMatch(/SECRET|undefined/);
    for (const w of WORDS[lang]) expect(html).toContain(w);
    for (const sum of ["$38.36", "$83.33", "$75.00"]) expect(html.split(sum), sum).toHaveLength(2);
  });
  it("a $0 hidden line and a line of a section: nothing of the first, the word in the section's place; a section of hidden lines only loses its title", () => {
    const doc = docOf([line("Gutter", { sectionId: "a" }), line("SECRET ad", { unitPriceCents: 0, clientVisible: false }), line("SECRET a", { sectionId: "a", bundled: true }), line("SECRET b", { sectionId: "b", bundled: true })], { sections: [{ id: "a", title: "Front" }, { id: "b", title: "SECRET wages" }] });
    const his = clientDoc(doc);
    expect(JSON.stringify(his)).not.toMatch(/SECRET/);
    expect(his.options[0]!.lines.map((l) => [l.name, l.sectionId])).toEqual([["Gutter", "a"], ["Other materials", "a"], ["Other materials", undefined]]);
  });
  it("the name of the estimate: not made of a hidden line; one made of it before is made anew", () => {
    const open = docOf([line("Gutter"), line("SECRET")]), hid = docOf([line("Gutter"), line("SECRET", { bundled: true })]);
    expect(estimateTitle(hid, "Estimate")).toBe("Gutter");
    expect(titleToSave("Gutter, SECRET", hid, "Estimate", open)).toBe("Gutter");
    expect(estimateTitle(docOf([line("SECRET", { bundled: true })]), "Estimate")).toBe("Estimate");
  });
  it("…renamed (or replaced) and hidden in one edit: the name it had goes too, by its id", () => {
    const open = docOf([line("Gutter"), line("glue", { name: "SECRET glue" })]);
    const hid = (over: Partial<CustomLine>) => docOf([line("Gutter"), line("glue", { name: "Sealant", ...over })]);
    expect(titleToSave("Gutter, SECRET glue", hid({ bundled: true }), "Estimate", open)).toBe("Gutter");
    expect(titleToSave("Gutter, SECRET glue", hid({ unitPriceCents: 0, clientVisible: false }), "Estimate", open)).toBe("Gutter");
    const swapped = { ...open, options: [{ ...open.options[0]!, lines: [open.options[0]!.lines[0]!, { ...replaceLine(open.options[0]!.lines[1]!, line("new", { name: "Sealant" })), bundled: true as const }] }] };
    expect(titleToSave("Gutter, SECRET glue", swapped, "Estimate", open)).toBe("Gutter");
    // renamed and read by the client: the words stay; so do words typed by a person, and a name another line he reads carries
    expect(titleToSave("Gutter, SECRET glue", hid({}), "Estimate", open)).toBe("Gutter, SECRET glue");
    expect(titleToSave("Front of the house", hid({ bundled: true }), "Estimate", open)).toBe("Front of the house");
    const twin = docOf([line("Gutter"), line("glue", { name: "Sealant", bundled: true }), line("b", { name: "SECRET glue" })]);
    expect(titleToSave("Gutter, SECRET glue", twin, "Estimate", open)).toBe("Gutter, SECRET glue");
  });
  it("two options side by side: the word, its sum when it is another", () => {
    const of = (id: string, cents: number, name: string): CustomOption => ({ id, name: id, lines: [line("Gutter"), line(`SECRET ${id}`, { name, unitPriceCents: cents, bundled: true })] });
    const his = withRestWords(clientDoc({ options: [of("a", 2000, "SECRET thin"), of("b", 3000, "SECRET thick")], settings } as EstimateDoc), tFor("en")).options;
    expect(includedNames(his[0]!)).toEqual(["Gutter", "Other materials"]);
    const d = compareOptions(his[0]!, his[1]!);
    expect([d.added, d.removed, d.changed.map((x) => [x.name, !!x.price, !!x.qty])]).toEqual([[], [], [["Other materials", true, false]]]);
  });
});

describe("unit:hiddenPriced5571 — a technician without prices", () => {
  /** as the server sends it to him (app.estimate_doc_no_prices) */
  const sent = { ...docOf([...hide(LINES), line("SECRET ad", { unitPriceCents: 0, clientVisible: false })]) };
  const bare = { options: sent.options.map((o) => ({ ...o, lines: o.lines.map(({ unitPriceCents: _p, unitCostCents: _c, ...l }) => l) })) };
  it("reads «Other …» of what is hidden with a price, no name; a draft kept on his phone too", () => {
    for (const status of ["draft", "sent", "approved"] as const) {
      const e = { ...makeSeed().estimates[0]!, status, pricesHidden: true as const, doc: docWithoutPrices(bare).doc as EstimateDoc };
      const kept = normalizeDB({ ...makeSeed(), estimates: [e] }, "demo").estimates[0]!;
      const his = withRestWords(clientDoc(kept.doc!, !!kept.pricesHidden), tFor("es"));
      expect(his.options[0]!.lines.map((l) => [l.name, l.unitPriceCents]), status).toEqual([["Gutter", 0], ["Otros materiales", 0], ["Otra mano de obra", 0], ["Otros servicios", 0]]);
      expect(JSON.stringify(his)).not.toContain("SECRET");
    }
  });
  it("with prices a sum of 0 is no line, as on the server", () => {
    expect(clientDoc(docOf([line("Gutter"), line("SECRET", { unitPriceCents: 0, bundled: true })])).options[0]!.lines.map((l) => l.name)).toEqual(["Gutter"]);
  });
});

describe("unit:hiddenPriced5571 — the document kept", () => {
  it("a draft: hidden with its price — stays so, opened and saved any number of times; the price away — hidden at $0; a priced line marked the $0 way is shown", () => {
    const d = normalizeDoc(docOf([line("a", { clientVisible: false }), line("b", { bundled: true, unitPriceCents: 0 }), line("c", { clientVisible: false, optional: true }), line("d", { bundled: true })]));
    expect(d.doc.options[0]!.lines).toEqual([line("a"), line("b", { unitPriceCents: 0, clientVisible: false }), line("c", { optional: true }), line("d", { bundled: true })]);
    expect(d.unhidden).toEqual(["a", "c"]);
    expect(normalizeDoc(d.doc).doc).toBe(d.doc);
  });
  it("sent and signed without the mark: the client reads what he read, to a word; one marked the old way is shown as it was", () => {
    const old = docOf([...LINES, line("ad", { unitPriceCents: 0, clientVisible: false })]);
    expect(normalizeDoc(old, true).doc).toBe(old);
    expect(clientDoc(old).options[0]!.lines.map((l) => [l.name, l.quantity, l.unitPriceCents])).toEqual(LINES.map((l) => [l.name, l.quantity, l.unitPriceCents]));
    expect(normalizeDoc(docOf([line("a", { clientVisible: false })]), true)).toMatchObject({ unhidden: ["a"], doc: { options: [{ lines: [line("a")] }] } });
  });
  it("another device's version: hiding is a difference", () => {
    const side = (doc: EstimateDoc) => ({ title: "T", doc }) as Parameters<typeof diffEstimates>[0];
    expect(diffEstimates(side(docOf([line("a")])), side(docOf([line("a", { bundled: true })]))).lines.length + diffEstimates(side(docOf([line("a")])), side(docOf([line("a", { bundled: true })]))).other.length).toBeGreaterThan(0);
  });
  const tplOf = (lines: CustomLine[]): EstimateDoc => ({ ...docOf(lines), settings: DEFAULT_SETTINGS });
  it("a template keeps the mark: hidden with a price — `bundled`, at $0 — as before; saved, opened in its editor, copied; an estimate made from it hides no line with a price — shown, and said on the row", () => {
    const from = tplOf([...hide(LINES), line("z", { unitPriceCents: 0, clientVisible: false }), line("ch", { optional: true })]);
    const marks = (d: EstimateDoc) => d.options[0]!.lines.map((l) => [l.name, l.unitPriceCents, !!l.bundled, l.clientVisible === false, !!l.optional]);
    const tpl = { id: "t", name: "T", doc: splitCosts(toTemplateDoc(from, true)).doc } as EstimateTemplate;
    expect(marks(tpl.doc)).toEqual(marks(from));
    expect(tpl.doc.options[0]!.lines.some((l) => l.bundled)).toBe(true);
    expect(validTemplateDoc(tpl.doc)).toBe(true);
    const made = fromTemplate(tpl.doc, [], {}, true);
    expect(marks(made.doc)).toEqual(marks(from).map(([n, p, , z, o]) => [n, p, false, z, o]));
    expect(made.unhidden).toEqual(made.doc.options[0]!.lines.filter((l) => l.name.startsWith("SECRET")).map((l) => l.id));
    expect(marks(editedTemplate(tpl, templateForEdit(tpl, true), true)!.doc)).toEqual(marks(from));
    expect(marks(copyTemplate(tpl, "T2", true)!.doc)).toEqual(marks(from));
  });
  it("a template's line hidden with a price: the price of today, and seen; no price any more — «Нет цены», an expense of ours — hidden at $0; one that is both hidden and «на выбор» is only hidden", () => {
    const item = (priceCents: number) => [{ id: "c", kind: "material", name: "N", unit: "ea", priceCents }] as never;
    const tpl = toTemplateDoc(docOf([line("a", { bundled: true, catalogItemId: "c" })]), true), first = (c: number) => fromTemplate(tpl, item(c), {}, true).doc.options[0]!.lines[0]!;
    expect([first(777), first(0)].map((l) => [l.unitPriceCents, l.bundled, l.clientVisible])).toEqual([[777, undefined, undefined], [0, undefined, undefined]]);
    expect(sendIssues(docOf([first(0)])).noPrice, "its sum is not lost in silence").toHaveLength(1);
    const ours = fromTemplate(tpl, [{ id: "c", kind: "service", name: "N", unit: "ea", priceCents: 0, costCents: 500 }] as never, {}, true);
    expect(ours.doc.options[0]!.lines[0]).toMatchObject({ unitPriceCents: 0, clientVisible: false });
    expect([sendIssues(ours.doc).noPrice, ours.unhidden], "an expense now — $0 is meant").toEqual([[], []]);
    const both = toTemplateDoc(docOf([line("a", { bundled: true, optional: true })]), true).options[0]!.lines[0]!;
    expect(both.bundled).toBe(true);
    expect(both).not.toHaveProperty("optional");
  });
  it("the phone refuses what the server would (T835); a template without the mark is read as it was", () => {
    const ok = (more: object) => validTemplateDoc(tplOf([line("a", more as never)]));
    expect([ok({}), ok({ optional: true }), ok({ bundled: true }), ok({ unitPriceCents: 0, clientVisible: false })]).toEqual([true, true, true, true]);
    expect([{ bundled: false }, { bundled: null }, { bundled: "true" }, { bundled: true, unitPriceCents: 0 }, { bundled: true, optional: true }, { bundled: true, clientVisible: false }].map(ok)).toEqual(Array(6).fill(false));
    const old = docOf(LINES);
    expect(fromTemplate(old, [], {}, true).doc.options[0]!.lines.map(({ id: _i, selected: _s, ...l }) => l)).toEqual(LINES.map(({ id: _i, selected: _s, unitCostCents: _c, ...l }) => l));
  });
  it("a technician who is not given the prices: the line is shown, its price is to be checked and holds the sending — never a silent $0", () => {
    const { doc, hidden } = docWithoutPrices({ ...docOf([]), options: [{ id: "o", name: "A", lines: [{ id: "a", name: "SECRET", group: "labor", quantity: "1", unit: "ea", bundled: true }] }] });
    const made = fromTemplate(doc as EstimateDoc, [], {}, false, false, hidden), l = made.doc.options[0]!.lines[0]!;
    expect([l.clientVisible, l.bundled, made.unhidden]).toEqual([undefined, undefined, [l.id]]);
    expect(made.checkPrice).toEqual([l.id]);
    expect(sendIssues(made.doc).noPrice.map((x) => x.lineId)).toEqual([l.id]);
  });
});

describe("unit:hiddenPriced5571 — a line both hidden and «на выбор клиента»", () => {
  it("the editor makes none; the server's refusal of one is said in its own words", () => {
    expect(applyPatch(line("a", { bundled: true }), { optional: true })).not.toHaveProperty("bundled");
    expect(setHidden([line("a", { optional: true, selected: true, unitPriceCents: 0 })], "a", "hide")[0]).toEqual(line("a", { unitPriceCents: 0, clientVisible: false }));
    expect(setHidden([line("a", { optional: true, selected: true })], "a", "hide")).toBe("needZero");
    // the very words of the server
    expect(readFileSync(new URL("../../../supabase/migrations/20261226660000_bundled_lines.sql", import.meta.url), "utf8")).toContain(`'${HIDDEN_CHOICE}'`);
    const me = { userId: "u", companyId: "c" }, refused = (k: string, side: string) =>
      rejectedOf({ id: "q", op: { k, id: "E", token: "t" }, at: "2026-11-08T10:00:00.000Z", tries: 4, owner: me } as never, `estimate lines do not match its document (option o, line l, ${side}): save the estimate again`, Date.parse("2026-11-08T12:00:00Z"), me, "estimate_lines_mismatch")!;
    expect(refused("estimate.send", HIDDEN_CHOICE)).toMatchObject({ what: "estimate", href: "/estimate/E", reason: "estimate_hidden_choice" });
    expect(refused("estimate.send", "lines").reason).toBe("estimate_lines_mismatch");
  });
});
