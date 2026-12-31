/** unit:leadWords (#5091) — «что нужно клиенту»: one text from the three fields, and what the window writes back. */
import { describe, expect, it } from "vitest";
import { leadScope, leadWords, leadWordsPatch, leadWordsShort } from "../src/features/lead/leadWords";
import { filterLeads } from "../src/features/leads";
import { searchAll } from "../src/features/search";
import { makeSeed } from "../src/data/seed";
import type { DB, Lead } from "../src/data/types";

const catalog = [{ id: "i1", name: "Gutter cleaning" }];

describe("leadWords", () => {
  it("message → service → the item's name, without repeats", () => {
    expect(leadWords({ message: "The corner leaks", service: "Replace gutters", serviceItemId: "i1" }, catalog)).toBe("The corner leaks\nReplace gutters\nGutter cleaning");
    expect(leadWords({ message: "Gutter cleaning", service: " gutter  cleaning ", serviceItemId: "i1" }, catalog)).toBe("Gutter cleaning");
    expect(leadWords({ message: "", service: undefined, serviceItemId: "gone" }, catalog)).toBe("");
    expect(leadWordsShort({ message: "  ", service: "Replace\ngutters" }, catalog)).toBe("Replace gutters");
  });
  it("an untouched text writes nothing; a changed one goes to message and clears the old two", () => {
    expect(leadWordsPatch("a\nb", "a\nb ")).toEqual({});
    expect(leadWordsPatch("a\nb", "c")).toEqual({ message: "c", service: undefined, serviceItemId: undefined });
    expect(Object.keys(leadWordsPatch("a", ""))).toEqual(["message", "service", "serviceItemId"]);
  });
  it("the leads' search finds a lead by the client's words", () => {
    const l = { id: "l1", name: "Nora", phone: "", city: "", status: "new", sourceId: "", message: "the corner leaks", receivedAt: "2026-01-01T10:00:00Z", serviceItemId: "i1" } as unknown as Lead;
    const db = { leads: [l], catalog, me: "m", customers: [], visits: [], tasks: [], estimates: [], activities: [], members: [], jobs: [] } as never;
    expect(filterLeads(db, "director", { filter: "closed", q: "corner" }).length + filterLeads(db, "director", { filter: "open", q: "corner" }).length).toBe(1);
    expect(filterLeads(db, "director", { filter: "open", q: "cleaning" })).toHaveLength(1);
  });
  it("the booked visit's scope: the same words, none — empty", () => {
    expect(leadScope({ message: "", service: "Replace gutters" }, catalog)).toEqual(["Replace gutters"]);
    expect(leadScope({ message: "" }, catalog)).toEqual([]);
  });
  it("«Искать везде» finds a lead by the client's words", () => {
    const db = makeSeed() as DB;
    db.leads = db.leads.map((l) => (l.id === "l1" ? { ...l, message: "", service: "zebra crossing paint" } : l));
    const hits = searchAll(db, "zebra", "director").leads;
    expect(hits.map((h) => [h.id, h.why.kind])).toEqual([["l1", "words"]]);
  });
});
