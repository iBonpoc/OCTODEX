import { describe, expect, it } from "vitest";
import { queueWhat } from "../src/data/queueWhat";
import type { Op } from "../src/cloud/ops";
import type { DB } from "../src/data/types";

const db = {
  customers: [{ id: "c1", name: "Sarah Mitchell" }],
  leads: [{ id: "l1", name: "John Doe" }],
  jobs: [{ id: "j1", customerId: "c1" }],
  visits: [{ id: "v1", jobId: "j1" }],
  estimates: [],
  invoices: [{ id: "i1", customerId: "c1" }],
  properties: [],
} as unknown as DB;
const what = (op: object) => queueWhat(op as Op, db);

describe("#5362: whom a waiting change is about and its sum", () => {
  it("the name the change carries", () => {
    expect(what({ k: "lead.add", id: "new", name: "Ann Lee" })).toEqual({ of: "Ann Lee" });
  });
  it("through the record it points at: the lead, the client of an invoice, the visit's job", () => {
    expect(what({ k: "lead.reply", leadId: "l1" })).toEqual({ of: "John Doe" });
    expect(what({ k: "invoice.pay", invoiceId: "i1", amountCents: 12000 })).toEqual({ of: "Sarah Mitchell", amountCents: 12000 });
    expect(what({ k: "visit.step", visitId: "v1" })).toEqual({ of: "Sarah Mitchell" });
  });
  it("nothing found: no name is guessed", () => {
    expect(what({ k: "task.save", id: "nope" })).toEqual({});
  });
});
