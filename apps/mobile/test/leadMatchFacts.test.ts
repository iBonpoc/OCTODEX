import { describe, expect, it } from "vitest";
import type { Customer, DB } from "@/data/types";
import { linkedMeanwhile, matchFacts } from "@/features/lead/matchFacts";

const client = { id: "c1", name: "Maria Lopez", status: "do_not_service", statusReason: " Unpaid invoices " } as unknown as Customer;
const base = (visits: unknown[]) =>
  ({
    me: "t1",
    customers: [client],
    properties: [{ id: "p1", customerId: "c1", address: "12 Oak St", city: "Pasadena, CA 91101" }],
    jobs: [{ id: "j1", customerId: "c1", propertyId: "p1", title: "Gutter cleaning" }],
    visits,
    leads: [{ id: "l1", name: "Zed" }, { id: "l2", name: "Zed", customerId: "c1" }],
  }) as unknown as DB;

describe("#4841 what a found client's card says to this person", () => {
  it("the office: address, last job, reason", () => {
    expect(matchFacts(base([]), { role: "director", mode: "demo" }, client)).toEqual({ who: ["12 Oak St, Pasadena", "Gutter cleaning"], reason: "Unpaid invoices", mayOpen: true });
  });
  it("a tech with no visit of this client: nothing of another's", () => {
    expect(matchFacts(base([]), { role: "tech", mode: "demo" }, client)).toEqual({ who: [], reason: undefined, mayOpen: false });
  });
  it("a tech on his own client: as on the client's card", () => {
    const db = base([{ id: "v1", jobId: "j1", techId: "t1", assigneeIds: ["t1"] }]);
    expect(matchFacts(db, { role: "tech", mode: "demo" }, client)).toEqual({ who: ["12 Oak St, Pasadena", "Gutter cleaning"], reason: "Unpaid invoices", mayOpen: true });
  });
});

describe("#4841 the lead got its client while the question waited", () => {
  it("says whose it is now", () => {
    expect(linkedMeanwhile(base([]), "l2")).toBe("Maria Lopez");
    expect(linkedMeanwhile(base([]), "l1")).toBeUndefined();
  });
});
