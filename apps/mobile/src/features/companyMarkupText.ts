/** #2437 Б: the markup on materials as text — pure (test/companyMarkupUi.test.ts); the field is CompanyMarkupField.tsx */
import { CATALOG_MARKUP_MAX_BPS } from "@octo/estimating-engine";
import { formatBps, parseBpsUpTo } from "@/ui/numberInput";

/** «15%» — US format, as the other percents of the app */
export const markupPct = (bps: number): string => `${formatBps(bps)}%`;

/**
 * The text typed → the markup: empty → null (not chosen yet), a percent 0…1000 → its bps, «12,» → unfinished (the value
 * waits), anything else → «bad» (the value stays, the field says why). Pure: test/companyMarkupUi.test.ts.
 */
export function readMarkup(text: string, maxBps: number = CATALOG_MARKUP_MAX_BPS): { bps: number | null; bad: boolean; over?: true; unfinished?: true } {
  const p = parseBpsUpTo(text, maxBps);
  if (p.state === "empty") return { bps: null, bad: false };
  if (p.state === "ok") return { bps: p.value, bad: false };
  // «12,» — not a number yet, not an error either: the value waits
  if (p.state === "partial") return { bps: null, bad: false, unfinished: true };
  return { bps: null, bad: true, ...(p.over ? { over: true as const } : {}) };
}

