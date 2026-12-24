/**
 * unit:techJobs — #5146 PR 5 (founder 24.12: «Прятать от мастера цены»): a technician reads his jobs and their invoices without sums
 * (public.tech_jobs, tech_invoices); what a visit takes is the server's (visit_dues) and is counted on as before.
 *  - repo: only a technician asks the readers; PGRST202 — the tables; another failure fails the load.
 *  - the same «К оплате» as with the real sums: now, after a payment, after an extra signed on site — over many jobs.
 *  - a hidden sum is not $0: «paid» only by the server's word, the invoice's tax not known, the old copy cleaned.
 * Red before the change. Test data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { approveChangeOrderCredit, contractStatement, invoiceOwes, sumCents } from "@octo/estimating-engine";

const rows: Record<string, Record<string, unknown>[]> = {};
const readers: Record<string, { data: unknown; error: { message: string; code?: string } | null }> = {};
const called: string[] = [];
let dues: unknown = [];
function builder(name: string, rpc = false) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "limit", "in", "not", "range", "gte"]) b[m] = () => b;
  b.then = (ok: (r: unknown) => unknown, bad?: (e: unknown) => unknown) =>
    Promise.resolve(rpc ? (readers[name] ?? { data: [], error: null }) : { data: rows[name] ?? [], error: null }).then(ok, bad);
  return b;
}
vi.mock("../src/cloud/client", () => ({
  supabase: {
    from: (t: string) => builder(t),
    rpc: (fn: string) => {
      called.push(fn);
      if (fn === "visit_dues") return Promise.resolve({ data: dues, error: null });
      return /^(tech|sales)_|^estimate_links$/.test(fn) ? builder(fn, true) : Promise.resolve({ data: null, error: null });
    },
  },
}));
import { loadCompanyDB } from "../src/cloud/repo";
import { TECH_PRICES, withoutTechPrices } from "../src/data/techCache";
import type { DB, Invoice, Job } from "../src/data/types";
import { coBillInvoices, newInvoiceCents } from "../src/features/changeOrder/changeOrderSheetRule";
import { contractInvoice, contractTaxOf, withTaxSplit } from "../src/features/contractInvoice";
import { contractInvoices } from "../src/features/contractKind";
import { foreignJob } from "../src/features/foreignDeal";
import { invoiceState } from "../src/features/invoiceStatus";
import { visitDueCents, visitDueParts, withVisitDues, type VisitDueRow } from "../src/features/visitDue";

const ME = "u-tech";
const as = (role: string) => (rows.memberships = [{ user_id: ME, role, status: "active", users: { full_name: "Test Person" } }]);
const give = (fn: string, ...docs: Record<string, unknown>[]) => (readers[fn] = { data: docs.map((d) => ({ id: d.id, doc: d })), error: null });
const jobRow = { id: "j-1", number: "JOB-1", property_id: "p-1", customer_id: "c-1", title: "Job", status: "in_progress", tax_enabled: true, tax_rate_ppm: 80000 };
const inv = (id: string, kind: string, payment_status: string) => ({ id, job_id: "j-1", customer_id: "c-1", number: `INV-${id}`, kind, status: "sent", payment_status, due_date: "2026-12-24", sent_at: "2026-12-10T20:00:00Z" });

beforeEach(() => {
  for (const k of Object.keys(readers)) delete readers[k];
  for (const k of Object.keys(rows)) delete rows[k];
  called.length = 0;
  as("tech");
  rows.customers = [{ id: "c-1", display_name: "Test Client", status: "active" }];
  rows.properties = [{ id: "p-1", customer_id: "c-1", address_line1: "1 Test St", address_city: "Pasadena" }];
  rows.visits = [{ id: "v-1", job_id: "j-1", property_id: "p-1", status: "on_site", starts_at: "2026-12-24T18:00:00Z" }];
  give("tech_jobs", jobRow);
  give("tech_invoices", inv("d", "deposit", "paid"), inv("p", "progress", "partially_paid"));
  dues = [{ job_id: "j-1", invoice_id: "p", amount_cents: 5000 }, { job_id: "j-1", invoice_id: null, amount_cents: 70000 }];
});

describe("repo: a technician's jobs and invoices", () => {
  it("come from the readers, marked; the visit takes the server's sum", async () => {
    const db = await loadCompanyDB("co", ME);
    expect(db.jobs).toEqual([expect.objectContaining({ id: "j-1", number: "JOB-1", amountHidden: true, taxEnabled: true, taxRatePpm: 80000 })]);
    expect(db.invoices.map((i) => [i.id, i.amountHidden, i.payState, invoiceState(i)])).toEqual([["d", true, "paid", "paid"], ["p", true, "partial", "partial"]]);
    expect(db.visits[0]!.amountDueCents).toBe(75000);
    expect(visitDueParts(db, { jobId: "j-1" }).map((p) => [p.invoice?.id, p.amountCents])).toEqual([["p", 5000], [undefined, 70000]]);
    expect(db.techPrices).toBe(TECH_PRICES);
  });

  it("nothing left to take: no «$0» invoice of the visit, a fully paid job", async () => {
    dues = [];
    give("tech_invoices", inv("f", "final", "paid"));
    const db = await loadCompanyDB("co", ME);
    expect(visitDueCents(db, { jobId: "j-1" })).toBe(0);
    expect(invoiceState(db.invoices[0]!)).toBe("paid");
  });

  it.each(["owner", "admin", "office", "sales"])("%s: the tables, no reader, no mark", async (role) => {
    as(role);
    rows.jobs = [{ ...jobRow, contract_total_cents: 100000 }];
    rows.invoices = [{ ...inv("d", "deposit", "paid"), total_cents: 30000, paid_cents: 30000 }];
    const db = await loadCompanyDB("co", ME);
    expect(called).not.toContain("tech_jobs");
    expect(called).not.toContain("tech_invoices");
    expect(db.jobs[0]).toMatchObject({ amountCents: 100000 });
    expect(db.jobs[0]!.amountHidden).toBeUndefined();
    expect(db.invoices[0]).toMatchObject({ totalCents: 30000, paidCents: 30000 });
    expect(db.invoices[0]!.amountHidden).toBeUndefined();
  });

  it("a server before the migration (PGRST202): the tables, as before", async () => {
    for (const fn of ["tech_jobs", "tech_invoices"]) readers[fn] = { data: null, error: { message: "Could not find the function", code: "PGRST202" } };
    rows.jobs = [{ ...jobRow, contract_total_cents: 100000 }];
    dues = [{ job_id: "j-1", invoice_id: null, amount_cents: 100000 }];
    const db = await loadCompanyDB("co", ME);
    expect(db.jobs[0]).toMatchObject({ amountCents: 100000 });
    expect(db.jobs[0]!.amountHidden).toBeUndefined();
    expect(visitDueCents(db, { jobId: "j-1" })).toBe(100000);
  });

  it.each(["tech_jobs", "tech_invoices"])("%s fails otherwise: the load fails, never an empty day", async (fn) => {
    readers[fn] = { data: null, error: { message: "canceling statement due to statement timeout", code: "57014" } };
    await expect(loadCompanyDB("co", ME)).rejects.toBeTruthy();
  });
});

/* ---- the same «К оплате» as with the real sums ---- */
type Case = { contract: number; invoices: { kind: Invoice["kind"]; total: number; paid: number }[] };
const real = (c: Case): DB =>
  ({ jobs: [{ id: "j", customerId: "c", propertyId: "p", title: "J", status: "scheduled", amountCents: c.contract } as Job], cancelledJobs: [], payments: [], changeOrders: [], creditNotes: [], pendingPayments: [], estimates: [], jobLines: [],
    invoices: c.invoices.map((i, k) => ({ id: `i${k}`, customerId: "c", jobId: "j", kind: i.kind, totalCents: i.total, paidCents: i.paid, dueDate: "2999-01-01" })) }) as unknown as DB;
/** the server's public.visit_dues of the case (db test T181, T787) */
const duesOf = (d: DB): VisitDueRow[] => {
  const j = d.jobs[0]!;
  const st = contractStatement(j.amountCents, contractInvoices(d, j.id));
  return [
    ...d.invoices.filter((i) => i.kind !== "recurring" && invoiceOwes(i) > 0).map((i) => ({ job_id: j.id, invoice_id: i.id, amount_cents: invoiceOwes(i) })),
    ...(d.invoices.some((i) => i.kind === "final") ? [] : [{ job_id: j.id, invoice_id: null, amount_cents: j.amountCents - st.invoiced }]),
  ];
};
const hiddenOf = (d: DB): DB =>
  withVisitDues({ ...d, jobs: d.jobs.map((j) => ({ ...j, amountCents: 0, amountHidden: true as const })), invoices: d.invoices.map((i) => ({ ...i, totalCents: 0, paidCents: 0, amountHidden: true as const, payState: invoiceState(i) })) }, duesOf(d));
/** the store's own change of an approved extra (approveChangeOrder in data/store.tsx) */
const approve = (d: DB, cents: number): DB => {
  const j = d.jobs[0]!;
  const list = coBillInvoices(d, j.id, "2026-12-24");
  const r = approveChangeOrderCredit(j.amountCents, list, cents);
  if (!r.ok) throw new Error("refused");
  const fin = r.bill.kind === "final" ? list.find((i) => i.kind === "final") : undefined;
  return { ...d, jobs: [{ ...j, amountCents: r.contractCents }], invoices: d.invoices.map((i) => (fin && r.bill.kind === "final" && i.id === fin.id ? { ...i, totalCents: r.bill.totalCents } : i)) };
};
const cases: Case[] = [];
for (const contract of [0, 50000, 120000])
  for (const dep of [null, [30000, 0], [30000, 12000], [30000, 30000]] as (null | [number, number])[])
    for (const prog of [null, [20000, 0], [20000, 20000]] as (null | [number, number])[])
      for (const fin of [null, "open", "part", "paid"] as const) {
        const before = sumCents([dep?.[0] ?? 0, prog?.[0] ?? 0]);
        const rest = contract - before;
        if (fin && rest <= 0) continue;
        cases.push({ contract, invoices: [...(dep ? [{ kind: "deposit" as const, total: dep[0], paid: dep[1] }] : []), ...(prog ? [{ kind: "progress" as const, total: prog[0], paid: prog[1] }] : []),
          { kind: "standalone" as const, total: 700, paid: 0 }, ...(fin ? [{ kind: "final" as const, total: rest, paid: fin === "open" ? 0 : fin === "part" ? 1000 : rest }] : [])] });
      }

describe(`without the sums the visit takes the same (${cases.length} jobs)`, () => {
  it("now, and after an extra signed on site before the next read", () => {
    let extra = 0;
    for (const c of cases) {
      const r = real(c), h = hiddenOf(r);
      const parts = (d: DB) => visitDueParts(d, { jobId: "j" }).map((p) => [p.invoice?.id, p.rest, p.amountCents]);
      expect(parts(h), JSON.stringify(c)).toEqual(parts(r));
      for (const co of [9000, 45000, -500]) {
        // a minus of what is not taken yet (the standalone invoice is outside the contract)
        if (co < 0 && (c.contract === 0 || visitDueCents(r, { jobId: "j" }) < 2700)) continue;
        // the final late, in part or on its way — a new invoice of the server in both
        expect(newInvoiceCents(h, "j", Math.abs(co)), JSON.stringify([c, co])).toBe(newInvoiceCents(r, "j", Math.abs(co)));
        expect(parts(approve(h, co)), JSON.stringify([c, co])).toEqual(parts(approve(r, co)));
        extra++;
      }
    }
    expect(cases.length).toBeGreaterThan(80);
    expect(extra).toBeGreaterThan(160);
  });
  it("his own money on its way is not taken twice", () => {
    const r = real({ contract: 50000, invoices: [{ kind: "deposit", total: 30000, paid: 0 }] });
    const pendingPayments = [{ id: "w", invoiceId: "i0", amountCents: 10000, method: "ach" as const, at: "" }];
    const h = withVisitDues({ ...r, pendingPayments, jobs: r.jobs.map((j) => ({ ...j, amountCents: 0, amountHidden: true as const })), invoices: r.invoices.map((i) => ({ ...i, totalCents: 0, amountHidden: true as const, payState: "unpaid" as const })) },
      [{ job_id: "j", invoice_id: "i0", amount_cents: 20000 }, { job_id: "j", invoice_id: null, amount_cents: 20000 }]);
    expect(visitDueCents(h, { jobId: "j" })).toBe(40000);
  });
});

describe("a hidden sum is not $0", () => {
  const h = () => hiddenOf(real({ contract: 120000, invoices: [{ kind: "deposit", total: 30000, paid: 12000 }] }));
  it("the tax of the job and of its new invoice is not known", () => {
    const d = h();
    expect(contractTaxOf(d, { ...d.jobs[0]!, taxEnabled: true })).toBeNull();
    expect(contractInvoice(d, d.jobs[0]!, 1000)).toEqual({});
    expect(withTaxSplit({ ...d, invoices: [...d.invoices, { id: "n", customerId: "c", jobId: "j", kind: "final", totalCents: 100, paidCents: 0, dueDate: "" }] }, "n").invoices.at(-1)!.taxCents).toBeUndefined();
  });
  it("«paid» only by the server's word or paid here: nothing to take while the money is on its way is not «paid»", () => {
    const i = { id: "i", customerId: "c", jobId: "j", totalCents: 0, paidCents: 0, dueDate: "2999-01-01", amountHidden: true as const, payState: "unpaid" as const };
    expect(invoiceState(i)).toBe("unpaid");
    expect(invoiceState({ ...i, totalCents: 500, paidCents: 500 })).toBe("paid");
    expect(invoiceState({ ...i, payState: "partial" })).toBe("partial");
  });
});

describe("the phone's old copy", () => {
  const old = (c: Case, more: Partial<DB> = {}): DB => ({ ...real(c), me: ME, members: [], activities: [], notices: [], catalog: [], ...more }) as unknown as DB;
  it("the sums are gone, the visit takes the same — every job, from a copy of the last version too", () => {
    for (const c of cases) for (const techPrices of [undefined, 1]) {
      const was = old(c, { techPrices });
      const now = withoutTechPrices(was, "tech");
      expect(now.techPrices).toBe(TECH_PRICES);
      expect(visitDueParts(now, { jobId: "j" }).map((p) => [p.invoice?.id, p.amountCents]), JSON.stringify(c)).toEqual(visitDueParts(was, { jobId: "j" }).map((p) => [p.invoice?.id, p.amountCents]));
      expect(now.jobs[0]!.amountHidden).toBe(true);
      expect(now.invoices.map(invoiceState)).toEqual(was.invoices.map(invoiceState));
      if (c.contract === 120000 && c.invoices.some((i) => i.paid > 0)) expect(JSON.stringify(now)).not.toContain("120000");
    }
  });
  it("credit notes and payments of others the last read counted in: the same sum to take", () => {
    const was = old({ contract: 50000, invoices: [{ kind: "deposit", total: 30000, paid: 0 }] }, { pendingPayments: [{ id: "visit-due-i0", invoiceId: "i0", amountCents: 10000, method: "ach", at: "" }] });
    was.jobs[0]!.billedBackCents = 5000;
    const now = withoutTechPrices(was, "tech");
    expect(visitDueCents(now, { jobId: "j" })).toBe(visitDueCents(was, { jobId: "j" }));
    expect(now.pendingPayments).toEqual([]);
  });
  it("a job billed above its sum: an extra covers that first", () => {
    const was = old({ contract: 20000, invoices: [{ kind: "deposit", total: 30000, paid: 30000 }] });
    const now = withoutTechPrices(was, "tech");
    expect(now.jobs[0]).toMatchObject({ amountCents: 0, overbilledCents: 10000 });
    expect(visitDueCents(approve(now, 15000), { jobId: "j" })).toBe(5000);
  });
  it("his own drafts and what he prices himself are not hidden again by the second cleaning", () => {
    const d = old(cases[0]!, { techPrices: 1, changeOrders: [{ id: "co", jobId: "j", status: "draft", lines: [], amountCents: 900, taxCents: 0 }] });
    expect(withoutTechPrices(d, "tech").changeOrders![0]!.priceHidden).toBeUndefined();
  });
  it("made office before the first read: such a job is «—» and in no total, not «$0»; the office's own copy is not touched", () => {
    const d = withoutTechPrices(old({ contract: 50000, invoices: [] }), "tech");
    expect(foreignJob(withoutTechPrices(d, "office"), "j")).toBe(true);
    expect(foreignJob(d, "j")).toBe(false);
    const o = old({ contract: 50000, invoices: [] });
    expect(withoutTechPrices(o, "office")).toBe(o);
  });
});
