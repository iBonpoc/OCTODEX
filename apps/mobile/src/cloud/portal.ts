/**
 * Client page data (/p/<token>): opened in a phone browser without the app and without signing in.
 * Cloud: public.portal_estimate / public.portal_accept (security definer, anon) — no costs ever leave the server.
 * Demo: the same shape built from the data on this device (the contractor shows the page to the client).
 */
import { joinAddress } from "@/features/addressLine";
import { contractParts } from "@/features/changeOrder/contractParts";
import { jobCreditCents } from "@/features/contractKind";
import { sumCents } from "@octo/estimating-engine";
import type { DB, Estimate, EstimateDoc, SignedHead } from "@/data/types";
import { todayKey } from "@/features/calendar";
import { invoiceMoneyLocal, type InvoiceMoney } from "@/features/invoiceMoney";
import { clientDoc } from "@/features/estimateDoc";
import { termsByLangFrom, termsForClient } from "@/features/estimateTerms";
import { estimateLanguage } from "@/data/people";
import { linkOpen } from "@/features/estimateSign";
import { sentOnceAt } from "@/features/estimateStatus";
import { tFor, type DocLang } from "@/i18n/translate";
import { memberName } from "@/features/team";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/config/backend";
import { supabase } from "./client";
import { paymentMethodFromDb } from "./statusMap";
import { rpcShown } from "./consentShown";
import { companyFromRaw, placeFromRaw, signedHeadFrom, type RawCompany, type RawPlace } from "./signedHead";
import type { ConsentShown } from "@/data/esign";

export interface PortalData {
  source: "local" | "cloud";
  estimateId?: string;
  number?: string;
  title: string;
  status: "draft" | "sent" | "viewed" | "approved" | "declined" | "expired" | string;
  /** being changed (`draft`): the day the client's version went to him; none — nothing was sent by this link yet (#5381) */
  sentAt?: string;
  /** #5381: another version went to this client before — the day this one was sent */
  updatedAt?: string;
  doc: EstimateDoc | null;
  company: {
    name: string;
    phone?: string;
    email?: string;
    website?: string;
    address?: string;
    logo?: string;
    color?: string;
    terms?: string;
    /** IANA zone of the company (E2b-2): dates and times on the documents are the company's local ones */
    timezone?: string;
    licenses: { kind: string; number: string; classes: string[] }[];
    contacts: { name: string; title?: string; phone?: string; email?: string }[];
  };
  customer: { name: string; phone?: string; email?: string };
  property: { address: string; city?: string };
  approval: { optionId: string; addonIds: string[]; signerName: string; signedAt: string; signature?: string; totalCents?: number; depositCents?: number; channel?: "on_site" | "portal"; deviceUser?: string } | null;
  depositPaid: boolean;
  /** issued invoices of the job (client pays them on this page) */
  invoices: { id: string; number?: string; title?: string; kind: string; totalCents: number; paidCents: number; dueDate?: string; pendingCents: number; money?: InvoiceMoney }[];
  /** #5205: the company's day, YYYY-MM-DD (portal_estimate.company_today) — «overdue» by it, never by the browser's; none from an older server */
  companyToday?: string;
  /** #3852 (spec 82 §14.4): the job's sum and the approved change orders in it, by number — the server's
   *  portal_estimate.contract_total / change_orders (20261117970000); absent before the job, or without a change order */
  contract?: {
    totalCents: number;
    changeOrders: { seq?: number; number?: string; cents: number; approvedAt?: string }[];
    /** #5161: Σ the job's credit notes (portal_estimate.credit_notes_total, #5139) — absent when there are none or the server is older */
    creditCents?: number;
  };
  /** #5205: the job's sum (portal_estimate.contract_total), with or without change orders — the invoice's paper counts from it */
  jobTotalCents?: number;
  /** #5205: Zelle and the check of the company, for «How to pay» on the invoice's paper (portal_estimate.pay_ways, #4858) */
  payTo?: { zelle?: string; check?: string };
  /** the client's language for this page and its PDF (rule 7); from the server: portal_estimate.doc_language */
  lang: DocLang;
  /** #1304: the «Terms & conditions» the client reads above the signature — the estimate's own text, or (an estimate made
   *  before #1304) the company's default in the client's language; "" — no block. One rule: features/estimateTerms termsForClient */
  terms: string;
  /** «Pay by card» (simulated until Stripe): only for a demo company (portal_estimate.simulated_pay, audit 06.11) */
  simulatedPay: boolean;
  /** «Open as client» in a cloud company: the office's own look at the page — it only shows; signing and paying are the
   *  client's, by the link (the server refuses a company member's portal signature too). The demo keeps working as before. */
  preview?: boolean;
  /** 20в: the company's Stripe takes charges — the page shows the real Payment Element (portal_estimate.online_pay) */
  onlinePay: boolean;
  /* ---- wave E2a (docs/specs/07 §2.2) ---- */
  /** YYYY-MM-DD: the link works until this day while unsigned */
  validUntil?: string;
  /** the company's signature: an employee in their own name */
  countersign: { signerName: string; signerTitle?: string; his?: string; signedAt: string; signature?: string } | null;
  /** #5384: only while the client's signature stands — what the PDF prints (`asSigned`); the page itself is of today */
  signedHead?: SignedHead;
}

type Raw = {
  number?: string; title?: string; status: string; sent_at?: string; updated_at?: string; doc?: EstimateDoc | null;
  company?: RawCompany;
  customer?: { name?: string; phone?: string | null; email?: string | null }; property?: RawPlace;
  approval?: { option_id: string; signer_name: string; signed_at: string; signature_svg?: string; selection?: { addon_ids?: string[]; total?: number; deposit?: number }; channel?: string; device_user?: string | null } | null;
  deposit_paid?: boolean;
  invoices?: { id: string; number?: string; title?: string; kind: string; total: number; paid: number; due_date?: string; sent_at?: string | null; closed_at?: string | null; credited?: number; payments?: unknown; credits?: unknown; credit_left?: unknown }[];
  company_today?: string | null;
  contract_total?: number | null;
  change_orders?: { seq?: number; number?: string; cents: number; approved_at?: string | null }[] | null;
  credit_notes_total?: number | null;
  pay_ways?: unknown;
  doc_language?: string;
  simulated_pay?: boolean;
  online_pay?: boolean;
  /** ACH on its way per invoice id, cents (20в) */
  pending?: Record<string, number>;
  valid_until?: string | null;
  countersign?: { signer_name: string; signer_title?: string | null; his?: string | null; signed_at: string; signature_svg?: string } | null;
  signed_copy?: unknown;
};

/** the refunds' days — none from an older server or of a bad list: the sums stand without them */
const refundDaysFromRaw = (x: unknown): InvoiceMoney["payments"][number]["refunds"] => {
  const list = Array.isArray(x) ? (x as Record<string, unknown>[]) : [];
  const ok = list.every((r) => r && typeof r.at === "string" && !Number.isNaN(Date.parse(r.at)) && Number.isSafeInteger(r.cents) && (r.cents as number) > 0 && typeof r.on_way === "boolean");
  return ok ? list.map((r) => ({ at: r.at as string, cents: r.cents as number, onWay: r.on_way as boolean, ...(typeof r.method === "string" && r.method ? { method: paymentMethodFromDb(r.method) } : {}) })) : [];
};

/** #5205: whole or not at all — a payment that cannot be read would make the client's paper add up to another sum */
export function invoiceMoneyFromRaw(i: { sent_at?: string | null; closed_at?: string | null; credited?: number; payments?: unknown; credits?: unknown; credit_left?: unknown }): InvoiceMoney | undefined {
  if (!Array.isArray(i.payments) || !Array.isArray(i.credits)) return undefined;
  const cents = (x: unknown) => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
  const day = (x: unknown) => typeof x === "string" && !Number.isNaN(Date.parse(x));
  const pays = i.payments as Record<string, unknown>[];
  const credits = i.credits as Record<string, unknown>[];
  if (!cents(i.credited) || !pays.every((p) => p && day(p.at) && cents(p.cents) && cents(p.refunded) && cents(p.refunded_note) && cents(p.refund_on_way) && typeof p.demo === "boolean") || !credits.every((c) => c && day(c.at) && cents(c.cents))) return undefined;
  const text = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : undefined);
  const left = i.credit_left && typeof i.credit_left === "object" ? (i.credit_left as Record<string, unknown>) : undefined;
  return {
    sentAt: day(i.sent_at) ? i.sent_at! : undefined,
    closedAt: day(i.closed_at) ? i.closed_at! : undefined,
    creditedCents: i.credited!,
    refundedNoteCents: sumCents(pays.map((p) => p.refunded_note as number)),
    payments: pays.map((p) => ({
      at: p.at as string, method: paymentMethodFromDb(String(p.method ?? "")), methodLabel: text(p.method_label), receiptNumber: text(p.receipt_number),
      amountCents: p.cents as number, refundedCents: p.refunded as number,
      refundOnWayCents: p.refund_on_way as number, refunds: refundDaysFromRaw(p.refunds), demo: p.demo as boolean,
    })),
    credits: credits.map((c) => ({ at: c.at as string, amountCents: c.cents as number, ...(cents(c.co_seq) && c.co_seq ? { coSeq: c.co_seq as number } : {}), ...(text(c.job) ? { jobTitle: text(c.job) } : {}) })),
    ...(left && cents(left.refund) && cents(left.next) && cents(left.open) ? { creditLeft: { refundCents: left.refund as number, nextCents: left.next as number, openCents: left.open as number } } : {}),
  };
}

const payToFromRaw = (x: unknown): PortalData["payTo"] => {
  const of = (kind: string) => (Array.isArray(x) ? x : []).find((w) => w?.kind === kind && typeof w.handle === "string" && w.handle.trim())?.handle as string | undefined;
  return { zelle: of("zelle"), check: of("check") };
};

/** #3852: only a job with an approved change order shows its parts; a bad row (no sum) is left out, never a crash */
export function contractFromRaw(r: Pick<Raw, "contract_total" | "change_orders" | "credit_notes_total">): PortalData["contract"] {
  const cos = Array.isArray(r.change_orders) ? r.change_orders.filter((c) => c && Number.isFinite(Number(c.cents))) : [];
  if (r.contract_total == null || !Number.isFinite(Number(r.contract_total)) || !cos.length) return undefined;
  const credit = r.credit_notes_total;
  return {
    totalCents: Number(r.contract_total),
    changeOrders: cos.map((c) => ({ seq: c.seq == null ? undefined : Number(c.seq), number: c.number ?? undefined, cents: Number(c.cents), ...(c.approved_at ? { approvedAt: c.approved_at } : {}) })),
    ...(typeof credit === "number" && Number.isSafeInteger(credit) && credit > 0 ? { creditCents: credit } : {}),
  };
}

/** #5384: the estimate as it was signed — for its PDF. Of today stay the logo and the client's phone and mail; none kept — as it is */
export function asSigned(p: PortalData): PortalData {
  const h = p.signedHead;
  if (!h) return p;
  return {
    ...p, number: h.number ?? p.number, title: h.title ?? "", lang: h.lang, property: h.property,
    customer: { ...p.customer, name: h.clientName ?? p.customer.name },
    company: { ...h.company, logo: p.company.logo, terms: p.company.terms },
  };
}

/** the client's signature stands: signed by them, or by both */
const isSigned = (status: string) => status === "approved" || status === "awaiting_countersign";

/**
 * #5381: the contractor is changing it — the page has the company and, once a version went to this client, its number and his name; nothing
 * of a version nobody sent. A server before 20261226485000 sends more: cut here.
 */
function whileChanged(p: PortalData): PortalData {
  return {
    source: p.source, estimateId: p.estimateId, status: "draft", title: "", doc: null, company: p.company, lang: p.lang, preview: p.preview, companyToday: p.companyToday,
    ...(p.sentAt ? { number: p.number, sentAt: p.sentAt } : {}),
    customer: { name: p.sentAt ? p.customer.name : "" }, property: { address: "" },
    approval: null, countersign: null, depositPaid: false, invoices: [], terms: "", simulatedPay: false, onlinePay: false,
  };
}

export function fromRaw(r: Raw): PortalData {
  const p = pageOf(r);
  return p.status === "draft" ? whileChanged(p) : p;
}

function pageOf(r: Raw): PortalData {
  const lang: DocLang = r.doc_language === "es" || r.doc_language === "ru" ? r.doc_language : "en";
  // the defaults by language from the server (none from an older one: the old single text is the English one)
  const defaults = { estimate: { validDays: 0, depositBps: null, terms: r.company?.terms, termsByLang: termsByLangFrom(r.company?.terms_by_lang) } };
  return {
    source: "cloud",
    number: r.number,
    title: r.title ?? "",
    status: r.status,
    sentAt: r.sent_at ?? undefined,
    ...(r.updated_at ? { updatedAt: r.updated_at } : {}),
    // no option to show (an empty list too): «link not valid», never a page that crashes on mainOption (security-check #415)
    doc: r.doc && Array.isArray(r.doc.options) && r.doc.options.length > 0 ? r.doc : null,
    company: companyFromRaw(r.company),
    customer: { name: r.customer?.name ?? "", phone: r.customer?.phone ?? undefined, email: r.customer?.email ?? undefined },
    validUntil: r.valid_until ?? undefined,
    countersign: r.countersign
      ? { signerName: r.countersign.signer_name, signerTitle: r.countersign.signer_title ?? undefined, his: r.countersign.his ?? undefined, signedAt: r.countersign.signed_at, signature: r.countersign.signature_svg }
      : null,
    property: placeFromRaw(r.property),
    approval: r.approval
      ? {
          optionId: r.approval.option_id, addonIds: r.approval.selection?.addon_ids ?? [], signerName: r.approval.signer_name,
          signedAt: r.approval.signed_at, signature: r.approval.signature_svg, totalCents: r.approval.selection?.total, depositCents: r.approval.selection?.deposit,
          channel: r.approval.channel === "on_site" ? "on_site" : "portal", deviceUser: r.approval.device_user ?? undefined,
        }
      : null,
    ...(isSigned(r.status) ? { signedHead: signedHeadFrom(r.signed_copy) } : {}),
    depositPaid: !!r.deposit_paid,
    lang,
    terms: termsForClient(r.doc ?? undefined, defaults, lang, !!r.approval || r.status === "approved" || r.status === "awaiting_countersign"),
    // closed by default: only a server's explicit «yes» offers the simulated card (an older server, no field — no button)
    // a closed company (7а-3) never gets it
    simulatedPay: r.status !== "closed" && r.simulated_pay === true,
    // an older server has neither: no online payment, nothing on its way
    onlinePay: r.status !== "closed" && r.online_pay === true,
    contract: contractFromRaw(r),
    jobTotalCents: typeof r.contract_total === "number" && Number.isSafeInteger(r.contract_total) ? r.contract_total : undefined,
    payTo: payToFromRaw(r.pay_ways),
    invoices: (r.invoices ?? []).map((i) => ({
      id: i.id, number: i.number, title: i.title ?? undefined, kind: i.kind, totalCents: Number(i.total), paidCents: Number(i.paid), dueDate: i.due_date,
      pendingCents: Number(r.pending?.[i.id] ?? 0) || 0,
      money: invoiceMoneyFromRaw(i),
    })),
    companyToday: /^\d{4}-\d{2}-\d{2}$/.test(String(r.company_today)) ? r.company_today! : undefined,
  };
}

/** #5381: the moment, if it went out by the link of now — not by one that ended (the server: revoked_link_tokens) */
const byThisLink = (e: Pick<Estimate, "linkEndedAt">, at?: string): string | undefined => (at && !(e.linkEndedAt && at < e.linkEndedAt) ? at : undefined);

/** `demo`: the phone's demo data (no cloud) — the page works as the client's; otherwise («open as client» of a cloud
 *  company) it is a preview that only shows (`preview`, no simulated card). Off by default: a preview unless told demo. */
export function localPortal(db: DB, token: string, companyName: string, demo = false): PortalData | null {
  const e = db.estimates.find((x) => x.token === token);
  // the same rule as the server (founder 05.11): revoked → nothing; past "valid until" (unsigned) → only who to call (E2b)
  if (!e) return null;
  // #5381: being changed — past «valid until» too, as the server
  if (e.status === "draft" && !e.linkRevokedAt) return whileChanged({ ...portalFromEstimate(db, e, companyName, demo), sentAt: byThisLink(e, sentOnceAt(e)) });
  // the same as the server: a declined estimate shows only who declined and who to call
  if (e.status === "declined" && linkOpen(e, new Date())) {
    const p = portalFromEstimate(db, e, companyName, demo);
    return { ...p, doc: null, title: "", customer: { name: "" }, property: { address: "" }, approval: null, countersign: null, invoices: [] };
  }
  if (linkOpen(e, new Date())) return portalFromEstimate(db, e, companyName, demo);
  if (e.linkRevokedAt) return { ...portalFromEstimate(db, e, companyName, demo), status: "revoked", doc: null, approval: null, countersign: null, invoices: [] };
  const p = portalFromEstimate(db, e, companyName, demo);
  return { ...p, status: "expired", doc: null, title: "", customer: { name: "" }, property: { address: "" }, approval: null, countersign: null, invoices: [] };
}

export function portalFromEstimate(db: DB, e: Estimate, companyName: string, demo = false): PortalData {
  const cust = db.customers.find((c) => c.id === e.customerId);
  const prop = db.properties.find((p) => p.id === e.propertyId);
  return {
    source: "local",
    estimateId: e.id,
    number: e.number,
    title: e.title,
    status: e.status,
    sentAt: e.sentAt,
    ...(e.status === "sent" && e.sentAt && e.lastSentAt && e.lastSentAt < e.sentAt && byThisLink(e, e.lastSentAt) ? { updatedAt: e.sentAt } : {}),
    doc: e.doc ? clientDoc(e.doc) : null,
    company: companyForPortal(db, companyName),
    customer: { name: cust?.name ?? "", phone: cust?.phone || undefined, email: cust?.email || undefined },
    validUntil: e.validUntil,
    countersign: e.countersign
      ? { signerName: e.countersign.signerName, signerTitle: e.countersign.signerTitle, his: e.countersign.his, signedAt: e.countersign.at, signature: e.countersign.signature }
      : null,
    property: { address: prop?.address ?? "", city: prop?.city },
    approval: e.approval
      ? {
          optionId: e.approval.optionId, addonIds: e.approval.addonIds, signerName: e.approval.signerName, signedAt: e.approval.at, signature: e.approval.signature, totalCents: e.approval.totalCents, depositCents: e.approval.depositCents,
          channel: e.approval.channel,
          // a person who deleted their account (S22): «Deleted user» in the CLIENT's language, never the app's (rule 7)
          deviceUser: memberName(db, e.approval.deviceUserId, tFor(estimateLanguage(db, e))),
        }
      : null,
    ...(isSigned(e.status) && e.approval?.signedHead ? { signedHead: e.approval.signedHead } : {}),
    depositPaid: !!e.depositPaidAt,
    lang: estimateLanguage(db, e),
    terms: termsForClient(e.doc, db.company, estimateLanguage(db, e), !!e.approval || e.status === "approved" || e.status === "awaiting_countersign"),
    simulatedPay: demo, // the demo on this phone only: a cloud company's preview never records a payment
    preview: !demo,
    onlinePay: false, // Stripe needs the server
    contract: (() => {
      const job = db.jobs.find((x) => x.estimateId === e.id && !x.cancelledAt);
      const parts = job ? contractParts(db, job.id) : [];
      const cos = parts.flatMap((p) => (p.kind === "co" ? [{ seq: p.seq, number: p.number, cents: p.cents, ...(p.approvedAt ? { approvedAt: p.approvedAt } : {}) }] : []));
      const credit = job ? jobCreditCents(db, job.id) : 0;
      return job && cos.length ? { totalCents: job.amountCents, changeOrders: cos, ...(credit > 0 ? { creditCents: credit } : {}) } : undefined;
    })(),
    invoices: (() => {
      const job = db.jobs.find((x) => x.estimateId === e.id);
      return job
        ? db.invoices
            .filter((x) => x.jobId === job.id)
            .map((x) => ({ id: x.id, number: x.number, title: x.title, kind: x.kind ?? "final", totalCents: x.totalCents, paidCents: x.paidCents, dueDate: x.dueDate, pendingCents: 0,
              // as the server: only once the client signed, and of the estimate's own client
              money: (e.status === "approved" || e.status === "awaiting_countersign") && x.customerId === e.customerId ? invoiceMoneyLocal(db, x) : undefined }))
        : [];
    })(),
    companyToday: todayKey(),
    jobTotalCents: db.jobs.find((x) => x.estimateId === e.id && !x.cancelledAt)?.amountCents,
    payTo: { zelle: db.company?.payment?.zelle, check: db.company?.payment?.checkPayableTo },
  };
}

/** 7а-3 (docs/specs/22 §3.5): the server refuses signing and paying for a company its owner closed. */
export const isCompanyClosed = (e: { message?: string } | null | undefined) => !!e?.message && /company closed/i.test(e.message);

export async function fetchPortal(token: string): Promise<PortalData | null> {
  const { data, error } = await supabase.rpc("portal_estimate", { p_token: token });
  if (error) throw new Error(error.message);
  return data ? fromRaw(data as Raw) : null;
}

export async function acceptPortal(token: string, a: { optionId: string; addonIds: string[]; signer: string; svg: string; shown?: ConsentShown }): Promise<PortalData | null> {
  const { data, error } = await rpcShown("portal_accept", {
    p_token: token, p_option_id: a.optionId, p_addon_ids: a.addonIds, p_signer: a.signer, p_svg: a.svg, p_consent: true, p_channel: "portal",
  }, a.shown);
  // closed meanwhile: not a raw English error to the client — the page reloads and says it in their language
  if (isCompanyClosed(error)) return fetchPortal(token);
  if (error) throw new Error(error.message);
  return data ? fromRaw(data as Raw) : null;
}

/** the failure is the connection's, not the server's «no» */
export const isOffline = (e: unknown): boolean => /fetch|network|timeout|abort/i.test(String((e as Error)?.message ?? e));

/**
 * #5381: the server did not take the signature — the page is read again: the client may have had an older version open. The answer — the page
 * of now when it is not the one he signed on; `changed` — his signature was for a version that is not there any more (another was sent, or
 * it is being changed). undefined — the same version, or no answer: the error itself is said.
 */
export async function afterRefusal(token: string, optionId: string, error: unknown): Promise<{ data: PortalData | null; changed: boolean } | undefined> {
  if (isOffline(error)) return undefined;
  let data: PortalData | null;
  try {
    data = await fetchPortal(token);
  } catch {
    return undefined;
  }
  const open = data?.status === "sent" || data?.status === "viewed";
  if (open && data?.doc?.options.some((o) => o.id === optionId)) return undefined;
  return { data, changed: open || data?.status === "draft" };
}

/** Company header for the client page / PDF from the profile on this device. */
export function companyForPortal(db: DB, fallbackName: string): PortalData["company"] {
  const c = db.company;
  if (!c) return { name: fallbackName, licenses: [], contacts: [] };
  const a = c.address;
  const contacts = c.contacts.filter((x) => x.onDocuments).sort((x, y) => Number(y.isPrimary) - Number(x.isPrimary));
  return {
    name: c.dba || c.name || fallbackName,
    phone: contacts[0]?.phone ?? c.phone,
    email: c.email,
    website: c.website,
    address: a.line1 ? joinAddress(a.line1, a.city, [a.state, a.zip].filter(Boolean).join(" ")) : undefined,
    logo: c.brand.logo,
    color: c.brand.color,
    terms: c.estimate.terms,
    timezone: c.timezone || undefined,
    licenses: c.licenses.filter((l) => l.onDocuments).map((l) => ({ kind: l.kind, number: l.number, classes: l.classes })),
    contacts: contacts.map((x) => ({ name: x.name, title: x.title, phone: x.phone, email: x.email })),
  };
}

const LIC_LABEL: Record<string, string> = { cslb: "CSLB Lic.", city_business: "City Lic.", his: "HIS", other: "Lic." };
/** "CSLB Lic. #1234567 (B, C-10)" — US documents are in English regardless of the app language. */
export const licenseLine = (l: { kind: string; number: string; classes: string[] }) =>
  `${LIC_LABEL[l.kind] ?? "Lic."} #${l.number}${l.classes.length ? ` (${l.classes.join(", ")})` : ""}`;

/** Stripe test mode: the client "pays" the invoice balance by card; no money moves (founder: Stripe later). */
export async function paySimulated(token: string, invoiceId: string): Promise<PortalData | null> {
  const { data, error } = await supabase.rpc("portal_pay_simulated", { p_token: token, p_invoice_id: invoiceId });
  if (isCompanyClosed(error)) return fetchPortal(token);
  if (error) throw new Error(error.message);
  return data ? fromRaw(data as Raw) : null;
}

/** 20в: what stripe-pay answered — what the Payment Element needs, or why there is nothing to pay */
export type OnlinePayStart =
  | { state: "ready"; clientSecret: string; account: string; publishableKey: string; amountCents: number; methods: string[] }
  | { state: "processing" }
  | { state: "error"; error: string; retryAfterS?: number };

/** the edge function stripe-pay (verify_jwt = false: the client has no account; the /p/ token is the key) */
export async function startOnlinePay(token: string, invoiceId: string): Promise<OnlinePayStart> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20_000);
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/stripe-pay`, {
      method: "POST",
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ token, invoiceId }),
      signal: ctl.signal,
    });
    const b = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && b?.state === "processing") return { state: "processing" };
    if (res.ok && b?.state === "ready" && typeof b.clientSecret === "string" && typeof b.account === "string" && typeof b.publishableKey === "string") {
      return {
        state: "ready", clientSecret: b.clientSecret, account: b.account, publishableKey: b.publishableKey,
        amountCents: Number(b.amountCents), methods: Array.isArray(b.methods) ? b.methods.map(String) : ["card"],
      };
    }
    // too many tries (spec 35 §4д): how long to wait, in seconds — from the body, else from Retry-After
    const wait = Number(b?.retryAfter ?? res.headers.get("retry-after") ?? NaN);
    return {
      state: "error", error: typeof b?.error === "string" ? b.error : res.status === 429 ? "rate_limited" : "failed",
      ...(Number.isFinite(wait) && wait > 0 ? { retryAfterS: Math.ceil(wait) } : {}),
    };
  } catch {
    return { state: "error", error: "network" };
  } finally {
    clearTimeout(timer);
  }
}
