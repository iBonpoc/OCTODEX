/**
 * #2478 (спека 65 §3.5, В3 по умолчанию): the edits of an estimate's save the server refused because the client signed
 * meanwhile (estimate_signed_meanwhile) → a new draft estimate. The client's signature stays on the signed one; the person
 * chooses «Сделать копию» (this) or «Сбросить» (dismissRejected). The copy: fresh ids for options and lines (the refused
 * ids may already be in the database), the costs back on their lines, the same client, place, lead, template and title.
 * Pure: test/rejectedEstimateCopy.test.ts.
 */
import { reIdDoc } from "@/features/estimateDoc";
import { canServe } from "@/features/clients";
import type { DB, EstimateDoc, ID } from "./types";

export interface RejectedEstimateEdit {
  title: string;
  customerId: ID;
  propertyId: ID;
  leadId?: ID;
  templateId?: ID;
  /** the document as the op sent it (without costs — storedDoc) */
  doc: EstimateDoc;
  /** line id → its cost, as the op sent it */
  costs?: Record<string, number>;
}

/**
 * #5152: where the copy of a refused estimate goes. Its own client and address when both are there; else (the lead's link was refused:
 * the address was never made, or the client was merged) — the client the lead has now, else the edits' own, at the lead's address or the
 * client's first. No such client, no address, or «не обслуживаем» — null: the edits stay on the card until there is one.
 */
export function copyPlaceOf(db: Pick<DB, "customers" | "properties" | "leads">, edit: Pick<RejectedEstimateEdit, "customerId" | "propertyId" | "leadId">): { customerId: ID; propertyId: ID; name: string } | null {
  // merged — the card that is kept
  const live = (id: ID | undefined, left = 5): DB["customers"][number] | undefined => {
    const c = id ? db.customers.find((x) => x.id === id) : undefined;
    return c?.mergedIntoId && left > 0 ? live(c.mergedIntoId, left - 1) : c;
  };
  const place = (customerId: ID | undefined, want: (ID | undefined)[]) => {
    const c = live(customerId);
    if (!c || !canServe(db, c.id)) return null;
    const mine = db.properties.filter((p) => p.customerId === c.id);
    const p = want.map((id) => mine.find((x) => x.id === id)).find(Boolean) ?? mine[0];
    return p ? { customerId: c.id, propertyId: p.id, name: c.name } : null;
  };
  if (db.properties.some((p) => p.id === edit.propertyId && p.customerId === live(edit.customerId)?.id)) return place(edit.customerId, [edit.propertyId]);
  const lead = db.leads.find((l) => l.id === edit.leadId);
  return place(lead?.customerId, [lead?.propertyId]) ?? place(edit.customerId, [edit.propertyId]);
}

export function copyOfRejectedEstimate(edit: RejectedEstimateEdit, newId: () => string): Omit<RejectedEstimateEdit, "costs"> {
  const costs = edit.costs ?? {};
  const withCosts: EstimateDoc = {
    ...edit.doc,
    options: edit.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (costs[l.id] !== undefined ? { ...l, unitCostCents: costs[l.id] } : l)) })),
  };
  const { doc } = reIdDoc(withCosts, newId);
  return { title: edit.title, customerId: edit.customerId, propertyId: edit.propertyId, ...(edit.leadId ? { leadId: edit.leadId } : {}), ...(edit.templateId ? { templateId: edit.templateId } : {}), doc };
}
