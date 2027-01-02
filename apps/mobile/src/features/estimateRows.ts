/**
 * The pure part of the estimate's row in place (DS §8.3, spec 2026-11-12-estimate-editor Р1–Р2): what a line says when it
 * is folded, what is wrong in it, and the replace / duplicate of a line. Money is the engine's (rule 8).
 */
import { catalogMarkupFor, computeCustomOption, isBundled, lineFigures, parseQty, wholePct, type CustomLine } from "@octo/estimating-engine";
import type { CatalogItem } from "@/data/types";
import { forgotPrice, lineOpen, ownMark, DEFAULT_SETTINGS, isFeetUnit, shownQtyUnit, uid } from "./estimateDoc";

/** «120 LF × $8.50» — the line under the name of a folded row */
export function rowSummary(l: Pick<CustomLine, "quantity" | "unit" | "unitPriceCents">, money: (c: number) => string, shownQty: (q: CustomLine["quantity"]) => string): string {
  return `${shownQty(l.quantity)} ${l.unit} × ${money(l.unitPriceCents)}`;
}

export type RowProblemId = "name" | "qty" | "price";
export interface RowProblem {
  id: RowProblemId;
  /** the dictionary key of the text under the field */
  key: "est.row.needName" | "est.row.needQty" | "est.row.needPrice";
}

/** a line that is not finished: nothing typed in it at all (name empty, price 0) closes without a trace, see `isBlank` */
export const isBlank = (l: Pick<CustomLine, "name" | "unitPriceCents" | "description">): boolean =>
  l.name.trim() === "" && l.unitPriceCents === 0 && !(l.description ?? "").trim();

/** what is wrong in a line the person has touched: the name, the quantity as a number (not 0 either) */
export function rowProblems(l: Pick<CustomLine, "name" | "quantity" | "unitPriceCents">): RowProblem[] {
  const out: RowProblem[] = [];
  if (l.name.trim() === "") out.push({ id: "name", key: "est.row.needName" });
  const q = typeof l.quantity === "string" ? parseQty(l.quantity) : String(l.quantity);
  // «0» is not a quantity either (a line of nothing)
  if (q === null || /^0*\.?0*$/.test(q)) out.push({ id: "qty", key: "est.row.needQty" });
  if (!Number.isFinite(l.unitPriceCents) || l.unitPriceCents < 0) out.push({ id: "price", key: "est.row.needPrice" });
  return out;
}

/** an expense is $0 on purpose: «нет цены» leaves the mark (the core's own mark is nothing but it), so the send is not held (#5516); a module's line says
 *  which item the person put in its place (#5571) */
function asExpense(s: NonNullable<CustomLine["source"]>, itemId: string | undefined): CustomLine["source"] {
  const { noPrice: _n, ...rest } = s as typeof s & { detached?: unknown };
  return rest.detached ? undefined : ({ ...rest, ...(itemId ? { expense: itemId } : {}) } as CustomLine["source"]);
}

/** «Заменить»: a new thing of the catalog in the place of the line. Stays: id, quantity, section, the module's mark (else the
 *  module's «Обновить смету» would add its part a second time); goes: name, description, kind, unit, prices, the catalog link. */
export function replaceLine(old: CustomLine, from: CustomLine): CustomLine {
  const { clientVisible: _hidden, ...rest } = from;
  const keep: Partial<CustomLine> = { id: old.id, quantity: old.quantity };
  if (old.sectionId !== undefined) keep.sectionId = old.sectionId;
  if (old.source !== undefined) keep.source = _hidden === false ? asExpense(old.source, from.catalogItemId) : old.source;
  // the client chooses what he sees: an expense is not his choice — it counts at once
  if (old.optional && _hidden !== false) keep.optional = old.optional;
  const { bundled: _b, ...line } = { ...rest, ...keep } as CustomLine;
  // a hidden line stays hidden at $0; the new thing has a price — the client sees it (founder 01.01); an expense of the catalog comes hidden (#5516)
  return isHidden(old) || _hidden === false ? withHidden(line, true) : line;
}

/** what came from the catalog hidden from the client (an expense: a cost, no price) — for the toast: one by its name, more by their number; null — nothing */
export function cameHidden(lines: readonly CustomLine[]): { ids: string[]; name: string | null } | null {
  const hidden = lines.filter(isHidden);
  return hidden.length ? { ids: hidden.map((l) => l.id), name: hidden.length === 1 ? hidden[0]!.name : null } : null;
}

/** «Очистить позицию»: the line empties (the name, the prices), stays in its place with its quantity */
export function clearLine(old: CustomLine): CustomLine {
  const out: CustomLine = { id: old.id, name: "", group: old.group, quantity: old.quantity, unit: old.unit, unitPriceCents: 0 };
  if (old.sectionId !== undefined) out.sectionId = old.sectionId;
  // the module's mark stays (as in `replaceLine`): else «Обновить смету» adds the module's part a second time
  if (old.source !== undefined) out.source = old.source;
  return out;
}

/** «Дублировать»: the copy stands right after the line, with its own id and without a catalog/module mark of the original's `source`.
 *  #5314: a copy of a line nobody has priced (not chosen yet, «нет цены») is not priced either — it keeps the core's «нет цены», so it is
 *  never sent at $0 (the module answers the line it wrote, not its copy: the person prices the copy or takes it out). A copy of a line hidden with a
 *  price (kept from before 01.01) is a new line with a price: seen by the client */
export function duplicateLine(lines: CustomLine[], id: string, newId: () => string = uid): { lines: CustomLine[]; copyId: string } | null {
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return null;
  const { source: _source, bundled: _b, ...rest } = lines[i]!;
  const mark = ownMark(lines[i]!);
  const copy: CustomLine = { ...rest, id: newId(), ...(mark ? { source: mark } : {}) };
  return { lines: [...lines.slice(0, i + 1), copy, ...lines.slice(i + 1)], copyId: copy.id };
}

/** the figures of a row: its sum; the profit, the markup, the margin and `pct` — the profit in whole percents of the price, #5516 (the engine's `lineFigures`) — only for who sees costs; null
 *  while something is missing (the price, the cost, a quantity that is a number) */
export function rowFigures(l: CustomLine, costsVisible: boolean): { total: number; profit: number | null; markupPct: string | null; marginPct: string | null; pct: string | null } {
  let total = 0;
  try {
    // the one line as an option of its own: the engine's total, never a sum made here (rule 8)
    total = computeCustomOption({ id: "row", name: "", lines: [{ ...l, optional: false, clientVisible: undefined }] }, DEFAULT_SETTINGS).subtotal;
  } catch {
    return { total: 0, profit: null, markupPct: null, marginPct: null, pct: null };
  }
  const f = costsVisible ? lineFigures(l) : null;
  return { total, profit: f?.profitCents ?? null, markupPct: f?.markupPct ?? null, marginPct: f?.marginPct ?? null, pct: f ? wholePct(f.profitCents, f.netCents) : null };
}

/** «$12.00 × 86 LF» — the folded row in «Подробно» (DS §8.3): the price first, then the quantity as the client reads it
 *  (`shownQtyUnit`: «$1.50/ft × 21′ 7″») */
export function rowPriceTimes(l: Pick<CustomLine, "quantity" | "unit" | "unitPriceCents">, money: (c: number) => string): string {
  return `${money(l.unitPriceCents)}${isFeetUnit(l.unit) ? `/${l.unit}` : ""} × ${shownQtyUnit(l.quantity, l.unit).trim()}`;
}

/** «Нет цены» (DS §8.3, spec §11.2.2; #5571): a $0 line the client sees whose price was forgotten (`forgotPrice`) — a soft warning; «Сохранить» is
 *  not blocked. A line typed by hand or an expense at $0 is as the person made it; #5314: one that waits for a choice says «Не выбрано» */
export const noPrice = (l: CustomLine, catalog?: readonly CatalogItem[]): boolean => l.unitPriceCents === 0 && l.clientVisible !== false && !lineOpen(l) && forgotPrice(l, catalog);

/**
 * «расход $280.00» of a line with a cost and no price, hidden or not (DS §8.3, spec §11.2.3; founder 26.12): what the line costs
 * the company, taken from the profit at once — only for who sees costs and never on «Экран для клиента»; null otherwise (the row says $0.00 then, as the client's total does)
 */
export function hiddenSpend(l: CustomLine, o: { costsVisible: boolean; clientScreen: boolean }): number | null {
  if (!o.costsVisible || o.clientScreen || (!hiddenAtZero(l) && (l.unitPriceCents !== 0 || !l.unitCostCents || lineOpen(l)))) return null;
  const f = rowFigures({ ...l, clientVisible: false }, true);
  return f.profit === null ? null : -f.profit;
}

/** an expense as its row says it — «$800.00 × 1 ea»: the cost where a sold line has its price (#5571) */
export const spendFaced = (l: CustomLine): CustomLine => ({ ...l, unitPriceCents: l.unitCostCents ?? 0 });

/* ---- «Отменить» of one action takes back that action only (a later edit of another row stays) ---- */

/** the line back where it was (by its place in the list at the time), unless it is there already */
export function reinsertLine(lines: CustomLine[], line: CustomLine, index: number): CustomLine[] {
  if (lines.some((l) => l.id === line.id)) return lines;
  const at = Math.max(0, Math.min(index, lines.length));
  return [...lines.slice(0, at), line, ...lines.slice(at)];
}
/**
 * «Вернуть» of a series of deletions (DS §15.2, О15): only the deleted lines come back, each to its place, in the reverse order of
 * the deletions (each index was taken from the list as it stood then); everything else done in those seconds stays as it is.
 */
export type DeleteSeries = { toast: number; optionId: string; items: { line: CustomLine; index: number }[] };
/**
 * The deletions «Вернуть» takes back after one more: added to the series while its toast is on screen AND it is the same variant
 * (Good / Better / Best) — a line deleted in another variant starts a new series, so nothing comes back into a wrong variant.
 */
export function nextSeries(prev: DeleteSeries | null, toastOnScreen: boolean, optionId: string, item: { line: CustomLine; index: number }): DeleteSeries["items"] {
  return prev && toastOnScreen && prev.optionId === optionId ? [...prev.items, item] : [item];
}
export function restoreDeleted(lines: CustomLine[], deleted: readonly { line: CustomLine; index: number }[]): CustomLine[] {
  return [...deleted].reverse().reduce((acc, d) => reinsertLine(acc, d.line, d.index), lines);
}
/** the line as it was before the action (replace, clear) */
export function restoreLine(lines: CustomLine[], old: CustomLine): CustomLine[] {
  return lines.map((l) => (l.id === old.id ? old : l));
}
/** the copy of «Дублировать» out again */
export function dropLine(lines: CustomLine[], id: string): CustomLine[] {
  return lines.filter((l) => l.id !== id);
}

/**
 * What happens to the open row when something asks it to close (DS §8.3): a row with nothing typed in it vanishes; a right one
 * folds; a wrong one stays — and says why (the errors, the scroll, the vibration) unless the ask is a finger starting to scroll
 * (`quiet`): the page must be able to scroll, so the row just stays open.
 */
export function leaveDecision(l: Pick<CustomLine, "name" | "unitPriceCents" | "description">, problems: number, quiet: boolean): "remove" | "fold" | "stay-loud" | "stay-quiet" {
  if (isBlank(l)) return "remove";
  if (problems === 0) return "fold";
  return quiet ? "stay-quiet" : "stay-loud";
}

/* ---- «Скрыть от клиента» (Р3): only a line at $0 (founder 27.12 and 01.01.2027: «позиции, у которых есть продажная стоимость … договаривались, что так никогда не будет») ---- */

/** may it be hidden: what the client pays for he sees */
export const canHide = (l: Pick<CustomLine, "unitPriceCents">): boolean => l.unitPriceCents === 0;
/** hidden with no price: the client reads nothing of it, and it is an expense of ours (no «нет цены», no loss, no profit of its own) */
export const hiddenAtZero = (l: Pick<CustomLine, "clientVisible">): boolean => l.clientVisible === false;
/** hidden from the client: at $0, or with a price since the days it was allowed (31.12–01.01, `bundled`) — such a line stays as it is until it is shown */
export const isHidden = (l: Pick<CustomLine, "clientVisible" | "bundled">): boolean => hiddenAtZero(l) || isBundled(l);

/**
 * A line hidden from the client or shown to him. Hidden — only at $0; a line with a price is left seen, but for one that was hidden with it already (`bundled`): his
 * «Other materials / labor / services» keeps its sum. What is hidden he cannot choose: «На выбор клиента» goes, the line counts.
 */
export function withHidden<L extends CustomLine>(l: L, hidden: boolean): L {
  const { clientVisible: _v, bundled: _b, ...shown } = l;
  if (!hidden || (!canHide(l) && !isBundled(l))) return shown as L;
  const { optional: _o, selected: _s, ...rest } = shown;
  return { ...rest, ...(canHide(l) ? { clientVisible: false } : { bundled: true }) } as L;
}

/** «Вернуть» of a hide, a show or «На выбор клиента»: hidden and the client's choice as in `was`, all else as the line is now — a price typed since
 *  keeps it seen */
export function hiddenAs(l: CustomLine, was: CustomLine): CustomLine {
  const { optional: _o, selected: _s, ...rest } = withHidden(l, false);
  const back = { ...rest, ...(was.optional !== undefined ? { optional: was.optional } : {}), ...(was.selected !== undefined ? { selected: was.selected } : {}) };
  return isHidden(was) ? withHidden({ ...back, ...(isBundled(was) && l.unitPriceCents === was.unitPriceCents ? { bundled: true as const } : {}) }, true) : back;
}

/** a patch on a line: a price typed into a hidden line shows it (#1100) — into one hidden with a price too; so does «На выбор клиента»: the client chooses only what he sees */
export function applyPatch(l: CustomLine, patch: Partial<CustomLine>): CustomLine {
  const next = { ...l, ...patch } as CustomLine;
  // #5461: a cost typed by hand is the person's — a module's update never takes it for its own
  if ("unitCostCents" in patch && next.source?.listed) {
    const { listed: _c, ...source } = next.source;
    next.source = source;
  }
  // #5571: the price is no longer forgotten: $0 typed after it is meant
  if (next.unitPriceCents !== 0) delete next.forgot;
  const priced = !canHide(next) && next.unitPriceCents !== l.unitPriceCents;
  return isHidden(next) ? withHidden(next, !patch.optional && !priced) : next;
}
/** it was hidden and is not now: the person is told */
export const shownAgain = (was: CustomLine, now: CustomLine): boolean => isHidden(was) && !isHidden(now);

/* ---- «Сохранить в каталог» (Р1, К1): the thing the row describes, or why not ---- */

export type CatalogRefusal = "noCost" | "belowCost" | "aboveMax" | "noExact";
export type CatalogOffer =
  /** the line is right and can go: this is the catalog item (without id) */
  | { state: "offered"; item: Omit<CatalogItem, "id"> }
  /** the row is not finished (no name, a wrong price): the choice waits, the hint says what to write */
  | { state: "later" }
  /** a material the catalog cannot hold in its own terms: the toggle is pale, the reason under it */
  | { state: "refused"; reason: CatalogRefusal };

/**
 * A service / labor: `{ kind, name, description, unit, priceCents }` as the line says. A material: the catalog computes its
 * price (cost × (1 + vendor tax) × (1 + markup)), so the line's price is written as cost + the whole-bps markup that gives
 * exactly that price (the engine's `catalogMarkupFor`); no cost, a price below it, above 11 × it, or no exact markup — refused.
 * The price of the saved item is always the line's own (tested over a grid of costs and prices).
 */
export function catalogOffer(l: CustomLine, costsVisible: boolean): CatalogOffer {
  if (l.name.trim() === "" || !Number.isFinite(l.unitPriceCents) || l.unitPriceCents < 0) return { state: "later" };
  const base = { kind: l.group, name: l.name.trim(), unit: l.unit, ...(l.description?.trim() ? { description: l.description.trim() } : {}) };
  if (l.group !== "material") return { state: "offered", item: { ...base, priceCents: l.unitPriceCents } };
  const m = catalogMarkupFor(costsVisible ? l.unitCostCents : undefined, l.unitPriceCents);
  if (!m.ok) return { state: "refused", reason: m.reason };
  return { state: "offered", item: { ...base, priceCents: l.unitPriceCents, costCents: l.unitCostCents!, vendorTaxBps: 0, markupBps: m.markupBps } };
}

/* ---- the open row is asked to close: one pure step, so «Сохранить» sees the same document the screen will ---- */

export interface SettleCtx {
  /** the row that is open (none — nothing to settle) */
  openId: string | null;
  /** rows where «Сохранить в каталог» is on */
  wantCatalog: string[];
  costsVisible: boolean;
  /** the catalog as it is now (a link to a thing that is there is a link: nothing is created twice) */
  catalog: Pick<CatalogItem, "id">[];
  /** problems of the open row (wrong fields) */
  problems: number;
  /** a finger starts to scroll: no errors, no vibration, the row only stays */
  quiet: boolean;
  newId: () => string;
}
export interface Settled<O extends { lines: CustomLine[] }> {
  /** closed (folded or gone) — the document below may go on to be saved; false — the row stays open */
  closed: boolean;
  decision: "none" | "remove" | "fold" | "stay-loud" | "stay-quiet";
  /** the option as the closed row leaves it: a blank row gone, the catalog link on the line */
  option: O;
  /** things to put into the catalog now (the link to them is already in `option`) */
  newItems: CatalogItem[];
  /** rows that still want to go to the catalog */
  wantCatalog: string[];
}
export function settleOpenRow<O extends { lines: CustomLine[] }>(o: O, c: SettleCtx): Settled<O> {
  const none: Settled<O> = { closed: true, decision: "none", option: o, newItems: [], wantCatalog: c.wantCatalog };
  if (!c.openId) return none;
  const line = o.lines.find((l) => l.id === c.openId);
  if (!line) return { ...none, decision: "fold" };
  const decision = leaveDecision(line, c.problems, c.quiet);
  if (decision === "stay-loud" || decision === "stay-quiet") return { ...none, closed: false, decision };
  if (decision === "remove") return { ...none, decision, option: { ...o, lines: o.lines.filter((l) => l.id !== c.openId) }, wantCatalog: c.wantCatalog.filter((x) => x !== c.openId) };
  // folded: «Сохранить в каталог» was on and the line is right and not in the catalog yet → the thing goes, the line gets the link
  const rest = c.wantCatalog.filter((x) => x !== c.openId);
  const linked = !!line.catalogItemId && c.catalog.some((x) => x.id === line.catalogItemId);
  if (!c.wantCatalog.includes(c.openId!) || linked) return { ...none, decision, wantCatalog: rest };
  const offer = catalogOffer(line, c.costsVisible);
  if (offer.state !== "offered") return { ...none, decision };
  const item: CatalogItem = { id: c.newId(), ...offer.item };
  return { closed: true, decision, option: { ...o, lines: o.lines.map((l) => (l.id === line.id ? { ...l, catalogItemId: item.id } : l)) }, newItems: [item], wantCatalog: rest };
}

/** what can be done with a row of the estimate (Р2): one list for the «⋯» menu, the swipe and the screen reader's actions */
export type RowAct = "replace" | "duplicate" | "hide" | "show" | "move" | "catalog" | "delete";
export interface RowActions {
  /** the «⋯» menu, in order: «Добавить в каталог» (E19: an action, not a switch that works when the row folds) when the line is not in the catalog yet; «Удалить» last (red) */
  menu: RowAct[];
  /** a swipe LEFT shows these buttons on the right: «Заменить», «Удалить» */
  swipeLeft: RowAct[];
  /** a swipe RIGHT shows this one on the left: «Скрыть» (pale while the price is not $0, the press explains) / «Показать» */
  swipeRight: RowAct[];
}
export function rowActions(l: Pick<CustomLine, "clientVisible" | "bundled">, o: { locked?: boolean; catalog?: boolean; /** false — the document has no hidden lines (a change order) */ hides?: boolean }): RowActions {
  // a signed estimate does not change
  if (o.locked) return { menu: [], swipeLeft: [], swipeRight: [] };
  const hide: RowAct[] = o.hides === false ? [] : isHidden(l) ? ["show"] : ["hide"];
  return {
    // «Переместить» is for a module's line too (#4839: inside its own section — «выше / ниже»; another section — the toast says it stays): a gesture is a button too
    menu: ["replace", "duplicate", ...hide, "move", ...(o.catalog ? (["catalog"] as RowAct[]) : []), "delete"],
    // «Заменить» keeps the module's mark (Р2); a module's line is replaced and deleted like any other
    swipeLeft: ["replace", "delete"],
    swipeRight: hide,
  };
}

/** «Скрыть» / «Показать» from the eye, the menu, a swipe or the screen reader; «needZero» — a line with a price is not hidden, nothing changes */
export function setHidden<L extends CustomLine>(lines: L[], id: string, act: "hide" | "show"): L[] | "needZero" {
  const l = lines.find((x) => x.id === id);
  if (l && act === "hide" && !canHide(l)) return "needZero";
  return lines.map((x) => (x.id === id ? withHidden(x, act === "hide") : x));
}

/** a full swipe right runs the action at once (#5146): «Показать» — always; «Скрыть» — only a line that can be hidden (else the pale button opens and the press says why) */
export const fullSwipeRuns = (act: RowAct, l: Pick<CustomLine, "unitPriceCents">): boolean => act === "show" || (act === "hide" && canHide(l));

/** the screen reader's action name → the row's action, only one the row offers (a name from outside does nothing) */
export function actOfName(name: string, a: RowActions): RowAct | null {
  return (a.menu as string[]).includes(name) ? (name as RowAct) : null;
}
