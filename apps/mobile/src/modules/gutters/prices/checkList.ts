/**
 * What «Проверить цены» of a measurement has to check (#5428; the lists are those of #4373 / #4364 / #4791): the items of THIS
 * drawing whose estimate line has no price, then its samples — and the items its price list has not at all (made by «Сохранить»). Pure.
 */
import { computeGutterParts, type PartQty } from "@octo/estimating-engine";
import type { CatalogItem, DB } from "@/data/types";
import { linesFromParts } from "../estimate";
import { findPriced, laborRows, matchKey, priceFromOtherDegree } from "../prices";
import { rowsOfParts } from "../priceRows";
import { ownCatalog, sampleItems, samplesKept } from "./makeMissing";

/** the price list's samples behind these parts, not yet taken as the company's own */
export function openSamples(catalog: readonly CatalogItem[], rows: readonly { part: PartQty }[], settings: unknown): CatalogItem[] {
  const kept = samplesKept(settings);
  return sampleItems(rows, (p) => (priceFromOtherDegree(catalog, p) ? undefined : findPriced(catalog, p).it)).filter((it) => !kept.has(it.id));
}

/** the price rows of a drawing: its labour and its parts */
export function drawingRows(parts: readonly PartQty[]) {
  const own = new Set(parts.filter((x) => x.kind === "labor").map((x) => matchKey(x)));
  return [...laborRows().filter((r) => own.has(r.key)), ...rowsOfParts(parts)];
}

/** the items of the price list this drawing has to check: no price first, then the samples; once each, in the estimate's order */
export function toCheck(catalog: CatalogItem[], parts: readonly PartQty[], settings: unknown): CatalogItem[] {
  if (!parts.length) return [];
  const out = new Map<string, CatalogItem>();
  for (const l of linesFromParts(parts, ownCatalog(catalog, settings), () => "", () => "")) {
    const it = l.source?.noPrice && l.catalogItemId ? catalog.find((x) => x.id === l.catalogItemId) : undefined;
    if (it && it.kind !== "kit" && !out.has(it.id)) out.set(it.id, it);
  }
  for (const it of openSamples(catalog, drawingRows(parts), settings)) if (it.kind !== "kit" && !out.has(it.id)) out.set(it.id, it);
  return [...out.values()];
}
