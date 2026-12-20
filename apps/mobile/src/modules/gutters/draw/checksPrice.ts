/**
 * #4790 (founder 19.12: «ошибки о чертеже, а не о деньгах»): the canvas's «Проверить N» and «Проверка чертежа» say nothing of prices — the item «Без цены в смете»
 * (#3459 PR2b) is gone; the price is told where the estimate is (the card, the estimate, #4791). What is left here is the check of the «Сделать одинаковыми»
 * choice: a kind with no price in the company's list says so before it is picked (#4541).
 */
import type { PartQty } from "@octo/estimating-engine";
import type { CatalogItem, Role } from "@/data/types";
import { measurementTotal } from "../estimate";
import { noPriceBanner } from "../view/noPriceBanner";

/**
 * #4541 (design-review of #4508): «Сделать одинаковыми» — the kind with no price in the company's list says so before it is picked
 * (picking it silently raised «Без цены в смете»). The same check as «Без цены в смете» (`measurementTotal().noPrice`) on the drawing's
 * parts of THAT kind: a gutter «profile:size» — the gutter, its end caps, hangers, outlets (`gutterSize`); a downspout «shape:style:size» —
 * the pipe, its elbows, and the pieces of that pipe with no style of their own (straps, outlets, bottoms). The role rule is the card's (`noPriceBanner`): who does not see prices gets no mark. Pure.
 */
export function variantNoPrice(role: Role, parts: readonly PartQty[], catalog: readonly CatalogItem[], code: "mixed_gutter" | "mixed_ds", key: string): boolean {
  if (noPriceBanner(role, 1)?.tone !== "warn") return false; // who does not see prices gets no mark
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
