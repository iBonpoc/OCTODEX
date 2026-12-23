/**
 * #4841: what a found client's card may say to THIS person, and whether the lead got its client while the question waited. Pure —
 * test/leadMatchFacts.test.ts. A tech reads of another's client no more than the app shows him anywhere: the address as on the property
 * card (canSeeProperty), the job as on the job's (canSeeJob), the reason of «do not service» as on the client's (visibleClients).
 */
import type { Customer, DB, ID, Role } from "@/data/types";
import type { Mode } from "@/data/store";
import { canSeeJob } from "@/features/access";
import { joinAddress } from "@/features/addressLine";
import { visibleClients } from "@/features/clients";
import { canSeeProperty } from "@/features/properties";

export interface MatchFacts {
  /** the street and the city, the last job — each on a line of its own */
  who: string[];
  reason?: string;
  /** the client's card opens for him */
  mayOpen: boolean;
}

export function matchFacts(db: DB, w: { role: Role; mode: Mode }, c: Customer): MatchFacts {
  const mayOpen = visibleClients(db, w.role).some((x) => x.id === c.id);
  const at = db.properties.find((p) => p.customerId === c.id && canSeeProperty(db, w.role, p, visibleClients));
  const who = { role: w.role, mode: w.mode, me: db.me };
  const last = db.jobs.filter((j) => j.customerId === c.id && canSeeJob(db, who, j.id)).at(-1);
  // the street and the city: the state and the ZIP would push the job out of the line
  const lines = [at ? joinAddress(at.address, at.place?.city || at.city.split(",")[0]) : undefined, last?.title].filter((x): x is string => !!x);
  return { who: lines, reason: mayOpen && c.status === "do_not_service" ? c.statusReason?.trim() || undefined : undefined, mayOpen };
}

/** the client a lead has got meanwhile (the office linked it, another window) — his name; still without one — nothing */
export function linkedMeanwhile(db: Pick<DB, "leads" | "customers">, leadId: ID): string | undefined {
  const l = db.leads.find((x) => x.id === leadId);
  return l?.customerId ? (db.customers.find((c) => c.id === l.customerId)?.name ?? l.name) : undefined;
}
