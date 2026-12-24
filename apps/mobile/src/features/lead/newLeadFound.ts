/**
 * #4841 (spec 04 §15): who is there already while a new lead is typed — by the phone, the email, the address and the name, with the SAME
 * rule as on the lead's card (`leadClientMatch`, `leadDuplicatesFor`). Nothing is linked here: the card and the first action do it, the
 * form says it ahead. Pure — test/newLeadFound.test.ts.
 */
import type { DB, ID, Lead, Role } from "@/data/types";
import { notServed } from "@/features/clients";
import { leadClientMatch, leadDuplicatesFor, type FoundClient } from "@/features/leads";

export interface TypedLead {
  phone: string;
  name: string;
  email: string;
  address: string;
  city: string;
  zip: string;
}
export interface NewLeadFound {
  /** the lead as it would be saved now: the words of the reason are made of it */
  lead: Lead;
  /** «do not service» with the phone or the email first, then the others with them, then the address or the name */
  clients: FoundClient[];
  /** other leads with the phone or the email */
  leads: Lead[];
  /** this client gets the lead by itself */
  linked?: ID;
  /** the first action will ask «Тот же клиент / Новый клиент» about `ask` */
  asks: boolean;
  ask: FoundClient[];
}

/** a ZIP being typed is no ZIP yet: «9» is not «another address» than 91101 — the block would go and come under the finger */
const wholeZip = (z: string) => (/^\d{5}(-\d{4})?$/.test(z.trim()) ? z.trim() : z.trim().match(/^(\d{5})-\d{0,3}$/)?.[1]);

/** found by the address alone: such a client is shown under the address, the others under «Кто» — beside what was typed, so the field in
 *  hand never moves */
export const byAddressOnly = (x: NewLeadFound): boolean => !x.leads.length && x.clients.length > 0 && x.clients.every((f) => f.signs.length > 0 && f.signs.every((s) => s === "address"));

export function newLeadFound(db: DB, role: Role, x: TypedLead, now = Date.now()): NewLeadFound {
  const lead: Lead = {
    id: "new-lead", name: x.name.trim(), phone: x.phone.trim(), email: x.email.trim() || undefined, address: x.address.trim() || undefined,
    city: x.city.trim(), zip: wholeZip(x.zip), sourceId: "", message: "", status: "new", receivedAt: new Date(now).toISOString(),
  } as Lead;
  const dups = leadDuplicatesFor(db, role, lead, now);
  // a tech is asked nothing and gets no hint, as on the card
  const m = role === "tech" ? undefined : leadClientMatch(db, lead);
  const ruled = m ? [...m.found, ...m.ask.filter((f) => !m.found.includes(f)), ...m.hints.filter((f) => !m.found.includes(f))] : [];
  const seen = new Set(ruled.map((f) => f.customer.id));
  // an office's phone is no sign by itself (CROWD), yet the clients with it are shown, as on the card
  const all = [...ruled, ...dups.customers.filter((c) => !seen.has(c.id)).map((customer): FoundClient => ({ customer, signs: [] }))];
  // the order of the card: a namesake who is not served does not stand over the client himself
  const first = new Set(notServed(dups.customers).map((c) => c.id));
  const same = new Set(dups.customers.map((c) => c.id));
  const rank = (f: FoundClient) => (first.has(f.customer.id) ? 0 : same.has(f.customer.id) ? 1 : 2);
  return {
    lead,
    clients: [0, 1, 2].flatMap((n) => all.filter((f) => rank(f) === n)),
    leads: dups.leads,
    linked: m?.act === "link" ? m.customer?.id : undefined,
    asks: m?.act === "ask",
    ask: m?.ask ?? [],
  };
}
