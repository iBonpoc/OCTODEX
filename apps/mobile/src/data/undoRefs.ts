import type { DB, ID } from "./types";

/**
 * #4841: «Вернуть» never takes a client or a property from under a record made after it. Two leads of one person: the first made the
 * hidden client, the second was linked to it — taking the first back would leave the second with a client that is not there (and its op
 * refused by the server). Then it is too late: nothing goes back. `prev` → `next` — the action, `final` — the data after the undo.
 */
export function leavesOrphans(prev: DB, next: DB, final: DB): boolean {
  const gone = (key: "customers" | "properties"): Set<ID> => {
    if (prev[key] === next[key]) return new Set();
    const before = new Set(prev[key].map((x) => x.id));
    const after = new Set(final[key].map((x) => x.id));
    return new Set(next[key].filter((x) => !before.has(x.id) && !after.has(x.id)).map((x) => x.id));
  };
  const customers = gone("customers");
  const properties = gone("properties");
  if (!customers.size && !properties.size) return false;
  const uses = (rows: readonly unknown[] | undefined) =>
    (rows ?? []).some((r) => {
      const x = r as { customerId?: ID | null; propertyId?: ID | null };
      return (!!x.customerId && customers.has(x.customerId)) || (!!x.propertyId && properties.has(x.propertyId));
    });
  return [final.properties, final.leads, final.estimates, final.jobs, final.visits, final.invoices].some(uses);
}
