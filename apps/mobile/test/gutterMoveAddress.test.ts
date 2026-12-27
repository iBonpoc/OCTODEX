/**
 * #5511 (founder 26.12: the general contractor gives ten addresses a month): a measurement goes to another address and its estimate never
 * parts from it in silence. М1 a draft goes along — its address, its sheet, the app's own title; М2 a typed title stays; М3 a sent one, a draft
 * that was sent before, a signed one, one with another measurement, another client's, a tech's not own — stay and are named; М4 the lead of the
 * same client stays; М5 the card says it until they agree.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
vi.mock("@/config/backend", () => ({ WEB_APP_URL: "https://example.test" }));
vi.mock("expo-print", () => ({}));
vi.mock("expo-sharing", () => ({}));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));

import type { DB, Estimate, EstimateDoc, Property } from "../src/data/types";
import { clientOfSave } from "../src/data/estimateClient";
import { makeSeed } from "../src/data/seed";
import { markUndo } from "../src/data/undo";
import { portalFromEstimate } from "../src/cloud/portal";
import { estimateHtml } from "../src/features/estimatePdf";
import { newDoc } from "../src/features/estimateDoc";
import { DEFAULT_RUN_ATTRS, toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { pageIdOf } from "../src/modules/gutters/estimateLink";
import { estimateElsewhere, moveAddress, movedSaid } from "../src/modules/gutters/moveAddress";
import { headOfEstimate, type EstimateStore } from "../src/modules/gutters/view/estimateInput";

const at = (id: string, customerId: string, address: string): Property => ({ id, customerId, address, city: "Pasadena", stories: 1 });
const A = at("pA", "gc", "1 Oak St");
const B = at("pB", "gc", "2 Elm St");
const M: MeasurementRow = { id: "m1", label: null, status: "ready", propertyId: "pA", leadId: null };
const line = (id: string, measurementId: string) => ({ id, name: id, quantity: "1", unitPriceCents: 100, group: "material", source: { module: "gutters", measurementId, at: "2026-12-01T10:00:00Z" } });
const run = toElements({ runs: [{ id: "r1", a: [0, 0], b: [240, 0], lengthIn: 240, attrs: { ...DEFAULT_RUN_ATTRS } }], downspouts: [] } as unknown as Parameters<typeof toElements>[0], "m1")[0]!;

function world(over: { est?: Partial<Estimate>; lines?: ReturnType<typeof line>[]; m?: Partial<MeasurementRow>; role?: string; more?: MeasurementRow[]; leads?: DB["leads"] } = {}) {
  const seed = makeSeed();
  const doc = { ...newDoc(), options: [{ id: "o1", name: "Option", lines: over.lines ?? [line("a", "m1")] }], pages: [{ id: pageIdOf("m1"), title: "old", svg: "<svg/>" }] } as unknown as EstimateDoc;
  const db: DB = {
    ...seed,
    company: { ...seed.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
    customers: [...seed.customers, { ...seed.customers[0]!, id: "gc", name: "General Contractor", people: undefined }],
    properties: [...seed.properties, A, B, at("pZ", "other", "9 Far St")],
    leads: over.leads ?? seed.leads,
    estimates: [{ id: "e1", number: "EST-0100", customerId: "gc", propertyId: "pA", title: "", totalCents: 100, status: "draft", doc, ...over.est } as Estimate],
    moduleData: { gutters: { measurements: [{ ...M, ...over.m }, ...(over.more ?? [])], elements: [run] } },
  };
  const s = {
    db,
    role: over.role ?? "director",
    companyName: "Test Co",
    moduleOp: (_k: string, c: { apply: (d: DB) => DB }) => { const was = s.db; s.db = c.apply(s.db); return markUndo(() => ((s.db = was), true)); },
    undoTogether: (us: readonly unknown[]) => markUndo(() => ([...us].reverse().forEach((u) => (u as () => unknown)()), true)),
    leadEstimateTarget: () => null,
    // as the store's own: without `clientFrom` the estimate keeps its address
    saveEstimate: (e: Parameters<EstimateStore["saveEstimate"]>[0]) => {
      const was = s.db;
      const prev = s.db.estimates.find((x) => x.id === e.id)!;
      const to = clientOfSave(s.db, prev, { customerId: e.customerId, propertyId: e.propertyId, ...(e.clientFrom ? { from: e.clientFrom } : {}) }, prev.status !== "draft");
      s.db = { ...s.db, estimates: s.db.estimates.map((x) => (x.id === e.id ? { ...x, title: e.title, doc: e.doc, customerId: to.customerId, propertyId: to.propertyId } : x)) };
      return markUndo(() => ((s.db = was), true));
    },
  };
  const store = s as unknown as EstimateStore;
  return { s, store, m: () => (s.db.moduleData!.gutters as { measurements: MeasurementRow[] }).measurements.find((x) => x.id === "m1")!, e: () => s.db.estimates[0]! };
}

describe("unit:moveAddress — the measurement and its estimate (#5511)", () => {
  it("М1: a draft goes along: the address, the sheet's title block, the app's title; one «Вернуть» takes all back", () => {
    const w = world();
    const title = headOfEstimate(w.store, M, [run]).title;
    expect(title).toContain("1 Oak St");
    w.s.db = { ...w.s.db, estimates: [{ ...w.e(), title: `${title} (2)` }] };
    const r = moveAddress(w.store, "m1", B);
    expect(r).toMatchObject({ moved: true });
    expect(r.left).toBeUndefined();
    expect(w.m().propertyId).toBe("pB");
    expect(w.e().propertyId).toBe("pB");
    expect(w.e().title).toContain("2 Elm St");
    expect(w.e().title).not.toContain("(2)");
    const page = JSON.stringify(w.e().doc!.pages);
    expect(page).toContain("2 Elm St");
    expect(page).not.toContain("1 Oak St");
    expect(estimateElsewhere(w.s.db, w.m())).toBeNull();
    (r.undo as unknown as () => void)();
    expect([w.m().propertyId, w.e().propertyId]).toEqual(["pA", "pA"]);
  });
  it("М1б: an address made a moment ago (this render's store does not have it) works the same", () => {
    const w = world();
    const r = moveAddress(w.store, "m1", at("pNew", "gc", "77 New St"));
    expect([r.moved, w.m().propertyId, w.e().propertyId]).toEqual([true, "pNew", "pNew"]);
    expect(JSON.stringify(w.e().doc!.pages)).toContain("77 New St");
  });
  it("М1в: what the client gets — the page, the PDF: he is the customer, the place is the house where the work is (his second address)", () => {
    const w = world();
    moveAddress(w.store, "m1", B);
    const p = portalFromEstimate(w.s.db, w.e(), "Test Co");
    expect([p.customer.name, p.property.address]).toEqual(["General Contractor", "2 Elm St"]);
    const html = estimateHtml(p, { lang: "en" });
    expect(html).toContain("General Contractor");
    expect(html).toContain("2 Elm St");
    expect(html).not.toContain("1 Oak St");
  });
  it("М2: a title a person typed stays", () => {
    const w = world({ est: { title: "Back house" } });
    moveAddress(w.store, "m1", B);
    expect(w.e().title).toBe("Back house");
  });
  it.each([
    ["sent", { est: { status: "sent" as const } }],
    ["a draft edited after it was sent", { est: { lastSentAt: "2026-12-01T10:00:00Z" } }],
    ["signed", { est: { status: "approved" as const } }],
    ["waits for the company's signature", { est: { status: "awaiting_countersign" as const } }],
    ["with another measurement too", { lines: [line("a", "m1"), line("b", "m2")], more: [{ ...M, id: "m2" }] }],
    ["a tech's, not his own", { role: "tech", est: { createdBy: "someone" } }],
  ])("М3: %s — not changed, named in the toast and on the card", (_n, over) => {
    const w = world(over);
    const before = JSON.stringify(w.e());
    const r = moveAddress(w.store, "m1", B);
    expect(w.m().propertyId).toBe("pB");
    expect(JSON.stringify(w.e())).toBe(before);
    expect(r.moved).toBe(false);
    expect(r.left?.id).toBe("e1");
    expect(movedSaid((k, p) => `${k}|${p?.n}|${p?.place}`, r, B)).toBe("mod.gutters.addr.left|EST-0100|2 Elm St");
    expect(estimateElsewhere(w.s.db, w.m())).toMatchObject({ estimate: { id: "e1" }, place: { id: "pA" } });
  });
  it("М3б: to an address of another client — the estimate keeps its client", () => {
    const w = world();
    const r = moveAddress(w.store, "m1", at("pZ", "other", "9 Far St"));
    expect([w.m().propertyId, w.e().customerId, w.e().propertyId, r.left?.id]).toEqual(["pZ", "gc", "pA", "e1"]);
  });
  it("М4: a lead of the same client stays the measurement's; of another client — the address only", () => {
    const lead = { ...makeSeed().leads[0]!, id: "lg", customerId: "gc" };
    const w = world({ m: { leadId: "lg" }, leads: [lead] });
    moveAddress(w.store, "m1", B);
    expect(w.m()).toMatchObject({ propertyId: "pB", leadId: "lg" });
    moveAddress(w.store, "m1", at("pZ", "other", "9 Far St"));
    expect(w.m()).toMatchObject({ propertyId: "pZ", leadId: null });
  });
  it("М5: the same address again — nothing to take back; the module off — nothing is written, the estimate neither", () => {
    const w = world();
    expect(moveAddress(w.store, "m1", A)).toEqual({ undo: null, moved: false });
    (w.s as { moduleOp: unknown }).moduleOp = () => null;
    expect(moveAddress(w.store, "m1", B)).toEqual({ undo: null, moved: false });
    expect(w.e().propertyId).toBe("pA");
  });
});
