/**
 * #5482 (the founder 26.12: «стандартный налог должен стоять во всем приложении 10,25»): what we pay for a material is its purchase price and the
 * supplier's tax on top. The tax is the supplier's; where no supplier says it — the standard one. Not the client's sales tax. Pure.
 */
import { bpsFromPpm, DEFAULT_TAX_PPM } from "@octo/estimating-engine";
import type { CatalogItem, Supplier } from "@/data/types";

/** the standard purchase tax, basis points (an item's and a supplier's rate are kept so) */
export const STANDARD_TAX_BPS = bpsFromPpm(DEFAULT_TAX_PPM);

/**
 * The tax a material takes with its FIRST cost; undefined — nothing to put: it has a tax or a cost already (typed by hand — not ours to change), or
 * its supplier is not on this phone (sales with our costs): his rate is not known here, and the server refuses another one.
 */
export function firstPurchaseTax(it: Pick<CatalogItem, "kind" | "costCents" | "vendorTaxBps" | "supplierId">, supplier: Pick<Supplier, "taxBps"> | undefined): number | undefined {
  if (it.kind !== "material" || it.costCents != null || it.vendorTaxBps != null || (it.supplierId && !supplier)) return undefined;
  return supplier?.taxBps ?? STANDARD_TAX_BPS;
}
