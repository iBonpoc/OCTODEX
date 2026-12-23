/**
 * #4369: a new lead has a state, a ZIP and an email; the lead → client step (S3) takes the state and ZIP to the property
 * (it used to keep only the street and the city — the property got the column's default «CA» and no ZIP).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const rows: { table: string; row: Record<string, unknown> }[] = [];
const chain = (table: string): Record<string, unknown> => {
  const done = Promise.resolve({ data: null, error: null });
  const c: Record<string, unknown> = {
    upsert: (row: Record<string, unknown>) => { rows.push({ table, row }); return done; },
    insert: (row: Record<string, unknown>) => { rows.push({ table, row }); return done; },
    then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => done.then(r, j),
  };
  for (const k of ["select", "update", "eq", "neq", "is", "in", "not", "or", "order", "limit"]) c[k] = () => c;
  c.maybeSingle = () => done;
  c.single = () => done;
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => chain(t), rpc: () => Promise.resolve({ data: null, error: null }) },
}));

import { applyOp, type Op } from "../src/cloud/ops";
import { zipBad } from "../src/features/leads";

const SRC = "11111111-1111-4111-8111-111111111111";
const base = { leadId: "l-1", customerId: "c-1", contactId: "k-1", propertyId: "p-1", name: "Ann Lee", phone: "(555) 555-0100", email: "ann@example.com", sourceId: SRC, address: "1 Main St", city: "Reno" };
const property = () => rows.find((r) => r.table === "properties")?.row;

afterEach(() => {
  rows.length = 0;
});

describe("lead → client carries the state and the ZIP (S3)", () => {
  it("lead.convert: the property gets the lead's state and ZIP", async () => {
    const op: Op = { k: "lead.convert", needCustomer: true, noteId: "n-1", note: "Won", ...base, state: "nv", zip: "89501" };
    await applyOp(op, "co-1", "u-1");
    expect(property()).toMatchObject({ address_line1: "1 Main St", address_city: "Reno", address_state: "NV", address_zip: "89501" });
    expect(rows.find((r) => r.table === "contacts")?.row).toMatchObject({ email: "ann@example.com" });
  });
  it("lead.prospect (an estimate from a lead) — the same", async () => {
    await applyOp({ k: "lead.prospect", ...base, state: "AZ", zip: "85001" }, "co-1", "u-1");
    expect(property()).toMatchObject({ address_state: "AZ", address_zip: "85001" });
  });
  it("an op queued by an older build (no state / ZIP): the column's default, as before", async () => {
    await applyOp({ k: "lead.convert", needCustomer: true, noteId: "n-1", note: "Won", ...base }, "co-1", "u-1");
    expect(property()).not.toHaveProperty("address_state");
    expect(property()).not.toHaveProperty("address_zip");
  });
});

describe("zipBad (the new lead form)", () => {
  it("empty is fine (ZIP is optional); 5 digits and ZIP+4 are fine", () => {
    expect(zipBad("")).toBe(false);
    expect(zipBad("  ")).toBe(false);
    expect(zipBad("91103")).toBe(false);
    expect(zipBad("91103-1234")).toBe(false);
  });
  it("anything else is not", () => {
    expect(zipBad("9110")).toBe(true);
    expect(zipBad("911034")).toBe(true);
    expect(zipBad("CA 91103")).toBe(true);
  });
});
