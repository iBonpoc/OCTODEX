/**
 * #4368: a lead / client saved with no source goes to the server with none (null) — it used to get «Website» or the company's first
 * source guessed by the queue (sourceRef). A chosen source and an older build's source name go as before.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const rows: { table: string; row: Record<string, unknown> }[] = [];
const reads: string[] = [];
const chain = (table: string): Record<string, unknown> => {
  const done = Promise.resolve({ data: null, error: null });
  const c: Record<string, unknown> = {
    upsert: (row: Record<string, unknown>) => { rows.push({ table, row }); return done; },
    insert: (row: Record<string, unknown>) => { rows.push({ table, row }); return done; },
    then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => done.then(r, j),
  };
  for (const k of ["select", "update", "eq", "neq", "is", "in", "not", "or", "order", "limit", "range", "gt"]) c[k] = () => c;
  c.maybeSingle = () => done;
  c.single = () => done;
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => { reads.push(t); return chain(t); }, rpc: () => Promise.resolve({ data: null, error: null }) },
}));

import { applyOp } from "../src/cloud/ops";

const SRC = "11111111-1111-4111-8111-111111111111";
const row = (t: string) => rows.find((r) => r.table === t)?.row;

afterEach(() => {
  rows.length = 0;
  reads.length = 0;
});

describe("no source chosen: none on the server, nothing guessed", () => {
  it("lead.add without a source: source_id null, the company's sources are not even read", async () => {
    await applyOp({ k: "lead.add", id: "l-1", name: "Lena Park", phone: "(555) 203-4368", city: "", sourceId: "", message: "" }, "co-1", "u-1");
    expect(row("leads")).toMatchObject({ source_id: null, contact_name: "Lena Park" });
    expect(reads).not.toContain("lead_sources");
  });
  it("a client without a source (lead → client): lead_source_id null", async () => {
    await applyOp({ k: "lead.prospect", leadId: "l-1", customerId: "c-1", contactId: "k-1", propertyId: "p-1", name: "Lena Park", phone: "", sourceId: "", address: "", city: "Reno" }, "co-1", "u-1");
    expect(row("customers")).toMatchObject({ lead_source_id: null });
    expect(reads).not.toContain("lead_sources");
  });
  it("a chosen source goes as it is", async () => {
    await applyOp({ k: "lead.add", id: "l-2", name: "Ann", phone: "", city: "", sourceId: SRC, message: "" }, "co-1", "u-1");
    expect(row("leads")).toMatchObject({ source_id: SRC });
  });
});
