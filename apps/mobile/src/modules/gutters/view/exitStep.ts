import type { DB } from "@/data/types";
import { isEstimateEditable } from "@/features/estimateStatus";
import type { MeasurementRow } from "../canvas/model";
import { autoEstimate } from "../estimateLink";
/**
 * #4472 (#4461, founder 16.12: «после замера непонятно, как сделать смету»): what leaving the canvas does with the estimate — the same on
 * every way out («Готово», «‹», the Android «назад»). `silent` — make it, join the lead's open estimate (a sent one too: a new version
 * «Изменена после отправки», #3048 А), or bring its own draft up to the drawing; a toast with «Вернуть» says so (as «Готово» did, #3027).
 * `none` — nothing: its OWN estimate that went to the client (sent) or was signed is never changed on the way out (story map S5g) — its
 * step «Обновить смету» stands in «Сейчас» of the lead and of the measurement's card (the director's call 16.12 on the reviews: no
 * question on the way out — DS Б3, §12.2а п.1); in step with the drawing; a draft drawing with no lead or client; nothing drawn; a tech.
 */
export type ExitStep = "silent" | "none";
export function exitStep(
  db: Pick<DB, "estimates"> & Partial<Pick<DB, "moduleData" | "company">>,
  m: Pick<MeasurementRow, "id" | "status" | "leadId" | "propertyId"> | null,
  x: { drawn: boolean; money: boolean },
): ExitStep {
  if (!m || !x.money || !x.drawn) return "none";
  return autoEstimate(db, m, true) ? "silent" : "none";
}

/** #4472: one address of «the estimate» from the measurement — its editor while it may be changed, else its card (signed: read only) */
export function estimateHref(db: Pick<DB, "estimates">, estimateId: string): string {
  const e = db.estimates.find((x) => x.id === estimateId);
  // a draft's own screen is its editor (#5571)
  return !e || (isEstimateEditable(e.status) && e.status !== "draft") ? `/estimate/new?id=${encodeURIComponent(estimateId)}` : `/estimate/${estimateId}`;
}
