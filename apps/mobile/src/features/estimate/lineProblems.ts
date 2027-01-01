/**
 * #4403 (founder 14.12.2026: «позиции с ошибкой должны как-то подсвечиваться — не открывать каждую»): which lines of the
 * estimate editor have a problem the office can fix, and by which rule. One place: the folded row's chip, the editor's banners
 * and the «next» step all read it (none counts for itself).
 *  - «noPrice» — a line the client sees at $0 whose price was forgotten (`estimateRows.noPrice`, #5571): a module's, one of an item that has a
 *    price, one marked so; a line typed by hand and an expense are $0 as the person made them;
 *  - «noCost» — a line with no cost (`unitCostCents` unknown; $0 written by hand is a cost) — only for who sees costs and not on
 *    «Экран для клиента»; an add-on the client has not taken too (#5146: every line says its profit); not a discount row (a price below
 *    zero costs nothing, #5156 — the engine counts it as $0);
 *  - quantity 0 is NOT a problem: such a line never reaches the client and adds $0 (`zeroQty`) — no mark, not in the count.
 *  - #5314: a line whose price waits for the client's choice is not «no price»: the way out is the choice, its own mark says it.
 * Pure: the document in, the ids out (test/lineProblems.test.ts).
 */
import type { CustomLine } from "@octo/estimating-engine";
import { activeLines, costUnknown } from "@octo/estimating-engine";
import type { CatalogItem, EstimateDoc } from "@/data/types";
import { lineOpen, zeroQty } from "../estimateDoc";
import { noPrice } from "../estimateRows";

export type LineProblem = "noPrice" | "noCost";
export const LINE_PROBLEMS: LineProblem[] = ["noPrice", "noCost"];
export type ProblemOpts = { costsVisible: boolean; clientScreen?: boolean; /** the price list as it is now: a $0 line of an item with a price (#5571) */ catalog?: readonly CatalogItem[] };

export function lineProblems(l: CustomLine, o: ProblemOpts): LineProblem[] {
  if (zeroQty(l) || lineOpen(l)) return [];
  const out: LineProblem[] = [];
  if (noPrice(l, o.catalog)) out.push("noPrice");
  if (o.costsVisible && !o.clientScreen && costUnknown(l)) out.push("noCost");
  return out;
}

export type ProblemLine = { lineId: string; optionId: string; optionIndex: number };

/** the lines with a problem in EVERY option (the client sees them all), in the order of the document, per kind */
export function docProblems(doc: Pick<EstimateDoc, "options">, o: ProblemOpts): Record<LineProblem, ProblemLine[]> {
  const out: Record<LineProblem, ProblemLine[]> = { noPrice: [], noCost: [] };
  doc.options.forEach((opt, optionIndex) => {
    for (const l of activeLines(opt.lines)) for (const k of lineProblems(l, o)) out[k].push({ lineId: l.id, optionId: opt.id, optionIndex });
  });
  return out;
}

/** one stop of the way the line over the buttons leads: a line and the field to fill in it first */
export type ProblemStep = ProblemLine & { kind: LineProblem };

/** #5146 (founder 23.12): the lines to fill, each once — first the ones with no price (they stop the send), then the ones with no cost
 *  only; in a line with neither the way goes from the price to the cost of the same line */
export function problemQueue(p: Record<LineProblem, ProblemLine[]>): ProblemStep[] {
  const unpriced = new Set(p.noPrice.map((x) => x.lineId));
  return [...p.noPrice.map((x) => ({ ...x, kind: "noPrice" as const })), ...p.noCost.filter((x) => !unpriced.has(x.lineId)).map((x) => ({ ...x, kind: "noCost" as const }))];
}

/**
 * The next stop AFTER the one shown last (crm-review #4403): by its kind and its place in the document, not in the queue — the queue
 * shrinks as lines are fixed, by place a fixed line made the step skip the next one. None after it (or none shown yet, or it is gone
 * from the document) — round to the first.
 */
export function nextProblem(queue: ProblemStep[], last: { lineId: string; kind: LineProblem } | null, order: string[]): ProblemStep | null {
  const place = (x: { lineId: string; kind: LineProblem }) => LINE_PROBLEMS.indexOf(x.kind) * order.length + order.indexOf(x.lineId);
  const from = last && order.includes(last.lineId) ? place(last) : -1;
  return queue.find((x) => place(x) > from) ?? queue[0] ?? null;
}

/**
 * #4415 (founder 15.12: «А зачем тут дважды надпись?»): the marks a module wrote (`lineMarks`) beside the row's own problem chips —
 * «Нет цены» once per row. The row's chip says it (the editor's rule, #4403), so the module's «noPrice» mark steps aside; where the
 * row has no such chip (a hidden line) the module's mark stays — the word is never lost. The check before sending is not this.
 */
export function marksBeside<M extends string>(marks: M[], problems: LineProblem[]): M[] {
  return problems.includes("noPrice") ? marks.filter((m) => m !== "noPrice") : marks;
}
