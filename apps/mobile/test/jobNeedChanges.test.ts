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
import { planJobOrders, type JobOrderPlan } from "../src/features/jobOrderPlan";
import { honestNotes } from "../src/features/purchaseOrders";
import { fromElements } from "../src/modules/gutters/canvas/model";
import { linesFromParts } from "../src/modules/gutters/estimate";
import { toMeasurement } from "../src/modules/gutters/geometry";
import { matchKey, missingItems, partName } from "../src/modules/gutters/prices";
import { gutterPurchaseLines } from "../src/modules/gutters/purchase";
import { readRules, rulesOfVersion } from "../src/modules/gutters/settings";
import { tFor } from "../src/i18n/translate";

const en = tFor("en");
/** runs one after another round outside corners, a downspout on the first */
type Draw = { runs: number[]; color?: string; colors?: string[]; ds?: number };
const elementsOf = ({ runs, colors, ds = 1 }: Draw, id = "m1") => {
  let x = 0, y = 0;
  const rs = runs.map((ft, i) => {
    const a = [x, y];
    if (i % 2) y += ft * 12; else x += ft * 12;
    return { id: `${id}r${i}`, measurementId: id, kind: "run", geom: { a, b: [x, y] }, attrs: { story: 1, finish: "painted", color: colors?.[i] ?? "white" } };
  });
  return [...rs, ...Array.from({ length: ds }, (_, i) => ({ id: `${id}d${i}`, measurementId: id, kind: "downspout", geom: { runId: `${id}r0`, atIn: 24 + i * 60 }, attrs: { shape: "rect", size: "2x3", dsStyle: "plain", material: "aluminum", finish: "painted", color: "white", bottom: { kind: "none" } } }))] as never[];
};
const partsOf = (d: Draw, id = "m1") => computeGutterParts(toMeasurement(fromElements(elementsOf(d, id)), { method: readRules(undefined).corner }), rulesOfVersion(undefined, undefined)).parts;
const billed = (d: Draw) => partsOf(d).filter((p) => p.kind !== "labor" && p.use !== "purchase");
const START: Draw = { runs: [34, 22] };
const catalog: CatalogItem[] = missingItems("co", [START, { runs: [34, 22, 10], ds: 2, colors: ["white", "brown", "white"] }].flatMap(billed).filter((p, i, a) => a.findIndex((q) => matchKey(q) === matchKey(p)) === i).map((part) => ({ key: matchKey(part), part })), [], (p) => partName(en, p))
  .map((c) => ({ ...c, priceCents: 100, supplierId: "s1" }));
const itemOfPart = (part: string) => catalog.find((c) => c.attributes?.part === part)!;
const GUTTER = itemOfPart("gutter"), HANGER = itemOfPart("hanger"), CAP = itemOfPart("end_cap");

let n = 0;
type Line = ReturnType<typeof linesFromParts>[number];
const lineOf = (d: Draw, id = "m1") => linesFromParts(partsOf(d, id), catalog, (p) => partName(en, p), () => `l${n++}`, "rev", id, "t", undefined);
function company(signed: Draw = START, over: { drawn?: Draw; lines?: Line[]; elements?: never[]; addonIds?: string[] } = {}): DB {
  const db = makeSeed();
  const lines = over.lines ?? lineOf(signed);
  return {
    ...db, catalog, purchaseOrders: [], jobMaterials: [], changeOrders: [],
    company: { ...db.company!, modules: { ...db.company!.modules, gutters: { ...db.company!.modules?.gutters, settings: {} } } },
    estimates: [{ ...(db.estimates[0] as Estimate), id: "eM", status: "approved", doc: { settings: {} as never, options: [{ id: "o", name: "O", lines }] }, approval: { optionId: "o", addonIds: over.addonIds ?? [] } } as unknown as Estimate],
    jobs: [{ ...(db.jobs[0] as Job), id: "jM", estimateId: "eM" }],
    moduleData: { ...db.moduleData, gutters: { elements: over.elements ?? elementsOf(over.drawn ?? signed) } },
  } as DB;
}
const drawn = (db: DB, d: Draw): DB => ({ ...db, moduleData: { ...db.moduleData, gutters: { elements: elementsOf(d) } } }) as DB;
const mod = (db: DB) => gutterPurchaseLines(db.jobs[0]!, db, db.moduleData?.gutters);
const rows = (db: DB) => jobMaterialRows(db, "jM", mod(db));
const row = (db: DB, it: CatalogItem = GUTTER, color?: string) => rows(db).find((r) => r.item.id === it.id && (!color || r.variant?.value === color));
const need = (db: DB, it: CatalogItem = GUTTER, color?: string) => Number(row(db, it, color)?.need ?? 0);
const partQty = (d: Draw, it: CatalogItem) => lineOf(d).filter((l) => l.catalogItemId === it.id).reduce((a, l) => a + Number(l.quantity), 0);
const cl = (it: CatalogItem, quantity: string, over: Partial<ChangeOrderLine> = {}): ChangeOrderLine => ({ id: `c${n++}`, name: it.name, quantity, unitPriceCents: 193, taxable: true, item: { id: it.id, unit: it.unit }, ...over });
const co = (lines: ChangeOrderLine[], status: ChangeOrder["status"] = "approved", over: Partial<ChangeOrder> = {}): ChangeOrder => ({ id: `co${n++}`, jobId: "jM", lines, amountCents: 1, taxCents: 0, status, ...over });
const agreed = (db: DB, ...cos: ChangeOrder[]): DB => ({ ...db, changeOrders: [...(db.changeOrders ?? []), ...cos] });
const O = { withCosts: false, newId: () => `new-${n++}` };
const plan = (db: DB) => planJobOrders(db, "jM", mod(db), O);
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
const own = (db: DB, q: string) => put(db, decide(db, "jM", mod(db), what(db), { ownQty: q }));
const pick = (db: DB, by: "order" | "measured", it: CatalogItem = GUTTER) => put(db, answerNeed(db, "jM", mod(db), what(db, it), by));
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

describe("unit:jobNeedChanges — what the supplier reads", () => {
  const note = (db: DB) => orderLines(make(db)).at(-1)!.note!;
  it("the walk: all of it — the runs; 40 of our own — «Coil 5″ K-Style», no runs", () => {
    expect(note(company())).toContain("runs 34′ · 22′");
    const n18 = note(own(company(), "40"));
    expect(n18).toMatch(/^Coil /);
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
    expect(words("18")).toMatch(/^Coil /);
    expect(words(String(BASE + 4))).toContain("runs");
    expect(honestNotes(db, "jM", mod(db), o.lines)).toBe(o.lines);
  });
});

describe("unit:jobNeedChanges — any chain of them", () => {
  it("the need is what is agreed or what is drawn, never less than the smaller, never both on top of each other; the orders make it up once", () => {
    let seed = 5318;
    const rnd = (m: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * m); };
    for (let run = 0; run < 40; run++) {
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
