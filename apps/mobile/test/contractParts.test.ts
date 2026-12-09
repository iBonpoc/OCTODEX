/** unit:contractParts — #3131 В3б (spec 82 §5, spec 75 §5): the contract as «Основная работа» + «Доп. работы №N», adding up to the job's sum. */
import { describe, expect, it } from "vitest";
import { contractParts, hasChangeOrderParts, invoiceChanges, needsResend, showsContractParts } from "../src/features/changeOrder/contractParts";
import type { DB } from "../src/data/types";

const db = (cos: unknown[], amountCents = 165_000) =>
  ({
    jobs: [{ id: "j", estimateId: "e", amountCents }],
    estimates: [{ id: "e", number: "EST-0099" }],
    changeOrders: cos,
  }) as unknown as Pick<DB, "jobs" | "estimates" | "changeOrders">;
const co = (id: string, over: Record<string, unknown>) => ({ id, jobId: "j", lines: [], taxCents: 0, status: "approved", ...over });

describe("unit:contractParts", () => {
  it("ДАНО смета $1,200 и одобренные доп. работы №1 $450. ТОГДА «Основная работа · EST-0099 $1,200» + «Доп. работы №1 $450» = $1,650 (как спека 75 §5)", () => {
    const parts = contractParts(db([co("c1", { seq: 1, number: "CO-0001", amountCents: 45_000, approvalMethod: "manual" })]), "j");
    expect(parts).toEqual([
      { kind: "base", estimateNumber: "EST-0099", cents: 120_000 },
      { kind: "co", id: "c1", seq: 1, number: "CO-0001", method: "manual", approvedAt: undefined, cents: 45_000 },
    ]);
    expect(parts.reduce((s, p) => s + p.cents, 0)).toBe(165_000);
  });
  it("черновик, отправленные и отказ — не части договора; чужая работа — тоже", () => {
    const parts = contractParts(
      db([co("d", { status: "draft", amountCents: 1 }), co("s", { status: "sent", amountCents: 1 }), co("x", { status: "declined", amountCents: 1 }), { ...co("o", { amountCents: 9 }), jobId: "other" }], 120_000),
      "j",
    );
    expect(parts).toEqual([{ kind: "base", estimateNumber: "EST-0099", cents: 120_000 }]);
    expect(hasChangeOrderParts(parts)).toBe(false);
  });
  it("отрицательные доп. работы (убрали позицию) уменьшают договор; части — по номеру", () => {
    const parts = contractParts(db([co("b", { seq: 2, amountCents: -5_000 }), co("a", { seq: 1, amountCents: 45_000 })], 160_000), "j");
    expect(parts.map((p) => (p.kind === "co" ? p.id : "base"))).toEqual(["base", "a", "b"]);
    expect(parts[0]!.cents).toBe(120_000);
    expect(hasChangeOrderParts(parts)).toBe(true);
  });
  it("нет работы — нет частей", () => {
    expect(contractParts(db([]), "none")).toEqual([]);
  });
});

/** unit:invoiceChanges — #3852 (spec 82 §14.3 Ф3): «Изменён: +$X (Доп. работы №N)» and «Отправить заново». */
describe("unit:invoiceChanges", () => {
  const inv = { id: "i", jobId: "j", kind: "final" as const, sentAt: "2026-12-01T18:00:00.000Z" };
  const d = (cos: unknown[]) => ({ changeOrders: cos }) as unknown as Pick<DB, "changeOrders">;
  it("С15: ДАНО итоговый отправлен 01.12; КОГДА доп. работы №1 +$450 одобрены 02.12; ТОГДА изменение +$450 №1", () => {
    expect(invoiceChanges(d([co("c1", { seq: 1, number: "CO-0001", amountCents: 45_000, approvedAt: "2026-12-02T18:00:00.000Z" })]), inv)).toEqual([
      { id: "c1", seq: 1, number: "CO-0001", cents: 45_000, approvedAt: "2026-12-02T18:00:00.000Z" },
    ]);
  });
  it("одобренные ДО отправки, своим счётом (Ф4/Ф5), неодобренные, чужой работы — не изменение", () => {
    const list = [
      co("before", { amountCents: 1, approvedAt: "2026-11-30T18:00:00.000Z" }),
      co("own", { amountCents: 1, approvedAt: "2026-12-02T18:00:00.000Z", billedInvoiceId: "i2" }),
      co("sent", { status: "sent", amountCents: 1, approvedAt: "2026-12-02T18:00:00.000Z" }),
      { ...co("other", { amountCents: 1, approvedAt: "2026-12-02T18:00:00.000Z" }), jobId: "x" },
    ];
    expect(invoiceChanges(d(list), inv)).toEqual([]);
  });
  it("минус — тоже изменение; порядок — по времени одобрения", () => {
    const r = invoiceChanges(d([co("b", { seq: 2, amountCents: -5_000, approvedAt: "2026-12-03T18:00:00.000Z" }), co("a", { seq: 1, amountCents: 45_000, approvedAt: "2026-12-02T18:00:00.000Z" })]), inv);
    expect(r.map((c) => [c.id, c.cents])).toEqual([["a", 45_000], ["b", -5_000]]);
  });
  it("депозит, этап, отдельный счёт и неотправленный — не помечаются", () => {
    const c = [co("c1", { amountCents: 45_000, approvedAt: "2026-12-02T18:00:00.000Z" })];
    for (const kind of ["deposit", "progress", "standalone", "recurring"] as const) expect(invoiceChanges(d(c), { ...inv, kind })).toEqual([]);
    expect(invoiceChanges(d(c), { ...inv, sentAt: undefined })).toEqual([]);
    expect(invoiceChanges(d(c), { ...inv, kind: undefined })).toHaveLength(1);
  });
  it("«Отправить заново»: пока клиенту не сообщили после изменения и счёт не оплачен", () => {
    const ch = [{ id: "c1", cents: 45_000, approvedAt: "2026-12-02T18:00:00.000Z" }];
    expect(needsResend(ch, 153_000, "2026-12-01T18:00:00.000Z")).toBe(true);
    expect(needsResend(ch, 153_000, undefined)).toBe(true);
    expect(needsResend(ch, 153_000, "2026-12-02T19:00:00.000Z")).toBe(false);
    expect(needsResend(ch, 0, "2026-12-01T18:00:00.000Z")).toBe(false);
    expect(needsResend([], 153_000, undefined)).toBe(false);
  });
  it("части показываются у итогового и этапа, не у депозита и отдельного", () => {
    expect([undefined, "final", "progress", "deposit", "standalone", "recurring"].map((kind) => showsContractParts({ kind: kind as never }))).toEqual([true, true, true, false, false, false]);
  });
});
