/**
 * Documents for the client as printable HTML (→ PDF via saveEstimatePdf): the invoice, the receipt, the change order and the
 * credit note — each on the one v7 page of `docSheet.ts` (`sheetPage`, DS §19.2б; the old `docPage` / `docCss` left with #4914).
 *
 * Rule 7 (founder 05.11.2026): what goes to a client is in the CLIENT's language. These functions take the
 * client's language (`lang`), never the app's translator — passing `t` is a type error (test/estimatePdf.test.ts).
 * Money in $, dates US numeric (11/05/2026) in every language. Colours and sizes only from the `print` tokens.
 */
import { joinAddress } from "@/features/addressLine";
import { dueUnknown } from "@/features/invoiceStatus";
import { findJob } from "@/data/jobs";
import type { DueNotSure } from "@/features/payments/creditNote";
import { coNameOf, coClientLines, coSignedVia, coTextOf, coUnitOf } from "@/data/changeOrders";
import { lineTitleInline } from "./estimate/lineCard";
import { billedAgainCents, contractInvoices, creditText, finalLess, isContractKind, jobCreditCents, backRows, noteBack } from "@/features/contractKind";
import { changeOrderJobTotal, creditThen, creditThenKey, payRows, payWayText, showsPay, type JobTotalView } from "@/features/changeOrder/jobTotal";
import { contractParts, hasChangeOrderParts, invoiceChanges, showsContractParts } from "@/features/changeOrder/contractParts";
import { contractStatement, dec, fmtUsd, invoiceOwes, roundCents, sumCents, type LineGroup } from "@octo/estimating-engine";
import { print as P, type PrintStyleName } from "@octo/design-tokens";
import type { ChangeOrderPortalData, ChangeOrderSignedCopy } from "@/cloud/changeOrderPortal";
import type { PortalData } from "@/cloud/portal";
import type { ChangeOrder, CreditNote, DB, Invoice, Payment, SignedHead } from "@/data/types";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import { allModules } from "@/modules/registry";
import { pagesHtml } from "@/features/docPages";
import { dueDayKey, getZone, zonedFormat } from "@/features/zone";
import { paymentWayName } from "@/features/payments/payWays";
import { invoiceMoneyLocal, paymentsOf, type InvoiceMoney } from "@/features/invoiceMoney";
import { dueByRefund, leftRows, reducedInvoice, refundRows, refundSays, refundWord, shareOf, type Reduced } from "@/features/invoiceStory";
import { isOverdue } from "@/data/selectors";
import { payQrSvg } from "@/features/docQr";
import { signatureSvg } from "./signatureInk";
import { SIG_BOX, fitSignature } from "./signaturePath";
import { block, esc, facts, goLine, howToPay, keyBlock, mailLink, mapLink, parties, sheetPage, sheetTable, stateLine, sumsList, telLink, withBold, companyPhone, type SheetRow } from "@/features/docSheet";

/** What a document function needs to know: the client's language (and the pay link, the moment). Never a translator. */
export interface DocOpts {
  lang: DocLang;
  /** ignored since v7 (one look, DS §19.2б); kept for the callers and tests that still pass it — to drop with `print.styles` */
  style?: PrintStyleName;
  /** #4852: the client page where the invoice is paid (`clientLink(invoicePageToken(…))`) — «Pay online: …» and the QR; none — neither */
  payUrl?: string;
  /** #5161: an invoice the server has not answered (creditNote.ts dueNotSure) — the document says its amount due is not final */
  notSure?: boolean;
  /** the moment «overdue» is judged at (tests); default now */
  now?: number;
}

export { esc };
/** $ amounts, US format, the same for every client language, always with cents (#2672, #2888): the engine's `fmtUsd` */
export const docMoney = (cents: number) => fmtUsd(cents);
/**
 * 11/05/2026 — US numeric date, the same for every client language. A calendar day (YYYY-MM-DD) goes as it is;
 * a moment is shown on the company's day: its zone when given (E2b-2), else the app's company zone (zone.ts, П4b) —
 * never the device's.
 */
export const docDay = (iso: string, timeZone?: string) => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (day) return `${day[2]}/${day[3]}/${day[1]}`;
  return zoned({ month: "2-digit", day: "2-digit", year: "numeric" }, timeZone).format(new Date(iso));
};
/** 3:05 PM on the company's clock (E2b-2) */
export const docTime = (iso: string, timeZone?: string) => zoned({ hour: "numeric", minute: "2-digit" }, timeZone).format(new Date(iso));
/** a formatter in the given zone, else the company's (an unknown zone falls back to Los Angeles, zone.ts) */
const zoned = (o: Intl.DateTimeFormatOptions, timeZone?: string): Intl.DateTimeFormat => zonedFormat(timeZone || getZone(), o);

/** #4338: the pages the active modules add at the end of an invoice (the core knows no module: it asks each one) */
export function modulePages(db: DB, job: ReturnType<typeof findJob>, lang: DocLang, invoiceKind?: string): unknown[] {
  if (!job) return [];
  return allModules().flatMap((def) => def.docPages?.({ kind: "invoice", job, lang, ...(invoiceKind ? { invoiceKind } : {}) }, db, (db.moduleData as Record<string, unknown> | undefined)?.[def.key]) ?? []);
}

const kindKey = (i: Pick<Invoice, "kind">): DictKey => (i.kind === "deposit" ? "inv.kind.deposit" : i.kind === "progress" ? "inv.kind.progress" : "inv.kind.final");

/** the invoice's rows of work: its parts (the estimate and each change order), the contract line, the «less» lines — the same rows
 *  and sums as before v7 (#2061, #3852); none for an invoice of its own (then one row: its title and amount) */
function invoiceRows(db: DB, inv: Invoice, t: ReturnType<typeof tFor>): SheetRow[] {
  const money = docMoney;
  const job = findJob(db, inv.jobId);
  // #2061: the contract's own invoices — a final «less» lists only them (a standalone one is extra work, not a part paid
  // of this contract), as the server's app.job_contract_billed; a standalone / recurring invoice shows no «Договор» line,
  // and an older final with no kind lists its «less» lines as a final
  const jobInvoices = inv.jobId ? contractInvoices(db, inv.jobId) : [];
  const st = job ? contractStatement(job.amountCents, jobInvoices, jobCreditCents(db, job.id)) : null;
  // #3852 (spec 82 §14.4): the job's sum in its parts — the estimate and each approved change order — instead of one line
  const parts = job && showsContractParts(db, inv) ? contractParts(db, job.id) : [];
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const rows: SheetRow[] = [];
  const stage = inv.kind === "progress" || inv.kind === "deposit";
  // #5205: a stage is a share of the price it was sent at; a change order agreed later is not in it — then its parts are not shown either
  const later = (approvedAt?: string) => !!approvedAt && !!inv.sentAt && Date.parse(approvedAt) > Date.parse(inv.sentAt);
  // (nor is the invoice a change order made for itself a stage)
  const own = (db.changeOrders ?? []).some((c) => c.billedInvoiceId === inv.id);
  const all = stage && job && !job.moneyHidden && !own ? contractParts(db, job.id) : [];
  const after = all.flatMap((p) => (p.kind === "co" && later(p.approvedAt) ? [p.cents] : []));
  if (st && hasChangeOrderParts(parts) && !after.length) {
    for (const p of parts)
      rows.push(
        p.kind === "base"
          ? { cells: [esc(p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")), money(p.cents)] }
          : { cells: [esc(coLabel(p, t)), signed(p.cents)] },
      );
    rows.push({ kind: "tot", cells: [esc(`${t("inv.parts.total")}: ${job!.title}`), money(st.contract)] });
  } else if (job && st && isContractKind(inv.kind) && !stage) rows.push({ cells: [esc(`${t("inv.contract")}: ${job.title}`), money(st.contract)] });
  if (stage) {
    const name = inv.title || t(kindKey(inv));
    rows.push({ cells: [esc(all.length ? shareOf(name, inv.totalCents, sumCents([job!.amountCents, ...after.map((c) => -c)]), t, money) : name), money(inv.totalCents)] });
  }
  if (job) {
    // #5140: the invoices before it and the credit — without the credit's line the rows do not add up to the total (finalLess, the screen the
    // same). The word and the sign as everywhere (#5093)
    // #5161: with the parts above and rows that do not give this invoice (a change order's own invoice was voided) — the parts alone, as the
    // screen: never an arithmetic that comes to another sum
    const less = finalLess(db, inv, job);
    const { prior, creditCents: credit } = less.adds || !hasChangeOrderParts(parts) ? less : { ...less, prior: [], creditCents: 0 };
    for (const i of prior) rows.push({ kind: "out", cells: [esc(`${t("inv.less")} ${i.number ?? ""} ${i.title ?? ""}`.trim()), `−${money(i.totalCents)}`] });
    if (credit > 0) rows.push({ cells: [esc(t(less.word)), creditText(-credit, money)] });
  }
  if (!rows.length) rows.push({ cells: [esc(inv.title || t(kindKey(inv))), money(inv.totalCents)] });
  return rows;
}

/** «Change order #1 · CO-0001» */
const coLabel = (c: { seq?: number; number?: string }, t: ReturnType<typeof tFor>) => `${t("inv.parts.co", { n: c.seq ?? "" })}${c.number ? ` · ${c.number}` : ""}`;

/** #5205: the price before, each change by its day, the new price — and of it what this invoice is, when others came before it. The rows are
 *  read from top to bottom, with no «+» that takes the reduction back */
function reducedRows(
  x: { estimate?: string; title: string; priceCents: number; cos: readonly { seq?: number; number?: string; cents: number; approvedAt?: string }[]; prior: readonly { number?: string; title?: string; totalCents: number }[]; reduced: Reduced },
  t: ReturnType<typeof tFor>,
  timeZone?: string,
): SheetRow[] {
  const signed = (c: number) => (c < 0 ? `−${docMoney(-c)}` : `+${docMoney(c)}`);
  return [
    { cells: [esc(x.estimate ? t("inv.parts.estimate", { n: x.estimate }) : t("inv.parts.estimateNoNumber")), docMoney(sumCents([x.priceCents, ...x.cos.map((c) => -c.cents)]))] },
    ...x.cos.map((c): SheetRow => ({ cells: [esc([c.cents < 0 ? t("doc.priceReduction") : "", coLabel(c, t), c.approvedAt ? docDay(c.approvedAt, timeZone) : ""].filter(Boolean).join(" · ")), signed(c.cents)] })),
    { kind: "tot", cells: [esc(`${t("inv.parts.total")}: ${x.title}`), docMoney(x.priceCents)] },
    ...x.prior.map((i): SheetRow => ({ kind: "out", cells: [esc(`${t("inv.less")} ${i.number ?? ""} ${i.title ?? ""}`.trim()), `−${docMoney(i.totalCents)}`] })),
    ...(x.prior.length ? [{ kind: "tot" as const, cells: [esc(t("doc.newTotal")), docMoney(x.reduced.nowCents)] }] : []),
  ];
}
/** the same of this device's data: a final by `finalLess`, or the job's only invoice */
function officeReduced(db: DB, inv: Invoice, money: InvoiceMoney, t: ReturnType<typeof tFor>): { reduced: Reduced; rows: SheetRow[] } | null {
  const job = findJob(db, inv.jobId);
  const parts = job && !job.moneyHidden && isContractKind(inv.kind) ? contractParts(db, job.id) : [];
  if (!job || !hasChangeOrderParts(parts)) return null;
  const final = inv.kind === "final" || inv.kind === undefined;
  const less = finalLess(db, inv, job);
  if (final ? !less.adds || less.word !== "c5161.takenAfter" : contractInvoices(db, job.id).some((i) => i.id !== inv.id && i.status !== "void")) return null;
  const creditCents = final ? less.creditCents : billedAgainCents(job.amountCents, [inv], jobCreditCents(db, job.id));
  const reduced = sumCents([job.amountCents, creditCents, ...less.prior.map((i) => -i.totalCents)]) === inv.totalCents ? reducedInvoice({ ...inv, creditCents, money }) : null;
  const base = parts.find((p) => p.kind === "base");
  return reduced && { reduced, rows: reducedRows({ estimate: base?.kind === "base" ? base.estimateNumber : undefined, title: job.title, priceCents: job.amountCents, cos: parts.filter((p) => p.kind === "co"), prior: less.prior, reduced }, t) };
}

/** «Page {n} of {m}» around the two counters of the page margin (CSS `counter(page)`) */
export const docPageLabel = (t: ReturnType<typeof tFor>): [string, string, string] => {
  const [a, rest = ""] = t("doc.page", { n: "\u0001", m: "\u0002" }).split("\u0001");
  const [b, c = ""] = rest.split("\u0002");
  return [a ?? "", b ?? "", c];
};

/** the client and the place of the job — «Bill to» / «Received from» and «Job» (DS §19.2б п.2.3); phone, email, address are links */
/** `head` (#5384) — the document as it was signed: the name, the job's title and the place are of that day */
function partiesOf(db: DB, customerId: string | undefined, jobId: string | undefined, clientTitle: string, t: ReturnType<typeof tFor>, head?: SignedHead): string {
  const cust = db.customers.find((c) => c.id === customerId);
  const job = findJob(db, jobId);
  const prop = head?.property ?? db.properties.find((p) => p.id === job?.propertyId);
  const name = head?.clientName ?? cust?.name;
  const title = head ? head.title : job?.title;
  const contact = [telLink(cust?.phone), mailLink(cust?.email)].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const client = [name ? esc(name) : "", contact].filter(Boolean).join("<br>");
  const place = [job ? `${title ? esc(title) : ""}${job.number ? ` <span class="s">${esc(job.number)}</span>` : ""}` : "", mapLink([joinAddress(prop?.address, prop?.city)])].filter(Boolean).join("<br>");
  return parties([[clientTitle, client], ...(place ? ([[t("doc.job"), place]] as [string, string][]) : [])]);
}

type PaperPay = InvoiceMoney["payments"][number] & { id?: string; reference?: string };
type PaperMoney = Omit<InvoiceMoney, "payments"> & { payments: PaperPay[] };
/** this device's money of an invoice; the office's paper also has a check's number, the receipt marks its own row (by id) */
function moneyOf(db: DB, inv: Invoice): PaperMoney {
  const m = invoiceMoneyLocal(db, inv);
  const pays = paymentsOf(db, inv);
  return { ...m, payments: m.payments.map((p, i) => ({ ...p, id: pays[i]!.id, reference: pays[i]!.reference })) };
}
/**
 * The invoice's money, oldest first — the receipt marks its own row (`mark`). #5205: a payment is printed as it came, what was given back
 * — a row under it: the client's bank shows both. The rows add up to «Paid to date»: with what the invoice counts as paid beyond every record
 * (marked paid by hand, «Other payments»); a refund through a credit memo is not that. A credit is not money that came (#3867): it is said
 * once, in the sums (`creditRows`).
 */
function moneyTable(m: PaperMoney, paidCents: number, t: ReturnType<typeof tFor>, timeZone?: string, mark?: string): string {
  const day = (iso: string) => docDay(iso, timeZone);
  const other = sumCents([paidCents, -m.creditedCents, -m.refundedNoteCents, ...m.payments.map((p) => -p.amountCents)]);
  const rows: SheetRow[] = m.payments.flatMap((p): SheetRow[] => [
    {
      kind: p.id && p.id === mark ? "me" : undefined,
      cells: [
        day(p.at),
        `${esc(payHow(p, t))}${p.receiptNumber ? ` <span class="s">· ${esc(p.receiptNumber)}</span>` : ""}${p.id && p.id === mark ? `<span class="tag">${esc(t("doc.thisReceipt"))}</span>` : ""}`,
        docMoney(sumCents([p.amountCents, p.refundedCents])),
      ],
    },
    // each refund by its day and its way: the client looks for it in the bank
    ...refundRows(p).map((r): SheetRow => ({ kind: "out", cells: [r.at ? day(r.at) : "", esc(refundWord(r, t)), `−${docMoney(r.cents)}`] })),
  ]);
  if (other > 0) rows.push({ cells: ["", esc(t("doc.otherPayments")), docMoney(other)] });
  if (!rows.length) return "";
  return sheetTable({ cols: ["dt", "", "a"], head: [t("doc.date"), t("doc.method"), t("doc.amount")], rows, num: 1 });
}

/** #5190, #5205: each credit once, with its day and where it comes from — «Credit applied 12/07/2026 (Change order #2, Gate repair)»; what is
 *  not known — without */
function creditRows(m: PaperMoney, t: ReturnType<typeof tFor>, timeZone?: string): { label: string; cents: number }[] {
  const rows = m.credits.map((c) => {
    const from = [c.coSeq ? t("inv.parts.co", { n: c.coSeq }) : "", c.jobTitle ?? ""].filter(Boolean).join(", ");
    return { label: `${t("doc.credited")} ${docDay(c.at, timeZone)}${from ? ` (${from})` : ""}`, cents: c.amountCents };
  });
  const undated = m.creditedCents - sumCents(m.credits.map((c) => c.amountCents));
  return undated > 0 ? [...rows, { label: t("doc.credited"), cents: undated }] : rows;
}

/** «Check · 1234», «Card · Demo · no charge»: how a payment came. A demo card one is always marked so (nothing else on the paper
 *  says it is a demo), in words for the client, not the office's «test mode» (#885) */
const payHow = (p: Pick<Payment, "method" | "methodLabel" | "reference"> & { demo?: boolean }, t: ReturnType<typeof tFor>) => {
  const ref = p.demo || p.reference === "stripe-simulated" ? t("portal.demoPay") : p.reference;
  return `${paymentWayName(p, t)}${ref ? ` · ${ref}` : ""}`;
};

/** what an invoice's paper prints — of this device's data (`invoiceHtml`) or of the client's page (`clientInvoiceHtml`, #5205): one paper */
interface InvoicePaper {
  number?: string;
  /** the day in the header, in words */
  dateLine: string;
  totalCents: number;
  paidCents: number;
  dueDate: string;
  overdue: boolean;
  closedAt?: string;
  money: PaperMoney;
  /** #5205: the price went down after it was closed — `rows` come to the new price themselves */
  reduced?: Reduced | null;
  /** the rows of work, without the total; `changed` — «Changed: +$X», safe html */
  rows: SheetRow[];
  changed: string;
  /** «Bill to» and «Job», safe html */
  who: string;
  payTo: { zelle?: string; check?: string };
  notSure?: boolean;
  payUrl?: string;
  /** the active modules' pages, safe html */
  end: string;
}

/** #4852 PR2 (DS §19.2б): the invoice, v7 — the key block «Amount due» (or «paid in full»), the client and the job, the work,
 *  the payments, how to pay (the QR of the pay link, Zelle, check), the modules' pages at the end. Every sum as before v7. */
export function invoiceHtml(db: DB, inv: Invoice, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const day = docDay;
  const job = findJob(db, inv.jobId);
  const money = moneyOf(db, inv);
  // #3852 Ф3: «Изменён: +$X (Доп. работы №N)» when a change order changed the invoice after it was sent
  const signed = (c: number) => (c < 0 ? `−${docMoney(-c)}` : `+${docMoney(c)}`);
  const changes = invoiceChanges(db, inv);
  const cut = officeReduced(db, inv, money, t);
  return invoicePaper(
    {
      number: inv.number,
      dateLine: t("doc.issued", { date: day(inv.sentAt ?? inv.dueDate) }),
      totalCents: inv.totalCents,
      paidCents: inv.paidCents,
      dueDate: inv.dueDate,
      overdue: isOverdue(inv.dueDate, opts.now),
      // the last of the money and the credits — unless a part that closed it is not seen here (#5190)
      closedAt: money.closedAt,
      money,
      reduced: cut?.reduced,
      rows: cut?.rows ?? invoiceRows(db, inv, t),
      changed: changes.length ? `<p class="changed">${changes.map((c) => esc(t("inv.parts.changed", { amount: signed(c.cents), n: c.seq ?? "" }))).join("<br>")}</p>` : "",
      who: partiesOf(db, inv.customerId, inv.jobId, t("doc.billTo"), t),
      payTo: { zelle: db.company?.payment?.zelle, check: db.company?.payment?.checkPayableTo },
      notSure: opts.notSure,
      payUrl: opts.payUrl,
      end: pagesHtml(modulePages(db, job, opts.lang, inv.kind)),
    },
    company,
    opts,
  );
}

/**
 * #5205: the rows of work on the client's page, as the office's `invoiceRows`: the job's sum — with change orders in its parts — less the
 * contract's invoices before this one, plus what the credits billed again. An invoice a change order made for itself may be sent after the
 * final and is in the job's sum too: it is tried second. The rows are printed only when they give this very invoice; else its title alone.
 */
type PortalInvoice = PortalData["invoices"][number];
/** the invoice a change order made for itself: issued by its very approval — the server writes both at one moment */
const ownOfChange = (p: PortalData, i: PortalInvoice) =>
  i.kind === "progress" && !!i.money?.sentAt && (p.contract?.changeOrders ?? []).some((c) => c.cents > 0 && !!c.approvedAt && Date.parse(c.approvedAt) === Date.parse(i.money!.sentAt!));
/** `sure` — no other set of invoices gives it too: a credit fills any gap up to its sum, so the wrong set would give another «new price» */
function clientFit(p: PortalData, inv: PortalInvoice): { prior: PortalInvoice[]; credit: number; sure: boolean } | null {
  const total = p.jobTotalCents;
  if (!isContractKind(inv.kind) || total === undefined || !inv.money?.sentAt) return null;
  const sent = Date.parse(inv.money.sentAt);
  const others = p.invoices.filter((i) => i.id !== inv.id && isContractKind(i.kind) && !!i.money?.sentAt);
  const gives = (prior: PortalInvoice[]) => {
    const credit = billedAgainCents(total, [...prior, inv], p.contract?.creditCents ?? 0);
    return sumCents([total, credit, ...prior.map((i) => -i.totalCents)]) === inv.totalCents ? { prior, credit, sure: true } : null;
  };
  // a stage or a deposit — only as the job's one invoice
  if (inv.kind !== "final") return others.length ? null : gives([]);
  // as finalLess: the invoices before it and the ones change orders made for themselves, whenever sent
  const prior = others.filter((i) => Date.parse(i.money!.sentAt!) <= sent || ownOfChange(p, i));
  const later = p.contract?.changeOrders.length ? others.filter((i) => i.kind === "progress" && !prior.includes(i)) : [];
  const fit = gives(prior);
  const more = later.length ? gives([...prior, ...later]) : null;
  return fit ? { ...fit, sure: !more } : more;
}
/** every reduction made before this invoice came off the ones before it (as finalLess) */
const clientTakenOff = (p: PortalData, inv: PortalInvoice, prior: PortalInvoice[]) =>
  prior.length > 0 && (p.contract?.changeOrders ?? []).filter((c) => c.cents < 0).every((c) => !!c.approvedAt && Date.parse(c.approvedAt) < Date.parse(inv.money!.sentAt!));
/** #5205: the price went down after this invoice was closed — its page and its paper say the new price; none — as issued */
export function clientReduced(p: PortalData, inv: PortalInvoice): (Reduced & { prior: PortalInvoice[] }) | null {
  const fit = clientFit(p, inv);
  if (!fit?.sure || !p.contract || clientTakenOff(p, inv, fit.prior)) return null;
  const reduced = reducedInvoice({ ...inv, creditCents: fit.credit, money: inv.money! });
  return reduced && { ...reduced, prior: fit.prior };
}
function clientInvoiceRows(p: PortalData, inv: PortalInvoice, t: ReturnType<typeof tFor>): SheetRow[] {
  const name = inv.title || t(kindKey({ kind: inv.kind as Invoice["kind"] }));
  const alone = (label: string): SheetRow[] => [{ cells: [esc(label), docMoney(inv.totalCents)] }];
  const total = p.jobTotalCents;
  const cos = p.contract?.changeOrders ?? [];
  if (total === undefined || !inv.money?.sentAt) return alone(name);
  const sent = Date.parse(inv.money.sentAt);
  if ((inv.kind === "progress" || inv.kind === "deposit") && !ownOfChange(p, inv)) {
    const price = sumCents([total, ...cos.filter((c) => !!c.approvedAt && Date.parse(c.approvedAt) > sent).map((c) => -c.cents)]);
    return alone(shareOf(name, inv.totalCents, price, t, docMoney));
  }
  const fit = inv.kind === "final" ? clientFit(p, inv) : null;
  if (!fit || (!fit.prior.length && !cos.length)) return alone(name);
  const signed = (c: number) => (c < 0 ? `−${docMoney(-c)}` : `+${docMoney(c)}`);
  return [
    ...(cos.length
      ? [
          { cells: [esc(p.number ? t("inv.parts.estimate", { n: p.number }) : t("inv.parts.estimateNoNumber")), docMoney(sumCents([total, ...cos.map((c) => -c.cents)]))] },
          ...cos.map((c): SheetRow => ({ cells: [esc(coLabel(c, t)), signed(c.cents)] })),
          { kind: "tot" as const, cells: [esc(`${t("inv.parts.total")}: ${p.title}`), docMoney(total)] },
        ]
      : [{ cells: [esc(`${t("inv.contract")}: ${p.title}`), docMoney(total)] }]),
    ...fit.prior.map((i): SheetRow => ({ kind: "out", cells: [esc(`${t("inv.less")} ${i.number ?? ""} ${i.title ?? ""}`.trim()), `−${docMoney(i.totalCents)}`] })),
    ...(fit.credit > 0 ? [{ cells: [esc(t(clientTakenOff(p, inv, fit.prior) ? "c5161.takenOff" : "c5161.takenAfter")), creditText(-fit.credit, docMoney)] }] : []),
  ];
}

/**
 * #5205: the same paper on the client's page (/p/), of what the server gives it (app.client_invoice_money) — in the client's language, the
 * days on the company's clock. None — the invoice is not there, or its money did not come (an older server, not signed): no button then.
 * Not here, unlike the office's: a check's number, «Changed: +$X», the modules' pages (the page has not got them).
 */
export function clientInvoiceHtml(p: PortalData, invoiceId: string, opts: { lang: DocLang; payUrl?: string }): string | null {
  const inv = p.invoices.find((i) => i.id === invoiceId);
  const m = inv?.money;
  if (!inv || !m) return null;
  const t = tFor(opts.lang);
  const tz = p.company.timezone;
  const due = inv.dueDate ?? m.sentAt ?? "";
  const cut = clientReduced(p, inv);
  const rows = cut
    ? reducedRows({ estimate: p.number, title: p.title ?? "", priceCents: p.jobTotalCents!, cos: p.contract!.changeOrders, prior: cut.prior, reduced: cut }, t, tz)
    : clientInvoiceRows(p, inv, t);
  const contact = [telLink(p.customer.phone), mailLink(p.customer.email)].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const place = [p.title ? esc(p.title) : "", mapLink([p.property.address, p.property.city])].filter(Boolean).join("<br>");
  return invoicePaper(
    {
      number: inv.number,
      dateLine: m.sentAt || due ? t("doc.issued", { date: docDay(m.sentAt ?? due, tz) }) : "",
      totalCents: inv.totalCents,
      paidCents: inv.paidCents,
      dueDate: due,
      overdue: !!due && !!p.companyToday && dueDayKey(due, tz) < p.companyToday,
      closedAt: m.closedAt,
      money: m,
      reduced: cut,
      rows,
      changed: "",
      who: parties([[t("doc.billTo"), [p.customer.name ? esc(p.customer.name) : "", contact].filter(Boolean).join("<br>")], ...(place ? ([[t("doc.job"), place]] as [string, string][]) : [])]),
      payTo: p.payTo ?? {},
      payUrl: opts.payUrl,
      end: "",
    },
    p.company,
    { ...opts, timeZone: tz },
  );
}

/** the invoice's total and what lowered it that is not money; nothing lowered it — no rows (the total is in the table above) */
const lessRows = (totalCents: number, less: { label: string; cents: number }[], t: ReturnType<typeof tFor>) =>
  less.length ? [{ label: t("doc.invoiceTotal"), value: docMoney(totalCents) }, ...less.map((l) => ({ label: l.label, value: `−${docMoney(l.cents)}` }))] : [];

function invoicePaper(x: InvoicePaper, company: PortalData["company"], opts: DocOpts & { timeZone?: string }): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const day = (iso: string) => docDay(iso, opts.timeZone);
  const owes = invoiceOwes(x);
  const paidUp = x.paidCents >= x.totalCents;
  // #3867, #5205: a credit memo closes an invoice but is not money: «paid» — what came and was not given back; the rest are their own facts
  const { creditedCents: credited, refundedNoteCents: byNote } = x.money;
  const paidMoney = sumCents([x.paidCents, -credited, -byNote]);
  // said once, in the sums; the new price has the reduction in its own rows above
  const less = [...(byNote > 0 && !x.reduced ? [{ label: t("doc.priceReduction"), cents: byNote }] : []), ...creditRows(x.money, t, opts.timeZone)];
  const left = x.reduced ? leftRows(x.money.creditLeft, t) : [];
  const said = refundSays(x.money, t, money, day).map((w) => `<div class="due">${esc(w)}</div>`).join("");
  // why nothing is due, by what closed it: money, all of the money given back, or there was nothing to pay
  const closed =
    paidMoney > 0 ? (x.closedAt ? t("doc.paidInFullOn", { date: day(x.closedAt) }) : t("inv.paidInFull"))
    : credited > 0 ? t("doc.noBalance") // which credit, from where and when — said once, in the sums
    : byNote > 0 ? t("doc.closedRefunded")
    : t("doc.noBalance");
  const key = paidUp
    ? keyBlock({
        // nobody paid it: a credit took it whole — «Amount due $0.00», never «Amount paid $0.00»
        label: paidMoney > 0 ? t("doc.amountPaid") : t("doc.amountDue"),
        fig: money(paidMoney > 0 ? paidMoney : owes),
        lines:
          stateLine("ok", closed) +
          said +
          facts([...left.map((l): [string, string] => [l.label, money(l.cents)]), ...(paidMoney > 0 ? ([[t("doc.balanceDue"), money(owes)]] as [string, string][]) : [])]),
      })
    : keyBlock({
        label: t("doc.amountDue"),
        fig: money(owes),
        lines:
          // #5205: he paid and was given it back — no «overdue» and no day: the refund itself is why it is open
          said +
          (!x.dueDate || dueByRefund(x.money, owes) ? "" : x.overdue ? stateLine("bad", t("doc.overdueSince", { date: day(x.dueDate) })) : `<div class="due">${withBold((date) => t("doc.dueBy", { date }), day(x.dueDate))}</div>`) +
          (x.notSure ? `<div class="s">${esc(t("c5161.next.doc"))}</div>` : "") +
          goLine(t("doc.payOnline"), x.payUrl),
      });
  const rows = x.reduced ? x.rows : [...x.rows, { kind: "tot" as const, cells: [esc(t("doc.invoiceTotal")), money(x.totalCents)] }];
  const work = block(t("doc.work"), x.changed + sheetTable({ cols: ["", "a"], head: [t("doc.item"), t("doc.amount")], rows, num: 1 }), "flow");
  const payments =
    x.money.payments.length || paidMoney > 0 || credited > 0 || byNote > 0
      ? block(
          t("doc.payments"),
          moneyTable(x.money, x.paidCents, t, opts.timeZone) +
            sumsList([
              // what lowered it goes first, from the invoice's total: total − reduction − credit − paid = due, read from top to bottom
              ...(x.reduced ? [{ label: t("inv.parts.total"), value: money(x.reduced.nowCents) }] : lessRows(x.totalCents, less, t)),
              ...(paidMoney > 0 || !less.length ? [{ label: t("doc.paidToDate"), value: money(paidMoney) }] : []),
              // paid − the new price: given back on the job's other invoices, and what is still the client's
              ...(x.reduced?.elsewhereCents ? [{ label: t("doc.refundedElsewhere"), value: money(x.reduced.elsewhereCents) }] : []),
              ...left.map((l) => ({ label: l.label, value: money(l.cents) })),
              { label: t("doc.balanceDue"), value: money(owes), grand: true },
            ]),
        )
      : "";
  const ways: [string, string][] = [
    ...(x.payTo.zelle ? ([["Zelle", x.payTo.zelle.includes("@") ? mailLink(x.payTo.zelle) : telLink(x.payTo.zelle) || esc(x.payTo.zelle)]] as [string, string][]) : []),
    ...(x.payTo.check ? ([[t("doc.check"), esc(t("doc.checkTo", { name: x.payTo.check }))]] as [string, string][]) : []),
  ];
  const ask = [telLink(companyPhone(company)), mailLink(company.email)].filter(Boolean).join(" · ");
  // v7 paid invoice: the thanks and whom to ask in place of «How to pay»; an open invoice keeps its page for paying (one A4 sheet)
  const notes = paidUp ? block(t("doc.notes"), `<div class="txt">${esc(t("doc.invThanks"))}${ask ? `\n${esc(t("doc.questions"))} ${ask}` : ""}</div>`) : "";
  const how = paidUp ? "" : howToPay({ title: t("doc.howToPay"), qr: payQrSvg(x.payUrl), payUrl: x.payUrl, qrTitle: t("doc.qrTitle"), qrHint: t("doc.qrHint"), ways });
  return sheetPage({
    lang: opts.lang,
    kind: t("inv.title"),
    number: x.number,
    dateLine: x.dateLine,
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, x.who, work, payments, how, notes, x.end],
  });
}

/** what a change order's paper prints — of this device's data (`changeOrderHtml`) or of the client's page (`signedChangeOrderHtml`) */
interface ChangeOrderPaper {
  /** not known — the paper says «Change order» without a number, never a guess */
  seq?: number;
  number?: string;
  status: ChangeOrder["status"];
  /** when the client said yes or no, in words */
  dateLine: string;
  reason?: string;
  lines: readonly { name: string; description?: string; quantity: string; unit?: string; unitPriceCents: number; rest?: LineGroup }[];
  amountCents: number;
  taxCents: number;
  estimateNumber?: string;
  /** approved: how, in words */
  how: string;
  /** «Bill to» and «Job», safe html */
  who: string;
  jobTotal: JobTotalView | null;
  /** #5330: the signed copy's end — the consent and the signature, safe html — and the day its payments are of */
  end?: string;
  payAsOf?: string;
}

/**
 * #3131 В3б (spec 82 §7, spec 75 §5): «Доп. работы №N к смете EST-…» — the client's copy, in THEIR language (rule 7): the
 * lines (only the ones the client sees and, for an optional one, only when chosen), the tax and the total, how the client
 * agreed («Согласовано устно: имя · дата» / the signature on site / by the link). The signed estimate is never changed: this is
 * a document of its own, the second part of one contract.
 */
export function changeOrderHtml(db: DB, co: ChangeOrder, company: PortalData["company"], opts: DocOpts): string {
  // #5384: signed by the client — the head, the place, the names and the language of that day, as on the client's own copy
  const head = co.status === "approved" ? co.signedHead : undefined;
  const lang = head?.lang ?? opts.lang;
  const t = tFor(lang);
  const job = findJob(db, co.jobId);
  const cust = db.customers.find((c) => c.id === job?.customerId);
  const est = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  return changeOrderPaper(
    {
      ...co,
      seq: co.seq ?? 1,
      dateLine:
        co.status === "approved" && co.approvedAt
          ? // #5332: approvedAt of «by word, signed later» is the spoken yes's day (the phone has no signature date) — «Agreed»
            t(co.approvalMethod !== "manual" && coSignedVia(co) ? "chg.p.signedOn" : "doc.co.approvedOn", { date: docDay(co.approvedAt, head?.company.timezone) })
          : co.status === "declined" && co.declinedAt
            ? t("doc.co.declinedOn", { date: docDay(co.declinedAt) })
            : "",
      lines: coClientLines(co, t),
      estimateNumber: est?.number,
      how: coSignedVia(co) === "on_site" ? t("chg.how.signed") : coSignedVia(co) === "portal" ? t("chg.how.portal") : t("chg.how.verbal", { name: cust?.name ?? "" }),
      who: partiesOf(db, job?.customerId, job?.id, t("doc.billTo"), t, head),
      jobTotal: changeOrderJobTotal(db, co, t),
    },
    head ? { ...head.company, logo: company.logo } : company,
    { ...opts, lang },
  );
}

/**
 * #5330: «Download the signed PDF» on the client's page of a change order — the same paper as the office's, of what the server gives
 * the page, with the client's own signature: the drawing, the name, the day and the time on the company's clock, the consent. Nothing
 * is said that is not known: the words of the consent only when the server kept them; no company signature (nobody drew one). The
 * payments are today's, not the day of the signature — the line under them says of which day.
 */
export function signedChangeOrderHtml(d: ChangeOrderPortalData, copy: ChangeOrderSignedCopy, jobTotal: JobTotalView | null, opts: DocOpts): string {
  const t = tFor(opts.lang);
  const tz = copy.company.timezone;
  const day = docDay(copy.signedAt, tz);
  const place = [d.jobTitle ? esc(d.jobTitle) : "", mapLink([joinAddress(copy.property.address, copy.property.city)])].filter(Boolean).join("<br>");
  const drawn = signatureSvg(fitSignature(copy.signature), P.ink, SIG_BOX, { w: 200, h: 80 });
  // where it was signed — only when the approval itself was that signature (a signature added after a «yes» by word: not told)
  const how = `${t("est.pdf.eSignature")}${d.approvalMethod === "on_site" ? ` · ${t("est.pdf.onSite")}` : ""}`;
  const consent = copy.consentText ?? (copy.consent ? t("doc.co.consentGiven") : "");
  // one signer: how stands under the drawing, the hour under the day — a record of one row would only repeat the name and send the signature to a page alone
  const under = [t("doc.clientSig", { name: copy.signerName }), how].map(esc).join("<br>");
  const end = `<div class="end">${block(
    t("doc.approval"),
    `<p>${esc(t("chg.signConsent"))}</p>${consent ? `<div class="txt">${esc(consent)}</div>` : ""}<div class="sigs"><div class="sig"><div class="ln">${drawn}</div><div class="ln">${esc(day)}</div><div class="s">${under}</div><div class="s nw">${esc(`${t("portal.date")} · ${docTime(copy.signedAt, tz)}`)}</div></div></div>`,
  )}</div>`;
  return changeOrderPaper(
    {
      seq: d.seq ?? d.jobTotal?.thisSeq,
      number: d.number,
      status: "approved",
      // one day on the paper — the signature's: the «yes» by word days before is not what this copy proves
      dateLine: t("chg.p.signedOn", { date: day }),
      reason: d.reason,
      lines: d.lines,
      amountCents: d.amountCents,
      taxCents: d.taxCents,
      estimateNumber: d.estimateNumber,
      // the day is in the header and by the drawing — not here too (DS §19.2б)
      how: t("doc.co.signedBy", { name: copy.signerName }),
      who: parties([[t("doc.billTo"), esc(copy.signerName)], ...(place ? ([[t("doc.job"), place]] as [string, string][]) : [])]),
      jobTotal,
      end,
      payAsOf: d.jobTotal?.companyToday,
    },
    copy.company,
    opts,
  );
}

function changeOrderPaper(co: ChangeOrderPaper, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : money(c));
  // #3820: what the client's page (/p/) prints, cleaned as the server does it (#3810) — an old reason may carry what it refuses now
  const reason = co.reason ? coTextOf(co.reason).trim() : "";
  // #4852 PR5 (DS §19.2б): v7 — the key block «Extra work amount» with how the client agreed (a mark and a word), the client and
  // the job, the reason, the lines, the tax and the total. Sums as before.
  const state =
    co.status === "approved"
      ? stateLine("ok", co.how)
      : co.status === "declined"
        ? stateLine("bad", t("chg.how.declined"))
        : co.status === "sent"
          ? `<div class="due">${esc(t("chg.how.waiting"))}</div>`
          : "";
  const key = keyBlock({
    label: co.amountCents < 0 ? t("doc.co.reduction") : t("doc.co.amount"),
    fig: signed(co.amountCents),
    lines: state + (co.estimateNumber ? `<div class="s">${esc(t(co.status === "approved" ? "doc.co.ofEstimate" : "doc.co.forEstimate", { n: co.estimateNumber }))}</div>` : ""),
  });
  const rows: SheetRow[] = co.lines.map((l) => ({
    cells: [
      // the description is a part of what the client read and signed (#5330)
      esc(lineTitleInline(coNameOf(l.name))) + (l.description ? `<div class="s">${esc(coTextOf(l.description).trim()).replace(/\r\n?|\n/g, "<br>")}</div>` : ""),
      // #5571: the sum of what is kept from the client — no quantity and no unit price
      l.rest ? "" : esc([l.quantity.trim(), coUnitOf(l.unit)].filter(Boolean).join(" ")),
      l.rest ? "" : signed(l.unitPriceCents),
      signed(roundCents(dec(l.quantity.trim()).mul(l.unitPriceCents))),
    ],
  }));
  const totals = sumsList([
    ...(co.taxCents
      ? [
          { label: t("job5.lines.subtotal"), value: signed(sumCents([co.amountCents, -co.taxCents])) },
          { label: t("chg.tax"), value: signed(co.taxCents) },
        ]
      : []),
    { label: t("chg.total"), value: signed(co.amountCents), grand: true },
  ]);
  const work = block(t("doc.work"), sheetTable({ cols: ["", "q", "p", "a"], head: [t("doc.item"), t("chg.pdf.qty"), t("doc.unitPrice"), t("doc.amount")], rows, num: 3 }) + totals, "flow");
  return sheetPage({
    lang: opts.lang,
    kind: co.seq === undefined ? t("doc.co.extraWork") : t("chg.row", { n: co.seq }),
    number: co.number,
    // the header's date is when the client said yes or no (the key block says how, without repeating the date)
    dateLine: co.dateLine,
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, co.who, reason ? block(t("doc.co.reason"), `<p>${esc(reason).replace(/\r\n?|\n/g, "<br>")}</p>`) : "", work, jobTotalBlock(co.jobTotal, t, co.payAsOf), co.end ?? ""],
  });
}

/** #4918 (CA B&P §7159): «What the job total is made of» on the change order — the estimate, the approved change orders before
 *  this one, this one, the new job total; then what is paid and what is left to pay of it (the payment schedule's change). The
 *  word «договор» is not written (spec 82 §0а). Declined — none. Waiting — «if you approve». `asOf` — the day the payments are of. */
function jobTotalBlock(v: JobTotalView | null, t: ReturnType<typeof tFor>, asOf?: string): string {
  if (!v) return "";
  const money = docMoney;
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const rows = v.rows.map((r) => ({ label: r.label, value: r.kind === "co" || r.kind === "this" ? signed(r.cents) : money(r.cents), ...(r.kind === "total" ? { grand: true } : { nw: true }) }));
  const pay = v.pay
    ? (showsPay(v) ? `<div>${esc(t("doc.co.paid", { amount: money(v.pay.paidCents) }))}</div>` : "") +
      // #5093, #5161: what became of the credit, then what is left (waiting — «if you approve», as the total above it): the card's lines
      payRows(v, "client", money).map((x) => `<div${x.key === "credit" ? "" : ' class="b"'}>${esc(`${t(x.word)} ${x.text}`)}</div>`).join("") +
      (creditThen(v) ? `<div class="s">${esc(t(creditThenKey(v, "client")))}</div>` : "") +
      (asOf ? `<div class="s">${esc(t("doc.co.payAsOf", { date: docDay(asOf) }))}</div>` : "")
    : "";
  // how the difference is paid (the payment schedule's change, §7159); the document number never breaks at its hyphen
  const NUM = "\u0000";
  const how = v.way ? `<div class="s">${esc(payWayText(v.way, t, NUM)).replace(NUM, `<span class="nw">${esc(v.way.number ?? "")}</span>`)}</div>` : "";
  return block(t("inv.parts.title"), sumsList(rows, pay + how));
}

/** #4852 PR2 (DS §19.2б): the receipt, v7 — the key block «Payment received» with the balance left on the invoice, who paid and
 *  for which job, the invoice's payment history with this receipt's row marked, the thanks and the company's phone and email. */
export function receiptHtml(db: DB, p: Payment, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const day = docDay;
  const inv = db.invoices.find((i) => i.id === p.invoiceId);
  const balance = inv ? invoiceOwes(inv) : 0;
  const back = refundRows({ refundedCents: p.refundedCents ?? 0, refundOnWayCents: p.refundOnWayCents ?? 0, refunds: p.refunds ?? [], methodLabel: p.methodLabel })
    .map((r): [string, string] => [[refundWord(r, t), r.at ? day(r.at) : ""].filter(Boolean).join(" "), `−${money(r.cents)}`]);
  const key = keyBlock({
    label: t("doc.paymentReceived"),
    // #5205: what came that day, as the row of this receipt below; given back since — said under it
    fig: money(sumCents([p.amountCents, p.refundedCents ?? 0])),
    lines: stateLine("ok", t("doc.paidVia", { date: day(p.at), method: payHow(p, t) })) + (back.length ? facts(back) : ""),
    act: inv && !dueUnknown(inv)
      ? `<div class="s">${esc(t("doc.balanceRemaining"))}</div><div class="fig">${esc(money(balance))}</div>${inv.number ? `<div class="s">${esc(t("doc.onInvoice", { n: inv.number }))}</div>` : ""}`
      : "",
  });
  const m = inv ? moneyOf(db, inv) : null;
  const history = inv && m
    ? block(
        inv.number ? t("doc.history", { n: inv.number }) : t("doc.payments"),
        moneyTable(m, inv.paidCents, t, undefined, p.id) +
          sumsList([
            // #5146: the technician's phone knows what is left, not the invoice's total or what came in before
            ...(inv.amountHidden ? [] : [{ label: t("doc.invoiceTotal"), value: money(inv.totalCents) }]),
            ...(m.refundedNoteCents > 0 ? [{ label: t("doc.priceReduction"), value: `−${money(m.refundedNoteCents)}` }] : []),
            ...creditRows(m, t).map((c) => ({ label: c.label, value: `−${money(c.cents)}` })),
            ...(inv.amountHidden ? [] : [{ label: t("doc.paidToDate"), value: money(sumCents([inv.paidCents, -m.creditedCents, -m.refundedNoteCents])) }]),
            ...(dueUnknown(inv) ? [] : [{ label: t("doc.balanceRemaining"), value: money(balance), grand: true }]),
          ]),
      )
    : "";
  const ask = [telLink(companyPhone(company)), mailLink(company.email)].filter(Boolean).join(" · ");
  const note = block(t("doc.notes"), `<div class="txt">${esc(t("doc.rcptNote"))}${ask ? `\n${esc(t("doc.questions"))} ${ask}` : ""}</div>`);
  return sheetPage({
    lang: opts.lang,
    kind: t("rcpt.title"),
    number: p.receiptNumber,
    dateLine: t("doc.paidOn", { date: day(p.at) }),
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, partiesOf(db, p.customerId, inv?.jobId, t("doc.receivedFrom"), t), history, note],
  });
}

/** «How to pay» of the company in the client's language: Zelle and «checks payable to»; "" when neither is filled in
 *  (#2017: then the line is left out of the message — never «How to pay: —») */
export function paymentHow(db: Pick<DB, "company">, t: (k: DictKey, p?: Record<string, string | number>) => string): string {
  const p = db.company?.payment;
  return [p?.zelle ? `Zelle ${p.zelle}` : "", p?.checkPayableTo ? `${t("inv.checkTo")} ${p.checkPayableTo}` : ""].filter(Boolean).join(", ");
}

/** #2017: the client page where this invoice is seen and paid — the page of the job's signed estimate (/p/<token> lists its
 *  invoices); none for an invoice without an estimate (its own page is #2082) or when the office revoked the link */
export function invoicePageToken(db: Pick<DB, "jobs" | "estimates">, inv: Pick<Invoice, "jobId" | "customerId">): string | undefined {
  const job = inv.jobId ? db.jobs.find((j) => j.id === inv.jobId) : undefined;
  const e = job?.estimateId ? db.estimates.find((x) => x.id === job.estimateId) : undefined;
  // only the invoice's own client, only a signed estimate (its page shows the job's invoices), only a live link
  if (!e || e.customerId !== inv.customerId || (e.status !== "approved" && e.status !== "awaiting_countersign")) return undefined;
  return e.token && !e.linkRevokedAt ? e.token : undefined;
}

/** SMS / email text for an invoice — in the CLIENT's language (rule 7); `link` — the client page of the invoice (#2017). `notSure` — the server
 *  has not said yet what is due of it (creditNote.ts dueNotSure, #5161): no sum in the text; `credit` — a refund is known to come off it. */
export function invoiceMessage(db: DB, inv: Invoice, company: PortalData["company"], lang: DocLang, link?: string, notSure: DueNotSure = null): { text: string; subject: string } {
  const t = tFor(lang);
  if (notSure) {
    const text = t(notSure === "credit" ? "c5161.next.msg" : "c5161.next.msgPlain", { company: company.name, date: docDay(inv.dueDate) });
    return { text: link ? `${text} ${t("invMsg.payLink", { link })}` : text, subject: t("inv.title") };
  }
  const how = paymentHow(db, t);
  const balance = invoiceOwes(inv);
  const params = { company: company.name, number: inv.number ?? "", amount: docMoney(balance), date: docDay(inv.dueDate), how };
  const text = how ? t("inv.sendText", params) : t("invMsg.sendNoHow", params);
  return {
    text: link ? `${text} ${t("invMsg.payLink", { link })}` : text,
    subject: `${t("inv.title")} ${inv.number ?? ""}`.trim(),
  };
}

/** SMS / email text for a receipt — in the CLIENT's language (rule 7). */
export function receiptMessage(p: Payment, company: PortalData["company"], lang: DocLang): { text: string; subject: string } {
  const t = tFor(lang);
  return {
    // what came that day, as on the receipt itself (#5205)
    text: t("rcpt.sendText", { company: company.name, amount: docMoney(sumCents([p.amountCents, p.refundedCents ?? 0])), number: p.receiptNumber ?? "", date: docDay(p.at) }),
    subject: `${t("rcpt.title")} ${p.receiptNumber ?? ""}`.trim(),
  };
}

/**
 * «Credit memo CN-0001» — the client's document of a credit note (spec 82 §15.7, #3867), in the CLIENT's language (rule 7):
 * the change order it came from (−$X, its tax), then what became of it — refunded, credited to which invoices, «будет зачтено в
 * следующий счёт», or what is still owed to them. The word «договор» is never written (§0а).
 */
export function creditNoteHtml(db: DB, n: CreditNote, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const co = (db.changeOrders ?? []).find((c) => c.id === n.changeOrderId);
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  const inv = (id: string) => db.invoices.find((i) => i.id === id);
  const left = Math.max(0, n.amountCents - n.refundedCents - n.appliedCents);
  // #4852 PR5 (DS §19.2б): v7 — the key block «Credit amount» (the change order it came from, its tax), the client and the job,
  // what became of the credit: refunded, applied to which invoices, what is left and where it goes. Sums as before.
  const from = co ? [t("chg.row", { n: co.seq ?? 1 }), co.number].filter(Boolean).join(" · ") : "";
  const key = keyBlock({
    label: t("cn.doc.amount"),
    fig: `−${docMoney(n.amountCents)}`,
    lines:
      (from ? `<div class="s">${esc(t("doc.cn.fromCo", { co: from }))}</div>` : "") +
      (n.taxCents ? `<div class="s">${esc(t("doc.cn.inclTax", { amount: docMoney(n.taxCents) }))}</div>` : ""),
  });
  const use = block(
    t("doc.cn.use"),
    sumsList(
      [
        // the sum starts from the credit: credit − refunded − applied = remaining, read down the column
        { label: t("cn.doc.amount"), value: docMoney(n.amountCents) },
        // #5161: handed over and sent apart, when known
        ...backRows(noteBack(n), "client").map((x) => ({ label: t(x.word), value: docMoney(x.cents) })),
        ...apps.map((a) => ({ label: t("cn.doc.applied", { number: inv(a.invoiceId)?.number ?? "" }), value: docMoney(a.amountCents) })),
        // #5161: «to the next invoice» is not money to give back
        { label: t(n.autoCredit ? "c5161.doc.remaining" : "doc.cn.left"), value: docMoney(left), grand: true },
      ],
      left ? `<div class="txt">${esc(n.autoCredit ? t("cn.doc.next") : n.payBack ? t("c5161.doc.payBack") : t("cn.doc.owed"))}</div>` : "",
    ),
  );
  return sheetPage({
    lang: opts.lang,
    kind: t("cn.doc.title"),
    number: n.number,
    dateLine: t("doc.cn.issuedOn", { date: docDay(n.createdAt) }),
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, partiesOf(db, n.customerId, n.jobId, t("cn.doc.to"), t), use],
  });
}

/** SMS / email text of a credit memo — in the CLIENT's language (rule 7) */
export function creditNoteMessage(n: CreditNote, company: PortalData["company"], lang: DocLang): { text: string; subject: string } {
  const t = tFor(lang);
  const left = Math.max(0, n.amountCents - n.refundedCents - n.appliedCents);
  // #5161: each part its own sentence; nothing credited is not said; «to the next invoice» — said
  const parts = [
    t("cn.sendText", { company: company.name, number: n.number, amount: docMoney(n.amountCents) }),
    ...backRows(noteBack(n), "client").map((x) => `${t(x.word)} ${docMoney(x.cents)}.`),
    ...(n.appliedCents ? [`${t("c5161.msg.applied", { amount: docMoney(n.appliedCents) })}.`] : []),
    ...(left ? [`${t(n.autoCredit ? "c5161.msg.remaining" : "c5161.msg.left", { amount: docMoney(left) })}.`] : []),
    ...(left && n.autoCredit ? [`${t("cn.doc.next")}.`] : left && n.payBack ? [`${t("c5161.doc.payBack")}.`] : []),
  ];
  return {
    text: parts.join(" "),
    subject: `${t("cn.doc.title")} ${n.number}`.trim(),
  };
}
