/**
 * What of an estimate is sold: the option the client signed (not signed — the only one), without the add-ons he did not take
 * (`approval.addonIds`; a line's own `selected` is the sender's first guess, never the client's answer). One rule for the supplier's order
 * (purchaseOrders.ts) and the crew's sheet (#5173): they never tell two different things of one job. Pure.
 */
import type { CustomLine, CustomOption } from "@octo/estimating-engine";
import type { Estimate } from "@/data/types";

type Est = Pick<Estimate, "doc" | "approval">;
export const soldOption = (est: Est | undefined): CustomOption | undefined =>
  est?.doc ? (est.doc.options.find((o) => o.id === est.approval?.optionId) ?? (est.doc.options.length === 1 ? est.doc.options[0] : undefined)) : undefined;
export const isSold = (est: Est, l: Pick<CustomLine, "id" | "optional">): boolean => !l.optional || (est.approval?.addonIds ?? []).includes(l.id);
export const soldLines = (est: Est | undefined): CustomLine[] => (est ? (soldOption(est)?.lines ?? []).filter((l) => isSold(est, l)) : []);
