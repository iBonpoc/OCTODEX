/**
 * Whose and where, in the head of every Gutters document — the client's drawing, the crew's cut, the shop drawings, the
 * supplier's order (founder 18.11, #2159: «нет адреса, кому принадлежит»; «если это черновик, то тоже нужно обозначить»):
 * the lead's or the client's name and the job's address (the client's property; else the lead's own address). A
 * measurement tied to nobody is «Черновик · без адреса» in the document's language — never an empty head.
 */
import type { DB } from "@/data/types";
import type { MeasurementRow } from "./canvas/model";

export interface DocWho {
  /** the lead's or the client's name; for a draft — «Черновик · без адреса» */
  who: string;
  /** the job's address, one line; none for a draft or a lead without one */
  address?: string;
  draft: boolean;
}

/**
 * The one-line address from its parts (#4867: «…, CA 91367, CA 91367»): a street that already carries the town / state / ZIP, or a town line that
 * repeats a piece of it, said the piece twice. Pieces (between commas) are compared without case and spacing; the first one stays, in its place. Whole pieces only: «Northridge CA 91367» (no comma) and «Northridge, CA 91367» are not the same piece.
 */
export function joinAddress(...xs: (string | undefined)[]): string | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    for (const part of (x ?? "").split(",")) {
      const t = part.trim().replace(/\s+/g, " ");
      const key = t.toLowerCase();
      if (!t || seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
  }
  return out.join(", ") || undefined;
}

const line = joinAddress;

export function docWho(db: Pick<DB, "leads" | "properties" | "customers">, m: Pick<MeasurementRow, "leadId" | "propertyId">, draftWord: string): DocWho {
  const lead = m.leadId ? db.leads.find((l) => l.id === m.leadId) : undefined;
  const prop = m.propertyId ? db.properties.find((p) => p.id === m.propertyId) : undefined;
  const client = prop ? db.customers.find((c) => c.id === prop.customerId) : undefined;
  const name = lead?.name?.trim() || client?.name?.trim();
  const address = prop ? line(prop.address, prop.city) : lead ? line(lead.address, lead.city) : undefined;
  if (!name && !address) return { who: draftWord, draft: true };
  return { who: name ?? draftWord, ...(address ? { address } : {}), draft: false };
}
