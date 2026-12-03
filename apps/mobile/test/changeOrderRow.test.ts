/** unit:changeOrderRow — #3131: a change_orders row → the phone's ChangeOrder (repo.ts changeOrderFromRow), the office's costs back on the lines. */
import { describe, expect, it, vi } from "vitest";

vi.mock("../src/cloud/client", () => ({ supabase: {} }));
import { CHANGE_ORDER_COLS, changeOrderFromRow, coSignaturesOf } from "../src/cloud/repo";

describe("unit:changeOrderRow", () => {
  it("the server's row: number, status, money, version, approval, the invoice it made; the costs of who sees them", () => {
    const row = {
      id: "co1", job_id: "j1", number: "CO-0001", seq: 1, reason: "more outlets", amount_cents: 45000, tax_cents: 0, status: "approved",
      approval_method: "manual", approved_at: "2026-12-02T10:00:00Z", billed_invoice_id: "inv9", row_version: 4,
      doc: { lines: [{ id: "a", name: "Outlet", quantity: "5", unitPriceCents: 9000, taxable: true }, { id: "b", name: "Hidden", quantity: 1, unitPriceCents: 0, clientVisible: false, isOptional: true, selected: true }] },
    };
    expect(changeOrderFromRow(row, [{ change_order_id: "co1", line_id: "a", unit_cost_cents: 3000 }, { change_order_id: "other", line_id: "b", unit_cost_cents: 1 }])).toEqual({
      id: "co1", jobId: "j1", number: "CO-0001", seq: 1, reason: "more outlets", amountCents: 45000, taxCents: 0, status: "approved",
      approvalMethod: "manual", approvedAt: "2026-12-02T10:00:00Z", billedInvoiceId: "inv9", rowVersion: 4,
      lines: [
        { id: "a", name: "Outlet", quantity: "5", unitPriceCents: 9000, taxable: true, unitCostCents: 3000 },
        { id: "b", name: "Hidden", quantity: "1", unitPriceCents: 0, isOptional: true, selected: true, clientVisible: false },
      ],
    });
  });
  it("#3828: signed after the office's «yes» — the method stays «manual», the signature (approvals row) is its own mark; none without one", () => {
    const row = { id: "co1", job_id: "j", amount_cents: 100, tax_cents: 0, status: "approved", approval_method: "manual" };
    const sigs = coSignaturesOf([{ id: "a1", change_order_id: "co1", channel: "portal" }, { id: "a2", change_order_id: "x", channel: "manual" }]);
    expect(changeOrderFromRow(row, [], sigs)).toMatchObject({ approvalMethod: "manual", signed: true, signedVia: "portal" });
    expect(changeOrderFromRow(row, [], coSignaturesOf([{ id: "a1", change_order_id: "co1", channel: "on_site" }]))).toMatchObject({ approvalMethod: "manual", signed: true, signedVia: "on_site" });
    // no signature row (or a role that reads none — RLS: empty): not signed, no field
    const bare = changeOrderFromRow(row, [], coSignaturesOf([]));
    expect(bare).toMatchObject({ approvalMethod: "manual" });
    expect(bare).not.toHaveProperty("signed");
    expect(changeOrderFromRow(row)).not.toHaveProperty("signed");
    // a manual row (no signature) never counts; only an approved change order carries the mark
    expect(coSignaturesOf([{ id: "a", change_order_id: "co1", channel: "manual" }]).size).toBe(0);
    expect(changeOrderFromRow({ ...row, status: "sent" }, [], sigs)).not.toHaveProperty("signed");
  });
  it("#3131 В2: every column it maps is read from the server (review of В2: declined_at / declined_reason were mapped, not read)", () => {
    for (const col of ["declined_at", "declined_reason", "approved_at", "approval_method", "billed_invoice_id", "row_version", "reason", "doc"])
      expect(CHANGE_ORDER_COLS.split(", "), col).toContain(col);
  });
  it("#3754: a line's unit comes back from the document; none when absent", () => {
    const co = changeOrderFromRow({ id: "c", job_id: "j", amount_cents: 100, tax_cents: 0, status: "draft",
      doc: { lines: [{ id: "a", name: "Gutter", quantity: "2", unitPriceCents: 50, unit: "lin ft" }, { id: "b", name: "Cap", quantity: 1, unitPriceCents: 0 }] } });
    expect(co.lines[0]).toMatchObject({ unit: "lin ft" });
    expect(co.lines[1]).not.toHaveProperty("unit");
  });
  it("#3131 В2: a declined row — when and why", () => {
    expect(changeOrderFromRow({ id: "c", job_id: "j", amount_cents: 100, tax_cents: 0, status: "declined", declined_at: "2026-12-02T11:00:00Z", declined_reason: "too much" }))
      .toMatchObject({ status: "declined", declinedAt: "2026-12-02T11:00:00Z", declinedReason: "too much" });
    expect(changeOrderFromRow({ id: "c", job_id: "j", amount_cents: 100, tax_cents: 0, status: "sent" })).not.toHaveProperty("declinedAt");
  });
  it("a row without a document or with an unknown status: no lines, a draft", () => {
    expect(changeOrderFromRow({ id: "c", job_id: "j", amount_cents: 0, tax_cents: 0, status: "weird" })).toMatchObject({ lines: [], status: "draft" });
  });
});
