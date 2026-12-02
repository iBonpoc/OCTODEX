/** unit:changeOrders — «Доп. работы» on the phone (spec 82, #3131): the tax and amount the phone counts are the server's (db T501, T519). */
import { describe, expect, it } from "vitest";
import { changeOrderCount, changeOrderTax, withChangeOrderMarks } from "../src/data/changeOrders";
import type { ChangeOrder, DB, Invoice } from "../src/data/types";

const db = (over: Partial<Pick<DB, "jobs" | "estimates" | "customers">>) =>
  ({ jobs: [], estimates: [], customers: [], ...over }) as unknown as Pick<DB, "jobs" | "estimates" | "customers">;

describe("unit:changeOrders", () => {
  it("ДАНО работа по смете с налогом 9.5 %. КОГДА доп. работы: 1.5 × −$3.33 и облагаемая −$1.00. ТОГДА −$6.10, налог −$0.10 (как T501)", () => {
    const d = db({ jobs: [{ id: "j", estimateId: "e" } as never], estimates: [{ id: "e", doc: { settings: { tax: { enabled: true, rateBps: 950, mode: "added_on_top" } } } } as never] });
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1.5", unitPriceCents: -333 }, { id: "b", name: "b", quantity: "1", unitPriceCents: -100, taxable: true }], changeOrderTax(d, "j")))
      .toEqual({ amountCents: -610, taxCents: -10 });
  });
  it("ДАНО работа без сметы со своей ставкой 8.875 %. КОГДА облагаемая $100.00. ТОГДА налог $8.88, итого $108.88 (как T519)", () => {
    const d = db({ jobs: [{ id: "j", taxEnabled: true, taxRateBps: 888, taxRatePpm: 88750 } as never] });
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1", unitPriceCents: 10000, taxable: true }], changeOrderTax(d, "j"))).toEqual({ amountCents: 10888, taxCents: 888 });
  });
  it("ДАНО клиент освобождён от налога. ТОГДА налога нет на облагаемой строке; нет работы — без налога", () => {
    const d = db({ jobs: [{ id: "j", customerId: "c", taxEnabled: true, taxRateBps: 950 } as never], customers: [{ id: "c", taxExempt: true } as never] });
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1", unitPriceCents: 10000, taxable: true }], changeOrderTax(d, "j")).taxCents).toBe(0);
    expect(changeOrderTax(d, "none").enabled).toBe(false);
  });
  it("необязательная строка считается, только если выбрана", () => {
    const off = changeOrderTax(db({}), "x");
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1", unitPriceCents: 500, isOptional: true, selected: false }], off).amountCents).toBe(0);
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1", unitPriceCents: 500, isOptional: true, selected: true }], off).amountCents).toBe(500);
  });
  it("счёт, который сделали одобренные доп. работы, помечен changeOrder — в него идёт оплата на выезде (visitPayment into 'co')", () => {
    const inv = [{ id: "f" }, { id: "x" }, { id: "y" }] as Invoice[];
    const cos = [{ id: "c1", status: "approved", billedInvoiceId: "x" }, { id: "c2", status: "draft", billedInvoiceId: "y" }] as ChangeOrder[];
    expect(withChangeOrderMarks(inv, cos).map((i) => !!(i as { changeOrder?: boolean }).changeOrder)).toEqual([false, true, false]);
    expect(withChangeOrderMarks(inv, undefined)).toEqual(inv);
  });
});
