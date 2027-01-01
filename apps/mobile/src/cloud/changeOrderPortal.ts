/**
 * The client's page of a change order (/p/<token>; #3131 В3б-2b, spec 82 §4.3). Cloud: public.portal_change_order /
 * portal_accept_change_order / portal_decline_change_order (migration 20261117890000; security definer, anon) — the server
 * gives only what the page prints, never a cost. Demo: the same shape from this device's data, by the link the store hands out
 * there (`demo-<id>`, store.changeOrderLink).
 */
import type { ChangeOrder, DB } from "@/data/types";
import { billedByFinal } from "@/features/changeOrder/payWay";
import { docLanguageFor } from "@/data/people";
import { coNameOf, coClientLines, coSignedVia, coTextOf, coUnitOf } from "@/data/changeOrders";
import { tFor, type DocLang } from "@/i18n/translate";
import { sumCents, type LineGroup } from "@octo/estimating-engine";
import { contractInvoices } from "@/features/contractKind";
import { restName } from "@/features/clientLayout";
import { strokeCount } from "@/features/signatureInk";
import { supabase } from "./client";
import { rpcShown } from "./consentShown";
import type { ConsentShown } from "@/data/esign";
import type { PortalData } from "./portal";
import { companyFromRaw, placeFromRaw } from "./signedHead";

export interface ChangeOrderPortalLine {
  id: string;
  name: string;
  description?: string;
  quantity: string;
  unit?: string;
  unitPriceCents: number;
  /** #5571: the sum of the lines kept from the client, by kind — no quantity, no unit price */
  rest?: LineGroup;
}

export interface PortalCreditNote {
  number: string;
  amountCents: number;
  refundedCents: number;
  appliedCents: number;
  remainingCents: number;
  autoCredit: boolean;
  /** #5161: of the refund — sent by Stripe; of the credit — to an invoice outside this job's sum; given back as money. Absent — an older server */
  refundSentCents?: number;
  appliedOutCents?: number;
  payBack?: boolean;
  /** the numbers of the client's invoices it was credited to */
  appliedTo: string[];
}

/**
 * #4918 PR В (CA B&P §7159): the raw facts of THIS job the page builds «What the job total is made of» from — the same model as
 * the PDF and the card (`features/changeOrder/portalJobTotal.ts` → `changeOrderJobTotal`). The server's `job_total` of
 * portal_change_order (migration 20261220150000, «База №1»); the demo's — from this device. No cost; only this job.
 */
export interface PortalJobTotalRaw {
  /** this change order's number in the job's order */
  thisSeq?: number;
  /** the job's sum now (the approved change orders in it) */
  contractTotalCents: number;
  /** the job's approved change orders (this one too, when approved), by seq */
  changeOrders: { seq?: number; number?: string; cents: number; approvedAt?: string }[];
  /** the job's contract invoices (deposit / progress / final, drafts too — `sent` false), in the order they were made */
  invoices: { number?: string; kind: string; totalCents: number; paidCents: number; creditedCents: number; pendingCents: number; dueDate?: string; paidAt?: string; sent: boolean }[];
  /** Σ the job's credit notes but this change order's own (that one is `creditNote`) */
  creditNotesCents: number;
  /** #5161: what became of those; absent — not known (an older server): the page does not say it */
  creditNotesWas?: { refundedCents: number; sentCents?: number; appliedCents: number; appliedOutCents: number; leftNext: boolean; /** «вернём деньгами» for all of what is left */ leftPayBack: boolean };
  /** this change order's own invoice (Ф4/Ф5), its number */
  billedInvoiceNumber?: string;
  /** #5190: it went to an invoice of its own (not the final), standing or voided since; absent — a server before that migration */
  billedSeparately?: boolean;
  /** the company's day (YYYY-MM-DD): an invoice's «overdue» on an anonymous page is the company's, not the browser's */
  companyToday?: string;
}

export interface ChangeOrderPortalData {
  source: "local" | "cloud";
  /** local only: the change order on this device (the demo signs it through the store) */
  id?: string;
  /** «revoked»: the link ended, the change order or its job is gone; «closed»: the company closed (only its name) */
  status: "sent" | "approved" | "declined" | "revoked" | "closed";
  number?: string;
  seq?: number;
  reason?: string;
  lines: ChangeOrderPortalLine[];
  /** with tax; < 0 for a credit */
  amountCents: number;
  taxCents: number;
  estimateNumber?: string;
  jobTitle?: string;
  lang: DocLang;
  approvedAt?: string;
  /** how it was approved, and whether the client's signature is on it (#3797): «verbal» without a signature — the client may
   *  still sign it (the server adds the signature, signature_added). Unknown (an older server): neither said */
  approvalMethod?: "verbal" | "on_site" | "portal";
  signed?: boolean;
  declinedAt?: string;
  /** #3866 (spec 82 §14.3 Ф4, Ф5): the change order's own new invoice after the yes — what the page prints; `payToken`: the
   *  estimate's live link where it is paid, while it is owed. Absent: none (or an older server) */
  invoice?: { title: string; totalCents: number; dueDate?: string; paid: boolean; payToken?: string };
  /** #3867 (spec 82 §15.7): a minus past what the client paid — the credit note: what is owed to them and what became of it */
  creditNote?: PortalCreditNote;
  /** #4918 PR В: the raw facts of the job total (absent: an older server, or revoked / closed / declined) */
  jobTotal?: PortalJobTotalRaw;
  company: { name: string; phone?: string };
  /** #5330: only when the client has signed and the server gives the signature — what «Download the signed PDF» prints; none — no button */
  signedCopy?: ChangeOrderSignedCopy;
}

/** the client's own signature, the company's letterhead and where the work is — as an estimate's page gives them */
export interface ChangeOrderSignedCopy {
  signerName: string;
  /** when the client signed — not `approvedAt`: the office may have agreed it by word days before */
  signedAt: string;
  /** the drawn signature, the stored path */
  signature: string;
  /** the client agreed to sign electronically (E-SIGN); `consentText` — the very words shown, when the server tells them */
  consent: boolean;
  consentText?: string;
  company: PortalData["company"];
  property: PortalData["property"];
  /** the document as it was signed (`signed_copy`, migration 20261226360000); none — signed before it was kept: the paper is of today */
  paper?: ChangeOrderPaperKept;
}

/** what the server kept of the document in the moment of the signature; `price` — the job's price by it (no invoice, no payment) */
export type ChangeOrderPaperKept = Pick<ChangeOrderPortalData, "number" | "reason" | "lines" | "amountCents" | "taxCents" | "estimateNumber" | "jobTitle" | "lang"> & {
  price?: Pick<PortalJobTotalRaw, "thisSeq" | "contractTotalCents" | "changeOrders">;
};

/** the demo's link of a change order (store.changeOrderLink outside the cloud) */
export const DEMO_CO_PREFIX = "demo-";

const langOf = (x: unknown): DocLang => (x === "es" || x === "ru" ? x : "en");
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const str = (x: unknown): string | undefined => (typeof x === "string" && x.trim() ? x : undefined);

/** `lang` — the paper's: a line of what is kept from the client has the server's English words, the page says them in the client's language (#5571) */
const linesFrom = (x: unknown, lang: DocLang): ChangeOrderPortalLine[] =>
  (Array.isArray(x) ? (x as Record<string, unknown>[]) : []).map((l, i) => ({
    id: str(l.id) ?? String(i),
    name: str(l.rest) ? restName(l.rest as LineGroup, tFor(lang)) : str(l.name) ?? "",
    description: str(l.description),
    quantity: String(l.quantity ?? "1"),
    unit: str(l.unit),
    unitPriceCents: num(l.unitPriceCents),
    ...(str(l.rest) ? { rest: l.rest as LineGroup } : {}),
  }));

/** the server's answer → the page (an unknown status reads as an ended link: the page never shows what it does not know) */
export function fromServer(r: Record<string, unknown> | null | undefined): ChangeOrderPortalData | null {
  if (!r || typeof r !== "object") return null;
  const company = (r.company ?? {}) as Record<string, unknown>;
  const s = r.status;
  const status: ChangeOrderPortalData["status"] = s === "sent" || s === "approved" || s === "declined" || s === "closed" ? s : "revoked";
  return {
    source: "cloud",
    status,
    number: str(r.number),
    reason: str(r.reason),
    lines: linesFrom(r.lines, langOf(r.doc_language)),
    amountCents: num(r.amount_cents),
    taxCents: num(r.tax_cents),
    estimateNumber: str(r.estimate_number),
    jobTitle: str(r.job_title),
    lang: langOf(r.doc_language),
    approvedAt: str(r.approved_at),
    // the server says «manual» for the office's «yes» by the client's word (#3802); «verbal» is the page's own word for it
    approvalMethod: r.approval_method === "manual" || r.approval_method === "verbal" ? "verbal" : r.approval_method === "on_site" || r.approval_method === "portal" ? r.approval_method : undefined,
    signed: typeof r.signed === "boolean" ? r.signed : undefined,
    declinedAt: str(r.declined_at),
    ...invoiceFrom(r.invoice),
    ...creditNoteFrom(r.credit_note),
    ...(typeof r.seq === "number" ? { seq: r.seq } : {}),
    ...jobTotalFrom(r.job_total),
    company: { name: str(company.name) ?? "", phone: str(company.phone) },
    ...(status === "approved" ? signedCopyFrom(r) : {}),
  };
}

/** #5330: the server's `signature`, `company`, `property` → the signed copy; without the name, the moment or a drawn stroke — none */
function signedCopyFrom(r: Record<string, unknown>): Pick<ChangeOrderPortalData, "signedCopy"> {
  if (!r.signature || typeof r.signature !== "object") return {};
  const s = r.signature as Record<string, unknown>;
  const signerName = str(s.signer_name);
  const signedAt = str(s.signed_at);
  const signature = str(s.signature_svg);
  const kept = keptFrom(r.signed_copy, r.doc_language);
  if (!signerName || !signedAt || Number.isNaN(Date.parse(signedAt)) || !signature || strokeCount(signature) === 0) return {};
  return {
    signedCopy: {
      signerName,
      signedAt,
      signature,
      consent: s.esign_consent === true,
      ...(str(s.consent_text) ? { consentText: str(s.consent_text) } : {}),
      company: companyFromRaw((kept?.raw.company ?? r.company ?? undefined) as Parameters<typeof companyFromRaw>[0]),
      property: placeFromRaw((kept?.raw.property ?? r.property ?? undefined) as Parameters<typeof placeFromRaw>[0]),
      ...(kept ? { paper: kept.paper } : {}),
    },
  };
}

/** a kept line that can be printed: a bad one never takes the page down, nor the press of «Download» */
const wholeLine = (x: unknown): boolean => {
  if (!x || typeof x !== "object") return false;
  const { quantity: q, unitPriceCents } = x as Record<string, unknown>;
  return (typeof q === "string" || typeof q === "number") && /^-?\d+(\.\d+)?$/.test(String(q).trim()) && Number.isSafeInteger(unitPriceCents);
};

/** #5330: the server's `signed_copy` → the document as it was signed; not whole (no lines, no sum, no company) — none, never half of it */
function keptFrom(x: unknown, langNow: unknown): { raw: { company: unknown; property: unknown }; paper: ChangeOrderPaperKept } | undefined {
  if (!x || typeof x !== "object") return undefined;
  const r = x as Record<string, unknown>;
  if (!Array.isArray(r.lines) || !r.lines.every(wholeLine) || !Number.isSafeInteger(r.amount_cents) || !Number.isSafeInteger(r.tax_cents) || !r.company || typeof r.company !== "object" || !r.property || typeof r.property !== "object") return undefined;
  const { jobTotal } = jobTotalFrom(r.job_total);
  return {
    raw: { company: r.company, property: r.property },
    paper: {
      number: str(r.number),
      reason: str(r.reason),
      lines: linesFrom(r.lines, langOf(r.doc_language ?? langNow)),
      amountCents: num(r.amount_cents),
      taxCents: num(r.tax_cents),
      estimateNumber: str(r.estimate_number),
      jobTitle: str(r.job_title),
      lang: langOf(r.doc_language ?? langNow),
      ...(jobTotal ? { price: { thisSeq: jobTotal.thisSeq, contractTotalCents: jobTotal.contractTotalCents, changeOrders: jobTotal.changeOrders } } : {}),
    },
  };
}

/** the page's data with the document as it was signed in their place — what the signed PDF prints; none kept — the page as it is */
export function signedPaper(d: ChangeOrderPortalData): ChangeOrderPortalData {
  if (!d.signedCopy?.paper) return d;
  const { price: _price, ...paper } = d.signedCopy.paper;
  return { ...d, ...paper };
}

/** the server's `job_total` → the raw facts (#4918 PR В); junk or a missing whole number — none (the block is not drawn) */
export function jobTotalFrom(x: unknown): Pick<ChangeOrderPortalData, "jobTotal"> {
  if (!x || typeof x !== "object") return {};
  const r = x as Record<string, unknown>;
  // untrusted JSON on an anonymous page: whole cents only (a fraction or 1e20 would throw in the engine) — a bad item is dropped
  const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
  const wholeOrNone = (v: unknown) => v === undefined || v === null || whole(v);
  if (!whole(r.contract_total_cents)) return {};
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).filter((e): e is Record<string, unknown> => !!e && typeof e === "object") : []);
  const cents = (v: unknown) => (whole(v) ? v : 0);
  const changeOrders = list(r.change_orders)
    .filter((c) => whole(c.cents))
    .map((c) => ({ ...(whole(c.seq) ? { seq: c.seq } : {}), number: str(c.number), cents: c.cents as number, approvedAt: str(c.approved_at) }));
  const invoices = list(r.invoices)
    .filter((i) => whole(i.total_cents) && wholeOrNone(i.paid_cents) && wholeOrNone(i.credited_cents) && wholeOrNone(i.pending_cents))
    .map((i) => ({
      number: str(i.number),
      kind: str(i.kind) ?? "final",
      totalCents: i.total_cents as number,
      paidCents: cents(i.paid_cents),
      creditedCents: cents(i.credited_cents),
      pendingCents: cents(i.pending_cents),
      dueDate: str(i.due_date),
      paidAt: str(i.paid_at),
      sent: i.sent !== false,
    }));
  return {
    jobTotal: {
      ...(whole(r.this_seq) ? { thisSeq: r.this_seq } : {}),
      contractTotalCents: r.contract_total_cents,
      changeOrders,
      invoices,
      creditNotesCents: whole(r.credit_notes_cents) ? r.credit_notes_cents : 0,
      ...notesWas(r),
      billedInvoiceNumber: str(r.billed_invoice_number),
      ...(typeof r.billed_separately === "boolean" ? { billedSeparately: r.billed_separately } : {}),
      ...(typeof r.company_today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.company_today) ? { companyToday: r.company_today } : {}),
    },
  };
}

/** #5161: a sum of the new keys: a whole number of cents, not below zero — else not given */
const cents = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;

/** #5161: what became of the earlier notes — only whole sums that hold together */
function notesWas(r: Record<string, unknown>): Pick<PortalJobTotalRaw, "creditNotesWas"> {
  const total = cents(r.credit_notes_cents) ? r.credit_notes_cents : 0;
  const { credit_notes_refunded_cents: back, credit_notes_sent_cents: sent, credit_notes_applied_cents: applied, credit_notes_applied_out_cents: out } = r;
  if (!cents(back) || !cents(applied) || !cents(out) || sumCents([back, applied]) > total || out > applied) return {};
  return { creditNotesWas: { refundedCents: back, ...(cents(sent) && sent <= back ? { sentCents: sent } : {}), appliedCents: applied, appliedOutCents: out, leftNext: r.credit_notes_left_next === true, leftPayBack: r.credit_notes_left_pay_back === true } };
}

/** the server's `credit_note` → the page's (junk — none) */
function creditNoteFrom(x: unknown): Pick<ChangeOrderPortalData, "creditNote"> {
  if (!x || typeof x !== "object") return {};
  const r = x as Record<string, unknown>;
  const number = str(r.number);
  if (!number || typeof r.amount_cents !== "number") return {};
  const to = Array.isArray(r.applied_to) ? (r.applied_to as unknown[]).map(str).filter((v): v is string => !!v) : [];
  return {
    creditNote: {
      number,
      amountCents: num(r.amount_cents),
      refundedCents: num(r.refunded_cents),
      appliedCents: num(r.applied_cents),
      remainingCents: num(r.remaining_cents),
      autoCredit: r.auto_credit === true,
      ...(cents(r.refund_sent_cents) && r.refund_sent_cents <= num(r.refunded_cents) ? { refundSentCents: r.refund_sent_cents } : {}),
      ...(cents(r.applied_out_cents) && r.applied_out_cents <= num(r.applied_cents) ? { appliedOutCents: r.applied_out_cents } : {}),
      ...(r.pay_back === true ? { payBack: true } : {}),
      appliedTo: to,
    },
  };
}

/** the server's `invoice` → the page's (junk — none: the page never prints what it does not know) */
function invoiceFrom(x: unknown): Pick<ChangeOrderPortalData, "invoice"> {
  if (!x || typeof x !== "object") return {};
  const r = x as Record<string, unknown>;
  const title = str(r.title);
  if (!title || typeof r.total_cents !== "number") return {};
  const token = str(r.pay_token);
  return { invoice: { title, totalCents: num(r.total_cents), dueDate: str(r.due_date), paid: r.paid === true, ...(token && /^[A-Za-z0-9_-]{20,128}$/.test(token) ? { payToken: token } : {}) } };
}

/**
 * The demo's page: the same rules as the server — a draft has no link, a cancelled, closed or gone job ends it; only the lines'
 * printed fields (never a cost). Only the demo (`demo`): a company in the cloud answers by the server's link, never from the
 * phone (security-check of В3б-2b S1 — an employee must not «answer as the client» by a demo link). The demo keeps
 * `approvalMethod: "portal"` (or, signed after the office's «yes», `signedVia: "portal"`, #3828) on the device only (it never syncs).
 */
export function localChangeOrderPortal(db: DB, token: string, companyName: string, demo: boolean): ChangeOrderPortalData | null {
  if (!demo || !token.startsWith(DEMO_CO_PREFIX)) return null;
  const co: ChangeOrder | undefined = (db.changeOrders ?? []).find((c) => `${DEMO_CO_PREFIX}${c.id}` === token);
  if (!co) return null;
  const job = db.jobs.find((j) => j.id === co.jobId);
  const est = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const company = { name: db.company?.name || companyName, phone: db.company?.phone || undefined };
  const lang = docLanguageFor(db, { customerId: job?.customerId, sentAt: co.approvedAt ?? co.declinedAt });
  if (!job || job.cancelledAt || co.status === "draft" || (job.closed && co.status === "sent")) return { source: "local", id: co.id, status: "revoked", lines: [], amountCents: 0, taxCents: 0, lang, company };
  return {
    source: "local",
    id: co.id,
    status: co.status,
    number: co.number,
    seq: co.seq,
    // #3820: cleaned as the server's page (#3810) — the demo's data may be older than its checks
    reason: co.reason ? coTextOf(co.reason).trim() || undefined : undefined,
    // only what the client sees and what counts, as the card and the PDF (#5330)
    lines: coClientLines(co, tFor(lang)).map((l) => ({ id: l.id, name: coNameOf(l.name), quantity: l.quantity, unit: coUnitOf(l.unit), unitPriceCents: l.unitPriceCents, ...(l.rest ? { rest: l.rest } : {}) })),
    amountCents: co.amountCents,
    taxCents: co.taxCents,
    estimateNumber: est?.number,
    jobTitle: job.title,
    lang,
    approvedAt: co.approvedAt,
    ...(co.status === "approved"
      ? { approvalMethod: co.approvalMethod === "manual" || !co.approvalMethod ? ("verbal" as const) : co.approvalMethod, signed: !!coSignedVia(co) }
      : {}),
    declinedAt: co.declinedAt,
    ...localInvoice(db, co, est?.token),
    ...localCreditNote(db, co),
    ...(co.status === "sent" || co.status === "approved" ? { jobTotal: localJobTotal(db, co, job) } : {}),
    company,
  };
}

/** the demo's raw facts of the job total — what the server gives (#4918 PR В): the job's approved change orders, its contract
 *  invoices (a payment on its way by `pendingPayments`), its credit notes */
function localJobTotal(db: DB, co: ChangeOrder, job: DB["jobs"][number]): PortalJobTotalRaw {
  const billed = co.billedInvoiceId ? db.invoices.find((i) => i.id === co.billedInvoiceId)?.number : undefined;
  return {
    ...(co.seq !== undefined ? { thisSeq: co.seq } : {}),
    contractTotalCents: job.amountCents,
    changeOrders: (db.changeOrders ?? [])
      .filter((c) => c.jobId === job.id && c.status === "approved")
      .sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity))
      .map((c) => ({ seq: c.seq, number: c.number, cents: c.amountCents, approvedAt: c.approvedAt })),
    invoices: contractInvoices({ invoices: db.invoices ?? [] }, job.id).map((i) => ({
      number: i.number,
      kind: i.kind ?? "final",
      totalCents: i.totalCents,
      paidCents: i.paidCents,
      creditedCents: i.creditedCents ?? 0,
      pendingCents: sumCents((db.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)),
      dueDate: i.dueDate,
      paidAt: i.paidAt,
      sent: !!i.sentAt,
    })),
    creditNotesCents: sumCents((db.creditNotes ?? []).filter((n) => n.jobId === job.id && n.changeOrderId !== co.id).map((n) => n.amountCents)),
    ...((was) => (was ? { creditNotesWas: was } : {}))(localNotesWas(db, job.id, co.id)),
    ...(billed ? { billedInvoiceNumber: billed } : {}),
    billedSeparately: co.status === "approved" && !!co.billedInvoiceId && !billedByFinal(db, co),
  };
}

/** #5161: of a note — what went to an invoice outside its job's sum, as app.credit_note_out_cents; this device's rows do not give
 *  what the note applied — not known */
function localOutCents(db: DB, n: NonNullable<DB["creditNotes"]>[number]): number | undefined {
  const own = new Set(contractInvoices({ invoices: db.invoices ?? [] }, n.jobId).filter((i) => i.status !== "void").map((i) => i.id));
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  if (sumCents(apps.map((a) => a.amountCents)) !== n.appliedCents) return undefined;
  return sumCents(apps.filter((a) => !own.has(a.invoiceId)).map((a) => a.amountCents));
}

/** #5161: the demo's sums of the job's other notes, as the server's */
function localNotesWas(db: DB, jobId: string, coId: string): PortalJobTotalRaw["creditNotesWas"] {
  const notes = (db.creditNotes ?? []).filter((n) => n.jobId === jobId && n.changeOrderId !== coId);
  const open = notes.filter((n) => n.amountCents - n.refundedCents - n.appliedCents > 0);
  const known = notes.every((n) => n.refundedCents === 0 || n.refundSentCents !== undefined);
  const out = notes.map((n) => localOutCents(db, n));
  if (out.includes(undefined)) return undefined;
  return {
    refundedCents: sumCents(notes.map((n) => n.refundedCents)),
    ...(known ? { sentCents: sumCents(notes.map((n) => n.refundSentCents ?? 0)) } : {}),
    appliedCents: sumCents(notes.map((n) => n.appliedCents)),
    appliedOutCents: sumCents(out.map((x) => x ?? 0)),
    leftNext: open.length > 0 && open.every((n) => n.autoCredit),
    leftPayBack: open.length > 0 && open.every((n) => !!n.payBack),
  };
}

/** the demo's: the change order's own new invoice (a progress one it billed — not the final it grew), as the server */
function localInvoice(db: DB, co: ChangeOrder, estToken: string | undefined): Pick<ChangeOrderPortalData, "invoice"> {
  if (co.status !== "approved" || !co.billedInvoiceId) return {};
  const i = db.invoices.find((x) => x.id === co.billedInvoiceId && x.kind === "progress");
  if (!i || !i.title) return {};
  const paid = i.paidCents >= i.totalCents;
  return { invoice: { title: i.title, totalCents: i.totalCents, dueDate: i.dueDate, paid, ...(!paid && estToken ? { payToken: estToken } : {}) } };
}

export async function fetchChangeOrderPortal(token: string): Promise<ChangeOrderPortalData | null> {
  const { data, error } = await supabase.rpc("portal_change_order", { p_token: token });
  if (error) throw new Error(error.message);
  return fromServer(data as Record<string, unknown> | null);
}

/** the client signs: the server checks the sum it saw (`expectedCents`) — a change made meanwhile is refused, not signed */
export async function acceptChangeOrderPortal(token: string, svg: string, expectedCents: number, shown?: ConsentShown): Promise<void> {
  const { error } = await rpcShown("portal_accept_change_order", { p_token: token, p_svg: svg, p_consent: true, p_expected_cents: expectedCents }, shown);
  if (error) throw new Error(error.message);
}

export async function declineChangeOrderPortal(token: string, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("portal_decline_change_order", { p_token: token, p_reason: reason?.trim() || null });
  if (error) throw new Error(error.message);
}

/** the demo's: the change order's credit note, as the server's page tells it */
function localCreditNote(db: DB, co: ChangeOrder): Pick<ChangeOrderPortalData, "creditNote"> {
  if (co.status !== "approved") return {};
  const n = (db.creditNotes ?? []).find((x) => x.changeOrderId === co.id);
  if (!n) return {};
  const to = [...new Set((db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id).map((a) => db.invoices.find((i) => i.id === a.invoiceId)?.number).filter((v): v is string => !!v))];
  return {
    creditNote: {
      number: n.number,
      amountCents: n.amountCents,
      refundedCents: n.refundedCents,
      appliedCents: n.appliedCents,
      remainingCents: Math.max(0, n.amountCents - n.refundedCents - n.appliedCents),
      autoCredit: n.autoCredit,
      ...(n.refundSentCents === undefined ? {} : { refundSentCents: n.refundSentCents }),
      ...((out) => (out === undefined ? {} : { appliedOutCents: out }))(localOutCents(db, n)),
      ...(n.payBack ? { payBack: true } : {}),
      appliedTo: to,
    },
  };
}
