import type { Estimate } from "@/data/types";
import { isUniversal } from "@/features/estimateDoc";
import { isEstimateEditable } from "@/features/estimateStatus";
import { isForeign } from "@/features/foreignDeal";
import { officeEstimate } from "@/features/techPrices";

/** who looks: the role and the person */
export type EstimateViewer = Parameters<typeof officeEstimate>[1];

/**
 * May this person change the estimate by opening it (the pencil, «⋯ → Изменить», a press on a line): never another person's deal, the office's estimate
 * for the technician (its prices are hidden), an old one without a document; a client-signed one changes only through «don't sign — change it».
 */
export const canEditEstimate = (e: Estimate, who: EstimateViewer): boolean =>
  !isForeign(e) && !officeEstimate(e, who) && isUniversal(e) && isEstimateEditable(e.status) && e.status !== "awaiting_countersign";

/**
 * #5571 (spec 93 §4.1): what `/estimate/<id>` shows. A draft is one screen — its editor — for who may change it; everything else is read: what the client
 * has (sent, expired: with the pencil), what is signed or refused, what is not this person's to change.
 */
export const estimateScreen = (e: Estimate, who: EstimateViewer): "editor" | "view" => (e.status === "draft" && canEditEstimate(e, who) ? "editor" : "view");

/** the address where an estimate is changed: a draft — its own screen, any other — the editor over its card. `q` — the place in it («line=…», «option=…», «noCost=1») */
export const estimateEditHref = (e: Pick<Estimate, "id" | "status">, q = ""): string =>
  e.status === "draft" ? `/estimate/${encodeURIComponent(e.id)}${q ? `?${q}` : ""}` : `/estimate/new?id=${encodeURIComponent(e.id)}${q ? `&${q}` : ""}`;
