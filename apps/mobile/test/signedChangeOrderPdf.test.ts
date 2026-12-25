/**
 * unit:signedChangeOrderPdf (#5330) — «Скачать подписанный PDF» изменения заказа на странице клиента: из ответа сервера (миграция
 * 20261226320000, T803) — подпись, имя, день и час по часам компании, шапка компании, адрес работы, слова согласия; язык клиента.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("../src/cloud/client", () => ({ supabase: { rpc: vi.fn() } }));
import { DEMO_CO_PREFIX, fromServer, localChangeOrderPortal } from "../src/cloud/changeOrderPortal";
import { portalJobTotal } from "../src/features/changeOrder/portalJobTotal";
import { signedChangeOrderHtml } from "../src/features/docPdf";
import { tFor, type DocLang } from "../src/i18n/translate";
import type { DB } from "../src/data/types";

const SVG = "M10 20 L60 90 L120 40";
const signature = { signer_name: "Ann <b>Client</b>", signed_at: "2026-12-10T04:30:00Z", signature_svg: SVG, esign_consent: true };
const answer = (over: Record<string, unknown> = {}) => ({
  status: "approved", number: "CO-0002", reason: "Rotten fascia", signed: true, approval_method: "portal",
  lines: [{ id: "l", name: "Fascia board", description: "Primed pine", quantity: "3", unit: "ea", unitPriceCents: 4500 }],
  amount_cents: 14850, tax_cents: 1350, estimate_number: "EST-0012", job_title: "Gutters", doc_language: "en", approved_at: "2026-12-05T20:00:00Z",
  company: { name: "Acme Gutters", phone: "5550100000", email: "hi@acme.test", address: "1 Main St, Albany, NY 12207", timezone: "America/New_York", licenses: [{ kind: "cslb", number: "1234567", classes: ["C-43"] }], contacts: [] },
  property: { address: "12 Oak St", city: "Troy", state: "NY", zip: "12180" },
  signature,
  job_total: {
    contract_total_cents: 114850, this_seq: 2, company_today: "2026-12-20", credit_notes_cents: 0,
    change_orders: [{ seq: 2, number: "CO-0002", cents: 14850, approved_at: "2026-12-05T20:00:00Z" }],
    invoices: [{ number: "INV-0001", kind: "deposit", total_cents: 50000, paid_cents: 50000, credited_cents: 0, pending_cents: 0, sent: true, paid_at: "2026-12-01T20:00:00Z" }],
  },
  ...over,
});
const pdf = (over: Record<string, unknown> = {}) => {
  const d = fromServer(answer(over))!;
  return signedChangeOrderHtml(d, d.signedCopy!, portalJobTotal(d, tFor(d.lang)), { lang: d.lang });
};

describe("unit:signedChangeOrderPdf", () => {
  it("подпись, имя, день и час подписи по часам компании (не день устного «да» и не часы клиента)", () => {
    const h = pdf();
    expect(h).toContain("<svg viewBox=\"0 0 400 160\"");
    // 04:30 UTC on the 10th is still the 9th in New York
    expect(h).toContain("Signed by Ann &lt;b&gt;Client&lt;/b&gt;");
    expect(h).toMatch(/>12\/09\/2026<.*Electronic signature<.*Date · 11:30\sPM</);
    expect(h).toContain("Signed 12/09/2026");
    expect(h).not.toContain("12/05/2026");
    expect(h).not.toContain("<b>Client</b>");
    expect(h).not.toContain("12/10/2026");
  });
  it("шапка компании, адрес работы, строки с описанием, налог и сумма до цента", () => {
    const h = pdf();
    for (const x of ["Acme Gutters", "1 Main St, Albany, NY 12207", "hi@acme.test", "1234567", "12 Oak St", "Troy", "Fascia board", "Primed pine", "Rotten fascia", "$135.00", "$13.50", "$148.50", "EST-0012"]) expect(h, x).toContain(x);
  });
  it("оплаты — нынешние, поэтому сказано, на какой день", () => {
    expect(pdf()).toContain("Payments as of 12/20/2026");
    // a later change order was approved: no payments here, so no day either
    const later = answer().job_total;
    expect(pdf({ job_total: { ...later, change_orders: [...later.change_orders, { seq: 3, number: "CO-0003", cents: 100, approved_at: "2026-12-15T20:00:00Z" }], contract_total_cents: 114950 } })).not.toContain("Payments as of");
  });
  it("слова согласия — только те, что сохранил сервер; иначе лишь то, что согласие дано; не дано — ни слова", () => {
    expect(pdf({ signature: { ...signature, consent_text: "I agree & sign\nPaper copy from Acme" } })).toContain("I agree &amp; sign\nPaper copy from Acme");
    expect(pdf()).toContain("You agreed to sign electronically.");
    expect(pdf()).not.toContain(tFor("en")("portal.consent"));
    expect(pdf({ signature: { ...signature, esign_consent: false } })).not.toContain("agreed to sign electronically");
  });
  it.each(["en", "es", "ru"] as DocLang[])("язык клиента: %s", (lang) => {
    const h = pdf({ doc_language: lang });
    const t = tFor(lang);
    expect(h).toContain(`<html lang="${lang}">`);
    for (const k of ["doc.approval", "chg.signConsent", "est.pdf.eSignature", "doc.co.consentGiven"] as const) expect(h, k).toContain(t(k));
  });
  it("«на месте» — только когда подписью и согласовали; подпись после устного «да» места не называет", () => {
    expect(pdf({ approval_method: "on_site" })).toContain("Electronic signature · on site");
    expect(pdf({ approval_method: "manual" })).not.toContain("on site");
  });
  it("нет подписи, имени, дня или росчерка; не подписано; прежний сервер — копии нет", () => {
    expect(fromServer(answer({ signature: undefined }))!.signedCopy).toBeUndefined();
    for (const k of ["signer_name", "signed_at", "signature_svg"]) expect(fromServer(answer({ signature: { ...signature, [k]: null } }))!.signedCopy, k).toBeUndefined();
    expect(fromServer(answer({ signature: { ...signature, signed_at: "soon" } }))!.signedCopy).toBeUndefined();
    for (const status of ["sent", "declined", "revoked"]) expect(fromServer(answer({ status }))!.signedCopy, status).toBeUndefined();
  });
  it("кривой ответ не роняет страницу: шапка без списков, росчерк без штриха — копии нет, номер неизвестен — без номера", () => {
    const d = fromServer(answer({ company: { name: "Acme", licenses: {}, contacts: [null] } }))!;
    expect(d.signedCopy!.company).toMatchObject({ name: "Acme", licenses: [], contacts: [] });
    expect(fromServer(answer({ signature: { ...signature, signature_svg: "zzz" } }))!.signedCopy).toBeUndefined();
    expect(pdf({ job_total: null })).toContain("<h1>Change order</h1>");
  });
  it("название компании с концом строки CSS (\\f) не выходит из подвала документа", () => {
    const css = pdf({ company: { name: "Acme\f;}} body{color:red}", licenses: [], contacts: [] } }).split("</style>")[0]!;
    expect(css).not.toContain("\f");
  });
  it("демо: скрытая и невыбранная необязательная строка на странице клиента не печатаются", () => {
    const line = (id: string, over = {}) => ({ id, name: id, quantity: "1", unitPriceCents: 100, ...over });
    const db = {
      company: { name: "Acme" }, estimates: [], customers: [], leads: [], invoices: [], jobs: [{ id: "j", title: "J", status: "scheduled", amountCents: 0 }],
      changeOrders: [{ id: "c", jobId: "j", seq: 1, status: "sent", amountCents: 200, taxCents: 0, lines: [line("plain"), line("taken", { isOptional: true, selected: true }), line("not-taken", { isOptional: true, selected: false }), line("hidden", { clientVisible: false, unitPriceCents: 0 })] }],
    } as unknown as DB;
    expect(localChangeOrderPortal(db, `${DEMO_CO_PREFIX}c`, "Acme", true)!.lines.map((l) => l.id)).toEqual(["plain", "taken"]);
  });
});
