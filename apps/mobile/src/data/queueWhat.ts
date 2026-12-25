/* What a waiting change is about (#5362): the name a person knows it by and its sum — for the rows of the sync sheet. Pure:
 * test/queueWhat.test.ts. Nothing is guessed: no name found — no name (the row says the kind of change). */
import type { Op } from "@/cloud/ops";
import type { DB } from "./types";

type Rec = { id: string; name?: string; title?: string; number?: string | number; customerId?: string; jobId?: string; leadId?: string };
const ID_FIELDS = ["id", "customerId", "leadId", "jobId", "visitId", "invoiceId", "estimateId", "expenseId", "propertyId", "keepId"] as const;
const AMOUNT_FIELDS = ["amountCents", "totalCents", "depositCents"] as const;

export function queueWhat(op: Op, db: DB): { of?: string; amountCents?: number } {
  const o = op as unknown as Record<string, unknown>;
  const lists = [db.customers, db.leads, db.jobs, db.visits, db.estimates, db.invoices, db.properties] as unknown as (Rec[] | undefined)[];
  const find = (id: unknown): Rec | undefined => {
    if (typeof id !== "string") return undefined;
    for (const l of lists) {
      const hit = l?.find((x) => x.id === id);
      if (hit) return hit;
    }
    return undefined;
  };
  const nameOf = (r: Rec | undefined): string | undefined => {
    if (!r) return undefined;
    const client = r.customerId ? db.customers.find((c) => c.id === r.customerId)?.name : undefined;
    if (client) return client;
    if (r.name) return r.name;
    // a visit's payment or photo: through its job
    return r.jobId ? nameOf(find(r.jobId) as Rec | undefined) : undefined;
  };
  const own = typeof o.name === "string" && o.name ? o.name : undefined;
  const named = own ?? ID_FIELDS.map((f) => nameOf(find(o[f]))).find(Boolean) ?? (typeof o.title === "string" && o.title ? o.title : undefined);
  const amount = AMOUNT_FIELDS.map((f) => o[f]).find((v): v is number => typeof v === "number" && v > 0);
  return { ...(named ? { of: named } : {}), ...(amount != null ? { amountCents: amount } : {}) };
}
