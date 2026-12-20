/**
 * #4841 PR-2: a «prospect» (a person who is only a lead) is not a client in the app: the search finds the lead, not a client row.
 */
import { describe, expect, it } from "vitest";
import { searchAll } from "../src/features/search";
import { makeSeed } from "../src/data/seed";

describe("unit:prospectHidden — #4841: a prospect is a lead, not a client", () => {
  it("the search does not offer a prospect as a client; the same person active is a client", () => {
    const db = makeSeed();
    const c = db.customers.find((x) => (x.status ?? "active") === "active" && !x.mergedIntoId)!;
    const word = c.name.split(" ")[0]!;
    expect(searchAll(db, word, "director").clients.some((h) => h.id === c.id)).toBe(true);
    const hidden = { ...db, customers: db.customers.map((x) => (x.id === c.id ? { ...x, status: "prospect" as const } : x)) };
    expect(searchAll(hidden, word, "director").clients.some((h) => h.id === c.id)).toBe(false);
  });
});
