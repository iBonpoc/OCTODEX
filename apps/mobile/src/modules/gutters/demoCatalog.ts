/**
 * #4533: the demo's price list for Gutters — what a new company gets with «Создать позиции сразу» (`missingItems`, #4178): every
 * material of the sample job and of the example drawing at the founder's starting cost (`founderPrices.ts`, rule 9's exception),
 * on the company's markup as `makeItems` puts it (#4376); a part with no row and the work keep the sample price (`placeholder`).
 * So a draft made from a measurement in the demo has a sum, never $0. Names in English (rule 7: Gutters' part names are English;
 * the demo's own catalog is English too). An item the demo already has (by its fixed id) is not made again.
 */
import type { CatalogItem, DB } from "@/data/types";
import { companyMarkupBps, markupCandidates, withCompanyMarkup } from "@/data/companyMarkup";
import { tFor } from "@/i18n/translate";
import { laborRows, missingItems, partName } from "./prices";
import { priceRows } from "./priceRows";

export function demoCatalog(db: DB): CatalogItem[] {
  const companyId = db.company?.id ?? "demo";
  const raw = db.company?.modules?.gutters?.settings;
  const t = tFor("en");
  const made = missingItems(companyId, [...laborRows(), ...priceRows(db, raw)], db.catalog, (p) => partName(t, p));
  const bps = companyMarkupBps(db.company);
  const mark = new Set(markupCandidates(made, new Set(made.map((it) => it.id))).map((it) => it.id));
  return made.map((it) => (mark.has(it.id) ? withCompanyMarkup(it, bps) : it));
}
