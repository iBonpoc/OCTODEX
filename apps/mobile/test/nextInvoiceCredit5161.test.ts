/**
 * unit:nextInvoiceCredit5161 — #5161 part 4 (spec 82 §15.9а): what is not given back yet of a reduced order comes off the job's next
 * invoice by itself. The founder's numbers: the job $3,300, paid $3,000, to give back $500, the new invoice $800 → $300 due. The rule, the
 * demo's store (issue, void, a visit's payment, «Вернуть») and the cloud's phone before the server has answered.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", () => import("./support/miniReact"));
vi.mock("react/jsx-runtime", () => import("./support/miniReact"));
vi.mock("react/jsx-dev-runtime", () => import("./support/miniReact"));
vi.mock("expo-crypto", () => ({ randomUUID: () => globalThis.crypto.randomUUID() }));
const storage = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => storage.get(k) ?? null,
    setItem: async (k: string, v: string) => void storage.set(k, v),
    getAllKeys: async () => [...storage.keys()],
    multiRemove: async (ks: string[]) => ks.forEach((k) => storage.delete(k)),
    removeItem: async (k: string) => void storage.delete(k),
  },
}));
vi.mock("@/cloud/client", () => ({ supabase: {} }));
const auth = { ready: true, session: null as object | null, company: null as object | null, userId: null as string | null };
vi.mock("@/cloud/auth", () => ({ useAuth: () => auth }));
type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
const deferred = <T,>(): Deferred<T> => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const server = { loads: [] as Deferred<unknown>[], sends: [] as { op: { k: string } & Record<string, unknown>; d: Deferred<void> }[] };
vi.mock("@/cloud/repo", async (orig) => ({
  ...(await orig<object>()),
  loadCompanyDB: () => {
    const d = deferred<unknown>();
    server.loads.push(d);
    return d.promise;
  },
}));
vi.mock("@/cloud/ops", async (orig) => ({
  ...(await orig<object>()),
  applyOp: (op: { k: string }) => {
    const d = deferred<void>();
    server.sends.push({ op: op as { k: string } & Record<string, unknown>, d });
    return d.promise;
  },
  renewSession: async () => {},
  sendVisitPoint: () => new Promise(() => {}),
}));
vi.mock("@/cloud/outboxTiming", () => ({ SEND_AFTER_MS: 0, readyToSend: () => true }));
vi.mock("@/data/appActive", () => ({ onAppActive: () => () => {}, onAppLeave: () => () => {} }));
vi.mock("@/data/outboxRetry", async (orig) => ({ ...(await orig<object>()), backoffMs: () => 0 }));

import { render, settle, type Root } from "./support/miniReact";
import { StoreProvider } from "../src/data/store";
import { makeSeed } from "../src/data/seed";
import type { CreditApplication, CreditNote, DB, Invoice, Job } from "../src/data/types";
import { voidRefusal, voidWhy } from "../src/features/contractInvoice";
import { creditsAhead, moneyBack } from "../src/features/contractKind";
import { owedByJob } from "../src/features/client/nextStep";
import { invoiceMessage } from "../src/features/docPdf";
import { reminderMessage } from "../src/features/invoiceRemind";
import { creditLeft, dueNotSure, nextInvoiceCredit } from "../src/features/payments/creditNote";
import { visitDueCents, visitDueParts, withVisitDues } from "../src/features/visitDue";
import { tFor } from "../src/i18n/translate";

type Value = {
  db: DB; mode: string; role: string; setRole: (r: string) => void; setOnline: (on: boolean) => void;
  issueInvoice: (jobId: string, kind: "progress" | "final", cents: number, title: string) => (() => void) | null;
  voidInvoice: (id: string, reason: string) => string | null;
  payVisit: (visitId: string, method: "cash") => () => void;
  creditNoteDemo: (id: string, c: { kind: "payBack"; on: boolean }) => string | null;
};
type P = { children: null };
const valueOf = (r: Root<P>) => (r.out as { props: { value: Value } }).props.value;
let root: Root<P> | null = null;
beforeEach(() => {
  storage.clear();
  server.loads.length = 0;
  server.sends.length = 0;
  Object.assign(auth, { session: null, userId: null, company: null });
});
afterEach(() => {
  root?.unmount();
  root = null;
});

const NOTE_AT = "2026-12-10T10:00:00.000Z";
const note = (over: Partial<CreditNote> = {}): CreditNote => ({
  id: "n", number: "CN-0009", customerId: "c", jobId: "j", changeOrderId: "co", amountCents: 50000, taxCents: 0, refundedCents: 0, refundSentCents: 0,
  payBack: false, appliedCents: 0, autoCredit: false, status: "open", createdAt: NOTE_AT, ...over,
});
/** the seed's first job made the founder's: $3,300, the stage $3,000 paid, −$500 to give back */
const scene = (n: Partial<CreditNote> = {}) => (d: DB): DB => {
  const job = d.jobs[0]!;
  const customerId = d.properties.find((p) => p.id === job.propertyId)!.customerId;
  const gone = new Set(d.invoices.filter((i) => i.jobId === job.id).map((i) => i.id));
  return {
    ...d,
    jobs: d.jobs.map((j) => (j.id === job.id ? { ...j, customerId, estimateId: undefined, taxEnabled: false, amountCents: 330000 } : j)),
    invoices: d.invoices.filter((i) => !gone.has(i.id)).concat([{ id: "st", number: "INV-0900", customerId, jobId: job.id, kind: "progress", title: "Stage", totalCents: 300000, subtotalCents: 300000, taxCents: 0, paidCents: 300000, dueDate: "2026-12-01", sentAt: "2026-12-01T10:00:00.000Z" }]),
    payments: [...d.payments.filter((p) => !p.invoiceId || !gone.has(p.invoiceId)), { id: "p-st", invoiceId: "st", customerId, amountCents: 300000, method: "cash", at: "2026-12-01T10:00:00.000Z" }],
    creditNotes: [note({ customerId, jobId: job.id, ...n })],
    creditApplications: [],
  };
};
const open = async (mutateDb: (d: DB) => DB) => {
  storage.set("octo.db.v5", JSON.stringify({ day: "2026-11-01", db: mutateDb(makeSeed()) }));
  const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
  for (let i = 0; i < 40 && !(r.out && valueOf(r).db.jobs.length); i++) {
    await settle();
    await new Promise((res) => setTimeout(res, 20));
  }
  return r;
};
const theNote = (d: DB) => d.creditNotes!.find((x) => x.id === "n")!;
const fresh = (d: DB) => d.invoices.find((i) => i.jobId === d.jobs[0]!.id && i.id !== "st");
const owes = (i: Invoice) => i.totalCents - i.paidCents;

describe("unit:nextInvoiceCredit5161 — the demo's store", () => {
  it("the new invoice $800 → $300 due, the total and the tax as they were, the note closed; «Вернуть» gives the note back", async () => {
    const r = await open(scene());
    const undo = valueOf(r).issueInvoice(valueOf(r).db.jobs[0]!.id, "final", 80000, "Final balance")!;
    await settle();
    const d = valueOf(r).db;
    expect(fresh(d)).toMatchObject({ totalCents: 80000, subtotalCents: 80000, taxCents: 0, paidCents: 50000, creditedCents: 50000 });
    expect([creditLeft(theNote(d)), theNote(d).status]).toEqual([0, "closed"]);
    expect(d.creditApplications).toEqual([expect.objectContaining({ creditNoteId: "n", invoiceId: fresh(d)!.id, amountCents: 50000 })]);
    undo();
    await settle();
    const was = valueOf(r).db;
    expect([fresh(was), creditLeft(theNote(was)), theNote(was).status, was.creditApplications]).toEqual([undefined, 50000, "open", []]);
  });
  it("$200 given back already → $500 due; «Вернём деньгами» → $800; another job's note without «в следующий» → $800", async () => {
    for (const [n, due] of [[{ refundedCents: 20000 }, 50000], [{ payBack: true }, 80000], [{ jobId: "other" }, 80000], [{ jobId: "other", autoCredit: true }, 30000]] as const) {
      // the note of another job bills nothing back here: the contract itself leaves $800
      const r = await open((d) => { const x = scene(n)(d); return "jobId" in n ? { ...x, jobs: x.jobs.map((j, i) => (i === 0 ? { ...j, amountCents: 380000 } : j)) } : x; });
      valueOf(r).issueInvoice(valueOf(r).db.jobs[0]!.id, "final", 80000, "Final balance");
      await settle();
      expect(owes(fresh(valueOf(r).db)!), JSON.stringify(n)).toBe(due);
      r.unmount();
      root = null;
      storage.clear();
    }
  });
  it("an invoice less than the note — closed by it, the difference waits for the next one", async () => {
    const r = await open(scene());
    const job = valueOf(r).db.jobs[0]!.id;
    valueOf(r).issueInvoice(job, "progress", 30000, "Stage 2");
    await settle();
    expect([owes(fresh(valueOf(r).db)!), creditLeft(theNote(valueOf(r).db))]).toEqual([0, 20000]);
    valueOf(r).issueInvoice(job, "final", 50000, "Final balance");
    await settle();
    expect([valueOf(r).db.invoices.find((i) => i.jobId === job && i.kind === "final")!.paidCents, creditLeft(theNote(valueOf(r).db))]).toEqual([20000, 0]);
  });
  it("voided — $500 waits again; issued again it is taken once", async () => {
    const r = await open(scene());
    const job = valueOf(r).db.jobs[0]!.id;
    valueOf(r).issueInvoice(job, "final", 80000, "Final balance");
    await settle();
    expect(valueOf(r).voidInvoice(fresh(valueOf(r).db)!.id, "wrong sum")).toBeNull();
    await settle();
    let d = valueOf(r).db;
    expect([creditLeft(theNote(d)), theNote(d).status, theNote(d).payBack, d.creditApplications]).toEqual([50000, "open", false, []]);
    expect(d.voidInvoices!.find((i) => i.jobId === job)).toMatchObject({ totalCents: 80000, paidCents: 0, status: "void" });
    valueOf(r).issueInvoice(job, "final", 80000, "Final balance");
    await settle();
    d = valueOf(r).db;
    expect([owes(fresh(d)!), creditLeft(theNote(d)), d.creditApplications!.length]).toEqual([30000, 0, 1]);
  });
  it("a visit shows and takes $300: the final is $800, the note is spent; «Вернуть» — all of it back", async () => {
    const r = await open((d0) => {
      const d = scene()(d0);
      return { ...d, visits: d.visits.map((v, i) => (i === 0 ? { ...v, jobId: d.jobs[0]!.id, step: "signed" as const, payment: undefined } : v)) };
    });
    const v = valueOf(r).db.visits[0]!;
    expect(visitDueParts(valueOf(r).db, v)).toEqual([{ rest: true, amountCents: 30000, creditCents: 50000 }]);
    const undo = valueOf(r).payVisit(v.id, "cash");
    await settle();
    const d = valueOf(r).db;
    expect(fresh(d)).toMatchObject({ kind: "final", totalCents: 80000, paidCents: 80000, creditedCents: 50000 });
    expect(d.payments.filter((p) => p.invoiceId === fresh(d)!.id).map((p) => p.amountCents)).toEqual([30000]);
    expect(d.visits.find((x) => x.id === v.id)!.payment!.amountCents).toBe(30000);
    expect([creditLeft(theNote(d)), visitDueCents(d, v)]).toEqual([0, 0]);
    undo();
    await settle();
    expect([fresh(valueOf(r).db), creditLeft(theNote(valueOf(r).db)), visitDueCents(valueOf(r).db, v)]).toEqual([undefined, 50000, 30000]);
  });
});

describe("unit:nextInvoiceCredit5161 — the cloud's phone", () => {
  it("the invoice issued here owes $300 at once; the note is left to the server; a second invoice does not take the same money", async () => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "co1", companyName: "A", role: "owner" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    const d0 = scene()(makeSeed());
    for (const l of server.loads) l.resolve(d0);
    for (let i = 0; i < 40 && !(r.out && valueOf(r).db.jobs.length); i++) {
      await settle();
      await new Promise((res) => setTimeout(res, 20));
    }
    expect(valueOf(r).mode).toBe("cloud");
    const job = valueOf(r).db.jobs[0]!.id;
    valueOf(r).issueInvoice(job, "progress", 70000, "Stage 2");
    await settle();
    const d = valueOf(r).db;
    const i = fresh(d)!;
    expect([i.totalCents, i.creditedCents, owes(i), i.number]).toEqual([70000, 50000, 20000, undefined]);
    expect([creditLeft(theNote(d)), d.creditApplications]).toEqual([50000, []]);
    valueOf(r).issueInvoice(job, "final", 10000, "Final balance");
    await settle();
    expect(owes(valueOf(r).db.invoices.find((x) => x.jobId === job && x.kind === "final")!)).toBe(10000);
  });
});

describe("unit:nextInvoiceCredit5161 — the rule read by the screens", () => {
  const job = { id: "j", customerId: "c", amountCents: 330000 } as Job;
  const st = { id: "st", number: "INV-1", customerId: "c", jobId: "j", kind: "progress", totalCents: 300000, paidCents: 300000, dueDate: "2026-12-01", sentAt: "2026-12-01T10:00:00Z" } as Invoice;
  const base = (over: Partial<DB> = {}) => ({ jobs: [job], invoices: [st], payments: [], properties: [], creditNotes: [note()], creditApplications: [], ...over }) as unknown as DB;
  const here = { ...st, id: "new", number: undefined, kind: "final", totalCents: 80000, paidCents: 50000, creditedCents: 50000, creditHereCents: 50000, sentAt: "2026-12-20T10:00:00Z" } as Invoice;

  it("the plan: $500 of $800; another client's note — nothing", () => {
    expect(nextInvoiceCredit(base(), { customerId: "c", jobId: "j" }, 80000)).toEqual({ parts: [{ creditNoteId: "n", amountCents: 50000 }], cents: 50000 });
    expect(nextInvoiceCredit(base({ creditNotes: [note({ customerId: "z", autoCredit: true })] }), { customerId: "c", jobId: "j" }, 80000).cents).toBe(0);
  });
  it("the invoice the server has not answered: its deduction is this job's own, nothing is owed to the client twice", () => {
    const d = base({ invoices: [st, here] });
    expect(creditsAhead(d).creditNotes[0]).toMatchObject({ appliedCents: 50000, status: "closed" });
    expect(owedByJob(d, job).cents).toBe(0);
    expect(moneyBack(d, job)).toMatchObject({ inCents: 0, outCents: 0, openCents: 0 });
  });
  it("voided here, the server has not answered: its credit waits again", () => {
    const app: CreditApplication = { id: "a", creditNoteId: "n", invoiceId: "old", amountCents: 50000, createdAt: "2026-12-20T10:00:00Z" };
    const d = base({ creditNotes: [note({ appliedCents: 50000, status: "closed" })], creditApplications: [app], voidInvoices: [{ ...here, id: "old", creditHereCents: undefined, status: "void" }] });
    expect(nextInvoiceCredit(d, { customerId: "c", jobId: "j" }, 80000).cents).toBe(50000);
  });
  it("a tech: the server's ready $300, not less by it twice; a refund of another job makes it less than what is not billed", () => {
    const tech = base({ creditNotes: [] });
    expect(visitDueCents(withVisitDues(tech, [{ job_id: "j", invoice_id: null, amount_cents: 30000 }]), { jobId: "j" })).toBe(30000);
    expect(visitDueCents(withVisitDues(tech, [{ job_id: "j", invoice_id: null, amount_cents: 10000 }]), { jobId: "j" })).toBe(10000);
    const none = withVisitDues(tech, [{ job_id: "j", invoice_id: null, amount_cents: -20000 }]);
    expect(visitDueCents(none, { jobId: "j" })).toBe(0);
    expect(visitDueCents({ ...none, jobs: [{ ...none.jobs[0]!, amountCents: 410000 }] }, { jobId: "j" })).toBe(60000);
  });
  it("void: paid only by the deduction — yes; sent before the change order, or credited by its approval — no, with its own words; money — «paid»", () => {
    const app = (createdAt: string): CreditApplication => ({ id: "a", creditNoteId: "n", invoiceId: "new", amountCents: 50000, createdAt });
    const d = (i: Partial<Invoice>, a = app("2026-12-20T10:00:00Z"), n: Partial<CreditNote> = {}) => base({ invoices: [st, { ...here, creditHereCents: undefined, number: "INV-2", ...i }], creditApplications: [a], creditNotes: [note({ appliedCents: 50000, status: "closed", ...n })] });
    expect(voidRefusal(d({}), "new", "x", "director")).toBeNull();
    expect(voidRefusal(d({ sentAt: "2026-12-01T10:00:00Z" }), "new", "x", "director")).toBe("credit");
    expect(voidRefusal(d({ sentAt: NOTE_AT }), "new", "x", "director")).toBe("credit");
    expect(voidRefusal(d({ sentAt: undefined }), "new", "x", "director")).toBe("credit");
    expect(voidRefusal(d({}, app(NOTE_AT)), "new", "x", "director")).toBe("credit");
    expect(voidRefusal(d({ sentAt: "2026-12-01T10:00:00Z" }, undefined, { jobId: "other" }), "new", "x", "director")).toBeNull();
    expect(voidRefusal(d({ paidCents: 60000 }), "new", "x", "director")).toBe("paid");
    expect(tFor("en")(voidWhy("credit"))).toContain("create a new change order");
    expect(voidWhy("paid")).toBe("inv.void.why.paid");
  });
  it("the client is told no sum until the server has answered; then — $300 as always", () => {
    const d = base({ invoices: [st, here], company: null });
    expect([dueNotSure(d, here, "cloud"), dueNotSure(d, here, "demo"), dueNotSure(d, { ...here, number: "INV-2" }, "cloud"), dueNotSure(base({ creditNotes: [] }), { ...here, paidCents: 0, creditedCents: undefined, creditHereCents: undefined }, "cloud")]).toEqual([true, false, false, false]);
    const company = { name: "Acme" } as never;
    for (const lang of ["en", "ru", "es"] as const) {
      for (const m of [invoiceMessage(d, here, company, lang, "https://x.test/p/t", true), reminderMessage(d, here, "Acme", lang, Date.parse("2026-12-01"), "https://x.test/p/t", true)]) {
        expect(m.text).toContain("Acme");
        expect(m.text).toContain("https://x.test/p/t");
        expect(m.text).not.toMatch(/\$|\{/);
      }
    }
    expect(invoiceMessage(d, { ...here, number: "INV-2" }, company, "en").text).toContain("$300.00");
  });
});
