/**
 * Documents for the client as printable HTML (→ PDF via saveEstimatePdf): one page layout for the estimate,
 * the invoice and the receipt — the same company header and footer, in one of the three print styles.
 *
 * Rule 7 (founder 05.11.2026): what goes to a client is in the CLIENT's language. These functions take the
 * client's language (`lang`), never the app's translator — passing `t` is a type error (test/estimatePdf.test.ts).
 * Money in $, dates US numeric (11/05/2026) in every language. Colours and sizes only from the `print` tokens;
 * the brand colour is the company's own setting and is used only if it is a plain hex colour.
 */
import { APP_NAME } from "@/config/product";
import { findJob } from "@/data/jobs";
import { coNameOf, coSignedVia, coTextOf, coUnitOf } from "@/data/changeOrders";
import { lineTitleInline } from "./estimate/lineCard";
import { contractInvoices, isContractKind, jobCreditCents } from "@/features/contractKind";
import { changeOrderPayWay } from "@/features/changeOrder/payWay";
import { changeOrderTotal, contractParts, hasChangeOrderParts, invoiceChanges, showsContractParts } from "@/features/changeOrder/contractParts";
import { print as P, type PrintStyle, type PrintStyleName } from "@octo/design-tokens";
import { contractStatement, dec, fmtUsd, invoiceOwes, roundCents, sumCents } from "@octo/estimating-engine";
import { licenseLine, type PortalData } from "@/cloud/portal";
import type { ChangeOrder, CreditNote, DB, Invoice, Payment } from "@/data/types";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import { allModules } from "@/modules/registry";
import { pagesHtml } from "@/features/docPages";
import { getZone, zonedFormat } from "@/features/zone";
import { isOverdue } from "@/data/selectors";
import { payQrSvg } from "@/features/docQr";
import { block, esc, facts, goLine, howToPay, keyBlock, mailLink, mapLink, parties, sheetPage, sheetTable, stateLine, sumsList, telLink, withBold, companyPhone, type SheetRow } from "@/features/docSheet";

/** What a document function needs to know: the client's language and the company's print style. Never a translator. */
export interface DocOpts {
  lang: DocLang;
  style?: PrintStyleName;
  /** #4852: the client page where the invoice is paid (`clientLink(invoicePageToken(…))`) — «Pay online: …» and the QR; none — neither */
  payUrl?: string;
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
/** the brand colour is typed by the company: only a plain hex colour reaches the CSS */
const safeColor = (c?: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined);

export interface DocPageInput {
  /** "Estimate EST-0012" */
  title: string;
  /** right side under the title: "Date: 11/05/2026" … */
  meta: string[];
  /** repeated at the bottom of every printed page */
  footer: string;
  company: PortalData["company"];
  body: string;
  opts: DocOpts;
  /** #1324 (docs/specs/41): the document is a contract (an estimate — CA home improvement): no text below print.contract.minPt,
   *  section headings at least headingPt bold, `.notice` (a statutory phrase) noticePt bold */
  contract?: boolean;
}

/** The document's sizes after the contract floor (#1324) — the style's own above it. */
type DocFont = PrintStyle["fontPt"];

/**
 * #4319: the one stylesheet of every document — every size from `print` (the style's fonts, row padding, rules, band, logo; the
 * blocks' gaps `print.block`). The blocks themselves — `docBlocks.ts`. The page number is drawn in the page's margin where the
 * print engine knows page margin boxes (Chromium: the web and Android); iOS WebKit (expo-print) ignores the rule and prints no
 * number — no workaround (director 13.12.2026).
 */
export function docCss(s: PrintStyle, fs: DocFont, contract?: boolean): string {
  const B = P.block;
  const flip = s.logoSide === "right";
  return `@page { size: ${P.page.wMm}mm ${P.page.hMm}mm; margin: ${P.pagePadMm}mm; @bottom-right { content: counter(page) " / " counter(pages); font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; font-size: ${fs.small}pt; color: ${P.mut}; } }
body { font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; color: ${P.ink}; background: ${P.paper}; font-size: ${fs.body}pt; margin: 0; }
h1 { font-size: ${fs.title}pt; margin: 0 0 ${B.titleGapPt}pt; }
h2 { font-size: ${fs.heading}pt; margin: ${s.sectionGapPt}pt 0 ${B.headingGapPt}pt; break-after: avoid; page-break-after: avoid; }
.mut { color: ${P.mut}; font-size: ${fs.small}pt; }
.head { display: flex; flex-direction: ${flip ? "row-reverse" : "row"}; justify-content: space-between; gap: ${B.headGapPt}pt; padding-bottom: ${B.headPadPt}pt;${
    s.headRulePx ? ` border-bottom: ${s.headRulePx}px solid ${P.rule};` : ""
  } }
.who { display: flex; flex-direction: ${flip ? "row-reverse" : "row"}; gap: ${B.logoGapPt}pt; align-items: flex-start; }
.what { text-align: ${flip ? "left" : "right"}; }
.logo { width: ${s.logoPt}pt; height: ${s.logoPt}pt; object-fit: contain; }
.band { height: ${s.brandBandPt}pt; margin-bottom: ${B.bandGapPt}pt; }
.cards { display: flex; gap: ${B.cardGapPt}pt; margin: ${s.sectionGapPt}pt 0; break-inside: avoid; page-break-inside: avoid; }
.card { flex: 1; min-width: 0; box-sizing: border-box; border: ${B.ruleW}px solid ${P.rule}; border-radius: ${B.cardRadiusPt}pt; padding: ${B.cardPadPt}pt; }
.card .lbl { color: ${P.mut}; font-size: ${fs.small}pt; margin-bottom: ${B.titleGapPt}pt; }
table { width: 100%; border-collapse: collapse; }
td, th { padding: ${s.rowPadPt}pt 0; border-bottom: ${B.ruleW}px solid ${P.rule}; text-align: left; vertical-align: top; }
th { color: ${P.mut}; font-weight: 500; font-size: ${fs.small}pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
.box { width: ${B.boxPt}pt; }
.r { text-align: right; white-space: nowrap; padding-left: ${B.cellGapPt}pt; }
.grp td { font-weight: 600; padding-top: ${s.rowPadPt * B.groupRows}pt; }
.opt td { color: ${P.mut}; }
.d1 td:first-child { padding-left: ${s.rowPadPt * B.indentRows}pt; }
.subt td { font-weight: 600; }
.sums { width: ${B.sumsW}%; margin-left: auto; margin-top: ${B.sumsTopPt}pt; break-inside: avoid; page-break-inside: avoid; }
.sums td { border: 0; padding: ${B.sumsPadPt}pt 0; }
.tot td { font-weight: 700; font-size: ${fs.heading}pt; }
.sums .tot td { border-top: ${B.ruleW}px solid ${P.rule}; padding-top: ${B.totPadPt}pt; }
.note { margin-top: ${B.noteTopPt}pt; white-space: pre-wrap; }
${contract ? `h2 { font-weight: 700; }
.notice { font-size: ${P.contract.noticePt}pt; font-weight: 700; color: ${P.ink}; margin-top: ${s.sectionGapPt}pt; }
.signoff { break-inside: avoid; page-break-inside: avoid; }` : ""}
.ok { color: ${P.okText}; font-weight: 600; }
.changed { font-weight: 600; }
.sigs { display: flex; gap: ${B.sigGapPt}pt; margin-top: ${s.sectionGapPt}pt; break-inside: avoid; page-break-inside: avoid; }
.sig { flex: 1; }
.sig .line { border-bottom: ${B.ruleW}px solid ${P.ink}; height: ${B.sigLinePt}pt; display: flex; align-items: flex-end; }
.sig .line svg { height: 100%; width: auto; }
.sig .dateline { border-bottom: ${B.ruleW}px solid ${P.ink}; height: ${B.sigDatePt}pt; display: flex; align-items: flex-end; margin-top: ${B.titleGapPt}pt; }
.keep { break-inside: avoid; page-break-inside: avoid; }
.tick { display: inline-block; box-sizing: border-box; width: ${B.tickPt}pt; height: ${B.tickPt}pt; border: ${B.ruleW}px solid ${P.ink}; vertical-align: middle; }
.tick svg { display: block; width: 100%; height: 100%; }
.record td { font-size: ${fs.small}pt; }
.big td { font-size: ${fs.heading}pt; }
.big td .mut { font-size: ${fs.small}pt; }
.foot { position: fixed; bottom: 0; left: 0; right: 0; text-align: center; color: ${P.mut}; font-size: ${fs.small}pt; }
/* #4352: the page's own frame — a table whose footer row repeats on every page (Chromium and WebKit), an empty room as tall
   as the fixed footer line, so the last row of a page never lies under «kind · number · company» */
.frame { width: 100%; }
.frame > tbody > tr, .frame > tfoot > tr { break-inside: auto; page-break-inside: auto; }
.frame > tbody > tr > td, .frame > tfoot > tr > td { padding: 0; border: 0; }
.frame > tfoot { display: table-footer-group; }
.room { height: ${B.footReservePt}pt; }`;
}

/** One page shell for every client document: header (logo, company, licenses), body, repeated footer. */
export function docPage({ title, meta, footer, company: c, body, opts, contract }: DocPageInput): string {
  const s = P.styles[opts.style ?? "classic"];
  // the document's own sizes, raised to the contract floor when it is one (the style keeps its look above the floor)
  const fs = contract
    ? {
        title: Math.max(s.fontPt.title, P.contract.minPt),
        heading: Math.max(s.fontPt.heading, P.contract.headingPt),
        body: Math.max(s.fontPt.body, P.contract.minPt),
        small: Math.max(s.fontPt.small, P.contract.minPt),
      }
    : s.fontPt;
  const brand = safeColor(c.color);
  const lines = [
    c.address,
    ...c.contacts.map((x) => [[x.name, x.title].filter(Boolean).join(", "), x.phone].filter(Boolean).join(" · ")),
    c.contacts.length ? undefined : c.phone,
    c.email,
    c.website,
    ...c.licenses.map(licenseLine),
  ].filter(Boolean) as string[];
  const logo = c.logo && c.logo.startsWith("data:image/") ? `<img class="logo" src="${esc(c.logo)}" alt="">` : "";
  const who = `<div class="who">${logo}<div><h1>${esc(c.name || APP_NAME)}</h1>${lines.map((l) => `<div class="mut">${esc(l)}</div>`).join("")}</div></div>`;
  const what = `<div class="what"><h1>${esc(title)}</h1>${meta.map((m) => `<div class="mut">${esc(m)}</div>`).join("")}</div>`;
  return `<!doctype html><html lang="${opts.lang}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
${docCss(s, fs, contract)}
</style></head><body>
<table class="frame"><tfoot><tr><td><div class="room"></div></td></tr></tfoot><tbody><tr><td>
<div class="page">
<div class="head">${who}${what}</div>
${s.brandBandPt && brand ? `<div class="band" style="background: ${brand}"></div>` : ""}
${body}
</div>
</td></tr></tbody></table>
<div class="foot">${esc(footer)}</div>
</body></html>`;
}

/** #4338: the pages the active modules add at the end of an invoice (the core knows no module: it asks each one) */
export function modulePages(db: DB, job: ReturnType<typeof findJob>, lang: DocLang, invoiceKind?: string): unknown[] {
  if (!job) return [];
  return allModules().flatMap((def) => def.docPages?.({ kind: "invoice", job, lang, ...(invoiceKind ? { invoiceKind } : {}) }, db, (db.moduleData as Record<string, unknown> | undefined)?.[def.key]) ?? []);
}

const kindKey = (i: Invoice): DictKey => (i.kind === "deposit" ? "inv.kind.deposit" : i.kind === "progress" ? "inv.kind.progress" : "inv.kind.final");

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
  const prior = jobInvoices.filter((i) => i.id !== inv.id && (i.sentAt ?? "") <= (inv.sentAt ?? "~"));
  // #3852 (spec 82 §14.4): the job's sum in its parts — the estimate and each approved change order — instead of one line
  const parts = job && showsContractParts(db, inv) ? contractParts(db, job.id) : [];
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const rows: SheetRow[] = [];
  if (st && hasChangeOrderParts(parts)) {
    for (const p of parts)
      rows.push(
        p.kind === "base"
          ? { cells: [esc(p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")), money(p.cents)] }
          : { cells: [esc(`${t("inv.parts.co", { n: p.seq ?? "" })}${p.number ? ` · ${p.number}` : ""}`), signed(p.cents)] },
      );
    rows.push({ kind: "tot", cells: [esc(`${t("inv.parts.total")}: ${job!.title}`), money(st.contract)] });
  } else if (job && st && isContractKind(inv.kind) && inv.kind !== "deposit") rows.push({ cells: [esc(`${t("inv.contract")}: ${job.title}`), money(st.contract)] });
  if (inv.kind === "final" || inv.kind === undefined)
    for (const i of prior) rows.push({ kind: "out", cells: [esc(`${t("inv.less")} ${i.number ?? ""} ${i.title ?? ""}`.trim()), `−${money(i.totalCents)}`] });
  if (!rows.length) rows.push({ cells: [esc(inv.title || t(kindKey(inv))), money(inv.totalCents)] });
  return rows;
}

/** «Page {n} of {m}» around the two counters of the page margin (CSS `counter(page)`) */
export const docPageLabel = (t: ReturnType<typeof tFor>): [string, string, string] => {
  const [a, rest = ""] = t("doc.page", { n: "\u0001", m: "\u0002" }).split("\u0001");
  const [b, c = ""] = rest.split("\u0002");
  return [a ?? "", b ?? "", c];
};

/** the client and the place of the job — «Bill to» / «Received from» and «Job» (DS §19.2б п.2.3); phone, email, address are links */
function partiesOf(db: DB, customerId: string | undefined, jobId: string | undefined, clientTitle: string, t: ReturnType<typeof tFor>): string {
  const cust = db.customers.find((c) => c.id === customerId);
  const job = findJob(db, jobId);
  const prop = db.properties.find((p) => p.id === job?.propertyId);
  const contact = [telLink(cust?.phone), mailLink(cust?.email)].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const client = [cust?.name ? esc(cust.name) : "", contact].filter(Boolean).join("<br>");
  const place = [job ? `${esc(job.title)}${job.number ? ` <span class="s">${esc(job.number)}</span>` : ""}` : "", mapLink([prop?.address, prop?.city])].filter(Boolean).join("<br>");
  return parties([[clientTitle, client], ...(place ? ([[t("doc.job"), place]] as [string, string][]) : [])]);
}

/** the invoice's payments, oldest first — the receipt marks its own row */
function paymentsTable(pays: Payment[], t: ReturnType<typeof tFor>, mark?: string, inv?: Pick<Invoice, "paidCents" | "creditedCents">): string {
  // the rows add up to what closes the invoice: the recorded payments, the credit memos' credit (#3867 — not money received)
  // and what the invoice counts as paid beyond them (marked paid by hand) — never a total the rows above do not give
  const credited = inv?.creditedCents ?? 0;
  const other = inv ? inv.paidCents - credited - sumCents(pays.map((p) => p.amountCents)) : 0;
  const rows: SheetRow[] = [...pays]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((p) => ({
      kind: p.id === mark ? "me" : undefined,
      cells: [
        docDay(p.at),
        `${esc(payHow(p, t))}${p.receiptNumber ? ` <span class="s">· ${esc(p.receiptNumber)}</span>` : ""}${p.id === mark ? `<span class="tag">${esc(t("doc.thisReceipt"))}</span>` : ""}`,
        docMoney(p.amountCents),
      ],
    }));
  if (other > 0) rows.push({ cells: ["", esc(t("doc.otherPayments")), docMoney(other)] });
  if (credited > 0) rows.push({ kind: "out", cells: ["", esc(t("doc.credited")), docMoney(credited)] });
  return sheetTable({ cols: ["dt", "", "a"], head: [t("doc.date"), t("doc.method"), t("doc.amount")], rows, num: 1 });
}

/** «Check · 1234», «Card, online — test mode»: how a payment came (a simulated online one never shows its reference) */
const payHow = (p: Payment, t: ReturnType<typeof tFor>) =>
  `${t(`pay.${p.method}` as DictKey)}${p.reference ? ` · ${p.reference === "stripe-simulated" ? t("pay.testMode") : p.reference}` : ""}`;

/** #4852 PR2 (DS §19.2б): the invoice, v7 — the key block «Amount due» (or «paid in full»), the client and the job, the work,
 *  the payments, how to pay (the QR of the pay link, Zelle, check), the modules' pages at the end. Every sum as before v7. */
export function invoiceHtml(db: DB, inv: Invoice, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const day = docDay;
  const job = findJob(db, inv.jobId);
  const pays = db.payments.filter((p) => p.invoiceId === inv.id).sort((a, b) => a.at.localeCompare(b.at));
  const owes = invoiceOwes(inv);
  const paidUp = inv.paidCents >= inv.totalCents;
  const last = pays[pays.length - 1];
  // #3867: a credit memo's credit closes an invoice but is not money received — «paid» counts money only, the credit is its own fact
  const credited = inv.creditedCents ?? 0;
  const paidMoney = inv.paidCents - credited;
  const closedAt = inv.paidAt ?? last?.at;
  const key = paidUp
    ? keyBlock({
        label: t("doc.amountPaid"),
        fig: money(paidMoney),
        lines:
          stateLine("ok", closedAt ? t("doc.paidInFullOn", { date: day(closedAt) }) : t("inv.paidInFull")) +
          facts([...(credited ? ([[t("doc.credited"), money(credited)]] as [string, string][]) : []), [t("doc.balanceDue"), money(owes)]]),
      })
    : keyBlock({
        label: t("doc.amountDue"),
        fig: money(owes),
        lines:
          (isOverdue(inv.dueDate, opts.now) ? stateLine("bad", t("doc.overdueSince", { date: day(inv.dueDate) })) : `<div class="due">${withBold((date) => t("doc.dueBy", { date }), day(inv.dueDate))}</div>`) +
          goLine(t("doc.payOnline"), opts.payUrl),
      });
  // #3852 Ф3: «Изменён: +$X (Доп. работы №N)» when a change order changed the invoice after it was sent
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const changes = invoiceChanges(db, inv);
  const changed = changes.length ? `<p class="changed">${changes.map((c) => esc(t("inv.parts.changed", { amount: signed(c.cents), n: c.seq ?? "" }))).join("<br>")}</p>` : "";
  const rows = invoiceRows(db, inv, t);
  rows.push({ kind: "tot", cells: [esc(t("doc.invoiceTotal")), money(inv.totalCents)] });
  const work = block(t("doc.work"), changed + sheetTable({ cols: ["", "a"], head: [t("doc.item"), t("doc.amount")], rows, num: 1 }), "flow");
  const payments =
    pays.length || paidMoney > 0 || credited > 0
      ? block(
          t("doc.payments"),
          paymentsTable(pays, t, undefined, inv) +
            sumsList([
              { label: t("doc.paidToDate"), value: money(paidMoney) },
              ...(credited ? [{ label: t("doc.credited"), value: money(credited) }] : []),
              { label: t("doc.balanceDue"), value: money(owes), grand: true },
            ]),
        )
      : "";
  const p = db.company?.payment;
  const ways: [string, string][] = [
    ...(p?.zelle ? ([["Zelle", p.zelle.includes("@") ? mailLink(p.zelle) : telLink(p.zelle) || esc(p.zelle)]] as [string, string][]) : []),
    ...(p?.checkPayableTo ? ([[t("doc.check"), esc(t("doc.checkTo", { name: p.checkPayableTo }))]] as [string, string][]) : []),
  ];
  const ask = [telLink(companyPhone(company)), mailLink(company.email)].filter(Boolean).join(" · ");
  // v7 paid invoice: the thanks and whom to ask in place of «How to pay»; an open invoice keeps its page for paying (one A4 sheet)
  const notes = paidUp ? block(t("doc.notes"), `<div class="txt">${esc(t("doc.invThanks"))}${ask ? `\n${esc(t("doc.questions"))} ${ask}` : ""}</div>`) : "";
  const how = paidUp ? "" : howToPay({ title: t("doc.howToPay"), qr: payQrSvg(opts.payUrl), payUrl: opts.payUrl, qrTitle: t("doc.qrTitle"), qrHint: t("doc.qrHint"), ways });
  return sheetPage({
    lang: opts.lang,
    kind: t("inv.title"),
    number: inv.number,
    dateLine: t("doc.issued", { date: day(inv.sentAt ?? inv.dueDate) }),
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, partiesOf(db, inv.customerId, inv.jobId, t("doc.billTo"), t), work, payments, how, notes, pagesHtml(modulePages(db, job, opts.lang, inv.kind))],
  });
}

/**
 * #3131 В3б (spec 82 §7, spec 75 §5): «Доп. работы №N к смете EST-…» — the client's copy, in THEIR language (rule 7): the
 * lines (only the ones the client sees and, for an optional one, only when chosen), the tax and the total, how the client
 * agreed («Согласовано устно: имя · дата» / the signature on site / by the link). The signed estimate is never changed: this is
 * a document of its own, the second part of one contract.
 */
export function changeOrderHtml(db: DB, co: ChangeOrder, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const job = findJob(db, co.jobId);
  const cust = db.customers.find((c) => c.id === job?.customerId);
  const est = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const lines = co.lines.filter((l) => l.clientVisible !== false && (!l.isOptional || l.selected));
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : money(c));
  // #3820: what the client's page (/p/) prints, cleaned as the server does it (#3810) — an old reason may carry what it refuses now
  const reason = co.reason ? coTextOf(co.reason).trim() : "";
  const how =
    co.status === "approved"
      ? [
          coSignedVia(co) === "on_site" ? t("chg.how.signed") : coSignedVia(co) === "portal" ? t("chg.how.portal") : t("chg.how.verbal", { name: cust?.name ?? "" }),
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  // #4852 PR5 (DS §19.2б): v7 — the key block «Extra work amount» with how the client agreed (a mark and a word), the client and
  // the job, the reason, the lines, the tax and the total. Sums as before.
  const state =
    co.status === "approved"
      ? stateLine("ok", how)
      : co.status === "declined"
        ? stateLine("bad", t("chg.how.declined"))
        : co.status === "sent"
          ? `<div class="due">${esc(t("chg.how.waiting"))}</div>`
          : "";
  const key = keyBlock({
    label: co.amountCents < 0 ? t("doc.co.reduction") : t("doc.co.amount"),
    fig: signed(co.amountCents),
    lines: state + (est?.number ? `<div class="s">${esc(t(co.status === "approved" ? "doc.co.ofEstimate" : "doc.co.forEstimate", { n: est.number }))}</div>` : ""),
  });
  const rows: SheetRow[] = lines.map((l) => ({
    cells: [
      esc(lineTitleInline(coNameOf(l.name))),
      esc([l.quantity.trim(), coUnitOf(l.unit)].filter(Boolean).join(" ")),
      signed(l.unitPriceCents),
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
    kind: t("chg.row", { n: co.seq ?? 1 }),
    number: co.number,
    // the header's date is when the client said yes or no (the key block says how, without repeating the date)
    dateLine:
      co.status === "approved" && co.approvedAt
        ? t("doc.co.approvedOn", { date: docDay(co.approvedAt) })
        : co.status === "declined" && co.declinedAt
          ? t("doc.co.declinedOn", { date: docDay(co.declinedAt) })
          : "",
    company,
    pageLabel: docPageLabel(t),
    blocks: [key, partiesOf(db, job?.customerId, job?.id, t("doc.billTo"), t), reason ? block(t("doc.co.reason"), `<p>${esc(reason).replace(/\r\n?|\n/g, "<br>")}</p>`) : "", work, jobTotalBlock(db, co, t)],
  });
}

/** #4918 (CA B&P §7159): «What the job total is made of» on the change order — the estimate, the approved change orders before
 *  this one, this one, the new job total; then what is paid and what is left to pay of it (the payment schedule's change). The
 *  word «договор» is not written (spec 82 §0а). Declined — none. Waiting — «if you approve». */
function jobTotalBlock(db: DB, co: ChangeOrder, t: ReturnType<typeof tFor>): string {
  const tot = changeOrderTotal(db, co);
  if (!tot) return "";
  const money = docMoney;
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  const partLabel = (p: (typeof tot.before)[number]) =>
    p.kind === "base"
      ? p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber")
      : [p.seq !== undefined ? t("chg.row", { n: p.seq }) : t("doc.co.extraWork"), p.number].filter(Boolean).join(" · ");
  const pending = co.status !== "approved";
  const rows = [
    ...tot.before.map((p) => ({ label: partLabel(p), value: p.kind === "base" ? money(p.cents) : signed(p.cents) })),
    { label: [co.seq !== undefined ? t("doc.co.thisOne", { n: co.seq }) : t("doc.co.thisOneNoNumber"), co.number].filter(Boolean).join(" · "), value: signed(tot.cents) },
    // waiting: the new total is not in force yet — the line says so itself (crm / design review)
    { label: pending ? t("doc.co.newTotalIf") : t("doc.co.newTotal"), value: money(tot.total), grand: true },
  ];
  // the payments beside it only when this total is the job's sum today (nothing approved after it): an older change order's
  // total is as of its approval, today's payments would not match it. Paid — money only: a credit memo applied to an invoice
  // is not money paid (#3867), and the new total is already lower by that change order (crm review: never take it twice)
  let pay = "";
  if (tot.latest) {
    const moneyInvoices = contractInvoices(db, co.jobId).map((i) => ({ ...i, paidCents: Math.max(0, sumCents([i.paidCents, -(i.creditedCents ?? 0)])) }));
    const st = contractStatement(tot.total, moneyInvoices);
    const over = Math.max(0, sumCents([st.paid, -tot.total]));
    pay =
      (st.paid > 0 ? `<div>${esc(t("doc.co.paid", { amount: money(st.paid) }))}</div>` : "") +
      (over > 0 ? `<div class="b">${esc(t("doc.co.creditDue", { amount: money(over) }))}</div>` : `<div class="b">${esc(t("doc.co.left", { amount: money(st.remaining) }))}</div>`);
  }
  // how the difference is paid — with the final invoice, a separate one, or as credit (the payment schedule's change, §7159)
  const way = changeOrderPayWay(db, co);
  // a minus taken off the final reads «taken off», never «paid with»; waiting — «if approved», as the total above it
  const wayKey = way ? (way.kind === "final" && way.minus ? "minusFinal" : way.kind) : "";
  // the document number never breaks at its hyphen («INV-» / «0009»): a mark in its place, then the number unbroken
  const NUM = "\u0000";
  const how = way
    ? `<div class="s">${esc(t(way.pending ? "doc.co.howIf" : "doc.co.how", { how: way.number ? t(`doc.co.how.${wayKey}N` as DictKey, { n: NUM }) : t(`doc.co.how.${wayKey}` as DictKey) })).replace(NUM, `<span class="nw">${esc(way.number ?? "")}</span>`)}</div>`
    : "";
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
  const key = keyBlock({
    label: t("doc.paymentReceived"),
    fig: money(p.amountCents),
    lines: stateLine("ok", t("doc.paidVia", { date: day(p.at), method: payHow(p, t) })),
    act: inv
      ? `<div class="s">${esc(t("doc.balanceRemaining"))}</div><div class="fig">${esc(money(balance))}</div>${inv.number ? `<div class="s">${esc(t("doc.onInvoice", { n: inv.number }))}</div>` : ""}`
      : "",
  });
  const pays = inv ? db.payments.filter((x) => x.invoiceId === inv.id) : [p];
  const history = inv
    ? block(
        inv.number ? t("doc.history", { n: inv.number }) : t("doc.payments"),
        paymentsTable(pays, t, p.id, inv) +
          sumsList([
            { label: t("doc.invoiceTotal"), value: money(inv.totalCents) },
            { label: t("doc.paidToDate"), value: money(inv.paidCents - (inv.creditedCents ?? 0)) },
            ...(inv.creditedCents ? [{ label: t("doc.credited"), value: money(inv.creditedCents) }] : []),
            { label: t("doc.balanceRemaining"), value: money(balance), grand: true },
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

/** SMS / email text for an invoice — in the CLIENT's language (rule 7); `link` — the client page of the invoice (#2017). */
export function invoiceMessage(db: DB, inv: Invoice, company: PortalData["company"], lang: DocLang, link?: string): { text: string; subject: string } {
  const t = tFor(lang);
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
    text: t("rcpt.sendText", { company: company.name, amount: docMoney(p.amountCents), number: p.receiptNumber ?? "", date: docDay(p.at) }),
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
        ...(n.refundedCents ? [{ label: t("cn.doc.refunded"), value: docMoney(n.refundedCents) }] : []),
        ...apps.map((a) => ({ label: t("cn.doc.applied", { number: inv(a.invoiceId)?.number ?? "" }), value: docMoney(a.amountCents) })),
        { label: t("doc.cn.left"), value: docMoney(left), grand: true },
      ],
      left ? `<div class="txt">${esc(n.autoCredit ? t("cn.doc.next") : t("cn.doc.owed"))}</div>` : "",
    ),
  );
  return sheetPage({
    lang: opts.lang,
    kind: t("cn.title"),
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
  return {
    text: t("cn.sendText", {
      company: company.name,
      number: n.number,
      amount: docMoney(n.amountCents),
      refunded: docMoney(n.refundedCents),
      applied: docMoney(n.appliedCents),
      left: docMoney(left),
    }),
    subject: `${t("cn.title")} ${n.number}`.trim(),
  };
}
