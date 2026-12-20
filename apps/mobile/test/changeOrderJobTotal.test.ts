/** unit:changeOrderJobTotal — #4918 PR Б: «Из чего сумма работы» around one change order, one model for its PDF (the client's
 *  words) and its card (the office's words); money to the cent through the engine (rule 8). */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { changeOrderJobTotal, payWayText } from "../src/features/changeOrder/jobTotal";
import { makeSeed } from "../src/data/seed";
import { tFor } from "../src/i18n/translate";
import type { ChangeOrder, DB } from "../src/data/types";

const ru = tFor("ru");
const en = tFor("en");

function world() {
  const db = makeSeed();
  const job = db.jobs.find((j) => j.id === "j4")!;
  db.jobs = db.jobs.map((j) => (j.id === job.id ? { ...j, status: "scheduled" as const } : j));
  const first = db.changeOrders!.find((c) => c.id === "co-demo-1")!;
  const draft: ChangeOrder = { id: "co2", jobId: job.id, seq: 2, number: "CO-0002", lines: [], amountCents: 9000, taxCents: 0, status: "draft" };
  db.changeOrders = [first, draft];
  db.invoices = db.invoices.filter((i) => i.jobId !== job.id);
  db.creditNotes = [];
  return { db: db as DB, job, first, draft };
}

describe("unit:changeOrderJobTotal", () => {
  it("approved: the estimate, this one, the new total = the job's sum; the payments beside it (nothing approved after it)", () => {
    const { db, job, first } = world();
    const v = changeOrderJobTotal(db, first, ru)!;
    expect(v.rows.map((r) => r.kind)).toEqual(["base", "this", "total"]);
    expect(v.rows[0]!.cents + v.rows[1]!.cents).toBe(v.rows[2]!.cents);
    expect(v.rows[2]!.cents).toBe(job.amountCents);
    expect(v.rows[1]).toMatchObject({ name: "Эти доп. работы №1", number: "CO-0001", label: "Эти доп. работы №1 · CO-0001" });
    expect(v.rows[2]!.name).toBe("Новая сумма работы");
    expect(v.pay).toEqual({ paidCents: 0, leftCents: job.amountCents, creditDueCents: 0 });
    expect(v.pending).toBe(false);
  });
  it("a draft after it: the approved one before it, then this one; «если согласуют» to the office, «если согласуете» to the client", () => {
    const { db, job, draft } = world();
    const office = changeOrderJobTotal(db, draft, ru, "office")!;
    expect(office.rows.map((r) => [r.kind, r.cents])).toEqual([["base", job.amountCents - 18000], ["co", 18000], ["this", 9000], ["total", job.amountCents + 9000]]);
    expect(office.rows[1]).toMatchObject({ id: "co-demo-1", name: "Доп. работы №1", number: "CO-0001" });
    expect(office.rows[3]!.name).toBe("Новая сумма работы, если согласуют");
    expect(changeOrderJobTotal(db, draft, ru)!.rows[3]!.name).toBe("Новая сумма работы, если согласуете");
    expect(office.pending).toBe(true);
    // the same money for both readers
    expect(changeOrderJobTotal(db, draft, en, "office")!.rows.map((r) => r.cents)).toEqual(office.rows.map((r) => r.cents));
  });
  it("an older approved one: its total as of its approval, no payments of today beside it", () => {
    const { db, first, draft } = world();
    db.changeOrders = [first, { ...draft, status: "approved", approvedAt: "2026-12-10T00:00:00Z", approvalMethod: "manual" }];
    expect(changeOrderJobTotal(db, first, ru)!.pay).toBeUndefined();
  });
  it("declined: none", () => {
    const { db, draft } = world();
    expect(changeOrderJobTotal(db, { ...draft, status: "declined" }, ru)).toBeNull();
  });
  it("how the difference is paid: the office reads «credit to the client», the client «в вашу пользу»; waiting — «если согласуют»", () => {
    const credit = { kind: "credit" as const, minus: true, pending: false, number: "CN-0002" };
    expect(payWayText(credit, ru, "CN-0002", "office")).toBe("Как оплачивается разница: кредитом клиенту (CN-0002)");
    expect(payWayText(credit, ru, "CN-0002")).toBe("Как оплачивается разница: кредитом в вашу пользу (CN-0002)");
    expect(payWayText({ kind: "final", minus: false, pending: true, number: "INV-0010" }, ru, "INV-0010", "office")).toBe("Если согласуют, разница оплачивается: в финальном счёте INV-0010");
    expect(payWayText({ kind: "final", minus: true, pending: false }, en, "", "office")).toBe("How the difference is paid: taken off the final invoice");
  });
});
