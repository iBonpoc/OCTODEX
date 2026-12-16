/**
 * #2656 (rule 16, step 2 of #2478): «don't sign — change it» names the client's signature it takes off — the option the
 * phone saw signed (reopen_signed_estimate). The cloud has it in `approval` once the estimate is read back; right after a
 * signature on this phone (store.signEstimate, maybe without the network) there is no `approval` yet — the server signed
 * the version's first option then (sign_estimate_on_site: `order by position, created_at limit 1`), so is the doc's first
 * option. No option known (a legacy quick estimate without a doc): nothing — the server refuses for good with a card
 * («the client signed meanwhile»), never takes off a signature it was not shown.
 */
import type { Estimate } from "./types";

export const signedOptionOf = (e: Pick<Estimate, "status" | "approval" | "signature" | "doc">): string | undefined => {
  if (e.status !== "awaiting_countersign") return undefined;
  if (e.approval) return e.approval.optionId;
  return e.signature ? e.doc?.options[0]?.id : undefined;
};

/** the op's field: `signedOptionId` when one is known, nothing otherwise */
export const withSignedOption = (e: Pick<Estimate, "status" | "approval" | "signature" | "doc">): { signedOptionId?: string } => {
  const o = signedOptionOf(e);
  return o ? { signedOptionId: o } : {};
};
