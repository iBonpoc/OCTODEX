/**
 * #4403 (founder 14.12.2026: «позиции с ошибкой должны как-то подсвечиваться — не открывать каждую»): which lines of the
 * estimate editor have a problem the office can fix, and by which rule. One place: the folded row's chip, the editor's banners
 * and the «next» step all read it (none counts for itself).
 *  - «noPrice» — a line the client sees priced $0 (`estimateRows.noPrice`, the chip «Без цены» that was already there);
 *  - «noCost» — a counted line with no cost (`unitCostCents` unknown: the lines `marginView` waits for) — a status WITHOUT a sum,
 *    only for who sees costs and not on «Экран для клиента» (DS §8.3: «через плечо» — no figure of the cost on a folded row);
 *  - quantity 0 is NOT a problem: such a line never reaches the client and adds $0 (`zeroQty`) — no mark, not in the count.
 * Pure: the document in, the ids out (test/lineProblems.test.ts).
 */
import type { CustomLine } from "@octo/estimating-engine";
import { activeLines } from "@octo/estimating-engine";
import type { EstimateDoc } from "@/data/types";
import { zeroQty } from "../estimateDoc";
import { noPrice } from "../estimateRows";

export type LineProblem = "noPrice" | "noCost";
export const LINE_PROBLEMS: LineProblem[] = ["noPrice", "noCost"];
export type ProblemOpts = { costsVisible: boolean; clientScreen?: boolean };

export function lineProblems(l: CustomLine, o: ProblemOpts): LineProblem[] {
  if (zeroQty(l)) return [];
  const out: LineProblem[] = [];
  if (noPrice(l)) out.push("noPrice");
  if (o.costsVisible && !o.clientScreen && (!l.optional || l.selected) && l.unitCostCents === undefined) out.push("noCost");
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

/**
 * The «next» step of a banner's button (crm-review #4403): the first line with the problem AFTER the one shown last, in the order of
 * the document — by id, not by a place in the list (the list shrinks as lines are fixed: by place a fixed line made the step skip
 * the next one). None after it (or none shown yet / it is gone and nothing follows) — round to the first. `place` — its number among
 * the lines that still have the problem («· 1 из 2»).
 */
export function nextProblem(list: ProblemLine[], last: string | null, order: string[]): { line: ProblemLine; place: number } | null {
  if (!list.length) return null;
  const at = last === null ? -1 : order.indexOf(last);
  const i = at < 0 ? 0 : list.findIndex((x) => order.indexOf(x.lineId) > at);
  const k = i < 0 ? 0 : i;
  return { line: list[k]!, place: k + 1 };
}

/**
 * #4415 (founder 15.12: «А зачем тут дважды надпись?»): the marks a module wrote (`lineMarks`) beside the row's own problem chips —
 * «Без цены» once per row. The row's chip says it (the editor's rule, #4403), so the module's «noPrice» mark steps aside; where the
 * row has no such chip (a hidden line) the module's mark stays — the word is never lost. The check before sending is not this.
 */
export function marksBeside<M extends string>(marks: M[], problems: LineProblem[]): M[] {
  return problems.includes("noPrice") ? marks.filter((m) => m !== "noPrice") : marks;
}

/**
 * #4454 (rule 33: what is wrong + what to do, seen by the eye): «Нет цены» is one line (`Banner compact`, #5146) and its «what to do»
 * is only for the screen reader, so from 820 the line it opens says it under «Цена»: «Поставьте цену — без неё смету не отправить.
 * Деталь не нужна — количество 0.». Only in the line the «Нет цены» line opened (`fromBanner`): a new line is $0 until its price is
 * typed — the words would come with every new line and jump the fields under them. Never on a signed estimate nor «Экран для клиента».
 */
export function rowProblemHints(probs: LineProblem[], o: { wide: boolean; fromBanner: boolean; locked?: boolean; clientScreen?: boolean }): Partial<Record<"price", "est.prob.rowPriceHint">> {
  if (!o.wide || !o.fromBanner || o.locked || o.clientScreen) return {};
  return {
    ...(probs.includes("noPrice") ? { price: "est.prob.rowPriceHint" as const } : {}),
  };
}
