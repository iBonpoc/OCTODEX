/** unit:changeOrderJobTotal — #4918 PR Б: «Из чего сумма работы» around one change order, one model for its PDF (the client's
 *  words) and its card (the office's words); money to the cent through the engine (rule 8). */
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "web" }, Linking: {}, Share: {} }));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { changeOrderJobTotal, creditDueKey, payWayText } from "../src/features/changeOrder/jobTotal";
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
    expect(v.rows[1]).toMatchObject({ name: "Это изменение №1", label: "Это изменение №1 · CO-0001" });
    // the card: no number under «this one» — the header says it
    expect(v.rows[1]!.number).toBeUndefined();
    expect(v.rows[2]!.name).toBe("Новая цена");
    expect(v.pay).toEqual({ paidCents: 0, creditCents: 0, leftCents: job.amountCents, creditDueCents: 0, earlierCredit: false, next: false, back: { returnedCents: 0, sentCents: 0, outCents: 0, inCents: 0, openCents: 0, next: false } });
    expect(v.pending).toBe(false);
  });
  it("a draft after it: the approved one before it, then this one; «если согласуют» to the office, «если согласуете» to the client", () => {
    const { db, job, draft } = world();
    const office = changeOrderJobTotal(db, draft, ru, "office")!;
    expect(office.rows.map((r) => [r.kind, r.cents])).toEqual([["base", job.amountCents - 18000], ["co", 18000], ["this", 9000], ["total", job.amountCents + 9000]]);
    expect(office.rows[1]).toMatchObject({ id: "co-demo-1", name: "Изменение заказа №1", number: "CO-0001" });
    expect(office.rows[3]!.name).toBe("Новая цена, если согласуют");
    expect(changeOrderJobTotal(db, draft, ru)!.rows[3]!.name).toBe("Новая цена, если согласуете");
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
    expect(payWayText(credit, ru, "CN-0002", "office")).toBe("Разница учитывается вычетом из счетов или возвратом клиенту (CN-0002)");
    expect(payWayText(credit, ru, "CN-0002")).toBe("Разница учитывается вычетом из счетов или возвратом вам (CN-0002)");
    expect(payWayText({ kind: "final", minus: false, pending: true, number: "INV-0010" }, ru, "INV-0010", "office")).toBe("Если согласуют, разница будет учтена в финальном счёте INV-0010");
    expect(payWayText({ kind: "final", minus: true, pending: false }, en, "", "office")).toBe("How the difference is paid: taken off the final invoice");
    expect(payWayText({ kind: "finalCredit", minus: true, pending: true, number: "INV-0010" }, ru, "INV-0010", "office")).toBe("Если согласуют, разница будет учтена вычетом из финального счёта INV-0010, остальное — из других счетов или возвратом клиенту");
    expect(payWayText({ kind: "finalCredit", minus: true, pending: false }, en, "", "office")).toBe("How the difference is paid: taken off the final invoice, the rest off other invoices or refunded to the client");
  });
  const inv = (o: Partial<DB["invoices"][number]>) => ({ customerId: "c4", jobId: "j4", dueDate: "2099-12-30", paidCents: 0, ...o }) as DB["invoices"][number];
  it("paid in part: paid — money only (a credit memo applied is not money paid, #3867), the credit of another job pays too (#5093): left = the new total − paid − credit", () => {
    const { db, job, draft } = world();
    db.invoices = [inv({ id: "d", kind: "deposit", number: "INV-0001", totalCents: 50000, paidCents: 50000, creditedCents: 10000 })];
    const v = changeOrderJobTotal(db, draft, ru, "office")!;
    expect(v.pay).toEqual({ paidCents: 40000, creditCents: 10000, leftCents: job.amountCents + 9000 - 50000, creditDueCents: 0, earlierCredit: false, next: false, back: { returnedCents: 0, sentCents: 0, outCents: 0, inCents: 10000, openCents: 0, next: false } });
  });
  it("paid more than the new total (a minus after the money came): what is due to the client", () => {
    const { db, job, draft } = world();
    db.invoices = [inv({ id: "f", kind: "final", number: "INV-0010", totalCents: job.amountCents, paidCents: job.amountCents })];
    const v = changeOrderJobTotal(db, { ...draft, amountCents: -20000 }, ru, "office")!;
    expect(v.pay).toMatchObject({ paidCents: job.amountCents, creditCents: -20000, leftCents: 0, creditDueCents: 20000 });
  });
  it("#5093: «за эти доп. работы» only when earlier change orders of the job have credit notes too — else the plain words", () => {
    const pay = (earlierCredit: boolean) => ({ earlierCredit });
    expect(ru(creditDueKey({ pending: false, pay: pay(false) }, "office"))).toBe("Осталось вернуть");
    expect(ru(creditDueKey({ pending: true, pay: pay(false) }, "client"))).toBe("Останется вернуть вам, если согласуете");
    expect(ru(creditDueKey({ pending: true, pay: pay(true) }, "office"))).toBe("Клиенту за изменение, если согласуют");
    expect(ru(creditDueKey({ pending: false, pay: pay(true) }, "client"))).toBe("Вам причитается за это изменение");
  });
});
