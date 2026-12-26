/**
 * unit:expenseEdit — #2009: an expense is opened and corrected. What the server gets (only the changed fields, and only over what
 * the person saw), who may correct which expense, onto which job, and the job's profit after it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB, Expense } from "../src/data/types";

/** public.expenses as the server holds it: one row, found by the filters of the request */
let row: Record<string, unknown> | null = null;
/** a refusal of the server's write (a policy, a guard); null — it takes it */
let denied: { message: string; code: string } | null = null;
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
      if (denied) return Promise.resolve({ data: null, error: denied, status: 403 }).then(ok);
      const r = find();
      if (r && set) Object.assign(r, set);
      return Promise.resolve({ data: r ? [{ id: r.id }] : [], error: null, status: 200 }).then(ok);
    },
  };
  return q;
};
vi.mock("../src/cloud/client", () => ({ supabase: { from: () => table() } }));
import { applyOp, PermanentError, type Op } from "../src/cloud/ops";
import { classify, isAccessDenied, isRowConflict } from "../src/data/outboxRetry";
import { correctedOf } from "../src/cloud/repo";
import { keepRejected, rejectedOf } from "../src/data/outboxRejected";
import { withLaterEdits } from "../src/data/rejectedForm";
import { makeSeed } from "../src/data/seed";
import { jobProfit } from "../src/features/job/jobProfit";
import { canEditExpense, expenseChanges, expenseEditJobs, expenseExit, expenseRejectedLines } from "../src/features/expenseEdit";
import { breadcrumbs } from "../src/nav/hierarchy";

const edit = (set: object, was: object) => applyOp({ k: "expense.update", id: "x1", set, was } as Op, "c1", "u1");
beforeEach(() => {
  sent.length = 0;
  denied = null;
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
    expect(rejectedOf(item, "changed", 0, { userId: "u1", companyId: "c1" }, "row_version_conflict")).toMatchObject({ id: "exp-u1-x1", what: "expense", href: "/expense/x1", labelKey: "exp.rej.edit", reason: "expense_changed_meanwhile", expenseEdit: { amountCents: 1200 } });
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
  const refused = (set: object, was: object) => edit(set, was).then(() => ({}), (e: unknown) => e) as Promise<{ code?: string; hint?: string }>;
  it("deleted on another phone and still seen (the office) — a conflict, also when the values are the same", async () => {
    row!.deleted_at = "2026-12-20T00:00:00Z";
    expect(await refused({ amountCents: 1200 }, { amountCents: 12000 })).toMatchObject({ code: "40001", hint: "row_version_conflict" });
    row!.amount_cents = 1200;
    expect(await refused({ amountCents: 1200 }, { amountCents: 12000 })).toMatchObject({ hint: "row_version_conflict" });
  });
  it("no such expense for this person — «no rights» (42501), never «changed on another phone» (red before)", async () => {
    row = null;
    const e = await refused({ amountCents: 1200 }, { amountCents: 12000 });
    expect(e).toMatchObject({ code: "42501", hint: "expense_not_allowed" });
    // #1633 A2: the memberships are read again first, so a person switched off meanwhile keeps the edit
    expect([isAccessDenied(e), isRowConflict(e), classify(e)]).toEqual([true, false, "refusal"]);
  });
  it("the server's guard refuses it (the job, the columns, the Trash) — the card's own words for it", async () => {
    denied = { message: "an expense goes only to a job of your own", code: "42501" };
    const e = await refused({ jobId: "j2" }, { jobId: "j1" });
    expect(e).toMatchObject({ code: "42501", hint: "expense_not_allowed" });
    expect(isAccessDenied(e)).toBe(true);
    const item = { id: "q1", op: { k: "expense.update", id: "x1", set: { jobId: "j2" }, was: { jobId: "j1" } } as Op, at: "2026-12-20T00:00:00Z", tries: 4 };
    expect(rejectedOf(item, "no", 0, null, e.hint)).toMatchObject({ reason: "expense_not_allowed", labelKey: "exp.rej.edit", expenseEdit: { jobId: "j2" } });
  });
  it("the expense had no job, another phone put it on one — that job stays", async () => {
    row!.job_id = "j2";
    expect(await refused({ jobId: "j3" }, { jobId: null })).toMatchObject({ hint: "row_version_conflict" });
    expect(row!.job_id).toBe("j2");
    row!.job_id = null;
    await edit({ jobId: "j3" }, { jobId: null });
    expect(row!.job_id).toBe("j3");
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
  it("С1: the job's profit counts the corrected sum; moved to another job — that one's (#5475: over the estimate; under it a receipt is a part of it)", () => {
    const seed = makeSeed() as DB;
    const x = { ...seed.expenses.find((e) => e.jobId === "j1")!, amountCents: 900000 };
    const db = { ...seed, expenses: seed.expenses.map((y) => (y.id === x.id ? x : y)) };
    const to = db.jobs.find((j) => !j.estimateId)!;
    const with_ = (e: Partial<Expense>) => ({ ...db, expenses: db.expenses.map((y) => (y.id === x.id ? { ...y, ...e } : y)) });
    const p0 = jobProfit(db, "j1")!;
    expect(jobProfit(with_({ amountCents: x.amountCents - 500 }), "j1")!.profitCents).toBe(p0.profitCents + 500);
    const moved = with_({ jobId: to.id });
    expect(jobProfit(moved, "j1")!.costCents).toBe(jobProfit({ ...db, expenses: db.expenses.filter((e) => e.id !== x.id) }, "j1")!.costCents);
    expect(jobProfit(moved, to.id)!.costCents).toBe(jobProfit(db, to.id)!.costCents + x.amountCents);
  });
});

describe("who corrected it (the server stamps updated_* as created_* on the insert)", () => {
  const at = "2026-12-20T10:00:00+00:00";
  it("not changed since — nothing; changed by anyone, the author too — who and when", () => {
    expect(correctedOf({ created_at: at, updated_at: at, updated_by: "u1" })).toEqual({});
    expect(correctedOf({ created_at: at })).toEqual({});
    expect(correctedOf({ created_at: at, updated_at: "2026-12-21T10:00:00+00:00", updated_by: "u2" })).toEqual({ updatedAt: "2026-12-21T10:00:00+00:00", updatedBy: "u2" });
    // a write of the server itself: nobody corrected it
    expect(correctedOf({ created_at: at, updated_at: "2026-12-21T10:00:00+00:00", updated_by: null })).toEqual({});
  });
});

describe("«Расход не найден»: the way out is one this person may take", () => {
  const db = { jobs: [{ id: "j1" }], cancelledJobs: [] } as unknown as DB;
  it("the office and sales — «Расходы»; a technician — the job it was opened from, else «Главная»", () => {
    for (const r of ["director", "dispatcher", "sales"] as const) expect(expenseExit(r, db, "j1").href).toBe("/money");
    expect(expenseExit("tech", db, "j1")).toEqual({ href: "/job/j1", label: "exp.toJob" });
    // the crumbs over it too (red before: «Расходы», a screen that sends him home)
    const seed = makeSeed() as DB;
    const crumbs = (role: "tech" | "director") => breadcrumbs("/expense/x2", {}, seed, role).map((c) => c.href);
    expect(crumbs("director")).toContain("/money");
    expect(crumbs("tech")).not.toContain("/money");
    for (const id of ["gone", null, undefined]) expect(expenseExit("tech", db, id)).toEqual({ href: "/", label: "empty.home" });
  });
});

describe("the card of a refused edit names everything that was changed", () => {
  const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}=${p.v}` : k);
  const money = (c: number) => `$${(c / 100).toFixed(2)}`;
  const db = { expenses: [{ id: "x1", amountCents: 12000, vendor: "Depot", category: "materials", jobId: "j1" }], jobs: [{ id: "j2", number: "JOB-2", title: "Deck" }], cancelledJobs: [] } as unknown as DB;
  const lines = (e: object, d = db) => expenseRejectedLines(d, "x1", e, t as never, money);
  it("the sum, the place, the kind, the job — by their names", () => {
    expect(lines({ jobId: "j2", category: "fuel", vendor: "Lowe's", amountCents: 1205 })).toEqual(["exp.rej.amount=$12.05", "exp.rej.vendor=Lowe's", "exp.rej.category=exp.cat.fuel", "exp.rej.job=JOB-2 · Deck"]);
    expect(lines({ jobId: null })).toEqual(["exp.rej.job=exp.noJob"]);
    expect(lines({ jobId: "gone" })).toEqual(["exp.rej.job=exp.jobHidden"]);
  });
  it("what the expense holds already is not named; the expense gone — everything is", () => {
    expect(lines({ vendor: "Depot", amountCents: 1200 })).toEqual(["exp.rej.amount=$12.00"]);
    expect(lines({ vendor: "Depot" }, { ...db, expenses: [] } as DB)).toEqual(["exp.rej.vendor=Depot"]);
  });
  const who = { userId: "u1", companyId: "c1" };
  const upd = (id: string, set: object) => ({ id, op: { k: "expense.update", id: "x1", set, was: {} } as Op, at: "2026-12-20T00:00:00Z", tries: 0, owner: who });
  it("two edits refused one after another — one card with both", () => {
    const a = rejectedOf(upd("q1", { vendor: "Lowe's", amountCents: 1 }), "no", 0, who)!;
    const b = rejectedOf(upd("q2", { amountCents: 2 }), "no", 0, who)!;
    expect(keepRejected(keepRejected([], a, 0), b, 0).map((x) => x.expenseEdit)).toEqual([{ vendor: "Lowe's", amountCents: 2 }]);
  });
  it("the expense itself refused — its waiting edits leave with it, the others stay", () => {
    const add = { id: "a", op: { k: "expense.add", id: "x1", jobId: "j1", vendor: "Depot", category: "materials", amountCents: 12000 } as Op, at: "2026-12-20T00:00:00Z", tries: 4, owner: who };
    const other = { ...upd("o", { amountCents: 5 }), op: { k: "expense.update", id: "x9", set: { amountCents: 5 }, was: {} } as Op };
    const r = withLaterEdits([add, upd("q1", { amountCents: 1200 }), other, upd("q2", { jobId: "j2" })], add, who);
    expect(r.gone.map((x) => x.id)).toEqual(["q1", "q2"]);
    expect(r.item.op).toMatchObject({ k: "expense.add", amountCents: 1200, jobId: "j2", vendor: "Depot" });
    expect(withLaterEdits([other], other, who).gone).toEqual([]);
  });
});
