/* What a waiting change is about (#5362): the name a person knows it by its sum and the record it opens — for the rows of the sync sheet and the cards of refusals. Pure:
 * test/queueWhat.test.ts. Nothing is guessed: no name found — no name (the row says the kind of change). */
import type { Op } from "@/cloud/ops";
import { changeHref } from "./outboxRejected";
import type { DB } from "./types";

type Rec = { id: string; name?: string; title?: string; number?: string | number; customerId?: string; jobId?: string; leadId?: string };
const ID_FIELDS = ["id", "customerId", "leadId", "jobId", "visitId", "invoiceId", "estimateId", "expenseId", "propertyId", "keepId"] as const;
const AMOUNT_FIELDS = ["amountCents", "totalCents", "depositCents"] as const;

/** the record a waiting change opens: only one that is on this device (a new one is here already, before the server has it) */
function hrefOf(op: Op, db: DB): string | undefined {
  const o = op as unknown as Record<string, string>;
  const made: Partial<Record<Op["k"], string>> = {
    "lead.add": `/lead/${o.id}`, "customer.create": `/client/${o.id}`, "job.create": `/job/${o.id}`, "estimate.add": `/estimate/${o.id}`,
    "expense.add": `/expense/${o.id}`, "invoice.issue": `/invoice/${o.id}`, "invoice.pay": `/invoice/${o.invoiceId}`,
    "payment.record": `/invoice/${o.invoiceId}`, "visit.pay": `/visit/${o.visitId}`,
  };
  const href = made[op.k] ?? changeHref(op);
  const [, screen, id] = /^\/([a-z-]+)\/([^/?]+)$/.exec(href) ?? [];
  const list: Record<string, readonly { id: string }[] | undefined> = {
    lead: db.leads, client: db.customers, job: db.jobs, estimate: db.estimates, invoice: db.invoices, visit: db.visits,
    property: db.properties, expense: db.expenses, "purchase-order": db.purchaseOrders, suppliers: db.suppliers, catalog: db.catalog,
  };
  return screen && list[screen]?.some((x) => x.id === id) ? href : undefined;
}

export function queueWhat(op: Op, db: DB): { of?: string; amountCents?: number; href?: string } {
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
  const href = hrefOf(op, db);
  return { ...(named ? { of: named } : {}), ...(amount != null ? { amountCents: amount } : {}), ...(href ? { href } : {}) };
}
