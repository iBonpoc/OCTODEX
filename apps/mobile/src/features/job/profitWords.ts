import type { CostPart, JobProfit } from "@octo/estimating-engine";
import type { JobMoney } from "./jobProfit";
import type { DictKey } from "@/i18n";
import { pct } from "@/features/estimate/lineProfitWords";

/** The words of a job's money (#5475, #5474). A sum with a cost not known in it never reads as exact: «не больше $1,200». Pure: test/jobProfit5475.test.ts. */

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;
type Money = (cents: number) => string;

/** the card's sums: to the cent, no «.00» — as the invoices above it («$342», ContractStatement) */
export const exact =
  (money: Money): Money =>
  (c) =>
    money(c).replace(/\.00$/, "");

/** a sum that is not exact: which way it can be wrong */
const LESS: Record<Exclude<JobProfit["sure"], "exact">, DictKey> = { atMost: "jc5475.atMost", atLeast: "jc5475.atLeast", about: "jc5475.about" };
const sum = (sure: JobProfit["sure"], v: string, t: Tr): string => (sure === "exact" ? v : t(LESS[sure], { v }));

/** «$4,000 · 40%»; a cost not known — «не больше $4,000», a cost taken off not known — «не меньше $4,000»; nothing known — «—» */
export function profitWords(p: JobProfit, t: Tr, money: Money): string {
  if (p.blank) return "—";
  return [sum(p.sure, money(p.profitCents), t), ...(p.marginPct !== null ? [`${pct(p.marginPct)}%`] : [])].join(" · ");
}

/** the same of the costs: they are wrong the other way («не меньше $6,000») */
export const costWords = (p: JobProfit, t: Tr, money: Money): string =>
  p.blank ? "—" : sum(p.sure === "atMost" ? "atLeast" : p.sure === "atLeast" ? "atMost" : p.sure, money(p.costCents), t);

const planKey = (p: JobMoney): DictKey => (p.estimated ? "jc5475.byEstimate" : "jc5475.byChanges");

/** under «Расходы на работу», without opening it: «по смете», «по чекам», «по смете и по чекам» */
export function fromWords(p: JobMoney, t: Tr): string {
  const from = new Set(p.parts.map((x) => x.from));
  return [...(from.has("estimate") ? [t(planKey(p))] : []), ...(from.has("receipts") ? [t("jc5475.byReceipts")] : [])].join(` ${t("jc5475.and")} `);
}

const PART: Record<CostPart["key"], DictKey> = { material: "exp.cat.materials", labor: "jc5475.labor", other: "jc5475.other", extra: "jc5475.extra" };

/** «Материалы» — «$2,680 · по чекам пока $1,340». Where it is from is said once, over the parts; a part by the receipts among those by the
 *  estimate says it itself: «Материалы · по чекам» — «$4,300 · в смете $4,000» */
export function partWords(x: CostPart, p: JobMoney, t: Tr, money: Money): { label: string; value: string } {
  const receipts = x.from === "receipts";
  return {
    label: [t(PART[x.key]), ...(receipts && p.parts.some((y) => y.from === "estimate") ? [t("jc5475.byReceipts")] : [])].join(" · "),
    value: [money(x.cents), ...(x.against === undefined ? [] : [t(receipts ? (p.estimated ? "jc5475.estimateSays" : "jc5475.changesSay") : "jc5475.receiptsSay", { v: money(x.against) })])].join(" · "),
  };
}

/** «Не знаем себестоимость: Plumbing hookup (1 из 4). Прибыль может быть меньше показанной.»; null — every cost is known */
export function missingWords(p: JobProfit, t: Tr): string | null {
  const list = (gaps: JobProfit["missing"]) => {
    const names = gaps.map((x) => x.name || "—");
    const shown = names.length > 3 ? names.slice(0, 2) : names;
    return `${shown.join(", ")}${names.length > shown.length ? ` ${t("jc5475.more", { n: names.length - shown.length })}` : ""}`;
  };
  const added = p.missing.filter((x) => !x.removed);
  const off = p.missing.filter((x) => x.removed);
  const out = [
    ...(p.open ? [t("jc5475.missingJob")] : []),
    ...(added.length ? [t("jc5475.missing", { names: list(added), k: added.length, n: p.counted })] : []),
    ...(off.length ? [t("jc5475.missingOff", { names: list(off) })] : []),
    ...(p.sure === "atMost" ? [t("jc5475.mayBeLess")] : p.sure === "atLeast" ? [t("jc5475.mayBeMore")] : []),
  ];
  return out.length ? out.join(" ") : null;
}

/** what the costs are made of, under the opened card */
export const ruleWords = (p: JobMoney, t: Tr): string =>
  (p.planned ? [t(p.estimated ? "jc5475.rule" : "jc5475.ruleChanges"), ...(p.extras ? [t("jc5475.ruleExtra")] : []), ...(p.estimated ? [] : [t("job.laborNote")])] : [t("job.laborNote")]).join(" ");

/** until the job is finished it is what we expect */
export const profitTitle = (done: boolean): DictKey => (done ? "c5105.profit" : "jc5475.expected");
