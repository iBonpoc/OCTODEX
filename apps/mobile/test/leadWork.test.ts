/**
 * unit:leadWork — #4529: the first estimate or something drawn on a lead's measurement moves the lead «new» → «replied» at
 * once on the phone (the server does the same: app.lead_work_started, db T713–T726), and such a lead has a step — the
 * estimate — not «⚠ Нет шага».
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));

import { leadWorkNext } from "../src/data/leadWork";
import { makeSeed } from "../src/data/seed";
import type { DB, Estimate, Lead } from "../src/data/types";
import { leadDraftOf, leadTurn, needsNextStep } from "../src/features/leads";
import { buildAttention } from "../src/features/attention";
import { leadStepOf } from "../src/features/lead/leadRows";
import { registerModule } from "../src/modules/registry";
import gutters from "../src/modules/gutters/module";
import { gutterData, linkLead, putElement, putMeasurement, relink, withGutterData } from "../src/modules/gutters/data";
import type { ElementRow, MeasurementRow } from "../src/modules/gutters/canvas/model";
import { markUndo } from "../src/data/undo";

registerModule(gutters);

const NOW = Date.parse("2026-11-04T18:00:00Z");
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const base: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: iso(60), message: "", status: "new" };
function dbWith(l: Partial<Lead> = {}, extra: Partial<DB> = {}): DB {
  const d0 = makeSeed();
  return { ...d0, leads: [{ ...base, ...l }], tasks: [], estimates: [], activities: [], visits: [], ...extra };
}
const lead = (d: DB) => d.leads.find((x) => x.id === "L")!;
const ids = { statusId: "st1", at: iso(5) };

describe("leadWorkNext (the transition)", () => {
  it("new → replied, the first reply set once, one history line «new → replied» with who and how", () => {
    const d = leadWorkNext(dbWith(), "L", ids, "estimate");
    expect(lead(d)).toMatchObject({ status: "replied", firstResponseAt: ids.at });
    expect(d.activities).toEqual([{ id: "st1", subjectType: "lead", subjectId: "L", kind: "status", meta: { from: "new", to: "replied", via: "estimate" }, at: ids.at, actorId: d.me }]);
  });
  it("an earlier first reply stays", () => {
    const d = leadWorkNext(dbWith({ firstResponseAt: iso(30) }), "L", ids, "measurement");
    expect(lead(d).firstResponseAt).toBe(iso(30));
  });
  it("never before the lead came (a back-dated phone time)", () => {
    const d = leadWorkNext(dbWith(), "L", { statusId: "s", at: iso(600) }, "estimate");
    expect(lead(d).firstResponseAt).toBe(base.receivedAt);
  });
  it.each(["replied", "booked", "estimate_sent", "won", "lost", "declined"] as const)("a lead «%s» is not touched (the same object)", (status) => {
    const d0 = dbWith({ status });
    expect(leadWorkNext(d0, "L", ids, "estimate")).toBe(d0);
  });
  it("a second time writes nothing more; no lead / unknown lead — nothing", () => {
    const once = leadWorkNext(dbWith(), "L", ids, "estimate");
    expect(leadWorkNext(once, "L", { statusId: "st2", at: iso(1) }, "estimate")).toBe(once);
    const d0 = dbWith();
    expect(leadWorkNext(d0, undefined, ids, "estimate")).toBe(d0);
    expect(leadWorkNext(d0, "nope", ids, "estimate")).toBe(d0);
  });
});

describe("the estimate is the step, not «⚠ Нет шага»", () => {
  const draft = (over: Partial<Estimate> = {}) => ({ id: "E", customerId: "c1", propertyId: "p1", title: "T", status: "draft", totalCents: 0, leadId: "L", ...over }) as Estimate;
  it("a «replied» lead with nothing planned: no step (as before)", () => {
    const d = dbWith({ status: "replied" });
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("noStep");
    expect(needsNextStep(d, lead(d))).toBe(true);
  });
  it("…with a priced draft of its own: a step without a title or date — the card says «Отправить смету»", () => {
    const d = dbWith({ status: "replied" }, { estimates: [draft({ totalCents: 9900 })] });
    expect(leadTurn(d, lead(d), undefined, NOW)).toEqual({ kind: "step", status: "info" });
    expect(needsNextStep(d, lead(d))).toBe(false);
    expect(buildAttention(d, "director", NOW).some((x) => x.kind === "leadNoStep")).toBe(false);
  });
  it("…an empty draft ($0) is not a step (manager 16.12, А): «Что дальше?», «Нет шага» until it has a price", () => {
    const d = dbWith({ status: "replied" }, { estimates: [draft()] });
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("noStep");
    expect(needsNextStep(d, lead(d))).toBe(true);
    expect(leadStepOf(lead(d), leadTurn(d, lead(d), undefined, NOW), { servable: true, tech: false, draft: true, draftEmpty: true })).toBe("next");
    expect(leadStepOf(lead(d), leadTurn(d, lead(d), undefined, NOW), { servable: true, tech: false, draft: true, draftEmpty: false })).toBe("send");
  });
  it("…the newest draft counts (the one the card offers): an old priced one under a new $0 one is not a step", () => {
    const d = dbWith({ status: "replied" }, { estimates: [draft({ id: "E1", totalCents: 24000, savedAt: iso(60) }), draft({ id: "E2", savedAt: iso(5) })] });
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("noStep");
  });
  it("…a draft of another lead does not count", () => {
    const d = dbWith({ status: "replied" }, { estimates: [draft({ leadId: "other" })] });
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("noStep");
  });
  it("…with a module's step (a Gutters measurement drawn on the lead): a step", () => {
    const on = { ...makeSeed().company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Math.max(NOW, Date.now()) + 86_400_000).toISOString(), settings: {}, rowVersion: 1 } } };
    const m: MeasurementRow = { id: "m1", label: null, status: "draft", propertyId: null, leadId: "L" };
    const e: ElementRow = { id: "e1", measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [120, 0] }, attrs: { story: 1 }, confidence: "drawn" };
    const d = withGutterData(withGutterData(dbWith({ status: "replied" }, { company: on }), putMeasurement(m)), putElement(e));
    expect(leadTurn(d, lead(d), undefined, NOW)).toEqual({ kind: "step", status: "info" });
    expect(needsNextStep(d, lead(d))).toBe(false);
  });
  describe("#5509: the second measurement's own draft after the first one's estimate went out (`leadDraftOf`)", () => {
    const of = (id: string, m: string | null, over: Partial<Estimate>) => draft({ id, doc: { options: [{ id: "o", name: "O", lines: [{ id: `l${id}`, ...(m ? { source: { module: "gutters", measurementId: m, key: "k" } } : {}) }] }] } as unknown as Estimate["doc"], ...over });
    const sent = of("S", "m1", { status: "sent", sentAt: iso(600), totalCents: 5000 });
    const pick = (...es: Estimate[]) => { const r = leadDraftOf(dbWith({}, { estimates: es }), lead(dbWith())); return [r.draft?.id, r.other]; };
    it("another measurement, priced, never sent — it is the one to send, a newer empty or hand-made draft does not hide it", () => {
      expect(pick(sent, of("B", "m2", { totalCents: 700, savedAt: iso(60) }))).toEqual(["B", true]);
      expect(pick(sent, of("B", "m2", { totalCents: 700, savedAt: iso(60) }), of("H", null, { totalCents: 900, savedAt: iso(5) }))).toEqual(["B", true]);
    });
    it("a forgotten draft of nothing or of the same measurement, an empty one, nothing sent — as before; the sent one edited after goes", () => {
      expect(pick(sent, of("H", null, { totalCents: 900 }))).toEqual(["H", false]);
      expect(pick(sent, of("B", "m1", { totalCents: 900 }))).toEqual(["B", false]);
      expect(pick(sent, of("B", "m2", { totalCents: 0 }))).toEqual(["B", false]);
      // #5632: the sent one changed and not sent goes before «Remind»
      expect(pick({ ...sent, status: "draft", lastSentAt: iso(500) })).toEqual(["S", true]);
      expect(pick(of("B", "m2", { totalCents: 900 }))).toEqual(["B", false]);
    });
  });
  it("a sent estimate still waits (remind), a client who wrote still comes first", () => {
    const sent = dbWith({ status: "estimate_sent" }, { estimates: [draft({ status: "sent", sentAt: iso(60 * 24 * 5) }), draft({ id: "E2" })] });
    expect(leadTurn(sent, lead(sent), undefined, NOW).kind).toBe("wait");
    const wrote = dbWith({ status: "replied", lastInboundAt: iso(2), lastOutboundAt: iso(30) }, { estimates: [draft({ totalCents: 9900 })] });
    expect(leadTurn(wrote, lead(wrote), undefined, NOW).kind).toBe("reply");
  });
});

describe("Gutters: drawing on a lead's measurement moves the lead (the module's mirror of t60)", () => {
  const DAY = 86_400_000;
  const on = (d: DB): DB => ({ ...d, company: { ...d.company!, modules: { gutters: { enabled: true, trialEndsAt: new Date(Date.now() + DAY).toISOString(), settings: {}, rowVersion: 1 } } } });
  const M = (m: Partial<MeasurementRow>): MeasurementRow => ({ id: "m1", label: null, status: "draft", propertyId: null, leadId: null, ...m });
  const E: ElementRow = { id: "e1", measurementId: "m1", kind: "run", geom: { a: [0, 0], b: [120, 0] }, attrs: { story: 1 }, confidence: "drawn" };
  const harness = (db: DB) => {
    const s = {
      db,
      moduleOp: (_m: string, c: { apply: (d: DB) => DB }) => {
        const before = s.db;
        s.db = c.apply(s.db);
        return markUndo(() => ((s.db = before), true));
      },
    };
    return s;
  };
  it("an empty measurement on the lead moves nothing; the first element does", async () => {
    const { makeModuleStore } = await import("../src/modules/gutters/canvas/moduleStore");
    const s = harness(on(dbWith()));
    const st = makeModuleStore(() => s as never, "m1");
    await st.save(M({ leadId: "L" }), { save: [], remove: [] });
    expect(lead(s.db).status).toBe("new");
    await st.save(M({ leadId: "L" }), { save: [E], remove: [] });
    expect(lead(s.db).status).toBe("replied");
    expect(s.db.activities.filter((a) => a.kind === "status" && a.meta?.via === "measurement")).toHaveLength(1);
  });
  it("linkLead / relink: a drawn measurement given to a new lead moves it; an empty one does not", () => {
    const drawn = harness(on(withGutterData(withGutterData(dbWith(), putMeasurement(M({}))), putElement(E))));
    linkLead(drawn as never, "m1", "L");
    expect(lead(drawn.db).status).toBe("replied");
    const empty = harness(on(withGutterData(dbWith(), putMeasurement(M({})))));
    linkLead(empty as never, "m1", "L");
    expect(lead(empty.db).status).toBe("new");
    expect(gutterData(empty.db).measurements[0]!.leadId).toBe("L");
    const moved = harness(on(withGutterData(withGutterData(dbWith(), putMeasurement(M({ leadId: "other" }))), putElement(E))));
    relink(moved as never, "m1", { leadId: "L" });
    expect(lead(moved.db).status).toBe("replied");
  });
  it("an edit of an element already there moves nothing (as the server's t60: after insert only)", async () => {
    const { makeModuleStore } = await import("../src/modules/gutters/canvas/moduleStore");
    const s = harness(on(withGutterData(withGutterData(dbWith(), putMeasurement(M({ leadId: "L" }))), putElement(E))));
    await makeModuleStore(() => s as never, "m1").save(M({ leadId: "L" }), { save: [{ ...E, attrs: { story: 2 } }], remove: [] });
    expect(lead(s.db).status).toBe("new");
    expect(s.db.activities.some((a) => a.kind === "status")).toBe(false);
  });
  it("«Вернуть» of the link takes the lead back to «new» and its history line with it", () => {
    const s = harness(on(withGutterData(withGutterData(dbWith(), putMeasurement(M({}))), putElement(E))));
    const undo = linkLead(s as never, "m1", "L");
    expect(lead(s.db).status).toBe("replied");
    expect(s.db.activities.filter((a) => a.kind === "status" && a.meta?.via === "measurement")).toHaveLength(1);
    expect(undo?.()).toBe(true);
    expect(lead(s.db).status).toBe("new");
    expect(s.db.activities.some((a) => a.kind === "status")).toBe(false);
  });
  it("unlinking never makes a lead new again", () => {
    const d = harness(on(withGutterData(withGutterData(dbWith({ status: "replied" }), putMeasurement(M({ leadId: "L" }))), putElement(E))));
    relink(d as never, "m1", null);
    expect(lead(d.db).status).toBe("replied");
  });
});
