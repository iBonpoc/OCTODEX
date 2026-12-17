/**
 * #3459 PR2b (spec 79 §5.4): «нет цены» on the canvas — not a third plate, an item of «Проверить: N» and its own group «Цены» in
 * «Проверка чертежа». The count is the card's (`measurementTotal().noPrice`, #4133) and the role rule is the card's (`noPriceBanner`,
 * #4142) — no second rule: those who change prices get the item; the technician does not (crm-reviewer 10.12: an item he can do
 * nothing with would keep «Проверить» up for ever — the measurement card already tells him the office sets the prices).
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Role } from "@/data/types";
import { measurementTotal } from "../estimate";
import { noPriceBanner } from "../view/noPriceBanner";

/** the lines with no price the canvas tells of (0 — no item) */
export const canvasNoPrice = (role: Role, noPrice: number): number => (noPriceBanner(role, noPrice)?.tone === "warn" ? noPrice : 0);

/** «Проверить: N» — the drawing's hints and the price item as one */
export const checksCount = (hints: number, noPrice: number): number => hints + (noPrice > 0 ? 1 : 0);

/**
 * #4541 (design-review of #4508): «Сделать одинаковыми» — the kind with no price in the company's list says so before it is picked
 * (picking it silently raised «Без цены в смете»). The same check as «Без цены в смете» (`measurementTotal().noPrice`) on the drawing's
 * parts of THAT kind: a gutter «profile:size» — the gutter, its end caps, hangers, outlets (`gutterSize`); a downspout «shape:style:size» —
 * the pipe, its elbows, and the pieces of that pipe with no style of their own (straps, outlets, bottoms). The role rule is the canvas's
 * (`canvasNoPrice`): who does not see prices gets no mark. Pure.
 */
export function variantNoPrice(role: Role, parts: readonly PartQty[], catalog: readonly CatalogItem[], code: "mixed_gutter" | "mixed_ds", key: string): boolean {
  if (canvasNoPrice(role, 1) === 0) return false;
  const [a, b, c] = key.split(":");
  const of = (p: PartQty): boolean => {
    if (p.kind === "labor") return false;
    const x = p.attrs;
    if (code === "mixed_gutter") return x.profile === a && (x.gutterSize ?? x.size) === b;
    return x.shape === a && x.size === c && (x.dsStyle === undefined ? x.part !== undefined : x.dsStyle === b);
  };
  const mine = parts.filter(of);
  return mine.length > 0 && measurementTotal(mine, catalog).noPrice > 0;
}
