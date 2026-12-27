/**
 * #3027 (founder 26.11: «если замер уже есть, то смета уже должна быть автоматически сделана… одна смета будет на весь объём работы»;
 * #3047 А, #3048 А, решение #3054; spec 70): which estimate a measurement's lines go to (its own, the lead's open draft, its sent one, a
 * new one), when the step runs by itself, the measurement's own section «Gutters» next to a person's own lines («Ремонт розетки»), and
 * that a later edit of the drawing changes only its own lines.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { autoEstimate, detachDoc, estimateTarget, leadToAsk, makeEstimate, newEstimateId, ofMeasurement, otherEstimates, sectionIdOf, type MakeResult } from "../src/modules/gutters/estimateLink";
import { linesFromParts, type ModuleLine } from "../src/modules/gutters/estimate";
import { laborRows, materialRows, missingItems, sampleJob } from "../src/modules/gutters/prices";
import type { MeasurementRow } from "../src/modules/gutters/canvas/model";
import { newDoc } from "../src/features/estimateDoc";
import { markUndo } from "../src/data/undo";

const C = "11111111-1111-4111-8111-111111111111";
const name = (p: PartQty) => `${p.attrs.part ?? p.attrs.work ?? p.key}`;
let n = 0;
const uid = () => `x${++n}`;
const parts = computeGutterParts(sampleJob({})).parts;
const fewer = parts.map((p) => (p.section === "gutter" ? { ...p, qty: "10" } : p));
const list = (): CatalogItem[] =>
  missingItems(C, [...materialRows({}), ...laborRows()], [], name).map((it) => ({ ...it, placeholder: false, priceCents: 1234, ...(it.kind === "material" ? { costCents: 1234, vendorTaxBps: 0, markupBps: 0 } : {}) }));
const M: MeasurementRow = { id: "m1", label: null, status: "draft", propertyId: null, leadId: "l1" };
const outlet = { id: "own-outlet", name: "Ремонт розетки", group: "service" as const, quantity: "1", unit: "ea", unitPriceCents: 9500 };
const docOf = (lines: unknown[]): EstimateDoc => ({ ...newDoc(), options: [{ id: "o1", name: "Option", lines: lines as EstimateDoc["options"][number]["lines"] }] });
const est = (id: string, status: Estimate["status"], lines: unknown[], x: Partial<Estimate> = {}): Estimate =>
  ({ id, customerId: "c1", propertyId: "p1", leadId: "l1", title: "Outlet repair", totalCents: 0, status, doc: docOf(lines), ...x }) as Estimate;
const mine = () => linesFromParts(parts, list(), name, uid, "r1", "m1");

describe("which estimate (spec 70 §4.2)", () => {
  it("С1–С3: its own first; else the lead's open draft; else its sent one; else a new one; a signed or a declined one never", () => {
    expect(estimateTarget({ estimates: [est("own", "sent", mine()), est("d", "draft", [outlet])] }, M)).toMatchObject({ kind: "own", estimate: { id: "own" } });
    expect(estimateTarget({ estimates: [est("s", "sent", [outlet], { number: "EST-0009" }), est("d", "draft", [outlet], { number: "EST-0006" })] }, M)).toMatchObject({ kind: "join", estimate: { id: "d" } });
    expect(estimateTarget({ estimates: [est("s", "sent", [outlet])] }, M)).toMatchObject({ kind: "join", estimate: { id: "s" } });
    expect(estimateTarget({ estimates: [est("a", "approved", [outlet]), est("w", "awaiting_countersign", [outlet]), est("x", "declined", [outlet])] }, M)).toEqual({ kind: "new" });
    // another lead's / another address's — not this job
    expect(estimateTarget({ estimates: [est("o", "draft", [outlet], { leadId: "l2", propertyId: "p9" })] }, M)).toEqual({ kind: "new" });
  });
  it("the client's address counts as the lead does", () => {
    expect(estimateTarget({ estimates: [est("d", "draft", [outlet], { leadId: undefined })] }, { ...M, leadId: null, propertyId: "p1" })).toMatchObject({ kind: "join", estimate: { id: "d" } });
  });

  /** #5509 (the founder 26.12): «делается второй замер, делается отдельная смета сразу. Да. Не вместе» */
  const M2: MeasurementRow = { ...M, id: "m2" };
  const kindOf = (e: Estimate[], m = M2) => estimateTarget({ estimates: e }, m);
  it("#5509 a second measurement: an open estimate with another one's lines is never joined — a draft or a sent one, any option; a new one", () => {
    expect(kindOf([est("d", "draft", mine())])).toEqual({ kind: "new" });
    expect(kindOf([est("s", "sent", [outlet, ...mine()])])).toEqual({ kind: "new" });
    expect(kindOf([est("a", "approved", mine())])).toEqual({ kind: "new" });
    const two = est("o", "draft", [outlet]);
    two.doc!.options.push({ id: "o2", name: "B", lines: mine() as EstimateDoc["options"][number]["lines"] });
    expect(kindOf([two])).toEqual({ kind: "new" });
    // the client's address, no lead in the measurement — the same
    expect(kindOf([est("d", "draft", mine())], { ...M2, leadId: null, propertyId: "p1" })).toEqual({ kind: "new" });
  });
  it("#5509 …an estimate begun by hand beside it is free — it goes there, a draft before a sent one", () => {
    expect(kindOf([est("g", "draft", mine(), { number: "EST-0009" }), est("h", "sent", [outlet], { number: "EST-0002" })])).toMatchObject({ kind: "join", estimate: { id: "h" } });
    expect(kindOf([est("g", "draft", mine()), est("h", "sent", [outlet]), est("k", "draft", [outlet])])).toMatchObject({ kind: "join", estimate: { id: "k" } });
  });
  it("#5509 the one removal that counts another measurement is its line too; an estimate that holds both already stays their own", () => {
    const removal = (ids: string[]) => ({ ...outlet, id: "rm", source: { module: "gutters", measurementId: ids[0], key: "ea|work=removal", removal: Object.fromEntries(ids.map((i) => [i, { s: 1 }])) } });
    expect(kindOf([est("r", "draft", [removal(["m1"])])])).toEqual({ kind: "new" });
    expect(kindOf([est("r", "draft", [removal(["m1", "m2"])])])).toMatchObject({ kind: "own", estimate: { id: "r" } });
    expect(kindOf([est("r", "draft", [removal(["m1", "m2"])])], M)).toMatchObject({ kind: "own", estimate: { id: "r" } });
  });
  it("#5509 a deleted measurement: its lines left in the draft (the mark is off) still hold the estimate; a section with no line does not", () => {
    const left = est("d", "draft", mine().map((l) => ({ ...l, sectionId: sectionIdOf("m1") })));
    left.doc!.options[0]!.sections = [{ id: sectionIdOf("m1"), title: "Gutters", kind: "module", module: "gutters" }];
    const doc = detachDoc(left.doc!, "m1");
    expect(doc.options[0]!.lines.some((l) => ofMeasurement(l, "m1"))).toBe(false);
    expect(kindOf([{ ...left, doc }])).toEqual({ kind: "new" });
    const emptied = { ...left, doc: { ...doc, options: [{ ...doc.options[0]!, lines: [outlet] as EstimateDoc["options"][number]["lines"] }] } };
    expect(kindOf([emptied])).toMatchObject({ kind: "join", estimate: { id: "d" } });
  });
  it("#5509 the card says «уже есть смета» of one with no measurement only; a lead with no client is asked about for a new one", () => {
    expect(otherEstimates({ estimates: [est("d", "draft", mine())] }, M2)).toEqual([]);
    expect(otherEstimates({ estimates: [est("d", "draft", [outlet])] }, M2).map((e) => e.id)).toEqual(["d"]);
    const leads = [{ ...makeSeed().leads[0]!, id: "l1", customerId: undefined }];
    expect(leadToAsk({ estimates: [est("d", "draft", mine())], leads }, M2)).toBe("l1");
    expect(leadToAsk({ estimates: [est("d", "draft", [outlet])], leads }, M2)).toBeNull();
  });
});

describe("when the step runs by itself (spec 70 §4.1 А)", () => {
  it("a new estimate, joining an open one (a sent one too, #3048), its own draft the drawing changed after — yes", () => {
    expect(autoEstimate({ estimates: [] }, M, true)).toBe(true);
    expect(autoEstimate({ estimates: [est("s", "sent", [outlet])] }, M, true)).toBe(true);
    expect(autoEstimate({ estimates: [est("own", "draft", mine())] }, M, true)).toBe(true);
  });
  it("С4: its own SENT or signed one — never by itself (the card asks: «Отправить изменения», «Доп. смета»); nothing drawn, no client, nothing changed — no", () => {
    expect(autoEstimate({ estimates: [est("own", "sent", mine())] }, M, true)).toBe(false);
    expect(autoEstimate({ estimates: [est("own", "approved", mine())] }, M, true)).toBe(false);
    expect(autoEstimate({ estimates: [] }, M, false)).toBe(false);
    expect(autoEstimate({ estimates: [] }, { ...M, leadId: null }, true)).toBe(false);
    expect(autoEstimate({ estimates: [est("own", "draft", mine())] }, { ...M, status: "ready" }, true)).toBe(false);
    expect(autoEstimate({ estimates: [] }, null, true)).toBe(false);
  });
});

describe("makeEstimate — into the job's one estimate, its own section", () => {
  const harness = (db: DB) => {
    const saved: { id: string; customerId: string; propertyId: string; doc: EstimateDoc; title: string; leadId?: string }[] = [];
    const targets: string[] = [];
    const s = {
      db,
      moduleOp: (_m: string, c: { apply: (d: DB) => DB }) => ((s.db = c.apply(s.db)), markUndo(() => true)),
      undoTogether: (us: readonly unknown[]) => markUndo(() => ([...us].reverse().forEach((u) => typeof u === "function" && (u as () => unknown)()), true)),
      leadEstimateTarget: (leadId: string) => (targets.push(leadId), { customerId: "c-new", propertyId: "p-new", undo: markUndo(() => true) }),
      saveEstimate: (e: (typeof saved)[number]) => {
        saved.push(e);
        const was = s.db.estimates.find((x) => x.id === e.id);
        s.db = { ...s.db, estimates: [...s.db.estimates.filter((x) => x.id !== e.id), { ...(was ?? { totalCents: 0, status: "draft" }), ...e } as Estimate] };
        return markUndo(() => true);
      },
    };
    return { s, saved, targets };
  };
  const on = (d: DB): DB => ({
    ...d,
    company: { ...d.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
    leads: d.leads.some((l) => l.id === "l1") ? d.leads : [...d.leads, { ...d.leads[0]!, id: "l1" }],
  });
  const SECTION = "Gutters · по замеру 11/26";
  const input = (m: MeasurementRow, p = parts) => ({ m, elements: [], parts: p, catalog: list(), name, fallbackTitle: "Gutters", now: () => "2026-11-26T12:00:00Z", section: SECTION });
  const ok = (r: MakeResult) => {
    if (!r.ok) throw new Error(`not made: ${r.reason}`);
    return r;
  };
  const base = () => on(withGutterData(makeSeed(), putMeasurement(M)));

  it("С2, С3: the lead's sent estimate with «Ремонт розетки»: the measurement goes INTO it — one estimate, its section «Gutters» first, the outlet stays, its client and title stay", () => {
    const h = harness({ ...base(), estimates: [...base().estimates, est("e6", "sent", [outlet], { number: "EST-0006", customerId: "c-lead", propertyId: "p-lead" })] });
    const r = ok(makeEstimate(h.s, input(M)));
    expect(r).toMatchObject({ estimateId: "e6", updated: false, joined: true });
    expect(h.targets).toEqual([]); // no second client made from the lead
    const saved = h.saved[0]!;
    expect(saved).toMatchObject({ id: "e6", customerId: "c-lead", propertyId: "p-lead", title: "Outlet repair" });
    const o = saved.doc.options[0]!;
    expect(o.sections?.[0]).toEqual({ id: sectionIdOf("m1"), title: SECTION, kind: "module", module: "gutters", keys: expect.any(Array), rules: expect.any(String) }); // #536: the parts the module wrote
    const gl = o.lines.filter((l) => ofMeasurement(l, "m1"));
    expect(gl.length).toBeGreaterThan(0);
    expect(gl.every((l) => l.sectionId === sectionIdOf("m1"))).toBe(true);
    expect(o.lines.find((l) => l.id === "own-outlet")).toEqual(outlet); // a person's own line — as it was, no section put on it
    expect(h.s.db.estimates.filter((e) => e.leadId === "l1" || e.id === "e6")).toHaveLength(1);
  });
  it("#5509: two measurements of one lead — two estimates, each with its own lines only; an update of either leaves the other as it is", () => {
    const M2 = { ...M, id: "m2" };
    const h = harness(withGutterData(base(), putMeasurement(M2)));
    const a = ok(makeEstimate(h.s, input(M)));
    const b = ok(makeEstimate(h.s, input(M2, fewer)));
    expect(b).toMatchObject({ updated: false });
    expect(b.joined).toBeUndefined();
    expect(b.estimateId).not.toBe(a.estimateId);
    const doc = (id: string) => h.s.db.estimates.find((e) => e.id === id)!.doc!;
    const of = (id: string) => new Set(doc(id).options.flatMap((o) => o.lines.map((l) => (l as ModuleLine).source?.measurementId)));
    expect([...of(a.estimateId)]).toEqual(["m1"]);
    expect([...of(b.estimateId)]).toEqual(["m2"]);
    // told apart without a number too (the server gives it later)
    const titleOf = (id: string) => h.s.db.estimates.find((e) => e.id === id)!.title;
    expect(titleOf(b.estimateId)).toBe(`${titleOf(a.estimateId)} (2)`);
    const kept = doc(b.estimateId);
    expect(ok(makeEstimate(h.s, input(M, fewer)))).toMatchObject({ estimateId: a.estimateId, updated: true });
    expect(doc(b.estimateId)).toBe(kept);
    const twice = titleOf(b.estimateId);
    ok(makeEstimate(h.s, input(M2, parts)));
    expect(titleOf(b.estimateId)).toBe(twice);
    // with the address — the mark stands before it (a phone's row cuts the end)
    const j = harness(["m2", "m3"].reduce((d, id) => withGutterData(d, putMeasurement({ ...M, id })), base()));
    const titled = [M, M2, { ...M, id: "m3" }].map((m) => ok(makeEstimate(j.s, { ...input(m), title: "Gutters — 12 Oak St" })).estimateId);
    expect(titled.map((id) => j.s.db.estimates.find((e) => e.id === id)!.title)).toEqual(["Gutters — 12 Oak St", "Gutters (2) — 12 Oak St", "Gutters (3) — 12 Oak St"]);
  });
  describe("#5509: a new estimate never goes over one that is there (review: the id was free by the lines, not by the id)", () => {
    const M2: MeasurementRow = { ...M, id: "m2" };
    const linesOf = (d: DB, id: string) => d.estimates.find((e) => e.id === id)!.doc!.options[0]!.lines;
    const swap = (d: DB, id: string, f: (l: EstimateDoc["options"][number]["lines"]) => unknown[], x: Partial<Estimate> = {}): DB => ({ ...d, estimates: d.estimates.map((e) => (e.id === id ? { ...e, ...x, doc: { ...e.doc!, options: e.doc!.options.map((o) => ({ ...o, lines: f(o.lines) as typeof o.lines })) } } : e)) });
    const x0 = () => { const h = harness(withGutterData(base(), putMeasurement(M2))); return { h, id: ok(makeEstimate(h.s, input(M))).estimateId }; };
    const m2lines = () => linesFromParts(parts, list(), name, uid, "r2", "m2");
    for (const status of ["draft", "sent"] as const)
      it(`path 1: m1's lines deleted from the estimate of both (${status}) — m1 gets another one, m2's and the hand lines stay`, () => {
        const { h, id } = x0();
        h.s.db = swap(h.s.db, id, () => [outlet, ...m2lines()], { status });
        const was = h.s.db.estimates.find((e) => e.id === id);
        const r = ok(makeEstimate(h.s, input(M)));
        expect(r.estimateId).not.toBe(id);
        expect(h.s.db.estimates.find((e) => e.id === id)).toBe(was);
        // a second phone with the same data makes the same one
        const other = harness({ ...h.s.db, estimates: h.s.db.estimates.filter((e) => e.id !== r.estimateId) });
        expect(ok(makeEstimate(other.s, input(M))).estimateId).toBe(r.estimateId);
      });
    it("path 2: m1's lines deleted, m2 joined what was left, «Готово» at m1 — m2's estimate stays whole", () => {
      const { h, id } = x0();
      h.s.db = swap(h.s.db, id, () => [outlet]);
      expect(ok(makeEstimate(h.s, input(M2)))).toMatchObject({ estimateId: id, joined: true });
      const was = linesOf(h.s.db, id);
      expect(ok(makeEstimate(h.s, input(M))).estimateId).not.toBe(id);
      expect(linesOf(h.s.db, id)).toBe(was);
    });
  });
  describe("#5511: a measurement knows its house — it never goes into an estimate of another one", () => {
    const e = (over: object) => ({ ...base().estimates[0]!, id: "A", number: "EST-1", status: "draft", leadId: "l1", propertyId: "pA", doc: { options: [{ id: "o", name: "O", lines: [outlet] }] }, ...over }) as unknown as Estimate;
    const to = (m: object, ...es: Estimate[]) => { const r = estimateTarget({ estimates: es }, { id: "m9", leadId: "l1", propertyId: null, ...m }); return r.kind === "new" ? "new" : `${r.kind} ${r.estimate.id}`; };
    it.each(["draft", "sent"])("the lead's %s estimate at A, his measurement at B — a new one; at A or with no address said — that one", (status) => {
      expect(to({ propertyId: "pB" }, e({ status }))).toBe("new");
      expect(to({ propertyId: "pA" }, e({ status }))).toBe("join A");
      expect(to({}, e({ status }))).toBe("join A");
    });
    it("two leads at one address: the other lead's estimate is never joined, whatever its number; one without a lead is", () => {
      const other = e({ id: "L2", number: "EST-9", leadId: "l2" });
      expect(to({ propertyId: "pA" }, other)).toBe("new");
      expect(to({ propertyId: "pA" }, e({}), other)).toBe("join A");
      expect(to({ propertyId: "pA" }, e({ id: "N", leadId: undefined }), other)).toBe("join N");
      // a measurement with no lead of its own: the address's, as before
      expect(to({ leadId: null, propertyId: "pA" }, other)).toBe("join L2");
    });
    it("two begun by hand, one at each house — each measurement takes its own", () => {
      const both = [e({}), e({ id: "B", number: "EST-2", propertyId: "pB" })];
      expect([to({ propertyId: "pA" }, ...both), to({ propertyId: "pB" }, ...both)]).toEqual(["join A", "join B"]);
    });
  });
  describe("#5509: a measurement made from the address gives its new estimate to the one lead in work there", () => {
    const at = "2026-12-26T10:00:00.000Z";
    const world = (o: { lead?: object; others?: object[]; m?: Partial<MeasurementRow>; role?: "tech" } = {}) => {
      const d = base(), p = d.properties[0]!;
      const l = { ...d.leads[0]!, serviceCategoryId: undefined, status: "replied" as const, propertyId: p.id, customerId: p.customerId, receivedAt: "2026-12-20T10:00:00.000Z" };
      const m: MeasurementRow = { ...M, id: "a1", leadId: null, propertyId: p.id, updatedAt: at, ...o.m };
      const h = harness(withGutterData({ ...d, estimates: [], leads: [{ ...l, id: "l9", ...o.lead }, ...(o.others ?? []).map((q, i) => ({ ...l, id: `q${i}`, ...q }))] } as DB, putMeasurement(m)));
      ok(makeEstimate(h.s, { ...input(m), ...(o.role ? { who: { role: o.role, me: "u1" } } : {}) }));
      return h.saved[0]!.leadId;
    };
    it("the only one in work — its; a closed one beside it does not matter", () => {
      expect(world()).toBe("l9");
      expect(world({ others: [{ status: "won" }, { status: "lost" }] })).toBe("l9");
    });
    it("a tech has only his leads on the phone — «the only one» there says nothing", () => {
      expect(world({ role: "tech" })).toBeUndefined();
    });
    it("two in work, a closed one, a lead that came later, another address or client — nobody's", () => {
      expect(world({ others: [{}] })).toBeUndefined();
      expect(world({ lead: { status: "lost" } })).toBeUndefined();
      expect(world({ lead: { receivedAt: "2026-12-27T10:00:00.000Z" } })).toBeUndefined();
      expect(world({ lead: { propertyId: "elsewhere" } })).toBeUndefined();
      expect(world({ lead: { customerId: "another" } })).toBeUndefined();
    });
  });
  it("С1: no estimate yet: a new one, its section «Gutters»", () => {
    const h = harness(base());
    const r = ok(makeEstimate(h.s, input(M)));
    expect(r.joined).toBeUndefined();
    expect(h.targets).toEqual(["l1"]);
    const o = h.saved[0]!.doc.options[0]!;
    expect(o.sections?.map((x) => x.id)).toEqual([sectionIdOf("m1")]);
    expect(o.lines.every((l) => l.sectionId === sectionIdOf("m1"))).toBe(true);
  });
  it("С5: the drawing changed after a person added «Ремонт розетки»: only the measurement's lines change, the outlet and the section stay, no second section", () => {
    const h = harness(base());
    const first = ok(makeEstimate(h.s, input(M)));
    const e = h.s.db.estimates.find((x) => x.id === first.estimateId)!;
    const o0 = e.doc!.options[0]!;
    h.s.db = { ...h.s.db, estimates: h.s.db.estimates.map((x) => (x.id === e.id ? { ...x, doc: { ...e.doc!, options: [{ ...o0, lines: [...o0.lines, outlet] }] } } : x)) };
    h.s.db = withGutterData(h.s.db, putMeasurement({ ...M, status: "draft" }));
    expect(autoEstimate(h.s.db, { ...M, status: "draft" }, true)).toBe(true); // a draft of its own: by itself
    const r = ok(makeEstimate(h.s, input(M, fewer)));
    expect(r).toMatchObject({ estimateId: first.estimateId, updated: true });
    const o = h.saved[1]!.doc.options[0]!;
    expect(o.lines.find((l) => l.id === "own-outlet")).toEqual(outlet);
    expect(o.sections?.filter((x) => x.id === sectionIdOf("m1"))).toHaveLength(1);
    const gutter = o.lines.find((l) => ofMeasurement(l, "m1") && (l as ModuleLine).source?.section === "gutter");
    expect(gutter?.quantity).toBe("10");
    expect(o.lines.filter((l) => ofMeasurement(l, "m1")).every((l) => l.sectionId === sectionIdOf("m1"))).toBe(true);
  });
  it("С6: a sent estimate saved as its new version (every section and line a new id, reIdDoc): the next update finds the measurement's section by its lines — no second section", () => {
    const h = harness(base());
    const first = ok(makeEstimate(h.s, input(M)));
    const e = h.s.db.estimates.find((x) => x.id === first.estimateId)!;
    const o0 = e.doc!.options[0]!;
    const re = { ...o0, sections: o0.sections!.map((x) => ({ ...x, id: "s-new" })), lines: o0.lines.map((l) => (l.sectionId ? { ...l, sectionId: "s-new" } : l)) };
    h.s.db = { ...h.s.db, estimates: h.s.db.estimates.map((x) => (x.id === e.id ? { ...x, doc: { ...e.doc!, options: [re] } } : x)) };
    h.s.db = withGutterData(h.s.db, putMeasurement({ ...M, status: "draft" }));
    ok(makeEstimate(h.s, input(M, fewer)));
    const o = h.saved[1]!.doc.options[0]!;
    expect(o.sections?.map((x) => x.id)).toEqual(["s-new"]);
    expect(o.lines.filter((l) => ofMeasurement(l, "m1")).every((l) => l.sectionId === "s-new")).toBe(true);
  });
  it("С7: a second «Готово» changes nothing more: still one estimate (no second one for the job)", () => {
    const h = harness(base());
    ok(makeEstimate(h.s, input(M)));
    ok(makeEstimate(h.s, input(M)));
    expect(new Set(h.saved.map((x) => x.id)).size).toBe(1);
  });
  it("С8 (review K1 №2, spec 70 §5): two phones press «Готово» offline on the same lead — the same estimate id, so the server keeps one estimate", () => {
    const a = harness(base());
    const b = harness(base());
    const ra = ok(makeEstimate(a.s, input(M)));
    const rb = ok(makeEstimate(b.s, input(M)));
    expect(ra.estimateId).toBe(rb.estimateId);
    expect(ra.estimateId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // another measurement — another estimate; this one declined → the next new one is another id (not the declined one again)
    expect(newEstimateId(base(), "m2")).not.toBe(ra.estimateId);
    const declined = { ...a.s.db, estimates: a.s.db.estimates.map((e) => (e.id === ra.estimateId ? { ...e, status: "declined" as const } : e)) };
    expect(newEstimateId(declined, "m1")).not.toBe(ra.estimateId);
  });
  it("С9 (review K1 №1): a tech changes no estimate he may not (the office's draft, any sent one) — nothing written, not even «ready»", () => {
    for (const e of [est("d", "draft", [outlet], { createdBy: "office-1" }), est("s", "sent", [outlet], { createdBy: "tech-1" })]) {
      const h = harness({ ...base(), estimates: [...base().estimates, e] });
      const before = h.s.db;
      const r = makeEstimate(h.s, { ...input(M), who: { role: "tech", me: "tech-1" } });
      expect(r).toEqual({ ok: false, reason: "notHere" });
      expect(h.saved).toEqual([]);
      expect(h.s.db).toBe(before);
    }
    // his own draft — yes, as the server allows (app.can_edit_estimate)
    const h = harness({ ...base(), estimates: [...base().estimates, est("d", "draft", [outlet], { createdBy: "tech-1" })] });
    expect(ok(makeEstimate(h.s, { ...input(M), who: { role: "tech", me: "tech-1" } })).estimateId).toBe("d");
    // the office — any open one
    const o = harness({ ...base(), estimates: [...base().estimates, est("s", "sent", [outlet], { createdBy: "tech-1" })] });
    expect(ok(makeEstimate(o.s, { ...input(M), who: { role: "dispatcher", me: "office-1" } })).estimateId).toBe("s");
  });
  it("without a section title (the old call): no section, as before", () => {
    const h = harness(base());
    const { section: _s, ...old } = input(M);
    ok(makeEstimate(h.s, old));
    expect(h.saved[0]!.doc.options[0]!.sections ?? []).toEqual([]);
  });
});
