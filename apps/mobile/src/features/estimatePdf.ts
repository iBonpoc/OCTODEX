/**
 * Estimate (and, once signed, the contract) as a printable HTML page → PDF, in the CLIENT's language (rule 7).
 * Phone (iOS/Android): expo-print renders a PDF file, the share sheet saves or sends it (SMS / iMessage / WhatsApp / mail).
 * Web: the document view (`ui/docViewer`, #4821); the browser print dialog ("Save as PDF") only from its «Печать / PDF».
 * Only client-visible data goes in (no costs). Text the contractor typed (line names, notes) goes as typed.
 * Layout and the company header are shared with the invoice and the receipt (docPdf.ts).
 */
import { APP_NAME } from "@/config/product";
import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { LINE_GROUPS, activeLines, ppmToPctText, sumCents, taxRatePpm } from "@octo/estimating-engine";
import { print as P } from "@octo/design-tokens";
import { SIG_BOX, fitSignature } from "./signaturePath";
import { lineTitleInline } from "./estimate/lineCard";
import { signatureSvg } from "./signatureInk";
import type { DictKey } from "@/i18n";
import { tFor, type DocLang } from "@/i18n/translate";
import { showDocument } from "@/ui/docViewStore";
import type { PortalData } from "@/cloud/portal";
import { isFeetUnit, optionTotals, shownQtyUnit, withAddons } from "./estimateDoc";
import { docDay, docMoney, docPageLabel, docTime, type DocOpts } from "./docPdf";
import { block, esc, facts, goLine, keyBlock, mailLink, mapLink, parties, sheetPage, sheetTable, stateLine, sumsList, telLink, withBold, type SheetRow } from "./docSheet";
import { pagesHtml } from "./docPages";
import { clientRows, withRestWords } from "./clientLayout";
import { withDocFonts } from "./docFonts";

/** mm in a point (25.4 mm in an inch of 72 pt) — a unit, not a design value */
const MM_PER_PT = 25.4 / 72;
/** the paper in points for expo-print (it takes pt): A4 (`print.page`; founder 19.12, #4821: «Это должен быть четко А4 лист») */
const A4_PT = { width: P.page.wMm / MM_PER_PT, height: P.page.hMm / MM_PER_PT };

export interface EstimatePdfOpts extends DocOpts {
  /** company setting «Show unit prices» (docs/specs/07 §3.4); on by default */
  showUnitPrices?: boolean;
  /** the client's current choice on the page /p/ («Download PDF»): that option and those add-ons — the PDF repeats the page, the chosen
   *  add-ons are in the lines and the total. Not given (the company's own PDF of an unsigned estimate): every add-on is there as
   *  «(add-on) + $X» and none is in the total. A signed estimate always shows the signed choice. */
  choice?: { optionId: string; addonIds: string[] };
  /** #4852: the client's page of the estimate (`clientLink(token)`) — «Review and sign online: …» while it is not signed */
  signUrl?: string;
}

/**
 * #4852 PR3 (DS §19.2б): the estimate, v7 — the key block (the total, valid until, the deposit, «Review and sign online: …» or
 * «Signed …»), «Prepared for» and the job, the work (groups, sections, subtotals, an add-on not taken in grey), the totals, then
 * notes, terms, the approval with the signatures and the signature record as one end that never splits. An estimate is a
 * contract (#1324): no text below `contract.minPt`. Terms — the company's own text only (founder #4876: no state law texts).
 * Every sum from the engine (`optionTotals`), as before v7.
 */
export function estimateHtml(p: PortalData, opts: EstimatePdfOpts & { /** #5555: the photos of the attached pages that have come (`photosFor`) */ photos?: ReadonlyMap<string, string> }): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const tz = p.company.timezone;
  const day = (iso: string) => docDay(iso, tz);
  const time = (iso: string) => docTime(iso, tz);
  const unit = opts.showUnitPrices !== false;
  const doc = p.doc && withRestWords(p.doc, t);
  const options = doc?.options ?? [];
  // the choice that counts: the signed one, else the client's on the page, else none (every option, every add-on as an offer)
  const pick = p.approval ? { optionId: p.approval.optionId, addonIds: p.approval.addonIds } : opts.choice;
  const chosen = pick ? options.filter((o) => o.id === pick.optionId) : options;
  const cols = unit ? ["", "q", "p", "a"] : ["", "q", "a"];
  const head = unit ? [t("est.pdf.item"), t("ue.qty"), t("doc.unitPrice"), t("doc.amount")] : [t("est.pdf.item"), t("ue.qty"), t("doc.amount")];
  const totals: { name: string; total: number; deposit: number }[] = [];
  const works = chosen.map((o0) => {
    const o = pick ? withAddons(o0, pick.addonIds) : o0;
    const tot = optionTotals(doc!, o);
    totals.push({ name: o.name, total: tot.total, deposit: tot.deposit });
    const act = activeLines(o.lines);
    // #4319 PR-3: an add-on the client has not taken says so in words — «optional, not in the total» — and its sum is «+ $X»
    const row = (i: number, depth: 0 | 1): SheetRow => {
      const l = act[i]!;
      const out = l.optional && !l.selected;
      // #4370 п.2: a module's «title · props» prints «title (props)»
      const ln = lineTitleInline(l.name);
      const name = out ? `${esc(ln)} <span class="s">· ${esc(t("est.pdf.notIncluded"))}</span>` : l.optional ? `${esc(ln)} <span class="s">(${esc(t("ue.addonChip"))})</span>` : esc(ln);
      const desc = l.description ? `<div class="d">${esc(l.description)}</div>` : "";
      // #5571: the sum of what is kept from the client — a name and an amount, no quantity and no unit price
      const qty = l.rest ? "" : esc(shownQtyUnit(l.quantity, l.unit));
      const price = l.rest ? "" : `${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${esc(l.unit)}` : ""}`;
      const sum = `${out ? "+ " : ""}${money(tot.lineTotals[i] ?? 0)}`;
      const kind: SheetRow["kind"] = out ? (depth ? "out d1" : "out") : depth ? "d1" : undefined;
      return { kind, cells: unit ? [name + desc, qty, price, sum] : [name + desc, qty, sum] };
    };
    // sections (when the option has them) with their lines, subsections and subtotals, then «Other items»; else the lines by kind.
    // Every word a person typed is escaped here; the dictionary's words are the client's language.
    const rows = clientRows(o, doc!.settings, t, p.approval ? "selected" : "all").map((r): SheetRow => {
      if (r.type === "group") return { kind: "grp", cells: [esc(t(`ue.group.${r.group}` as DictKey))] };
      if (r.type === "section" || r.type === "other") return { kind: "grp", cells: [esc(r.title)] };
      if (r.type === "subtotal") return { kind: "tot", cells: [esc(t("est.client.subtotal", { title: r.title })), money(r.cents)] };
      return row(r.i, r.depth);
    });
    const st = doc!.settings;
    // #4319 PR-3 (CRM review: «9.5 % without a word reads as a mistake»): a tax on some groups only names them and its base
    const rate = ppmToPctText(taxRatePpm(st.tax));
    const taxed = LINE_GROUPS.filter((g) => st.tax.groups[g]);
    const taxLabel =
      taxed.length === LINE_GROUPS.length
        ? t("ue.taxLine", { rate })
        : t("est.pdf.taxOn", {
            rate,
            what: taxed.map((g) => t(`est.pdf.taxGroup.${g}` as DictKey)).join(` ${t("est.pdf.and")} `),
            base: money(sumCents([tot.taxableSub, -tot.taxableDisc])),
          });
    // v7: «Totals» — the subtotal only when a discount or a tax stands between it and the total; the deposit is in the key block
    const sums = `<section class="block">${sumsList(
      [
        ...(tot.discount || tot.tax ? [{ label: t("ue.subtotal"), value: money(tot.subtotal) }] : []),
        ...(tot.discount ? [{ label: t("ue.discount"), value: `−${money(tot.discount)}` }] : []),
        ...(tot.tax ? [{ label: taxLabel, value: money(tot.tax) }] : []),
        { label: t("ue.total"), value: money(tot.total), grand: true },
      ],
      `<h2>${esc(t("doc.totals"))}</h2>`,
    )}</section>`;
    // the option's name only when there is a choice between options (one option: its name says nothing — design review)
    const title = options.length > 1 && chosen.length > 1 ? `${o.name}${o.recommended ? ` · ${t("ue.recommended")}` : ""}` : chosen.length === 1 && options.length > 1 ? o.name : t("doc.work");
    return block(title, sheetTable({ cols, head, rows, num: cols.length - 1 }), "flow") + sums;
  });
  const a = p.approval;
  const company = p.company.name || APP_NAME;
  // the key block: one option — its total; several (none chosen yet) — from the lowest to the highest
  const lo = Math.min(...totals.map((x) => x.total));
  const hi = Math.max(...totals.map((x) => x.total));
  const one = totals.length === 1 ? totals[0]! : undefined;
  // a signed option no longer in the document (deleted after signing): the signed total, never «0 options»
  const fig = one ? money(one.total) : totals.length ? `${money(lo)} – ${money(hi)}` : money(a?.totalCents ?? 0);
  // the deposit — the engine's (`optionTotals`), one number on the paper; signed: due, or paid (a mark and a word)
  const depositLine = one?.deposit
    ? p.depositPaid
      ? stateLine("ok", t("doc.depositPaid"))
      : `<div class="due">${withBold((amount) => t("doc.depositOnSigning", { amount }), money(one.deposit))}</div>`
    : "";
  const keyLines = a
    ? stateLine("ok", t("doc.signedBy", { date: day(a.signedAt), name: a.signerName })) + depositLine
    : [
        p.validUntil ? withBold((date) => t("doc.validUntil", { date }), day(p.validUntil)) : "",
        one?.deposit ? withBold((amount) => t("doc.depositOnSigning", { amount }), money(one.deposit)) : "",
      ]
        .filter(Boolean)
        .join(" &nbsp;·&nbsp; ")
        .replace(/^(.+)$/, `<div class="due">$1</div>`) +
      goLine(t("doc.reviewSign"), opts.signUrl).replace("</a></div>", `</a>${one ? ` &nbsp;·&nbsp; ${esc(t("doc.orSignBelow"))}` : ""}</div>`);
  const key = keyBlock({ label: one || !totals.length ? t("doc.estTotal") : t("doc.optionsN", { n: totals.length }), fig, lines: keyLines });
  // #2215 (founder 02.12): the signature as drawn — the same ink as the field
  const sigSvg = (path: string) => signatureSvg(fitSignature(path), P.ink, SIG_BOX, { w: 200, h: 80 });
  // E2b-2: the employee signs in their own name «for the company», with the title and the HIS number when given
  const cs = p.countersign;
  const sig = (svg: string, date: string, under: string, dateLabel: string) =>
    `<div class="sig"><div class="ln">${svg}</div><div class="ln">${esc(date)}</div><div class="s">${under}</div><div class="s">${esc(dateLabel)}</div></div>`;
  const signatures = `<div class="sigs">${sig(
    a?.signature ? sigSvg(a.signature) : "",
    a ? day(a.signedAt) : "",
    esc(t("doc.clientSig", { name: a?.signerName ?? p.customer.name })),
    t("portal.date"),
  )}${sig(
    // signed by the company without a drawn signature (in their name): the name stands in the line, never an empty line
    cs ? (cs.signature ? sigSvg(cs.signature) : `<span class="b">${esc(cs.signerName)}</span>`) : "",
    cs ? day(cs.signedAt) : "",
    [cs ? [cs.signerName, cs.signerTitle].filter(Boolean).join(", ") : "", t("doc.forCompany", { company }), cs?.his ? t("est.pdf.his", { n: cs.his }) : ""]
      .filter(Boolean)
      .map(esc)
      .join("<br>"),
    t("portal.date"),
  )}</div>`;
  const how = (onSite: boolean) =>
    `${t("est.pdf.eSignature")}${onSite ? ` · ${a?.deviceUser ? t("est.pdf.onSiteDevice", { name: a.deviceUser }) : t("est.pdf.onSite")}` : ""}`;
  const record = a
    ? block(
        t("est.pdf.record"),
        sheetTable({
          cols: ["", "", ""],
          head: [t("est.pdf.signer"), t("est.pdf.when"), t("est.pdf.how")],
          num: 0,
          rows: [
            { cells: [esc(`${t("est.pdf.customer")}: ${a.signerName}`), esc(`${day(a.signedAt)} ${time(a.signedAt)}`), esc(how(a.channel === "on_site"))] },
            ...(cs ? [{ cells: [esc(`${t("est.pdf.contractor")}: ${cs.signerName}`), esc(`${day(cs.signedAt)} ${time(cs.signedAt)}`), esc(how(false))] }] : []),
          ],
        }),
      )
    : "";
  const total = one ? money(one.total) : "";
  const note = typeof doc?.note === "string" && doc.note.trim() ? block(t("est.doc.notes"), `<div class="txt">${esc(doc.note)}</div>`) : "";
  // #1304 / #4876: «Terms» — the company's own text only, before the signatures, in the document's own font
  const terms = p.terms.trim() ? block(t("est.doc.terms"), `<div class="txt">${esc(p.terms)}</div>`) : "";
  // several options and no choice yet (CRM review): on paper the client ticks the one they accept — the line names what is signed
  const ticks =
    !total && totals.length > 1
      ? `<p>${esc(t("doc.acceptOne"))}</p>${totals.map((x) => `<div class="pick"><span class="box"></span>${esc(x.name)} — <b>${money(x.total)}</b></div>`).join("")}`
      : "";
  const approval = block(t("doc.approval"), (total ? `<p>${withBold((amount) => t("doc.accept", { amount }), total)}</p>` : ticks) + signatures);
  // #1324: the end — notes, terms, the signatures, the record — stays together, never split from the signatures
  const end = `<div class="end">${note}${terms}${approval}${record}</div>`;
  const place = mapLink([p.property.address, p.property.city]);
  return sheetPage({
    lang: opts.lang,
    kind: t("portal.estimate"),
    number: p.number,
    // «Valid until» only while it matters — in the key block; the date issued here
    dateLine: t("doc.issuedEst", { date: day(p.sentAt ?? new Date().toISOString()) }),
    company: p.company,
    pageLabel: docPageLabel(t),
    small: Math.max(P.doc.fontPt.small, P.contract.minPt),
    blocks: [
      key,
      parties([
        [t("doc.preparedFor"), [esc(p.customer.name), [telLink(p.customer.phone), mailLink(p.customer.email)].filter(Boolean).join(" &nbsp;·&nbsp; ")].filter(Boolean).join("<br>")],
        ...(p.title || place ? ([[t("doc.job"), [p.title ? esc(p.title) : "", place].filter(Boolean).join("<br>")]] as [string, string][]) : []),
      ]),
      ...works,
      end,
      pagesHtml(doc?.pages, { photos: opts.photos, head: { company: p.company.name, doc: [t("portal.estimate"), p.number].filter(Boolean).join(" ") } }),
    ],
  });
}

/** #4852 (code review): «Review and sign online» only while the client can sign there — sent or viewed, not past «valid until»
 *  (a calendar day of the company); a draft's link is not published, a declined / expired / signed one leads nowhere to sign */
export function canSignOnline(e: { status: string; validUntil?: string }, today: string): boolean {
  return (e.status === "sent" || e.status === "viewed") && !(e.validUntil && e.validUntil < today);
}

/** #5381: the client's page has a PDF — not while the estimate is being updated: what is on the phone then was not sent, and the version sent
 *  before is not to be signed any more */
export const portalHasPdf = (status: string): boolean => status !== "draft";

/** «EST-0012 Smith» — the estimate number and the client's last name; no characters a file system refuses. */
export function estimateFileName(p: Pick<PortalData, "number" | "customer">): string {
  const last = p.customer.name.trim().split(/\s+/).pop() ?? "";
  return [p.number, last].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim() || "Estimate";
}

/**
 * Save/share the PDF (phone). The web: the document view (#4821, DS Б11) — nothing prints by itself, «Печать / PDF» is a press
 * inside it, in the document's own language (rule 7).
 */
export async function saveEstimatePdf(raw: string, fileName: string, /** #5378: `/p/` — the view's buttons in the client's language */ viewerLang?: DocLang): Promise<void> {
  // #4852: a v7 document gets its own font (Inter) at this moment — the document's HTML stays a pure function of the data
  const html = await withDocFonts(raw);
  if (Platform.OS === "web") {
    showDocument({ html, title: fileName, ...(viewerLang ? { lang: viewerLang } : null) });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, ...A4_PT });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: fileName });
}

/**
 * «Открыть» a document — to LOOK at it first (founder 18.11, #2157: «Нажимаю „Открыть“ — он сразу предлагает их
 * отправить»). A phone: the system's document view (expo-print `printAsync` — the pages to scroll and zoom; send, save or
 * print from there by its own share button); `page` — the sheet's own size in points, margins 0. The web: the browser's
 * document view (#4821, founder 19.12: «я пытаюсь открыть документ он сразу хочет его печатать») — the sheet, «Печать / PDF»
 * inside. Sending the file at once stays `saveEstimatePdf` («Отправить»).
 */
export async function openPdfPreview(raw: string, fileName: string, page?: { width: number; height: number }): Promise<void> {
  const html = await withDocFonts(raw);
  if (Platform.OS === "web") return showDocument({ html, title: fileName, page: page ? { wMm: page.width * MM_PER_PT, hMm: page.height * MM_PER_PT } : undefined });
  await Print.printAsync(page ? { html, width: page.width, height: page.height, margins: { top: 0, bottom: 0, left: 0, right: 0 } } : { html, ...A4_PT });
}
