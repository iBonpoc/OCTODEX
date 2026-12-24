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
import { keepQueuedRecords } from "../src/data/recordOverlay";
import type { OwnedItem, Touched } from "../src/data/outboxOwner";
import { coBillInvoices, newInvoiceCents, overRemoveLimit, overWholeJob, removeLimitCents } from "../src/features/changeOrder/changeOrderSheetRule";
import { contractInvoice, contractTaxOf, withTaxSplit } from "../src/features/contractInvoice";
import { contractInvoices } from "../src/features/contractKind";
import { foreignJob } from "../src/features/foreignDeal";
import { receiptHtml } from "../src/features/docPdf";
import { dueUnknown, invoiceState } from "../src/features/invoiceStatus";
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
  give("tech_invoices", inv("d", "deposit", "paid"), { ...inv("p", "progress", "partially_paid"), on_its_way: true });
  dues = [{ job_id: "j-1", invoice_id: "p", amount_cents: 5000 }, { job_id: "j-1", invoice_id: null, amount_cents: 70000 }];
});

describe("repo: a technician's jobs and invoices", () => {
  it("come from the readers, marked; the visit takes the server's sum", async () => {
    const db = await loadCompanyDB("co", ME);
    expect(db.jobs).toEqual([expect.objectContaining({ id: "j-1", number: "JOB-1", amountHidden: true, taxEnabled: true, taxRatePpm: 80000 })]);
    expect(db.invoices.map((i) => [i.id, i.amountHidden, i.payState, invoiceState(i)])).toEqual([["d", true, "paid", "paid"], ["p", true, "partial", "partial"]]);
    expect(db.invoices.map((i) => !!i.onItsWay)).toEqual([false, true]);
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

describe("a read laid under what waits here: the job and its invoices of different moments (#5001)", () => {
  // $3,000: a deposit of $1,000 billed, nothing paid; an extra of $500 the client signs on his phone
  const c: Case = { contract: 300000, invoices: [{ kind: "deposit", total: 100000, paid: 0 }] };
  const who = { userId: ME, companyId: "co" };
  const waits = (touched: Touched) => [{ id: "op", at: "", op: { k: "co.approve" }, owner: who, stuck: true, touched }] as unknown as OwnedItem[];
  /** the extra approved here and waiting: the job and the change order are the phone's */
  const extra = (d: DB): DB => ({ ...approve(d, 50000), changeOrders: [{ id: "co", jobId: "j", status: "approved", lines: [], amountCents: 50000, taxCents: 0 }] });
  const waitsExtra = waits({ jobs: { j: "keep" }, changeOrders: { co: "keep" } });
  const progress = (d: DB, paid = 0): DB => ({ ...d, invoices: [...d.invoices, { id: "pr", customerId: "c", jobId: "j", kind: "progress", totalCents: 80000, paidCents: paid, dueDate: "2999-01-01" }] });
  const paidOn = (d: DB): DB => ({ ...d, invoices: d.invoices.map((i) => ({ ...i, paidCents: 100000 })) });
  it("the extra waits (the job is the phone's), the deposit is paid meanwhile: $2,500, not $3,500", () => {
    const d = keepQueuedRecords(hiddenOf(paidOn(real(c))), extra(hiddenOf(real(c))), waitsExtra, who);
    expect(visitDueCents(d, { jobId: "j" })).toBe(250000);
  });
  it.each([
    ["nothing changed there", (d: DB) => d, 350000],
    ["the office billed a stage of $800", (d: DB) => progress(d), 350000],
    ["…and it is paid already", (d: DB) => progress(d, 80000), 270000],
    ["the deposit was voided", (d: DB) => ({ ...d, invoices: [] }), 350000],
    ["the server has the extra already", (d: DB) => extra(d), 350000],
  ])("the extra waits, meanwhile: %s", (_name, there, due) => {
    const d = keepQueuedRecords(hiddenOf(there(real(c))), extra(hiddenOf(real(c))), waitsExtra, who);
    expect(visitDueCents(d, { jobId: "j" })).toBe(due);
  });
  it("a deposit invoice made here waits: what it bills is not left to take a second time", () => {
    const none: Case = { contract: 300000, invoices: [] };
    const h = hiddenOf(real(none));
    const phone: DB = { ...h, invoices: [{ id: "dep", customerId: "c", jobId: "j", kind: "deposit", totalCents: 100000, paidCents: 100000, dueDate: "2999-01-01" }] };
    expect(visitDueCents(keepQueuedRecords(h, phone, waits({ invoices: { dep: "keep" } }), who), { jobId: "j" })).toBe(200000);
  });
  it("his payment of the deposit waits, the server has it already: $2,000, not $1,000; it has not — the same", () => {
    const phone = paidOn(hiddenOf(real(c)));
    for (const server of [paidOn(real(c)), real(c)]) {
      const d = keepQueuedRecords(hiddenOf(server), phone, waits({ invoices: { i0: "keep" } }), who);
      expect(visitDueCents(d, { jobId: "j" })).toBe(200000);
      expect(invoiceState(d.invoices[0]!)).toBe("paid");
    }
  });
  it("the whole visit paid here waits: nothing is left to take, whether the server has it or not", () => {
    const h = hiddenOf(real(c));
    const phone: DB = { ...paidOn(h), invoices: [...paidOn(h).invoices, { id: "fin", customerId: "c", jobId: "j", kind: "final", totalCents: 200000, paidCents: 200000, dueDate: "2999-01-01" }] };
    const done = paidOn(real({ ...c }));
    done.invoices.push({ id: "fin", customerId: "c", jobId: "j", kind: "final", totalCents: 200000, paidCents: 200000, dueDate: "2999-01-01" });
    for (const server of [real(c), done]) {
      const d = keepQueuedRecords(hiddenOf(server), phone, waits({ invoices: { i0: "keep", fin: "keep" } }), who);
      expect(visitDueCents(d, { jobId: "j" })).toBe(0);
    }
  });
  it("real sums are not touched", () => {
    const r = real(c);
    const d = keepQueuedRecords(paidOn(r), approve(r, 50000), waits({ jobs: { j: "keep" } }), who);
    expect(d.jobs[0]!.amountCents).toBe(350000);
  });
});

describe("a minus larger than what is left to take", () => {
  it("the sheet does not refuse it on a job whose sum is not here (a credit note of the office); the office's phone does, as before", () => {
    const r = real({ contract: 300000, invoices: [{ kind: "deposit", total: 250000, paid: 250000 }] });
    const h = hiddenOf(r);
    expect(h.jobs[0]!.amountCents).toBe(50000);
    expect(overWholeJob(h.jobs[0], -80000)).toBe(false);
    expect(overRemoveLimit(-80000, removeLimitCents(h, "j"))).toBe(true); // «Офис вернёт или зачтёт разницу» stays
    expect([overWholeJob(r.jobs[0], -80000), overWholeJob(r.jobs[0], -300001), overWholeJob(undefined, -1)]).toEqual([false, true, true]);
  });
});

describe("somebody else's money on its way (ACH)", () => {
  // a final of $500, $200 of it on its way: the server gives $300 to take and says so
  const h = (onItsWay: boolean) => withVisitDues({ ...real({ contract: 50000, invoices: [] }), jobs: [{ id: "j", customerId: "c", propertyId: "p", title: "J", status: "scheduled", amountCents: 0, amountHidden: true }],
    invoices: [{ id: "f", customerId: "c", jobId: "j", kind: "final", totalCents: 0, paidCents: 0, dueDate: "2999-01-01", amountHidden: true, payState: "unpaid", ...(onItsWay ? { onItsWay: true } : {}) }] } as DB, [{ job_id: "j", invoice_id: "f", amount_cents: 30000 }]);
  it("an extra makes an invoice of its own, as the server; no money on its way — the final grows", () => {
    expect(newInvoiceCents(h(true), "j", 9000)).toBe(9000);
    expect(newInvoiceCents(h(false), "j", 9000)).toBeNull();
  });
  it("the rest taken here: what is left of the invoice is not known, never «$0» in the client's receipt", () => {
    const i = { ...h(true).invoices[0]!, totalCents: 0 };
    expect(dueUnknown(i)).toBe(true);
    expect(dueUnknown({ ...i, payState: "paid", onItsWay: undefined })).toBe(false);
    // right after he took the $300, before any read: the same
    expect(dueUnknown({ ...i, totalCents: 30000, paidCents: 30000 })).toBe(true);
    expect(invoiceState({ ...i, totalCents: 30000, paidCents: 30000 })).toBe("partial");
    const p = { id: "pay", invoiceId: "f", customerId: "c", amountCents: 30000, method: "cash" as const, at: "2026-12-24T18:00:00Z", receiptNumber: "RCT-1" };
    const doc = (inv: Invoice) => receiptHtml({ ...h(true), invoices: [inv], customers: [{ id: "c", name: "Test Client" }], properties: [], members: [], company: null, creditApplications: [], payments: [p] } as unknown as DB, p, { name: "Co", contacts: [], licenses: [] } as never, { lang: "en" });
    expect(doc(i)).toContain("$300.00");
    expect(doc(i)).not.toMatch(/\$0\.00|Balance remaining|Invoice total/i);
    // the sums known: as before
    expect(doc({ ...i, amountHidden: undefined, totalCents: 50000, paidCents: 30000 })).toMatch(/Balance remaining[\s\S]*\$200\.00/i);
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
    expect(invoiceState({ ...i, totalCents: 500, paidCents: 200 })).toBe("partial");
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
