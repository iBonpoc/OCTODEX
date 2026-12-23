import { describe, expect, it } from "vitest";
import { remindHref } from "../src/features/attentionRemind";
import type { DB } from "../src/data/types";

/** #5126: «Напомнить» of «Требует внимания» only where the record's send window really opens */
const db = (estimate: object, customer: object = { phone: "1" }) =>
  ({ customers: [{ id: "c", ...customer }], estimates: [{ id: "e", customerId: "c", status: "sent", ...estimate }], invoices: [{ id: "i", customerId: "c" }], jobs: [] }) as unknown as DB;
const doc = { doc: { options: [{ id: "o" }] } };

describe("remindHref", () => {
  it("an invoice: the office reminds, a technician does not, nobody without a phone or an e-mail", () => {
    expect(remindHref(db({}), "director", { kind: "overdue", refId: "i" })).toBe("/invoice/i?remind=1");
    expect(remindHref(db({}), "tech", { kind: "overdue", refId: "i" })).toBeUndefined();
    expect(remindHref(db({}, {}), "director", { kind: "overdue", refId: "i" })).toBeUndefined();
  });
  it("an estimate without a document has no send window", () => {
    expect(remindHref(db({}), "director", { kind: "estimate", refId: "e" })).toBeUndefined();
    expect(remindHref(db(doc, {}), "director", { kind: "estimate", refId: "e" })).toBeUndefined();
  });
  it("other reasons are opened, not reminded", () => {
    expect(remindHref(db(doc), "director", { kind: "jobDone", refId: "e" })).toBeUndefined();
  });
});
