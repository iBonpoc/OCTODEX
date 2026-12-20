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
import { contractParts, hasChangeOrderParts, invoiceChanges, showsContractParts } from "@/features/changeOrder/contractParts";
import { print as P, type PrintStyle, type PrintStyleName } from "@octo/design-tokens";
import { contractStatement, dec, fmtUsd, invoiceOwes, roundCents, sumCents } from "@octo/estimating-engine";
import { licenseLine, type PortalData } from "@/cloud/portal";
import type { ChangeOrder, CreditNote, DB, Invoice, Payment } from "@/data/types";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import { allModules } from "@/modules/registry";
import { pagesHtml } from "@/features/docPages";
import { docCards, docNote, docSection, docTable, docTotals, type DocRow, type DocTotal } from "@/features/docBlocks";
import { getZone, zonedFormat } from "@/features/zone";

/** What a document function needs to know: the client's language and the company's print style. Never a translator. */
export interface DocOpts {
  lang: DocLang;
  style?: PrintStyleName;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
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

export function invoiceHtml(db: DB, inv: Invoice, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const day = docDay;
  const cust = db.customers.find((c) => c.id === inv.customerId);
  const job = findJob(db, inv.jobId);
  const prop = db.properties.find((p) => p.id === job?.propertyId);
  const pays = db.payments.filter((p) => p.invoiceId === inv.id);
  // #2061: the contract's own invoices — a final «less» lists only them (a standalone one is extra work, not a part paid
  // of this contract), as the server's app.job_contract_billed; a standalone / recurring invoice shows no «Договор» line,
  // and an older final with no kind lists its «less» lines as a final
  const jobInvoices = inv.jobId ? contractInvoices(db, inv.jobId) : [];
  const st = job ? contractStatement(job.amountCents, jobInvoices, jobCreditCents(db, job.id)) : null;
  const prior = jobInvoices.filter((i) => i.id !== inv.id && (i.sentAt ?? "") <= (inv.sentAt ?? "~"));
  // #3852 (spec 82 §14.4): the job's sum in its parts — the estimate and each approved change order — instead of one
  // «Договор» line, and «Изменён: +$X (Доп. работы №N)» when a change order changed the invoice after it was sent (§14.3 Ф3)
  const parts = job && showsContractParts(db, inv) ? contractParts(db, job.id) : [];
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : `+${money(c)}`);
  // #4319 PR-4: the job's sum in its parts, the less lines, then the totals — the document's blocks (DS §19.2а); the sums are the same
  const rows: DocRow[] = [];
  if (st && hasChangeOrderParts(parts)) {
    for (const p of parts)
      rows.push(
        p.kind === "base"
          ? { kind: "d1", cells: [p.estimateNumber ? t("inv.parts.estimate", { n: p.estimateNumber }) : t("inv.parts.estimateNoNumber"), money(p.cents)] }
          : { kind: "d1", cells: [`${t("inv.parts.co", { n: p.seq ?? "" })}${p.number ? ` · ${p.number}` : ""}`, signed(p.cents)] },
      );
    rows.push({ cells: [`${t("inv.parts.total")}: ${job!.title}`, money(st.contract)] });
  } else if (job && st && isContractKind(inv.kind) && inv.kind !== "deposit") rows.push({ cells: [`${t("inv.contract")}: ${job.title}`, money(st.contract)] });
  if (inv.kind === "final" || inv.kind === undefined)
    for (const i of prior) rows.push({ kind: "opt", cells: [`${t("inv.less")} ${i.number ?? ""} ${i.title ?? ""}`.trim(), `−${money(i.totalCents)}`] });
  const sums: DocTotal[] = [
    { label: t("inv.amount"), value: money(inv.totalCents), kind: "tot" },
    ...pays.map((p): DocTotal => ({
      label: `${t("inv.paymentOn", { date: day(p.at) })} · ${t(`pay.${p.method}` as DictKey)}${p.receiptNumber ? ` · ${p.receiptNumber}` : ""}`,
      value: `−${money(p.amountCents)}`,
      kind: "mut",
    })),
    { label: t("inv.balance"), value: money(invoiceOwes(inv)), kind: "tot" },
  ];
  const changes = invoiceChanges(db, inv);
  const changedHtml = changes.length
    ? `<p class="changed">${changes.map((c) => esc(t("inv.parts.changed", { amount: signed(c.cents), n: c.seq ?? "" }))).join("<br>")}</p>`
    : "";
  const body = [
    docCards([
      { label: t("est.pdf.customer"), lines: [cust?.name, cust?.phone, cust?.email] },
      { label: t("est.pdf.address"), lines: [prop?.address, prop?.city] },
      { label: t("est.pdf.job"), lines: [job?.title] },
    ]),
    docSection(inv.title || t(kindKey(inv))),
    changedHtml,
    docTable({ rows, right: 1 }),
    docTotals(sums),
    inv.paidCents >= inv.totalCents ? `<p class="ok">✓ ${esc(t("inv.paidInFull"))}</p>` : "",
    payInstructions(db, t),
    pagesHtml(modulePages(db, job, opts.lang, inv.kind)),
  ].join("\n");
  const title = `${t("inv.title")} ${inv.number ?? ""}`.trim();
  return docPage({
    title,
    meta: [`${t("inv.date")}: ${day(inv.sentAt ?? inv.dueDate)}`, `${t("inv.due")}: ${day(inv.dueDate)}`],
    footer: [title, company.name].filter(Boolean).join(" · "),
    company,
    body,
    opts,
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
  const prop = db.properties.find((p) => p.id === job?.propertyId);
  const est = job?.estimateId ? db.estimates.find((e) => e.id === job.estimateId) : undefined;
  const lines = co.lines.filter((l) => l.clientVisible !== false && (!l.isOptional || l.selected));
  const signed = (c: number) => (c < 0 ? `−${money(-c)}` : money(c));
  // #3820: what the client's page (/p/) prints, cleaned as the server does it (#3810) — an old reason may carry what it refuses now
  const reason = co.reason ? coTextOf(co.reason).trim() : "";
  const how =
    co.status === "approved"
      ? [
          coSignedVia(co) === "on_site" ? t("chg.how.signed") : coSignedVia(co) === "portal" ? t("chg.how.portal") : t("chg.how.verbal", { name: cust?.name ?? "" }),
          co.approvedAt ? docDay(co.approvedAt) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  // #4319 PR-6: the document's blocks (DS §19.2а) — the client, the address, the job as cards; the lines as a table; the tax and the total
  // under it; how the client agreed. Sums as before.
  const rows: DocRow[] = lines.map((l) => ({
    cells: [lineTitleInline(coNameOf(l.name)), [l.quantity.trim(), coUnitOf(l.unit)].filter(Boolean).join(" "), signed(l.unitPriceCents), signed(roundCents(dec(l.quantity.trim()).mul(l.unitPriceCents)))],
  }));
  // the last three columns are numbers
  const numbers = 3;
  const sums: DocTotal[] = [
    ...(co.taxCents
      ? [
          { label: t("job5.lines.subtotal"), value: signed(sumCents([co.amountCents, -co.taxCents])) },
          { label: t("chg.tax"), value: signed(co.taxCents) },
        ]
      : []),
    { label: t("chg.total"), value: signed(co.amountCents), kind: "tot" },
  ];
  const body = [
    docCards([
      { label: t("est.pdf.customer"), lines: [cust?.name, cust?.phone, cust?.email] },
      { label: t("est.pdf.address"), lines: [prop?.address, prop?.city] },
      { label: t("est.pdf.job"), lines: [job?.title] },
    ]),
    reason ? `<p>${esc(reason).replace(/\r\n?|\n/g, "<br>")}</p>` : "",
    docTable({ head: [t("chg.pdf.item"), t("chg.pdf.qty"), t("chg.pdf.price"), t("chg.total")], rows, right: numbers }),
    docTotals(sums),
    how ? `<p class="ok">✓ ${esc(how)}</p>` : "",
  ].join("\n");
  const title = [t("chg.row", { n: co.seq ?? 1 }), est?.number ? t("chg.pdf.toEstimate", { n: est.number }) : null].filter(Boolean).join(" ");
  return docPage({
    title,
    meta: [co.number ?? "", co.approvedAt ? `${t("inv.date")}: ${docDay(co.approvedAt)}` : ""].filter(Boolean),
    footer: [title, company.name].filter(Boolean).join(" · "),
    company,
    body,
    opts,
  });
}

function payInstructions(db: DB, t: ReturnType<typeof tFor>): string {
  const p = db.company?.payment;
  const lines = [p?.zelle ? `Zelle: ${p.zelle}` : "", p?.checkPayableTo ? `${t("inv.checkTo")} ${p.checkPayableTo}` : ""].filter(Boolean);
  return docNote(undefined, lines.join("\n"));
}

export function receiptHtml(db: DB, p: Payment, company: PortalData["company"], opts: DocOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const day = docDay;
  const inv = db.invoices.find((i) => i.id === p.invoiceId);
  const cust = db.customers.find((c) => c.id === p.customerId);
  const balance = inv ? invoiceOwes(inv) : 0;
  const how = `${t(`pay.${p.method}` as DictKey)}${p.reference ? ` · ${p.reference === "stripe-simulated" ? t("pay.testMode") : p.reference}` : ""}`;
  // #4319 PR-4: «who paid / for what / how and when» as cards, the amount and the balance as the totals (DS §19.2а)
  const body = [
    docCards([
      { label: t("rcpt.receivedFrom"), lines: [cust?.name, cust?.phone, cust?.email] },
      { label: t("rcpt.forInvoice"), lines: inv ? [[inv.number, inv.title].filter(Boolean).join(" · ")] : [] },
      { label: t("rcpt.method"), lines: [how] },
    ]),
    docTotals([
      { label: t("rcpt.amount"), value: money(p.amountCents), kind: "tot" },
      ...(inv ? [{ label: t("rcpt.balanceAfter"), value: money(balance) }] : []),
    ]),
    `<p class="ok">✓ ${esc(t("rcpt.thanks"))}</p>`,
  ].join("\n");
  const title = `${t("rcpt.title")} ${p.receiptNumber ?? ""}`.trim();
  return docPage({ title, meta: [`${t("rcpt.date")}: ${day(p.at)}`], footer: [title, company.name].filter(Boolean).join(" · "), company, body, opts });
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
  const cust = db.customers.find((c) => c.id === n.customerId);
  const co = (db.changeOrders ?? []).find((c) => c.id === n.changeOrderId);
  const job = db.jobs.find((j) => j.id === n.jobId);
  const apps = (db.creditApplications ?? []).filter((a) => a.creditNoteId === n.id);
  const inv = (id: string) => db.invoices.find((i) => i.id === id);
  const left = Math.max(0, n.amountCents - n.refundedCents - n.appliedCents);
  // #4319 PR-6: the client and the change order it came from as cards; the credit, its tax, what became of it — the totals
  const sums: DocTotal[] = [
    { label: t("cn.doc.amount"), value: `−${docMoney(n.amountCents)}`, kind: "tot" },
    ...(n.taxCents ? [{ label: t("cn.doc.tax"), value: docMoney(n.taxCents) }] : []),
    ...(n.refundedCents ? [{ label: t("cn.doc.refunded"), value: docMoney(n.refundedCents) }] : []),
    ...apps.map((a) => ({ label: t("cn.doc.applied", { number: inv(a.invoiceId)?.number ?? "" }), value: docMoney(a.amountCents) })),
    ...(left ? [{ label: n.autoCredit ? t("cn.doc.next") : t("cn.doc.owed"), value: docMoney(left) }] : []),
  ];
  const body = [
    docCards([
      { label: t("cn.doc.to"), lines: [cust?.name, cust?.phone, cust?.email] },
      { label: t("cn.doc.for"), lines: co ? [t("chg.row", { n: co.seq ?? 1 }), co.number, job?.title] : [] },
    ]),
    docTotals(sums),
  ].join("\n");
  const title = `${t("cn.title")} ${n.number}`.trim();
  return docPage({ title, meta: [`${t("cn.doc.date")}: ${docDay(n.createdAt)}`], footer: [title, company.name].filter(Boolean).join(" · "), company, body, opts });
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
