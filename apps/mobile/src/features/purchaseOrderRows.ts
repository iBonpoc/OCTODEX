/**
 * Purchase orders (docs/specs/37) between the app and the database rows: what ops.ts writes and repo.ts reads. Pure.
 */
import { DEFAULT_PO_TAX_PPM, ppmOk } from "@octo/estimating-engine";
import { variantFits } from "./jobMaterialRecord";
import type { PoStatus, PurchaseOrder, PurchaseOrderLine } from "@/data/types";

const STATUSES: PoStatus[] = ["draft", "sent", "partially_received", "received", "cancelled"];
const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);
/** a numeric column as the app's decimal text ("2", "1.5") */
const num = (v: unknown) => (v === null || v === undefined ? "0" : String(Number(v)));

/** #4985: the order's tax rate in ppm — its own, or the default 10.25 % (an order made before the rate) */
export const poTaxPpm = (o: Pick<PurchaseOrder, "taxRatePpm">): number => (o.taxRatePpm !== undefined && ppmOk(o.taxRatePpm) ? o.taxRatePpm : DEFAULT_PO_TAX_PPM);

/** the header as the server takes it (every column: the save sends what is on the phone) */
export function poToRow(o: PurchaseOrder, companyId: string): Record<string, unknown> {
  return {
    id: o.id, company_id: companyId, supplier_id: o.supplierId || null, job_id: o.jobId || null, status: o.status,
    revision: o.revision, fulfillment: o.fulfillment, deliver_to: o.deliverTo || null, needed_on: o.neededOn || null,
    note: o.note || null, print_prices: o.printPrices, supplier_name: o.supplierName || null, supplier_phone: o.supplierPhone || null,
    supplier_email: o.supplierEmail || null, supplier_address: o.supplierAddress || null, sent_at: o.sentAt || null,
    // #4985: the rate only when this phone has one: an order from an older build or cache (no rate) does not write the
    // default over the one the office set on another phone; a new row without it gets the column's 10.25 %. A rate this
    // phone does have (a new order's 10.25 %, a stale copy) is sent like every other header column — the last save wins
    ...(o.taxRatePpm !== undefined && ppmOk(o.taxRatePpm) ? { tax_rate_ppm: o.taxRatePpm } : {}),
  };
}

/** a line as the server takes it (received_qty is po_receive's only) */
export function poLineToRow(l: PurchaseOrderLine, poId: string, companyId: string): Record<string, unknown> {
  return {
    id: l.id, company_id: companyId, po_id: poId, position: l.position, catalog_item_id: l.catalogItemId || null, name: l.name,
    supplier_sku: l.supplierSku || null, note: l.note || null, bom_qty: l.bomQty || null, qty: Number(l.qty), unit: l.unit,
    check_pack: l.checkPack,
    // #5318: only what this phone knows — a line from an older build's cache never clears what another phone kept. What the
    // server's checks would refuse is left out (the order must go; the line then reads «check the earlier order»)
    ...(l.variant && variantFits(l.variant) ? { variant_attr: l.variant.attr, variant_value: l.variant.value } : {}),
    ...(l.packSize !== undefined && /^\d{1,9}(\.\d{1,4})?$/.test(l.packSize) && Number(l.packSize) > 0 ? { pack_size: Number(l.packSize) } : {}),
    ...(l.itemUnit?.trim() && l.itemUnit.trim().length <= 20 ? { item_unit: l.itemUnit.trim() } : {}),
  };
}

/** #5318: the columns of 20261226290000 and of 20261226390000 (item_unit) — a server before them has none */
export const PO_LINE_SNAPSHOT = ["variant_attr", "variant_value", "pack_size", "item_unit"] as const;
/** what to send, and what to send instead to a server that does not have the newest columns yet: without the last, then without them all */
export function lineRowTries(rows: Record<string, unknown>[]): Record<string, unknown>[][] {
  const tries = [rows];
  for (const no of [["item_unit"], PO_LINE_SNAPSHOT as readonly string[]]) {
    if (tries[tries.length - 1]!.some((r) => no.some((k) => k in r))) tries.push(rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !no.includes(k)))));
  }
  return tries;
}
/** #5318: rows of one upsert must name the same columns: the client fills a column a row does not name with null, and clears it on the server */
export function bySameColumns(rows: Record<string, unknown>[]): Record<string, unknown>[][] {
  const by = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join();
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  return [...by.values()];
}

/** the server's rows → the app's orders: lines by order, costs by line (none for who does not see costs) */
export function posFromRows(orders: Record<string, unknown>[], lines: Record<string, unknown>[], costs: Record<string, unknown>[]): PurchaseOrder[] {
  const costOf = new Map(costs.map((r) => [String(r.line_id), Number(r.unit_cost_cents)]));
  const linesOf = new Map<string, PurchaseOrderLine[]>();
  for (const r of lines) {
    const k = String(r.po_id);
    const cost = costOf.get(String(r.id));
    linesOf.set(k, [
      ...(linesOf.get(k) ?? []),
      {
        id: String(r.id), position: Number(r.position ?? 0), name: String(r.name ?? ""), qty: num(r.qty), unit: String(r.unit ?? "ea"),
        receivedQty: num(r.received_qty), checkPack: r.check_pack === true,
        ...(str(r.catalog_item_id) ? { catalogItemId: str(r.catalog_item_id) } : {}),
        ...(str(r.supplier_sku) ? { supplierSku: str(r.supplier_sku) } : {}),
        ...(str(r.note) ? { note: str(r.note) } : {}),
        ...(str(r.bom_qty) ? { bomQty: str(r.bom_qty) } : {}),
        ...(cost !== undefined && Number.isFinite(cost) ? { costCents: cost } : {}),
        ...(str(r.variant_attr) && str(r.variant_value) ? { variant: { attr: String(r.variant_attr), value: String(r.variant_value) } } : {}),
        ...(r.pack_size !== null && r.pack_size !== undefined && Number(r.pack_size) > 0 ? { packSize: String(Number(r.pack_size)) } : {}),
        ...(str(r.item_unit) ? { itemUnit: str(r.item_unit) } : {}),
      },
    ]);
  }
  return orders.map((r) => {
    const status = STATUSES.includes(r.status as PoStatus) ? (r.status as PoStatus) : "draft";
    return {
      id: String(r.id), status, revision: Number(r.revision ?? 0), fulfillment: r.fulfillment === "pickup" ? "pickup" : "delivery",
      printPrices: r.print_prices === true, taxRatePpm: r.tax_rate_ppm != null && ppmOk(Number(r.tax_rate_ppm)) ? Number(r.tax_rate_ppm) : DEFAULT_PO_TAX_PPM, createdAt: String(r.created_at ?? ""),
      ...(typeof r.row_version === "number" || typeof r.row_version === "string" ? { rowVersion: Number(r.row_version) } : {}),
      lines: (linesOf.get(String(r.id)) ?? []).sort((a, b) => a.position - b.position),
      ...(str(r.number) ? { number: str(r.number) } : {}),
      ...(str(r.supplier_id) ? { supplierId: str(r.supplier_id) } : {}),
      ...(str(r.job_id) ? { jobId: str(r.job_id) } : {}),
      ...(str(r.deliver_to) ? { deliverTo: str(r.deliver_to) } : {}),
      ...(str(r.needed_on) ? { neededOn: str(r.needed_on) } : {}),
      ...(str(r.note) ? { note: str(r.note) } : {}),
      ...(str(r.supplier_name) ? { supplierName: str(r.supplier_name) } : {}),
      ...(str(r.supplier_phone) ? { supplierPhone: str(r.supplier_phone) } : {}),
      ...(str(r.supplier_email) ? { supplierEmail: str(r.supplier_email) } : {}),
      ...(str(r.supplier_address) ? { supplierAddress: str(r.supplier_address) } : {}),
      ...(str(r.sent_at) ? { sentAt: str(r.sent_at) } : {}),
      ...(str(r.received_at) ? { receivedAt: str(r.received_at) } : {}),
    };
  });
}
