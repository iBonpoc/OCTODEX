/**
 * #2478 (спека 65 §3.5, В3 по умолчанию): the edits of an estimate's save the server refused because the client signed
 * meanwhile (estimate_signed_meanwhile) → a new draft estimate. The client's signature stays on the signed one; the person
 * chooses «Сделать копию» (this) or «Сбросить» (dismissRejected). The copy: fresh ids for options and lines (the refused
 * ids may already be in the database), the costs back on their lines, the same client, place, lead, template and title.
 * Pure: test/rejectedEstimateCopy.test.ts.
 */
import type { TaxSettings } from "@octo/estimating-engine";
import { reIdDoc } from "@/features/estimateDoc";
import { joinAddress } from "@/features/addressLine";
import { canServe } from "@/features/clients";
import type { DB, EstimateBase, EstimateDoc, ID } from "./types";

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
  /** #5505: the version the edits were made from (the card «changed meanwhile») */
  base?: EstimateBase;
}

/**
 * #5152: where the copy of a refused estimate goes. The lead has a client on the server — only to him (never his lead's estimate at another
 * client); no client — to the edits' own (merged — the card that is kept). The address: the edits' own, else the lead's, else the client's
 * first — the window names it. No such client, no address, or «не обслуживаем» — null: the edits stay on the card until there is one.
 */
export function copyPlaceOf(db: Pick<DB, "customers" | "properties" | "leads">, edit: Pick<RejectedEstimateEdit, "customerId" | "propertyId" | "leadId">): { customerId: ID; propertyId: ID; name: string; address: string } | null {
  const live = (id: ID | undefined, left = 5): DB["customers"][number] | undefined => {
    const c = id ? db.customers.find((x) => x.id === id) : undefined;
    return c?.mergedIntoId && left > 0 ? live(c.mergedIntoId, left - 1) : c;
  };
  const lead = db.leads.find((l) => l.id === edit.leadId);
  const c = live(lead?.customerId ?? edit.customerId);
  if (!c || !canServe(db, c.id)) return null;
  const mine = db.properties.filter((p) => p.customerId === c.id);
  const p = mine.find((x) => x.id === edit.propertyId) ?? mine.find((x) => x.id === lead?.propertyId) ?? mine[0];
  return p ? { customerId: c.id, propertyId: p.id, name: c.name, address: joinAddress(p.address, p.place?.city || p.city.split(",")[0]) ?? "" } : null;
}

export function copyOfRejectedEstimate(edit: RejectedEstimateEdit, newId: () => string, tax?: TaxSettings): Omit<RejectedEstimateEdit, "costs"> {
  const costs = edit.costs ?? {};
  const withCosts: EstimateDoc = {
    ...edit.doc,
    options: edit.doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => (costs[l.id] !== undefined ? { ...l, unitCostCents: costs[l.id] } : l)) })),
  };
  const { doc: made } = reIdDoc(withCosts, newId);
  // #5154: a new estimate takes the tax of the company's setting, not of the one it is copied from
  const doc: EstimateDoc = tax ? { ...made, settings: { ...made.settings, tax: { ...tax, groups: { ...tax.groups } } } } : made;
  return { title: edit.title, customerId: edit.customerId, propertyId: edit.propertyId, ...(edit.leadId ? { leadId: edit.leadId } : {}), ...(edit.templateId ? { templateId: edit.templateId } : {}), doc };
}
