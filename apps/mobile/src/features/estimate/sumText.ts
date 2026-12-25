/** #5314: an estimate's sum in a row of any list — «Сумма не посчитана» while a choice of the client holds its price, never «$0» or a part of it */
import type { Estimate } from "@/data/types";
import type { DictKey } from "@/i18n";
import { unsummed } from "../estimateDoc";

export const estimateSum = (e: Estimate, money: (cents: number) => string, t: (k: DictKey) => string): string => (unsummed(e) ? t("est.open.sum") : money(e.totalCents));
/** the sum for a line that shows none when there is none (a notification, a history line) */
export const estimateCents = (e: Estimate): number | undefined => (unsummed(e) ? undefined : e.totalCents);
