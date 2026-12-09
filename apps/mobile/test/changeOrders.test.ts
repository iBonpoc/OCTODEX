/** unit:changeOrders — «Доп. работы» on the phone (spec 82, #3131): the tax and amount the phone counts are the server's (db T501, T519). */
import { describe, expect, it } from "vitest";
import {
  approvedChangeOrdersCents, changeOrderApproveOp, coSignedVia, changeOrderCount, changeOrderDeclineOp, changeOrderLinesOk, changeOrderRevokeOp, changeOrderSave, changeOrderSendOp,
  CHANGE_ORDER_MOVES, changeOrderTax, coNameOf, coUnitOf, coUnitOk, coJobCancelled, declineReasonOf, linkTokenOf, withChangeOrderMarks,
} from "../src/data/changeOrders";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
    it("#3828. ДАНО устное «да» и подпись уже есть (signed, метод остался manual — как на сервере). КОГДА подпись ещё раз. ТОГДА повтор — ничего не уходит", () => {
      const approved = { ...server, status: "approved" as const, approvalMethod: "manual" as const };
      expect(changeOrderApproveOp({ ...approved, signed: true, signedVia: "on_site" }, "on_site", "<svg/>", false)).toEqual({ ok: true, op: null });
      expect(changeOrderApproveOp({ ...approved, signed: true, signedVia: "portal" }, "on_site", "<svg/>", false)).toEqual({ ok: true, op: null });
      expect(changeOrderApproveOp({ ...approved, signed: false }, "on_site", "<svg/>", false)).toMatchObject({ ok: true, signatureOnly: true });
    });
    it("#3828. coSignedVia: сразу на месте / по ссылке; устно + подпись — где подписали (по умолчанию на месте); устно без подписи и старые записи без поля — нет", () => {
      expect(coSignedVia({ approvalMethod: "on_site" })).toBe("on_site");
      expect(coSignedVia({ approvalMethod: "portal" })).toBe("portal");
      expect(coSignedVia({ approvalMethod: "manual", signed: true, signedVia: "portal" })).toBe("portal");
      expect(coSignedVia({ approvalMethod: "manual", signed: true })).toBe("on_site");
      expect(coSignedVia({ approvalMethod: "manual", signed: false, signedVia: "portal" })).toBeUndefined();
      expect(coSignedVia({ approvalMethod: "manual" })).toBeUndefined();
      expect(coSignedVia({})).toBeUndefined();
    });
  });
  it("сумма одобренных доп. работ работы (их не стирает пересчёт строк)", () => {
    const cos = [{ id: "1", jobId: "j", status: "approved", amountCents: 100 }, { id: "2", jobId: "j", status: "draft", amountCents: 50 }, { id: "3", jobId: "k", status: "approved", amountCents: 7 }] as ChangeOrder[];
    expect(approvedChangeOrdersCents(cos, "j")).toBe(100);
  });
  describe("#3131 В2: the client's link — send, revoke, decline", () => {
    const co = (over: Partial<ChangeOrder> = {}): ChangeOrder => ({
      id: "c1", jobId: "j1", lines: [{ id: "a", name: "Downspout", quantity: "2", unitPriceCents: 5000 }], amountCents: 10000, taxCents: 0, status: "draft", rowVersion: 3, ...over,
    });
    it("send: draft → sent with the version the server then holds (+1); sent — nothing to send; approved / declined — locked; empty or bad — bad_doc", () => {
      expect(changeOrderSendOp(co())).toEqual({ ok: true, next: { ...co(), status: "sent", rowVersion: 4 }, op: { k: "co.send", id: "c1", jobId: "j1" } });
      expect(changeOrderSendOp(co({ rowVersion: undefined, local: true }))).toMatchObject({ ok: true, next: { status: "sent" }, op: { k: "co.send" } });
      expect((changeOrderSendOp(co({ rowVersion: undefined })) as { next: ChangeOrder }).next.rowVersion).toBeUndefined();
      expect(changeOrderSendOp(co({ status: "sent" }))).toMatchObject({ ok: true, op: null });
      expect(changeOrderSendOp(co({ status: "approved" }))).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderSendOp(co({ status: "declined" }))).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderSendOp(co({ lines: [] }))).toEqual({ ok: false, reason: "bad_doc" });
      expect(changeOrderSendOp(co({ lines: [{ id: "a", name: "x", quantity: "1,5", unitPriceCents: 1 }] }))).toEqual({ ok: false, reason: "bad_doc" });
      expect(changeOrderSendOp(undefined)).toEqual({ ok: false, reason: "not_found" });
    });
    it("revoke: only a sent one, back to a draft (+1); anything else — null", () => {
      expect(changeOrderRevokeOp(co({ status: "sent" }))).toEqual({ ok: true, next: { ...co(), status: "draft", rowVersion: 4 }, op: { k: "co.revoke", id: "c1", jobId: "j1" } });
      for (const status of ["draft", "approved", "declined"] as const) expect(changeOrderRevokeOp(co({ status }))).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderRevokeOp(undefined)).toEqual({ ok: false, reason: "not_found" });
    });
    it("decline: sent → declined with the reason as the server keeps it; declined — nothing; draft / approved — locked", () => {
      const r = changeOrderDeclineOp(co({ status: "sent" }), " too\nmuch ");
      expect(r).toMatchObject({ ok: true, next: { status: "declined", declinedReason: "too much", rowVersion: 4 }, op: { k: "co.decline", id: "c1", jobId: "j1", reason: "too much" } });
      expect(changeOrderDeclineOp(co({ status: "sent" }))).toMatchObject({ ok: true, op: { k: "co.decline" } });
      expect((changeOrderDeclineOp(co({ status: "sent" }), "   ") as { op: object }).op).not.toHaveProperty("reason");
      expect(changeOrderDeclineOp(co({ status: "declined" }))).toMatchObject({ ok: true, op: null });
      expect(changeOrderDeclineOp(co())).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderDeclineOp(co({ status: "approved" }))).toEqual({ ok: false, reason: "locked" });
      expect(changeOrderDeclineOp(undefined)).toEqual({ ok: false, reason: "not_found" });
    });
    it("the reason: one line — control, zero-width, line separators and direction marks out (as the server, db T547); at most 1000 code points", () => {
      expect(declineReasonOf("a\u202eb\u2028c\u2029d\u061ce\u200ef\u200bg\ufeffh\u0085i\tj\r\nk")).toBe("a b c d e f g h i j k");
      expect(declineReasonOf("  ")).toBeUndefined();
      // only plain spaces are cut at the ends (the server's btrim): a no-break space stays, as the server keeps it
      expect(declineReasonOf(" \u00a0 ")).toBe("\u00a0");
      expect(declineReasonOf(undefined)).toBeUndefined();
      expect(declineReasonOf("😀".repeat(1200))).toBe("😀".repeat(1000));
    });
    it("the moves are the server's (app.status_transitions for change_order, migration 20261117830000)", () => {
      const sql = readFileSync(join(__dirname, "../../../supabase/migrations/20261117830000_change_orders.sql"), "utf8");
      const server = [...sql.matchAll(/\('change_order', '(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}>${m[2]}`).sort();
      const phone = Object.entries(CHANGE_ORDER_MOVES).flatMap(([from, tos]) => tos.map((to) => `${from}>${to}`)).sort();
      expect(server.length).toBe(5);
      expect(phone).toEqual(server);
    });
    it("#3731: the link — only a well-formed token change_order_link answered; null, junk or a non-string — none", () => {
      const token = "a".repeat(48);
      expect(linkTokenOf(token)).toBe(token);
      expect(linkTokenOf(null)).toBeNull();
      expect(linkTokenOf("short")).toBeNull();
      expect(linkTokenOf("<script>".padEnd(40, "x"))).toBeNull();
      expect(linkTokenOf({ token })).toBeNull();
    });
    it("a cancelled job: the phone knows (cancelledJobs) — send and decline are refused before the queue", () => {
      expect(coJobCancelled({ cancelledJobs: [{ id: "j1" } as never] }, "j1")).toBe(true);
      expect(coJobCancelled({}, "j1")).toBe(false);
    });
  });
  describe("#3754: a line's unit", () => {
    const line = (unit?: unknown) => ({ id: "a", name: "Downspout", quantity: "2", unitPriceCents: 5000, ...(unit === undefined ? {} : { unit }) }) as never;
    it("the server's check (migration 20261117950000): none, null or ≤ 16 code points without control / zero-width / direction characters", () => {
      for (const u of [undefined, null, "ea", "sq ft", "lin ft", "м²", "x".repeat(16)]) expect(coUnitOk(u), String(u)).toBe(true);
      for (const u of ["x".repeat(17), 5, "ea\n", "\u202eae", "e\u200ba", "a\u2028b", "\ufeffea", "e\u0081a", "\u009b"]) expect(coUnitOk(u), JSON.stringify(u)).toBe(false);
      expect(changeOrderLinesOk([line("sq ft")])).toBe(true);
      expect(changeOrderLinesOk([line("\u202eae")])).toBe(false);
      expect(changeOrderLinesOk([line()])).toBe(true);
    });
    it("a unit from the catalog (no limit there) is cleaned to one the server takes; nothing left — none", () => {
      expect(coUnitOf(" sq ft ")).toBe("sq ft");
      expect(coUnitOf("\u202eea\u200b")).toBe("ea");
      expect(coUnitOf("e\u0081a")).toBe("e a");
      expect(coUnitOf("linear feet of gutter")).toBe("linear feet of g");
      expect(coUnitOk(coUnitOf("linear feet of gutter"))).toBe(true);
      expect(coUnitOf("\u200b \n")).toBeUndefined();
      expect(coUnitOf(undefined)).toBeUndefined();
      expect(coUnitOf(null)).toBeUndefined();
    });
  });
  describe("#3764: a line's name and description — the server's check (migration 20261117960000)", () => {
    const line = (over: object) => ({ id: "a", name: "Gutter", quantity: "1", unitPriceCents: 500, ...over }) as never;
    it("ordinary text, emoji with joiners, a description with line breaks and tabs — taken", () => {
      expect(changeOrderLinesOk([line({ name: "Водосток 👨\u200d👩\u200d👧 «Ø» café", description: "line one\nline two\tend\r\n" })])).toBe(true);
      expect(changeOrderLinesOk([line({ description: null })])).toBe(true);
    });
    it("a direction override, a zero-width space, a line break in a name; an isolate, a control character, not a text in a description — refused", () => {
      for (const name of ["Gutter \u202eevif", "Gutter\u200bhidden", "two\nlines", "\ufeffcap", "a\u2066b", "a\u0081b", "\u009b"]) expect(changeOrderLinesOk([line({ name })]), JSON.stringify(name)).toBe(false);
      for (const description of ["ok\u2066hidden\u2069", "bell\u0007", "c1\u0081", "nul\u0000", 5]) expect(changeOrderLinesOk([line({ description })]), JSON.stringify(description)).toBe(false);
    });
    it("a name from anywhere is cleaned to one the server takes", () => {
      expect(coNameOf("Gutter \u202eevif\u200b  cap\n")).toBe("Gutter evif cap");
      expect(coNameOf("a\u0081b")).toBe("a b");
      expect(changeOrderLinesOk([line({ name: coNameOf("A\u2066B\u2069") })])).toBe(true);
      expect(coNameOf("👨\u200d👩")).toBe("👨\u200d👩");
    });
  });
});
