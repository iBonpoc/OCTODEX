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

/** a row of the table: `grp` — a group's heading, `d1` — a line inside a group, `opt` — optional (grey), `subt` — a subtotal */
export interface DocRow {
  cells: string[];
  kind?: "grp" | "d1" | "opt" | "subt";
}
/** The table of lines. `right` — how many last columns are numbers (right-aligned); the head repeats on every page. */
export function docTable({ head, rows, right = 0 }: { head?: string[]; rows: DocRow[]; right?: number }): string {
  if (!rows.length) return "";
  const cols = Math.max(head?.length ?? 0, ...rows.map((r) => r.cells.length));
  const cls = (i: number) => (i >= cols - right ? ` class="r"` : "");
  const th = head ? `<thead><tr>${head.map((h, i) => `<th${cls(i)}>${esc(h)}</th>`).join("")}</tr></thead>` : "";
  const tr = rows
    .map((r) => {
      // a group's heading spans the whole row
      if (r.kind === "grp" && r.cells.length === 1) return `<tr class="grp"><td colspan="${cols}">${esc(r.cells[0]!)}</td></tr>`;
      return `<tr${r.kind ? ` class="${r.kind}"` : ""}>${r.cells.map((c, i) => `<td${cls(i)}>${esc(c)}</td>`).join("")}</tr>`;
    })
    .join("");
  return `<table>${th}<tbody>${tr}</tbody></table>`;
}

/** The totals under the table, on the right: `tot` — bold with a rule above, `mut` — grey (paid, less). */
export interface DocTotal {
  label: string;
  value: string;
  kind?: "tot" | "mut";
}
export function docTotals(rows: DocTotal[]): string {
  if (!rows.length) return "";
  return `<table class="sums">${rows
    .map((r) =>
      r.kind === "mut"
        ? `<tr><td class="mut">${esc(r.label)}</td><td class="r mut">${esc(r.value)}</td></tr>`
        : `<tr${r.kind === "tot" ? ` class="tot"` : ""}><td>${esc(r.label)}</td><td class="r">${esc(r.value)}</td></tr>`,
    )
    .join("")}</table>`;
}

/** Notes / Terms: a heading and the text as typed (line breaks kept). Empty text — nothing. */
export function docNote(title: string | undefined, text: string | undefined): string {
  if (!text?.trim()) return "";
  return `${title ? docSection(title) : ""}<p class="note">${esc(text.trim())}</p>`;
}

/** Signatures side by side, never split across pages: a line (with the signature on it, once signed), the label, the name and date under it. */
export interface DocSig {
  label: string;
  /** the signature drawn: markup from `signatureSvg` (built from the stored path, no outside text in it) */
  svg?: string;
  under?: (string | undefined)[];
}
export function docSigs(sigs: DocSig[]): string {
  if (!sigs.length) return "";
  return `<div class="sigs">${sigs
    .map((s) => {
      const under = (s.under ?? []).filter((u): u is string => !!u);
      return `<div class="sig"><div class="line">${s.svg ?? ""}</div><div class="mut">${esc(s.label)}</div>${under.map((u) => `<div class="mut">${esc(u)}</div>`).join("")}</div>`;
    })
    .join("")}</div>`;
}
