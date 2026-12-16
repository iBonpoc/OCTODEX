/**
 * #4319 (founder 13.12.2026: «все документы по одному шаблону — да»): the blocks every printed document is built of — the
 * work order, the estimate, the invoice, the receipt, the purchase order, the change order, the credit note, a module's drawing.
 * The page itself (the company's header, the footer, the page number, the style) — `docPage` in `docPdf.ts`; the look of every
 * block — its one stylesheet `docCss` from the `print` tokens (DS §19.2 «Блоки документа»). A document is a list of blocks:
 * a new style changes all of them at once.
 *
 * Every text here is plain text and is escaped; nothing is translated here — the document passes words in the CLIENT's
 * language (rule 7). Money comes formatted by the caller through the engine (rule 8).
 */
import { esc } from "@/features/docPdf";

/** «Client / Address / Job» side by side: a label and its lines. An empty card (no lines) is left out. */
export interface DocCard {
  label: string;
  lines: (string | undefined)[];
}
export function docCards(cards: DocCard[]): string {
  const full = cards.map((c) => ({ label: c.label, lines: c.lines.filter((l): l is string => !!l) })).filter((c) => c.lines.length);
  if (!full.length) return "";
  return `<div class="cards">${full
    .map((c) => `<div class="card"><div class="lbl">${esc(c.label)}</div>${c.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>`)
    .join("")}</div>`;
}

/** a section heading */
export const docSection = (title: string): string => `<h2>${esc(title)}</h2>`;

/** a row of the table: `grp` — a group's heading, `d1` — a line inside a group, `opt` — optional (grey), `opt d1` — optional inside a
 *  group (grey and indented, #4354), `subt` — a subtotal */
export interface DocRow {
  cells: string[];
  /** a quieter line under the row's main text (a line's description) */
  sub?: string;
  /** the column the sub-line goes under (default: the first column with words) */
  subAt?: number;
  kind?: "grp" | "d1" | "opt" | "opt d1" | "subt";
}
/** #4384: the box to tick is DRAWN (a frame `print.block.tickPt`), not a font glyph — the glyph came out as a different size in every font and
 *  was cut on some printers; a ticked one has the check mark drawn in it. */
const tick = (on: boolean): string =>
  `<span class="tick">${on ? `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 5.5 4 8 8.5 2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>` : ""}</span>`;

/** The table of lines. `right` — how many last columns are numbers (right-aligned); the head repeats on every page; `big` — the
 *  paper's main text one step larger (the work order's lines and checklist, ticked by pen — #4295). */
export function docTable({ head, rows, right = 0, big }: { head?: string[]; rows: DocRow[]; right?: number; big?: boolean }): string {
  if (!rows.length) return "";
  const cols = Math.max(head?.length ?? 0, ...rows.map((r) => r.cells.length));
  const cls = (i: number) => (i >= cols - right ? ` class="r"` : "");
  // a box to tick by pen — its own narrow column, the same width in every table of the paper
  const box = (c: string) => c === "☐" || c === "☑";
  const th = head ? `<thead><tr>${head.map((h, i) => `<th${cls(i)}>${esc(h)}</th>`).join("")}</tr></thead>` : "";
  const tr = rows
    .map((r) => {
      // a group's heading spans the whole row
      if (r.kind === "grp" && r.cells.length === 1) return `<tr class="grp"><td colspan="${cols}">${esc(r.cells[0]!)}</td></tr>`;
      // the sub-line goes under the first column that has words (not a check box)
      const main = r.subAt ?? r.cells.findIndex((c) => c.length > 1);
      const cell = (c: string, i: number) => `${esc(c)}${r.sub && i === main ? `<br><span class="mut">${esc(r.sub)}</span>` : ""}`;
      return `<tr${r.kind ? ` class="${r.kind}"` : ""}>${r.cells.map((c, i) => (box(c) ? `<td class="box">${tick(c === "☑")}</td>` : `<td${cls(i)}>${cell(c, i)}</td>`)).join("")}</tr>`;
    })
    .join("");
  return `<table${big ? ` class="big"` : ""}>${th}<tbody>${tr}</tbody></table>`;
}

/** The totals under the table, on the right: `tot` — bold with a rule above, `mut` — grey (paid, less), `due` — a grey label and
 *  the sum in ink (money the client pays at a moment: «Deposit due on signing»). */
export interface DocTotal {
  label: string;
  value: string;
  kind?: "tot" | "mut" | "due";
}
export function docTotals(rows: DocTotal[]): string {
  if (!rows.length) return "";
  return `<table class="sums">${rows
    .map((r) =>
      r.kind === "mut"
        ? `<tr><td class="mut">${esc(r.label)}</td><td class="r mut">${esc(r.value)}</td></tr>`
        : r.kind === "due"
          ? `<tr><td class="mut">${esc(r.label)}</td><td class="r">${esc(r.value)}</td></tr>`
          : `<tr${r.kind === "tot" ? ` class="tot"` : ""}><td>${esc(r.label)}</td><td class="r">${esc(r.value)}</td></tr>`,
    )
    .join("")}</table>`;
}

/** Notes / Terms: a heading and the text as typed (line breaks kept). Empty text — nothing. */
export function docNote(title: string | undefined, text: string | undefined): string {
  if (!text?.trim()) return "";
  return `${title ? docSection(title) : ""}<p class="note">${esc(text.trim())}</p>`;
}

/** #4384: blocks that stay on one page together — the last section and the signatures (the signatures never stand alone on a page) */
export const docKeep = (...blocks: string[]): string => `<div class="keep">${blocks.join("\n")}</div>`;

/** Signatures side by side, never split across pages: a line (with the signature on it, once signed), the label, the name and date under it. */
export interface DocSig {
  label: string;
  /** the signature drawn: markup from `signatureSvg` (built from the stored path, no outside text in it) */
  svg?: string;
  under?: (string | undefined)[];
  /** #4384: the date's OWN line — its word at the line's left, room to write above it (the work order's «Date:») */
  date?: string;
}
export function docSigs(sigs: DocSig[]): string {
  if (!sigs.length) return "";
  return `<div class="sigs">${sigs
    .map((s) => {
      const under = (s.under ?? []).filter((u): u is string => !!u);
      return `<div class="sig"><div class="line">${s.svg ?? ""}</div><div class="mut">${esc(s.label)}</div>${under.map((u) => `<div class="mut">${esc(u)}</div>`).join("")}${s.date ? `<div class="dateline"><span class="mut">${esc(s.date)}</span></div>` : ""}</div>`;
    })
    .join("")}</div>`;
}
