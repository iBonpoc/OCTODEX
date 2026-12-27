/**
 * #5509: the addresses a lead's card gives a module: the lead's own and, when the lead is a client's, every address of that client — a general
 * contractor is one client with many houses. A tech gets the lead's own address only: his rights do not grow here. Pure.
 */
import type { DB, Role } from "@/data/types";
import type { PlaceAddress, PlaceCtx } from "./registry";

export function leadPlaces(db: Pick<DB, "properties" | "leads">, role: Role, ctx: Pick<PlaceCtx, "propertyId" | "customerId">): PlaceAddress[] {
  const all = role !== "tech" && !!ctx.customerId;
  return db.properties
    .filter((p) => p.id === ctx.propertyId || (all && p.customerId === ctx.customerId))
    .map((p) => ({ id: p.id, address: p.address, ...(p.city ? { city: p.city } : {}), leadIds: db.leads.filter((l) => l.propertyId === p.id).map((l) => l.id) }));
}
