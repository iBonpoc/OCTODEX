/** #5411: «Отправить поставщику» — the ways, the supplier's text (English) and the steps of the sheet (features/poSend.ts) */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import type { DB, PurchaseOrder, Supplier } from "@/data/types";
import { poAnswer, poAsSending, poMark, poMessage, poWays, type PoSendStep } from "@/features/poSend";

const sup = { id: "s1", name: "Home Depot", phone: "(555) 010-0100", email: "orders@example.com", address: "1 Depot Way" } as Supplier;
const db = { jobs: [{ id: "j1", number: "J-0012", title: "Smith roof" }] } as unknown as DB;
const order: PurchaseOrder = {
  id: "p1", supplierId: "s1", jobId: "j1", status: "draft", revision: 0, fulfillment: "delivery", deliverTo: "12 Oak St", neededOn: "2026-12-29", note: "Gate 12",
  printPrices: false, taxRatePpm: 100000, createdAt: "2026-12-26T12:00:00Z",
  lines: [{ id: "l1", position: 0, name: "Bracket", supplierSku: "RB-7", note: "runs 2 × 10 ft", qty: "12", unit: "ea", receivedQty: "0", checkPack: false, costCents: 1000 }],
};
const text = (patch: Partial<PurchaseOrder> = {}, prices = true) => poMessage(db, { ...order, ...patch }, "Acme Gutters", prices);

describe("the ways", () => {
  it("all four for a supplier with an email and a phone", () => expect(poWays(sup)).toEqual(["email", "sms", "pdf", "phone"]));
  it("no email, no phone — no such row", () => expect(poWays({ email: undefined, phone: "" })).toEqual(["pdf", "phone"]));
  it("an address that is none — no letter", () => expect(poWays({ email: "a@b.com?cc=x@evil.com", phone: "555" })).toEqual(["sms", "pdf", "phone"]));
});

describe("the text to the supplier", () => {
  it("company, job's number (never its title), address, day, lines, prices and the note", () => {
    const { subject, body } = text({ number: "PO-0007" });
    expect(subject).toBe("Purchase order PO-0007 · Acme Gutters");
    for (const part of ["Purchase order PO-0007", "Acme Gutters", "Job: J-0012", "Deliver to: 12 Oak St", "Needed by: Tue, 12/29/2026", "12 ea · Bracket · SKU RB-7 · $10.00 / ea · $120.00", "runs 2 × 10 ft", "Subtotal: $120.00", "Total: $132.00", "Note: Gate 12"])
      expect(body).toContain(part);
    expect(body).not.toContain("Smith");
  });
  it("no number yet, pickup, a second revision", () => {
    const { subject, body } = text({ fulfillment: "pickup", revision: 2 });
    expect(subject).toBe("Purchase order · Acme Gutters");
    expect(body).toContain("Purchase order · Revision 2");
    expect(body).toContain("Will call (pickup)");
    expect(body).not.toContain("12 Oak St");
  });
  it("no prices for who does not see costs", () => expect(text({}, false).body).not.toMatch(/\$|Total/));
  it("the order as it goes: the next revision, the supplier's snapshot, the draft untouched", () => {
    const going = poAsSending(order, sup, "2026-12-26T20:00:00Z");
    expect(going).toMatchObject({ status: "sent", revision: 1, supplierName: "Home Depot", supplierAddress: "1 Depot Way" });
    expect(order.status).toBe("draft");
  });
});

describe("«Отправили?»", () => {
  const mark = (patch: Partial<PurchaseOrder> = {}) => poMark(db, { ...order, ...patch }, sup, "Acme Gutters", true);
  const asked: PoSendStep = { at: "ask", mark: mark() };
  it("«Нет»: nothing marked, the ways again", () => expect(poAnswer(asked, false, mark())).toEqual({ step: { at: "pick" }, mark: false }));
  it("«Да»: marked", () => expect(poAnswer(asked, true, mark())).toEqual({ step: null, mark: true }));
  it("«Да» over another content: not marked, said", () =>
    expect(poAnswer(asked, true, mark({ lines: [{ ...order.lines[0]!, qty: "20" }] }))).toEqual({ step: { at: "pick", note: "changed" }, mark: false }));
  it("another supplier or status is another order", () => {
    expect(mark({ status: "sent" })).not.toBe(mark());
    expect(poMark(db, order, { ...sup, id: "s2" }, "Acme Gutters", true)).not.toBe(mark());
  });
  it("the number the server gives while asked changes nothing", () => expect(mark({ number: "PO-0009" })).toBe(mark()));
});
