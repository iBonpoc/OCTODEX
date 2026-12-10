/**
 * The client's page of a change order (/p/<token>; #3131 В3б-2b, spec 82 §4.3). Cloud: public.portal_change_order /
 * portal_accept_change_order / portal_decline_change_order (migration 20261117890000; security definer, anon) — the server
 * gives only what the page prints, never a cost. Demo: the same shape from this device's data, by the link the store hands out
 * there (`demo-<id>`, store.changeOrderLink).
 */
import type { ChangeOrder, DB } from "@/data/types";
import { docLanguageFor } from "@/data/people";
import { coNameOf, coSignedVia, coTextOf, coUnitOf } from "@/data/changeOrders";
import type { DocLang } from "@/i18n/translate";
import { supabase } from "./client";

export interface ChangeOrderPortalLine {
  id: string;
  name: string;
  description?: string;
  quantity: string;
  unit?: string;
  unitPriceCents: number;
}

export interface PortalCreditNote {
  number: string;
  amountCents: number;
  refundedCents: number;
  appliedCents: number;
  remainingCents: number;
  autoCredit: boolean;
  /** the numbers of the client's invoices it was credited to */
  appliedTo: string[];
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
  company: { name: string; phone?: string };
}

/** the demo's link of a change order (store.changeOrderLink outside the cloud) */
export const DEMO_CO_PREFIX = "demo-";

const langOf = (x: unknown): DocLang => (x === "es" || x === "ru" ? x : "en");
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const str = (x: unknown): string | undefined => (typeof x === "string" && x.trim() ? x : undefined);

/** the server's answer → the page (an unknown status reads as an ended link: the page never shows what it does not know) */
export function fromServer(r: Record<string, unknown> | null | undefined): ChangeOrderPortalData | null {
  if (!r || typeof r !== "object") return null;
  const company = (r.company ?? {}) as Record<string, unknown>;
  const s = r.status;
  const status: ChangeOrderPortalData["status"] = s === "sent" || s === "approved" || s === "declined" || s === "closed" ? s : "revoked";
  const lines = Array.isArray(r.lines) ? (r.lines as Record<string, unknown>[]) : [];
  return {
    source: "cloud",
    status,
    number: str(r.number),
    reason: str(r.reason),
    lines: lines.map((l, i) => ({
      id: str(l.id) ?? String(i),
      name: str(l.name) ?? "",
      description: str(l.description),
      quantity: String(l.quantity ?? "1"),
      unit: str(l.unit),
      unitPriceCents: num(l.unitPriceCents),
    })),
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
    company: { name: str(company.name) ?? "", phone: str(company.phone) },
  };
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
  const lang = docLanguageFor(db, { customerId: job?.customerId });
  if (!job || job.cancelledAt || co.status === "draft" || (job.status === "done" && co.status === "sent")) return { source: "local", id: co.id, status: "revoked", lines: [], amountCents: 0, taxCents: 0, lang, company };
  return {
    source: "local",
    id: co.id,
    status: co.status,
    number: co.number,
    seq: co.seq,
    // #3820: cleaned as the server's page (#3810) — the demo's data may be older than its checks
    reason: co.reason ? coTextOf(co.reason).trim() || undefined : undefined,
    lines: co.lines.map((l) => ({ id: l.id, name: coNameOf(l.name), quantity: l.quantity, unit: coUnitOf(l.unit), unitPriceCents: l.unitPriceCents })),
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
    company,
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
export async function acceptChangeOrderPortal(token: string, svg: string, expectedCents: number): Promise<void> {
  const { error } = await supabase.rpc("portal_accept_change_order", { p_token: token, p_svg: svg, p_consent: true, p_expected_cents: expectedCents });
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
      appliedTo: to,
    },
  };
}
