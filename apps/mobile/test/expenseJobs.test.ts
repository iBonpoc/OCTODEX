import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canStartExpense, expenseJobDefault, expenseJobOptions, expenseJobAsked } from "../src/features/expenseJobs";
import { expenseHolds } from "../src/features/expenseEdit";
import { plural } from "../src/i18n/translate";

const db = {
  jobs: [{ id: "j1", number: "JOB-0001", title: "Gutters", propertyId: "p1", status: "scheduled", amountCents: 0 }],
  properties: [],
  customers: [],
} as unknown as Parameters<typeof expenseJobOptions>[0];

describe("a new expense: what it may be tied to (Р-8a)", () => {
  it("the office, sales, a tech: today's jobs and «Общий расход»", () => {
    const o = expenseJobOptions(db, [{ jobId: "j1" }, { jobId: null }], false);
    expect(o.allowNone).toBe(true);
    expect(o.jobs.map((j) => j.key)).toEqual(["j1"]);
    expect(canStartExpense(expenseJobOptions(db, [], false))).toBe(true);
  });
  it("a subcontractor: only a real job of his today — no «none», no inspection's in-memory job", () => {
    const o = expenseJobOptions(db, [{ jobId: "insp-v9" }, { jobId: "j1" }, { jobId: null }], true);
    expect(o.allowNone).toBe(false);
    expect(o.jobs.map((j) => j.key)).toEqual(["j1"]);
    expect(canStartExpense(o)).toBe(true);
  });
  it("a subcontractor without a job today (or only an inspection): no expense to start", () => {
    expect(canStartExpense(expenseJobOptions(db, [], true))).toBe(false);
    expect(canStartExpense(expenseJobOptions(db, [{ jobId: "insp-v9" }, { jobId: null }], true))).toBe(false);
  });
});

describe("#5079: a salesman's expense is not lost on another person's deal", () => {
  const two = { ...db, jobs: [...db.jobs, { id: "j2", number: "JOB-0002", title: "Another's", propertyId: "p1", status: "scheduled", amountCents: 0, moneyHidden: true }] } as typeof db;
  it("a job without money (another's deal) is not offered, and the form knows it was left out", () => {
    const o = expenseJobOptions(two, [{ jobId: "j2" }, { jobId: "j1" }], false);
    expect(o.jobs.map((j) => j.key)).toEqual(["j1"]);
    expect(o.foreignHidden).toBe(true);
    expect(expenseJobOptions(two, [{ jobId: "j1" }], false).foreignHidden).toBe(false);
  });
  it("by default — the job of the first visit; another's first — «Общий расход», never the next job by itself", () => {
    const at = (...ids: string[]) => {
      const visits = ids.map((jobId) => ({ jobId }));
      return expenseJobDefault(expenseJobOptions(two, visits, false), visits);
    };
    expect(at("j1", "j2")).toBe("j1");
    expect(at("j2", "j1")).toBe("none");
    expect(at("j2")).toBe("none");
    expect(at("insp-v9")).toBe("none");
    expect(at()).toBe("none");
    // a subcontractor: the first job he may put it on
    expect(expenseJobDefault(expenseJobOptions(two, [{ jobId: "insp-v9" }, { jobId: "j1" }], true), [{ jobId: "insp-v9" }, { jobId: "j1" }])).toBe("j1");
  });
  it("an edit the expense holds already is not a refusal", () => {
    const x = { amountCents: 100, vendor: "A", category: "fuel" as const, jobId: "j1" };
    expect(expenseHolds(x, { amountCents: 100, jobId: "j1" })).toBe(true);
    expect(expenseHolds(x, { amountCents: 100, jobId: "j2" })).toBe(false);
  });
  it("the screens never say «saved» where the store refused: the form stays and says why", () => {
    const read = (f: string) => readFileSync(join(__dirname, "..", "src", "app", "expense", f), "utf8");
    expect(read("new.tsx")).toMatch(/if \(undo === NO_UNDO\) \{[\s\S]{0,160}exp\.foreignRefused[\s\S]{0,40}return;[\s\S]*exp\.saved/);
    // …and the next tap does not record another job's cost as «Общий расход» by itself
    expect(read("new.tsx")).not.toMatch(/setJobId\("none"\)/);
    expect(read("[id].tsx")).toMatch(/if \(undo === NO_UNDO && !expenseHolds\(x, edit\)\) \{[\s\S]{0,160}exp\.foreignEditRefused[\s\S]{0,40}return;[\s\S]*exp\.edited/);
  });
});

describe("расход из карточки работы: ?jobId= (#5105)", () => {
  const db = { jobs: [{ id: "a", number: "JOB-1", title: "A" }, { id: "b", number: "JOB-2", title: "B" }, { id: "f", number: "JOB-3", title: "F", moneyHidden: true }], properties: [], customers: [] } as never;
  const today = expenseJobOptions(db, [{ jobId: "a" }], false);
  it("работа без выезда сегодня стоит в списке и выбрана", () => {
    const r = expenseJobAsked(db, today, "b", false);
    expect(r.jobId).toBe("b");
    expect(r.options.jobs.map((j) => j.key)).toEqual(["b", "a"]);
  });
  it("субподрядчик без выезда по запрошенной работе: отказ, сказано какой (#5208)", () => {
    const r = expenseJobAsked(db, today, "b", true);
    expect(r.jobId).toBeUndefined();
    expect(r.refused).toBe("JOB-2");
  });
  it("субподрядчик и работа, которой нет на телефоне: тоже отказ, без подмены (#5208)", () => {
    expect(expenseJobAsked(db, today, "zz", true).refused).toBe("");
  });
  it("«просрочен N дней» — с формой числа (#5208)", () => {
    const at = (lang: "ru" | "en" | "es", d: number) => plural(lang, "c5105.overdueN", d, { num: "INV-1", d });
    expect([at("ru", 1), at("ru", 2), at("ru", 5)]).toEqual(["Счёт INV-1 просрочен 1 день", "Счёт INV-1 просрочен 2 дня", "Счёт INV-1 просрочен 5 дней"]);
    expect(at("en", 1)).toBe("Invoice INV-1 is 1 day overdue");
    expect(at("es", 1)).toBe("Factura INV-1 vencida hace 1 día");
  });
  it("продавец по прямой ссылке на чужую сделку: отказ, другая работа сама не встаёт (ревью #5208)", () => {
    const r = expenseJobAsked(db, today, "f", false);
    expect(r.jobId).toBeUndefined();
    expect(r.refused).toBe("JOB-3");
    expect(r.foreign).toBe(true);
  });
  it("неизвестная работа и без ?jobId= — как обычно", () => {
    for (const [id, sub] of [["zz", false], [undefined, false]] as const) {
      const r = expenseJobAsked(db, today, id, sub);
      expect(r.jobId).toBeUndefined();
      expect(r.options).toBe(today);
    }
  });
});
