/** unit:changeOrderRow — #3131: a change_orders row → the phone's ChangeOrder (repo.ts changeOrderFromRow), the office's costs back on the lines. */
import { describe, expect, it, vi } from "vitest";

const sent: { fn: string; args: Record<string, unknown> }[] = [];
vi.mock("../src/cloud/client", () => ({
  supabase: { rpc: async (fn: string, args: Record<string, unknown>) => (sent.push({ fn, args }), { data: null, error: null, status: 200 }) },
}));
import { applyOp } from "../src/cloud/ops";
import { CHANGE_ORDER_COLS, changeOrderFromRow, coSignaturesOf } from "../src/cloud/repo";
import { changeOrderCount, changeOrderSave } from "../src/data/changeOrders";
import { makeSeed } from "../src/data/seed";
import type { ChangeOrderLine } from "../src/data/types";
import { approvedChanges } from "../src/features/jobNeedChanges";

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
  // #5522: what the phone writes comes back whole. `Required` — a new field of a line does not compile until it is here
  const OFF = { mode: "added_on_top", enabled: false, rateBps: 0 } as const;
  const save = async (lines: ChangeOrderLine[]) => {
    const r = changeOrderSave(undefined, { id: "co1", jobId: "j1", lines }, OFF, false);
    if (!r.ok || !r.op) throw new Error("not saved");
    sent.length = 0;
    await applyOp(r.op as never, "co", "me");
    expect(sent.map((x) => x.fn)).toEqual(["change_order_save"]);
    // the server (app.change_order_count) keeps every key of a line but the costs — those go to change_order_line_costs
    const got = JSON.parse(JSON.stringify(sent[0]!.args)) as { p_doc: { lines: Record<string, unknown>[] } };
    const costs = got.p_doc.lines.filter((l) => "unitCostCents" in l).map((l) => ({ change_order_id: "co1", line_id: l.id, unit_cost_cents: l.unitCostCents }));
    const doc = { lines: got.p_doc.lines.map(({ unitCostCents: _c, ...l }) => l) };
    const { amountCents, taxCents } = changeOrderCount(lines, OFF);
    return changeOrderFromRow({ id: "co1", job_id: "j1", status: "approved", amount_cents: amountCents, tax_cents: taxCents, doc }, costs);
  };
  it("#5522. ДАНО строки со всеми полями. КОГДА записали и прочитали с сервера. ТОГДА строки те же, и позиция каталога, и «убрать»", async () => {
    const full: Required<ChangeOrderLine> = {
      id: "a", name: "Downspout D3", quantity: "10.5", unitPriceCents: -1480, unit: "ft", taxable: true, isOptional: true, selected: true, clientVisible: true, bundled: "material",
      unitCostCents: 300, item: { id: "cat-1", unit: "ft", out: true },
      made: { role: "part", module: "gutters", of: "m1", key: "ft|part=downspout", line: "l1", off: true, back: true, same: true, own: ["d3"], out: ["d3"], in: ["d10"] },
    };
    const lines: ChangeOrderLine[] = [
      { ...full, clientVisible: undefined },   // shown to the client is the default: no key of its own
      { id: "b", name: "Note", quantity: "1", unitPriceCents: 0, clientVisible: false, item: { id: "cat-2", unit: "ea" } },
      { id: "c", name: "Own line", quantity: "2", unitPriceCents: 500 },
      { id: "discount", name: "Estimate discount 10%", quantity: "1", unitPriceCents: 1480, made: { role: "discount" } },
    ];
    expect((await save(lines)).lines).toEqual(lines);
  });
  it("#5522. ДАНО строка названа иначе, чем позиция каталога. КОГДА прочитали с сервера. ТОГДА закупка знает позицию и что её убрали", async () => {
    const item = makeSeed().catalog.find((c) => c.kind === "material")!;
    const co = await save([{ id: "a", name: "The spout by the porch", quantity: "10", unitPriceCents: -500, item: { id: item.id, unit: item.unit, out: true } }]);
    const { changes } = approvedChanges({ catalog: [item], changeOrders: [co] }, "j1");
    expect(changes.map((c) => [c.item.id, c.qty.toString()])).toEqual([[item.id, "-10"]]);
  });
  it("#5522. ДАНО позицию удалили из каталога и завели заново с тем же названием. КОГДА прочитали с сервера. ТОГДА закупка находит её по названию, как раньше", async () => {
    const item = { ...makeSeed().catalog.find((c) => c.kind === "material")!, id: "made-again" };
    const lines = (out: boolean): ChangeOrderLine[] => [{ id: "a", name: item.name, quantity: "20", unitPriceCents: out ? -500 : 500, item: { id: "deleted", unit: item.unit, ...(out ? { out: true as const } : {}) } }];
    for (const out of [false, true]) {
      const { changes } = approvedChanges({ catalog: [item], changeOrders: [await save(lines(out))] }, "j1");
      expect(changes.map((c) => [c.item.id, c.qty.toString()])).toEqual([["made-again", out ? "-20" : "20"]]);
    }
    // two of that name — nobody can tell which: none, as before
    expect(approvedChanges({ catalog: [item, { ...item, id: "twin" }], changeOrders: [await save(lines(false))] }, "j1").changes).toEqual([]);
  });
  it("#5522: a broken `item` in the document is left out, the line stays", () => {
    for (const item of [null, "x", { id: 5, unit: "ft" }, { id: "x" }, {}])
      expect(changeOrderFromRow({ id: "c", job_id: "j", amount_cents: 0, tax_cents: 0, status: "draft", doc: { lines: [{ id: "a", name: "A", quantity: "1", unitPriceCents: 0, item }] } }).lines)
        .toEqual([{ id: "a", name: "A", quantity: "1", unitPriceCents: 0 }]);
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
