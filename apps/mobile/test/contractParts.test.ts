/** unit:contractParts — #3131 В3б (spec 82 §5, spec 75 §5): the contract as «Основная работа» + «Доп. работы №N», adding up to the job's sum. */
import { describe, expect, it } from "vitest";
import { contractParts, hasChangeOrderParts } from "../src/features/changeOrder/contractParts";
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
