/** unit:salesForeignScreens — #4986 PR-3: another person's deal of a salesman (moneyHidden, #5004) on the screens: «—», never $0; in no
 *  total; no send / sign / deposit / invoice step; no «Требует действия» card to remind or sign it; a job's card keeps no sum. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { DB } from "../src/data/types";
import { cashOr, foreignEstimate, foreignJob, foreignLead, jobSumText, noticeCents, noticeForeign, NO_MONEY } from "../src/features/foreignDeal";
import { estimateListAmount } from "../src/features/estimateDoc";
import { estimateMain, jobMain } from "../src/features/card/mainAction";
import { buildAttention } from "../src/features/attention";
import { figureItems, periodNumbers } from "../src/features/metrics";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const DAY = 86_400_000;
function foreignDb(): { db: DB; eId: string; jId: string } {
  const db = makeSeed();
  const e = db.estimates.find((x) => x.status === "sent")!;
  const j = db.jobs[0]!;
  db.estimates = db.estimates.map((x) => (x.id === e.id ? { ...x, moneyHidden: true } : x));
  db.jobs = db.jobs.map((x) => (x.id === j.id ? { ...x, moneyHidden: true } : x));
  return { db, eId: e.id, jId: j.id };
}

describe("unit:salesForeignScreens — #4986 PR-3", () => {
  it("the rule: the estimate, the job (itself or by its estimate), a notice about them; «—» for a sum", () => {
    const { db, eId, jId } = foreignDb();
    expect(foreignEstimate(db, eId)).toBe(true);
    expect(foreignJob(db, jId)).toBe(true);
    const other = db.jobs.find((x) => x.id !== jId)!;
    expect(foreignJob(db, other.id)).toBe(false);
    expect(foreignJob({ ...db, jobs: db.jobs.map((x) => (x.id === other.id ? { ...x, estimateId: eId } : x)) }, other.id)).toBe(true);
    expect(noticeForeign(db, { estimateId: eId })).toBe(true);
    expect(noticeForeign(db, {})).toBe(false);
    expect(cashOr(true, 0, money)).toBe(NO_MONEY);
    expect(cashOr(false, 12345, money)).toBe("$123.45");
  });
  it("no total counts it (lists, metrics, reports — estimateListAmount)", () => {
    const { db, eId } = foreignDb();
    const e = { ...db.estimates.find((x) => x.id === eId)!, totalCents: 99900, doc: undefined, approval: undefined };
    expect(estimateListAmount(e).cents).toBe(0);
    expect(estimateListAmount({ ...e, moneyHidden: false }).cents).toBe(99900);
  });
  it("the estimate's main step: none to send, remind, sign or collect — only «open the job» once planned", () => {
    const base = { role: "sales" as const, canSend: true, canCountersign: true, foreign: true };
    expect(estimateMain({ ...base, status: "draft" })).toBeNull();
    expect(estimateMain({ ...base, status: "sent" })).toBeNull();
    expect(estimateMain({ ...base, status: "awaiting_countersign" })).toBeNull();
    expect(estimateMain({ ...base, status: "approved", depositCents: 5000, depositPaid: false })).toBeNull();
    expect(estimateMain({ ...base, status: "approved", jobScheduled: true })).toEqual({ key: "open_job" });
    expect(estimateMain({ ...base, status: "sent", foreign: false })).toMatchObject({ key: "remind" });
  });
  it("the job's main step: no collect or invoice", () => {
    expect(jobMain({ status: "done", role: "sales", payableCents: 5000, unbilled: true, foreign: true })).toBeNull();
    expect(jobMain({ status: "done", role: "sales", payableCents: 5000, unbilled: true })).toMatchObject({ key: "collect" });
  });
  it("«Требует действия»: no card to remind / sign / collect another person's estimate; a job's card has no sum", () => {
    const { db, eId, jId } = foreignDb();
    const sent = { ...db, estimates: db.estimates.map((x) => (x.id === eId ? { ...x, sentAt: new Date(Date.now() - 20 * DAY).toISOString(), depositCents: 0, validUntil: undefined } : x)) };
    const mine = buildAttention({ ...sent, estimates: sent.estimates.map((x) => (x.id === eId ? { ...x, moneyHidden: false } : x)) }, "sales", Date.now());
    expect(mine.some((x) => x.refId === eId)).toBe(true); // the same estimate of his own — the card is there
    expect(buildAttention(sent, "sales", Date.now()).some((x) => x.refId === eId)).toBe(false);
    const done = { ...db, jobs: db.jobs.map((x) => (x.id === jId ? { ...x, status: "done" as const, amountCents: 50000 } : x)), invoices: db.invoices.filter((i) => i.jobId !== jId) };
    const its = buildAttention(done, "director", Date.now() + 30 * DAY).filter((x) => x.refId === jId);
    expect(its.length).toBeGreaterThan(0);
    for (const it of its) expect(it.amountCents).toBeUndefined();
  });
  it("#4994: another salesman's lead (no budget field): his own — assigned to him, or to no one and made by him; the office — never", () => {
    expect(foreignLead({ assigneeId: "me" }, "me", "sales")).toBe(false);
    expect(foreignLead({ createdBy: "me" }, "me", "sales")).toBe(false);
    expect(foreignLead({ assigneeId: "m2", createdBy: "me" }, "me", "sales")).toBe(true);
    expect(foreignLead({ createdBy: "m2" }, "me", "sales")).toBe(true);
    expect(foreignLead({}, "me", "sales")).toBe(true);
    for (const r of ["director", "dispatcher", "tech"] as const) expect(foreignLead({ assigneeId: "m2" }, "me", r)).toBe(false);
  });
  it("the figures of the period (Today, figures/*): another person's estimate counts in no number, sum or share (review of #5019)", () => {
    const db = makeSeed();
    const now = new Date().toISOString();
    const own = { ...db.estimates[0]!, id: "e-own", status: "approved" as const, sentAt: now, approvedAt: now, moneyHidden: undefined };
    const theirs = { ...own, id: "e-theirs", moneyHidden: true, totalCents: 0, approval: undefined };
    const base = { ...db, estimates: [own] };
    const both = { ...db, estimates: [own, theirs] };
    expect(periodNumbers(both, "month")).toEqual(periodNumbers(base, "month"));
    expect(figureItems(both, "signed", "month").estimates.map((e) => e.id)).toEqual(["e-own"]);
    expect(figureItems(both, "sent", "month").estimates.map((e) => e.id)).toEqual(["e-own"]);
  });
  it("«Требует действия»: another person's estimate with an unpaid deposit — no deposit line", () => {
    const { db, eId } = foreignDb();
    const sent = { ...db, estimates: db.estimates.map((x) => (x.id === eId ? { ...x, sentAt: new Date(Date.now() - 3 * DAY).toISOString(), depositCents: 50000, depositPaidAt: undefined, validUntil: undefined } : x)) };
    expect(buildAttention(sent, "sales", Date.now()).some((x) => x.refId === eId || x.id === `dep-${eId}`)).toBe(false);
    const mine = { ...sent, estimates: sent.estimates.map((x) => (x.id === eId ? { ...x, moneyHidden: false } : x)) };
    expect(buildAttention(mine, "sales", Date.now()).some((x) => x.id === `dep-${eId}`)).toBe(true);
  });
  it("a notice's card sum: hidden on another person's deal, shown on his own (notices.tsx; review of #5019)", () => {
    const { db, eId, jId } = foreignDb();
    expect(noticeCents(db, { estimateId: eId }, 120000)).toBeUndefined();
    expect(noticeCents(db, { jobId: jId }, 120000)).toBeUndefined();
    const own = db.estimates.find((x) => !x.moneyHidden)!;
    expect(noticeCents(db, { estimateId: own.id }, 120000)).toBe(120000);
    expect(noticeCents(db, { estimateId: own.id }, 0)).toBeUndefined();
  });
  it("job/schedule: another person's job — «—», never $0.00; his own — its sum", () => {
    const { db, jId } = foreignDb();
    expect(jobSumText(db, { id: jId, amountCents: 0 }, money)).toBe(NO_MONEY);
    const own = db.jobs.find((x) => x.id !== jId && !x.estimateId)!;
    expect(jobSumText(db, { id: own.id, amountCents: 42000 }, money)).toBe("$420.00");
  });
});
