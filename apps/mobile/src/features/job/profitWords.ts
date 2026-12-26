import type { CostPart, JobProfit } from "@octo/estimating-engine";
import type { DictKey } from "@/i18n";
import { pct } from "@/features/estimate/lineProfitWords";

/** The words of a job's money (#5475, #5474). A sum with a cost not known in it never reads as exact: «до $1,200», «от $800». Pure: test/jobProfit5475.test.ts. */

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;
type Money = (cents: number) => string;

/** the card's sums: to the cent, no «.00» — as the invoices above it («$342», ContractStatement) */
export const exact =
  (money: Money): Money =>
  (c) =>
    money(c).replace(/\.00$/, "");

/** «$4,000 · 40%»; a cost not known — «до $4,000»; nothing known — «—» */
export function profitWords(p: JobProfit, t: Tr, money: Money): string {
  if (p.blank) return "—";
  if (p.missing.length) return t("jc5475.upTo", { v: money(p.profitCents) });
  return [money(p.profitCents), ...(p.marginPct !== null ? [`${pct(p.marginPct)}%`] : [])].join(" · ");
}

/** «$6,000»; a cost not known — «от $6,000»; nothing known — «—» */
export const costWords = (p: JobProfit, t: Tr, money: Money): string => (p.blank ? "—" : p.missing.length ? t("jc5475.atLeast", { v: money(p.costCents) }) : money(p.costCents));

const PART: Record<CostPart["key"], DictKey> = { material: "exp.cat.materials", labor: "jc5475.labor", other: "jc5475.other", extra: "jc5475.extra" };

/** under «Всего расходов», without opening it: «по смете», «по чекам», «по смете и по чекам» */
export function fromWords(p: JobProfit, t: Tr): string {
  const from = new Set(p.parts.map((x) => x.from));
  return t(from.size > 1 ? "jc5475.byBoth" : from.has("estimate") ? "jc5475.byEstimate" : "jc5475.byReceipts");
}

/** «Материалы · по смете» — «$4,000 · чеков на $3,200» */
export function partWords(p: CostPart, t: Tr, money: Money): { label: string; value: string } {
  const est = p.from === "estimate";
  return {
    label: `${t(PART[p.key])} · ${t(est ? "jc5475.byEstimate" : "jc5475.byReceipts")}`,
    value: [money(p.cents), ...(p.against === undefined ? [] : [t(est ? "jc5475.receiptsSay" : "jc5475.estimateSays", { v: money(p.against) })])].join(" · "),
  };
}

/** «Без себестоимости 3 из 9 позиций: Carpet removal, Stair railing и ещё 1. Прибыль может быть меньше.»; null — every cost is known */
export function missingWords(p: JobProfit, t: Tr): string | null {
  if (!p.missing.length) return null;
  const names = p.missing.map((x) => x.name || "—");
  const shown = names.length > 3 ? names.slice(0, 2) : names;
  return t("jc5475.missing", { k: p.missing.length, n: p.counted, names: `${shown.join(", ")}${names.length > shown.length ? ` ${t("jc5475.more", { n: names.length - shown.length })}` : ""}` });
}
