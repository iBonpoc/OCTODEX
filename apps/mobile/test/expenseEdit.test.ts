/**
 * unit:expenseEdit — #2009: an expense is opened and corrected. What the server gets (only the changed fields, and only over what
 * the person saw), who may correct which expense, onto which job, and the job's profit after it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB, Expense } from "../src/data/types";

/** public.expenses as the server holds it: one row, found by the filters of the request */
let row: Record<string, unknown> | null = null;
const sent: Record<string, unknown>[] = [];
type Row = Record<string, unknown>;
const table = () => {
  const tests: ((r: Row) => boolean)[] = [];
  let set: Row | null = null;
  const find = () => (row && tests.every((f) => f(row!)) ? row : null);
  const q: Record<string, unknown> = {
    update: (v: Row) => ((set = v), sent.push(v), q),
    eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
    is: (c: string, v: unknown) => (tests.push((r) => (r[c] ?? null) === v), q),
    not: (c: string, op: string, v: string) => (expect(op).toBe("in"), tests.push((r) => !v.slice(1, -1).split(",").includes(String(r[c]))), q),
    select: () => q,
    maybeSingle: async () => ({ data: find(), error: null, status: 200 }),
    then: (ok: (v: unknown) => unknown) => {
      const r = find();
      if (r && set) Object.assign(r, set);
      return Promise.resolve({ data: r ? [{ id: r.id }] : [], error: null, status: 200 }).then(ok);
    },
  };
  return q;
};
vi.mock("../src/cloud/client", () => ({ supabase: { from: () => table() } }));
import { applyOp, PermanentError, type Op } from "../src/cloud/ops";
import { classify } from "../src/data/outboxRetry";
import { rejectedOf } from "../src/data/outboxRejected";
import { makeSeed } from "../src/data/seed";
import { jobProfit } from "../src/data/selectors";
import { canEditExpense, expenseChanges, expenseEditJobs } from "../src/features/expenseEdit";

const edit = (set: object, was: object) => applyOp({ k: "expense.update", id: "x1", set, was } as Op, "c1", "u1");
beforeEach(() => {
  sent.length = 0;
  row = { id: "x1", company_id: "c1", job_id: "j1", vendor: "Depot", category: "materials", amount_cents: 12000, deleted_at: null };
});

describe("expense.update — written only over what the person saw", () => {
  it("С1: $120 corrected to $12 — only the sum goes", async () => {
    await edit({ amountCents: 1200 }, { amountCents: 12000 });
    expect(sent).toEqual([{ amount_cents: 1200 }]);
    expect(row).toMatchObject({ amount_cents: 1200, vendor: "Depot", job_id: "j1" });
  });
  it("the place, the kind and the job (none — the common expense; an inspection's in-memory job is none)", async () => {
    await edit({ vendor: "Lowe's", category: "dump", jobId: null }, { vendor: "Depot", category: "materials", jobId: "j1" });
    expect(row).toMatchObject({ vendor: "Lowe's", category: "dump_fee", job_id: null });
    await edit({ jobId: "j2" }, { jobId: "insp-7" });
    expect(row).toMatchObject({ job_id: "j2" });
  });
  it("another phone changed the same field first — refused for good, its value stays, a card says so", async () => {
    row!.amount_cents = 9900;
    const e = await edit({ amountCents: 1200 }, { amountCents: 12000 }).then(() => undefined, (x: unknown) => x);
    expect(e).toBeInstanceOf(PermanentError);
    expect(classify(e)).toBe("refusal");
    expect(row!.amount_cents).toBe(9900);
    const op = { k: "expense.update", id: "x1", set: { amountCents: 1200 }, was: { amountCents: 12000 } } as Op;
    const item = { id: "q1", op, at: "2026-12-20T00:00:00Z", tries: 0 };
    expect(rejectedOf(item, "changed", 0, { userId: "u1", companyId: "c1" }, "row_version_conflict")).toMatchObject({ id: "exp-u1-x1", what: "expense", href: "/expense/x1", labelKey: "exp.rej.edit", reason: "expense_changed_meanwhile", amountCents: 1200 });
    // any other refusal: the same card without that reason
    expect(rejectedOf(item, "no", 0, { userId: "u1", companyId: "c1" })).not.toHaveProperty("reason");
  });
  it("another phone changed another field — both changes stay", async () => {
    row!.vendor = "Menards";
    await edit({ amountCents: 1200 }, { amountCents: 12000 });
    expect(row).toMatchObject({ amount_cents: 1200, vendor: "Menards" });
  });
  it("the answer was lost and the queue sends it again — done, not a conflict", async () => {
    await edit({ amountCents: 1200, jobId: null }, { amountCents: 12000, jobId: "j1" });
    await expect(edit({ amountCents: 1200, jobId: null }, { amountCents: 12000, jobId: "j1" })).resolves.toBeUndefined();
  });
  it("deleted meanwhile, or not this person's — refused, not lost in silence", async () => {
    row!.deleted_at = "2026-12-20T00:00:00Z";
    await expect(edit({ amountCents: 1200 }, { amountCents: 12000 })).rejects.toBeInstanceOf(PermanentError);
    row = null;
    await expect(edit({ amountCents: 1200 }, { amountCents: 12000 })).rejects.toBeInstanceOf(PermanentError);
  });
  it("a kind the app does not know («Другое» on the screen) is corrected too; nothing changed — nothing sent", async () => {
    row!.category = "marketing";
    await edit({ category: "tools" }, { category: "other" });
    expect(row!.category).toBe("tools");
    row!.category = "materials";
    await expect(edit({ category: "tools" }, { category: "other" })).rejects.toBeInstanceOf(PermanentError);
    sent.length = 0;
    await edit({}, {});
    expect(sent).toEqual([]);
  });
});

describe("who may correct which expense (expenses_update)", () => {
  const db = { me: "u1", members: [{ id: "u1", kind: "staff" }] } as unknown as DB;
  const mine = { memberId: "u1" } as Expense;
  const other = { memberId: "u2" } as Expense;
  it("the office — any; a technician and sales — only their own; a subcontractor — none", () => {
    for (const r of ["director", "dispatcher"] as const) expect(canEditExpense(r, db, other)).toBe(true);
    for (const r of ["tech", "sales"] as const) expect([canEditExpense(r, db, mine), canEditExpense(r, db, other)]).toEqual([true, false]);
    expect(canEditExpense("tech", { ...db, members: [{ id: "u1", kind: "sub" }] } as unknown as DB, mine)).toBe(false);
  });
});

describe("the jobs it may be moved to (t12_expense_job_guard)", () => {
  const db = {
    me: "u1", customers: [{ id: "c1", name: "Bea" }], properties: [{ id: "p1", customerId: "c1" }],
    jobs: [{ id: "a", number: "JOB-0009", title: "Roof", propertyId: "p1" }, { id: "b", number: "JOB-0010", title: "Deck", propertyId: "p1" }, { id: "s", number: "JOB-0011", title: "X", propertyId: "p1", moneyHidden: true }, { id: "insp-1", title: "Look", propertyId: "p1" }],
    cancelledJobs: [{ id: "z", number: "JOB-0001", title: "Old", propertyId: "p1" }],
    visits: [{ id: "v1", jobId: "a", techId: "u1", start: "2026-01-01T00:00:00Z" }],
  } as unknown as DB;
  const keys = (role: "director" | "tech" | "sales", now: string | null) => expenseEditJobs(db, role, now, "hidden").map((j) => j.key);
  it("the office — every job, not only today's (red before: only the jobs of today's visits); a technician — his visits' jobs", () => {
    expect(keys("director", null)).toEqual(["b", "a"]);
    expect(keys("tech", null)).toEqual(["a"]);
    expect(expenseEditJobs(db, "director", null, "hidden")[0]).toEqual({ key: "b", label: "JOB-0010 · Deck", subtitle: "Bea" });
  });
  it("the job it is on now stays: a cancelled one by its name, one this phone does not have — said so", () => {
    expect(keys("tech", "z")).toEqual(["a", "z"]);
    expect(expenseEditJobs(db, "tech", "gone", "hidden")[0]).toEqual({ key: "gone", label: "hidden" });
  });
});

describe("what changed, and the profit after it", () => {
  const was = { amountCents: 12000, vendor: "Depot", category: "materials" as const, jobId: "j1" };
  it("only the fields that differ, with what they held", () => {
    expect(expenseChanges(was, was)).toEqual({ edit: {}, was: {} });
    expect(expenseChanges(was, { ...was, jobId: null, amountCents: 1200 })).toEqual({ edit: { amountCents: 1200, jobId: null }, was: { amountCents: 12000, jobId: "j1" } });
  });
  it("С1: the job's profit counts the corrected sum; moved to another job — that one's", () => {
    const db = makeSeed() as DB;
    const x = db.expenses.find((e) => e.jobId)!;
    const to = db.jobs.find((j) => j.id !== x.jobId)!;
    const p0 = jobProfit(db, x.jobId!);
    const with_ = (e: Partial<Expense>) => ({ ...db, expenses: db.expenses.map((y) => (y.id === x.id ? { ...y, ...e } : y)) });
    expect(jobProfit(with_({ amountCents: x.amountCents - 500 }), x.jobId!).profit).toBe(p0.profit + 500);
    const moved = with_({ jobId: to.id });
    expect(jobProfit(moved, x.jobId!).profit).toBe(p0.profit + x.amountCents);
    expect(jobProfit(moved, to.id).expenses).toBe(jobProfit(db, to.id).expenses + x.amountCents);
  });
});
