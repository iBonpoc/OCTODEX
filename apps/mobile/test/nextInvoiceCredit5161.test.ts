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
import { keepQueuedRecords } from "../src/data/recordOverlay";
import { withoutTechPrices } from "../src/data/techCache";
import { moneyIn, paidPartWords } from "../src/features/invoiceStatus";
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
  db: DB; mode: string; role: string; rejectedOps: unknown[]; setRole: (r: string) => void; setOnline: (on: boolean) => void;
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
/** #5406: a note pays elsewhere within the money received on its job — the other job brought $1,000 */
const paidOther = <T extends Pick<DB, "invoices" | "payments">>(d: T): T => ({
  ...d,
  invoices: [...d.invoices, { ...d.invoices[0]!, id: "oth", number: "INV-0800", jobId: "other", kind: "progress", status: undefined, totalCents: 100000, paidCents: 100000, creditedCents: undefined }],
  payments: [...d.payments, { id: "p-oth", invoiceId: "oth", customerId: d.invoices[0]!.customerId, amountCents: 100000, method: "cash", at: "2026-12-01T10:00:00.000Z" }],
});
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
      const r = await open((d) => { const x = scene(n)(d); return "jobId" in n ? { ...paidOther(x), jobs: x.jobs.map((j, i) => (i === 0 ? { ...j, amountCents: 380000 } : j)) } : x; });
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

describe("unit:nextInvoiceCredit5161 — the cloud: the server's answer, its refusal, «Вернуть», the void", () => {
  const load = async (d0: DB) => {
    for (const l of server.loads.splice(0)) l.resolve(d0);
    for (let i = 0; i < 6; i++) { await settle(); await new Promise((res) => setTimeout(res, 10)); }
  };
  const cloud = async (d0: DB) => {
    Object.assign(auth, { session: {}, userId: "u1", company: { companyId: "co1", companyName: "A", role: "owner" } });
    const r = (root = render(StoreProvider as (p: P) => unknown, { children: null }));
    await settle();
    await load(d0);
    expect(valueOf(r).mode).toBe("cloud");
    return r;
  };
  const sent = async (k: string) => {
    for (let i = 0; i < 40 && !server.sends.some((x) => x.op.k === k); i++) { await settle(); await new Promise((res) => setTimeout(res, 10)); }
    return server.sends.find((x) => x.op.k === k)!;
  };
  /** the read after it: the invoice with its number and its credit, the note less by it */
  const answered = (d0: DB, i: Invoice): DB => ({
    ...d0,
    invoices: [...d0.invoices, { ...i, creditHereCents: undefined, number: "INV-0901", paidCents: 50000, creditedCents: 50000 }],
    creditNotes: [{ ...theNote(d0), appliedCents: 50000, status: "closed" }],
    creditApplications: [{ id: "a", creditNoteId: "n", invoiceId: i.id, amountCents: 50000, createdAt: "2026-12-20T10:00:00.000Z" }],
  });
  const ready = () => scene()(makeSeed());

  it("the read after the answer: taken once, the phone's mark is gone; voided and issued again — $500 is taken again, once", async () => {
    const d0 = ready();
    const r = await cloud(d0);
    const job = d0.jobs[0]!.id;
    valueOf(r).issueInvoice(job, "final", 80000, "Final balance");
    const op = await sent("invoice.issue");
    const mine = fresh(valueOf(r).db)!;
    expect(mine.creditHereCents).toBe(50000);
    op.d.resolve();
    await settle();
    for (let i = 0; i < 40 && !server.loads.length; i++) { await settle(); await new Promise((res) => setTimeout(res, 10)); }
    await load(answered(d0, mine));
    let d = valueOf(r).db;
    expect([fresh(d)!.number, owes(fresh(d)!), fresh(d)!.creditHereCents, creditsAhead(d).creditNotes[0]!.appliedCents]).toEqual(["INV-0901", 30000, undefined, 50000]);
    expect(valueOf(r).voidInvoice(mine.id, "wrong sum")).toBeNull();
    await settle();
    valueOf(r).issueInvoice(job, "final", 80000, "Final balance");
    await settle();
    d = valueOf(r).db;
    expect([owes(fresh(d)!), fresh(d)!.creditHereCents, creditLeft(creditsAhead(d).creditNotes[0]!)]).toEqual([30000, 50000, 0]);
    expect(theNote(d).appliedCents).toBe(50000);
  });
  it("the server refused the invoice: after the read it is gone and $500 waits", async () => {
    const d0 = ready();
    const r = await cloud(d0);
    valueOf(r).issueInvoice(d0.jobs[0]!.id, "final", 80000, "Final balance");
    await sent("invoice.issue");
    const { PermanentError } = await vi.importActual<typeof import("../src/cloud/ops")>("../src/cloud/ops");
    // five tries of the queue, each refused the same; then the card
    for (let i = 0; i < 12 && !valueOf(r).rejectedOps.length; i++) {
      for (const x of server.sends.splice(0)) x.d.reject(new PermanentError("over the contract", 400, "23514", "invoice_over_contract"));
      await settle();
      valueOf(r).setOnline(false);
      await settle();
      valueOf(r).setOnline(true);
      await settle();
    }
    expect(valueOf(r).rejectedOps).toHaveLength(1);
    for (let i = 0; i < 40 && !server.loads.length; i++) { await settle(); await new Promise((res) => setTimeout(res, 10)); }
    await load(d0);
    const d = valueOf(r).db;
    expect([fresh(d), creditLeft(creditsAhead(d).creditNotes[0]!)]).toEqual([undefined, 50000]);
  });
  it("«Вернуть» before it goes: the invoice is gone, the next one takes $500", async () => {
    const d0 = ready();
    const r = await cloud(d0);
    valueOf(r).setOnline(false);
    await settle();
    const undo = valueOf(r).issueInvoice(d0.jobs[0]!.id, "final", 80000, "Final balance")!;
    await settle();
    undo();
    await settle();
    expect([fresh(valueOf(r).db), creditLeft(creditsAhead(valueOf(r).db).creditNotes[0]!)]).toEqual([undefined, 50000]);
    valueOf(r).issueInvoice(d0.jobs[0]!.id, "final", 80000, "Final balance");
    await settle();
    expect(owes(fresh(valueOf(r).db)!)).toBe(30000);
  });
  it("a visit's payment sends the money in hand — $300", async () => {
    const d1 = ready();
    const d0 = { ...d1, visits: d1.visits.map((v, i) => (i === 0 ? { ...v, jobId: d1.jobs[0]!.id, step: "signed" as const, payment: undefined } : v)) };
    const r = await cloud(d0);
    valueOf(r).payVisit(d0.visits[0]!.id, "cash");
    expect((await sent("visit.pay")).op).toMatchObject({ amountCents: 30000 });
    expect(fresh(valueOf(r).db)).toMatchObject({ totalCents: 80000, paidCents: 80000, creditedCents: 50000 });
  });
});

describe("unit:nextInvoiceCredit5161 — a read laid under what still waits (recordOverlay)", () => {
  const me = { userId: "u1", companyId: "c1" };
  const inv = (over: Partial<Invoice>): Invoice => ({ id: "x", customerId: "c", jobId: "j", kind: "progress", totalCents: 60000, paidCents: 60000, creditedCents: 60000, dueDate: "2026-12-20", sentAt: "2026-12-20T10:00:00Z", ...over });
  const db = (over: Partial<DB>) => ({ jobs: [], invoices: [], payments: [], creditNotes: [note({ amountCents: 100000 })], creditApplications: [], ...over }) as unknown as DB;
  const app: CreditApplication = { id: "a", creditNoteId: "n", invoiceId: "x", amountCents: 60000, createdAt: "2026-12-20T10:00:01Z" };
  const read = (i: Partial<Invoice>, cents: number) => db({ invoices: [inv({ number: "INV-9", ...i })], creditNotes: [note({ amountCents: 100000, appliedCents: cents })], creditApplications: [{ ...app, amountCents: cents }] });

  it("the note $1,000, the invoice took $600; the op went while the read was on its way: $400 is left, not $0", () => {
    const out = keepQueuedRecords(read({}, 60000), db({ invoices: [inv({ creditHereCents: 60000 })] }), [], me, [], [{ invoices: { x: "keep" } }]);
    expect(out.invoices[0]).toMatchObject({ number: "INV-9", creditedCents: 60000, paidCents: 60000 });
    expect(out.invoices[0]!.creditHereCents).toBeUndefined();
    expect(out.creditApplications).toEqual([{ ...app, amountCents: 60000 }]);
    expect(nextInvoiceCredit(out, { customerId: "c", jobId: "j" }, 500000).cents).toBe(40000);
  });
  it("paid in full here only by a credit the server did not take: no day of payment", () => {
    const mine = inv({ totalCents: 80000, paidCents: 80000, creditedCents: 50000, creditHereCents: 50000, paidAt: "2026-12-20T11:00:00Z" });
    const out = keepQueuedRecords(read({ totalCents: 80000, paidCents: 0, creditedCents: undefined }, 0), db({ invoices: [mine] }), [], me, [], [{ invoices: { x: "keep" } }]);
    expect([out.invoices[0]!.paidCents, out.invoices[0]!.creditedCents, out.invoices[0]!.paidAt]).toEqual([30000, undefined, undefined]);
  });
  it("its payment still waits: the money taken here stays on it, the credit is the server's — also one this phone did not know", () => {
    const pay = { id: "p", invoiceId: "x", customerId: "c", amountCents: 20000, method: "cash", at: "2026-12-20T11:00:00Z" } as const;
    const wait = [{ id: "o", op: { k: "payment.record" }, at: "2026-12-20T11:00:00Z", tries: 0, owner: me, touched: { invoices: { x: "keep" }, payments: { p: "keep" } } }] as never;
    for (const here of [{ paidCents: 80000, creditedCents: 60000, creditHereCents: 60000 }, { paidCents: 20000, creditedCents: undefined }]) {
      const out = keepQueuedRecords(read({ totalCents: 110000, paidCents: 60000 }, 60000), db({ invoices: [inv({ totalCents: 110000, ...here })], payments: [pay] }), wait, me);
      expect([out.invoices[0]!.paidCents, out.invoices[0]!.creditedCents, out.payments.length]).toEqual([80000, 60000, 1]);
      expect(nextInvoiceCredit(out, { customerId: "c", jobId: "j" }, 500000).cents).toBe(40000);
    }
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
  it("a phone's copy cleaned for a tech: a refund larger than what is not billed stays counted — an extra signed later covers it first", () => {
    const d = withoutTechPrices(base({ ...paidOther(base()), creditNotes: [note({ jobId: "other", autoCredit: true })], estimates: [], changeOrders: [], jobLines: [], activities: [], catalog: [], visits: [], leads: [], customers: [], expenses: [], notices: [] } as never), "tech");
    expect(d.jobs[0]).toMatchObject({ amountHidden: true, overbilledCents: 20000 });
    expect(visitDueCents(d, { jobId: "j" })).toBe(0);
    // less than what is not billed: taken once, not again by the notes of the copy
    const once = withoutTechPrices(base({ ...paidOther(base()), creditNotes: [note({ jobId: "other", autoCredit: true, amountCents: 10000 })], estimates: [], changeOrders: [], jobLines: [], activities: [], catalog: [], visits: [], leads: [], customers: [], expenses: [], notices: [] } as never), "tech");
    expect(visitDueCents(once, { jobId: "j" })).toBe(20000);
  });
  it("«оплачено» is money only: the refund taken off is said apart", () => {
    const ru = tFor("ru") as never, m = (c: number) => `$${c / 100}`;
    expect(paidPartWords(here, ru, m)).toEqual(["вычли возврат $500"]);
    expect(paidPartWords({ ...here, paidCents: 60000 }, ru, m)).toEqual(["оплачено $100", "вычли возврат $500"]);
    expect([paidPartWords({ ...here, paidCents: 80000 }, ru, m), moneyIn(here)]).toEqual([[], 0]);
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
    expect(tFor("en")(voidWhy("credit"))).toContain("make a change order");
    expect(voidWhy("paid")).toBe("inv.void.why.paid");
  });
  it("the client is told no sum until the server has answered; then — $300 as always", () => {
    const d = base({ invoices: [st, here], company: null });
    expect([dueNotSure(d, here, "cloud"), dueNotSure(d, here, "demo"), dueNotSure(d, { ...here, number: "INV-2" }, "cloud"), dueNotSure(base({ creditNotes: [] }), { ...here, paidCents: 0, creditedCents: undefined, creditHereCents: undefined }, "cloud")]).toEqual(["credit", null, null, "plain"]);
    const company = { name: "Acme" } as never;
    for (const [lang, word] of [["en", /refund/], ["ru", /возврат/], ["es", /reembolso/]] as const) for (const sure of ["credit", "plain"] as const) {
      for (const m of [invoiceMessage(d, here, company, lang, "https://x.test/p/t", sure), reminderMessage(d, here, "Acme", lang, Date.parse("2026-12-01"), "https://x.test/p/t", sure)]) {
        // the client is not told of a refund this phone does not know
        expect(word.test(m.text)).toBe(sure === "credit");
        expect(m.text).toContain("Acme");
        expect(m.text).toContain("https://x.test/p/t");
        expect(m.text).not.toMatch(/\$|\{/);
      }
    }
    expect(invoiceMessage(d, { ...here, number: "INV-2" }, company, "en").text).toContain("$300.00");
  });
});
