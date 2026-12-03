/** The client's page of a change order (#3131 В3б-2b): the server's refusals in the client's words. Pure: test/changeOrderPortal.test.ts. */
import type { DictKey } from "@/i18n";

/** the server's refusals in the client's words: a member of the company signing by the client's link; no network; anything else */
export function changeOrderPortalFail(t: (k: DictKey) => string, e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/client signs on the link/i.test(m)) return t("portalPreview.sign");
  if (/link is not valid|job is closed|change order: it is/i.test(m)) return t("est.portal.invalid");
  // the office changed it after the client opened the page: the page reloads and shows it as it is now (security-check S3)
  if (/another amount|changed after the client saw it|changed meanwhile/i.test(m)) return t("chg.p.changed");
  return /fetch|network|timeout|abort/i.test(m) ? t("portal.offline") : t("portal.failed");
}
