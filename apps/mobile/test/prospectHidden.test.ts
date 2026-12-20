/**
 * #4841 PR-2: a «prospect» (a person who is only a lead) is not a client in the app: the search finds the lead, not a client row.
 */
import { describe, expect, it } from "vitest";
import { searchAll } from "../src/features/search";
import { pickRows } from "../src/features/clientPick";
import { leadOfProspect } from "../src/features/clients";
import { makeSeed } from "../src/data/seed";

describe("unit:prospectHidden — #4841: a prospect is a lead, not a client", () => {
  it("the search does not offer a prospect as a client; the same person active is a client", () => {
    const db = makeSeed();
    const c = db.customers.find((x) => (x.status ?? "active") === "active" && !x.mergedIntoId)!;
    const word = c.name.split(" ")[0]!;
    expect(searchAll(db, word, "director").clients.some((h) => h.id === c.id)).toBe(true);
    const lead = db.leads.find((l) => !l.customerId)!;
    const hidden = {
      ...db,
      customers: db.customers.map((x) => (x.id === c.id ? { ...x, status: "prospect" as const } : x)),
      leads: db.leads.map((l) => (l.id === lead.id ? { ...l, customerId: c.id } : l)),
    };
    expect(searchAll(hidden, word, "director").clients.some((h) => h.id === c.id)).toBe(false);
  });
  it("the client pick: the prospect is its lead's row, not a client row; a prospect with no lead stays a client", () => {
    const db = makeSeed();
    const words = { client: "C", lead: "L", recent: "R" };
    const c = db.customers.find((x) => (x.status ?? "active") === "active" && !x.mergedIntoId && db.properties.some((p) => p.customerId === x.id))!;
    const lead = db.leads.find((l) => !l.customerId)!;
    const before = pickRows(db, { leads: true, now: Date.now(), words });
    expect(before.some((r) => r.kind === "client" && r.customerId === c.id)).toBe(true);
    const hidden = {
      ...db,
      customers: db.customers.map((x) => (x.id === c.id ? { ...x, status: "prospect" as const } : x)),
      leads: db.leads.map((l) => (l.id === lead.id ? { ...l, customerId: c.id } : l)),
    };
    const rows = pickRows(hidden, { leads: true, now: Date.now(), words });
    expect(rows.some((r) => r.kind === "client" && r.customerId === c.id)).toBe(false);
    expect(rows.some((r) => r.kind === "lead" && r.leadId === lead.id)).toBe(true);
    expect(leadOfProspect(hidden, hidden.customers.find((x) => x.id === c.id)!)?.id).toBe(lead.id);
    // no lead → still a client
    const legacy = { ...db, customers: hidden.customers };
    expect(pickRows(legacy, { leads: true, now: Date.now(), words }).some((r) => r.kind === "client" && r.customerId === c.id)).toBe(true);
  });
});
