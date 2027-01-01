/**
 * «Доп. работы» on the phone (spec 82, #3131): the tax a change order of a job takes, its amount, the checks the server makes
 * and the queue ops — the same rules as the server (app.change_order_tax, app.change_order_count, change_order_save /
 * change_order_approve in migration 20261117840000; the engine's changeOrderTotals), so the save the queue sends carries the
 * amount the server counts (p_expected_cents), an op the server is sure to refuse is never queued, and no version is guessed.
 * Pure: test/changeOrders.test.ts.
 */
import { LINE_GROUPS, changeOrderInvoiceDue, changeOrderTotals, isBundled, lineTotal, sumCents, type LineGroup, type TaxContext } from "@octo/estimating-engine";
import type { ChangeOrder, ChangeOrderLine, DB, ID, Invoice, Job } from "./types";
import { tFor, type DocLang } from "@/i18n/translate";
import { restName } from "@/features/clientLayout";
import { docLanguageFor } from "./people";
import type { ConsentShown } from "./esign";

const OFF: TaxContext = { mode: "added_on_top", enabled: false, rateBps: 0 };
/** the server's rate rule (app.version_tax_ppm): the ppm when it is set, else the basis points × 100 */
const rateOf = (ppm: number | undefined, bps: number | undefined): TaxContext => {
  const p = ppm ?? (bps ?? 0) * 100;
  return { mode: "added_on_top", enabled: true, rateBps: Math.round(p / 100), ratePpm: p };
};

/**
 * the tax of a job's change order: the signed estimate's rate (a job of an estimate) or the job's own; an exempt client — none.
 * The phone keeps the estimate's current version: after a reopen with another rate the server's signed one may differ — the
 * save is then refused change_order_total_mismatch (a card), never a wrong amount kept.
 */
export function changeOrderTax(d: Pick<DB, "jobs" | "estimates" | "customers">, jobId: ID): TaxContext {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return OFF;
  if (job.customerId && d.customers.find((c) => c.id === job.customerId)?.taxExempt) return OFF;
  if (job.estimateId) {
    const t = d.estimates.find((e) => e.id === job.estimateId)?.doc?.settings?.tax;
    return t?.enabled ? rateOf(t.ratePpm, t.rateBps) : OFF;
  }
  return job.taxEnabled ? rateOf(job.taxRatePpm, job.taxRateBps) : OFF;
}

/** a change order's amount and tax, as the server counts them (half away from zero; optional lines only when selected) */
export function changeOrderCount(lines: readonly ChangeOrderLine[], tax: TaxContext): { amountCents: number; taxCents: number } {
  const t = changeOrderTotals(
    lines.map((l) => ({
      name: l.name,
      quantity: l.quantity.trim(),
      unitPriceCents: l.unitPriceCents,
      taxable: !!l.taxable,
      ...(l.isOptional ? { isOptional: true, selected: !!l.selected } : {}),
    })),
    tax,
  );
  return { amountCents: t.total, taxCents: t.tax };
}

const QTY = /^-?\d{1,10}(\.\d{1,4})?$/;
/** #3764: what the server refuses in a line's name (migration 20261117960000) — control (C0 and C1), U+061C, U+200B, U+200E–200F,
 *  U+2028–202E, U+2060, U+2066–2069, U+FEFF; U+200C / U+200D stay (emoji, scripts) */
// eslint-disable-next-line no-control-regex
const NAME_BAD = /[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/;
/** the same in a description, which keeps its line breaks, carriage returns and tabs */
// eslint-disable-next-line no-control-regex
const DESC_BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/;
/** #3785: a reason the server takes (change_order_save, migration 20261117990000): at most 1000 code points, without the
 *  characters a description refuses (a line break, a carriage return and a tab stay) — never queued to be refused (rule 6) */
export const coReasonOk = (why: string | undefined): boolean => why === undefined || (Array.from(why).length <= 1000 && !DESC_BAD.test(why));
/** #3820: a text with line breaks (a change order's reason) as the client reads it — what the server's app.co_text_clean(…, true)
 *  makes of it: every run of the characters a description refuses becomes one space; line breaks, carriage returns and tabs stay */
export const coTextOf = (raw: string): string => raw.replace(new RegExp(`${DESC_BAD.source}+`, "g"), " ");
/** a name for a change order line from anywhere (a catalog item, a pasted text): what the server refuses becomes a space */
export const coNameOf = (raw: string): string => raw.replace(new RegExp(NAME_BAD.source, "g"), " ").replace(/ {2,}/g, " ").trim();
/** the characters the server refuses in a line's unit (migration 20261117950000; the class of the decline reason) */
// eslint-disable-next-line no-control-regex
const UNIT_BAD = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]/;
// eslint-disable-next-line no-control-regex
const UNIT_BAD_ALL = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]+/g;
/** a unit the server takes: absent, or a text of at most 16 code points without UNIT_BAD */
export const coUnitOk = (u: unknown): boolean =>
  u === undefined || u === null || (typeof u === "string" && Array.from(u).length <= 16 && !UNIT_BAD.test(u));
/** a unit for a change order line from anywhere (a catalog item's unit has no limit): the bad characters out, trimmed,
 *  at most 16 code points; nothing left — none (#3754: never a save the server refuses, rule 6) */
export function coUnitOf(raw: string | undefined | null): string | undefined {
  const u = Array.from((raw ?? "").replace(UNIT_BAD_ALL, " ").trim()).slice(0, 16).join("").trim();
  return u || undefined;
}
/** the server's document check (app.change_order_count → change_order_bad_doc): 1–200 lines, ids unique, a name ≤ 500,
 *  a quantity of ≤ 4 decimals below 1e10, a whole price below 1e15, quantity × price below 1e15, no price on a hidden line,
 *  a unit as coUnitOk (#3754), a name and a description without characters that turn or hide text (#3764) */
export function changeOrderLinesOk(lines: readonly ChangeOrderLine[]): boolean {
  if (lines.length < 1 || lines.length > 200) return false;
  const ids = new Set<string>();
  for (const l of lines) {
    if (!l.id || l.id.length > 64 || ids.has(l.id)) return false;
    ids.add(l.id);
    if (typeof l.name !== "string" || l.name.length > 500) return false;
    const q = l.quantity.trim();
    if (!QTY.test(q)) return false;
    if (!Number.isInteger(l.unitPriceCents) || Math.abs(l.unitPriceCents) >= 1e15) return false;
    if (Math.abs(Number(q) * l.unitPriceCents) >= 1e15) return false;
    if (l.clientVisible === false && l.unitPriceCents !== 0) return false;
    if (!coUnitOk(l.unit)) return false;
    if (NAME_BAD.test(l.name)) return false;
    const d = (l as { description?: unknown }).description;
    if (d !== undefined && d !== null && (typeof d !== "string" || DESC_BAD.test(d))) return false;
  }
  return true;
}

/** what the server compares to decide a save writes (doc without costs, the reason, the amount): equal → no new row_version */
const contentOf = (lines: readonly ChangeOrderLine[], reason: string | undefined, amountCents: number) =>
  JSON.stringify([lines.map(({ unitCostCents: _c, ...l }) => ({ ...l, quantity: l.quantity.trim() })), reason ?? null, amountCents]);
const costsOf = (lines: readonly ChangeOrderLine[]) => JSON.stringify(lines.map((l) => [l.id, l.unitCostCents ?? null]));

export type ChangeOrderSaveRefusal = "bad_doc" | "locked" | "not_found" | "job_closed";

/**
 * a save of a draft: the change order as the phone keeps it and the op to queue (null — nothing changed, nothing to send).
 * The row_version (spec 82 §4.4): the server's last answer, kept on the phone; none while this phone's own save of it still
 * waits (`ownSaveWaits`) — the server lets the one who saved last go on. A save that changes what the server compares gets a
 * new version there (+1, as the server's t10); a costs-only save does not (the server does not write the row).
 */
export function changeOrderSave(
  cur: ChangeOrder | undefined,
  input: { id: ID; jobId: ID; lines: ChangeOrderLine[]; reason?: string },
  tax: TaxContext,
  ownSaveWaits: boolean,
): { ok: false; reason: ChangeOrderSaveRefusal } | { ok: true; next: ChangeOrder; op: CoSaveOp | null } {
  if (cur && cur.jobId !== input.jobId) return { ok: false, reason: "not_found" };
  if (cur && cur.status !== "draft") return { ok: false, reason: "locked" };
  // #5146: its prices did not come to this phone — a save would send $0 for them
  if (cur?.priceHidden) return { ok: false, reason: "locked" };
  if (!changeOrderLinesOk(input.lines)) return { ok: false, reason: "bad_doc" };
  const why = input.reason?.trim() || undefined;
  if (!coReasonOk(why)) return { ok: false, reason: "bad_doc" };
  const { amountCents, taxCents } = changeOrderCount(input.lines, tax);
  const changed = !cur || contentOf(cur.lines, cur.reason, cur.amountCents) !== contentOf(input.lines, why, amountCents);
  const costs = !!cur && costsOf(cur.lines) !== costsOf(input.lines);
  const base: ChangeOrder = cur ?? { id: input.id, jobId: input.jobId, lines: [], amountCents: 0, taxCents: 0, status: "draft", local: true };
  const next: ChangeOrder = { ...base, lines: input.lines, amountCents, taxCents };
  if (why) next.reason = why;
  else delete next.reason;
  if (!changed && !costs) return { ok: true, next, op: null };
  const version = cur && !cur.local && cur.rowVersion !== undefined && !ownSaveWaits ? cur.rowVersion : undefined;
  if (changed && cur?.rowVersion !== undefined) next.rowVersion = cur.rowVersion + 1;
  return {
    ok: true,
    next,
    op: { k: "co.save", id: input.id, jobId: input.jobId, lines: input.lines, ...(why ? { reason: why } : {}), expectedCents: amountCents, ...(version !== undefined ? { rowVersion: version } : {}) },
  };
}
export type CoSaveOp = { k: "co.save"; id: string; jobId: string; lines: ChangeOrderLine[]; reason?: string; expectedCents: number; rowVersion?: number };
/** the lines that count: not a hidden one, and an optional one only when it was chosen. The company's own — the client reads `coClientLines` */
export const coShownLines = (co: Pick<ChangeOrder, "lines">): ChangeOrderLine[] => co.lines.filter((l) => l.clientVisible !== false && (!l.isOptional || l.selected));

/** a line of the client's copy; `rest` — the sum of the lines kept from him, by kind (#5571) */
export type CoClientLine = Pick<ChangeOrderLine, "id" | "name" | "quantity" | "unit" | "unitPriceCents" | "taxable"> & { description?: string; rest?: LineGroup };
/** the kind of a line kept from the client; undefined — he reads the line. Any mark but false hides the name, an unknown kind is a service (the server the same) */
export const coRestKind = (l: { bundled?: unknown }): LineGroup | undefined =>
  isBundled(l as Parameters<typeof isBundled>[0]) ? (LINE_GROUPS.find((g) => g === l.bundled) ?? "service") : undefined;
/**
 * The lines the client reads, in his language (`t`): those of estimate lines kept from him are added together by kind and tax, in the end — the sum, never the name;
 * a sum of 0 — no line (the server's app.change_order_client_lines; test/fixtures/coClientLines.json, core_rls T834). Every copy for the client is made of these.
 * Without prices (a technician's phone, `priceHidden`) the kind is named all the same.
 */
export function coClientLines(co: Pick<ChangeOrder, "lines" | "priceHidden">, t: Parameters<typeof restName>[1]): CoClientLine[] {
  const shown = coShownLines(co), out: CoClientLine[] = [];
  const sums = new Map<string, { rest: LineGroup; taxable: boolean; cents: number }>();
  for (const l of shown) {
    const rest = coRestKind(l);
    if (!rest) {
      const d = (l as { description?: unknown }).description;
      out.push({ id: l.id, name: l.name, quantity: l.quantity, ...(l.unit ? { unit: l.unit } : {}), unitPriceCents: l.unitPriceCents, ...(l.taxable !== undefined ? { taxable: l.taxable } : {}), ...(typeof d === "string" ? { description: d } : {}) });
      continue;
    }
    const key = `${rest}|${!!l.taxable}`, sum = sums.get(key) ?? { rest, taxable: !!l.taxable, cents: 0 };
    sum.cents = sumCents([sum.cents, lineTotal({ name: "", quantity: l.quantity.trim(), unitPriceCents: l.unitPriceCents })]);
    sums.set(key, sum);
  }
  const rest = [...sums.values()].filter((x) => x.cents !== 0 || co.priceHidden);
  return [...out, ...rest.map(({ rest, taxable, cents }, i): CoClientLine => ({ id: `rest-${i + 1}`, rest, name: restName(rest, t), quantity: "1", unitPriceCents: cents, taxable }))];
}

/** #3828: how the client's signature is on an approved change order — signed at once (on_site / portal), or after the office's
 *  «yes» by their word (`signed`, the method stays «manual» as on the server); undefined — no signature known */
export function coSignedVia(co: Pick<ChangeOrder, "approvalMethod" | "signed" | "signedVia">): "on_site" | "portal" | undefined {
  if (co.approvalMethod === "on_site" || co.approvalMethod === "portal") return co.approvalMethod;
  return co.signed ? (co.signedVia ?? "on_site") : undefined;
}

export type CoApproveOp = { k: "co.approve"; id: string; jobId: string; method: "manual" | "on_site"; svg?: string; consent?: boolean; /** #5330: which consent the client saw */ shown?: ConsentShown; expectedCents: number; rowVersion?: number };

export type ChangeOrderApproveRefusal = "not_found" | "locked" | "signature_required" | "job_closed" | "below_billed";
/** the checks of change_order_approve that the phone can make before queuing, and the op (the amount the client saw) */
export function changeOrderApproveOp(
  co: ChangeOrder | undefined,
  method: "manual" | "on_site",
  svg: string | undefined,
  ownSaveWaits: boolean,
  shown?: ConsentShown,
): { ok: false; reason: ChangeOrderApproveRefusal } | { ok: true; op: CoApproveOp | null; signatureOnly?: true } {
  if (!co) return { ok: false, reason: "not_found" };
  if (method === "on_site" && !svg?.trim()) return { ok: false, reason: "signature_required" };
  if (co.status === "approved") {
    // the client signs after the office's «Клиент согласился» (#3718): the same call, on_site — the server keeps the signature
    // as a second approval row; nothing about the money changes. Signed on site already, or another «yes» — a replay, nothing sent
    if (method !== "on_site" || coSignedVia(co)) return { ok: true, op: null };
    if (co.amountHidden) return { ok: false, reason: "locked" };
    return { ok: true, signatureOnly: true, op: { k: "co.approve", id: co.id, jobId: co.jobId, method, svg, consent: true, ...(shown ? { shown } : {}), expectedCents: co.amountCents } };
  }
  if (co.status !== "draft" && co.status !== "sent") return { ok: false, reason: "locked" };
  // #5146: nobody agrees to a sum this phone does not know: the job would not grow and the visit would close without the money
  if (co.amountHidden) return { ok: false, reason: "locked" };
  const version = !co.local && co.rowVersion !== undefined && !ownSaveWaits ? co.rowVersion : undefined;
  return {
    ok: true,
    op: { k: "co.approve", id: co.id, jobId: co.jobId, method, ...(method === "on_site" ? { svg, consent: true, ...(shown ? { shown } : {}) } : {}), expectedCents: co.amountCents, ...(version !== undefined ? { rowVersion: version } : {}) },
  };
}

/* ---- the client's link (#3131 В2; server 20261117890000: send_change_order, revoke_change_order_link, decline_change_order) */
export type CoSendOp = { k: "co.send"; id: string; jobId: string };
export type CoDeclineOp = { k: "co.decline"; id: string; jobId: string; reason?: string };
export type CoRevokeOp = { k: "co.revoke"; id: string; jobId: string };
export type ChangeOrderSendRefusal = "not_found" | "locked" | "bad_doc" | "job_closed";
export type ChangeOrderDeclineRefusal = "not_found" | "locked" | "job_closed";
export type ChangeOrderRevokeRefusal = "not_found" | "locked" | "not_allowed";

/**
 * The moves of a change order's status the phone makes — the server's app.status_transitions for `change_order`
 * (migration 20261117830000; spec 82 §4.2): draft → sent / approved, sent → approved / declined / draft (the link revoked).
 * approved and declined are final. Test: changeOrders «the moves are the server's».
 */
export const CHANGE_ORDER_MOVES: Readonly<Record<ChangeOrder["status"], readonly ChangeOrder["status"][]>> = {
  draft: ["sent", "approved"], sent: ["approved", "declined", "draft"], approved: [], declined: [],
};
export const coMayMove = (from: ChangeOrder["status"], to: ChangeOrder["status"]): boolean => CHANGE_ORDER_MOVES[from].includes(to);

/** the job was cancelled (db.cancelledJobs): it takes nothing, not even the client's late signature (change_order_job_closed) */
export const coJobCancelled = (d: Pick<DB, "cancelledJobs">, jobId: ID): boolean => (d.cancelledJobs ?? []).some((j) => j.id === jobId);

/** #5522: the job takes no change order — the server's own test on a save, a send, an approval and a decline (jobs.status 'closed' or
 *  'cancelled' → change_order_job_closed). A completed job does take them (#3860): the phone shows both as `done`, `closed` tells */
export const coJobClosed = (d: Pick<DB, "cancelledJobs">, job: Pick<Job, "id" | "closed">): boolean => !!job.closed || coJobCancelled(d, job.id);

/** a move of status the server makes with `row_version + 1` (its t10): the phone keeps the version it will then hold */
const bumped = (co: ChangeOrder): Pick<ChangeOrder, "rowVersion"> => (co.rowVersion !== undefined ? { rowVersion: co.rowVersion + 1 } : {});

/**
 * «Отправить клиенту»: draft → sent (the document is locked from then on — the server's change_order_save takes drafts only).
 * Sent already — nothing to send. An empty or bad document is not sent.
 */
export function changeOrderSendOp(co: ChangeOrder | undefined): { ok: false; reason: ChangeOrderSendRefusal } | { ok: true; next: ChangeOrder; op: CoSendOp | null } {
  if (!co) return { ok: false, reason: "not_found" };
  if (co.status === "sent") return { ok: true, next: co, op: null };
  if (!coMayMove(co.status, "sent")) return { ok: false, reason: "locked" };
  if (!co.lines.length || !changeOrderLinesOk(co.lines)) return { ok: false, reason: "bad_doc" };
  return { ok: true, next: { ...co, status: "sent", ...bumped(co) }, op: { k: "co.send", id: co.id, jobId: co.jobId } };
}

/** the reason as the server keeps it (decline_change_order): the same characters out — control (C0 and C1), U+061C,
 *  U+200B–200F, U+2028–202E, U+2060, U+2066–2069, U+FEFF — each run one space; only plain spaces cut at the ends
 *  (btrim); at most 1000 code points */
export function declineReasonOf(text: string | undefined): string | undefined {
  // eslint-disable-next-line no-control-regex
  const one = (text ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]+/g, " ").replace(/^ +| +$/g, "");
  return one ? Array.from(one).slice(0, 1000).join("") : undefined;
}

/** the client said no (by phone, the office writes it): sent → declined; declined already — nothing to send */
export function changeOrderDeclineOp(co: ChangeOrder | undefined, text?: string): { ok: false; reason: ChangeOrderDeclineRefusal } | { ok: true; next: ChangeOrder; op: CoDeclineOp | null } {
  if (!co) return { ok: false, reason: "not_found" };
  if (co.status === "declined") return { ok: true, next: co, op: null };
  if (!coMayMove(co.status, "declined")) return { ok: false, reason: "locked" };
  const reason = declineReasonOf(text);
  const { declinedReason: _old, ...rest } = co;
  const next: ChangeOrder = { ...rest, status: "declined", declinedAt: new Date().toISOString(), ...(reason ? { declinedReason: reason } : {}), ...bumped(co) };
  return { ok: true, next, op: { k: "co.decline", id: co.id, jobId: co.jobId, ...(reason ? { reason } : {}) } };
}

const LINK_TOKEN = /^[A-Za-z0-9_-]{20,128}$/;
/** the token change_order_link answered (#3731: the live link of a sent change order, or null) — only a well-formed one */
export function linkTokenOf(data: unknown): string | null {
  return typeof data === "string" && LINK_TOKEN.test(data) ? data : null;
}

/** «Отозвать ссылку» (the office): the link ends; a sent one comes back to a draft (edit and send again — a new link) */
export function changeOrderRevokeOp(co: ChangeOrder | undefined): { ok: false; reason: "not_found" | "locked" } | { ok: true; next: ChangeOrder; op: CoRevokeOp } {
  if (!co) return { ok: false, reason: "not_found" };
  if (co.status !== "sent") return { ok: false, reason: "locked" };
  return { ok: true, next: { ...co, status: "draft", ...bumped(co) }, op: { k: "co.revoke", id: co.id, jobId: co.jobId } };
}

/** Σ of a job's approved change orders — the part of the job's sum its lines never wipe (server t18: lines + co_total_cents) */
export const approvedChangeOrdersCents = (cos: readonly ChangeOrder[] | undefined, jobId: ID): number =>
  (cos ?? []).filter((c) => c.jobId === jobId && c.status === "approved").reduce((s, c) => s + c.amountCents, 0);

/** #5146: a technician's phone, a draft the office made or saved after him — not his to delete (the server refuses it: change_order_delete).
 *  His own comes whole (`own`, repo.ts techChangeOrderFromRow), one just made here too: no mark */
export const changeOrderNotHis = (co: Pick<ChangeOrder, "priceHidden">): boolean => !!co.priceHidden;

/** #5146: an approved change order of the job came without its sum (a technician) — the sums above cannot be counted here */
export const changeOrderSumHidden = (d: Pick<Partial<DB>, "changeOrders">, jobId: ID): boolean =>
  (d.changeOrders ?? []).some((c) => c.jobId === jobId && c.status === "approved" && !!c.amountHidden);

/**
 * The title of a change order's new invoice in the client's language (#3866, spec 82 §14.3 Ф4, Ф5): «Изменение заказа №N к смете
 * EST-…» / «Change order #N to estimate EST-…» / «Orden de cambio n.º N del presupuesto EST-…» (never «CO-0001»); a job without an
 * estimate — the name alone. The cloud's title is the server's (change_order_approve_as): it says the old name until its migration of #5161.
 */
export function coInvoiceTitle(lang: DocLang, seq: number, estimateNumber?: string): string {
  const t = tFor(lang);
  return [t("chg.row", { n: seq }), estimateNumber ? t("chg.pdf.toEstimate", { n: estimateNumber }) : null].filter(Boolean).join(" ");
}

/**
 * The demo's new invoice of a change order (Ф4, Ф5; the cloud's is the server's): its amount, sent now, due `today` (the
 * company's day) + «Срок оплаты счетов», titled in the client's language.
 */
export function coNewInvoice(d: DB, job: { id: ID; customerId?: ID; estimateId?: ID }, co: Pick<ChangeOrder, "seq">, cents: number, today: string, at: string, id: ID): Invoice {
  const est = job.estimateId ? d.estimates.find((e) => e.id === job.estimateId) : undefined;
  const lang = docLanguageFor(d, { customerId: job.customerId });
  return {
    id,
    customerId: job.customerId ?? "",
    jobId: job.id,
    kind: "progress",
    totalCents: cents,
    subtotalCents: cents,
    paidCents: 0,
    dueDate: changeOrderInvoiceDue(today, d.company?.payment.invoiceDueDays ?? 0),
    title: coInvoiceTitle(lang, co.seq ?? 1, est?.number),
    sentAt: at,
  };
}
