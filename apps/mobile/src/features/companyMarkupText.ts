/** #2437 Б: the markup on materials as text — pure (test/companyMarkupUi.test.ts); the field is CompanyMarkupField.tsx */
import { CATALOG_MARKUP_MAX_BPS } from "@octo/estimating-engine";
import { formatBps, parseBpsUpTo, type Parsed } from "@/ui/numberInput";

/** «15%» — US format, as the other percents of the app */
export const markupPct = (bps: number): string => `${formatBps(bps)}%`;

/** The text typed as a markup: a percent 0…1000 (the deposit has its own ceiling); empty is «not chosen yet» (the field's null) */
export const parseMarkup = (text: string, maxBps: number = CATALOG_MARKUP_MAX_BPS): Parsed<number> => parseBpsUpTo(text, maxBps);
