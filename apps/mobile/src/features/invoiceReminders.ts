/** The reminders already sent about an invoice (events of the client's feed). Pure: no texts, no screens — test/moneySummary.test.ts. */
import type { DB } from "@/data/types";
import { dayKeyIn, getZone } from "@/features/zone";

/** reminders already sent about this invoice, newest first (events of the client's feed linked by meta.invoiceId) */
export const remindersOf = (db: Pick<DB, "activities">, invoiceId: string) =>
  db.activities.filter((a) => a.subjectType === "customer" && a.meta?.reminder === "1" && a.meta?.invoiceId === invoiceId).sort((a, b) => b.at.localeCompare(a.at));

/** #5374: reminded on the company's today — no second one today: «Напомнить всем», the list's row and the Home queue ask here */
export const remindedToday = (db: Pick<DB, "activities">, invoiceId: string, now: number = Date.now(), tz: string = getZone()) =>
  remindersOf(db, invoiceId).some((a) => dayKeyIn(a.at, tz) === dayKeyIn(now, tz));
