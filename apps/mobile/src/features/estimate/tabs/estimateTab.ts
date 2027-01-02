/**
 * #5639 / #5571 (spec 96 §6.1, the founder 01.01.2027: «смета 3 вкладки. Окей, подходит»): «Смета · Файлы · История» of an estimate. Which one an
 * address opens. Pure: test/estimateTab.test.ts.
 */
export type EstimateTab = "estimate" | "files" | "history";
export type EstimateTabParams = { tab?: string; line?: string; option?: string; noCost?: string; send?: string };

/** an address that names a place of the estimate itself — a line, a variant, the send — is «Смета», whatever tab it also names; one that is not there — too */
export const estimateTab = (p: EstimateTabParams, there: readonly EstimateTab[]): EstimateTab => {
  if (p.line || p.option || p.noCost || p.send) return "estimate";
  return there.find((k) => k === p.tab) ?? "estimate";
};

/** what a press writes into the address: the tab, and nothing that would lead back to a place of the estimate */
export const tabAddress = (k: EstimateTab): Record<keyof EstimateTabParams, string | undefined> => ({ tab: k === "estimate" ? undefined : k, line: undefined, option: undefined, noCost: undefined, send: undefined });
