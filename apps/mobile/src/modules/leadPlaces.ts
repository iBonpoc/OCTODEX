/**
 * #5509: the addresses a lead's card gives a module: the lead's own and, when the lead is a client's, every address of that client — a general
 * contractor is one client with many houses. A tech gets the lead's own address only: his rights do not grow here. Pure.
 */
import type { DB, Estimate, Role } from "@/data/types";
import type { PlaceAddress, PlaceCtx } from "./registry";

/** the estimates whose numbers a module's choice may say: the office's; a tech gets none here — his rights do not grow (#5509) */
export const seenEstimates = (db: Pick<DB, "estimates">, role: Role): readonly Estimate[] => (role === "tech" ? [] : db.estimates);

export function leadPlaces(db: Pick<DB, "properties" | "leads">, role: Role, ctx: Pick<PlaceCtx, "propertyId" | "customerId">): PlaceAddress[] {
  const all = role !== "tech" && !!ctx.customerId;
  return db.properties
    .filter((p) => p.id === ctx.propertyId || (all && p.customerId === ctx.customerId))
    .map((p) => ({ id: p.id, address: p.address, ...(p.city ? { city: p.city } : {}), leadIds: db.leads.filter((l) => l.propertyId === p.id).map((l) => l.id) }));
}
