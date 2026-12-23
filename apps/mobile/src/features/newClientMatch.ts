/**
 * #5119 (spec 04 §15): a client made by hand («＋ Клиент») who may be there already. The same signs as a lead's (`clientMatch`), but the
 * client is never taken silently: the person pressed «Создать», so a sure match is asked about too. The address alone or the name alone
 * does not stop anything. Pure — test/newClientMatch.test.ts.
 */
import { peopleOf } from "@/data/people";
import type { DB, ID, Property, Role } from "@/data/types";
import { sameAddress } from "@/features/clientDuplicates";
import { canServe, leadOfProspect, visibleClients } from "@/features/clients";
import { clientMatch, emailKey, phoneKey, type FoundClient, type MatchWho } from "@/features/leads";
import { formatPhoneUS } from "@/ui/inputFormat";

/** what is typed in the form: `city` is its one line («Pasadena, CA 91103») */
export type TypedClient = MatchWho & { address: string; city: string };

/** whom to ask about; none — a new client without a question. A tech is asked only about the clients he sees: the rest never count */
export function newClientMatch(db: DB, role: Role, who: TypedClient, not: readonly string[] = []): FoundClient[] {
  const { strong, both } = clientMatch(role === "tech" ? { customers: visibleClients(db, role), properties: db.properties } : db, who, not);
  return [...strong, ...both];
}

export interface SameClientPlan {
  /** nothing new for him: the reason is said, nothing is written */
  stop?: "refused" | "gone";
  /** the address of his the work goes to */
  propertyId?: ID;
  /** what was typed is not among his: it is added */
  add?: { address: string; city: string };
  /** out of the archive (the office and sales: the server lets no tech change a client) */
  activate: boolean;
  /** typed and not taken over, as it is read: a phone or an email is never written to him by itself — a family has one phone */
  left: string[];
}

/** the typed address among the client's: the street with its city and ZIP; no city typed — the street, when it is the only one */
function placeOf(mine: readonly Property[], who: TypedClient): Property | undefined {
  const line = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");
  if (who.city.trim()) return mine.find((p) => sameAddress(who, p)) ?? mine.find((p) => line(p.address) === line(who.address) && line(p.city) === line(who.city));
  const same = mine.filter((p) => line(p.address) === line(who.address) || sameAddress({ address: who.address, city: p.city, place: p.place }, p));
  return same.length === 1 ? same[0] : undefined;
}

/**
 * «Тот же клиент»: what is written to him. `goes` — an estimate or a measurement waits for him and his address; else his card just opens,
 * and then «do not service» is no stop: nothing is made for him.
 */
export function sameClientPlan(db: DB, role: Role, who: TypedClient, customerId: ID, goes: boolean): SameClientPlan {
  const c = db.customers.find((x) => x.id === customerId && !x.mergedIntoId);
  if (!c) return { stop: "gone", activate: false, left: [] };
  if (goes && !canServe(db, c.id)) return { stop: "refused", activate: false, left: [] };
  const people = peopleOf(c);
  const phones = new Set(people.flatMap((p) => p.phones.map((x) => phoneKey(x.number))));
  const emails = new Set(people.flatMap((p) => p.emails.map((x) => emailKey(x.address))));
  const left = [
    ...who.phones.map((x) => x.trim()).filter((x) => x && !phones.has(phoneKey(x))).map((x) => (/^1?\d{10}$/.test(x.replace(/\D/g, "")) ? formatPhoneUS(x) : x)),
    ...who.emails.map((x) => x.trim()).filter((x) => x && !emails.has(emailKey(x))),
  ];
  const mine = db.properties.filter((p) => p.customerId === c.id);
  const typed = { address: who.address.trim(), city: who.city.trim() };
  const own = typed.address ? placeOf(mine, who) : mine[0];
  // his card only opens: nothing is added to a client who is not served, to one that is only a lead, nor by a tech (he does not see every
  // address of a client, and cannot take a second one back)
  const quiet = !goes && (!canServe(db, c.id) || !!leadOfProspect(db, c) || role === "tech");
  const add = own || (!typed.address && !goes) || quiet ? undefined : typed;
  if (typed.address && !own && quiet) left.push([typed.address, typed.city].filter(Boolean).join(", "));
  return { propertyId: own?.id, add, activate: c.status === "archived" && role !== "tech", left };
}

