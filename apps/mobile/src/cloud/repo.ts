/**
 * Read the company's data from the OCTODEX database and map it to the app's view model (src/data/types.ts).
 * Tables follow docs/04-domain-model.md v0.3.1 (supabase/migrations). RLS decides what each role sees.
 */
import { savedOnOf } from "@/data/estimateConflict";
import { coRestKind } from "@/data/changeOrders";
import { storedAddress } from "@/features/addressLine";
import { viaStripe } from "@/features/payments/refund";
import { invoicePaidAt } from "@/features/invoicePaidAt";
import { estimateSavedAt } from "@/features/estimateTax";
import { normalizeDoc } from "@/features/estimateDoc";
import { companyFromDb } from "./companyMap";
import { checklistOf, isMissingTable, itemsByVisit, photoMinsFromDb, templateFromDb, visitSettingsFromDb } from "./checklistMap";
import { companyModulesFromRows, loadModuleData, withoutTerm } from "@/modules/registry";
import { planFromRow } from "@/data/plan";
import { creditNoteStatus, customerStatus, estimateStatus, jobDbCancelled, jobStatus, leadStatusFromDb, paymentDated, paymentMethodFromDb, paymentShown, visitDbStatus } from "./statusMap";
import { peopleByCustomer } from "@/data/people";
import { PROPERTY_KINDS, PUSH_GROUPS, type PushGroup, type PushPrefs, type CatalogItem, type DB, type Note, type Payment, type Advance, type PendingPayment, type Estimate, type EstimateDoc, type EstimateTemplate, type Notice, type Expense, type ExpenseCategory, type Invoice, type Job, type JobType, type JobLineItem, type CalendarEvent, type MemberPrefs, type LocationState, type VisitPoint, type CustomField, type CustomFieldValue, type FileItem, type BillingAddress, type Lead, type Property, type Source, type Task, type Activity, type Member, type Role, type OpenChannel, type OpenOutcome, type Visit, type VisitStep, type CancelledVisit, type CancelReason } from "@/data/types";
import { TECH_PRICES } from "@/data/techCache";
import type { DbRole } from "./auth";
import { supabase } from "./client";
import { legacyForEstimate } from "./legacyTotals";
import { signedHeadFrom } from "./signedHead";
import { DEFAULT_TAX, sumCents } from "@octo/estimating-engine";
import { visitDueCents, withVisitDues, type VisitDueRow } from "@/features/visitDue";
import { historyFromRow, supplierFromRow } from "@/features/suppliers";
import { PO_LINE_SNAPSHOT, posFromRows } from "@/features/purchaseOrderRows";
import { JOB_MATERIAL_ANSWER, JOB_MATERIAL_COLS, jobMaterialFromRow } from "@/features/jobMaterialRecord";
import type { SignedHead, ChangeOrder, CostHistoryEntry, CreditApplication, CreditNote, CreditRefund, Photo, PriceHistoryEntry } from "@/data/types";
import { priceHistoryFromRow } from "@/features/catalogCard";
import { roleSeesCosts } from "@/features/access";
import { noticeRead } from "./noticeRead";
import { trashFromServer } from "@/features/trash";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const n = (v: unknown) => (v == null ? 0 : Number(v));

/** #1080: whether the cloud has a photo's file — uploaded, or a key written (a server without upload_status); none — not known */
export function inCloudOf(f: { upload_status?: unknown; storage_key?: unknown }): { inCloud?: boolean } {
  if (f.storage_key || f.upload_status === "uploaded") return { inCloud: true };
  if (f.upload_status === "local" || f.upload_status === "uploading") return { inCloud: false };
  return {};
}

export function appRoles(r: DbRole): Role[] {
  if (r === "owner" || r === "admin") return ["director", "dispatcher", "tech"];
  if (r === "office") return ["dispatcher"];
  // sales works leads, estimates and clients but does not plan (the server refuses it: cancel_visit, assign_visit)
  if (r === "sales") return ["sales"];
  return ["tech"];
}
/** #4901: a person's language as the base gives it (public.users.locale) — only en / es / ru, anything else unknown */
export const memberLanguage = (v: unknown): "en" | "es" | "ru" | undefined => (v === "en" || v === "es" || v === "ru" ? v : undefined);
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";

export const expenseCategoryToDb: Record<ExpenseCategory, string> = {
  materials: "materials",
  fuel: "fuel",
  dump: "dump_fee",
  tools: "tools",
  other: "other",
};
const expenseCategoryFromDb = (c: string): ExpenseCategory =>
  c === "dump_fee" ? "dump" : (["materials", "fuel", "tools"].includes(c) ? c : "other") as ExpenseCategory;

/**
 * A failed read keeps the server's answer: its HTTP status and code go with the error, so the outbox and «без сети»
 * tell a dropped connection, the server's «not now» (5xx, PGRST002…) and a refusal apart (outboxRetry.classify, #244).
 */
async function q<T = Row>(p: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status?: number }>): Promise<T[]> {
  const { data, error, status } = await p;
  if (error) throw Object.assign(new Error(error.message), { status, code: error.code });
  return (data ?? []) as T[];
}

/** PostgREST answers at most max_rows rows (1000, supabase/config.toml default) per request. */
export const PAGE = 1000;
type Order = { col: string; asc?: boolean };
type Paged = {
  order(col: string, o: { ascending: boolean }): Paged;
  range(from: number, to: number): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
/**
 * Every row of a query, page by page (range of PAGE rows) until a short page, at most `cap` rows.
 * Each page has the same stable order (a unique key), so no row is skipped or read twice between pages.
 * An error on any page fails the whole read, so the callers' fallbacks (old columns) still work.
 */
export async function pages<T = Row>(build: () => unknown, order: Order[], cap = Infinity): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += PAGE) {
    const to = Math.min(from + PAGE, cap) - 1;
    let b = build() as Paged;
    for (const o of order) b = b.order(o.col, { ascending: o.asc ?? true });
    const page = await q<T>(b.range(from, to));
    out.push(...page);
    if (page.length < to - from + 1) break;
  }
  return out;
}
const byId: Order[] = [{ col: "id" }];
/** = app.can_view_costs on the server (migration 20261108130000), for the screens: no row — no costs */
/** a row of estimate_templates + its costs and uses → the app's template (docs/specs/07 §11) */
export function estimateTemplateFromDb(r: Row, costs: Row[], uses: Row[]): EstimateTemplate {
  const id = String(r.id);
  const mine = costs.filter((c) => c.template_id === id);
  const used = uses.filter((u) => u.template_id === id).map((u) => String(u.used_at)).sort();
  return {
    id, name: String(r.name ?? ""), doc: r.doc as EstimateDoc,
    ...(mine.length ? { costs: Object.fromEntries(mine.map((c) => [String(c.line_id), Number(c.unit_cost_cents)])) } : {}),
    ...(r.module_key ? { module: String(r.module_key) } : {}),
    uses: used.length, ...(used.length ? { lastUsedAt: used[used.length - 1] } : {}),
    ...(r.archived_at ? { archivedAt: String(r.archived_at) } : {}),
    ...(typeof r.row_version === "number" ? { rowVersion: r.row_version } : {}),
  };
}

/** #1837: the table of app.can_view_costs is in one place on the phone (features/access.ts roleSeesCosts) */
export function costsVisibleFor(m: Row | undefined): boolean {
  if (!m) return false;
  // the server reads view_costs as text cast to boolean: «true» as a string is a yes there too
  const v = (m.permissions_override as { view_costs?: unknown } | null)?.view_costs;
  return roleSeesCosts(s(m.role), v === true || v === "true", m.status === "active");
}
/**
 * A table the server does not have yet (a PR preview on an older database): [] — the caller reads the old place.
 * Any other failure (no network, 5xx) fails the load: «no rows» from a dropped read would look like «no cost», and the
 * next save would write that emptiness back (security check of 19 §9, M2).
 */
const orNoTable = (e: unknown): Row[] => {
  const code = (e as { code?: string } | null)?.code;
  if (code === "PGRST205" || code === "42P01") return [];
  throw e;
};
const key = (...cols: string[]): Order[] => cols.map((col) => ({ col }));

/** `source` of the lines of an estimate's document, whatever the document is */
const lineSources = (doc: unknown): unknown[] => {
  const list = (v: unknown, k: string): unknown[] => { const x = (v as Record<string, unknown> | null | undefined)?.[k]; return Array.isArray(x) ? x : []; };
  return list(doc, "options").flatMap((o) => list(o, "lines")).flatMap((l) => (l as { source?: unknown } | null)?.source ?? []);
};
/** the purchase_order_lines columns of every server (the newer ones — PO_LINE_SNAPSHOT) */
const PO_LINE_COLS = "id, po_id, position, catalog_item_id, name, supplier_sku, note, bom_qty, qty, unit, received_qty, check_pack";
/** the change_orders columns the phone reads — every one changeOrderFromRow maps (test: changeOrderRow «every column it maps is read») */
export const CHANGE_ORDER_COLS =
  "id, job_id, number, seq, reason, doc, amount_cents, tax_cents, status, approval_method, approved_at, declined_at, declined_reason, billed_invoice_id, row_version";
/** spec 82 §15 (#3867): the credit_notes / credit_applications columns the phone reads — every one the mappers below map */
export const CREDIT_NOTE_COLS =
  "id, number, customer_id, job_id, property_id, change_order_id, amount_cents, tax_cents, refunded_cents, applied_cents, auto_credit, status, created_at";
export const CREDIT_APPLICATION_COLS = "id, credit_note_id, invoice_id, amount_cents, created_at, created_by";
/** a credit_notes row → the phone's CreditNote (a status the phone does not know reads as its sums say) */
export const creditNoteFromRow = (r: Row): CreditNote => ({
  id: s(r.id),
  number: s(r.number),
  customerId: s(r.customer_id),
  jobId: s(r.job_id),
  ...(r.property_id ? { propertyId: s(r.property_id) } : {}),
  changeOrderId: s(r.change_order_id),
  amountCents: n(r.amount_cents),
  taxCents: n(r.tax_cents),
  refundedCents: n(r.refunded_cents),
  appliedCents: n(r.applied_cents),
  autoCredit: r.auto_credit === true,
  status: creditNoteStatus[s(r.status)] ?? (n(r.amount_cents) - n(r.refunded_cents) - n(r.applied_cents) > 0 ? "open" : "closed"),
  createdAt: s(r.created_at),
});
/** #5161: refund_sent_cents and pay_back laid over the notes — read apart: a server before the migration has no such columns, and the
 *  notes themselves must still load. No row — not known */
export function withRefundParts(notes: CreditNote[], rows: readonly Row[]): CreditNote[] {
  const of = new Map(rows.map((r) => [s(r.id), r]));
  return notes.map((x) => {
    const r = of.get(x.id);
    if (!r) return x;
    // the second read may see a refund the first one did not — then what went by Stripe is not known
    return { ...x, ...(n(r.refunded_cents) === x.refundedCents ? { refundSentCents: n(r.refund_sent_cents) } : {}), payBack: r.pay_back === true };
  });
}
/** #5161: the refunds of the credit notes (pending or succeeded). `sent` — Stripe took the payment (features/payments/refund viaStripe),
 *  told by the raw payment rows: one refunded in full is not in the phone's list. No payment row — the refund is left out (the card then
 *  says the note's sums) */
export function creditRefundsFromRows(refundRows: readonly Row[], payments: readonly Row[]): CreditRefund[] {
  const pays = new Map(payments.map((p) => [s(p.id), p]));
  return refundRows.flatMap((r) => {
    const p = pays.get(s(r.payment_id));
    if (!p || !r.credit_note_id || !["pending", "succeeded"].includes(s(r.status))) return [];
    const method = paymentMethodFromDb(s(r.method ?? p.method));
    return [{
      id: s(r.id), creditNoteId: s(r.credit_note_id), amountCents: n(r.amount_cents), method,
      ...(method === "other" && typeof p.method_label === "string" && p.method_label.trim() ? { methodLabel: p.method_label.trim() } : {}),
      sent: viaStripe({ method: paymentMethodFromDb(s(p.method)), reference: (p.reference as string | null) ?? undefined }),
      at: s(r.created_at), ...(r.created_by ? { createdBy: s(r.created_by) } : {}),
    }];
  });
}
export const creditApplicationFromRow = (r: Row): CreditApplication => ({
  id: s(r.id),
  creditNoteId: s(r.credit_note_id),
  invoiceId: s(r.invoice_id),
  amountCents: n(r.amount_cents),
  createdAt: s(r.created_at),
  ...(r.created_by ? { createdBy: s(r.created_by) } : {}),
});
/** #3828: the signatures on change orders — `change_order_approvals` rows (decision approved, signature_svg not null) read as
 *  change_order_id + channel (never the signature or the IP; the head of the paper — coHeadsOf); RLS shows them to the office only. A salesman
 *  has a reader of his own for his deals (#5354, sales_change_order_signatures), a technician — tech_change_orders */
export type CoSignatures = Map<string, "on_site" | "portal">;
/** a signature row's channel → where the client signed (a «manual» row carries none); `signed` without it reads as on_site */
export const coSignaturesOf = (rows: Row[]): CoSignatures =>
  new Map(rows.filter((a) => a.channel === "on_site" || a.channel === "portal").map((a) => [s(a.change_order_id), a.channel as "on_site" | "portal"]));
/** a column (or a part of it) the server does not have yet */
const isMissingColumn = (e: unknown): boolean => ["42703", "PGRST204"].includes((e as { code?: string } | null)?.code ?? "");
const signedHeadOf = (x: unknown): { signedHead?: SignedHead } => {
  const signedHead = signedHeadFrom(x);
  return signedHead ? { signedHead } : {};
};
/** #5384: change order → the head of its paper as it was signed. The office's rows — the parts of `signed_copy` and the name the client
 *  signed with; a salesman's — `paper` of his reader, without a name (his «Bill to» stays of today) */
export const coHeadsOf = (rows: Row[]): Map<string, SignedHead> => {
  const out = new Map<string, SignedHead>();
  for (const a of rows) {
    const h = signedHeadFrom({ ...a, ...(a.paper as Row | null | undefined), customer_name: a.signer_name });
    if (h && !out.has(s(a.change_order_id))) out.set(s(a.change_order_id), h);
  }
  return out;
};
/** #5522: the price-list item of a line (#5318), as the document keeps it; anything else — none. No item, or one the
 *  price list has no more — the need goes by the line's name (jobNeedChanges itemOf) */
const coItemOf = (x: unknown): Pick<ChangeOrder["lines"][number], "item"> => {
  const i = x as { id?: unknown; unit?: unknown; out?: unknown } | null | undefined;
  return typeof i?.id === "string" && typeof i.unit === "string" ? { item: { id: i.id, unit: i.unit, ...(i.out === true ? { out: true as const } : {}) } } : {};
};
/** #5522: what a counted line is of (types.ts ChangeOrderMade), as the document keeps it; anything else — none */
const coMadeOf = (x: unknown): Pick<ChangeOrder["lines"][number], "made"> => {
  const m = x as Record<string, unknown> | null | undefined;
  if (m?.role === "discount" || m?.role === "keep") return { made: { role: m.role } };
  if (m?.role !== "part" || typeof m.module !== "string" || typeof m.of !== "string" || typeof m.key !== "string") return {};
  const ids = (k: "own" | "out" | "in") => { const a = m[k]; return Array.isArray(a) && a.length && a.every((i) => typeof i === "string") ? { [k]: a as string[] } : {}; };
  return { made: { role: "part", module: m.module, of: m.of, key: m.key, ...(typeof m.line === "string" ? { line: m.line } : {}), ...(m.off === true ? { off: true as const } : {}), ...(m.back === true ? { back: true as const } : {}), ...(m.same === true ? { same: true as const } : {}), ...ids("own"), ...ids("out"), ...ids("in") } };
};
/** a change_orders row → the phone's ChangeOrder (spec 82): the document's lines as the server keeps them (no costs); `sigs` — #3828 */
export function changeOrderFromRow(r: Row, costs: Row[] = [], sigs: CoSignatures = new Map(), heads: Map<string, SignedHead> = new Map()): ChangeOrder {
  const costOf = new Map(costs.filter((c) => s(c.change_order_id) === s(r.id)).map((c) => [s(c.line_id), n(c.unit_cost_cents)]));
  const doc = (r.doc ?? {}) as { lines?: unknown };
  const lines = Array.isArray(doc.lines) ? (doc.lines as Row[]) : [];
  const method = r.approval_method;
  return {
    id: s(r.id), jobId: s(r.job_id), lines: lines.map((l) => ({
      id: s(l.id), name: s(l.name), quantity: String(l.quantity ?? "0"), unitPriceCents: n(l.unitPriceCents),
      ...(typeof l.unit === "string" && l.unit ? { unit: l.unit } : {}),
      ...(l.taxable === true ? { taxable: true } : {}), ...(l.isOptional === true ? { isOptional: true, selected: l.selected === true } : {}),
      ...(l.clientVisible === false ? { clientVisible: false } : {}),
      ...(coRestKind(l) ? { bundled: coRestKind(l)! } : {}),
      ...(costOf.has(s(l.id)) ? { unitCostCents: costOf.get(s(l.id))! } : {}),
      ...coItemOf(l.item), ...coMadeOf(l.made),
    })),
    amountCents: n(r.amount_cents), taxCents: n(r.tax_cents),
    status: (["draft", "sent", "approved", "declined"].includes(s(r.status)) ? s(r.status) : "draft") as ChangeOrder["status"],
    ...(r.number ? { number: s(r.number) } : {}), ...(typeof r.seq === "number" ? { seq: r.seq } : {}),
    ...(r.reason ? { reason: s(r.reason) } : {}),
    ...(method === "manual" || method === "on_site" || method === "portal" ? { approvalMethod: method } : {}),
    // #3828: signed after the office's «yes» — the method stays «manual» (as the server keeps it), the signature its own mark
    ...(s(r.status) === "approved" && sigs.has(s(r.id)) ? { signed: true, signedVia: sigs.get(s(r.id))! } : {}),
    ...(s(r.status) === "approved" && heads.has(s(r.id)) ? { signedHead: heads.get(s(r.id))! } : {}),
    ...(r.approved_at ? { approvedAt: s(r.approved_at) } : {}), ...(r.billed_invoice_id ? { billedInvoiceId: s(r.billed_invoice_id) } : {}),
    ...(r.declined_at ? { declinedAt: s(r.declined_at) } : {}), ...(r.declined_reason ? { declinedReason: s(r.declined_reason) } : {}),
    ...(typeof r.row_version === "number" ? { rowVersion: r.row_version } : {}),
  };
}

/** #5146: a technician's change order (public.tech_change_orders): no price of a line, no tax; the sum only while the client can
 *  sign it — absent is «not known», never 0. Where the client signed comes with it (he reads no approvals).
 *  `own` — his own draft nobody else has saved: it comes whole, with his prices */
export function techChangeOrderFromRow(r: Row): ChangeOrder {
  const sigs = coSignaturesOf(r.signed_via ? [{ change_order_id: r.id, channel: r.signed_via }] : []);
  const co = changeOrderFromRow(r, [], sigs);
  return r.own === true ? co : { ...co, priceHidden: true, ...(typeof r.amount_cents === "number" ? {} : { amountHidden: true as const }) };
}

/** #5146: a document that came without prices (public.tech_estimate_versions, tech_estimate_templates), in the app's shape: 0 for a price that
 *  did not come — the record is marked (`pricesHidden`, `hiddenPrices`) and 0 is never shown or counted — and the settings a new estimate has */
export function docWithoutPrices(raw: unknown): { doc: unknown; hidden: string[] } {
  const d = raw as { options?: { lines?: Record<string, unknown>[] }[]; settings?: Partial<EstimateDoc["settings"]> } | null;
  if (!d || !Array.isArray(d.options)) return { doc: raw ?? undefined, hidden: [] };
  const hidden: string[] = [];
  const options = d.options.map((o) => ({
    ...o,
    lines: (o.lines ?? []).map((l) => {
      if (typeof l.unitPriceCents === "number") return l;
      hidden.push(s(l.id));
      return { ...l, unitPriceCents: 0 };
    }),
  }));
  return { doc: { ...d, options, settings: { discount: null, tax: DEFAULT_TAX, deposit: { kind: "none" }, ...d.settings } }, hidden };
}

const activityRowsOf = (companyId: string, cols: string) =>
  pages<Row>(() => supabase.from("activities").select(cols).eq("company_id", companyId).is("deleted_at", null), [{ col: "at", asc: false }, { col: "id", asc: false }], 2000);

/** #4986: add a reader's rows of other people's deals to a table's rows — the table's own row (same key) wins */
export function mergeForeign(to: Row[], more: Row[], keyOf: (r: Row) => string = (r) => String(r.id)): void {
  if (!more.length) return;
  const have = new Set(to.map(keyOf));
  for (const r of more) if (!have.has(keyOf(r))) to.push(r);
}

export async function loadCompanyDB(companyId: string, userId: string, /** the modules' data on the phone (ModuleRead.had) */ hadModules?: DB["moduleData"]): Promise<DB> {
  // every read of the company goes page by page (a company can have more than 1000 clients, contacts, …)
  const live = <T,>(table: string, cols = "*", order = byId) =>
    pages<T>(() => supabase.from(table).select(cols).eq("company_id", companyId).is("deleted_at", null), order);
  const every = <T,>(table: string, cols: string, order = byId) => pages<T>(() => supabase.from(table).select(cols).eq("company_id", companyId), order);
  const [mems, sources, customers, contacts, properties, jobs, visits, assignees, leads, estimates, versions, options, lines, approvals, invoices, payments, files, expenses, catalogRows, lineCosts, notifications, itemCosts, versionCosts] =
    await Promise.all([
      pages<Row>(() => supabase.from("memberships").select("user_id, role, status, can_sign_contracts, title, his_registration_number, permissions_override, users!memberships_user_id_fkey(full_name, email, locale)").eq("company_id", companyId).in("status", ["active", "disabled"]).is("deleted_at", null), byId),
      live<Row>("lead_sources", "id, name, kind, phone, email, customer_id, note, is_active, is_system, position"),
      live<Row>("customers"),
      // #5062: language_source(_at) are new — a server before the migration is read without them (any other failure fails the load)
      live<Row>("contacts", "id, customer_id, lead_id, name, role, phone, email, is_primary, preferred_language, language_source, language_source_at, created_at")
        .catch((e: unknown) => {
          const code = (e as { code?: string } | null)?.code;
          if (code !== "42703" && code !== "PGRST204") throw e;
          return live<Row>("contacts", "id, customer_id, lead_id, name, role, phone, email, is_primary, preferred_language, created_at");
        }),
      live<Row>("properties"),
      live<Row>("jobs"),
      live<Row>("visits"),
      live<Row>("visit_assignees", "visit_id, user_id, created_at"),
      live<Row>("leads"),
      live<Row>("estimates"),
      live<Row>("estimate_versions", "id, estimate_id, totals, sent_at, locked_at, calc_inputs, tax_enabled, tax_rate_bps, tax_rate_ppm, deposit_rule, template_id, row_version, updated_by, updated_at"),
      live<Row>("estimate_options", "id, version_id, name, position, created_at, discount_mode, discount_value"),
      live<Row>("estimate_line_items", "id, option_id, name, quantity, line_total_cents, is_optional, client_visible, position, taxable"),
      // #5384: signed_copy is new — a server before the migration is read without it (any other failure fails the load)
      every<Row>("estimate_approvals", "id, estimate_id, option_id, signer_name, channel, selection, signature_svg, signed_at, party, signer_user_id, signer_title, signer_his, method, decision, version_id, signed_copy")
        .catch((e: unknown) => {
          if (!isMissingColumn(e)) throw e;
          return every<Row>("estimate_approvals", "id, estimate_id, option_id, signer_name, channel, selection, signature_svg, signed_at, party, signer_user_id, signer_title, signer_his, method, decision, version_id");
        }),
      live<Row>("invoices"),
      live<Row>("payments"),
      // wave П-1: customer_id is new — on a database without the migration read the old columns (preview of a PR)
      // a server before M5d has no measurement_id / element_id; before wave П-1 no customer_id
      // upload_status (#1431): a photo the cloud refused is shown so on every phone; a server without it reads as before
      live<Row>("files", "id, visit_id, job_id, customer_id, measurement_id, element_id, stage, storage_key, kind, created_at, upload_status")
        .catch(() => live<Row>("files", "id, visit_id, job_id, customer_id, measurement_id, element_id, stage, storage_key, kind, created_at"))
        .catch(() => live<Row>("files", "id, visit_id, job_id, customer_id, stage, storage_key, kind, created_at"))
        .catch(() => live<Row>("files", "id, visit_id, job_id, stage, storage_key, kind, created_at")),
      live<Row>("expenses"),
      live<Row>("catalog_items"),
      // Costs are visible only to owner/admin/office: for others the query returns nothing; a failed read fails the load
      // (orNoTable): «no rows» would show the office its estimates without cost
      live<Row>("estimate_line_costs", "line_item_id, unit_cost_cents", key("line_item_id")).catch(orNoTable),
      q<Row>(supabase.from("notifications").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(50)).catch(() => [] as Row[]),
      // 19 §9: the price list's costs and the estimates' margins — only who sees costs gets rows (RLS); a server before
      // the migration has no such tables: the old columns (catalog_items, totals.marginPct) are read instead; any other
      // failure fails the load (orNoTable)
      // #2437: markup_from_company is new — a server before the migration is read without it
      every<Row>("catalog_item_costs", "item_id, unit_cost_cents, vendor_tax_bps, markup_bps, markup_from_company", key("item_id"))
        .catch((e: unknown) => {
          // only «no such column» (42703, PGRST204): any other failure fails the load as before — never items read as «own»
          const code = (e as { code?: string } | null)?.code;
          if (code !== "42703" && code !== "PGRST204") throw e;
          return every<Row>("catalog_item_costs", "item_id, unit_cost_cents, vendor_tax_bps, markup_bps", key("item_id"));
        })
        .catch(orNoTable),
      every<Row>("estimate_version_costs", "version_id, margin_pct", key("version_id")).catch(orNoTable),
    ]);
  // #4986: a salesman reads other people's deals without money — the rows the tables no longer give him come from the
  // server's readers (public.sales_foreign_*: (id, doc) without the money keys; nothing for anyone but a salesman). The
  // table's own row wins (his deal); a reader's row is marked: its record shows «—», never $0, and is not changed.
  // A server before the migration has no readers (PGRST202): none — the tables gave him everything then.
  let readersOn = false;
  const foreign = (fn: string): Promise<Row[] | null> =>
    pages<Row>(() => supabase.rpc(fn, { p_company_id: companyId }), key("id"))
      .then((rows) => rows.map((r) => r.doc as Row))
      .catch((e: unknown) => {
        if ((e as { code?: string } | null)?.code === "PGRST202") return null;
        throw e;
      });
  const salesman = mems.find((m) => m.user_id === userId)?.role === "sales";
  const none = Promise.resolve([] as Row[]);
  // #5146: a technician reads the lines of his jobs without prices, and the journal's rows with a sum without it, from
  // readers of his own (public.tech_*: (id, doc)). null — not a technician, or a server before the migration: the tables
  const technician = mems.find((m) => m.user_id === userId)?.role === "tech";
  // …and the office's estimates and the templates (tech_estimate_*): the tables give him his own, and what the client signs on his phone
  const priced = new Set(versions.map((v) => s(v.id)));
  const [techVersions, techOptions, techEstLines, techApprovals, techTemplates] = await Promise.all(
    ["tech_estimate_versions", "tech_estimate_options", "tech_estimate_line_items", "tech_estimate_approvals", "tech_estimate_templates"].map((fn) => (technician ? foreign(fn) : null)));
  mergeForeign(versions, (techVersions ?? []).map((v) => ({ ...v, calc_inputs: docWithoutPrices(v.calc_inputs).doc })));
  mergeForeign(options, techOptions ?? []);
  mergeForeign(lines, techEstLines ?? []);
  mergeForeign(approvals, techApprovals ?? []);
  // …and his jobs and their invoices without sums (tech_jobs, tech_invoices): what a visit takes comes from visit_dues (withVisitDues)
  const [techJobs, techInvoices] = await Promise.all(["tech_jobs", "tech_invoices"].map((fn) => (technician ? foreign(fn) : null)));
  mergeForeign(jobs, techJobs ?? []);
  mergeForeign(invoices, techInvoices ?? []);
  const [techLines, techActivities, techOrders] = await Promise.all(["tech_job_line_items", "tech_activities", "tech_change_orders"].map((fn) => (technician ? foreign(fn) : null)));
  // the server has the readers (a salesman and a migrated base): only then is another's estimate «without money» here
  const [fJobs, fVersions, fOptions, fLines, fApprovals, fJobLines, fJobTags, fValues, fActivities] = await Promise.all(
    ["sales_foreign_jobs", "sales_foreign_estimate_versions", "sales_foreign_estimate_options", "sales_foreign_estimate_line_items",
      "sales_foreign_estimate_approvals", "sales_foreign_job_line_items", "sales_foreign_job_tags", "sales_foreign_job_field_values",
      "sales_foreign_activities"].map((fn) => (salesman ? foreign(fn) : none)),
  ).then((all) => {
    readersOn = salesman && all.every((x) => x !== null);
    return all.map((x) => x ?? []);
  });
  const foreignJobIds = new Set(fJobs!.map((r) => s(r.id)));
  mergeForeign(jobs, fJobs!);
  mergeForeign(versions, fVersions!);
  mergeForeign(options, fOptions!);
  mergeForeign(lines, fLines!);
  mergeForeign(approvals, fApprovals!);
  // spec 35 §4е (step 2): the client links are not in the estimate row any more — the office side gets them here, a tech
  // gets none. A server before that migration has no such function (PGRST202): the row's public_token, as before; any
  // other failure fails the load (a list without links would make the office's next send add a needless one)
  const linkOf = await pages<Row>(() => supabase.rpc("estimate_links", { p_company_id: companyId }), key("estimate_id"))
    .then((rows) => new Map(rows.map((r) => [String(r.estimate_id), String(r.token)])))
    .catch((e: unknown) => {
      if ((e as { code?: string } | null)?.code === "PGRST202") return null;
      throw e;
    });
  // E2b-2: employees' saved signatures (RLS: your own, and the owner / admin see the team's)
  // spec 35 §4г: refunds on their way (staff only by RLS; a server before 20а has no table — nothing on its way)
  // #1807 (53-0б): the prices the server replaced with the one from the cost (only who sees our costs gets rows — RLS; a
  // night job keeps 90 days); «Требует внимания» takes the last 7 days. A server before the migration has no table — none
  const recalcRows = await every<Row>("catalog_price_recalc", "id, item_id, sent_price_cents, server_price_cents, by, at").catch(() => [] as Row[]);
  const refundRows = await every<Row>("refunds", "id, payment_id, amount_cents, status, created_at, credit_note_id, method, created_by").catch(() => [] as Row[]);
  const signatureRows = await every<Row>("member_signatures", "id, user_id, svg, name, title, created_at, revoked_at").catch(() => [] as Row[]);
  // wave П-1: the company's job types (no deleted_at, archived ones stay); empty before the migration
  const jobTypeRows = await every<Row>("job_types", "id, seed_key, name, position, archived_at").catch(() => [] as Row[]);
  // wave П-2a: tags and own lines of jobs (RLS: what the job's reader sees); empty before the migration
  const jobTagRows = await every<Row>("job_tags", "job_id, tag_id", key("job_id", "tag_id")).catch(() => [] as Row[]);
  mergeForeign(jobTagRows, fJobTags!, (r) => `${s(r.job_id)}:${s(r.tag_id)}`);
  // wave П-2b: events and days off (RLS: the office all, a tech his own and the company's), own fields; empty before the migration
  const [eventRows, fieldRows, valueRows] = await Promise.all([
    live<Row>("calendar_events", "id, kind, user_id, title, description, starts_at, ends_at, all_day").catch(() => [] as Row[]),
    every<Row>("custom_fields", "id, entity, label, type, options, group_name, searchable, position, archived_at").catch(() => [] as Row[]),
    live<Row>("custom_field_values", "id, field_id, entity_id, value").catch(() => [] as Row[]),
  ]);
  mergeForeign(valueRows, fValues!);
  // wave 7б-1: my personal settings (RLS: only my own row); no row or no table yet → the defaults
  const prefRows = await pages<Row>(() => supabase.from("member_prefs").select("plan_show_done").eq("company_id", companyId).eq("user_id", userId), key("user_id")).catch(() => [] as Row[]);
  const prefs: MemberPrefs = { planShowDone: prefRows[0]?.plan_show_done === true };
  // #2097: reasons the office put off (RLS: the office of the company; a tech reads none); no table yet → none
  const snoozeRows = await every<Row>("attention_snoozes", "item_id, until, updated_at", key("item_id")).catch(() => [] as Row[]);
  const attentionSnoozes = snoozeRows.filter((r) => typeof r.until === "string").map((r) => ({ itemId: String(r.item_id), until: String(r.until), ...(typeof r.updated_at === "string" ? { at: r.updated_at } : {}) }));
  // #5646: what was opened for a lead (RLS: whoever sees the lead); no table yet → none
  const openRows = await every<Row>("lead_opens", "id, lead_id, member_id, channel, opened_at, contact_id, body, remind").catch(() => [] as Row[]);
  // #5646 PR 2: the same for an invoice and a sent estimate (RLS: whoever sees the document); no table yet → none
  const docRows = await every<Row>("doc_opens", "id, invoice_id, estimate_id, member_id, channel, opened_at, outcome").catch(() => [] as Row[]);
  const docOpens = docRows.map((r) => ({
    id: String(r.id), docType: r.invoice_id ? ("invoice" as const) : ("estimate" as const), docId: String(r.invoice_id ?? r.estimate_id),
    memberId: String(r.member_id), channel: r.channel as "sms" | "email" | "call", openedAt: String(r.opened_at), ...(r.outcome ? { outcome: r.outcome as OpenOutcome } : {}),
  }));
  const leadOpens = openRows.map((r) => ({
    id: String(r.id), leadId: String(r.lead_id), memberId: String(r.member_id), channel: r.channel as OpenChannel, openedAt: String(r.opened_at),
    ...(r.contact_id ? { contactId: String(r.contact_id) } : {}), ...(r.body ? { body: String(r.body) } : {}), ...(r.remind ? { remind: true } : {}),
  }));
  // step 18 P4b: my push switches (RLS: only my own rows); no rows or no table yet → the defaults
  const pushRows = await pages<Row>(() => supabase.from("push_prefs").select("kind, enabled").eq("company_id", companyId).eq("user_id", userId), key("kind")).catch(() => [] as Row[]);
  const pushPrefs = pushPrefsFromRows(pushRows);
  // Р-8b: my own «read» marks of the notices loaded (RLS: only my own rows) and the moment of the split (a constant of the
  // migration, public.notifications_split_at); a server before the migration has neither — the shared read_at as before
  const noticeIds = notifications.map((r) => s(r.id));
  const [readRows, noticeSplitAt] = await Promise.all([
    noticeIds.length ? q<Row>(supabase.from("notification_reads").select("notification_id").in("notification_id", noticeIds)).catch(() => [] as Row[]) : Promise.resolve([] as Row[]),
    Promise.resolve(supabase.rpc("notifications_split_at")).then((r) => (r.error ? null : ((r.data as string | null) ?? null)), () => null),
  ]);
  const readByMe = new Set(readRows.map((r) => s(r.notification_id)));
  // spec 33 П15 (C2a): the company's add-on modules; empty before the migration company_modules (C1) or if a read fails
  const moduleRows = await every<Row>("company_modules", "module_key, enabled, trial_ends_at, paid_until, settings, row_version", key("module_key")).catch(() => [] as Row[]);
  const companyModules = companyModulesFromRows(moduleRows);
  // #4722 (#3371 PR-D2): the company's plan (company_plans, #4675; RLS: members read it). No table yet, no row or a failed
  // read — no plan: the company writes as before (as the server's own rule: no row = ok)
  // #4725: a failed read (not «no table») is not «no plan»: the company says so (planUnread) and the store keeps the plan it knew
  const planRows = await every<Row>("company_plans", "status, trial_ends_at, paid_until, grace_until, read_only_since, source, row_version", key("company_id"))
    .catch((e: unknown) => (isMissingTable(e) ? ([] as Row[]) : null));
  const companyPlan = planRows ? planFromRow(planRows[0]) : undefined;
  // spec 33 П21: each module reads its own tables (the core knows no trade); a failed read keeps the phone's copy
  // #5318: what the modules wrote in the estimates of the open jobs (a snapshot of the drawing is read for these only)
  const openEstimates = new Set(jobs.flatMap((j) => (typeof j.estimate_id === "string" && (jobStatus[s(j.status)] ?? "scheduled") !== "done" && !jobDbCancelled.includes(s(j.status)) ? [j.estimate_id] : [])));
  const moduleData = await loadModuleData(companyModules, {
    live: (table, cols) => live<Row>(table, cols),
    byId: async (table, cols, ids) => (await Promise.all(
      Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100)).map((some) => pages<Row>(() => supabase.from(table).select(cols).eq("company_id", companyId).in("id", some), byId)),
    )).flat(),
    sources: versions.filter((v) => openEstimates.has(s(v.estimate_id))).flatMap((v) => lineSources(v.calc_inputs)),
  }, hadModules);
  // step 14 (migration 20261108140000): the items of visits as rows, the templates. A server before it has no table:
  // the visits keep their old visits.checklist arrays (null), no templates (a tech reads none either: RLS)
  const [chkRows, templateRows] = await Promise.all([
    live<Row>("visit_checklist_items", "id, visit_id, position, label, kind, required, hint, template_id, template_name, done, done_by, done_at, skipped, na_reason, na_text, na_by, na_at, photo_ids, created_by, created_at")
      .then((r) => r as Row[] | null, (e) => {
        if (isMissingTable(e)) return null;
        throw e;
      }),
    live<Row>("checklist_templates").catch((e) => {
      if (isMissingTable(e)) return [] as Row[];
      throw e;
    }),
  ]);
  const chkByVisit = chkRows ? itemsByVisit(chkRows) : null;
  // E3 (migration 20261108230000): templates, their costs (only who sees costs gets rows), their uses. A server before
  // the migration: no templates, and the store saves none (estimateTemplatesMissing)
  const [etRows, etCosts, etUses] = await Promise.all([
    // #5146: a technician's — from his reader, without prices (above)
    techTemplates ? Promise.resolve(techTemplates) : live<Row>("estimate_templates", "id, name, doc, module_key, archived_at, row_version").then((r) => r as Row[] | null, (e) => {
      if (isMissingTable(e)) return null;
      throw e;
    }),
    every<Row>("estimate_template_line_costs", "template_id, line_id, unit_cost_cents", key("template_id", "line_id")).catch((e) => {
      if (isMissingTable(e)) return [] as Row[];
      throw e;
    }),
    every<Row>("estimate_template_uses", "template_id, estimate_id, used_at", key("template_id", "estimate_id")).catch((e) => {
      if (isMissingTable(e)) return [] as Row[];
      throw e;
    }),
  ]);
  // spec 36 (migration 20261110000000): suppliers (owner / admin / office by RLS; others read none). The history of
  // costs is not read here: the item and the supplier screens read their own newest rows when opened (loadCostHistory;
  // a company-wide cap would drop the old history of a big price list — director's check of #459 Н4). A server
  // before the migration has no table: no suppliers, nothing written
  // spec 37 (migration 20261110090000): purchase orders — the office all, a tech those of his jobs (RLS), costs only
  // who sees them. A server before the migration has no table: no orders, nothing written
  const poRead = await Promise.all([
    live<Row>("purchase_orders"),
    // #5318: the variant and the pack are new (20261226290000), the item's unit newer (20261226440000) — a server before them is read without
    [PO_LINE_SNAPSHOT, PO_LINE_SNAPSHOT.filter((k) => k !== "item_unit"), []].map((more) => () => live<Row>("purchase_order_lines", [PO_LINE_COLS, ...more].join(", ")))
      .reduce((first, then) => () => first().catch((e: unknown) => {
        const code = (e as { code?: string } | null)?.code;
        if (code !== "42703" && code !== "PGRST204") throw e;
        return then();
      }))(),
    every<Row>("purchase_order_line_costs", "line_id, unit_cost_cents", key("line_id")).catch(orNoTable),
  ]).then((r) => r as [Row[], Row[], Row[]] | null, (e) => {
    if (isMissingTable(e)) return null;
    throw e;
  });
  // #5318 (spec 90, migration 20261226290000): what was decided about the jobs' materials — the office all, a tech those of his jobs
  // (RLS). A server before the migration has no table: none, nothing written
  const jobMaterialRead = await live<Row>("job_materials", `${JOB_MATERIAL_COLS}, ${JOB_MATERIAL_ANSWER.join(", ")}`).catch((e: unknown) => {
    // the answer about the earlier orders is newer (20261226440000)
    const code = (e as { code?: string } | null)?.code;
    if (code !== "42703" && code !== "PGRST204") throw e;
    return live<Row>("job_materials", JOB_MATERIAL_COLS);
  }).then((r) => r as Row[] | null, (e) => {
    if (isMissingTable(e)) return null;
    throw e;
  });
  // spec 82 (#3131, migration 20261117830000): «Доп. работы» of the jobs this person sees (RLS); costs stay on the server.
  // A server before the migration has no table: none on the phone. #5146: a technician's — from his reader, without prices
  const coRows = techOrders ?? await live<Row>("change_orders", CHANGE_ORDER_COLS)
    .then((r) => r as Row[], (e) => {
      if (isMissingTable(e)) return [] as Row[];
      throw e;
    });
  // spec 82 §15 (#3867, migration 20261118020000): the credit notes and their live credits — the office side by RLS (a tech
  // reads none). A server before the migration has no table: none on the phone
  const [cnRows, caRows, cnPartRows] = await Promise.all([
    every<Row>("credit_notes", CREDIT_NOTE_COLS).catch(orNoTable),
    pages<Row>(() => supabase.from("credit_applications").select(CREDIT_APPLICATION_COLS).eq("company_id", companyId).is("voided_at", null), byId).catch(orNoTable),
    every<Row>("credit_notes", "id, refunded_cents, refund_sent_cents, pay_back").catch(() => [] as Row[]),
  ]);
  // #5095: a tech reads no credit note and no payment taken by others — the server gives the ready sums of his jobs («К оплате» on a
  // visit). A server before the migration has no function (PGRST202): counted from what the phone has, as before
  const dueRows: VisitDueRow[] | null = mems.find((m) => m.user_id === userId)?.role !== "tech" ? null
    : await Promise.resolve(supabase.rpc("visit_dues", { p_company_id: companyId })).then((r) => {
        if (r.error?.code === "PGRST202") return null;
        if (r.error) throw r.error;
        return ((r.data ?? []) as Row[]).map((x) => ({ job_id: s(x.job_id), invoice_id: x.invoice_id ? s(x.invoice_id) : null, amount_cents: n(x.amount_cents) }));
      });
  // the office's costs of the lines (change_order_line_costs, only who sees costs — RLS): never lost on the phone, so a save
  // of the editor sends them back as they are (review of PR-B п.13)
  const coCosts = coRows.length && !techOrders
    ? await every<Row>("change_order_line_costs", "change_order_id, line_id, unit_cost_cents", key("change_order_id", "line_id")).catch(orNoTable)
    : [];
  // #3828: which approved change orders carry the client's signature — the change order and the channel, #5384: and the head of the paper
  // as it was signed with the name on it (never the signature or the IP). RLS shows them to the office only; a salesman's come from his reader (#5354), a server
  // before the migration (PGRST202) — none, as before
  const coApprovals = (cols: string) =>
    pages<Row>(
      () => supabase.from("change_order_approvals").select(cols).eq("company_id", companyId)
        .eq("decision", "approved").not("signature_svg", "is", null),
      byId,
    );
  const coSigned = !techOrders && coRows.some((r) => r.status === "approved");
  const coSigRows = coSigned && salesman
    ? await pages<Row>(() => supabase.rpc("sales_change_order_signatures", { p_company_id: companyId }), key("id"))
        .then((rows) => rows.map((r) => ({ change_order_id: r.id, channel: r.channel, paper: r.paper })))
        .catch((e: unknown) => {
          if ((e as { code?: string } | null)?.code === "PGRST202") return [] as Row[];
          throw e;
        })
    : coSigned
    ? await coApprovals("id, change_order_id, channel, signer_name, company:signed_copy->company, property:signed_copy->property, job_title:signed_copy->job_title, doc_language:signed_copy->doc_language")
        .catch((e: unknown) => {
          if (!isMissingColumn(e)) throw e;
          return coApprovals("id, change_order_id, channel");
        })
        .catch(orNoTable)
    : [];
  const coSigs = coSignaturesOf(coSigRows);
  const coHeads = coHeadsOf(coSigRows);
  const supplierRows = await live<Row>("suppliers", "id, name, contact_name, phone, email, account_number, address, payment_terms, terms_note, purchase_tax_bps, notes, is_active")
    .then((r) => r as Row[] | null, (e) => {
      if (isMissingTable(e)) return null;
      throw e;
    });
  // wave 7б-2 (migration 20261106210000): the company flag, who shares, the last points of open visits. Each read on its
  // own: before the migration (or if a read fails) the location stays off and the rest of the company still loads.
  const [locAllowed, shareRows, pointRows] = await Promise.all([
    (async () => (await supabase.rpc("company_location_sharing", { p_company_id: companyId })).data === true)().catch(() => false),
    pages<Row>(() => supabase.from("memberships").select("user_id, share_location, location_notice_ack_at").eq("company_id", companyId).is("deleted_at", null), key("user_id")).catch(() => [] as Row[]),
    pages<Row>(
      () => supabase.from("user_locations").select("id, visit_id, user_id, lat, lng, accuracy_m, recorded_at").eq("company_id", companyId).gte("recorded_at", new Date(Date.now() - 12 * 3600_000).toISOString()),
      [{ col: "recorded_at", asc: false }, { col: "id", asc: false }],
      2000,
    ).catch(() => [] as Row[]),
  ]);
  const sharing = new Map(shareRows.map((r) => [s(r.user_id), r.share_location === true]));
  const myShare = shareRows.find((r) => r.user_id === userId);
  const location: LocationState = {
    allowed: locAllowed,
    on: locAllowed && myShare?.share_location === true,
    ...(myShare?.location_notice_ack_at ? { ackAt: s(myShare.location_notice_ack_at) } : {}),
  };
  // newest first: the first row of a person on a visit is their last point (the phone keeps only that one)
  const visitPoints: VisitPoint[] = [];
  const seen = new Set<string>();
  for (const r of pointRows) {
    const k = `${s(r.visit_id)}|${s(r.user_id)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    visitPoints.push({ visitId: s(r.visit_id), userId: s(r.user_id), lat: Number(r.lat), lng: Number(r.lng), accuracyM: r.accuracy_m == null ? undefined : Number(r.accuracy_m), at: s(r.recorded_at) });
  }
  const calendarEvents: CalendarEvent[] = eventRows
    .map((r) => ({
      id: s(r.id), kind: (r.kind === "time_off" ? "time_off" : "event") as CalendarEvent["kind"], userId: (r.user_id as string | null) ?? undefined,
      title: (r.title as string | null) ?? undefined, description: (r.description as string | null) ?? undefined,
      startsAt: s(r.starts_at), endsAt: s(r.ends_at), allDay: !!r.all_day,
    }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const customFields: CustomField[] = fieldRows
    .map((r) => ({
      id: s(r.id), entity: (r.entity === "job" ? "job" : "customer") as CustomField["entity"], label: s(r.label), type: s(r.type) as CustomField["type"],
      options: Array.isArray(r.options) ? (r.options as unknown[]).map(String) : [], group: (r.group_name as string | null) ?? undefined,
      searchable: !!r.searchable, position: n(r.position), archivedAt: (r.archived_at as string | null) ?? undefined,
    }))
    .sort((a, b) => a.entity.localeCompare(b.entity) || a.position - b.position);
  const customFieldValues: CustomFieldValue[] = valueRows.map((r) => ({
    id: s(r.id), fieldId: s(r.field_id), entityId: s(r.entity_id), value: r.value as CustomFieldValue["value"],
  }));
  const jobLineRows = techLines ?? await live<Row>("job_line_items", "id, job_id, position, name, description, catalog_item_id, quantity, unit_price_cents, taxable, line_total_cents").catch(() => [] as Row[]);
  mergeForeign(jobLineRows, fJobLines!);
  // #5432: «Корзина» and the ids of deleted estimates. A failed read, a server before the migration (PGRST202) — none: the store keeps what it had
  const trashRead = Promise.resolve(supabase.rpc("trash_state", { p_company: companyId })).then((r) => (r.error || !r.data ? null : trashFromServer(r.data)), () => null);
  const [companyRows, secrets, licenseRows, contactRows, noteRows, leadCosts, leadBudgets, leadContacts, taskRows, activityRows, tagRows, customerTagRows, phoneRows, emailRows, catRows, gateRows, costSettings] = await Promise.all([
    q<Row>(supabase.from("companies").select("*").eq("id", companyId)),
    // EIN: owner/admin only — others get nothing
    q<Row>(supabase.from("company_secrets").select("ein").eq("company_id", companyId)).catch(() => [] as Row[]),
    live<Row>("company_licenses"),
    live<Row>("company_contacts"),
    live<Row>("notes"),
    // lead cost: owner/admin/office only — others get nothing
    live<Row>("lead_costs", "lead_id, cost_cents", key("lead_id")).catch(() => [] as Row[]),
    // #4994: the client's budget of a lead — RLS gives owner/admin/office all, anyone else only his own leads' (sales see
    // every lead, not every budget); no table yet (only then) — leads.budget_cents is read as before
    live<Row>("lead_budgets", "lead_id, budget_cents", key("lead_id")).catch((e) => (orNoTable(e), null)),
    live<Row>("lead_contacts", "id, lead_id, name, role, phone, email").catch(() => [] as Row[]),
    // wave П-2b: the time of a task is new — without the migration the old columns are read
    live<Row>("tasks", "id, subject_type, subject_id, title, due_at, assignee_id, done_at, starts_at, ends_at, all_day, description, created_by")
      .catch(() => live<Row>("tasks", "id, subject_type, subject_id, title, due_at, assignee_id, done_at"))
      .catch(() => [] as Row[]),
    // wave П-1: contact_id is new — without the migration the feed is read without it, not dropped
    activityRowsOf(companyId, "id, subject_type, subject_id, kind, body, meta, at, actor_id, direction, contact_id")
      .catch(() => activityRowsOf(companyId, "id, subject_type, subject_id, kind, body, meta, at, actor_id, direction"))
      .catch(() => [] as Row[]),
    // clients C1 (tags, several phones / emails per person); empty before the migration is applied
    live<Row>("tags", "id, name, is_active, is_system, position").catch(() => [] as Row[]),
    every<Row>("customer_tags", "customer_id, tag_id", key("customer_id", "tag_id")).catch(() => [] as Row[]),
    live<Row>("contact_phones", "contact_id, number, label, is_primary, position").catch(() => [] as Row[]),
    live<Row>("contact_emails", "contact_id, address, is_primary, position").catch(() => [] as Row[]),
    // directions of the business (docs/specs/11-trade.md): no deleted_at, archived ones stay; empty before the migration
    every<Row>("service_categories", "id, seed_key, name, position, archived_at").catch(() => [] as Row[]),
    // C2: gate codes — RLS gives the office all of them, a tech and sales only on their visit days (app.can_see_gate_code)
    live<Row>("property_secrets", "property_id, gate_code", key("property_id")).catch(() => [] as Row[]),
    // #2437: the company's markup on materials — only who sees our costs reads it (RLS); none before the migration
    q<Row>(supabase.from("company_cost_settings").select("material_markup_bps").eq("company_id", companyId)).catch(orNoTable),
  ]);
  // #4986: the journal of other people's deals without the sums (the reader); newest first, as the table's read
  // #5146: and the technician's, cleaned the same
  const cleaned = techActivities ?? fActivities!;
  if (cleaned.length) {
    mergeForeign(activityRows, cleaned);
    activityRows.sort((a, b) => s(b.at).localeCompare(s(a.at)) || s(b.id).localeCompare(s(a.id)));
  }
  const people = peopleByCustomer(contacts, phoneRows, emailRows);
  const gateOf = new Map(gateRows.filter((r) => r.gate_code).map((r) => [s(r.property_id), s(r.gate_code)]));
  // L2 part 2: people of leads that have no client yet (migration 20261105120000)
  const peopleOfLead = peopleByCustomer(contacts, phoneRows, emailRows, "lead_id");
  const tagsOfCustomer = new Map<string, string[]>();
  for (const r of customerTagRows) tagsOfCustomer.set(s(r.customer_id), [...(tagsOfCustomer.get(s(r.customer_id)) ?? []), s(r.tag_id)]);
  const costOfLead = new Map(leadCosts.map((r) => [s(r.lead_id), n(r.cost_cents)]));
  const budgetOfLead = leadBudgets ? new Map(leadBudgets.map((r) => [s(r.lead_id), n(r.budget_cents)])) : null;
  const contactsOfLead = new Map<string, Lead["contacts"]>();
  for (const r of leadContacts) {
    const list = contactsOfLead.get(s(r.lead_id)) ?? [];
    list.push({ id: s(r.id), name: s(r.name), role: s(r.role) as NonNullable<Lead["contacts"]>[number]["role"], phone: (r.phone as string | null) ?? undefined, email: (r.email as string | null) ?? undefined });
    contactsOfLead.set(s(r.lead_id), list);
  }
  const costOf = new Map(lineCosts.map((r) => [s(r.line_item_id), n(r.unit_cost_cents)]));
  // the side table's row wins over the item's own (blank since 20261108130000) columns
  const itemCostOf = new Map(itemCosts.map((r) => [s(r.item_id), { unit_cost_cents: r.unit_cost_cents, vendor_tax_bps: r.vendor_tax_bps, markup_bps: r.markup_bps, markup_from_company: r.markup_from_company }]));
  const withCosts = (doc: unknown, sent: boolean): EstimateDoc | undefined => {
    const d = doc as EstimateDoc | null;
    if (!d || !Array.isArray(d.options) || !d.settings) return undefined;
    // as it may be counted and shown (Р3, Р4): a line marked hidden stays so (#5571), sections within the limits
    return normalizeDoc({ ...d, options: d.options.map((o) => ({ ...o, lines: o.lines.map((l) => (costOf.has(l.id) ? { ...l, unitCostCents: costOf.get(l.id) } : l)) })) }, sent).doc;
  };

  const sourceName = new Map(sources.map((r) => [s(r.id), s(r.name)]));
  // wave 7-2 (S21): pending invitations (RLS shows them to the owner and admins only); a failure here never breaks the load
  const invites = await pages<Row>(() => supabase.from("invitations").select("id, email, name, role, expires_at").eq("company_id", companyId).eq("status", "pending"), byId).catch(() => [] as Row[]);
  // wave 7а-2b (S22): people who deleted their account — their records stay with the company; the name is not given
  // (public.users is anonymised and not shared), screens say «Удалённый пользователь» (features/team.ts memberName).
  // A failure here never breaks the load.
  const gone = await pages<Row>(() => supabase.from("memberships").select("user_id, role").eq("company_id", companyId).eq("status", "deleted"), byId).catch(() => [] as Row[]);
  const all: Member[] = mems.map((m) => {
    const u = (Array.isArray(m.users) ? m.users[0] : m.users) as Row | null;
    const name = s(u?.full_name) || s(u?.email) || "—";
    return {
      id: s(m.user_id), name, initials: initials(name), kind: m.role === "subcontractor" ? "sub" : "employee", roles: appRoles(m.role as DbRole),
      // E2a: signing for the company (docs/specs/07 §2.2 А)
      canSignContracts: m.can_sign_contracts !== false, title: (m.title as string | null) ?? undefined, hisNumber: (m.his_registration_number as string | null) ?? undefined,
      // E2b-2: only the owner gives or takes the right to sign (the app shows owner and admin both as director)
      isOwner: m.role === "owner",
      // #4901: the person's language (their app's) — the crew's papers are printed in it
      ...(memberLanguage(u?.locale) ? { language: memberLanguage(u?.locale) } : {}),
      sharesLocation: sharing.has(s(m.user_id)) ? sharing.get(s(m.user_id)) : undefined,
      // switched off: kept so old records keep the name; `pending` leaves them out of pickers and signing
      ...(m.status === "disabled" ? { disabled: true, pending: true } : {}),
    };
  });
  const members: Member[] = [
    ...all,
    ...deletedMembers(gone, new Set(all.map((m) => m.id))),
    ...invites.map((r): Member => {
      const name = s(r.name) || s(r.email);
      return {
        id: `inv-${s(r.id)}`, invitationId: s(r.id), name, initials: initials(name), kind: r.role === "subcontractor" ? "sub" : "employee",
        roles: appRoles(r.role as DbRole), email: s(r.email), pending: true, expiresAt: s(r.expires_at) || undefined,
      };
    }),
  ];

  const primaryPhone = new Map<string, string>();
  const primaryEmail = new Map<string, string>();
  const clientContacts = contacts.filter((c) => !!c.customer_id);
  for (const c of clientContacts) if (c.is_primary || !primaryPhone.has(s(c.customer_id))) primaryPhone.set(s(c.customer_id), s(c.phone));
  for (const c of clientContacts) if (c.email && (c.is_primary || !primaryEmail.has(s(c.customer_id)))) primaryEmail.set(s(c.customer_id), s(c.email));

  const jobById = new Map(jobs.map((j) => [s(j.id), j]));
  const paidVisit = visitMoneyOf(payments);
  // everyone on a visit (wave П3a); the first one is techId for the screens that show one name
  const assignee = new Map<string, string[]>();
  // by the time they were put on: the first one stays the first between loads
  const byTime = [...assignees].sort((a, b) => s(a.created_at).localeCompare(s(b.created_at)) || s(a.user_id).localeCompare(s(b.user_id)));
  for (const a of byTime) assignee.set(s(a.visit_id), [...(assignee.get(s(a.visit_id)) ?? []), s(a.user_id)]);

  const visitStep = (v: Row): VisitStep => {
    // an inspection ends with "done" (no signature, no payment). Finished — by the server's word only: a payment into an invoice of the job
    // (a technician's, from the invoice's card) goes with an open visit and does not end it (#5303)
    if (v.status === "completed") return v.kind === "inspection" && !paidVisit.has(s(v.id)) ? "done" : "paid";
    if (v.signed_at) return "signed";
    if (v.work_started_at) return "working";
    if (v.status === "on_site") return "on_site";
    if (v.status === "en_route") return "en_route";
    return "scheduled";
  };

  const toVisit = (v: Row): Visit => {
      const start = s(v.starts_at) || s(v.created_at);
      const dur = v.ends_at && v.starts_at ? Math.round((new Date(s(v.ends_at)).getTime() - new Date(s(v.starts_at)).getTime()) / 60000) : 60;
      return {
        id: s(v.id),
        // an inspection has no job (docs/specs/03 §3.1): the visit carries its property and lead
        jobId: (v.job_id as string | null) ?? undefined,
        propertyId: (v.property_id as string | null) ?? undefined,
        leadId: (v.lead_id as string | null) ?? undefined,
        kind: (v.kind as Visit["kind"] | null) ?? undefined,
        customerNotifiedAt: (v.customer_notified_at as string | null) ?? undefined,
        enRouteAt: (v.en_route_at as string | null) ?? undefined,
        allDay: v.all_day === true ? true : undefined,
        note: (v.notes as string | null) || undefined,
        techId: assignee.get(s(v.id))?.[0] ?? null,
        assigneeIds: assignee.get(s(v.id)) ?? [],
        start,
        durationMin: dur,
        step: visitStep(v),
        scope: (v.scope as string[] | null) ?? [],
        checklist: checklistOf(s(v.id), v.checklist, chkByVisit),
        checklistReviewedAt: (v.checklist_reviewed_at as string | null) ?? undefined,
        checklistReviewedBy: (v.checklist_reviewed_by as string | null) ?? undefined,
        photoMins: photoMinsFromDb(v.checklist_min_photos_before, v.checklist_min_photos_after),
        photos: files
          .filter((f) => f.visit_id === v.id && f.kind === "photo")
          .map((f): Photo => ({
            // #4185: «during» is its own stage (the server has always kept it) — not «before», or it would count toward the «before» minimum
            id: s(f.id), kind: f.stage === "after" || f.stage === "during" ? f.stage : "before", uri: undefined,
            // the server knows only «failed», not why: the phone that sent it keeps its reason (keepPhotoLocal)
            ...(f.upload_status === "failed" ? { upload: { failed: "refused" as const, at: s(f.created_at) } } : {}),
            // #1080: the file is in the cloud (another phone shows it) or not yet (not asked); a server without the column — not known
            ...inCloudOf(f),
          })),
        amountDueCents: 0, // counted at the end, by the one rule (features/visitDue.ts)
        signature: (v.signature_svg as string | null) ?? undefined,
        closed: v.status === "completed" || v.status === "no_show" || undefined,
        payment: paidVisit.get(s(v.id)),
      };
  };
  const placed = visits.filter((v) => v.job_id || v.property_id);
  // cancelled and no-show ("the client was not home" is a cancel reason) leave the Plan and the day,
  // and stay in the lead's feed with the reason (docs/specs/03 §5.2), as after a local cancel
  const mappedVisits: Visit[] = placed.filter((v) => visitDbStatus[s(v.status)] !== "cancelled").map(toVisit);
  const cancelledVisits: CancelledVisit[] = placed
    .filter((v) => visitDbStatus[s(v.status)] === "cancelled")
    .map((v) => ({
      ...toVisit(v),
      cancelReason: ((v.cancel_reason as CancelReason | null) ?? (v.status === "no_show" ? "no_show" : "other")),
      cancelText: (v.cancel_reason_text as string | null) ?? undefined,
      cancelledAt: s(v.cancelled_at) || s(v.updated_at),
      cancelledBy: (v.cancelled_by as string | null) ?? undefined,
    }));

  const versionOf = new Map(versions.map((v) => [s(v.id), v]));
  const marginOf = new Map(versionCosts.map((r) => [s(r.version_id), (r.margin_pct as string | null) ?? null]));
  // #4986: another's estimate = one the server gave him through the readers (its versions or approvals), as jobs are marked
  // from the reader set — never by a rule of the phone (a lead in the trash still makes it his on the server)
  const foreignEstimateIds = new Set([...fVersions!, ...fApprovals!].map((r) => s(r.estimate_id)));
  const foreignEstimate = (e: Row) => readersOn && foreignEstimateIds.has(s(e.id));
  const mappedEstimates: Estimate[] = estimates.map((e) => {
    const ver = versionOf.get(s(e.current_version_id));
    const totals = (ver?.totals ?? {}) as { total?: number; deposit?: number; marginPct?: string | null };
    // the first option as the server signs it (sign_estimate_on_site: order by position, created_at)
    const opt = options
      .filter((o) => o.version_id === e.current_version_id)
      .sort((a, b) => n(a.position) - n(b.position) || s(a.created_at).localeCompare(s(b.created_at)))[0];
    const appr = approvals.filter((a) => a.estimate_id === e.id && a.party !== "contractor").sort((a, b) => s(b.signed_at).localeCompare(s(a.signed_at)))[0];
    // the old quick estimate (no document), not signed yet: what the client will sign (legacyForEstimate)
    const legacy = legacyForEstimate(e, { versionOf, options, lines, signed: !!appr });
    // E2a: the company's signature (an employee in their own name)
    const csig = approvals.filter((a) => a.estimate_id === e.id && a.party === "contractor").sort((a, b) => s(b.signed_at).localeCompare(s(a.signed_at)))[0];
    const sel = (appr?.selection ?? null) as { addon_ids?: string[]; total?: number; deposit?: number; tax?: number } | null;
    const depositJob = jobs.find((j) => j.estimate_id === e.id);
    const depInv = depositJob ? invoices.find((i) => i.job_id === depositJob.id && i.kind === "deposit" && i.status === "sent") : undefined;
    // #5146: it came without its prices
    const unpriced = !!techVersions && s(e.created_by) !== userId && !priced.has(s(e.current_version_id));
    return {
      id: s(e.id),
      ...(foreignEstimate(e) ? { moneyHidden: true } : {}),
      ...(unpriced ? { pricesHidden: true as const } : {}),
      // #795: the version a save from this phone is checked against (row_version exists since the core migration)
      ...(ver && typeof ver.row_version === "number" ? { serverVersion: { versionId: s(ver.id), rowVersion: ver.row_version } } : {}),
      // #5505: who wrote it and when — a version of the server's own hand (no person) or one without them says nothing
      ...(ver?.updated_by && ver.updated_at ? { lastSave: { by: s(ver.updated_by), at: s(ver.updated_at), ...(savedOnOf(ver.calc_inputs as EstimateDoc | null)?.on ? { on: savedOnOf(ver.calc_inputs as EstimateDoc | null)!.on } : {}) } } : {}),
      serviceCategoryId: (e.service_category_id as string | null) ?? undefined,
      customerId: s(e.customer_id),
      propertyId: s(e.property_id),
      title: s(e.title) || s(e.number),
      leadId: (e.lead_id as string | null) ?? undefined,
      createdBy: (e.created_by as string | null) ?? undefined,
      totalCents: sel?.total !== undefined ? n(sel.total) : legacy ? legacy.totalCents : n(totals.total),
      status: estimateStatus[s(e.status)] ?? "draft",
      sentAt: (ver?.sent_at as string | null) ?? undefined,
      // #3058: the version the client got (estimates.sent_version_id stays after an edit; the new current version has no sent_at)
      lastSentAt: (versionOf.get(s(e.sent_version_id))?.sent_at as string | null) ?? undefined,
      savedAt: estimateSavedAt(ver?.calc_inputs, (ver?.sent_at as string | null) ?? undefined, s(e.updated_at) || undefined),
      // approved = both signed: the moment the company signed (a legacy contract signed before E2a: the client's moment)
      approvedAt: e.status === "approved" ? ((csig?.signed_at ?? appr?.signed_at) as string | null) ?? undefined : undefined,
      depositCents: sel?.deposit !== undefined ? n(sel.deposit) : legacy ? legacy.depositCents : totals.deposit,
      marginPct: marginOf.has(s(ver?.id)) ? marginOf.get(s(ver?.id)) ?? null : totals.marginPct ?? null,
      signature: (appr?.signature_svg as string | null) ?? undefined,
      doc: withCosts(ver?.calc_inputs, unpriced || (estimateStatus[s(e.status)] ?? "draft") !== "draft"),
      templateId: (ver?.template_id as string | null) ?? undefined,
      token: linkOf ? linkOf.get(s(e.id)) : ((e.public_token as string | null) ?? undefined),
      number: s(e.number) || undefined,
      viewedAt: (e.last_viewed_at as string | null) ?? undefined,
      approval:
        appr && appr.option_id
          ? {
              optionId: s(appr.option_id), addonIds: sel?.addon_ids ?? [], signerName: s(appr.signer_name), signature: s(appr.signature_svg),
              at: s(appr.signed_at), channel: appr.channel === "portal" ? "portal" : "on_site", totalCents: n(sel?.total ?? totals.total), depositCents: n(sel?.deposit ?? totals.deposit),
              ...(typeof sel?.tax === "number" ? { taxCents: n(sel.tax) } : {}),
              ...signedHeadOf(appr.signed_copy),
            }
          : undefined,
      depositPaidAt: depInv && (techInvoices ? depInv.payment_status !== "unpaid" : n(depInv.paid_cents) > 0) ? s(depInv.updated_at) : undefined,
      countersign: csig
        ? {
            userId: s(csig.signer_user_id), signerName: s(csig.signer_name), signerTitle: (csig.signer_title as string | null) ?? undefined, his: (csig.signer_his as string | null) ?? undefined,
            signature: s(csig.signature_svg), at: s(csig.signed_at), method: csig.method === "saved" ? "saved" : "drawn",
          }
        : undefined,
      validUntil: (e.expires_at as string | null) ?? undefined,
      linkRevokedAt: (e.link_revoked_at as string | null) ?? undefined,
      lines: lines
        .filter((l) => opt && l.option_id === opt.id && l.client_visible !== false)
        .sort((a, b) => n(a.position) - n(b.position))
        .map((l) => ({ name: s(l.name), qty: s(Number(l.quantity)), totalCents: n(l.line_total_cents), optional: !!l.is_optional })),
    };
  });

  const lastPayment = new Map<string, Row>();
  // #5190: the last by the TIME it came (the rows come by their id); the day of «paid in full» — of the money and the credit (`invoicePaidAt`)
  const moneyAt = new Map<string, string[]>(), grossOf = new Map<string, number>();
  for (const p of payments) {
    const inv = p.invoice_id ? s(p.invoice_id) : "";
    if (!inv) continue;
    if (paymentDated(s(p.status))) {
      (moneyAt.get(inv) ?? moneyAt.set(inv, []).get(inv)!).push(s(p.received_at));
      grossOf.set(inv, sumCents([grossOf.get(inv) ?? 0, n(p.amount_cents)]));
    }
    const last = lastPayment.get(inv);
    if (paymentShown(s(p.status)) && (!last || Date.parse(s(p.received_at)) >= Date.parse(s(last.received_at)))) lastPayment.set(inv, p);
  }
  const creditsOf = new Map<string, CreditApplication[]>();
  for (const a of caRows.map(creditApplicationFromRow)) (creditsOf.get(a.invoiceId) ?? creditsOf.set(a.invoiceId, []).get(a.invoiceId)!).push(a);
  const toInvoice = (i: Row): Invoice => ({
      id: s(i.id),
      customerId: s(i.customer_id),
      jobId: s(i.job_id),
      totalCents: n(i.total_cents),
      paidCents: n(i.paid_cents),
      ...(techInvoices ? { amountHidden: true as const, ...(i.on_its_way === true ? { onItsWay: true as const } : {}), payState: i.payment_status === "paid" ? ("paid" as const) : i.payment_status === "partially_paid" ? ("partial" as const) : ("unpaid" as const) } : {}),
      ...(n(i.credited_cents) > 0 ? { creditedCents: n(i.credited_cents) } : {}),
      // no due date = due on receipt: from the day it was sent
      dueDate: s(i.due_date) || s(i.sent_at) || s(i.created_at),
      // a tech is given his own payments only: money of others he does not see — no day rather than his own payment's
      paidAt: techInvoices || n(i.credited_cents) + (grossOf.get(s(i.id)) ?? 0) < n(i.paid_cents) ? undefined : invoicePaidAt({ totalCents: n(i.total_cents), paidCents: n(i.paid_cents), creditedCents: n(i.credited_cents) }, moneyAt.get(s(i.id)) ?? [], creditsOf.get(s(i.id)) ?? []),
      method: lastPayment.has(s(i.id)) ? paymentMethodFromDb(s(lastPayment.get(s(i.id))?.method)) : undefined,
      // the exact kind (review of #865 З3): a standalone / recurring invoice of a job is outside its contract, as on the server
      kind: i.kind === "deposit" || i.kind === "progress" || i.kind === "standalone" || i.kind === "recurring" ? i.kind : "final",
      number: s(i.number) || undefined,
      title: (i.title as string | null) ?? undefined,
      sentAt: (i.sent_at as string | null) ?? undefined,
      subtotalCents: i.subtotal_cents == null ? undefined : n(i.subtotal_cents),
      taxCents: n(i.tax_cents) || undefined,
      taxMode: (["included_in_price", "added_on_top", "tax_inclusive_display", "exempt"] as const).find((m) => m === i.tax_mode),
    ...(i.status === "void"
      ? { status: "void" as const, voidReason: (i.void_reason as string | null) ?? undefined, voidedAt: (i.voided_at as string | null) ?? undefined }
      : {}),
  });
  const finals = new Set(invoices.filter((i) => i.kind === "final").map((i) => s(i.id)));
  // a draft is not sent, so not a debt (wave 8): it stays out until the app has drafts
  const mappedInvoices: Invoice[] = invoices.filter((i) => i.status === "sent").map(toInvoice);
  // В1-5 (#1107): a voided invoice — apart (DB.voidInvoices), no sum reads it
  const mappedVoidInvoices: Invoice[] = invoices.filter((i) => i.status === "void").map(toInvoice);

  const mappedLeads: Lead[] = leads.map((l) => ({
    id: s(l.id),
    serviceCategoryId: (l.service_category_id as string | null) ?? undefined,
    name: s(l.contact_name) || "—",
    phone: s(l.phone),
    email: (l.email as string | null) ?? undefined,
    phone2: (l.phone2 as string | null) ?? undefined,
    phone2Label: (l.phone2_label as Lead["phone2Label"] | null) ?? undefined,
    preferredContact: (l.preferred_contact as Lead["preferredContact"] | null) ?? undefined,
    language: (l.language as Lead["language"] | null) ?? undefined,
    city: s(l.address_city) || s(l.address_text).split(",").slice(-1)[0]?.trim() || "",
    address: s(l.address_line1) || s(l.address_text) || undefined,
    state: (l.address_state as string | null) ?? undefined,
    zip: (l.address_zip as string | null) ?? undefined,
    sourceId: s(l.source_id),
    serviceItemId: (l.service_item_id as string | null) ?? undefined,
    service: (l.service_requested as string | null) ?? undefined,
    timeframe: (l.timeframe as Lead["timeframe"] | null) ?? undefined,
    timeframeDate: (l.timeframe_date as string | null) ?? undefined,
    budgetCents: budgetOfLead ? budgetOfLead.get(s(l.id)) : l.budget_cents == null ? undefined : n(l.budget_cents),
    costCents: costOfLead.get(s(l.id)),
    people: peopleOfLead.get(s(l.id)),
    assigneeId: (l.assigned_to as string | null) ?? undefined,
    createdBy: (l.created_by as string | null) ?? undefined,
    firstResponseAt: (l.first_response_at as string | null) ?? undefined,
    contacts: contactsOfLead.get(s(l.id)) ?? [],
    lostReasonText: (l.lost_reason_text as string | null) ?? undefined,
    receivedAt: s(l.received_at),
    message: s(l.message),
    status: leadStatusFromDb(s(l.status), l),
    customerId: (l.customer_id as string | null) ?? undefined,
    propertyId: (l.property_id as string | null) ?? undefined,
    wonVia: (l.won_via as Lead["wonVia"] | null) ?? undefined,
    lostReason: (l.lost_reason as Lead["lostReason"] | null) ?? undefined,
    lastActivityAt: s(l.updated_at) || undefined,
    number: (l.number as string | null) ?? undefined,
    interest: (l.interest as Lead["interest"] | null) ?? undefined,
    snoozedUntil: (l.snoozed_until as string | null) ?? undefined,
    snoozeReason: (l.snooze_reason as string | null) ?? undefined,
    callAttempts: l.call_attempts == null ? undefined : n(l.call_attempts),
    lastOutboundAt: (l.last_outbound_at as string | null) ?? undefined,
    lastInboundAt: (l.last_inbound_at as string | null) ?? undefined,
    remindedAt: (l.reminded_at as string | null) ?? undefined,
    askAgainAt: (l.ask_again_at as string | null) ?? undefined,
    archivedAt: (l.archived_at as string | null) ?? undefined,
  }));

  const tagsOfJob = new Map<string, string[]>();
  for (const r of jobTagRows) tagsOfJob.set(s(r.job_id), [...(tagsOfJob.get(s(r.job_id)) ?? []), s(r.tag_id)]);
  const jobLines: JobLineItem[] = jobLineRows
    .map((r) => ({
      id: s(r.id), jobId: s(r.job_id), position: n(r.position), name: s(r.name), description: (r.description as string | null) ?? undefined,
      catalogItemId: (r.catalog_item_id as string | null) ?? undefined, quantity: s(Number(r.quantity)), unitPriceCents: n(r.unit_price_cents),
      taxable: !!r.taxable, totalCents: n(r.line_total_cents),
      ...(techLines ? { priceHidden: true as const, unit: (r.unit as string | null) ?? undefined, ...(r.material ? { material: true as const } : {}) } : {}),
    }))
    .sort((a, b) => a.jobId.localeCompare(b.jobId) || a.position - b.position);
  // #865 З5: the contract's tax as the server reads it (app.job_contract_tax): the client's approval of the job's approved
  // version (approved, party customer), its selection's tax a number; none — the phone counts it (contractTaxOf)
  const contractTaxOfRow = (j: Row): { contractTaxCents?: number } => {
    if (!j.estimate_id) return {};
    const a = approvals
      .filter((x) => x.estimate_id === j.estimate_id && (x.decision ?? "approved") === "approved" && (x.party ?? "customer") === "customer"
        && (!j.approved_version_id || x.version_id === j.approved_version_id))
      .filter((x) => typeof (x.selection as { tax?: unknown } | null)?.tax === "number")
      .sort((x, y) => s(y.signed_at).localeCompare(s(x.signed_at)))[0];
    return a ? { contractTaxCents: n((a.selection as { tax: number }).tax) } : {};
  };
  const toJob = (j: Row): Job => ({
    ...(foreignJobIds.has(s(j.id)) ? { moneyHidden: true } : {}),
    id: s(j.id),
    propertyId: s(j.property_id),
    // the number is its own field (wave П-1); until the screens of wave 3 show «Job JOB-0001» themselves, a job without
    // a name still shows its number (decision of the director, #160)
    title: s(j.title) || s(j.number),
    number: s(j.number) || undefined,
    customerId: (j.customer_id as string | null) ?? undefined,
    description: (j.description as string | null) ?? undefined,
    jobTypeId: (j.job_type_id as string | null) ?? undefined,
    tagIds: tagsOfJob.get(s(j.id)) ?? [],
    taxEnabled: j.tax_enabled == null ? undefined : !!j.tax_enabled,
    taxRateBps: j.tax_rate_bps == null ? undefined : n(j.tax_rate_bps),
    taxRatePpm: j.tax_rate_ppm == null ? undefined : n(j.tax_rate_ppm),
    status: jobStatus[s(j.status)] ?? "scheduled",
    ...(s(j.status) === "closed" ? { closed: true } : {}),
    ...(j.completed_at && jobStatus[s(j.status)] === "done" ? { completedAt: s(j.completed_at) } : {}),
    ...(jobDbCancelled.includes(s(j.status)) ? { cancelReason: s(j.cancel_reason) || undefined, cancelledAt: s(j.cancelled_at) || s(j.updated_at) || undefined } : {}),
    amountCents: n(j.contract_total_cents),
    ...(techJobs ? { amountHidden: true as const } : {}),
    ...contractTaxOfRow(j),
    estimateId: (j.estimate_id as string | null) ?? undefined,
    serviceCategoryId: (j.service_category_id as string | null) ?? undefined,
  });
  // a cancelled job is not «done»: it leaves the list of jobs and stays apart for invoices and history (wave П-1)
  const mappedJobs: Job[] = jobs.filter((j) => !jobDbCancelled.includes(s(j.status))).map(toJob);
  const cancelledJobs: Job[] = jobs.filter((j) => jobDbCancelled.includes(s(j.status))).map(toJob);
  const jobTypes: JobType[] = jobTypeRows
    .map((r) => ({
      id: s(r.id), seedKey: (r.seed_key as JobType["seedKey"] | null) ?? undefined, name: (r.name as string | null) ?? undefined,
      position: n(r.position), archivedAt: (r.archived_at as string | null) ?? undefined,
    }))
    .sort((a, b) => a.position - b.position);
  // #1538: an expense's receipt belongs to its expense, not to the client's / job's files
  const receiptFiles = new Map(files.filter((f) => f.kind === "receipt").map((f) => [s(f.id), f]));
  const receiptOf = (id: unknown): Partial<Expense> => {
    const f = id ? receiptFiles.get(s(id)) : undefined;
    if (!f) return {};
    if (f.upload_status === "failed") return { receiptFileId: s(f.id), receiptFailed: "refused" };
    return f.storage_key ? { receiptFileId: s(f.id) } : {};
  };
  const fileItems: FileItem[] = files.filter((f) => f.kind !== "receipt").map((f) => ({
    id: s(f.id), kind: s(f.kind) as FileItem["kind"], jobId: (f.job_id as string | null) ?? undefined, visitId: (f.visit_id as string | null) ?? undefined,
    customerId: (f.customer_id as string | null) ?? undefined, stage: (f.stage as FileItem["stage"] | null) ?? undefined,
    storageKey: (f.storage_key as string | null) ?? undefined, ...inCloudOf(f), at: s(f.created_at),
    measurementId: (f.measurement_id as string | null) ?? undefined, elementId: (f.element_id as string | null) ?? undefined,
    // #1441: a module's photo the cloud refused — as a visit's (the server knows only «failed»; the phone keeps its reason)
    ...(f.upload_status === "failed" ? { upload: { failed: "refused" as const, at: s(f.created_at) } } : {}),
  }));
  const billingOf = (c: Row): BillingAddress | undefined =>
    c.billing_address_line1
      ? {
          line1: s(c.billing_address_line1), line2: (c.billing_address_line2 as string | null) ?? undefined, unit: (c.billing_address_unit as string | null) ?? undefined,
          city: s(c.billing_address_city), state: (c.billing_address_state as string | null) ?? undefined, zip: (c.billing_address_zip as string | null) ?? undefined,
        }
      : undefined;
  const geoOf = (p: Row): Property["geo"] =>
    p.geo_lat == null || p.geo_lng == null ? undefined : { lat: Number(p.geo_lat), lng: Number(p.geo_lng) };

  const mappedExpenses: Expense[] = expenses.map((x) => ({
    id: s(x.id),
    jobId: (x.job_id as string | null) ?? null,
    vendor: s(x.vendor),
    category: expenseCategoryFromDb(s(x.category)),
    amountCents: n(x.amount_cents),
    at: s(x.created_at),
    memberId: s(x.created_by),
    ...correctedOf(x),
    // #1538: the receipt in the cloud — taken (its picture on another phone with #1080) or refused; one still on its way
    // to the cloud is not «есть чек» yet (its phone keeps its own copy, keepReceiptLocal)
    ...receiptOf(x.receipt_file_id),
  }));

  const db: DB = {
    me: userId,
    members,
    sources: sources
      .map((r) => ({
        id: s(r.id), name: s(r.name), kind: (["marketplace", "ads", "person", "own"].includes(s(r.kind)) ? s(r.kind) : "own") as Source["kind"],
        phone: (r.phone as string | null) ?? undefined, email: (r.email as string | null) ?? undefined, customerId: (r.customer_id as string | null) ?? undefined,
        note: (r.note as string | null) ?? undefined, active: r.is_active !== false, system: !!r.is_system, position: n(r.position),
      }))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name)),
    tasks: taskRows.map((r) => ({
      id: s(r.id), subjectType: s(r.subject_type) as Task["subjectType"], subjectId: s(r.subject_id), title: s(r.title),
      dueAt: (r.due_at as string | null) ?? undefined, assigneeId: (r.assignee_id as string | null) ?? undefined, doneAt: (r.done_at as string | null) ?? undefined,
      startsAt: (r.starts_at as string | null) ?? undefined, endsAt: (r.ends_at as string | null) ?? undefined,
      allDay: r.all_day == null ? undefined : !!r.all_day, description: (r.description as string | null) ?? undefined, createdBy: (r.created_by as string | null) ?? undefined,
    })),
    activities: activityRows.map((r) => ({
      id: s(r.id), subjectType: s(r.subject_type) as Activity["subjectType"], subjectId: s(r.subject_id), kind: s(r.kind) as Activity["kind"],
      body: (r.body as string | null) ?? undefined, meta: (r.meta as Record<string, string> | null) ?? undefined, at: s(r.at), actorId: s(r.actor_id),
      contactId: (r.contact_id as string | null) ?? undefined, direction: r.direction === "in" || r.direction === "out" ? r.direction : undefined,
    })),
    customers: customers.map((c) => {
      const ppl = people.get(s(c.id));
      const main = ppl?.[0];
      return {
        id: s(c.id),
        number: (c.number as string | null) ?? undefined,
        name: s(c.display_name),
        phone: main?.phones.find((p) => p.primary)?.number ?? main?.phones[0]?.number ?? primaryPhone.get(s(c.id)) ?? "",
        email: main?.emails.find((e) => e.primary)?.address ?? (primaryEmail.get(s(c.id)) || undefined),
        sourceId: s(c.lead_source_id),
        balanceCents: 0,
        status: customerStatus[s(c.status)] ?? "active",
        statusReason: (c.do_not_service_reason as string | null) ?? undefined,
        people: ppl,
        tagIds: tagsOfCustomer.get(s(c.id)) ?? [],
        firstName: (c.first_name as string | null) ?? undefined,
        lastName: (c.last_name as string | null) ?? undefined,
        companyName: (c.company_name as string | null) ?? undefined,
        billing: billingOf(c),
        taxExempt: c.tax_exempt == null ? undefined : !!c.tax_exempt,
        taxExemptNote: (c.tax_exempt_note as string | null) ?? undefined,
        // step 17 C3: a server before migration 20261109120000 has no not_duplicate_ids (undefined → none)
        mergedIntoId: (c.merged_into_customer_id as string | null) ?? undefined,
        notDuplicateIds: Array.isArray(c.not_duplicate_ids) && c.not_duplicate_ids.length ? (c.not_duplicate_ids as string[]) : undefined,
        // #4503: «Клиент добавлен · кто» in the history
        createdBy: (c.created_by as string | null) ?? undefined,
        createdAt: (c.created_at as string | null) ?? undefined,
      };
    }),
    serviceCategories: catRows
      .map((r) => ({ id: s(r.id), seedKey: (r.seed_key as string | null) ?? undefined, name: (r.name as string | null) ?? undefined, position: n(r.position), archivedAt: (r.archived_at as string | null) ?? undefined }))
      .sort((a, b) => a.position - b.position),
    tags: tagRows
      .map((r) => ({ id: s(r.id), name: s(r.name), active: r.is_active !== false, system: !!r.is_system, position: n(r.position) }))
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
    properties: properties.map((p) => ({
      id: s(p.id),
      customerId: s(p.customer_id),
      // #5331: the server's «—» is no address
      ...storedAddress({ street: p.address_line1, city: p.address_city, state: p.address_state, zip: p.address_zip }),
      stories: n(p.stories) || 1,
      unit: (p.address_unit as string | null) ?? undefined,
      label: (p.label as string | null) ?? undefined,
      kind: (PROPERTY_KINDS as readonly string[]).includes(s(p.kind)) ? (s(p.kind) as Property["kind"]) : undefined,
      accessNotes: (p.access_notes as string | null) ?? undefined,
      gateCode: gateOf.get(s(p.id)),
      contactIds: Array.isArray(p.contact_ids) ? (p.contact_ids as string[]) : [],
      geo: geoOf(p),
      // #4503: «Адрес добавлен · кто» in the history
      createdBy: (p.created_by as string | null) ?? undefined,
      createdAt: (p.created_at as string | null) ?? undefined,
    })),
    jobs: mappedJobs,
    cancelledJobs,
    jobTypes,
    files: fileItems,
    jobLines,
    calendarEvents,
    prefs,
    attentionSnoozes,
    leadOpens,
    docOpens,
    pushPrefs,
    location,
    visitPoints,
    customFields,
    customFieldValues,
    visits: mappedVisits,
    cancelledVisits,
    leads: mappedLeads,
    estimates: mappedEstimates,
    invoices: mappedInvoices,
    voidInvoices: mappedVoidInvoices,
    expenses: mappedExpenses,
    ...paymentsFromRows(payments, refundRows),
    pendingPayments: pendingFromRows(payments),
    company: companyRows[0]
      ? {
          ...companyFromDb(companyRows[0], (secrets[0]?.ein as string | null) ?? undefined, licenseRows, contactRows),
          // #2410: the developer's company — its modules without a term (as app.module_active reads the flag)
          modules: companyRows[0].developer_account === true ? (withoutTerm(companyModules) ?? {}) : companyModules,
          ...(companyPlan ? { plan: companyPlan } : {}),
          ...(planRows ? {} : { planUnread: true as const }),
          // #2437: only who sees our costs; no row — the default (DEFAULT_COMPANY_MATERIAL_MARKUP_BPS), read where it is used
          ...(typeof costSettings[0]?.material_markup_bps === "number" ? { materialMarkupBps: costSettings[0].material_markup_bps as number } : {}),
          visitSettings: visitSettingsFromDb(companyRows[0].visit_settings), checklistSince: (companyRows[0].checklist_since as string | null) ?? undefined,
        }
      : null,
    checklistTemplates: templateRows.map(templateFromDb),
    estimateTemplates: (etRows ?? []).map((r) => {
      const tpl = techTemplates ? docWithoutPrices(r.doc) : null;
      return { ...estimateTemplateFromDb(tpl ? { ...r, doc: tpl.doc } : r, etCosts, etUses), ...(tpl?.hidden.length ? { hiddenPrices: tpl.hidden } : {}) };
    }),
    ...(etRows ? {} : { estimateTemplatesMissing: true }),
    // a server before the checklist migration: the store writes the old whole list (rule 16)
    ...(chkByVisit ? {} : { checklistLegacy: true }),
    moduleData,
    suppliers: (supplierRows ?? []).map(supplierFromRow),
    purchaseOrders: poRead ? posFromRows(poRead[0], poRead[1], poRead[2]) : [],
    changeOrders: coRows.map((r) => ({ ...(techOrders ? techChangeOrderFromRow(r) : changeOrderFromRow(r, coCosts, coSigs, coHeads)), ...(r.billed_invoice_id && finals.has(s(r.billed_invoice_id)) ? { billedFinal: true } : {}) })),
    creditNotes: withRefundParts(cnRows.map(creditNoteFromRow), cnPartRows),
    creditRefunds: creditRefundsFromRows(refundRows, payments),
    creditApplications: caRows.map(creditApplicationFromRow),
    ...(techTemplates ? { techPrices: techJobs && techInvoices ? TECH_PRICES : 1 } : {}),
    ...(["owner", "admin", "office"].includes(s(mems.find((m) => m.user_id === userId)?.role)) ? {} : { creditNotesPartial: true }),
    ...(poRead ? {} : { purchaseOrdersLegacy: true }),
    jobMaterials: (jobMaterialRead ?? []).map(jobMaterialFromRow),
    ...(jobMaterialRead ? {} : { jobMaterialsLegacy: true }),
    costHistory: [],
    ...((await trashRead) ?? {}),
    ...(supplierRows ? {} : { suppliersLegacy: true }),
    notes: noteRows.map((r) => ({
      id: s(r.id), subjectType: s(r.subject_type) as Note["subjectType"], subjectId: s(r.subject_id), body: s(r.body),
      visibility: r.visibility === "private" ? "private" : "team", pinned: !!r.pinned, authorId: s(r.created_by), at: s(r.created_at),
    })),
    costsVisible: costsVisibleFor(mems.find((m) => m.user_id === userId)),
    priceRecalc: recalcRows.map((r) => ({
      id: s(r.id), itemId: s(r.item_id), sentCents: n(r.sent_price_cents), serverCents: n(r.server_price_cents),
      ...(typeof r.by === "string" ? { by: r.by } : {}), at: s(r.at),
    })),
    catalog: catalogRows
      .filter((r) => r.is_active !== false)
      .map((r): Row => ({ ...r, ...itemCostOf.get(s(r.id)) }))
      .map((r) => ({
        id: s(r.id),
        kind: s(r.kind) as CatalogItem["kind"],
        name: s(r.name),
        description: (r.description as string | null) ?? undefined,
        unit: s(r.unit) || "ea",
        priceCents: n(r.unit_price_cents),
        costCents: r.unit_cost_cents === null || r.unit_cost_cents === undefined ? undefined : n(r.unit_cost_cents),
        vendor: (r.vendor as string | null) ?? undefined,
        vendorTaxBps: r.vendor_tax_bps === null || r.vendor_tax_bps === undefined ? undefined : n(r.vendor_tax_bps),
        markupBps: r.markup_bps === null || r.markup_bps === undefined ? undefined : n(r.markup_bps),
        // #2437: the markup is the company's (the server keeps markup_bps = the company's number); absent — its own
        ...(r.markup_from_company === true ? { markupFromCompany: true } : {}),
        components: ((r.components as { item_id: string; qty: string }[] | null) ?? []).map((x) => ({ itemId: x.item_id, qty: String(x.qty) })),
        placeholder: !!r.is_placeholder_price,
        // #1807: counted by the server from the cost (absent before the migration)
        ...(r.price_from_cost === true ? { priceFromCost: true } : {}),
        // C3 (docs/specs/33 П16): empty before the migration and for items without properties
        ...catalogExtrasFromRow(r),
        // spec 36: absent before the migration and for items without a supplier
        ...(typeof r.supplier_id === "string" ? { supplierId: r.supplier_id } : {}),
        ...(typeof r.supplier_sku === "string" ? { supplierSku: r.supplier_sku } : {}),
        // РС-10: the card's fields (absent before the migration, and when not set)
        ...catalogCardFromRow(r),
      })),
    memberSignatures: signatureRows.map((r) => ({
      id: s(r.id), userId: s(r.user_id), svg: s(r.svg), name: s(r.name), title: (r.title as string | null) ?? undefined,
      createdAt: s(r.created_at), revokedAt: (r.revoked_at as string | null) ?? undefined,
    })),
    notices: notifications.map((r) => {
      const p = (r.payload ?? {}) as { customer?: string; total?: number; deposit?: number; credit_note_id?: string; number?: string; invoice_number?: string };
      return {
        id: s(r.id), kind: s(r.kind) as Notice["kind"], estimateId: (r.estimate_id as string | null) ?? undefined, jobId: (r.job_id as string | null) ?? undefined,
        invoiceId: (r.invoice_id as string | null) ?? undefined, visitId: (r.visit_id as string | null) ?? undefined, customer: p.customer ?? "",
        totalCents: p.total, depositCents: p.deposit,
        ...(typeof p.credit_note_id === "string" ? { creditNoteId: p.credit_note_id, number: p.number ?? "", ...(p.invoice_number ? { invoiceNumber: p.invoice_number } : {}) } : {}),
        at: s(r.created_at), read: noticeRead(r.read_at as string | null, readByMe.has(s(r.id)), noticeSplitAt),
      };
    }),
  };
  const due = withVisitDues(db, dueRows);
  const withDue = <V extends Visit>(v: V): V => ({ ...v, amountDueCents: visitDueCents(due, v) });
  return { ...due, visits: due.visits.map(withDue), cancelledVisits: due.cancelledVisits?.map(withDue) };
}

/** memberships «deleted» → people kept only so old records find them (S22): out of every picker (`pending`), off the team */
/** step 18 P4b: push_prefs rows → my switches; an unknown group (a newer server) or a broken row is left out */
export function pushPrefsFromRows(rows: readonly Row[]): PushPrefs {
  const out: PushPrefs = {};
  for (const r of rows) {
    const k = s(r.kind) as PushGroup;
    if (PUSH_GROUPS.includes(k) && typeof r.enabled === "boolean") out[k] = r.enabled;
  }
  return out;
}

/** #5089: the money taken on each visit — all its payments together (one per invoice, the same way of all), not the last one */
export function visitMoneyOf(rows: readonly Row[]): Map<string, NonNullable<Visit["payment"]>> {
  const out = new Map<string, NonNullable<Visit["payment"]>>();
  for (const p of rows) {
    if (!p.visit_id || !["succeeded", "partially_refunded"].includes(s(p.status))) continue;
    const before = out.get(s(p.visit_id));
    const label = typeof p.method_label === "string" ? p.method_label.trim() : "";
    out.set(s(p.visit_id), {
      method: paymentMethodFromDb(s(p.method)), ...(label ? { methodLabel: label } : {}),
      amountCents: sumCents([before?.amountCents ?? 0, n(p.amount_cents)]), at: s(p.received_at),
    });
  }
  return out;
}

export function deletedMembers(rows: readonly Row[], known: ReadonlySet<string> = new Set()): Member[] {
  const seen = new Set(known);
  const out: Member[] = [];
  for (const r of rows) {
    const id = s(r.user_id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: "", initials: "—", kind: r.role === "subcontractor" ? "sub" : "employee", roles: appRoles(r.role as DbRole), pending: true, deleted: true });
  }
  return out;
}

/** РС-10: catalog_items.sku / barcode / product_url / service_category_id and who made and changed it → the item's
 *  fields; absent or empty — left out */
/** #2009: who corrected an expense, and when: the server stamps updated_* as created_* on the insert, so a later time is a change */
export function correctedOf(r: Row): Pick<Expense, "updatedAt" | "updatedBy"> {
  if (!r.updated_at || !r.updated_by || Date.parse(String(r.updated_at)) <= Date.parse(String(r.created_at))) return {};
  return { updatedAt: String(r.updated_at), updatedBy: String(r.updated_by) };
}

export function catalogCardFromRow(r: Row): Pick<CatalogItem, "sku" | "barcode" | "productUrl" | "serviceCategoryId" | "createdAt" | "createdBy" | "updatedAt" | "updatedBy"> {
  const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : undefined);
  const out: ReturnType<typeof catalogCardFromRow> = {};
  const set = <K extends keyof typeof out>(k: K, v: string | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set("sku", str(r.sku));
  set("barcode", str(r.barcode));
  set("productUrl", str(r.product_url));
  set("serviceCategoryId", str(r.service_category_id));
  set("createdAt", str(r.created_at));
  set("createdBy", str(r.created_by));
  set("updatedAt", str(r.updated_at));
  set("updatedBy", str(r.updated_by));
  return out;
}

/** catalog_items.attributes / purchase_unit / pack_size → the item's own fields; a broken value is left out */
/** #2227: catalog_items.variant_skus → CatalogItem.variants (strings only; anything else is dropped, never guessed) */
export function variantsFromRow(raw: unknown): CatalogItem["variants"] | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: NonNullable<CatalogItem["variants"]> = {};
  for (const [attr, values] of Object.entries(raw as Record<string, unknown>)) {
    if (!values || typeof values !== "object" || Array.isArray(values)) continue;
    const one: Record<string, import("@/data/types").ItemVariant> = {};
    for (const [value0, d] of Object.entries(values as Record<string, unknown>)) {
      // the value as the server keeps it (catalog_set_variant lowers it): an old or hand-written key is still found
      const value = value0.trim().toLowerCase();
      if (!value) continue;
      const o = d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
      const str = (k: string) => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
      one[value] = {
        ...(str("sku") ? { sku: str("sku") } : {}),
        ...(str("supplierId") ? { supplierId: str("supplierId") } : {}),
        ...(str("purchaseUnit") ? { purchaseUnit: str("purchaseUnit") } : {}),
        ...(str("packSize") ? { packSize: str("packSize") } : {}),
      };
    }
    // review #2241 №1: a property with no values yet ({"color":{}}) is kept — it says WHICH property a merged item's value is
    out[attr] = one;
  }
  return Object.keys(out).length ? out : undefined;
}

export function catalogExtrasFromRow(r: Row): Pick<CatalogItem, "attributes" | "purchaseUnit" | "packSize" | "variants"> {
  const out: Pick<CatalogItem, "attributes" | "purchaseUnit" | "packSize" | "variants"> = {};
  // #2227: the variants (absent before the migration and for items without them); only the shape the server keeps
  const vs = variantsFromRow(r.variant_skus);
  if (vs) out.variants = vs;
  const a = r.attributes;
  if (a && typeof a === "object" && !Array.isArray(a)) {
    const attrs = Object.fromEntries(Object.entries(a as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
    if (Object.keys(attrs).length) out.attributes = attrs;
  }
  if (typeof r.purchase_unit === "string" && r.purchase_unit.trim()) out.purchaseUnit = r.purchase_unit;
  if (r.pack_size !== null && r.pack_size !== undefined && Number(r.pack_size) > 0) out.packSize = String(Number(r.pack_size));
  return out;
}

/**
 * One module's row as the server has it now (review #374 №1): after a settings conflict the phone reads this module
 * again at once — not the whole company, which waits for the queue. null — no row or no answer.
 */
export async function loadCompanyModule(companyId: string, key: string): Promise<import("@/modules/registry").CompanyModule | null> {
  const { data, error } = await supabase
    .from("company_modules")
    .select("module_key, enabled, trial_ends_at, paid_until, settings, row_version")
    .eq("company_id", companyId)
    .eq("module_key", key)
    .maybeSingle();
  if (error || !data) return null;
  const { companyModulesFromRows } = await import("@/modules/registry");
  return companyModulesFromRows([data as Record<string, unknown>])[key] ?? null;
}

/** the bank may send a refund back «up to 30 days from the post date» (docs.stripe.com/refunds) — as t41 in the database */
export const REFUND_SETTLE_MS = 30 * 24 * 3600 * 1000;

/**
 * Payments and the clients' advances (spec 35 §4г). A fully refunded payment brought nothing: it is not in the list (wave 8);
 * partial — net, with refundedCents. A payment without an invoice (an online payment above the balance) is an advance —
 * its own list, never in sums. refundPendingCents — what refund rows hold back beyond refunded_cents, as
 * app.refund_available: amount − greatest(refunded, Σ pending + succeeded rows).
 */
export function paymentsFromRows(rows: Row[], refundRows: Row[] = [], now: number = Date.now()): { payments: Payment[]; advances: Advance[]; refundedPayments: Payment[] } {
  const held = new Map<string, number>();
  // a refund still pending, or one that went less than 30 days ago (the bank may still send it back — t41
  // advance_refund_settling): an advance waits with its apply
  const settling = (r: Row) => s(r.status) === "succeeded" && now - Date.parse(s(r.created_at)) < REFUND_SETTLE_MS;
  const open = new Set(refundRows.filter((r) => s(r.status) === "pending" || settling(r)).map((r) => s(r.payment_id)));
  const pendingOf = new Map<string, number>();
  const rowsOf = new Map<string, Row[]>();
  for (const r of refundRows) {
    if (!["pending", "succeeded"].includes(s(r.status))) continue;
    (rowsOf.get(s(r.payment_id)) ?? rowsOf.set(s(r.payment_id), []).get(s(r.payment_id))!).push(r);
    if (s(r.status) === "pending") pendingOf.set(s(r.payment_id), (pendingOf.get(s(r.payment_id)) ?? 0) + n(r.amount_cents));
    held.set(s(r.payment_id), (held.get(s(r.payment_id)) ?? 0) + n(r.amount_cents));
  }
  const shown = rows.filter((p) => paymentShown(s(p.status)) && n(p.amount_cents) - n(p.refunded_cents) > 0);
  // paymentDated: a payment given back in full (status refunded) is still money that came — the paper says both
  const gone = rows.filter((p) => p.invoice_id && paymentDated(s(p.status)) && n(p.refunded_cents) > 0 && n(p.amount_cents) - n(p.refunded_cents) <= 0);
  const base = (p: Row) => {
    const refunded = n(p.refunded_cents);
    const net = n(p.amount_cents) - refunded;
    // what is pending and already off the payment — Stripe took it; the rest of the pending is not in refunded_cents yet
    const onWay = Math.max(0, Math.min(refunded, (pendingOf.get(s(p.id)) ?? 0) - Math.max(0, (held.get(s(p.id)) ?? 0) - refunded)));
    const pending = Math.min(net, Math.max(0, (held.get(s(p.id)) ?? 0) - refunded));
    return {
      id: s(p.id), customerId: s(p.customer_id), amountCents: net,
      method: paymentMethodFromDb(s(p.method)),
      // #4858: the name of an «Other» way (payments.method_label; an older server has no column — none)
      ...(typeof p.method_label === "string" && p.method_label.trim() ? { methodLabel: p.method_label.trim() } : {}),
      at: s(p.received_at), receiptNumber: (p.receipt_number as string | null) ?? undefined, reference: (p.reference as string | null) ?? undefined,
      receivedBy: (p.received_by as string | null) ?? undefined, refundedCents: refunded || undefined,
      needsReview: p.needs_review === true || undefined,
      feeCents: n(p.fee_cents) > 0 ? n(p.fee_cents) : undefined,
      refundPendingCents: pending > 0 ? pending : undefined,
      ...(onWay > 0 ? { refundOnWayCents: onWay } : {}),
      ...refundDays(p, rowsOf.get(s(p.id)) ?? [], refunded, onWay),
      refundOpen: open.has(s(p.id)) || undefined,
      ...(p.dispute_status === "open" || p.dispute_status === "lost" ? { disputed: p.dispute_status as "open" | "lost" } : {}),
    };
  };
  const newest = <T extends { at: string }>(a: T, b: T) => b.at.localeCompare(a.at);
  return {
    payments: shown.filter((p) => p.invoice_id).map((p) => ({ ...base(p), invoiceId: s(p.invoice_id) })).sort(newest),
    refundedPayments: gone.map((p) => ({ ...base(p), invoiceId: s(p.invoice_id) })).sort(newest),
    // an advance is Stripe's money kept without an invoice (key «stripe:pi_…»); a payment recorded by hand without an
    // invoice is not one (security review of spec 35 §4г) — it stays out, as before
    advances: shown.filter((p) => !p.invoice_id && s(p.idempotency_key).startsWith("stripe:")).map((p) => ({ ...base(p), invoiceId: null })).sort(newest),
  };
}

/** #5205: the days of the refunds that are off a payment (portal: payments[].refunds). A pending one counts only when all the pending is off
 *  it (Stripe took them); rows that give more than was given back — no days, never a sum the payment has not */
function refundDays(p: Row, rows: Row[], refunded: number, onWay: number): Pick<Payment, "refunds"> {
  const waits = rows.filter((r) => s(r.status) === "pending");
  const off = rows.filter((r) => s(r.status) === "succeeded" || (onWay > 0 && sumCents(waits.map((w) => n(w.amount_cents))) === onWay));
  if (!off.length || sumCents(off.map((r) => n(r.amount_cents))) > refunded) return {};
  // how: as the refund says; one made in Stripe's own dashboard says nothing — Stripe gives it back the way it came
  const stripe = viaStripe({ method: paymentMethodFromDb(s(p.method)), reference: (p.reference as string | null) ?? undefined });
  const how = (r: Row) => (r.method || stripe ? { method: paymentMethodFromDb(s(r.method ?? p.method)) } : {});
  return { refunds: off.map((r) => ({ at: s(r.created_at), cents: n(r.amount_cents), onWay: s(r.status) === "pending", ...how(r) })).sort((a, b) => a.at.localeCompare(b.at)) };
}

/** ACH on its way (20в): payments.status = pending with an invoice — shown as «processing», never counted (statusMap.paymentShown) */
export function pendingFromRows(rows: Row[]): PendingPayment[] {
  return rows
    .filter((p) => p.invoice_id && s(p.status) === "pending" && n(p.amount_cents) > 0)
    .map((p) => ({ id: s(p.id), invoiceId: s(p.invoice_id), amountCents: n(p.amount_cents), method: paymentMethodFromDb(s(p.method)), at: s(p.received_at) }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * spec 36: the newest history rows of one item or of one supplier (catalog_cost_history; RLS: only who sees costs —
 * others get none). Read when the item's or the supplier's screen opens. A server before the migration: none.
 */
/**
 * РС-10: the newest price and markup changes of one item (catalog_price_history; RLS: only who sees costs — others get
 * none). Read when the item's card opens. A server before the migration: none.
 */
export async function loadPriceHistory(companyId: string, itemId: string, limit = 20): Promise<PriceHistoryEntry[]> {
  const { data, error } = await supabase
    .from("catalog_price_history")
    .select("id, item_id, unit_price_cents, prev_unit_price_cents, markup_bps, prev_markup_bps, source, at, by")
    .eq("company_id", companyId)
    .eq("item_id", itemId)
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data as Row[]).map(priceHistoryFromRow);
}

/** #5461: every row of the cost history of these items (a recount has to know whether a line's cost was ever the list's) */
export async function loadCostHistoryOf(companyId: string, itemIds: readonly string[]): Promise<CostHistoryEntry[]> {
  const parts = Array.from({ length: Math.ceil(itemIds.length / 100) }, (_, i) => itemIds.slice(i * 100, i * 100 + 100));
  try {
    const rows = await Promise.all(parts.map((some) => pages<Row>(() => supabase.from("catalog_cost_history").select("id, item_id, supplier_id, unit_cost_cents, vendor_tax_bps, source, at").eq("company_id", companyId).in("item_id", some), byId)));
    return rows.flat().map(historyFromRow);
  } catch (e) {
    if (isMissingTable(e as { message: string })) return [];
    throw e;
  }
}
export async function loadCostHistory(companyId: string, where: { itemId?: string; supplierId?: string }, limit = 20): Promise<CostHistoryEntry[]> {
  let b = supabase.from("catalog_cost_history").select("id, item_id, supplier_id, unit_cost_cents, vendor_tax_bps, source, at").eq("company_id", companyId);
  if (where.itemId) b = b.eq("item_id", where.itemId);
  else if (where.supplierId) b = b.eq("supplier_id", where.supplierId);
  else return [];
  const { data, error } = await b.order("at", { ascending: false }).order("id", { ascending: false }).limit(limit);
  if (error) {
    if (isMissingTable(error)) return [];
    throw error;
  }
  return (data as Row[]).map(historyFromRow);
}
