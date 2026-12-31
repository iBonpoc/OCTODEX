/**
 * #4852 (DS §19.2б): the documents' one look, v7 — a stack of titled blocks read top to bottom: 1 header · 2 ONE key block ·
 * 3 who and where · 4 work · 5 totals · 6 how to pay / notes · 7 footer. Every number from `print.doc` (`--print-doc-*`).
 * No buttons: the PDF is one file for the screen and for paper — an online action is a text line with a link. Phone → `tel:`,
 * email → `mailto:`, address → the maps; on paper they are plain text (only the online action is underlined).
 * Two families: the client one (estimate, invoice, receipt, change order, credit memo) — the brand colour only in the key
 * block's tint; the work one (purchase order, work order) — black on white. The documents move here one by one (#4852 PR2 the
 * invoice and the receipt → PR3 the estimate → PR4 the work family → PR5 change order and credit memo → #4914 a module's drawing);
 * the old `docPage` / `docCss` / `docBlocks` are gone (#4914 step 2), the showcase shows `sheetPage` too.
 */
import { print as P } from "@octo/design-tokens";
import type { PortalData } from "@/cloud/portal";
import { licenseLine } from "@/cloud/portal";
import { APP_NAME } from "@/config/product";
import { photoCss } from "./photoPage";

/** where the font faces go in a document's stylesheet — `withDocFonts` (docFonts.ts) puts Inter in when the document is shown or
 *  saved; the document itself stays free of the app's runtime */
export const DOC_FONTS_MARK = "/*doc-fonts*/";
/** the font stack of every document (DS §19.2б п.1) */
export const DOC_FONT_STACK = `"Inter", -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`;

const D = P.doc;
const mm = (n: number) => `${n}mm`;
const pt = (n: number) => `${n}pt`;

export const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/* ---------- links (DS §19.2б п.4) ---------- */
/** a phone as `tel:` — US numbers get +1; any other text stays plain */
export function telLink(phone?: string): string {
  if (!phone?.trim()) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return esc(phone);
  const e164 = phone.trim().startsWith("+") ? `+${digits}` : digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith("1") ? `+${digits}` : digits;
  return `<a href="tel:${e164}">${esc(phone.trim())}</a>`;
}
/** an email as `mailto:`; the line may break after «@» */
export function mailLink(email?: string): string {
  if (!email?.trim()) return "";
  const e = email.trim();
  return `<a href="mailto:${esc(encodeURI(e))}">${esc(e).replace("@", "@<wbr>")}</a>`;
}
/** an address as a link to the maps (a phone offers its map apps) */
export function mapLink(parts: (string | undefined)[], sep = ", "): string {
  const lines = parts.map((p) => p?.trim()).filter(Boolean) as string[];
  if (!lines.length) return "";
  return `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(lines.join(", "))}">${lines.map(esc).join(sep)}</a>`;
}
/** a web address as a link */
export function webLink(site?: string): string {
  if (!site?.trim()) return "";
  const s = site.trim();
  const href = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  return `<a href="${esc(href)}">${esc(s.replace(/^https?:\/\//i, ""))}</a>`;
}
/** the online action: «Pay online: gorix.app/p/7KQ2M» — the shown text without the scheme */
export function goLine(label: string, url?: string): string {
  if (!url || !/^https:\/\/[^\s"<>]+$/i.test(url)) return "";
  return `<div class="go">${esc(label)}: <a href="${esc(url)}">${esc(url.replace(/^https?:\/\//i, ""))}</a></div>`;
}

/** a translated line with one value in bold — «Due by **01/02/2027**» */
export function withBold(line: (v: string) => string, value: string): string {
  const MARK = "\u0001";
  return esc(line(MARK)).replace(MARK, `<b>${esc(value)}</b>`);
}

/* ---------- colour ---------- */
/** the brand colour is typed by the company: only a plain #rgb / #rrggbb reaches the CSS */
export function brandHex(c?: string): string | undefined {
  if (!c) return undefined;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return undefined;
  const h = m[1]!;
  return `#${h.length === 3 ? h.split("").map((x) => x + x).join("") : h}`.toUpperCase();
}
/** the key block's tint: the colour at `doc.tintAlpha` over white paper (DS §19.2б п.2) */
export function tintOf(hex: string, a: number = D.tintAlpha): string {
  const ch = hex.replace("#", "").match(/../g)!.map((x) => parseInt(x, 16));
  return `#${ch.map((v) => Math.round(255 - (255 - v) * a).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/* ---------- the stylesheet ---------- */
export type SheetFamily = "client" | "work";

/** the one stylesheet of the v7 documents; `small` — an estimate keeps `contract.minPt` (PR3); a drawing over the photo of the house (photoPage.ts) — a client's page only */
export function sheetCss({ tint, family = "client", small = D.fontPt.small, pageLabel, footText = "" }: { tint: string; family?: SheetFamily; small?: number; pageLabel: [string, string, string]; footText?: string }): string {
  const work = family === "work";
  const ink = work ? D.work.ink : P.ink;
  const mut = work ? D.work.ink : D.mut;
  const line = work ? D.work.ink : D.line;
  const fill = work ? D.work.fill : D.fill;
  const ok = work ? D.work.ink : P.okText;
  const bad = work ? D.work.ink : D.bad;
  const pg = D.page;
  const C = D.colMm;
  // a CSS string: quotes and backslashes escaped, «<» as \3C (a company name never closes the <style>), one line (a form feed ends a CSS line too)
  const str = (v: string) => `"${v.replace(/[\\"]/g, "\\$&").replace(/</g, "\\3C ").replace(/[\r\n\f]+/g, " ")}"`;
  const [before, middle, after] = pageLabel;
  // where the right half of the page starts: the content width (A4 less the side margins) split by the column gap
  const half = (P.page.wMm - 2 * pg.sideMm + D.colGapMm) / 2;
  return `${DOC_FONTS_MARK}
@page { size: ${P.page.wMm}mm ${P.page.hMm}mm; margin: ${mm(pg.topMm)} ${mm(pg.sideMm)} ${mm(pg.bottomMm)};
  @bottom-left { content: ${str(footText)}; vertical-align: top; font: 400 ${pt(small)}/1 ${DOC_FONT_STACK}; color: ${mut}; }
  @bottom-right { content: ${str(before)} counter(page) ${str(middle)} counter(pages) ${str(after)}; vertical-align: top; font: 400 ${pt(small)}/1 ${DOC_FONT_STACK}; color: ${mut}; } }
* { box-sizing: border-box; }
html { background: ${P.paper}; }
body { margin: 0; font-family: ${DOC_FONT_STACK}; font-size: ${pt(D.fontPt.body)}; line-height: ${D.lineHeight}; color: ${ink}; background: ${P.paper}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { html body.sheet { padding: ${mm(pg.topMm)} ${mm(pg.sideMm)} ${mm(pg.bottomMm)}; } }
a { color: inherit; text-decoration: none; }
a[href^="tel:"] { white-space: nowrap; }
p { margin: 0; }
h1, h2 { margin: 0; font-weight: 600; }
.n, td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.s { font-size: ${pt(small)}; color: ${mut}; }
.b { font-weight: 600; }
.nw { white-space: nowrap; }
.frame { width: 100%; border-collapse: collapse; }
.frame > tbody > tr > td, .frame > tfoot > tr > td { padding: 0; border: 0; }
.frame > tbody > tr, .frame > tfoot > tr { break-inside: auto; page-break-inside: auto; }
.frame > tfoot { display: table-footer-group; }
.room { height: ${P.block.footReservePt}pt; }
.foot { position: fixed; bottom: 0; left: 0; right: 0; font-size: ${pt(small)}; color: ${mut}; }
/* DS §19.2б п.7: «company · kind number» and «Page N of M» on one line. Chromium (the web, Android) draws both in the page's
   margin — the fixed line is hidden there; iOS WebKit (expo-print) draws no margin boxes and keeps the fixed line */
@supports (-webkit-app-region: drag) { @media print { .foot { display: none; } .room { height: 0; } } }
.top { display: grid; grid-template-columns: 1fr auto; column-gap: ${mm(D.headGapMm)}; align-items: start; padding-bottom: ${mm(D.headPadMm)}; border-bottom: ${work ? `${pt(D.work.headRulePt)} solid ${ink}` : `${pt(D.rulePt)} solid ${line}`}; }
.who { display: flex; gap: ${mm(D.logoGapMm)}; align-items: flex-start; min-width: 0; }
.logo { width: ${mm(D.logoMm)}; height: ${mm(D.logoMm)}; object-fit: contain; flex: none; }${work ? "\n.logo { filter: grayscale(100%); }" : ""}
.co { font-size: ${pt(D.fontPt.heading)}; }
.doc { text-align: right; }
.doc h1 { font-size: ${pt(D.fontPt.title)}; line-height: 1; }
.doc .no { font-weight: 600; margin-top: ${mm(D.keyFactsGapMm)}; }
.block { margin-top: ${mm(D.blockTopMm)}; padding-top: ${mm(D.blockPadMm)}; border-top: ${pt(D.rulePt)} solid ${line}; break-inside: avoid; page-break-inside: avoid; }
.block.flow { break-inside: auto; page-break-inside: auto; }
.block h2 { font-size: ${pt(D.fontPt.heading)}; margin-bottom: ${mm(D.headingGapMm)}; break-after: avoid; page-break-after: avoid; }
.top + .block, .key + .block { border-top: 0; padding-top: 0; }
.key { margin-top: ${mm(D.blockTopMm)}; padding: ${mm(D.keyPadVMm)} ${mm(D.keyPadHMm)}; background: ${work ? D.work.tint : tint}; border-radius: ${mm(D.keyRadiusMm)}; display: grid; grid-template-columns: 1fr auto; column-gap: ${mm(D.headGapMm)}; align-items: center; break-inside: avoid; page-break-inside: avoid; }
.key .fig { font-size: ${pt(D.fontPt.title)}; font-weight: 600; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; }
.key .act { text-align: center; }
.key .act .fig { font-size: ${pt(D.fontPt.heading)}; }
.facts { display: flex; gap: ${mm(D.headGapMm)}; margin-top: ${mm(D.keyFactsGapMm)}; }
.due { margin-top: ${mm(D.keyFactsGapMm)}; }
.go { margin-top: ${mm(D.headingGapMm)}; }
.go a { font-weight: 600; text-decoration: underline; text-decoration-thickness: ${pt(D.linkPt)}; text-underline-offset: ${mm(D.linkOffsetMm)}; }
.state { font-weight: 600; margin-top: ${mm(D.keyFactsGapMm)}; }
.state svg { width: 1em; height: 1em; vertical-align: middle; margin-right: ${mm(D.keyFactsGapMm)}; }
.state.ok { color: ${ok}; } .state.bad { color: ${bad}; }
.two { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${mm(D.colGapMm)}; }
.two > div { min-width: 0; overflow-wrap: anywhere; }
table.t { width: 100%; border-collapse: collapse; table-layout: fixed; }
.t col.q { width: ${mm(C.qty)}; } .t col.sku { width: ${mm(C.sku)}; } .t col.rc { width: ${mm(C.received)}; } .t col.c { width: ${mm(C.check)}; } .t col.p { width: ${mm(C.price)}; } .t col.a { width: ${mm(C.amount)}; } .t col.dt { width: ${mm(C.date)}; }
.t thead { display: table-header-group; }
.t th { background: ${fill}; font-size: ${pt(small)}; font-weight: 600; text-align: left; padding: ${mm(D.cellPadHeadMm)} ${mm(D.cellPadHMm)}; color: ${ink};${work ? ` border-top: ${pt(D.work.tableRulePt)} solid ${ink}; border-bottom: ${pt(D.work.tableRulePt)} solid ${ink};` : ""} }
.t th.n { text-align: right; }
.t td { padding: ${mm(D.cellPadMm)} ${mm(D.cellPadHMm)}; border-bottom: ${pt(D.rulePt)} solid ${line}; vertical-align: top; overflow-wrap: anywhere; }
.t tbody:last-child tr:last-child td { border-bottom: 0; }
.t tr { break-inside: avoid; page-break-inside: avoid; }
.t .sub td, .t .tot td { font-weight: 600; }
.t .grp { break-after: avoid; page-break-after: avoid; }
.t .grp td { font-weight: 600; padding-top: ${mm(D.headingGapMm)}; border-bottom: ${pt(D.strongRulePt)} solid ${ink}; }
.t .d1 td:first-child { padding-left: ${mm(D.cellPadHMm * 2)}; }
.t .d { font-size: ${pt(small)}; color: ${mut}; margin-top: ${mm(D.linkOffsetMm)}; }
.t .tot td:first-child { text-align: right; }
.t .out td { color: ${mut}; }
.t .me td { font-weight: 600; background: ${work ? D.work.tint : tint}; }
.t .tag { font-size: ${pt(small)}; font-weight: 600; margin-left: ${mm(D.headingGapMm)}; }
.sums { display: grid; grid-template-columns: 1fr ${mm(D.sumsMm)}; column-gap: ${mm(D.colGapMm)}; align-items: start; margin-top: ${mm(D.blockPadMm)}; break-inside: avoid; page-break-inside: avoid; }
.sums dl { margin: 0; display: grid; grid-template-columns: 1fr auto; }
.sums dt, .sums dd { padding: ${mm(D.cellPadMm)} 0; border-bottom: ${pt(D.rulePt)} solid ${line}; margin: 0; }
.sums dd { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; padding-left: ${mm(D.cellPadHMm)}; }
.sums .g { font-size: ${pt(D.fontPt.heading)}; font-weight: 600; border-bottom: 0; border-top: ${pt(D.strongRulePt)} solid ${ink}; padding-top: ${mm(D.headingGapMm)}; }
.pay { display: grid; grid-template-columns: ${mm(D.payColMm)} 1fr; column-gap: ${mm(D.colGapMm)}; }
.pay.noqr { grid-template-columns: 1fr; }
.qr { width: ${mm(D.qrMm)}; height: ${mm(D.qrMm)}; display: block; margin-bottom: ${mm(D.headingGapMm)}; }
.ways { margin: 0; display: grid; grid-template-columns: ${mm(D.wayLabelMm)} 1fr; align-content: start; }
.ways dt, .ways dd { margin: 0; padding: ${mm(D.cellPadMm)} 0; border-bottom: ${pt(D.rulePt)} solid ${line}; overflow-wrap: anywhere; }
.ways dt { font-weight: 600; }
.ways dt:first-of-type, .ways dt:first-of-type + dd { padding-top: 0; }
.ways dt:last-of-type, .ways dd:last-of-type { border-bottom: 0; }
.txt { white-space: pre-line; overflow-wrap: anywhere; }
.end { break-inside: avoid; page-break-inside: avoid; }
.sigs { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${mm(D.colGapMm)}; align-items: start; margin-top: ${mm(D.headingGapMm)}; break-inside: avoid; page-break-inside: avoid; }
.sig { display: grid; grid-template-columns: 1fr ${mm(D.sigDateMm)}; column-gap: ${mm(D.logoGapMm)}; align-items: start; }
.sig .ln { height: ${mm(D.sigLineMm)}; border-bottom: ${pt(D.rulePt)} solid ${ink}; display: flex; align-items: flex-end; }
.sig .ln svg { height: 100%; width: auto; }
.sig .s { margin-top: ${mm(D.linkOffsetMm)}; }
.pick { margin-top: ${mm(D.headingGapMm)}; }
/* the purchase order — one grid (DS §19.2б п.6): no side padding, so Item / SKU start on the lines of the blocks above; the
   gap is on the right of each cell, the «Received» box column as wide as its word */
table.flush th, table.flush td { padding-left: 0; padding-right: ${mm(D.cellPadHMm)}; }
table.flush th:last-child, table.flush td:last-child { padding-right: 0; }
table.flush td.n:first-child { white-space: normal; }
table.po col.rc { width: ${mm(C.received + D.cellPadHMm * 2)}; }
/* Qty and Item together end where the right half of the page starts — the SKU column stands on the line of the right-hand block above */
table.po col.it { width: ${mm(half - C.qty)}; }
/* issue 4985: with prices (always now) the Price and Amount columns take the room — the item column gives it up, the «Pack» word keeps its width */
table.po.priced col.it { width: auto; }
/* the work family: lines to write on by hand (the purchase order's «Received») */
.recv { display: grid; grid-template-columns: 1fr 1fr; column-gap: ${mm(D.colGapMm)}; row-gap: ${mm(D.blockTopMm)}; }
.recv .ln { height: ${mm(D.sigLineMm)}; border-bottom: ${pt(D.rulePt)} solid ${ink}; }
.recv .full { grid-column: 1 / -1; }
.recv .s { margin-top: ${mm(D.linkOffsetMm)}; }
.box svg { display: block; width: 100%; height: 100%; }
.box { display: inline-block; box-sizing: border-box; width: ${mm(D.boxMm)}; height: ${mm(D.boxMm)}; border: ${pt(D.rulePt)} solid ${ink}; vertical-align: middle; margin-right: ${mm(D.headingGapMm)}; }
.changed { font-weight: 600; margin-bottom: ${mm(D.headingGapMm)}; }
/* a module's pages at the end (docPages.ts pagesHtml: its drawing and its tables) — the same table look as the sheet's */
.attach h2 { font-size: ${pt(D.fontPt.heading)}; margin-bottom: ${mm(D.headingGapMm)}; }
.attach .note { margin-top: ${mm(D.headingGapMm)}; }
.attach table { width: 100%; border-collapse: collapse; margin-top: ${mm(D.blockPadMm)}; }
.attach thead { display: table-header-group; }
.attach th { background: ${fill}; font-size: ${pt(small)}; font-weight: 600; text-align: left; padding: ${mm(D.cellPadHeadMm)} ${mm(D.cellPadHMm)}; color: ${ink};${work ? ` border-top: ${pt(D.work.tableRulePt)} solid ${ink}; border-bottom: ${pt(D.work.tableRulePt)} solid ${ink};` : ""} }
.attach td { padding: ${mm(D.cellPadMm)} ${mm(D.cellPadHMm)}; border-bottom: ${pt(D.rulePt)} solid ${line}; vertical-align: top; overflow-wrap: anywhere; }
.attach tr { break-inside: avoid; page-break-inside: avoid; }
.attach .grp td { font-weight: 600; border-bottom: ${pt(D.strongRulePt)} solid ${ink}; }
.attach .r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
${work ? "" : photoCss(small)}
@media screen { html body.sheet .foot { position: static; margin-top: ${mm(D.blockTopMm)}; } }`;
}

/* ---------- blocks ---------- */
const OK_MARK = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
const BAD_MARK = `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5 2.6v3.1" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="7.4" r="0.7" fill="currentColor"/></svg>`;
/** a status as a mark and a word (DS §19.2б п.5) — «paid» ok, «overdue» bad */
export const stateLine = (kind: "ok" | "bad", text: string) => `<div class="state ${kind}">${kind === "ok" ? OK_MARK : BAD_MARK}${esc(text)}</div>`;

/** 2 · the key block: a small label, the big figure, lines under it; `act` — the right column (the receipt's balance) */
export const keyBlock = ({ label, fig, lines = "", act = "" }: { label: string; fig: string; lines?: string; act?: string }) =>
  `<section class="key"><div><div class="s">${esc(label)}</div><div class="fig">${esc(fig)}</div>${lines}</div>${act ? `<div class="act">${act}</div>` : ""}</section>`;
/** small facts in a row under the figure: label over value */
export const facts = (pairs: [string, string][]) =>
  `<div class="facts">${pairs.map(([k, v]) => `<div><div class="s">${esc(k)}</div><div class="b">${esc(v)}</div></div>`).join("")}</div>`;

/** a titled block; `html` is already safe */
export const block = (title: string, html: string, cls = "") => `<section class="block${cls ? ` ${cls}` : ""}"><h2>${esc(title)}</h2>${html}</section>`;
/** 3 · who and where — two titled columns; each column's html is already safe */
export const parties = (cols: [string, string][]) =>
  `<section class="block two">${cols.map(([title, html]) => `<div><h2>${esc(title)}</h2>${html}</div>`).join("")}</section>`;

export interface SheetRow {
  /** cells' html, already safe */
  cells: string[];
  /** sub — a sum line of the table; tot — its total, the label on the right over the figures; out — not counted; me — this one */
  kind?: "sub" | "tot" | "out" | "me" | "grp" | "d1" | "out d1";
}
/** 4 · a table: a filled header row, lines between rows; `cols` — the `<col>` classes (""= the flexible one); `num` — how many
 *  trailing columns are numbers (they and their headers stand on the right) */
export function sheetTable({ cols, head, rows, num, numCols, cls }: { cols: string[]; head: string[]; rows: SheetRow[]; num: number; numCols?: number[]; cls?: string }): string {
  // `numCols` — the number columns by place, when they are not the last ones (the purchase order's Qty is the first)
  const isNum = (i: number, n: number) => (numCols && n === cols.length ? numCols.includes(i) : i >= n - num);
  const th = head.map((h, i) => `<th${isNum(i, head.length) ? ` class="n"` : ""}>${esc(h)}</th>`).join("");
  const tr = rows
    .map((r) => {
      // a row with fewer cells (a group's name, a subtotal) — its first cell spans the columns it leaves out
      const span = cols.length - r.cells.length + 1;
      const td = (c: string, i: number) => `<td${i === 0 && span > 1 ? ` colspan="${span}"` : ""}${isNum(i, r.cells.length) && r.kind !== "grp" && !(r.kind === "tot" && i === 0) ? ` class="n"` : ""}>${c}</td>`;
      return `<tr${r.kind ? ` class="${r.kind}"` : ""}>${r.cells.map(td).join("")}</tr>`;
    })
    .join("");
  // a table whose header says nothing (a checklist: a box and a line) has none
  const thead = head.some(Boolean) ? `<thead><tr>${th}</tr></thead>` : "";
  return `<table class="t${cls ? ` ${cls}` : ""}"><colgroup>${cols.map((c) => (c ? `<col class="${c}">` : "<col>")).join("")}</colgroup>${thead}<tbody>${tr}</tbody></table>`;
}
/** 5 · totals on the right: label and figure; the last `grand` — bigger, a line above; `nw` — the document number at the end of the label never breaks at its hyphen */
export function sumsList(rows: { label: string; value: string; grand?: boolean; nw?: boolean }[], left = ""): string {
  const dl = rows.map((r) => `<dt${r.grand ? ` class="g"` : ""}>${r.nw ? esc(r.label).replace(/\S+-\S+$/, `<span class="nw">$&</span>`) : esc(r.label)}</dt><dd${r.grand ? ` class="g"` : ""}>${esc(r.value)}</dd>`).join("");
  return `<div class="sums"><div>${left}</div><dl>${dl}</dl></div>`;
}
/** 6 · how to pay: the QR of the pay link on the left (only when there is a link), every other way as a row on the right */
export function howToPay({ title, qr, payUrl, qrTitle, qrHint, ways }: { title: string; qr?: string; payUrl?: string; qrTitle: string; qrHint: string; ways: [string, string][] }): string {
  const left = qr && payUrl && /^https:\/\//i.test(payUrl)
    ? `<div><a href="${esc(payUrl)}">${qr}</a><div class="b">${esc(qrTitle)}</div><a href="${esc(payUrl)}">${esc(payUrl.replace(/^https?:\/\//i, ""))}</a><div class="s">${esc(qrHint)}</div></div>`
    : "";
  if (!left && !ways.length) return "";
  const dl = ways.length ? `<dl class="ways">${ways.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>` : "<div></div>";
  return block(title, `<div class="pay${left ? "" : " noqr"}">${left}${left || ways.length ? dl : ""}</div>`);
}

/* ---------- the page ---------- */
export interface SheetInput {
  lang: string;
  /** «Invoice» */
  kind: string;
  /** «INV-0214» */
  number?: string;
  /** «Issued 11/30/2026» */
  dateLine: string;
  company: PortalData["company"];
  /** the blocks, already safe html, in order (the key block first) */
  blocks: string[];
  /** «Page {n} of {m}» split around the two numbers */
  pageLabel: [string, string, string];
  family?: SheetFamily;
  /** the small text size — an estimate is a contract: not below `contract.minPt` (#1324) */
  small?: number;
}

/** the company's one phone on a document: its own, else the first contact's — the header and «Questions» show the same number */
export const companyPhone = (c: Pick<PortalData["company"], "phone" | "contacts">): string | undefined => c.phone || c.contacts.find((x) => x.phone)?.phone;

/** 1 · the header: logo and company (address · phone, email · site · licence — each a link), the document's name, number, date */
function header(c: PortalData["company"], kind: string, number: string | undefined, dateLine: string): string {
  const logo = c.logo && c.logo.startsWith("data:image/") ? `<img class="logo" src="${esc(c.logo)}" alt="">` : "";
  // DS §19.2б п.2: address · phone · email · licence — the company's one phone, no person's name
  const first = [mapLink([c.address]), telLink(companyPhone(c))].filter(Boolean);
  const second = [mailLink(c.email), webLink(c.website), ...c.licenses.map((l) => esc(licenseLine(l)))].filter(Boolean);
  const lines = [first, second].filter((l) => l.length).map((l) => l.join(" &nbsp;·&nbsp; ")).join("<br>");
  return `<header class="top">
<div class="who">${logo}<div><div class="co b">${esc(c.name || APP_NAME)}</div>${lines ? `<div class="s">${lines}</div>` : ""}</div></div>
<div class="doc"><h1>${esc(kind)}</h1>${number ? `<div class="no">${esc(number)}</div>` : ""}<div class="s">${esc(dateLine)}</div></div>
</header>`;
}

/** One v7 page: the header, the blocks, the footer «company · kind number» on every sheet (a fixed line — iOS prints no page
 *  margin boxes) and «Page N of M» in the page margin where the print engine draws it (Chromium). */
export function sheetPage(x: SheetInput): string {
  const brand = brandHex(x.company.color);
  const tint = tintOf(brand ?? P.ink);
  const title = [x.kind, x.number].filter(Boolean).join(" ");
  const foot = [x.company.name || APP_NAME, title].filter(Boolean).join("  ·  ");
  return `<!doctype html><html lang="${esc(x.lang)}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
${sheetCss({ tint, family: x.family, pageLabel: x.pageLabel, small: x.small, footText: foot })}
</style></head><body class="sheet">
<table class="frame"><tfoot><tr><td><div class="room"></div></td></tr></tfoot><tbody><tr><td>
${header(x.company, x.kind, x.number, x.dateLine)}
${x.blocks.filter(Boolean).join("\n")}
</td></tr></tbody></table>
<div class="foot">${esc(foot)}</div>
</body></html>`;
}
