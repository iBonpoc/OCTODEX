/**
 * The change of a client as the phone stores it (wave П-1): the same cleaning as the server write (cloud/ops.ts
 * customerCols) — trimmed text, an empty name part or address line is no value, billing null = same as the property.
 */
import type { BillingAddress, Customer } from "./types";
import type { CustomerWas } from "@/cloud/ops";

export interface CustomerPatch {
  name?: string;
  phone?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  companyName?: string;
  billing?: BillingAddress | null;
  /** wave 4: where the client came from, changed in the client form */
  sourceId?: string;
  /** wave П-2a: no sales tax on the client's new documents, and why (certificate number) */
  taxExempt?: boolean;
  taxExemptNote?: string;
}

const clean = (v: string | undefined) => v?.trim() || undefined;

export function applyCustomerPatch(c: Customer, patch: CustomerPatch): Customer {
  const next: Customer = { ...c };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.phone !== undefined) next.phone = patch.phone;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.sourceId) next.sourceId = patch.sourceId;
  if (patch.taxExempt !== undefined) next.taxExempt = patch.taxExempt || undefined;
  if (patch.taxExemptNote !== undefined) next.taxExemptNote = clean(patch.taxExemptNote);
  if (patch.firstName !== undefined) next.firstName = clean(patch.firstName);
  if (patch.lastName !== undefined) next.lastName = clean(patch.lastName);
  if (patch.companyName !== undefined) next.companyName = clean(patch.companyName);
  if (patch.billing !== undefined) {
    const b = patch.billing;
    next.billing =
      b && b.line1.trim()
        ? { line1: b.line1.trim(), line2: clean(b.line2), unit: clean(b.unit), city: b.city.trim(), state: clean(b.state), zip: clean(b.zip) }
        : undefined;
  }
  return next;
}

/**
 * #795 PR-2: what the fields of `patch` held on this client when the editor opened (the server's check compares them): each
 * field the patch names, with the client's value then — empty as empty (never left out: «no value» is a value to compare).
 */
export function customerWasOf(c: Customer, patch: CustomerPatch): CustomerWas {
  const all: Required<Omit<CustomerWas, "sourceId">> & Pick<CustomerWas, "sourceId"> = {
    name: c.name, firstName: c.firstName ?? "", lastName: c.lastName ?? "", companyName: c.companyName ?? "", billing: c.billing ?? null,
    taxExempt: !!c.taxExempt, taxExemptNote: c.taxExemptNote ?? "", sourceId: c.sourceId,
  };
  const was: CustomerWas = {};
  for (const k of Object.keys(all) as (keyof CustomerWas)[]) if (patch[k] !== undefined) (was as Record<string, unknown>)[k] = all[k];
  return was;
}
