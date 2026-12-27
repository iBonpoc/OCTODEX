/**
 * #5511: whom a new measurement is for, by the way in (`/module/gutters/new?customer=` / `?lead=`, or a row of the picker). A lead of a client
 * brings the client: his addresses are asked and the measurement keeps the lead. Pure.
 */
import type { DB } from "@/data/types";

export interface NewFor {
  customerId?: string;
  leadId?: string;
}

/** null — neither is on this phone (yet): nothing is asked */
export function newMeasurementOf(db: Pick<DB, "customers" | "leads">, x: { customer?: string; lead?: string }): NewFor | null {
  const client = (id: string | null | undefined) => (id && db.customers.some((c) => c.id === id) ? id : undefined);
  const lead = x.lead ? db.leads.find((l) => l.id === x.lead) : undefined;
  if (x.lead && !lead) return null;
  const customerId = client(lead ? (lead.customerId ?? x.customer) : x.customer);
  if (!lead && !customerId) return null;
  return { ...(customerId ? { customerId } : {}), ...(lead ? { leadId: lead.id } : {}) };
}
