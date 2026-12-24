/**
 * #4841: the `lead.link` op (a lead goes to an existing client): no client is made; a property only when the client has none; the lead
 * gets customer_id / property_id. And `leadClientMatch` (spec 04 S3, #4841): link / ask / none, merged, archived / «do not service».
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const calls: { table: string; op: string; row: Record<string, unknown>; where?: unknown[][] }[] = [];
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
let rpcAnswer: { data: unknown; error: { code: string } | null } = { data: null, error: { code: "PGRST202" } };
/** what a read of the table answers */
let rowNow: Record<string, unknown> = {};
const chain = (table: string): Record<string, unknown> => {
  const done = Promise.resolve({ data: rowNow[table] ?? null, error: null });
  let last: (typeof calls)[number] | undefined;
  const c: Record<string, unknown> = {
    upsert: (row: Record<string, unknown>) => { calls.push({ table, op: "upsert", row }); return done; },
    insert: (row: Record<string, unknown>) => { calls.push({ table, op: "insert", row }); return done; },
    update: (row: Record<string, unknown>) => { last = { table, op: "update", row, where: [] }; calls.push(last); return c; },
    then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => done.then(r, j),
  };
  for (const k of ["select", "eq", "neq", "is", "in", "not", "or", "order", "limit"]) c[k] = (...a: unknown[]) => { last?.where?.push([k, ...a]); return c; };
  c.maybeSingle = () => done;
  c.single = () => done;
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => chain(t), rpc: (fn: string, args: Record<string, unknown>) => { rpcCalls.push({ fn, args }); return Promise.resolve(rpcAnswer); } },
}));

import { applyOp } from "../src/cloud/ops";
import { clientPropertyFor, leadClientMatch } from "../src/features/leads";
import { makeSeed } from "../src/data/seed";

afterEach(() => {
  calls.length = 0;
  rpcCalls.length = 0;
  rowNow = {};
  rpcAnswer = { data: null, error: { code: "PGRST202" } };
});

describe("lead.link → link_lead_to_client (#4932: one transaction on the server)", () => {
  it("the server has the function: one rpc with the ids, the new property and the hand flag — no table writes", async () => {
    rpcAnswer = { data: { customer_id: "c-1" }, error: null };
    await applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-9", byHand: true, newProperty: { address: "1 Main St", city: "Reno", state: "nv" } }, "co-1", "u-1");
    expect(rpcCalls).toEqual([{ fn: "link_lead_to_client", args: { p_lead_id: "l-1", p_customer_id: "c-1", p_property_id: "p-9", p_new_property: { address: "1 Main St", city: "Reno", state: "nv", zip: null }, p_by_hand: true } }]);
    expect(calls).toEqual([]);
  });
  it("the automatic link is not by hand; an existing property sends no new one", async () => {
    rpcAnswer = { data: {}, error: null };
    await applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-1" }, "co-1", "u-1");
    expect(rpcCalls[0]!.args).toMatchObject({ p_by_hand: false, p_new_property: null, p_property_id: "p-1" });
  });
  it("a refusal of the server (not a missing function) is the op's failure — nothing is written the old way", async () => {
    rpcAnswer = { data: null, error: { code: "22023" } };
    await expect(applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-1" }, "co-1", "u-1")).rejects.toBeTruthy();
    expect(calls).toEqual([]);
  });
});

describe("lead.link (a server before the function: the two writes as before)", () => {
  it("only the lead is updated when the client has a property; no customer, no contact is made", async () => {
    await applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-1" }, "co-1", "u-1");
    expect(calls.some((x) => x.table === "customers" || x.table === "contacts" || x.table === "properties")).toBe(false);
    expect(calls.find((x) => x.table === "leads")).toMatchObject({ op: "update", row: { customer_id: "c-1", property_id: "p-1" } });
  });
  it("a property is made for a client without one (the lead's street, city, state, ZIP), then the lead is linked", async () => {
    await applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-9", newProperty: { address: "1 Main St", city: "Reno", state: "nv", zip: "89501" } }, "co-1", "u-1");
    expect(calls.find((x) => x.table === "properties")?.row).toMatchObject({ id: "p-9", customer_id: "c-1", address_line1: "1 Main St", address_city: "Reno", address_state: "NV", address_zip: "89501" });
    expect(calls.some((x) => x.table === "customers")).toBe(false);
    expect(calls.find((x) => x.table === "leads")?.row).toMatchObject({ customer_id: "c-1", property_id: "p-9" });
  });
});

describe("#4841: what «Тот же клиент» writes on the server", () => {
  const where = (table: string) => calls.filter((x) => x.table === table && x.op === "update").map((x) => x.where);
  it("out of the archive — only from the archive: «не обслуживаем» set meanwhile is never taken off", async () => {
    calls.length = 0;
    await applyOp({ k: "customer.status", id: "c-1", status: "active", from: "archived" }, "co-1", "u-1");
    expect(where("customers")).toEqual([[["eq", "id", "c-1"], ["eq", "status", "archived"]]]);
    calls.length = 0;
    await applyOp({ k: "customer.status", id: "c-1", status: "active" }, "co-1", "u-1");
    expect(where("customers")).toEqual([[["eq", "id", "c-1"]]]);
  });
  it("a win never moves a lead another phone has linked to someone else", async () => {
    calls.length = 0;
    await applyOp({ k: "lead.convert", leadId: "l-1", needCustomer: false, customerId: "c-1", contactId: "k-1", propertyId: "p-1", noteId: "n-1", name: "Ana", phone: "(555) 010-0100", sourceId: "", address: "1 Main St", city: "Reno", note: "ok" }, "co-1", "u-1");
    expect(where("leads")[0]).toContainEqual(["or", "customer_id.is.null,customer_id.eq.c-1"]);
  });
  it("a lead that is another client's by now stays his — the win is kept, and so is the client an offline estimate waits for", async () => {
    const base = { leadId: "l-1", customerId: "c-1", contactId: "k-1", propertyId: "p-1", name: "Ana", phone: "(555) 010-0100", sourceId: "", address: "1 Main St", city: "Reno" };
    calls.length = 0;
    await applyOp({ k: "lead.convert", ...base, needCustomer: true, noteId: "n-1", note: "ok" }, "co-1", "u-1");
    expect(calls.filter((x) => x.table === "leads").at(-1)).toMatchObject({ row: { status: "won", won_via: "manual" }, where: [["eq", "id", "l-1"], ["neq", "customer_id", "c-1"], ["not", "status", "in", "(won,lost,declined,archived)"]] });
    calls.length = 0;
    await applyOp({ k: "lead.prospect", ...base }, "co-1", "u-1");
    expect(calls.map((x) => x.table)).toEqual(expect.arrayContaining(["customers", "properties"]));
    expect(where("leads")).toEqual([[["eq", "id", "l-1"], ["or", "customer_id.is.null,customer_id.eq.c-1"]]]);
  });
});

describe("#5152: two phones link one lead at once", () => {
  const link = { k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-1", byHand: true, activate: true } as const;
  const wins = { k: "lead.convert", leadId: "l-1", needCustomer: false, customerId: "c-1", contactId: "k-1", propertyId: "p-1", noteId: "n-1", name: "Ana", phone: "(555) 010-0100", sourceId: "", address: "1 Main St", city: "Reno", note: "ok" } as const;
  const customers = () => calls.filter((x) => x.table === "customers" && x.op === "update");
  it("the link is refused — the archived client is not woken", async () => {
    rpcAnswer = { data: null, error: { code: "22023" } };
    await expect(applyOp({ ...link }, "co-1", "u-1")).rejects.toBeTruthy();
    expect(customers()).toEqual([]);
  });
  it("the link is written — he is active, only from the archive («не обслуживаем» set meanwhile stays); without `activate` nobody is touched", async () => {
    rpcAnswer = { data: {}, error: null };
    await applyOp({ ...link }, "co-1", "u-1");
    expect(customers()).toMatchObject([{ row: { status: "active" }, where: [["eq", "id", "c-1"], ["eq", "status", "archived"]] }]);
    calls.length = 0;
    await applyOp({ ...link, activate: undefined }, "co-1", "u-1");
    expect(customers()).toEqual([]);
  });
  it("a server before the function: the lead taken by another stays his and nobody is woken; written — the same, after the lead", async () => {
    await applyOp({ ...link }, "co-1", "u-1");
    expect(calls.map((x) => x.table)).toEqual(["leads"]);
    expect(calls[0]!.where).toContainEqual(["or", "customer_id.is.null,customer_id.eq.c-1"]);
    calls.length = 0;
    rowNow = { leads: [{ id: "l-1" }] };
    await applyOp({ ...link }, "co-1", "u-1");
    expect(calls.map((x) => x.table)).toEqual(["leads", "customers"]);
  });
  it("the win's note and «active» go to the client the lead has, not to the one this phone meant", async () => {
    rowNow = { leads: { customer_id: "c-other" } };
    await applyOp({ ...wins }, "co-1", "u-1");
    expect(calls.find((x) => x.table === "notes")?.row).toMatchObject({ id: "n-1", subject_id: "c-other" });
    expect(customers().map((x) => x.where)).toEqual([[["eq", "id", "c-other"], ["eq", "status", "prospect"]]]);
  });
  it("nobody was first: as before", async () => {
    rowNow = { leads: { customer_id: "c-1" } };
    await applyOp({ ...wins }, "co-1", "u-1");
    expect(calls.find((x) => x.table === "notes")?.row).toMatchObject({ subject_id: "c-1" });
  });
});

describe("leadClientMatch (spec 04 S3, #4841)", () => {
  const world = () => {
    const db = makeSeed();
    const client = db.customers.find((c) => c.phone && !c.mergedIntoId)!;
    const lead = { ...db.leads.find((l) => !l.customerId)!, phone: client.phone, email: undefined, phone2: undefined, people: undefined, customerId: undefined };
    return { db, client, lead };
  };
  it("one client by the phone and the same name, in any format: linkable; another name, or only a part of it in common — asked (director, 23.12)", () => {
    const { db, client, lead } = world();
    const fmt = { ...lead, name: client.name, phone: `+1 ${client.phone.replace(/\D/g, "").slice(-10)}` };
    expect(leadClientMatch(db, { ...fmt, name: "Zed Unrelated" })).toMatchObject({ act: "ask" });
    expect(leadClientMatch(db, { ...fmt, name: client.name.toUpperCase() })).toMatchObject({ act: "link" });
    expect(leadClientMatch(db, { ...fmt, name: `${client.name.split(" ")[0]} Someone` })).toMatchObject({ act: "ask" });
    expect(leadClientMatch(db, fmt)).toMatchObject({ act: "link", customer: { id: client.id } });
  });
  it("none: a phone nobody has; a lead that already has a client", () => {
    const { db, lead } = world();
    expect(leadClientMatch(db, { ...lead, phone: "(555) 000-9999", name: "Zed Unrelated", address: undefined })).toEqual({ act: "none", found: [], ask: [], hints: [] });
    expect(leadClientMatch(db, { ...lead, customerId: "c-x" })).toEqual({ act: "none", found: [], ask: [], hints: [] });
  });
  it("archived or «do not service»: found, but not linkable by itself", () => {
    const { db, client, lead: lead0 } = world();
    const lead = { ...lead0, name: client.name };
    for (const status of ["archived", "do_not_service"] as const) {
      const d = { ...db, customers: db.customers.map((c) => (c.id === client.id ? { ...c, status } : c)) };
      expect(leadClientMatch(d, lead)).toMatchObject({ act: "ask" });
    }
  });
  it("a merged card is not a client; two clients with the phone: many", () => {
    const { db, client, lead } = world();
    const other = db.customers.find((c) => c.id !== client.id && !c.mergedIntoId)!;
    const merged = { ...db, customers: db.customers.map((c) => (c.id === client.id ? { ...c, mergedIntoId: other.id } : c)) };
    expect(leadClientMatch(merged, lead)).toMatchObject({ act: "none" });
    const two = { ...db, customers: db.customers.map((c) => (c.id === other.id ? { ...c, phone: client.phone, people: undefined } : c)) };
    expect(leadClientMatch(two, lead)).toMatchObject({ act: "ask", ask: [{}, {}] });
  });
  it("the property: the lead's street first, else the client's first, else none", () => {
    const { db, client } = world();
    const mine = db.properties.filter((p) => p.customerId === client.id);
    expect(clientPropertyFor(db, client.id, { address: mine[0]!.address, city: "" })?.id).toBe(mine[0]!.id);
    // another street: none (a new property is made — a visit never goes to another address); no street at all: the first
    expect(clientPropertyFor(db, client.id, { address: "1 Nowhere Rd", city: "" })).toBeUndefined();
    expect(clientPropertyFor(db, client.id, { address: "", city: "" })?.id).toBe(mine[0]!.id);
    expect(clientPropertyFor({ ...db, properties: [] }, client.id, { address: "x", city: "" })).toBeUndefined();
  });
});

describe("#5058: the request's language reaches the client's row on the server", () => {
  const made = { leadId: "l-1", customerId: "c-1", contactId: "k-1", propertyId: "p-1", name: "Ana", phone: "(555) 010-0100", sourceId: "", address: "1 Main St", city: "Reno", language: "es" as const };
  const contacts = () => calls.filter((x) => x.table === "contacts").map((x) => [x.op, x.row.preferred_language]);

  it("lead → prospect and lead → client (a new one): the contact is made with it", async () => {
    await applyOp({ k: "lead.prospect", ...made }, "co-1", "u-1");
    expect(contacts()).toEqual([["upsert", "es"]]);
    calls.length = 0;
    await applyOp({ k: "lead.convert", ...made, needCustomer: true, noteId: "n-1", note: "Signed (test)" }, "co-1", "u-1");
    expect(contacts()).toEqual([["upsert", "es"]]);
  });
  it("#5062: an existing client (the link, by rpc or by the old two writes): the phone writes nothing on the person — the server hands the language on (T5062)", async () => {
    for (const answer of [{ data: {}, error: null }, { data: null, error: { code: "PGRST202" } }]) {
      rpcAnswer = answer;
      calls.length = 0;
      await applyOp({ k: "lead.link", leadId: "l-1", customerId: "c-1", propertyId: "p-1" }, "co-1", "u-1");
      expect(contacts()).toEqual([]);
    }
  });
  it("won by hand at a client the lead has already: nothing on the person — «как у компании» chosen since stays", async () => {
    await applyOp({ k: "lead.convert", ...made, needCustomer: false, noteId: "n-1", note: "Signed (test)" }, "co-1", "u-1");
    expect(contacts()).toEqual([]);
  });
});
