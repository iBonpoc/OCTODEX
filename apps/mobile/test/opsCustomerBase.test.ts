/**
 * #795 PR-2: a client's fields and a client's / lead's people edited on an older copy never silently write over another
 * phone's edit. Not row_version (the server's own writes move it) — the op carries what it was edited FROM: the client's
 * fields (`was`) and the people list (`base`); the server (update_customer_checked, save_*_people with p_base) refuses a
 * field / list changed meanwhile — 40001 + row_version_conflict — and the phone shows a card at once.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const writes: { table: string; kind: string; row?: unknown }[] = [];
const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let rpcError: Record<string, unknown>[] = [];
const chain = (table: string): Record<string, unknown> => {
  const c: Record<string, unknown> = { then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(r, j) };
  for (const k of ["insert", "upsert", "update", "delete"]) c[k] = (row?: unknown) => (writes.push({ table, kind: k, row }), c);
  for (const k of ["select", "eq", "neq", "in", "not", "is", "order", "limit", "range"]) c[k] = () => c;
  c.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => chain(t),
    rpc: (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      const error = rpcError.shift() ?? null;
      return Promise.resolve({ data: null, error, status: error ? 400 : 200 });
    },
  },
}));
import { applyOp, customerChecked, PermanentError, type Op } from "../src/cloud/ops";
import { rejectedOf } from "../src/data/outboxRejected";
import { classify } from "../src/data/outboxRetry";
import { customerWasOf } from "../src/data/customerPatch";
import { peopleBaseOf } from "../src/data/people";
import type { Customer, Person } from "../src/data/types";

const OLD_SERVER = { code: "PGRST202", message: "Could not find the function" };
const CONFLICT = { code: "40001", message: "the client was changed on another phone", hint: "row_version_conflict" };
const P1 = "c7580000-0000-4000-8000-000000000001";
const ann: Person = { id: P1, name: "Ann", role: "main", phones: [{ number: "+18185550758", label: "mobile", primary: true }], emails: [] };
const client = { id: "c-1", name: "Ann Lee", firstName: "Ann", lastName: "Lee", balanceCents: 0, phone: "", sourceId: "" } as unknown as Customer;
beforeEach(() => {
  writes.length = 0;
  rpcs.length = 0;
  rpcError = [];
});

describe("unit:opsCustomerBase — #795 PR-2", () => {
  it("only the fields the edit changed go, each with what it held at the opening (another phone's other field stays)", () => {
    const patch = { name: "Ann Lee", firstName: "Bea", lastName: "Lee", companyName: "", billing: null, taxExempt: true, taxExemptNote: "Resale" };
    const op = { k: "customer.update", id: "c-1", ...patch, was: customerWasOf(client, patch) } as Extract<Op, { k: "customer.update" }>;
    const { set, was } = customerChecked(op);
    expect(set).toEqual({ first_name: "Bea", tax_exempt: true, tax_exempt_note: "Resale" });
    expect(was).toEqual({ first_name: "Ann", tax_exempt: false, tax_exempt_note: null });
  });
  it("an edit that knows its opening goes through update_customer_checked — no direct write (red before #795: a PATCH over)", async () => {
    const patch = { firstName: "Bea" };
    await applyOp({ k: "customer.update", id: "c-1", ...patch, was: customerWasOf(client, patch) }, "co-1", "u-1");
    expect(rpcs).toEqual([{ fn: "update_customer_checked", args: { p_customer_id: "c-1", p_set: { first_name: "Bea" }, p_was: { first_name: "Ann" } } }]);
    expect(writes).toEqual([]);
  });
  it("nothing changed against the opening: nothing is sent", async () => {
    const patch = { firstName: "Ann", lastName: "Lee" };
    await applyOp({ k: "customer.update", id: "c-1", ...patch, was: customerWasOf(client, patch) }, "co-1", "u-1");
    expect(rpcs).toEqual([]);
    expect(writes).toEqual([]);
  });
  it("another phone changed the field: refused for good, a card «Клиента изменили на другом телефоне»", async () => {
    rpcError = [CONFLICT];
    const op: Op = { k: "customer.update", id: "c-1", firstName: "Bea", was: { firstName: "Ann" } };
    const e = await applyOp(op, "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    expect(e).toBeInstanceOf(PermanentError);
    expect(classify(e)).toBe("refusal");
    const card = rejectedOf({ id: "q1", op, at: "", tries: 0 }, "x", Date.parse("2026-12-17T12:00:00Z"), { userId: "u-1", companyId: "co-1" }, (e as PermanentError).hint);
    expect(card).toMatchObject({ what: "client", href: "/client/c-1", labelKey: "client.rej.changedMeanwhile", reason: "client_changed_meanwhile" });
  });
  it("a server before the migration (PGRST202): the direct write as before; an op of an older build (no `was`) — as before", async () => {
    rpcError = [OLD_SERVER];
    await applyOp({ k: "customer.update", id: "c-1", firstName: "Bea", was: { firstName: "Ann" } }, "co-1", "u-1");
    expect(writes.map((w) => `${w.table}:${w.kind}`)).toEqual(["customers:update"]);
    writes.length = 0;
    rpcs.length = 0;
    await applyOp({ k: "customer.update", id: "c-1", firstName: "Cy" }, "co-1", "u-1");
    expect(rpcs).toEqual([]);
    expect(writes).toEqual([{ table: "customers", kind: "update", row: { first_name: "Cy" } }]);
  });
  it("people with the list they were made from: the 3-argument save; none — the 2-argument one; an old server — the 2-argument", async () => {
    await applyOp({ k: "customer.people", id: "c-1", people: [ann], base: [] }, "co-1", "u-1");
    await applyOp({ k: "lead.people", id: "l-1", people: [ann], base: [ann] }, "co-1", "u-1");
    await applyOp({ k: "customer.people", id: "c-1", people: [ann] }, "co-1", "u-1");
    expect(rpcs).toEqual([
      { fn: "save_customer_people", args: { p_customer_id: "c-1", p_people: [ann], p_base: [] } },
      { fn: "save_lead_people", args: { p_lead_id: "l-1", p_people: [ann], p_base: [ann] } },
      { fn: "save_customer_people", args: { p_customer_id: "c-1", p_people: [ann] } },
    ]);
    rpcs.length = 0;
    rpcError = [OLD_SERVER];
    await applyOp({ k: "customer.people", id: "c-1", people: [ann], base: [] }, "co-1", "u-1");
    expect(rpcs.map((r) => Object.keys(r.args).length)).toEqual([3, 2]);
  });
  it("a lead's people changed on another phone: a card on the lead", async () => {
    rpcError = [CONFLICT];
    const op: Op = { k: "lead.people", id: "l-1", people: [ann], base: [] };
    const e = await applyOp(op, "co-1", "u-1").then(() => undefined, (x: unknown) => x);
    const card = rejectedOf({ id: "q2", op, at: "", tries: 0 }, "x", Date.parse("2026-12-17T12:00:00Z"), { userId: "u-1", companyId: "co-1" }, (e as PermanentError).hint);
    expect(card).toMatchObject({ href: "/lead/l-1", labelKey: "client.rej.changedMeanwhileLead", reason: "lead_changed_meanwhile" });
  });
  it("a base is only a list the server gave: peopleOf's stand-in id («<client>-main») is no base — no false conflict", () => {
    expect(peopleBaseOf([ann])).toEqual([ann]);
    expect(peopleBaseOf([{ ...ann, id: "c-1-main" }])).toBeUndefined();
    expect(peopleBaseOf(undefined)).toBeUndefined();
    expect(peopleBaseOf([])).toBeUndefined();
  });
});
