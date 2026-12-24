/** #4858 PR2: the company's ways to be paid (companies.payment_settings.methods) and the name of an «Other» payment
 *  (payments.method_label) — the shapes the server checks (20261220140000: app.pay_ways_ok, payments_method_label_check),
 *  so a save or a payment never fails there; the old keys zelle / check_payable_to stay a mirror for older phones (rule 16). */
import { afterEach, describe, expect, it, vi } from "vitest";

const inserts: { table: string; row: Record<string, unknown> }[] = [];
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
const chain = (table: string): Record<string, unknown> => {
  const done = Promise.resolve({ data: null, error: null });
  const c: Record<string, unknown> = {
    insert: (row: Record<string, unknown>) => { inserts.push({ table, row }); return done; },
    upsert: (row: Record<string, unknown>) => { inserts.push({ table, row }); return done; },
    then: (r: (v: unknown) => unknown, j?: (e: unknown) => unknown) => done.then(r, j),
  };
  for (const k of ["select", "eq", "is", "in", "order", "limit", "update"]) c[k] = () => c;
  c.maybeSingle = () => done;
  c.single = () => done;
  return c;
};
vi.mock("../src/cloud/client", () => ({
  supabase: { from: (t: string) => chain(t), rpc: (fn: string, args: Record<string, unknown>) => { rpcCalls.push({ fn, args }); return Promise.resolve({ data: { status: "paid" }, error: null }); } },
}));

import { companyFromDb, companyToDb, payWaysFrom, payWaysToDb } from "../src/cloud/companyMap";
import { applyOp, cleanMethodLabel, methodLabelArg, methodLabelToDb } from "../src/cloud/ops";
import { paymentsFromRows, visitMoneyOf } from "../src/cloud/repo";

afterEach(() => { inserts.length = 0; rpcCalls.length = 0; });

const base = { id: "c1", name: "Co", timezone: "America/Los_Angeles" };

describe("the company's ways: from the database", () => {
  it("a good list in its order; a bad way is left out, never a crash", () => {
    const { ways } = payWaysFrom([
      { id: "w1", kind: "zelle", handle: " (626) 555-0100 ", on: true },
      { id: "w2", kind: "venmo", handle: "@co", on: false },
      { id: "w3", kind: "other", label: " Binance ", handle: "ID 1", on: true },
      { id: "w4", kind: "bitcoin", on: true }, // unknown kind
      { id: "w1", kind: "paypal", on: true }, // the same id again
      { id: "w5", kind: "other", on: true }, // «Other» without its name
      { id: "w6", kind: "check", on: "yes" }, // on is not a boolean
      null,
    ]);
    expect(ways).toEqual([
      { id: "w1", kind: "zelle", handle: "(626) 555-0100", on: true },
      { id: "w2", kind: "venmo", handle: "@co", on: false },
      { id: "w3", kind: "other", label: "Binance", handle: "ID 1", on: true },
    ]);
  });
  it("no list — no ways (the old keys are the ways); at most 12", () => {
    expect(payWaysFrom(undefined)).toEqual({});
    expect(payWaysFrom({ id: "a" })).toEqual({});
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `w${i}`, kind: "zelle", on: true }));
    expect(payWaysFrom(many).ways).toHaveLength(12);
  });
  it("companyFromDb reads the list next to the old keys", () => {
    const c = companyFromDb({ ...base, payment_settings: { zelle: "a@b.co", methods: [{ id: "w1", kind: "cash_app", handle: "$co", on: true }] } }, undefined, [], []);
    expect(c.payment.zelle).toBe("a@b.co");
    expect(c.payment.ways).toEqual([{ id: "w1", kind: "cash_app", handle: "$co", on: true }]);
    expect(companyFromDb({ ...base, payment_settings: { zelle: "a@b.co" } }, undefined, [], []).payment.ways).toBeUndefined();
  });
});

describe("the company's ways: to the database", () => {
  it("no list on the phone — the old keys as typed, nothing about methods (another phone's list stays)", () => {
    const stored = { payment_settings: { methods: [{ id: "w1", kind: "venmo", handle: "@co", on: true }] } };
    const out = companyToDb(companyFromDb({ ...base, payment_settings: { zelle: "z@co.test" } }, undefined, [], []), stored) as unknown as Record<string, Record<string, unknown>>;
    expect(out.payment_settings).toMatchObject({ zelle: "z@co.test", methods: stored.payment_settings.methods });
    // an empty list is a list: nothing switched on — the mirror is empty too
    expect(payWaysToDb({ ways: [] })).toEqual({ methods: [], zelle: null, check_payable_to: null });
    expect(payWaysToDb({ zelle: " z ", checkPayableTo: "" })).toEqual({ zelle: "z", check_payable_to: null });
  });
  it("a list: sent in order, and the old keys mirror its first switched-on Zelle and check (rule 16)", () => {
    expect(
      payWaysToDb({
        zelle: "pay@co.test",
        checkPayableTo: "Co LLC",
        ways: [
          { id: "w1", kind: "zelle", handle: "off@co.test", on: false },
          { id: "w2", kind: "zelle", handle: "pay@co.test", on: true },
          { id: "w3", kind: "check", handle: "Co LLC", on: true },
          { id: "w4", kind: "paypal", on: true },
        ],
      }),
    ).toEqual({
      methods: [
        { id: "w1", kind: "zelle", on: false, handle: "off@co.test" },
        { id: "w2", kind: "zelle", on: true, handle: "pay@co.test" },
        { id: "w3", kind: "check", on: true, handle: "Co LLC" },
        { id: "w4", kind: "paypal", on: true, handle: null },
      ],
      zelle: "pay@co.test",
      check_payable_to: "Co LLC",
    });
  });
  it("what the server refuses is never sent: «Other» without a name is left out; invisible marks and length are cleaned", () => {
    const out = payWaysToDb({
      ways: [
        { id: "w1", kind: "other", label: "  ", on: true },
        { id: "w2", kind: "other", label: "Bin\u202Eance" + "x".repeat(50), handle: "ID\u200B 7", on: true },
        { id: "w3", kind: "venmo", handle: "@" + "v".repeat(200), on: true },
      ],
    });
    const m = out.methods as { id: string; label?: string; handle: string | null }[];
    expect(m.map((x) => x.id)).toEqual(["w2", "w3"]);
    expect(m[0].label).toHaveLength(40);
    expect(m[0].label).not.toMatch(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/);
    expect(m[0].handle).toBe("ID  7"); // the mark becomes a space, as the server's app.pay_text
    expect(m[1].handle).toHaveLength(120);
    expect(out.zelle).toBeNull();
  });
});

describe("the name of an «Other» payment", () => {
  it("only with «Other», one line, ≤ 40, never empty", () => {
    expect(cleanMethodLabel("other", " Binance\n ")).toBe("Binance");
    expect(cleanMethodLabel("other", "   ")).toBeUndefined();
    expect(cleanMethodLabel("venmo", "Binance")).toBeUndefined();
    expect(cleanMethodLabel("other", "y".repeat(60))).toHaveLength(40);
  });
  it("a direct insert gets the column, a server door the argument — only when there is a name (an older op: none)", () => {
    expect(methodLabelToDb("other", "Binance")).toEqual({ method_label: "Binance" });
    expect(methodLabelToDb("cash", "Binance")).toEqual({});
    expect(methodLabelToDb("other", undefined)).toEqual({});
    expect(methodLabelArg("other", "Binance")).toEqual({ p_method_label: "Binance" });
    expect(methodLabelArg("venmo", undefined)).toEqual({});
  });
});

describe("the queue sends the name", () => {
  it("payment.record / invoice.pay: method_label with «Other»; an older op without it — no column", async () => {
    await applyOp({ k: "payment.record", id: "p1", invoiceId: "i1", customerId: "c1", amountCents: 1000, method: "other", methodLabel: "Binance" }, "co", "u");
    await applyOp({ k: "invoice.pay", invoiceId: "i1", paymentId: "p2", customerId: "c1", amountCents: 1000, method: "venmo" }, "co", "u");
    await applyOp({ k: "payment.record", id: "p3", invoiceId: "i1", customerId: "c1", amountCents: 1000, method: "cash" }, "co", "u");
    const rows = inserts.filter((x) => x.table === "payments").map((x) => x.row);
    expect(rows.map((r) => [r.method, r.method_label])).toEqual([["other", "Binance"], ["venmo", undefined], ["cash", undefined]]);
    expect(rows.every((r) => r.method !== "venmo" || !("method_label" in r))).toBe(true);
  });
  it("#5303 payment.record: a technician's visit goes as visit_id; without one — no column (an older op, the office)", async () => {
    const n = inserts.length;
    for (const visitId of ["v1", undefined]) await applyOp({ k: "payment.record", id: "p9", invoiceId: "i1", customerId: "c1", amountCents: 1000, method: "cash", ...(visitId ? { visitId } : {}) }, "co", "u");
    const rows = inserts.slice(n).map((x) => x.row);
    expect(rows[0]).toMatchObject({ visit_id: "v1", received_by: "u" });
    expect(rows[1]).not.toHaveProperty("visit_id");
  });
  it("visit.pay / estimate.deposit: p_method_label only with a name (the six / three named arguments of an older op stay)", async () => {
    await applyOp({ k: "visit.pay", visitId: "v1", jobId: "j1", customerId: "c1", invoiceId: "i1", paymentId: "p1", amountCents: 500, method: "other", methodLabel: "Binance" }, "co", "u");
    await applyOp({ k: "visit.pay", visitId: "v1", jobId: "j1", customerId: "c1", invoiceId: "i1", paymentId: "p2", amountCents: 500, method: "paypal" }, "co", "u");
    const v = rpcCalls.filter((x) => x.fn === "record_visit_payment").map((x) => x.args);
    expect(v[0]).toMatchObject({ p_method: "other", p_method_label: "Binance" });
    expect(v[1]).not.toHaveProperty("p_method_label");
    expect(Object.keys(v[1]).sort()).toEqual(["p_due_date", "p_expected_cents", "p_invoice_id", "p_method", "p_payment_id", "p_visit_id"]);
  });
});

describe("rule 16: the old field typed on a screen without the list (or by an older phone) is never lost", () => {
  const stored = { ...base, payment_settings: { zelle: "pay@co.test", methods: [
    { id: "w1", kind: "zelle", handle: "pay@co.test", on: true }, { id: "w2", kind: "venmo", handle: "@co", on: true } ] } };
  const save = (edit: (c: ReturnType<typeof companyFromDb>) => void) => {
    const c = companyFromDb(stored, undefined, [], []);
    edit(c);
    return (companyToDb(c, stored) as unknown as Record<string, Record<string, unknown>>).payment_settings;
  };
  it("nothing typed — the list and the mirror as they were", () => {
    const out = save(() => {});
    expect(out.zelle).toBe("pay@co.test");
    expect(out.methods).toEqual([
      { id: "w1", kind: "zelle", on: true, handle: "pay@co.test" }, { id: "w2", kind: "venmo", on: true, handle: "@co" },
    ]);
  });
  it("a new Zelle typed — the list's Zelle gets it (the page /p/ shows the new one)", () => {
    const out = save((c) => { c.payment.zelle = "new@co.test"; });
    expect(out.zelle).toBe("new@co.test");
    expect((out.methods as { id: string; handle: string }[])[0]).toMatchObject({ id: "w1", handle: "new@co.test" });
  });
  it("Zelle cleared — switched off in the list; a check typed with none in the list — added, switched on", () => {
    const out = save((c) => { c.payment.zelle = ""; c.payment.checkPayableTo = "New LLC"; });
    expect(out.zelle).toBeNull();
    expect(out.check_payable_to).toBe("New LLC");
    expect(out.methods).toEqual([
      { id: "w1", kind: "zelle", on: false, handle: "pay@co.test" }, { id: "w2", kind: "venmo", on: true, handle: "@co" },
      { id: "check-1", kind: "check", on: true, handle: "New LLC" },
    ]);
  });
});

describe("only what the server takes (one refused way would drop the whole company.save)", () => {
  it("ids: empty, longer than 40 and repeated are left out", () => {
    const out = payWaysToDb({ ways: [
      { id: "", kind: "venmo", handle: "@a", on: true }, { id: "x".repeat(41), kind: "venmo", handle: "@b", on: true },
      { id: "w1", kind: "venmo", handle: "@c", on: true }, { id: "w1", kind: "paypal", handle: "p@d", on: true } ] });
    expect((out.methods as { id: string }[]).map((m) => m.id)).toEqual(["w1"]);
  });
  it("line and paragraph separators become a space; an emoji is never cut in half", () => {
    const out = payWaysToDb({ ways: [{ id: "w1", kind: "other", label: "Bin\u2028ance", handle: "a\u2029b", on: true },
      { id: "w2", kind: "other", label: "x".repeat(39) + "😀😀", on: true }] });
    const m = out.methods as { label: string; handle: string | null }[];
    expect(m[0]).toMatchObject({ label: "Bin ance", handle: "a b" });
    expect(Array.from(m[1].label)).toHaveLength(40);
    expect(m[1].label.endsWith("😀")).toBe(true);
    expect(cleanMethodLabel("other", "a\u2028b")).toBe("a b");
  });
});

describe("the deposit door and the reading of a payment", () => {
  it("estimate.deposit: p_method_label only with a name", async () => {
    const dep = { k: "estimate.deposit" as const, id: "e1", jobId: "j1", invoiceId: "i1", paymentId: "p1", customerId: "c1", propertyId: "pr1", title: "T", totalCents: 1000, depositCents: 100 };
    await applyOp({ ...dep, method: "other", methodLabel: "Binance" }, "co", "u");
    await applyOp({ ...dep, paymentId: "p2", method: "cash" }, "co", "u");
    const d = rpcCalls.filter((x) => x.fn === "record_estimate_deposit").map((x) => x.args);
    expect(d[0]).toEqual({ p_estimate_id: "e1", p_payment_id: "p1", p_method: "other", p_method_label: "Binance" });
    expect(d[1]).toEqual({ p_estimate_id: "e1", p_payment_id: "p2", p_method: "cash" });
  });
  it("#5089: a visit's money is all its payments together (one per invoice), with the name of an «Other»; a voided one does not count", () => {
    const row = { visit_id: "v1", method: "other", method_label: "Binance", status: "succeeded", received_at: "2026-12-23T20:00:00Z" };
    const m = visitMoneyOf([{ ...row, amount_cents: 3707 }, { ...row, amount_cents: 33365 }, { ...row, amount_cents: 900, status: "voided" }, { ...row, visit_id: null, amount_cents: 1 }]);
    expect([...m]).toEqual([["v1", { method: "other", methodLabel: "Binance", amountCents: 37072, at: "2026-12-23T20:00:00Z" }]]);
  });
  it("a payment row: Venmo as Venmo, «Other» with its name; an older server without the column — no name", () => {
    const row = { id: "p1", invoice_id: "i1", customer_id: "c1", amount_cents: 1000, refunded_cents: 0, status: "succeeded", received_at: "2026-12-20T20:00:00Z" };
    const { payments } = paymentsFromRows([{ ...row, method: "other", method_label: " Binance " }, { ...row, id: "p2", method: "venmo" }, { ...row, id: "p3", method: "financing" }]);
    expect(payments.map((p) => [p.method, p.methodLabel])).toEqual([["other", "Binance"], ["venmo", undefined], ["other", undefined]]);
  });
});
