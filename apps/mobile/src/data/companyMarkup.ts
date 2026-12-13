/**
 * #2437 А (К1): the company's markup on bought materials (the founder, 13.12.2026: 15 % by default, one for every kind of
 * work, never on labor, services or subcontract; changed in the settings and on any item's card). The server keeps the
 * same rule (migration 20261118050000): an item «as the company» carries the company's number in markupBps, and a change
 * of the number counts every such item's price again. Typed estimate lines and sent estimates are never counted again.
 * Pure: test/companyMarkup.test.ts.
 */
import { catalogPrice, DEFAULT_COMPANY_MATERIAL_MARKUP_BPS, effectiveMarkupBps } from "@octo/estimating-engine";
import type { CatalogItem, Company } from "./types";

/** the company's number: its own, else the founder's 15 % */
export const companyMarkupBps = (company: Pick<Company, "materialMarkupBps"> | null | undefined): number =>
  company?.materialMarkupBps ?? DEFAULT_COMPANY_MATERIAL_MARKUP_BPS;

/** «materials without a markup»: what «apply the company's markup to N» would change — bought, with a cost, own markup 0 */
export const markupCandidates = (catalog: readonly CatalogItem[]): CatalogItem[] =>
  catalog.filter((it) => it.kind === "material" && it.costCents !== undefined && !it.markupFromCompany && (it.markupBps ?? 0) === 0);

/** the item «as the company» at `bps`: the number in force and, for a material with a cost, its price counted as the server does */
export function withCompanyMarkup(it: CatalogItem, bps: number): CatalogItem {
  if (it.kind !== "material") return it;
  const markupBps = effectiveMarkupBps({ kind: it.kind, markupFromCompany: true }, bps);
  return {
    ...it,
    markupFromCompany: true,
    markupBps,
    ...(it.costCents !== undefined ? { priceCents: catalogPrice(it.costCents, it.vendorTaxBps ?? 0, markupBps) } : {}),
  };
}

/** the catalog after the company's number changed: every item «as the company» follows, the rest stay */
export const followCompanyMarkup = (catalog: readonly CatalogItem[], bps: number): CatalogItem[] =>
  catalog.map((it) => (it.markupFromCompany ? withCompanyMarkup(it, bps) : it));
