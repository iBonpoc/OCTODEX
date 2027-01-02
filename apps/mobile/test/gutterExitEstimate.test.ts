/**
 * #4472 (#4461, founder 16.12: «после замера непонятно, как сделать смету»): any way out of the canvas («Готово», «‹», the Android «назад»)
 * makes or updates the estimate as «Готово» did — a draft silently, its own estimate that went to the client never (its step stands); one address of the
 * estimate (its editor while it may be changed); the lead's step «Сделать смету» / «Обновить смету» given through `leadStep`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));

import type { DB, Estimate, EstimateDoc } from "../src/data/types";
import { makeSeed } from "../src/data/seed";
import { markUndo } from "../src/data/undo";
import { newDoc } from "../src/features/estimateDoc";
import { putElement, putMeasurement, withGutterData } from "../src/modules/gutters/data";
import { gutterLeadStep, ofMeasurement } from "../src/modules/gutters/estimateLink";
import { toElements, type MeasurementRow } from "../src/modules/gutters/canvas/model";
import { estimateHref, exitStep } from "../src/modules/gutters/view/exitStep";
import { estimateFromDrawing, type EstimateStore } from "../src/modules/gutters/view/estimateInput";
import { SEQ_GOLDEN } from "./gutterSeqGoldenInputs";

const M: MeasurementRow = { id: "m1", label: null, status: "draft", propertyId: null, leadId: "l1" };
const rows = toElements(SEQ_GOLDEN.ref!(), "m1");
const own = (status: Estimate["status"]): Estimate =>
  ({ id: "e1", customerId: "c1", propertyId: "p1", leadId: "l1", title: "T", totalCents: 0, status, doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines: [{ id: "a", name: "x", quantity: "1", unit: "ea", unitPriceCents: 1, group: "material", source: { module: "gutters", measurementId: "m1", key: "k" } }] }] } as unknown as EstimateDoc }) as Estimate;
const on = (d: DB): DB => ({
  ...d,
  company: { ...d.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } },
  leads: d.leads.some((l) => l.id === "l1") ? d.leads : [...d.leads, { ...d.leads[0]!, id: "l1" }],
});
const drawn = (m: MeasurementRow = M, estimates: Estimate[] = []): DB => {
  let d = withGutterData(on(makeSeed()), putMeasurement(m));
  for (const e of rows) d = withGutterData(d, putElement(e));
  return { ...d, estimates };
};

describe("unit:gutterExitEstimate — what leaving the canvas does (#4472)", () => {
  const x = { drawn: true, money: true };
  it("С1: no estimate yet, or its own draft the drawing changed after → silently (as «Готово»)", () => {
    expect(exitStep({ estimates: [] }, M, x)).toBe("silent");
    expect(exitStep({ estimates: [own("draft")] }, M, x)).toBe("silent");
  });
  it("С2: its OWN estimate went to the client (sent) — never changed on the way out (S5g); the LEAD's sent one without this drawing — joined by itself (#3048 А)", () => {
    expect(exitStep({ estimates: [own("sent")] }, M, x)).toBe("none");
    const leadSent = { ...own("sent"), id: "e9", doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines: [] }] } } as unknown as Estimate;
    expect(exitStep({ estimates: [leadSent] }, M, x)).toBe("silent");
  });
  it("С3: nothing to do — signed, in step with the drawing, a draft drawing with nobody, nothing drawn, a tech", () => {
    expect(exitStep({ estimates: [own("approved")] }, M, x)).toBe("none");
    expect(exitStep({ estimates: [own("draft")] }, { ...M, status: "ready" }, x)).toBe("none");
    expect(exitStep({ estimates: [] }, { ...M, leadId: null }, x)).toBe("none");
    expect(exitStep({ estimates: [] }, M, { drawn: false, money: true })).toBe("none");
    expect(exitStep({ estimates: [] }, M, { drawn: true, money: false })).toBe("none");
    expect(exitStep({ estimates: [] }, null, x)).toBe("none");
  });
  it("С4: «автосмета на выходе» — the drawing's estimate is made from the stored drawing alone (no card), its lines are the measurement's", () => {
    const store = {
      db: drawn(),
      companyName: "Acme",
      role: "director" as const,
      moduleOp: (_m: string, c: { apply: (d: DB) => DB }) => ((store.db = c.apply(store.db)), markUndo(() => true)),
      leadEstimateTarget: () => ({ customerId: "c-new", propertyId: "p-new", undo: markUndo(() => true) }),
      saveEstimate: ({ drawing, ...e }: { id: string; customerId: string; propertyId: string; title: string; doc: EstimateDoc; leadId?: string; drawing?: object }) => {
        expect(drawing).toEqual({ module: "gutters", id: "m1" }); // #5505: nobody typed in the estimate — a refused one asks nobody, and marks this drawing
        store.db = { ...store.db, estimates: [...store.db.estimates.filter((y) => y.id !== e.id), { totalCents: 0, status: "draft", ...e } as Estimate] };
        return markUndo(() => true);
      },
    };
    const r = estimateFromDrawing(store as unknown as EstimateStore, M, rows);
    expect(r.ok).toBe(true);
    const e = store.db.estimates.find((y) => r.ok && y.id === r.estimateId)!;
    expect(e.doc!.options[0]!.lines.filter((l) => ofMeasurement(l, "m1")).length).toBeGreaterThan(0);
    // the second way out with nothing changed: the drawing is ready, in step — nothing more to do
    const m = { ...M, status: "ready" as const };
    expect(exitStep(store.db, m, x)).toBe("none");
  });
  it("С5: one address — the editor while it may be changed (a sent one: a new version), else the card", () => {
    const db = { estimates: [own("draft"), { ...own("approved"), id: "e2" }, { ...own("sent"), id: "e3" }] };
    expect(estimateHref(db, "e1")).toBe("/estimate/e1"); // a draft: its own screen is the editor (#5571)
    expect(estimateHref(db, "e3")).toBe("/estimate/new?id=e3");
    expect(estimateHref(db, "e2")).toBe("/estimate/e2"); // signed by both: read only
    expect(estimateHref({ estimates: [] }, "gone")).toBe("/estimate/new?id=gone");
  });
  it("С6: the lead's step from its drawing — «Сделать смету», «Обновить смету»; none when in step, signed or nothing drawn", () => {
    const v = "/module/gutters/view";
    const d = drawn();
    const data = d.moduleData?.gutters;
    expect(gutterLeadStep(v, { id: "l1" }, d, data)).toEqual({ kind: "make", labelKey: "mod.gutters.est.make", icon: "estimate", href: `${v}?m=m1&estimate=1`, reasonKey: "mod.gutters.est.whyMake" });
    expect(gutterLeadStep(v, { id: "l1" }, { ...d, estimates: [own("sent")] }, data)).toMatchObject({ kind: "update", labelKey: "mod.gutters.est.update", icon: "refresh", reasonKey: "mod.gutters.est.staleKeeps" }); // #4493: says why; #5381: and that the person's changes stay
    const ready = drawn({ ...M, status: "ready" }, [own("draft")]);
    expect(gutterLeadStep(v, { id: "l1" }, ready, ready.moduleData?.gutters)).toBeNull();
    expect(gutterLeadStep(v, { id: "l1" }, { ...d, estimates: [own("approved")] }, data)).toBeNull();
    expect(gutterLeadStep(v, { id: "l9" }, d, data)).toBeNull();
  });

  describe("С7 (#5509): the measurement made from the client's card gives the lead's step only when it is surely this lead's", () => {
    const v = "/module/gutters/view";
    const AT = "2026-12-26T10:00:00.000Z";
    const addr: MeasurementRow = { ...M, leadId: null, propertyId: "p1", updatedAt: AT };
    const world = (o: { m?: Partial<MeasurementRow>; estimates?: Estimate[]; lead?: object; others?: object[] } = {}) => {
      const d = drawn({ ...addr, ...o.m }, o.estimates ?? []);
      const base = { ...d.leads[0]!, serviceCategoryId: undefined, propertyId: "p1", receivedAt: "2026-12-20T10:00:00.000Z", status: "new" as const };
      return { ...d, leads: [{ ...base, id: "l1", ...o.lead }, ...(o.others ?? []).map((x, i) => ({ ...base, id: `x${i}`, ...x }))] } as DB;
    };
    const step = (d: DB) => gutterLeadStep(v, { id: "l1" }, d, d.moduleData?.gutters);
    const ofAddr = (more: Partial<Estimate>) => ({ ...own("draft"), leadId: undefined, ...more }) as Estimate;
    it("measured after the lead came, the one lead of the address — «Сделать смету»; its estimate behind the drawing — «Обновить смету»", () => {
      expect(step(world())).toMatchObject({ kind: "make", href: `${v}?m=m1&estimate=1` });
      expect(step(world({ estimates: [ofAddr({})] }))).toMatchObject({ kind: "update" });
      expect(step(world({ estimates: [own("draft")] }))).toMatchObject({ kind: "update" }); // this lead's
    });
    it("an old lead of the address, closed, does not take the step away — nor does its estimate give it", () => {
      expect(step(world({ others: [{ status: "lost" }, { status: "won" }] }))).toMatchObject({ kind: "make" });
      expect(step(world({ others: [{ status: "won" }], estimates: [{ ...own("draft"), leadId: "x0" } as Estimate] }))).toBeNull();
      expect(step(world({ others: [{ status: "lost" }], estimates: [{ ...own("declined"), leadId: "x0" } as Estimate] }))).toBeNull();
    });
    it("no step over an open estimate of another lead the lines would join", () => {
      const theirs = { ...own("sent"), id: "e7", leadId: "x0", doc: { ...newDoc(), options: [{ id: "o1", name: "O", lines: [] }] } } as unknown as Estimate;
      expect(step(world({ others: [{ status: "lost" }], estimates: [theirs] }))).toBeNull();
    });
    it("two leads in work at the address, this lead closed, a measurement older than the lead, a signed estimate, a roofing lead — no step", () => {
      expect(step(world({ others: [{ status: "booked" }] }))).toBeNull();
      expect(step(world({ lead: { status: "lost" } }))).toBeNull();
      expect(step(world({ lead: { receivedAt: "2026-12-27T10:00:00.000Z" } }))).toBeNull();
      expect(step(world({ estimates: [ofAddr({ status: "approved" })] }))).toBeNull();
      const d = world({ lead: { serviceCategoryId: "cat-roof" } });
      expect(step({ ...d, serviceCategories: [{ id: "cat-roof", seedKey: "roofing" }] as unknown as DB["serviceCategories"] })).toBeNull();
    });
    it("every measurement of the lead is asked: an older one without an estimate is not silent behind a newer one that needs nothing", () => {
      const d = world({ m: { leadId: "l1", propertyId: null }, estimates: [own("draft")] });
      const m2: MeasurementRow = { ...M, id: "m2", updatedAt: "2026-12-01T10:00:00.000Z" };
      const run = { ...d.moduleData!.gutters as { elements: object[] } }.elements[0]!;
      const two = withGutterData({ ...d, estimates: [] }, (g) => ({ ...g, measurements: [...g.measurements, m2], elements: [...g.elements, { ...run, id: "r2", measurementId: "m2" } as never] }));
      expect(step(two)).toMatchObject({ href: `${v}?m=m1&estimate=1` }); // the newest first
      const signed = { ...two, estimates: [own("approved")] };
      expect(step(signed)).toMatchObject({ kind: "make", href: `${v}?m=m2&estimate=1` });
    });
    it("a measurement at another address of the same client gives this lead no step", () => {
      expect(step(world({ m: { propertyId: "p2" }, lead: { customerId: "c1" } }))).toBeNull();
    });
    it("the lead's own step is never hidden by a newer measurement of the address that needs none", () => {
      const d = world({ m: { id: "m1", leadId: "l1", propertyId: null, updatedAt: "2026-12-21T10:00:00.000Z" } });
      const both = withGutterData(d, putMeasurement({ ...addr, id: "m2" }));
      expect(step(both)).toMatchObject({ kind: "make", href: `${v}?m=m1&estimate=1` });
    });
  });
});
