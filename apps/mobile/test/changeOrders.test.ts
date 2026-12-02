/** unit:changeOrders — «Доп. работы» on the phone (spec 82, #3131): the tax and amount the phone counts are the server's (db T501, T519). */
import { describe, expect, it } from "vitest";
import { approvedChangeOrdersCents, changeOrderApproveOp, changeOrderCount, changeOrderLinesOk, changeOrderSave, changeOrderTax, withChangeOrderMarks } from "../src/data/changeOrders";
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
  it("ставка как у сервера (app.version_tax_ppm): ppm, если задан, иначе bps × 100 — устаревшие bps 950 при ppm 88750 дают 8.875 %", () => {
    const d = db({ jobs: [{ id: "j", taxEnabled: true, taxRateBps: 950, taxRatePpm: 88750 } as never] });
    expect(changeOrderCount([{ id: "a", name: "a", quantity: "1", unitPriceCents: 10000, taxable: true }], changeOrderTax(d, "j")).taxCents).toBe(888);
  });
  it("проверка строк как на сервере (change_order_bad_doc)", () => {
    const l = { id: "a", name: "a", quantity: "1", unitPriceCents: 100 };
    expect(changeOrderLinesOk([l])).toBe(true);
    expect(changeOrderLinesOk([])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, quantity: "" }])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, quantity: "1,5" }])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, quantity: "1.00001" }])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, quantity: " -2.25 " }])).toBe(true);
    expect(changeOrderLinesOk([{ ...l, unitPriceCents: 10.5 }])).toBe(false);
    expect(changeOrderLinesOk([l, { ...l }])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, quantity: "9999999999", unitPriceCents: 999999999999 }])).toBe(false);
    expect(changeOrderLinesOk([{ ...l, clientVisible: false }])).toBe(false);
    expect(changeOrderLinesOk(Array.from({ length: 201 }, (_, i) => ({ ...l, id: `l${i}` })))).toBe(false);
  });
  describe("версия строки (spec 82 §4.4): без угадывания", () => {
    const off = changeOrderTax(db({}), "x");
    const L = (q: string, cost?: number) => [{ id: "a", name: "a", quantity: q, unitPriceCents: 100, ...(cost !== undefined ? { unitCostCents: cost } : {}) }];
    const server = { id: "c", jobId: "j", lines: L("1"), amountCents: 100, taxCents: 0, status: "draft" as const, rowVersion: 3 };
    it("новый черновик: без версии, local", () => {
      const r = changeOrderSave(undefined, { id: "c", jobId: "j", lines: L("1") }, off, false);
      expect(r.ok && r.op).toMatchObject({ k: "co.save", expectedCents: 100 });
      expect(r.ok && r.op && "rowVersion" in r.op).toBe(false);
      expect(r.ok && r.next.local).toBe(true);
    });
    it("правка загруженного: шлёт версию сервера (3), у себя ждёт 4", () => {
      const r = changeOrderSave(server, { id: "c", jobId: "j", lines: L("2") }, off, false);
      expect(r.ok && r.op?.rowVersion).toBe(3);
      expect(r.ok && r.next.rowVersion).toBe(4);
    });
    it("пока своё сохранение в очереди — без версии", () => {
      const r = changeOrderSave(server, { id: "c", jobId: "j", lines: L("2") }, off, true);
      expect(r.ok && r.op && "rowVersion" in r.op).toBe(false);
    });
    it("ничего не изменилось — ничего не шлём, версия та же (ложного конфликта у следующего одобрения нет)", () => {
      const r = changeOrderSave(server, { id: "c", jobId: "j", lines: L("1") }, off, false);
      expect(r.ok && r.op).toBeNull();
      expect(r.ok && r.next.rowVersion).toBe(3);
    });
    it("изменилась только себестоимость — сохранение уходит, но версия не растёт (сервер строку не пишет)", () => {
      const r = changeOrderSave(server, { id: "c", jobId: "j", lines: L("1", 70) }, off, false);
      expect(r.ok && r.op?.rowVersion).toBe(3);
      expect(r.ok && r.next.rowVersion).toBe(3);
    });
    it("одобренные и чужая работа — отказ; одобрение: сумма, версия, подпись", () => {
      expect(changeOrderSave({ ...server, status: "approved" }, { id: "c", jobId: "j", lines: L("2") }, off, false)).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderSave(server, { id: "c", jobId: "other", lines: L("2") }, off, false)).toEqual({ ok: false, reason: "not_found" });
      expect(changeOrderApproveOp(server, "manual", undefined, false)).toEqual({ ok: true, op: { k: "co.approve", id: "c", jobId: "j", method: "manual", expectedCents: 100, rowVersion: 3 } });
      expect(changeOrderApproveOp(server, "manual", undefined, true)).toEqual({ ok: true, op: { k: "co.approve", id: "c", jobId: "j", method: "manual", expectedCents: 100 } });
      expect(changeOrderApproveOp(server, "on_site", " ", false)).toEqual({ ok: false, reason: "signature_required" });
      expect(changeOrderApproveOp({ ...server, status: "declined" }, "manual", undefined, false)).toEqual({ ok: false, reason: "locked" });
    });
    it("подпись клиента после устного «да» офиса (#3718): одобренные + на месте → в очередь (подпись, согласие, сумма), без версии; повтор и «да» второй раз — ничего", () => {
      const approved = { ...server, status: "approved" as const, approvalMethod: "manual" as const };
      expect(changeOrderApproveOp(approved, "on_site", "<svg/>", false)).toEqual({
        ok: true, signatureOnly: true, op: { k: "co.approve", id: "c", jobId: "j", method: "on_site", svg: "<svg/>", consent: true, expectedCents: 100 },
      });
      expect(changeOrderApproveOp({ ...approved, approvalMethod: "on_site" }, "on_site", "<svg/>", false)).toEqual({ ok: true, op: null });
      expect(changeOrderApproveOp(approved, "manual", undefined, false)).toEqual({ ok: true, op: null });
      expect(changeOrderApproveOp(approved, "on_site", "", false)).toEqual({ ok: false, reason: "signature_required" });
    });
  });
  it("сумма одобренных доп. работ работы (их не стирает пересчёт строк)", () => {
    const cos = [{ id: "1", jobId: "j", status: "approved", amountCents: 100 }, { id: "2", jobId: "j", status: "draft", amountCents: 50 }, { id: "3", jobId: "k", status: "approved", amountCents: 7 }] as ChangeOrder[];
    expect(approvedChangeOrdersCents(cos, "j")).toBe(100);
  });
});
