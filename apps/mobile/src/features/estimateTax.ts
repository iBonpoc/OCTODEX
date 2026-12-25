/**
 * The estimate's sales tax in the editor (spec 2026-11-12 Р6, #1097): a new estimate takes the company's setting — off while
 * it is not set (#5154); on — one rate on the WHOLE amount after the discount (not by kind of line). The pure part: what turning it on or changing the rate does
 * to an OLD unsigned estimate whose tax was set «by kind» (only some groups taxed) — that changes the client's sum, so the person
 * is asked first with «was / will be» — and the company's rate it is turned on with (#5154). The money is the engine's (rule 8).
 */
import { DEFAULT_TAX, LINE_GROUPS, taxRatePpm, taxWithRatePpm, type CustomSettings, type TaxSettings } from "@octo/estimating-engine";
import type { Company, EstimateDoc, SalesTaxSetting } from "@/data/types";
import { optionTotals } from "./estimateDoc";

/** #5154: the company's setting as it may be used; without a right rate (1 … 1 000 000 ppm) it is not a setting — never a rate of our own */
export function salesTaxOf(v: unknown): SalesTaxSetting | undefined {
  const s = v as Partial<SalesTaxSetting> | null | undefined;
  if (!s || typeof s !== "object" || !Number.isInteger(s.ratePpm) || s.ratePpm! < 1 || s.ratePpm! > 1_000_000) return undefined;
  return { enabled: s.enabled === true, ratePpm: s.ratePpm! };
}

/** #5154: the company screen's draft with the setting put in */
export const salesTaxInDraft = <E extends { salesTax?: SalesTaxSetting }>(estimate: E, salesTax: SalesTaxSetting): E => ({ ...estimate, salesTax });

/** #5154: the switch of the company's setting in the screen's draft. On — with the rate typed before, none of our own (0: to be
 *  typed). Off — the rate is kept (the saved one, if the field was emptied); never a rate at all — the draft is as if untouched */
export function salesTaxSwitched<E extends { salesTax?: SalesTaxSetting }>(estimate: E, saved: SalesTaxSetting | undefined, on: boolean): E {
  if (on) return salesTaxInDraft(estimate, { enabled: true, ratePpm: estimate.salesTax?.ratePpm || saved?.ratePpm || 0 });
  const ratePpm = estimate.salesTax?.ratePpm || saved?.ratePpm;
  if (ratePpm) return salesTaxInDraft(estimate, { enabled: false, ratePpm });
  const { salesTax: _none, ...rest } = estimate;
  return rest as E;
}

/** the setting was changed by this save (company.save sends it only then) */
export const salesTaxDiffers = (was: SalesTaxSetting | undefined, now: SalesTaxSetting | undefined): boolean =>
  was?.enabled !== now?.enabled || was?.ratePpm !== now?.ratePpm;

/** #5154: what a company screen saves of the setting: the screen's own only when it was changed THERE (against the screen as it opened),
 *  else the company's as it is now — a screen opened before another director's «off» must not turn the tax on again */
export function salesTaxForSave<E extends { salesTax?: SalesTaxSetting }>(draft: E, opened: SalesTaxSetting | undefined, current: SalesTaxSetting | undefined): E {
  if (salesTaxDiffers(opened, draft.salesTax)) return draft;
  const { salesTax: _stale, ...rest } = draft;
  return (current ? { ...rest, salesTax: current } : rest) as E;
}

/** #5154: the tax a NEW estimate starts with — the company's setting, on the whole amount; not set or off — no tax */
export function companyTax(company: { estimate?: Pick<Company["estimate"], "salesTax"> } | null | undefined): TaxSettings {
  const s = salesTaxOf(company?.estimate?.salesTax);
  return s?.enabled ? wholeTax(DEFAULT_TAX, { enabled: true, ratePpm: s.ratePpm }) : { ...DEFAULT_TAX, groups: { ...DEFAULT_TAX.groups } };
}

type CompanyOf = Parameters<typeof companyTax>[0];

/** #5154 (founder 24.12.2026: no tax line while the company does not charge it): is there a tax row at all — the company charges
 *  sales tax, or THIS record has a tax of its own (on, or off with its rate kept: it can be put back). For an estimate and for a job */
export const taxRowShown = (company: CompanyOf, t: Pick<TaxSettings, "enabled" | "rateBps" | "ratePpm">): boolean =>
  !!salesTaxOf(company?.estimate?.salesTax)?.enabled || t.enabled || taxRatePpm(t) > 0;

/** an older document: tax on only some of the kinds of line */
export const isPartialTax = (t: TaxSettings): boolean => LINE_GROUPS.some((g) => !t.groups[g]);

/** every kind taxed, the tax on or off, the rate in ppm (and its basis points beside it for older phones) */
export function wholeTax(t: TaxSettings, patch: { enabled?: boolean; ratePpm?: number }): TaxSettings {
  const groups = { service: true, labor: true, material: true };
  const next: TaxSettings = { ...t, groups, enabled: patch.enabled ?? t.enabled };
  return patch.ratePpm === undefined ? next : taxWithRatePpm(next, patch.ratePpm);
}

/** an option whose client's sum changes: its name, the sum now and the sum after */
export interface TaxDiff {
  name: string;
  was: number;
  will: number;
}

export interface TaxChange {
  /** the settings to apply when the person agrees (or when no question is needed) */
  tax: TaxSettings;
  /** an old «by kind» estimate: the options whose client's sum changes (the tax is one for Good / Better / Best — any of them may move,
   *  not only the one that is open) — ask «was $X, will be $Y» for each before applying; null — nothing moves */
  ask: TaxDiff[] | null;
}

/** what turning the tax on/off or a new rate does to EVERY option of this document */
export function taxChange(doc: EstimateDoc, patch: { enabled?: boolean; ratePpm?: number }): TaxChange {
  const tax = wholeTax(doc.settings.tax, patch);
  if (!isPartialTax(doc.settings.tax)) return { tax, ask: null };
  const after: EstimateDoc = { ...doc, settings: { ...doc.settings, tax } as CustomSettings };
  const diffs = doc.options
    .map((o) => ({ name: o.name, was: optionTotals(doc, o).total, will: optionTotals(after, o).total }))
    .filter((d) => d.was !== d.will);
  return { tax, ask: diffs.length ? diffs : null };
}

/**
 * When an estimate was last SAVED: the phone's own mark in the document (`calc_inputs.savedAt`); one saved before the mark existed —
 * when it was sent; the last resort is estimates.updated_at, which the server also moves for a client's view, a signature or the
 * trash. The server's version rows have no save time of their own.
 */
export function estimateSavedAt(calcInputs: unknown, sentAt?: string, updatedAt?: string): string | undefined {
  const mark = (calcInputs as { savedAt?: unknown } | null | undefined)?.savedAt;
  return typeof mark === "string" && mark !== "" ? mark : sentAt || updatedAt || undefined;
}

/** #2456, #5154: «%» is pressed — the rate to put in the field at once: the company's, only while this estimate has no rate yet (a
 *  rate typed before «Выкл.» stays — undefined, nothing to change). Never a rate of our own: states differ */
export function prefillTaxRatePpm(current: TaxSettings, company: CompanyOf): number | undefined {
  return taxRatePpm(current) === 0 ? salesTaxOf(company?.estimate?.salesTax)?.ratePpm : undefined;
}

/**
 * #4416: the tax's toggle is a switch — a press anywhere turns it off. Off keeps the rate and the kinds (`enabled: false` only); an
 * old «by kind» setting cannot be turned on as it was (on asks «Пересчитать» to the whole amount), so its off brings `restore` — the
 * exact settings for «Вернуть» (rule 5); a plain tax — `restore: null`, no toast.
 */
export function taxOff(t: TaxSettings): { tax: TaxSettings; restore: TaxSettings | null } {
  return { tax: { ...t, enabled: false }, restore: t.enabled && isPartialTax(t) ? t : null };
}
