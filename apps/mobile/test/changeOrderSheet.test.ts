/** unit:changeOrderSheet — the rules of the «Доп. работы» sheet (#3131 В3а, spec 82 §7): who writes, the lines, the step. */
import { describe, expect, it } from "vitest";
import type { CustomLine } from "@octo/estimating-engine";
import { addLabel, canWriteChangeOrder, changeOrdersOf, hasApprovedChangeOrder, sheetReady, toChangeOrderLine } from "../src/features/changeOrder/changeOrderSheetRule";
import type { DB } from "../src/data/types";

const d = (over: { status?: string; cancelledAt?: string; tech?: string | null } = {}) =>
  ({
    me: "m1",
    jobs: [{ id: "j", status: over.status ?? "scheduled", ...(over.cancelledAt ? { cancelledAt: over.cancelledAt } : {}) }],
    visits: [{ id: "v", jobId: "j", techId: over.tech === undefined ? "m1" : over.tech, assigneeIds: over.tech === undefined ? ["m1"] : over.tech ? [over.tech] : [] }],
  }) as unknown as Pick<DB, "jobs" | "visits" | "me">;
const line = (over: Partial<CustomLine> = {}): CustomLine => ({ id: "l", name: "Outlet install", group: "labor", quantity: "5", unit: "ea", unitPriceCents: 9000, ...over });
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

describe("unit:changeOrderSheet", () => {
  it("ДАНО открытая работа. ТОГДА директор, офис и продажи пишут доп. работы; мастер — только на своём выезде этой работы", () => {
    expect(canWriteChangeOrder(d(), "director", "j")).toBe(true);
    expect(canWriteChangeOrder(d(), "dispatcher", "j")).toBe(true);
    expect(canWriteChangeOrder(d(), "sales", "j")).toBe(true);
    expect(canWriteChangeOrder(d(), "tech", "j")).toBe(true);
    expect(canWriteChangeOrder(d({ tech: "m2" }), "tech", "j")).toBe(false);
    expect(canWriteChangeOrder(d({ tech: null }), "tech", "j")).toBe(false);
  });
  it("ДАНО работа завершена, отменена или её нет. ТОГДА доп. работы не пишет никто (сервер откажет job_closed)", () => {
    expect(canWriteChangeOrder(d({ status: "done" }), "director", "j")).toBe(false);
    expect(canWriteChangeOrder(d({ cancelledAt: "2026-12-01T00:00:00Z" }), "director", "j")).toBe(false);
    expect(canWriteChangeOrder(d(), "director", "none")).toBe(false);
  });
  it("строка сметы → строка доп. работ: имя и кол-во без пробелов, цена, облагаемая; себестоимость — только кто её видит", () => {
    const l = line({ name: " Outlet install ", quantity: " 5 ", unitCostCents: 3000 });
    expect(toChangeOrderLine(l, true)).toEqual({ id: "l", name: "Outlet install", quantity: "5", unitPriceCents: 9000, taxable: true, unitCostCents: 3000 });
    expect(toChangeOrderLine(l, false)).not.toHaveProperty("unitCostCents");
    expect(toChangeOrderLine(line({ optional: true, selected: true }), false)).toMatchObject({ isOptional: true, selected: true });
  });
  it("добавить можно, когда есть хоть одна строка и у каждой имя и количество больше нуля", () => {
    expect(sheetReady([])).toBe(false);
    expect(sheetReady([line()])).toBe(true);
    expect(sheetReady([line(), line({ id: "b", name: " " })])).toBe(false);
    expect(sheetReady([line({ quantity: "0" })])).toBe(false);
    expect(sheetReady([line({ quantity: "abc" })])).toBe(false);
    expect(sheetReady([line({ quantity: "0.5" })])).toBe(true);
  });
  it("кнопка: «Добавить · +$450.00» у того, кто видит суммы; у мастера и без строк — просто «Добавить»; минус — «−$»", () => {
    expect(addLabel("Добавить", 45000, true, money)).toBe("Добавить · +$450.00");
    expect(addLabel("Добавить", -1500, true, money)).toBe("Добавить · −$15.00");
    expect(addLabel("Добавить", 45000, false, money)).toBe("Добавить");
    expect(addLabel("Добавить", 0, true, money)).toBe("Добавить");
  });
  it("доп. работы работы — по номеру, черновик без номера последним; «Смета + доп. работы» — только при одобренной", () => {
    const cos = [
      { id: "b", jobId: "j", lines: [], amountCents: 1, taxCents: 0, status: "draft" },
      { id: "a", jobId: "j", seq: 2, lines: [], amountCents: 1, taxCents: 0, status: "sent" },
      { id: "c", jobId: "j", seq: 1, lines: [], amountCents: 1, taxCents: 0, status: "declined" },
      { id: "x", jobId: "k", seq: 1, lines: [], amountCents: 1, taxCents: 0, status: "approved" },
    ] as DB["changeOrders"];
    expect(changeOrdersOf({ changeOrders: cos }, "j").map((c) => c.id)).toEqual(["c", "a", "b"]);
    expect(hasApprovedChangeOrder({ changeOrders: cos }, "j")).toBe(false);
    expect(hasApprovedChangeOrder({ changeOrders: cos }, "k")).toBe(true);
    expect(hasApprovedChangeOrder({}, "j")).toBe(false);
  });
});
