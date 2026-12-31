/**
 * The rules of the «Доп. работы» sheet (#3131 В3а, spec 82 §7, spec 75 §5): who may write a job's change order, the lines it
 * starts with from a catalog item, what the main step reads and when it is ready. Pure: test/changeOrderSheet.test.ts.
 */
import { approveChangeOrderCredit, changeOrderFloorCents, sumCents, type CustomLine, type JobInvoiceLike } from "@octo/estimating-engine";
import { contractInvoices, jobCreditCents } from "@/features/contractKind";
import type { ChangeOrder, ChangeOrderLine, ChangeOrderStatus, DB, ID, Job, Role } from "@/data/types";
import type { DictKey } from "@/i18n";
import type { StatusName } from "@octo/design-tokens";
import { techVisitCounts } from "@/features/comms/comms";
import { foreignJob } from "@/features/foreignDeal";
import { companyToday } from "@/features/zone";
import { coSignedVia } from "@/data/changeOrders";

/** how the client says yes in the sheet: by their word, by their signature here, or by the link they get (#3853) */
export type ChangeOrderWay = "manual" | "on_site" | "link";

/**
 * the sheet's ways (#3853, spec 82 §14.2 Р3): «Клиент согласился», «Подпись клиента» — for everyone who writes; «Отправить
 * ссылку клиенту» — for who sees the sums only: the client's page shows them, and the link is copied from the card by who may
 * see it (cardSteps: «Скопировать ссылку» is not the tech's) — a link the tech sends no one could give the client from his phone
 */
export const sheetWays = (showMoney: boolean): ChangeOrderWay[] => (showMoney ? ["manual", "on_site", "link"] : ["manual", "on_site"]);

/**
 * who writes a job's change order — the server's own rule (change_order_save; app.change_order_sales_job,
 * app.change_order_tech_job): the director and the office — always; sales — a job of their deal (its estimate is theirs, or
 * the lead of it is assigned to them: app.sales_deal_estimate); the tech — on a visit of this job of theirs that still counts
 * (not cancelled or a no-show, within their 14 days: techVisitCounts). A completed job takes them (#3860: the money goes by
 * spec 82 §14.3, usually a new invoice); a closed (server jobs.status 'closed') or cancelled one takes none (job_closed).
 * The phone never lets through what the server will refuse (an offline yes would grow the job's sum, then bounce).
 */
export function canWriteChangeOrder(d: Pick<DB, "jobs" | "visits" | "me" | "estimates" | "leads">, role: Role, jobId: ID, now = Date.now()): boolean {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job || job.closed || job.cancelledAt) return false;
  return changeOrderWriter(d, role, jobId, now);
}

/**
 * only the right (app.change_order_can_write), not whether the job is still open: the server checks the right on every
 * write of a change order and the closed job separately — the client's signature after the office's «yes» is taken on a
 * done job too (change_order_approve_as), a delete of a draft does not look at the job at all (#3131, review of #3771)
 */
export function changeOrderWriter(d: Pick<DB, "jobs" | "visits" | "me" | "estimates" | "leads">, role: Role, jobId: ID, now = Date.now()): boolean {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return false;
  if (role === "director" || role === "dispatcher") return true;
  if (role === "sales") {
    const e = job.estimateId ? d.estimates.find((x) => x.id === job.estimateId) : undefined;
    if (!e) return false;
    return e.createdBy === d.me || (!!e.leadId && d.leads.some((l) => l.id === e.leadId && l.assigneeId === d.me));
  }
  // app.tech_visit_counts drops only a cancelled or closed job's visits — a completed job's visit still counts (#3868);
  // the phone's techVisitCounts drops every `done` job (it also serves other lists), so the completed job is read as open here
  const asServer = job.status === "done" && !job.closed ? { ...d, jobs: d.jobs.map((x) => (x.id === jobId ? { ...x, status: "in_progress" as const } : x)) } : d;
  return d.visits.some((v) => v.jobId === jobId && techVisitCounts(asServer, v, now));
}

/** who sees the sums in the sheet: the office and sales (they price what they sell — spec 82 §7 «по праву на сметы»); not the tech */
export const sheetShowsMoney = (role: Role): boolean => role !== "tech";

/** #5093: who sees the money of THIS job (its statement, its change order's sums): not the tech — he reads no credit notes, so his figures
 *  would be wrong — and not a salesman on another person's deal (#4986) */
export const seesJobMoney = (d: Pick<DB, "jobs" | "estimates">, role: Role, jobId: ID): boolean => sheetShowsMoney(role) && !foreignJob(d, jobId);

/**
 * an estimate line of the sheet → the change order's line as the server keeps it (the unit and the group stay on the phone).
 * `remove` (#3854, «Убрать из работ»): the line takes work away — its price goes with a minus (the quantity stays above zero,
 * as the server's check wants it); the person types the price as it is, the sheet gives the sign
 */
export const toChangeOrderLine = (l: CustomLine, costsVisible: boolean, remove = false): ChangeOrderLine => ({
  id: l.id,
  name: l.name.trim(),
  quantity: String(l.quantity).trim(),
  unitPriceCents: remove ? -Math.abs(l.unitPriceCents) : l.unitPriceCents,
  taxable: true,
  ...(l.optional ? { isOptional: true, selected: !!l.selected } : {}),
  ...(costsVisible && l.unitCostCents !== undefined ? { unitCostCents: l.unitCostCents } : {}),
  // #5318: what the job needs more of, or less
  ...(l.catalogItemId ? { item: { id: l.catalogItemId, unit: l.unit, ...(remove ? { out: true as const } : {}) } } : {}),
});

/** the sheet may add: at least one line, each with a name and a quantity above zero */
export function sheetReady(lines: readonly CustomLine[]): boolean {
  if (!lines.length) return false;
  return lines.every((l) => l.name.trim().length > 0 && /^\d*\.?\d+$/.test(String(l.quantity).trim()) && Number(l.quantity) > 0);
}

/**
 * How much a change order may take off the job (#3854, spec 82 §14.3 Ф1–Ф3, Ф7): the job's sum down to what is billed — the
 * engine's floor (changeOrderFloorCents: every sent contract invoice but the final + what is paid on the final), as the
 * store's approval and the server's change_order_approve count it. Never below 0: all billed — nothing to take off (the rest is
 * a credit note, #3867). #5074: the job's earlier credit notes lower the floor and a payment on
 * its way holds the final, as the approval counts them (priorCreditCents, pendingCents).
 */
export function removeLimitCents(d: Pick<DB, "jobs" | "invoices"> & Pick<Partial<DB>, "creditNotes" | "pendingPayments">, jobId: ID): number {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job) return 0;
  const invoices = contractInvoices(d, jobId).map((i) => ({
    ...i,
    kind: i.kind ?? "final",
    pendingCents: sumCents((d.pendingPayments ?? []).filter((p) => p.invoiceId === i.id).map((p) => p.amountCents)),
  }));
  return Math.max(0, job.amountCents - changeOrderFloorCents(invoices) + jobCreditCents(d, jobId));
}

/** a minus larger than the whole job is refused (the server's below_billed). #5146: a technician's phone does not know the job's sum
 *  (`amountHidden`: only what is left to take) — the server judges */
export const overWholeJob = (job: Pick<Job, "amountCents" | "amountHidden"> | undefined, amountCents: number): boolean =>
  amountCents < 0 && !job?.amountHidden && -amountCents > (job?.amountCents ?? 0);

/** the sheet's minus goes past the limit: the change order's sum (with its tax) below −limit */
export const overRemoveLimit = (amountCents: number, limitCents: number): boolean => amountCents < 0 && -amountCents > limitCents;

/** «Добавить · +$450.00» for who sees the sums, «Добавить» for the tech (spec 82 §7: the tech does not see the sums) */
export function addLabel(word: string, cents: number, showMoney: boolean, money: (c: number) => string): string {
  // no sum to tell yet (no line) — the word alone, never «+$0.00»
  if (!showMoney || cents === 0) return word;
  return `${word} · ${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;
}

/** the job's change orders as the job shows them: by their number (a draft not yet numbered — last, by its id) */
export function changeOrdersOf(d: Pick<DB, "changeOrders">, jobId: ID): ChangeOrder[] {
  return (d.changeOrders ?? []).filter((c) => c.jobId === jobId).sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.id.localeCompare(b.id));
}

/** «Смета + доп. работы» instead of «Смета» (spec 82 §7): once at least one change order of the job is approved */
export const hasApprovedChangeOrder = (d: Pick<DB, "changeOrders">, jobId: ID): boolean => (d.changeOrders ?? []).some((c) => c.jobId === jobId && c.status === "approved");

/** the status of a change order — icon and word (rule 2); its own words: «Доп. работы» is plural («Одобрены», design review) */
export const CHANGE_ORDER_VIEW: Record<ChangeOrderStatus, { s: StatusName; l: DictKey; d?: true }> = {
  draft: { s: "neutral", l: "chg.st.draft", d: true },
  sent: { s: "info", l: "chg.st.sent" },
  approved: { s: "ok", l: "chg.st.approved" },
  declined: { s: "bad", l: "chg.st.declined" },
};

/** #5332: an approved one says how — with the client's signature «Подписано», by their word «Согласовано устно»; how is not
 *  known — the status's own «Одобрено» */
export function changeOrderView(co: Pick<ChangeOrder, "status" | "approvalMethod" | "signed" | "signedVia">): { s: StatusName; l: DictKey; d?: true } {
  const v = CHANGE_ORDER_VIEW[co.status];
  if (co.status !== "approved") return v;
  if (coSignedVia(co)) return { ...v, l: "c5332.co.signed" };
  return co.approvalMethod === "manual" ? { ...v, l: "c5332.co.verbal" } : v;
}

export type CardStep = "sign" | "agree" | "pdf" | "send" | "link" | "decline" | "revoke" | "delete";

/** #3744, #5146: the sum the client reads over the signature; null — it is not known here (a reload while the sheet is open: signed by the
 *  link, declined, the job closed) — then there is no sheet to sign, never «+$0.00» */
export const signCents = (co: Pick<ChangeOrder, "amountCents" | "amountHidden">): number | null => (co.amountHidden ? null : co.amountCents);

/**
 * The card's steps by the status and by who holds the phone (#3131 В3б-1; crm review, code review К1): `main` — the one step under
 * the header, `more` — «⋯» in this order. Writing steps (sign, agree, decline, delete) only for who may write this job's change
 * orders (`canWrite` = canWriteChangeOrder: the server's own rule — an offline «yes» must not grow the job's sum and bounce);
 * the one exception: the client's signature after a spoken «yes» — the server takes it on a closed job too (signature_added).
 * «Клиент согласился» — everyone who may write (spec 82 §2.2 п.8: the tech on their visit too); it is the office's main step on a
 * sent one (the client said «yes» by phone), the client's signature is the main step of those on site. «Отправить клиенту» (a
 * draft) and «Скопировать ссылку» (a sent one; not the tech — the page shows the sums) — whoever writes (the server's
 * change_order_can_write), with the client's page on /p/ (В3б-2b, #3768). «Отозвать ссылку» and «Клиент отказался» — the office only.
 */
export function cardSteps(a: {
  status: ChangeOrder["status"];
  approvalMethod?: ChangeOrder["approvalMethod"];
  /** #3828: the client's signature is on it already (coSignedVia) — no «sign» after the office's «yes» */
  signed?: boolean;
  role: Role;
  canWrite: boolean;
  showMoney: boolean;
  /** #5146: the sum did not come to this phone — nobody agrees to it or signs it here (#3744: the client sees what they sign) */
  sumUnknown?: boolean;
  /** #5146: not his to delete — a technician's phone, a draft the office made or saved after him (the server refuses it) */
  notHis?: boolean;
}): { main: CardStep | null; /** #5522: in one row with the main one — the client's «no» beside his «yes» */ second?: CardStep; more: CardStep[] } {
  const office = a.role === "director" || a.role === "dispatcher";
  const open = a.status === "draft" || a.status === "sent";
  const known = !a.sumUnknown;
  const signLater = known && a.status === "approved" && a.approvalMethod === "manual" && !a.signed;
  const main: CardStep | null =
    open && a.canWrite && known
      ? a.status === "sent" && office
        ? "agree"
        : "sign"
      : signLater && !a.showMoney
        ? "sign"
        : a.status === "approved" && a.showMoney
          ? "pdf"
          : null;
  const more: CardStep[] = [];
  if (a.showMoney && main !== "pdf") more.push("pdf");
  if (a.canWrite && a.status === "draft") more.push("send");
  // the link shows the sums: not for who sees none (the tech, spec 82 §7; the lead's word on #3793 M6)
  if (a.canWrite && a.showMoney && a.status === "sent") more.push("link");
  if (open && a.canWrite && known && main !== "agree") more.push("agree");
  if (main !== "sign" && ((open && a.canWrite && known) || signLater)) more.push("sign");
  if (office && a.canWrite && a.status === "sent") more.push(...(main === "agree" ? [] : ["decline" as const]), "revoke");
  if (a.canWrite && a.status === "draft" && !a.notHis) more.push("delete");
  return { main, ...(main === "agree" ? { second: "decline" as const } : {}), more };
}

/**
 * The job's contract invoices as the change-order money rule sees them (spec 82 §14.3 Ф4, #3865): a payment on its way
 * (the cloud's pendingPayments: ACH, a card) and overdue (its due date before the company's day, not paid in full) — the
 * server's own test in change_order_approve_as. `today` — the company's day (YYYY-MM-DD).
 */
export function coBillInvoices(d: Pick<DB, "invoices"> & { pendingPayments?: DB["pendingPayments"] }, jobId: ID, today: string = companyToday()): (JobInvoiceLike & { id: ID })[] {
  return contractInvoices(d, jobId).map((i) => ({
    ...i,
    kind: i.kind ?? "final",
    // (#5146: the sums did not come — paid in part, or money on its way, by the server's word)
    processing: (d.pendingPayments ?? []).some((p) => p.invoiceId === i.id) || (!!i.amountHidden && (i.payState === "partial" || !!i.onItsWay)),
    overdue: !!i.dueDate && i.dueDate < today && i.paidCents < i.totalCents,
  }));
}

/**
 * «Новый счёт $X уйдёт клиенту» (spec 82 §14.3 Ф4, Ф5, #3866; rule 5 — no countdown, the sheet says it before the tap): the
 * cents of the new invoice an approval of `amountCents` makes now, or null when it makes none (the final grows, or no final).
 * #5074: the store's own rule (approveChangeOrderCredit): after a credit note a plus still makes its invoice.
 */
export function newInvoiceCents(d: Pick<DB, "jobs" | "invoices"> & Pick<Partial<DB>, "creditNotes" | "pendingPayments">, jobId: ID, amountCents: number, today?: string): number | null {
  const job = d.jobs.find((j) => j.id === jobId);
  if (!job || amountCents <= 0) return null;
  const r = approveChangeOrderCredit(job.amountCents, coBillInvoices(d, jobId, today), amountCents, jobCreditCents(d, jobId));
  return r.ok && r.bill.kind === "new" ? r.bill.totalCents : null;
}
