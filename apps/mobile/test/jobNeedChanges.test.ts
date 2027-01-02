/**
 * unit:jobNeedChanges — #5318: what a job needs after an approved change order and after the drawing changed (the walk «as a contractor»: 58 ft
 * needed with 20′ more agreed; 66′ drawn and the hangers of 56′; 18 ft ordered with the runs of the whole 56′). Through the real module: the
 * drawing's elements, its estimate lines, its purchase lines.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { computeGutterParts } from "@octo/estimating-engine";
import { makeSeed } from "../src/data/seed";
import type { CatalogItem, ChangeOrder, ChangeOrderLine, DB, Estimate, Job, PurchaseOrder } from "../src/data/types";
import { withoutTechPrices } from "../src/data/techCache";
import { newLine } from "../src/features/estimateDoc";
import { toChangeOrderLine } from "../src/features/changeOrder/changeOrderSheetRule";
import { answerNeed, decide, jobMaterialRows, type Decided } from "../src/features/jobMaterials";
import { decisionsOf, jobMaterialFromRow, jobMaterialToRow } from "../src/features/jobMaterialRecord";
import { materialForm, openChoice } from "../src/features/jobMaterialsView";
import { planJobOrders, type JobOrderPlan } from "../src/features/jobOrderPlan";
import { honestNotes } from "../src/features/purchaseOrders";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { toStored } from "../src/modules/gutters/canvas/undecided";
import { countOfDrawing } from "../src/modules/gutters/drawingCount";
import { linesFromParts, resyncAll } from "../src/modules/gutters/estimate";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { chosenEstimate, gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { readRules, rulesOfVersion } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";

const en = tFor("en");
/** runs one after another round outside corners, a downspout on the first */
/** `tbd` — what is not chosen of each run (#5314), `dsTbd` — of the downspouts */
type Draw = { runs: number[]; color?: string; colors?: string[]; sizes?: string[]; tbd?: (string | undefined)[]; ds?: number; dsSize?: string; dsTbd?: string };
const elementsOf = ({ runs, colors, sizes, tbd, ds = 1, dsSize = "2x3", dsTbd }: Draw, id = "m1") => {
  let x = 0, y = 0;
  const rs = runs.map((ft, i) => {
    const a = [x, y];
    if (i % 2) y += ft * 12; else x += ft * 12;
    return { id: `${id}r${i}`, measurementId: id, kind: "run", geom: { a, b: [x, y] }, attrs: toStored({ story: 1, finish: "painted", color: colors?.[i] ?? "white", ...(sizes?.[i] ? { size: sizes[i] } : {}), ...(tbd?.[i] ? { tbd: tbd[i], size: sizes?.[i] ?? "5" } : {}) }) };
  });
  return [...rs, ...Array.from({ length: ds }, (_, i) => ({ id: `${id}d${i}`, measurementId: id, kind: "downspout", geom: { runId: `${id}r0`, atIn: 24 + i * 60 }, attrs: toStored({ shape: "rect", size: dsSize, dsStyle: "plain", material: "aluminum", finish: "painted", color: "white", bottom: { kind: "none" }, ...(dsTbd ? { tbd: dsTbd } : {}) }) }))] as never[];
};
const partsOf = (d: Draw, id = "m1") => computeGutterParts(toMeasurement(fromElements(elementsOf(d, id)), { method: readRules(undefined).corner }), rulesOfVersion(undefined, undefined)).parts;
const billed = (d: Draw) => partsOf(d).filter((p) => p.kind !== "labor" && p.use !== "purchase");
const START: Draw = { runs: [34, 22] };
const catalog: CatalogItem[] = missingItems("co", [START, { runs: [34, 22, 10], ds: 2, colors: ["white", "brown", "white"] }, { runs: [34, 22], sizes: ["6", "6"], dsSize: "3x4" }].flatMap(billed).filter((p, i, a) => a.findIndex((q) => matchKey(q) === matchKey(p)) === i).map((part) => ({ key: matchKey(part), part })), [], (p) => partName(en, p))
  .map((c) => ({ ...c, priceCents: 100, supplierId: "s1" }));
const itemOfPart = (part: string) => catalog.find((c) => c.attributes?.part === part)!;
const GUTTER = itemOfPart("gutter"), HANGER = itemOfPart("hanger"), CAP = itemOfPart("end_cap");

let n = 0;
type Line = ReturnType<typeof linesFromParts>[number];
const lineOf = (d: Draw, id = "m1") => linesFromParts(partsOf(d, id), catalog, (p) => partName(en, p), () => `l${n++}`, `rev-${id}`, id, "t", undefined);
/** the drawing as it was signed, as the server keeps it */
const rev = (d: Draw, id = "m1") => ({ id: `rev-${id}`, measurementId: id, elements: elementsOf(d, id), parts: partsOf(d, id) });
function company(signed: Draw = START, over: { drawn?: Draw; lines?: Line[]; elements?: never[]; addonIds?: string[]; revisions?: ReturnType<typeof rev>[] } = {}): DB {
  const db = makeSeed();
  const lines = over.lines ?? lineOf(signed);
  return {
    ...db, catalog, purchaseOrders: [], jobMaterials: [], changeOrders: [],
    company: { ...db.company!, modules: { ...db.company!.modules, gutters: { ...db.company!.modules?.gutters, settings: {} } } },
    estimates: [{ ...(db.estimates[0] as Estimate), id: "eM", status: "approved", doc: { settings: {} as never, options: [{ id: "o", name: "O", lines }] }, approval: { optionId: "o", addonIds: over.addonIds ?? [] } } as unknown as Estimate],
    jobs: [{ ...(db.jobs[0] as Job), id: "jM", estimateId: "eM" }],
    moduleData: { ...db.moduleData, gutters: { elements: over.elements ?? elementsOf(over.drawn ?? signed), revisions: over.revisions ?? [rev(signed), rev(signed, "m2")] } },
  } as DB;
}
const drawnAll = (db: DB, elements: unknown[]): DB => ({ ...db, moduleData: { ...db.moduleData, gutters: { ...(db.moduleData!.gutters as object), elements } } }) as DB;
const drawn = (db: DB, d: Draw): DB => drawnAll(db, elementsOf(d));
const mod = (db: DB) => gutterPurchaseLines(db.jobs[0]!, db, db.moduleData?.gutters);
/** as the store reads the job for its order (withPurchaseEstimate) */
const read = (db: DB): DB => ({ ...db, estimates: db.estimates.map((e) => chosenEstimate(db.jobs[0]!, db, e)) });
const rows = (db0: DB) => { const db = read(db0); return jobMaterialRows(db, "jM", mod(db)); };
const row = (db: DB, it: CatalogItem = GUTTER, color?: string) => rows(db).find((r) => r.item.id === it.id && (!color || r.variant?.value === color));
const need = (db: DB, it: CatalogItem = GUTTER, color?: string) => Number(row(db, it, color)?.need ?? 0);
const partQty = (d: Draw, it: CatalogItem) => lineOf(d).filter((l) => l.catalogItemId === it.id).reduce((a, l) => a + Number(l.quantity), 0);
const cl = (it: CatalogItem, quantity: string, over: Partial<ChangeOrderLine> = {}): ChangeOrderLine => ({ id: `c${n++}`, name: it.name, quantity, unitPriceCents: 193, taxable: true, item: { id: it.id, unit: it.unit }, ...over });
const co = (lines: ChangeOrderLine[], status: ChangeOrder["status"] = "approved", over: Partial<ChangeOrder> = {}): ChangeOrder => ({ id: `co${n++}`, jobId: "jM", lines, amountCents: 1, taxCents: 0, status, ...over });
const agreed = (db: DB, ...cos: ChangeOrder[]): DB => ({ ...db, changeOrders: [...(db.changeOrders ?? []), ...cos] });
const O = { withCosts: false, newId: () => `new-${n++}` };
const plan = (db: DB) => planJobOrders(read(db), "jM", mod(db), O);
const apply = (db: DB, p: JobOrderPlan): DB => {
  const by = new Map(p.change.map((c) => [c.order.id, c.order]));
  const made = p.make.map((g) => ({ id: O.newId(), jobId: "jM", status: "draft", revision: 0, fulfillment: "delivery", printPrices: false, createdAt: "t", ...(g.supplierId ? { supplierId: g.supplierId } : {}), lines: g.lines.map((l, i) => ({ ...l, id: O.newId(), position: i })) }) as PurchaseOrder);
  return { ...db, purchaseOrders: [...(db.purchaseOrders ?? []).map((o) => by.get(o.id) ?? o), ...made] };
};
const make = (db: DB) => apply(db, plan(db));
const send = (db: DB): DB => ({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => (o.status === "draft" ? { ...o, status: "sent" as const } : o)) });
const put = (db: DB, d: Decided): DB => {
  if (!d.ok) throw new Error(d.reason);
  const gone = new Set([...d.gone.map((m) => m.id), ...(d.save ? [d.save.id] : [])]);
  return { ...db, jobMaterials: [...db.jobMaterials!.filter((m) => !gone.has(m.id)), ...(d.save ? [d.save] : [])] };
};
const what = (db: DB, it: CatalogItem = GUTTER) => { const r = row(db, it)!; return { catalogItemId: it.id, ...(r.variant ? { variant: r.variant } : {}) }; };
const own = (db: DB, q: string) => put(db, decide(read(db), "jM", mod(db), what(db), { ownQty: q }));
const pick = (db: DB, by: "order" | "measured", it: CatalogItem = GUTTER) => put(db, answerNeed(read(db), "jM", mod(db), what(db, it), by));
const orderLines = (db: DB, it: CatalogItem = GUTTER) => (db.purchaseOrders ?? []).filter((o) => o.status !== "cancelled").flatMap((o) => o.lines.filter((l) => l.catalogItemId === it.id));

/** as the walk saw it: 34′ + 22′ and the corner */
const BASE = need(company());
const MORE: Draw = { runs: [34, 32] };

describe("unit:jobNeedChanges — an approved change order", () => {
  it("the walk: 56′ drawn; +20′ agreed and not drawn — 20 more needed; drafted and sent — 20 more to order", () => {
    expect([BASE, need(company(), HANGER)]).toEqual([58, 30]);
    const db = agreed(company(), co([cl(GUTTER, "20")]));
    expect(need(db)).toBe(BASE + 20);
    expect(row(db)!.two).toBeUndefined();
    const sent = agreed(send(make(company())), co([cl(GUTTER, "20")]));
    expect(row(sent)).toMatchObject({ need: String(BASE + 20), ordered: String(BASE), order: "20" });
  });
  it("a draft, sent, declined change, an extra not chosen, another job's — nothing; an extra chosen — counts; two add up", () => {
    for (const s of ["draft", "sent", "declined"] as const) expect(need(agreed(company(), co([cl(GUTTER, "20")], s))), s).toBe(BASE);
    expect(need(agreed(company(), co([cl(GUTTER, "20", { isOptional: true })]), co([cl(GUTTER, "20")], "approved", { jobId: "other" })))).toBe(BASE);
    expect(need(agreed(company(), co([cl(GUTTER, "20", { isOptional: true, selected: true })]), co([cl(GUTTER, "5")])))).toBe(BASE + 25);
  });
  it("drawn for the change too — once: by exactly as much, and by two inches more", () => {
    const db = agreed(company(START, { drawn: { runs: [34, 42] } }), co([cl(GUTTER, "20")]));
    expect(need(db)).toBe(BASE + 20);
    expect(row(db)!.two).toBeUndefined();
    const inches = agreed(company(START, { drawn: { runs: [34, 42 + 1 / 6] } }), co([cl(GUTTER, "20")]));
    expect(row(inches)!.two).toBeUndefined();
    expect(Math.floor(need(inches))).toBe(BASE + 20);
  });
  it("the walk: +20′ agreed, 10′ drawn — both numbers on the row, the larger one until a person says; his answer holds while they are the same", () => {
    const db = agreed(company(START, { drawn: MORE }), co([cl(GUTTER, "20")]));
    const two = { order: String(BASE + 20), measured: String(BASE + 10) };
    expect(row(db)).toMatchObject({ need: two.order, two });
    expect(row(db)!.two!.by).toBeUndefined();
    const by = pick(db, "measured");
    expect(row(by)).toMatchObject({ need: two.measured, two: { ...two, by: "measured" } });
    expect(row(pick(by, "order"))).toMatchObject({ need: two.order, two: { ...two, by: "order" } });
    // his own beside it, back to «order it whole»: the answer stays
    const mine = own(by, "12");
    expect(row(mine)).toMatchObject({ need: two.measured, own: "12", order: String(BASE - 2) });
    expect(row(own(mine, "0"))).toMatchObject({ need: two.measured, own: "0" });
    // another number: asked again
    expect(row(drawn(by, { runs: [34, 33] }))!.two).toEqual({ order: two.order, measured: String(BASE + 11) });
    expect(row(agreed(by, co([cl(GUTTER, "5")])))!.two).toEqual({ order: String(BASE + 25), measured: two.measured });
    // drawn as agreed at last: nothing to ask
    expect(row(drawn(by, { runs: [34, 42] }))).toMatchObject({ need: String(BASE + 20) });
    expect(row(drawn(by, { runs: [34, 42] }))!.two).toBeUndefined();
    expect(answerNeed(company(), "jM", mod(company()), what(company()), "order")).toEqual({ ok: false, reason: "not_needed" });
  });
  it("the answer goes to the server and back; an older row has none", () => {
    const by = pick(agreed(company(START, { drawn: MORE }), co([cl(GUTTER, "20")])), "measured").jobMaterials![0]!;
    const r = jobMaterialToRow(by, "c");
    expect(r).toMatchObject({ need_order: String(BASE + 20), need_measured: String(BASE + 10), need_by: "measured" });
    expect(jobMaterialFromRow({ ...r, need_order: BASE + 20, need_measured: BASE + 10 })).toEqual(by);
    expect(jobMaterialFromRow({ ...r, need_order: null, need_measured: null, need_by: null }).pick).toBeUndefined();
    expect("need_by" in jobMaterialToRow({ ...by, pick: undefined }, "c")).toBe(false);
  });
  it("records of merged items: the same answer stays, two that say different things are none", () => {
    const p = { order: "78", measured: "68", by: "order" as const };
    const m = (id: string, by: "order" | "measured") => ({ id, jobId: "jM", catalogItemId: "x", ownQty: "0", skipped: false, needSeen: "0", pick: { ...p, by } });
    const of = (a: "order" | "measured", b: "order" | "measured") => decisionsOf({ catalog: [], jobMaterials: [m("1", a), m("2", b)] }, "jM").get("x")!.pick;
    expect(of("order", "order")).toEqual(p);
    expect(of("order", "measured")).toBeUndefined();
  });
  it("taken out of the job: less; more than there is — nothing; drawn without it — once", () => {
    const out = (q: string) => co([cl(GUTTER, q, { unitPriceCents: -193, item: { id: GUTTER.id, unit: "ft", out: true } })]);
    expect(need(agreed(company(), out("22")))).toBe(BASE - 22);
    expect(need(agreed(company(), out("200")))).toBe(0);
    const less = agreed(company(START, { drawn: { runs: [34, 10] } }), out("12"));
    expect(need(less)).toBe(BASE - 12);
    expect(row(less)!.two).toBeUndefined();
  });
  it("a line made before the item was written in it — by its name; two items of one name, a typed name — not guessed", () => {
    const old = (over: Partial<ChangeOrderLine> = {}) => co([cl(GUTTER, "20", { item: undefined, ...over })]);
    expect(need(agreed(company(), old()))).toBe(BASE + 20);
    expect(need(agreed(company(), old({ name: "Extra work" })))).toBe(BASE);
    const db = agreed(company(), old());
    expect(rows({ ...db, catalog: [...catalog, { ...GUTTER, id: "twin" }] }).some((r) => r.item.id === "twin")).toBe(false);
  });
  it("a technician's copy keeps no prices: what was taken out is still less, never more", () => {
    const db = agreed(company(), co([cl(GUTTER, "20", { unitPriceCents: -193, item: { id: GUTTER.id, unit: "ft", out: true } })]), co([cl(GUTTER, "7", { unitPriceCents: -193, item: undefined })]));
    const tech = withoutTechPrices(db, "tech");
    expect(tech.changeOrders![0]!.lines[0]!.unitPriceCents).toBe(0);
    expect(need(tech)).toBe(BASE - 20);
  });
  it("another unit typed in the change: not counted silently — the material is named", () => {
    const db = agreed(company(), co([cl(GUTTER, "2", { item: { id: GUTTER.id, unit: "roll" } })]));
    expect(need(db)).toBe(BASE);
    expect(plan(db).unreadable).toEqual([GUTTER.name]);
  });
  it("a material the estimate has not at all is needed as the change says; its order line has no runs", () => {
    const other: CatalogItem = { ...HANGER, id: "leaf", name: "Leaf filter", attributes: {}, variants: undefined };
    const base = company();
    const db = agreed({ ...base, catalog: [...catalog, other] }, co([cl(other, "12")]));
    expect(need(db, other)).toBe(12);
  });
  it("two colours and the change names none: a line of no colour; drawn in one of them — once; less — said, not taken from any", () => {
    const D: Draw = { runs: [34, 22], colors: ["white", "brown"] };
    const db = agreed(company(D), co([cl(GUTTER, "20")]));
    const w = need(company(D), GUTTER, "white"), b = need(company(D), GUTTER, "brown");
    expect([need(db, GUTTER, "white"), need(db, GUTTER, "brown")]).toEqual([w, b]);
    expect(rows(db).find((r) => r.item.id === GUTTER.id && !r.variant)?.need).toBe("20");
    const d2 = drawn(db, { ...D, runs: [34, 42] });
    expect(rows(d2).filter((r) => r.item.id === GUTTER.id).map((r) => r.variant?.value).sort()).toEqual(["brown", "white"]);
    const less = agreed(company(D), co([cl(GUTTER, "5", { unitPriceCents: -1 })]));
    expect(need(less, GUTTER, "white")).toBe(w);
    expect(plan(less).unreadable).toEqual([GUTTER.name]);
  });
  it("the sheet writes the item, its unit and «taken out»; a typed line — none", () => {
    const l = newLine("material", { name: "G", unit: "ft", quantity: "20", unitPriceCents: 193, catalogItemId: "g" });
    expect(toChangeOrderLine(l, false)).toMatchObject({ item: { id: "g", unit: "ft" } });
    expect(toChangeOrderLine(l, false, true)).toMatchObject({ unitPriceCents: -193, item: { id: "g", unit: "ft", out: true } });
    expect("item" in toChangeOrderLine(newLine("service", { name: "x" }), false)).toBe(false);
  });
});

describe("unit:jobNeedChanges — the drawing changed after the signing", () => {
  it("the walk: 56′ → 66′ — every material by the same drawing; the signed estimate is not touched", () => {
    const db = company(START, { drawn: MORE });
    const before = JSON.stringify(db.estimates);
    expect(need(db)).toBe(BASE + 10);
    expect(partQty(MORE, HANGER)).toBeGreaterThan(partQty(START, HANGER));
    const all = company(MORE);
    expect(rows(db).map((r) => [r.key, r.need])).toEqual(rows(all).map((r) => [r.key, r.need]));
    expect(JSON.stringify(db.estimates)).toBe(before);
  });
  it("less drawn, a run and a downspout more, a run gone — as an estimate made from that drawing", () => {
    for (const d of [{ runs: [34, 10] }, { runs: [34, 22, 10], ds: 2 }, { runs: [34] }] as Draw[]) {
      expect(rows(company(START, { drawn: d })).map((r) => [r.key, r.need]), JSON.stringify(d)).toEqual(rows(company(d)).map((r) => [r.key, r.need]));
    }
  });
  it("as signed: the estimate's own lines, whatever a person changed in them or took out", () => {
    const lines = lineOf(START).filter((l) => l.catalogItemId !== CAP.id).map((l) => (l.catalogItemId === HANGER.id ? { ...l, quantity: "40" } : l));
    const db = company(START, { lines });
    expect([need(db, HANGER), need(db, CAP)]).toEqual([40, 0]);
    expect(mod(db).some((l) => l.adds)).toBe(false);
    // …and his 10 more than counted stay on top of what is drawn since
    const by = 40 - partQty(START, HANGER);
    expect(need(drawn(db, MORE), HANGER)).toBe(partQty(MORE, HANGER) + by);
  });
  it("zeroed by a person, an extra not taken, his own line of the item: not brought back by the drawing", () => {
    const with_ = (f: (l: Line) => Line) => company(START, { drawn: MORE, lines: lineOf(START).map((l) => (l.catalogItemId === HANGER.id ? f(l) : l)) });
    expect(need(with_((l) => ({ ...l, quantity: "0" })), HANGER)).toBe(0);
    expect(need(with_((l) => ({ ...l, optional: true })), HANGER)).toBe(0);
    expect(need(with_(({ source: _s, ...l }) => ({ ...l, quantity: "33" })), HANGER)).toBe(33);
  });
  it("two drawings of one job, one changed: the other's hangers stay", () => {
    const db = company(START, { lines: [...lineOf(START), ...lineOf(START, "m2")], elements: [...elementsOf(MORE), ...elementsOf(START, "m2")] as never[] });
    expect(need(db, HANGER)).toBe(partQty(MORE, HANGER) + partQty(START, HANGER));
    expect(need(db)).toBe(2 * BASE + 10);
  });
  it("hangers agreed in a change and drawn since: once", () => {
    const by = partQty(MORE, HANGER) - partQty(START, HANGER);
    const db = agreed(company(START, { drawn: MORE }), co([cl(HANGER, String(by))]));
    expect(need(db, HANGER)).toBe(partQty(MORE, HANGER));
    expect(row(db, HANGER)!.two).toBeUndefined();
  });
});

/** #5318, the code review: probes made tests */
describe("unit:jobNeedChanges — against the drawing that was signed", () => {
  const out = (q: string, it = GUTTER) => co([cl(it, q, { unitPriceCents: -193, item: { id: it.id, unit: it.unit, out: true } })]);
  const two = (second: Draw = START) => company(START, { lines: [...lineOf(START), ...lineOf(second, "m2")], elements: [...elementsOf(START), ...elementsOf(second, "m2")] as never[], revisions: [rev(START), rev(second, "m2")] });
  it("two drawings, one erased: gone from every material, once — also when the change order says the same", () => {
    const gone = drawnAll(two(), elementsOf(START));
    for (const db of [gone, agreed(gone, out("56"))]) {
      expect([need(db), row(db)!.two]).toEqual([BASE, undefined]);
      expect([need(db, HANGER), need(db, CAP)]).toEqual([partQty(START, HANGER), partQty(START, CAP)]);
    }
    // the change agreed and the drawing still there: once too
    expect(need(agreed(two(), out("56")))).toBe(2 * BASE - 56);
  });
  it("one colour of a drawing gone, the other drawing has it: not subtracted twice", () => {
    const db = two({ runs: [34, 22], colors: ["white", "brown"] });
    const now = drawnAll(db, [...elementsOf(START), ...elementsOf({ runs: [22], colors: ["brown"] }, "m2")]);
    const white = need(company(), GUTTER, "white");
    expect(need(now, GUTTER, "white")).toBe(white);
    expect(need(agreed(now, co([cl(GUTTER, "34", { unitPriceCents: -193, item: { id: GUTTER.id, unit: "ft", out: true } })])), GUTTER, "brown")).toBeGreaterThan(0);
    const brown = drawnAll(two(), [...elementsOf(START), ...elementsOf({ runs: [34, 22], colors: ["brown", "brown"] }, "m2")]);
    expect([need(brown, GUTTER, "white"), need(brown, GUTTER, "brown")]).toEqual([BASE, BASE]);
  });
  it("the only drawing erased: the estimate as signed", () => {
    expect(need(drawnAll(company(), []), HANGER)).toBe(partQty(START, HANGER));
    expect(need(drawnAll(company(), []))).toBe(partQty(START, GUTTER));
  });
  it("taken out by hand, then the drawing grows: stays out; a part the signed drawing had not — comes", () => {
    const db = company(START, { lines: lineOf(START).filter((l) => l.catalogItemId !== HANGER.id) });
    expect(need(db, HANGER)).toBe(0);
    expect(need(drawn(db, MORE), HANGER)).toBe(0);
    expect(need(drawn(db, MORE))).toBe(BASE + 10);
    const brown = drawn(db, { runs: [34, 22, 10], colors: ["white", "white", "brown"] });
    expect(need(brown, GUTTER, "brown")).toBeGreaterThan(0);
    expect(need(brown, HANGER)).toBe(0);
  });
  const rules = (db: DB, settings: object): DB => ({ ...db, company: { ...db.company!, modules: { ...db.company!.modules, gutters: { ...db.company!.modules!.gutters!, settings } } } }) as DB;
  const STEP = { rules: { hangerSpacingIn: 12, wasteFt: 7 } };
  it("a setting changed after the signing recounts nothing signed; what is drawn since — by the settings of now", () => {
    const db = rules(company(), STEP);
    expect(rows(db).map((r) => [r.key, r.need])).toEqual(rows(company()).map((r) => [r.key, r.need]));
    const grown = need(drawn(db, MORE), HANGER) - partQty(START, HANGER);
    expect(grown).toBeGreaterThanOrEqual(10);
    expect(grown).toBeLessThan(14);
    expect(need(drawn(db, MORE))).toBe(BASE + 10);
  });
  it("the signed drawing is not on the phone: as signed while nothing differs; else both numbers, a person says", () => {
    const blind = (db: DB) => ({ ...db, moduleData: { ...db.moduleData, gutters: { ...(db.moduleData!.gutters as object), revisions: [] } } }) as DB;
    expect(rows(blind(company())).map((r) => [r.key, r.need, r.two])).toEqual(rows(company()).map((r) => [r.key, r.need, undefined]));
    const db = rules(blind(company()), STEP);
    const h = row(db, HANGER)!;
    expect(h.two!.order).toBe(String(partQty(START, HANGER)));
    expect(Number(h.two!.measured)).toBeGreaterThan(Number(h.two!.order));
    expect(need(pick(db, "order", HANGER), HANGER)).toBe(partQty(START, HANGER));
    // taken out by hand or new? asked; «by the order» — none, and it can be taken back
    const cut = drawn(blind(company(START, { lines: lineOf(START).filter((l) => l.catalogItemId !== HANGER.id) })), MORE);
    expect(row(cut, HANGER)!.two).toEqual({ order: "0", measured: String(partQty(MORE, HANGER)) });
    const none = pick(cut, "order", HANGER);
    expect(row(none, HANGER)).toMatchObject({ need: "0", order: "0" });
    expect(need(pick(none, "measured", HANGER), HANGER)).toBe(partQty(MORE, HANGER));
  });
  it("more came than was ordered: 58 ordered, 68 came, +10 agreed — nothing to order", () => {
    const sent = send(make(company()));
    const got = { ...sent, purchaseOrders: sent.purchaseOrders!.map((o) => ({ ...o, status: "received" as const, lines: o.lines.map((l) => (l.catalogItemId === GUTTER.id ? { ...l, receivedQty: "68" } : l)) })) };
    expect(row(agreed(got, co([cl(GUTTER, "10")])))).toMatchObject({ need: "68", ordered: "68", order: "0", over: "0" });
  });
  it("the basket on «20 more»: only these 20 — nothing is too much, a new need is new, a cancelled order is missed", () => {
    const db = agreed(send(make(company())), co([cl(GUTTER, "20")]));
    const skip = put(db, decide(db, "jM", mod(db), what(db), { skipped: true }));
    expect(row(skip)).toMatchObject({ order: "0", dropped: "20", over: "0", skipped: false });
    expect(make(skip).purchaseOrders!.filter((o) => o.status === "draft").flatMap((o) => o.lines).some((l) => l.catalogItemId === GUTTER.id)).toBe(false);
    expect(row(agreed(skip, co([cl(GUTTER, "5")])))).toMatchObject({ order: "5", dropped: "20" });
    const cancelled = { ...skip, purchaseOrders: skip.purchaseOrders!.map((o) => ({ ...o, status: "cancelled" as const })) };
    expect(row(cancelled)).toMatchObject({ order: String(BASE), dropped: "20" });
    expect(row(put(skip, decide(skip, "jM", mod(skip), what(skip), { ownQty: "0" })))).toMatchObject({ order: "20", dropped: "0" });
    // the window after «+5»: what is to order now is said, not «0»; «do not order» again is a change and is kept, «order» takes both back
    const five = agreed(skip, co([cl(GUTTER, "5")])), r5 = row(five)!;
    expect([openChoice(r5), materialForm(r5, "order", "", false)]).toEqual(["order", { dirty: false, order: "5" }]);
    expect([materialForm(r5, "skip", "", true), materialForm(r5, "order", "", true)]).toEqual([{ dirty: true, order: "0" }, { dirty: true, order: "25" }]);
    expect(row(put(five, decide(five, "jM", mod(five), what(five), { skipped: true })))).toMatchObject({ order: "0", dropped: "25" });
    // …nothing more is needed: it opens on what was decided
    expect([openChoice(row(skip)!), materialForm(row(skip)!, "skip", "", false)]).toEqual(["skip", { dirty: false, order: "0" }]);
    // none ordered: the whole material, as before
    const all = put(company(), decide(company(), "jM", mod(company()), what(company()), { skipped: true }));
    expect(row(all)).toMatchObject({ skipped: true, order: "0", over: "0" });
  });
  it("an answer names only itself: what another phone said of the material is not written over", () => {
    const db = agreed(company(START, { drawn: MORE }), co([cl(GUTTER, "20")]));
    const d = answerNeed(db, "jM", mod(db), what(db), "measured");
    if (!d.ok) throw new Error(d.reason);
    expect(d.part).toBe("pick");
    expect(Object.keys(jobMaterialToRow(d.save!, "c", null, d.part))).toEqual(expect.not.arrayContaining(["own_qty", "skipped", "skip_qty", "ordered_qty"]));
    const mine = decide(put(db, d), "jM", mod(db), what(db), { ownQty: "5" });
    if (!mine.ok) throw new Error(mine.reason);
    expect(Object.keys(jobMaterialToRow(mine.save!, "c", null, mine.part))).toEqual(expect.not.arrayContaining(["need_by", "need_order", "ordered_qty"]));
  });
});

describe("unit:jobNeedChanges — the supplier chosen for an order", () => {
  const free = (db: DB): DB => ({ ...db, catalog: db.catalog.map((c) => ({ ...c, supplierId: undefined })) });
  const drafts = (db: DB) => db.purchaseOrders!.filter((o) => o.status === "draft").map((o) => [o.supplierId, o.lines.length]);
  const chosen = (db: DB): DB => ({ ...db, purchaseOrders: db.purchaseOrders!.map((o) => ({ ...o, supplierId: "hd" })) });
  it("more after the order went, a material put back: the same supplier, into his draft", () => {
    const sent = send(chosen(make(free(company()))));
    const more = make(agreed(sent, co([cl(GUTTER, "20")])));
    expect(drafts(more)).toEqual([["hd", 1]]);
    expect(plan(more)).toMatchObject({ make: [], change: [], elsewhere: [] });
    const open = chosen(make(free(company())));
    const no = put(open, decide(open, "jM", mod(open), what(open), { skipped: true }));
    const without = make(no);
    const lines = without.purchaseOrders![0]!.lines.length;
    const back = make(put(without, decide(without, "jM", mod(without), what(without), { ownQty: "0" })));
    expect(drafts(back)).toEqual([["hd", lines + 1]]);
    // every line taken out: the emptied draft is still his
    const emptied = { ...open, purchaseOrders: open.purchaseOrders!.map((o) => ({ ...o, lines: [] })) };
    expect(drafts(make(emptied))).toEqual([["hd", open.purchaseOrders![0]!.lines.length]]);
  });
  it("two suppliers were chosen: not guessed", () => {
    const sent = send(chosen(make(free(company()))));
    const o = sent.purchaseOrders![0]!;
    const db = { ...sent, purchaseOrders: [{ ...o, lines: o.lines.filter((l) => l.catalogItemId !== GUTTER.id && l.catalogItemId !== CAP.id) }, { ...o, id: "o2", supplierId: "ace", lines: o.lines.filter((l) => l.catalogItemId === CAP.id) }] };
    expect(drafts(make(db)).map(([s]) => s)).toEqual([undefined]);
  });
});

describe("unit:jobNeedChanges — what the supplier reads", () => {
  const note = (db: DB) => orderLines(make(db)).at(-1)!.note!;
  it("the walk: all of it — the runs; 40 of our own — «Coil 5″ K-Style», no runs", () => {
    expect(note(company())).toContain("runs 34′ · 22′");
    const n18 = note(own(company(), "40"));
    expect(n18).toMatch(/^for 5″ gutter/);
    expect(n18).not.toMatch(/runs|corner|waste/);
  });
  it("the rest after an order, a change on top of the drawing: no runs in the new line, the sent one as it was", () => {
    const sent = send(make(company()));
    const next = make(agreed(sent, co([cl(GUTTER, "20")])));
    const ls = orderLines(next);
    expect(ls.map((l) => Number(l.qty))).toEqual([BASE, 20]);
    expect(ls[0]!.note).toContain("runs");
    expect(ls[1]!.note).not.toContain("runs");
    expect(note(agreed(company(), co([cl(GUTTER, "20")])))).not.toContain("runs");
  });
  it("the pieces of a downspout: the same", () => {
    const ds = itemOfPart("downspout");
    const all = orderLines(make(company()), ds)[0]!;
    expect(all.note).toContain("10′ pieces: 2");
    const db = company();
    const part = put(db, decide(db, "jM", mod(db), what(db, ds), { ownQty: "4" }));
    expect(orderLines(make(part), ds)[0]!.note ?? "").not.toContain("pieces");
  });
  it("a person made the line less: the runs go with the save; as much or more, or his own line — as it is", () => {
    const db = make(company());
    const o = db.purchaseOrders![0]!;
    const words = (q: string) => honestNotes(db, "jM", mod(db), o.lines.map((l) => (l.catalogItemId === GUTTER.id ? { ...l, qty: q } : l))).find((l) => l.catalogItemId === GUTTER.id)!.note!;
    expect(words("18")).not.toContain("runs");
    expect(words("18")).toMatch(/^for 5″ gutter/);
    expect(words(String(BASE + 4))).toContain("runs");
    expect(honestNotes(db, "jM", mod(db), o.lines)).toBe(o.lines);
  });
});

describe("unit:jobNeedChanges — any chain of them", () => {
  it("the need is what is agreed or what is drawn, never less than the smaller, never both on top of each other; the orders make it up once", () => {
    let seed = 5318;
    const rnd = (m: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * m); };
    for (let run = 0; run < 25; run++) {
      let db = company();
      let ft = 22, change = 0;
      const log: string[] = [];
      for (let step = 0; step < 14; step++) {
        const k = rnd(8);
        if (k === 0) { ft = 2 + rnd(40); db = drawn(db, { runs: [34, ft] }); log.push(`draw ${ft}`); }
        else if (k === 1) { const q = 1 + rnd(20); change += q; db = agreed(db, co([cl(GUTTER, String(q))])); log.push(`+${q}`); }
        else if (k === 2) { db = agreed(db, co([cl(GUTTER, "9")], (["draft", "sent", "declined"] as const)[rnd(3)]!)); log.push("not agreed"); }
        else if (k === 3) { const q = rnd(Math.floor(need(db)) + 1); db = own(db, String(q)); log.push(`own ${q}`); }
        else if (k === 4) { db = make(db); log.push("make"); }
        else if (k === 5) { db = send(make(db)); log.push("send"); }
        else if (k === 6) {
          const o = db.purchaseOrders!.filter((x) => x.status === "sent");
          if (o.length) { const x = o[rnd(o.length)]!, got = rnd(2) === 0; db = { ...db, purchaseOrders: db.purchaseOrders!.map((y) => (y.id === x.id ? { ...y, status: got ? "received" as const : "cancelled" as const, lines: y.lines.map((l) => ({ ...l, receivedQty: got ? l.qty : "0" })) } : y)) }; log.push(got ? "got" : "cancel"); }
        } else if (row(db)?.two) { const by = (["order", "measured"] as const)[rnd(2)]!; db = pick(db, by); log.push(by); }
        const at = `${run}: ${log.join(" → ")}`;
        const r = row(db)!;
        const byOrder = BASE + change, byDrawing = BASE - 22 + ft;
        const g = ft - 22;
        if (r.two) {
          expect([Number(r.two.order), Number(r.two.measured)], at).toEqual([byOrder, byDrawing]);
          expect(Number(r.need), at).toBe(r.two.by ? Number(r.two[r.two.by]) : Math.max(byOrder, byDrawing));
        } else expect(Number(r.need), at).toBe(change && g !== 0 && g !== change ? NaN : change && g === 0 ? byOrder : byDrawing);
        // the hangers and the rest by the same drawing
        expect(need(db, HANGER), at).toBe(partQty({ runs: [34, ft] }, HANGER));
        // sent and our own and what is to order make the need up, once
        const sent = db.purchaseOrders!.filter((o) => o.status === "sent" || o.status === "received").flatMap((o) => o.lines.filter((l) => l.catalogItemId === GUTTER.id)).reduce((a, l) => a + Number(l.qty), 0);
        expect(Number(r.order), at).toBe(Math.max(0, Math.ceil(Number(r.need) - Math.min(Number(r.decision?.ownQty ?? 0), Number(r.need)) - sent)));
        const made = make(db);
        expect(orderLines(made).filter((_, i, a) => a.length > i && made.purchaseOrders!.some((o) => o.status === "draft" && o.lines.includes(a[i]!))).reduce((a, l) => a + Number(l.qty), 0), at).toBe(Number(r.order));
        for (const l of orderLines(made)) if (Number(l.qty) < byDrawing && made.purchaseOrders!.some((o) => o.status === "draft" && o.lines.includes(l))) expect(l.note ?? "", at).not.toContain("runs");
      }
    }
  });
});

/** the estimate as «Смета» writes it: a line of what is not chosen keeps the gutters it is of (#5314) */
const written = (d: Draw, id = "m1") => resyncAll([], lineOf(d, id), undefined, catalog, undefined, countOfDrawing(fromElements(elementsOf(d, id)), undefined, rulesOfVersion(undefined, undefined))).lines as Line[];
describe("unit:jobNeedChanges — signed, changed, erased, ordered, came, cancelled in any order", () => {
  it("needed + our own + ordered + came: nothing is lost and nothing is counted twice", () => {
    let seed = 90;
    const rnd = (m: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * m); };
    for (let run = 0; run < 24; run++) {
      // two of three were signed with something of the walls not chosen (#5314); it is chosen after a few steps, whatever was drawn meanwhile
      const open = [0, 1].map(() => [0, 1].map(() => (run % 3 ? [undefined, "color", "size", "size color"][rnd(4)] : undefined)));
      const draw = (m: number, ft: number, chosen: boolean): Draw => ({ runs: [34, ft], ...(chosen ? {} : { tbd: open[m] }) });
      let db = company(START, {
        lines: [...written(draw(0, 22, false)), ...written(draw(1, 22, false), "m2")], elements: [...elementsOf(draw(0, 22, false)), ...elementsOf(draw(1, 22, false), "m2")] as never[],
        revisions: [rev(draw(0, 22, false)), rev(draw(1, 22, false), "m2")],
      });
      const chosenAt = run % 3 ? rnd(4) : -1;
      let chosen = chosenAt < 0;
      const len: [number, number] = [22, 22];
      let change = 0;
      const log: string[] = [];
      const redraw = () => { db = drawnAll(db, [...elementsOf(draw(0, len[0], chosen)), ...(len[1] ? elementsOf(draw(1, len[1], chosen), "m2") : [])]); };
      for (let step = 0; step < 16; step++) {
        if (step === chosenAt) { chosen = true; redraw(); log.push(`chosen ${JSON.stringify(open)}`); }
        // nothing is ordered nor decided while something is open: only drawn
        const k = chosen ? rnd(10) : rnd(2);
        if (k === 0) { len[0] = 2 + rnd(40); redraw(); log.push(`m1 ${len[0]}`); }
        else if (k === 1) { len[1] = rnd(2) ? 0 : 2 + rnd(40); redraw(); log.push(`m2 ${len[1]}`); }
        else if (k === 2) { const q = 1 + rnd(20); change += q; db = agreed(db, co([cl(GUTTER, String(q))])); log.push(`+${q}`); }
        else if (k === 3) { const q = 1 + rnd(20); change -= q; db = agreed(db, co([cl(GUTTER, String(q), { unitPriceCents: -1, item: { id: GUTTER.id, unit: "ft", out: true } })])); log.push(`-${q}`); }
        else if (k === 4) { db = rnd(2) ? send(make(db)) : make(db); log.push("make/send"); }
        else if (k === 5 || k === 6) {
          const o = db.purchaseOrders!.filter((x) => x.status === "sent" || x.status === "partially_received");
          if (o.length) {
            const x = o[rnd(o.length)]!, came = rnd(3);
            const status = k === 6 ? "cancelled" as const : came === 0 ? "partially_received" as const : "received" as const;
            db = { ...db, purchaseOrders: db.purchaseOrders!.map((y) => (y.id === x.id ? { ...y, status, lines: y.lines.map((l) => ({ ...l, receivedQty: k === 6 ? l.receivedQty : came === 0 ? String(Math.floor(Number(l.qty) / 2)) : came === 1 ? l.qty : String(Number(l.qty) + 7) })) } : y)) };
            log.push(`${status} ${came}`);
          }
        } else if (k === 7) { const q = rnd(Math.floor(need(db)) + 1); if (row(db)) db = own(db, String(q)); log.push(`own ${q}`); }
        else if (k === 8) { const r = row(db); if (r && Number(r.order) > 0 && Number(r.ordered) > 0) { db = put(db, decide(read(db), "jM", mod(db), what(db), { skipped: true })); log.push("not more"); } }
        else if (row(db)?.two) { db = pick(db, rnd(2) ? "order" : "measured"); log.push("pick"); }
        if (!chosen) continue;
        const at = `${run}: ${log.join(" → ")}`;
        const byDrawing = 34 + len[0] + 2 + (len[1] ? 34 + len[1] + 2 : 0), g = byDrawing - 2 * BASE;
        const byOrder = Math.max(0, 2 * BASE + change);
        const r = row(db);
        const want = !r ? 0 : Number(r.need);
        // the corner takes its allowance once per drawing: an erased one is 2 ft less than the feet the client gave back
        const said = r?.two?.by;
        expect(said ? [r!.two![said]].map(Number) : change === 0 || Math.abs(change - g) < 1 ? [byDrawing] : Math.abs(g) < 1 ? [byOrder] : [Math.max(byOrder, byDrawing)], at).toEqual([want]);
        expect(need(db, HANGER), at).toBe(partQty({ runs: [34, len[0]] }, HANGER) + (len[1] ? partQty({ runs: [34, len[1]] }, HANGER) : 0));
        const here = db.purchaseOrders!.filter((o) => o.status !== "draft").flatMap((o) => o.lines.filter((l) => l.catalogItemId === GUTTER.id).map((l) => (o.status === "cancelled" ? Number(l.receivedQty) : Math.max(Number(l.qty), Number(l.receivedQty))))).reduce((a, x) => a + x, 0);
        if (!r) continue;
        expect(Number(r.ordered), at).toBe(here);
        const missing = Math.max(0, want - Number(r.own) - here);
        expect(Number(r.order) + Number(r.dropped), at).toBeCloseTo(missing, 3);
        if (!r.decision?.skipQty && !r.skipped) expect(Number(r.dropped), at).toBe(0);
        // what is made is what is missing, once; made again — nothing changes
        const made = make(db);
        expect(made.purchaseOrders!.filter((o) => o.status === "draft").flatMap((o) => o.lines.filter((l) => l.catalogItemId === GUTTER.id)).reduce((a, l) => a + Number(l.qty), 0), at).toBe(Math.ceil(Number(r.order)));
        expect(plan(made), at).toMatchObject({ change: [], make: [] });
      }
    }
  });
});

describe("unit:jobNeedChanges — signed before the choice, chosen after (#5314)", () => {
  const all = (db: DB) => rows(db).map((r) => [r.item.name, r.variant?.value, r.need, r.two]);
  const W: Draw = { runs: [34, 22] };
  const wait = (tbd: (string | undefined)[], over: Partial<Draw> = {}): Draw => ({ ...W, ...over, tbd });
  const six: Draw = { ...W, sizes: ["6", "6"] }, halfSix: Draw = { ...W, sizes: ["5", "6"] };
  const brown: Draw = { ...W, colors: ["brown", "brown"] }, halfBrown: Draw = { ...W, colors: ["white", "brown"] };
  const CASES: [string, Draw, Draw][] = [
    ["the colour of every wall: the working one", wait(["color", "color"]), W],
    ["the colour of every wall: another", wait(["color", "color"]), brown],
    ["the colour of one wall: another", wait([undefined, "color"]), halfBrown],
    ["the colour of one wall: as the other's", wait([undefined, "color"]), W],
    ["the size of every wall: another", wait(["size", "size"]), six],
    ["the size of every wall: the working one", wait(["size", "size"]), W],
    ["the size of one wall: another", wait([undefined, "size"]), halfSix],
    ["the size of one wall: as the other's", wait([undefined, "size"]), W],
    ["the size and the colour of one wall", wait([undefined, "size color"]), { ...halfSix, colors: ["white", "brown"] }],
    ["the colour of one, the size of the other", wait(["color", "size"]), { ...halfSix, colors: ["brown", "white"] }],
    ["the downspout's size and colour", { ...W, dsTbd: "size color" }, { ...W, dsSize: "3x4" }],
    ["everything", { ...wait(["profile size color", "profile size color"]), dsTbd: "kind size color" }, { ...six, dsSize: "3x4" }],
  ];
  const signedOpen = (open: Draw, now: Draw, over: Parameters<typeof company>[1] = {}) => company(open, { drawn: now, lines: written(open), ...over });
  it("the quantities are those of an estimate that had the choice from the start, and nothing is asked", () => {
    for (const [name, open, now] of CASES) {
      const from = company(now, { lines: written(now) });
      expect(all(signedOpen(open, now)), name).toEqual(all(from));
      expect(rows(signedOpen(open, now)).some((r) => r.two), name).toBe(false);
      // the snapshot is not on the phone: the same
      expect(all(signedOpen(open, now, { revisions: [] })), `${name}, no snapshot`).toEqual(all(from));
    }
  });
  it("…and changed since: longer, a wall more, a wall erased — as if it had been chosen from the start", () => {
    for (const [name, open, now] of CASES) for (const [what, f] of [
      ["longer", (d: Draw): Draw => ({ ...d, runs: [34, 32] })],
      ["more", (d: Draw): Draw => ({ ...d, runs: [34, 22, 10], ds: 2 })],
      ["erased", (d: Draw): Draw => ({ ...d, runs: [34] })],
    ] as const) expect(all(signedOpen(open, f(now))), `${name}, ${what}`).toEqual(all(company(now, { lines: written(now), drawn: f(now) })));
  });
  it("a part taken out by hand, an extra not taken, a quantity typed: as in the estimate chosen from the start", () => {
    const of = (l: Line, part: string) => String(l.source?.key).includes(`part=${part}`);
    const edits: [string, (ls: Line[]) => Line[]][] = [
      ["no hangers", (ls) => ls.filter((l) => !of(l, "hanger"))],
      ["the caps are an extra not taken", (ls) => ls.map((l) => (of(l, "end_cap") ? { ...l, optional: true } : l))],
      ["40 hangers", (ls) => ls.map((l) => (of(l, "hanger") ? { ...l, quantity: "40" } : l))],
    ];
    for (const [name, open, now] of CASES.slice(0, 2)) for (const [what, f] of edits)
      expect(all(signedOpen(open, now, { lines: f(written(open)) })), `${name}: ${what}`).toEqual(all(company(now, { lines: f(written(now)) })));
  });
  it("still open: nothing of that wall is in the need, whatever is drawn; the estimate itself is never changed", () => {
    for (const [name, open] of CASES) {
      const db = signedOpen(open, open), before = JSON.stringify(db.estimates);
      expect(rows(db).some((r) => /TBD|~/.test(JSON.stringify([r.key, r.variant]))), name).toBe(false);
      expect(JSON.stringify(db.estimates), name).toBe(before);
    }
  });
});
