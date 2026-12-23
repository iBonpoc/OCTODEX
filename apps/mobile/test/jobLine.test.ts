import { describe, expect, it } from "vitest";
import { jobLineOf, unsignedWithoutJob } from "@/features/job/jobLine";
import { applyRefund } from "@/features/payments/refund";
import type { DB } from "@/data/types";

// #3124 В1 (spec 74 §16): the line of one job from today's data — order, the current step, money for the office only
const base = (over: Partial<DB> = {}) =>
  ({
    jobs: [{ id: "j1", propertyId: "p1", title: "Bathroom", status: "in_progress", amountCents: 342_000, estimateId: "e1", customerId: "c1" }],
    cancelledJobs: [],
    estimates: [{ id: "e1", customerId: "c1", propertyId: "p1", title: "Bathroom", totalCents: 342_000, status: "approved", sentAt: "2026-11-01T10:00:00Z", approvedAt: "2026-11-02T10:00:00Z" }],
    invoices: [
      { id: "i1", customerId: "c1", jobId: "j1", kind: "deposit", totalCents: 34_200, paidCents: 34_200, dueDate: "2026-11-03", sentAt: "2026-11-02T12:00:00Z" },
      { id: "i2", customerId: "c1", jobId: "j1", kind: "final", totalCents: 307_800, paidCents: 0, dueDate: "2026-11-20", sentAt: "2026-11-15T12:00:00Z" },
    ],
    payments: [{ id: "pay1", invoiceId: "i1", customerId: "c1", amountCents: 34_200, method: "card", at: "2026-11-03T09:00:00Z" }],
    visits: [
      { id: "v1", jobId: "j1", techId: "u2", start: "2026-11-10T16:00:00Z", durationMin: 120, step: "done", scope: [], checklist: [], photos: [], amountDueCents: 0, closed: true },
      { id: "v2", jobId: "j1", techId: "u2", start: "2026-11-25T16:00:00Z", durationMin: 120, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 307_800 },
    ],
    expenses: [{ id: "x1", jobId: "j1", vendor: "Home Depot", category: "materials", amountCents: 12_345, at: "2026-11-09T18:00:00Z", memberId: "u1" }],
    purchaseOrders: [],
    ...over,
  }) as unknown as DB;

describe("jobLine (#3124 В1)", () => {
  it("#3131 В3а: «Доп. работы» — шаг пути: одобренные закрыты и стоят по дате согласия; черновик — открыт; мастеру без суммы", () => {
    const d = base({ changeOrders: [
      { id: "co1", jobId: "j1", seq: 1, lines: [], amountCents: 45_000, taxCents: 0, status: "approved", approvedAt: "2026-11-12T10:00:00Z" },
      { id: "co2", jobId: "j1", lines: [], amountCents: 9_000, taxCents: 0, status: "draft" },
      { id: "co3", jobId: "other", lines: [], amountCents: 1, taxCents: 0, status: "approved" },
    ] } as Partial<DB>);
    const line = jobLineOf(d, "j1", true);
    const co = line.steps.filter((s) => s.kind === "changeOrder");
    expect(co.map((s) => s.id)).toEqual(["changeOrder:co2", "changeOrder:co1"]);
    expect(co.find((s) => s.id === "changeOrder:co1")).toMatchObject({ state: "done", cents: 45_000 });
    // the draft has no time yet: it stands first, open — the client has not said yes
    expect(line.current?.id).toBe("changeOrder:co2");
    expect(jobLineOf(d, "j1", false).steps.find((s) => s.kind === "changeOrder")?.cents).toBeUndefined();
  });
  it("steps oldest first: estimate → deposit → payment → expense → visit → final → next visit", () => {
    const line = jobLineOf(base(), "j1", true);
    expect(line.steps.map((s) => s.kind)).toEqual(["estimate", "deposit", "payment", "expense", "visit", "final", "visit"]);
  });

  it("the current step is the first one not closed (the unpaid final); later open steps wait", () => {
    const line = jobLineOf(base(), "j1", true);
    expect(line.current?.id).toBe("invoice:i2");
    expect(line.steps.filter((s) => s.state === "current")).toHaveLength(1);
    expect(line.steps.find((s) => s.id === "visit:v2")?.state).toBe("todo");
    expect(line.steps.find((s) => s.id === "estimate:e1")?.state).toBe("done");
  });

  it("an order not received runs beside the path: never the current step (design review: «Заказ · Сейчас» under «Начать выезд»)", () => {
    const line = jobLineOf(base({ purchaseOrders: [{ id: "po1", jobId: "j1", status: "sent", createdAt: "2026-11-01T09:00:00Z", sentAt: "2026-11-01T09:00:00Z" }] as DB["purchaseOrders"] }), "j1", true);
    expect(line.steps.find((s) => s.id === "order:po1")?.state).toBe("todo");
    expect(line.current?.id).toBe("invoice:i2");
  });

  it("an estimate not signed yet is the current step", () => {
    const line = jobLineOf(base({ estimates: [{ id: "e1", customerId: "c1", propertyId: "p1", title: "B", totalCents: 342_000, status: "sent", sentAt: "2026-11-01T10:00:00Z" }] as DB["estimates"] }), "j1", true);
    expect(line.current?.kind).toBe("estimate");
  });

  it("#5130 money for the office: a refund is taken off once — $342 came, $42 went back → paid $300; the steps add up to it", () => {
    // the app's own path: the payment, then a refund of it (the cloud's rows have the same shape — amountCents is net)
    const d = base();
    const done = applyRefund({ payments: d.payments as DB["payments"], invoices: d.invoices as DB["invoices"] }, "pay1", 4_200, { mode: "demo", appRole: "director" });
    if (!done.ok) throw new Error(done.error);
    expect(done.payments.find((x) => x.id === "pay1")).toMatchObject({ amountCents: 30_000, refundedCents: 4_200 });
    const line = jobLineOf({ ...d, payments: done.payments, invoices: done.invoices }, "j1", true);
    expect(line.money).toEqual({ totalCents: 342_000, paidCents: 30_000, dueCents: 312_000 }); // the final $3,078 + the $42 owed again
    // what came and what went back: the line reads $342 − $42, not $300 − $42
    expect([line.steps.find((s) => s.kind === "payment")?.cents, line.steps.find((s) => s.kind === "refund")?.cents]).toEqual([34_200, 4_200]);
  });

  it("the tech sees the same steps without any sum and no money block", () => {
    const line = jobLineOf(base(), "j1", false);
    expect(line.money).toBeUndefined();
    expect(line.steps.every((s) => s.cents === undefined)).toBe(true);
    expect(line.steps).toHaveLength(7);
  });

  it("a void invoice is not a step and does not count as due", () => {
    const d = base();
    d.invoices[1] = { ...d.invoices[1], status: "void" };
    const line = jobLineOf(d, "j1", true);
    expect(line.steps.some((s) => s.id === "invoice:i2")).toBe(false);
    expect(line.money?.dueCents).toBe(0);
  });

  it("a cancelled job: every step closed, no current step", () => {
    const d = base();
    d.jobs[0] = { ...d.jobs[0], cancelledAt: "2026-11-12T00:00:00Z" };
    const line = jobLineOf(d, "j1", true);
    expect(line.cancelled).toBe(true);
    expect(line.current).toBeUndefined();
    expect(line.steps.every((s) => s.state === "done")).toBe(true);
  });

  it("every step opens its document; an expense — its own screen (#2009), for who sees the money", () => {
    const line = jobLineOf(base(), "j1", true);
    expect(line.steps.find((s) => s.kind === "expense")?.href).toBe("/expense/x1?jobId=j1");
    expect(jobLineOf(base(), "j1", false).steps.find((s) => s.kind === "expense")?.href).toBeUndefined();
    expect(line.steps.find((s) => s.kind === "payment")?.href).toBe("/receipt/pay1");
    expect(line.steps.find((s) => s.kind === "final")?.href).toBe("/invoice/i2");
  });
});

describe("unsignedWithoutJob (#3124 В1: «Ждёт подписи» in «Идут»)", () => {
  const est = (id: string, status: string) => ({ id, status });
  it("an estimate not signed and not used by a job is waiting; signed, declined or already a job's — not", () => {
    const list = [est("a", "draft"), est("b", "sent"), est("c", "awaiting_countersign"), est("d", "approved"), est("e", "declined"), est("f", "sent")];
    expect(unsignedWithoutJob(list, [{ estimateId: "f" }, { estimateId: undefined }]).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });
});
