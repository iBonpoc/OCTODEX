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
import { tFor } from "@/i18n/translate";
import { showDocument } from "@/ui/docViewStore";
import type { PortalData } from "@/cloud/portal";
import { isFeetUnit, optionTotals, shownQtyUnit, withAddons } from "./estimateDoc";
import { docDay, docMoney, docPage, docTime, esc, type DocOpts } from "./docPdf";
import { docCards, docNote, docSection, docSigs, docTable, docTotals, type DocRow } from "./docBlocks";
import { pagesHtml } from "./docPages";
import { clientRows } from "./clientLayout";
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
}

export function estimateHtml(p: PortalData, opts: EstimatePdfOpts): string {
  const t = tFor(opts.lang);
  const money = docMoney;
  const tz = p.company.timezone;
  const day = (iso: string) => docDay(iso, tz);
  const time = (iso: string) => docTime(iso, tz);
  const unit = opts.showUnitPrices !== false;
  const doc = p.doc;
  const options = doc?.options ?? [];
  // the choice that counts: the signed one, else the client's on the page, else none (every option, every add-on as an offer)
  const pick = p.approval ? { optionId: p.approval.optionId, addonIds: p.approval.addonIds } : opts.choice;
  const chosen = pick ? options.filter((o) => o.id === pick.optionId) : options;
  const cols = unit ? 4 : 3;
  const pad = (first: string, last: string) => [first, ...Array<string>(cols - 2).fill(""), last];
  const blocks = chosen
    .map((o0) => {
      const o = pick ? withAddons(o0, pick.addonIds) : o0;
      const tot = optionTotals(doc!, o);
      const act = activeLines(o.lines);
      // #4319 PR-3: an add-on the client has not taken says so in words — «optional, not included» — and its sum is «+ $X» (not
      // in the total); a taken one keeps «(add-on)»
      const row = (i: number, depth: 0 | 1): DocRow => {
        const l = act[i]!;
        const out = l.optional && !l.selected;
        // #4370 п.2: a module's «title · props» prints «title (props)»
        const ln = lineTitleInline(l.name);
        const name = out ? `${ln} — ${t("est.pdf.notIncluded")}` : l.optional ? `${ln} (${t("ue.addonChip")})` : ln;
        const qty = shownQtyUnit(l.quantity, l.unit);
        const price = `${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${l.unit}` : ""}`;
        const sum = `${out ? "+ " : ""}${money(tot.lineTotals[i] ?? 0)}`;
        return { cells: unit ? [name, qty, price, sum] : [name, qty, sum], sub: l.description || undefined, kind: out ? (depth ? "opt d1" : "opt") : depth ? "d1" : undefined };
      };
      // sections (when the option has them) with their lines, subsections and subtotals, then «Other items»; else the lines by kind.
      // Every word a person typed is escaped by the blocks; the dictionary's words are the client's language.
      const rows = clientRows(o, doc!.settings, t, p.approval ? "selected" : "all").map((r): DocRow => {
        if (r.type === "group") return { cells: [t(`ue.group.${r.group}` as DictKey)], kind: "grp" };
        if (r.type === "section" || r.type === "other") return { cells: [r.title], kind: "grp" };
        if (r.type === "subtotal") return { cells: pad(t("est.client.subtotal", { title: r.title }), money(r.cents)), kind: "subt" };
        return row(r.i, r.depth);
      });
      const s = doc!.settings;
      // #4319 PR-3 (CRM review: «9.5 % without a word reads as a mistake»): a tax on some groups only names them and its base —
      // «Sales tax 9.5% on materials ($152.84)»; the base is the engine's (the taxed lines less their share of the discount)
      const rate = ppmToPctText(taxRatePpm(s.tax));
      const taxed = LINE_GROUPS.filter((g) => s.tax.groups[g]);
      const taxLabel =
        taxed.length === LINE_GROUPS.length
          ? t("ue.taxLine", { rate })
          : t("est.pdf.taxOn", {
              rate,
              what: taxed.map((g) => t(`est.pdf.taxGroup.${g}` as DictKey)).join(` ${t("est.pdf.and")} `),
              base: money(sumCents([tot.taxableSub, -tot.taxableDisc])),
            });
      const sums = docTotals([
        { label: t("ue.subtotal"), value: money(tot.subtotal) },
        ...(tot.discount ? [{ label: t("ue.discount"), value: `−${money(tot.discount)}` }] : []),
        ...(tot.tax ? [{ label: taxLabel, value: money(tot.tax) }] : []),
        { label: t("ue.total"), value: money(tot.total), kind: "tot" as const },
        ...(tot.deposit ? [{ label: t("est.pdf.depositDue"), value: money(tot.deposit), kind: "due" as const }] : []),
      ]);
      const head = unit ? [t("est.pdf.item"), t("ue.qty"), t("est.pdf.price"), t("ue.total")] : [t("est.pdf.item"), t("ue.qty"), t("ue.total")];
      // the option's name only when there is a choice between options (one option: its name says nothing — design review)
      return (options.length > 1 ? docSection(`${o.name}${o.recommended ? ` · ${t("ue.recommended")}` : ""}`) : "") + docTable({ head, rows, right: cols - 1 }) + sums;
    })
    .join("\n");
  const a = p.approval;
  // #2215 (founder 02.12: «подпись в пдф должна выглядеть так же, рисуется рукой»): the same ink as the field — smoothed, its width
  // from the pen's speed — not one even line
  const sigSvg = (path: string) => signatureSvg(fitSignature(path), P.ink, SIG_BOX, { w: 200, h: 80 });
  const company = p.company.name || APP_NAME;
  // E2b-2: the employee signs in their own name «for the company», with the title and the HIS number when given
  const cs = p.countersign;
  const signatures = docSigs([
    {
      label: t("est.pdf.customer"),
      svg: a?.signature ? sigSvg(a.signature) : undefined,
      under: [a?.signerName ?? p.customer.name, a ? day(a.signedAt) : `${t("portal.date")}:`],
    },
    cs
      ? {
          label: t("est.pdf.contractor"),
          svg: cs.signature ? sigSvg(cs.signature) : undefined,
          under: [[cs.signerName, cs.signerTitle].filter(Boolean).join(", "), t("est.pdf.forCompany", { company }), cs.his ? t("est.pdf.his", { n: cs.his }) : undefined, day(cs.signedAt)],
        }
      : { label: t("est.pdf.contractor"), under: [t("est.pdf.forCompany", { company }), `${t("portal.date")}:`] },
  ]);
  const how = (onSite: boolean) =>
    `${t("est.pdf.eSignature")}${onSite ? ` · ${a?.deviceUser ? t("est.pdf.onSiteDevice", { name: a.deviceUser }) : t("est.pdf.onSite")}` : ""}`;
  const record = a
    ? docSection(t("est.pdf.record")) +
      docTable({
        head: [t("est.pdf.signer"), t("est.pdf.when"), t("est.pdf.how")],
        rows: [
          { cells: [`${t("est.pdf.customer")}: ${a.signerName}`, `${day(a.signedAt)} ${time(a.signedAt)}`, how(a.channel === "on_site")] },
          ...(cs ? [{ cells: [`${t("est.pdf.contractor")}: ${cs.signerName}`, `${day(cs.signedAt)} ${time(cs.signedAt)}`, how(false)] }] : []),
        ],
      })
    : "";
  const title = `${t("portal.estimate")} ${p.number ?? ""}`.trim();
  // #4319 PR-3: three cards — the client, the service address, the job — as every document (DS §19.2а)
  const cards = docCards([
    { label: t("est.pdf.customer"), lines: [p.customer.name, p.customer.phone, p.customer.email] },
    { label: t("est.pdf.address"), lines: [p.property.address, p.property.city] },
    { label: t("est.pdf.job"), lines: [p.title] },
  ]);
  // #1304: «Notes» and «Terms & conditions» under their headings, in the client's language; Terms (the estimate's own text,
  // or the company's default for an older estimate — p.terms) before the signatures, in the document's own font (never the
  // small grey one). #3358 (founder 02.12: «про законы Калифорнии, отказы 3 дня… мы ничего не пишем»): no «Right to cancel» —
  // the contractor writes their own terms.
  const body = [
    cards,
    blocks,
    docNote(t("est.doc.notes"), typeof doc?.note === "string" ? doc.note : undefined),
    docNote(t("est.doc.terms"), p.terms),
    a ? `<p class="ok">✓ ${esc(t("portal.approved"))}</p>` : "",
    signatures,
    record,
    pagesHtml(doc?.pages),
  ].join("\n");
  return docPage({
    title,
    // «Valid until» only while it matters: the client has not signed yet (founder 05.11)
    meta: [`${t("portal.date")}: ${day(p.sentAt ?? new Date().toISOString())}`, ...(p.validUntil && !a ? [`${t("est.pdf.validUntil")}: ${day(p.validUntil)}`] : [])],
    footer: [title, company].join(" · "),
    company: p.company,
    body,
    opts,
    // #1324 (docs/specs/41): an estimate is a contract — no text below 10 pt (print.contract.minPt), in every style
    contract: true,
  });
}

/** «EST-0012 Smith» — the estimate number and the client's last name; no characters a file system refuses. */
export function estimateFileName(p: Pick<PortalData, "number" | "customer">): string {
  const last = p.customer.name.trim().split(/\s+/).pop() ?? "";
  return [p.number, last].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim() || "Estimate";
}

/**
 * Save/share the PDF (phone). The web: the document view (#4821, DS Б11) — nothing prints by itself, «Печать / PDF» is a press
 * inside it, in the document's own language (rule 7).
 */
export async function saveEstimatePdf(raw: string, fileName: string): Promise<void> {
  // #4852: a v7 document gets its own font (Inter) at this moment — the document's HTML stays a pure function of the data
  const html = await withDocFonts(raw);
  if (Platform.OS === "web") {
    showDocument({ html, title: fileName });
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
