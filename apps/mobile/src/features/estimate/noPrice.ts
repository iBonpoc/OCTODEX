/**
 * #4134 (design- and crm-reviewer 10.12, variant В — lead of shift 33): an estimate whose lines have no price (an estimate from a
 * module's measurement with an empty price list) says so before anything else — the same words and the same rule as the
 * measurement card (#4143, DS §8 «Строки без цены»):
 *  - the count is the check's own (`sendIssues().noPrice`: the lines the send, the PDF and the on-site signing stop on, П23.9);
 *  - the total: no counted line of the shown option has a price — the quiet word «Без цены» (DS §12 #3072: $0.00 reads «free»);
 *    some have none — the engine's total (those lines add $0, rule 8) and «без цены: N — не в сумме»; all priced — the sum;
 *  - the main step «Отправить клиенту» and «Подписать здесь» stand greyed in place (DS §12.13.0 ч.4) — the banner gives the way out.
 * Pure: the document in, what the screen shows out. The send itself stays forbidden (`beforeSend`): no «send without N».
 */
import { activeLines } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { lineMarks, mainOption, sendIssues, zeroQty } from "../estimateDoc";

/**
 * What the total says — one rule for the estimate and a module's measurement card (#4143, #4134; the module re-exports it):
 *  - no counted line has a price — the quiet word «Без цены» (DS §12 #3072: $0.00 reads «free», «—» reads «fold»);
 *  - some have none — the engine's sum of the priced ones (rule 8) and under it «без цены: N»: a bare sum would look like the whole;
 *  - all priced — the sum alone.
 */
export type TotalShown = { kind: "noPrice" } | { kind: "sum"; cents: number; noPrice: number };

export function totalShown(t: { totalCents: number; noPrice: number; lines: number }): TotalShown {
  if (t.lines > 0 && t.noPrice >= t.lines) return { kind: "noPrice" };
  return { kind: "sum", cents: t.totalCents, noPrice: t.noPrice };
}

export type EstimateNoPrice = {
  /** lines without a price in the whole estimate (every option) — the banner's N and what stops the send */
  all: number;
  /** in the shown option: its counted lines (not empty, not quantity 0, not an add-on left out) and those without a price */
  lines: number;
  noPrice: number;
};

/** the ids of the lines without a price (every option) — for a view of `clientDoc`, which drops the lines' marks */
export function noPriceIds(doc: EstimateDoc): ReadonlySet<string> {
  return new Set(sendIssues(doc).noPrice.map((x) => x.lineId));
}

/** #5314: the lines whose price waits for a choice of the client (`source.open`, every option) */
export function openIds(doc: EstimateDoc): ReadonlySet<string> {
  const open = (l: { source?: unknown }) => { const o = (l.source as { open?: unknown } | undefined)?.open; return Array.isArray(o) && o.length > 0; };
  return new Set(doc.options.flatMap((o) => activeLines(o.lines).filter((l) => !zeroQty(l) && open(l)).map((l) => l.id)));
}

export function estimateNoPrice(doc: EstimateDoc, optionId?: string): EstimateNoPrice {
  const all = sendIssues(doc).noPrice.length;
  const o = (optionId && doc.options.find((x) => x.id === optionId)) || mainOption(doc);
  const counted = activeLines(o.lines).filter((l) => (!l.optional || l.selected) && !zeroQty(l));
  return { all, lines: counted.length, noPrice: counted.filter((l) => lineMarks(l).includes("noPrice")).length };
}
