/** The reminders already sent about an invoice (events of the client's feed). Pure: no texts, no screens — test/moneySummary.test.ts. */
import type { DB } from "@/data/types";
import { dayKeyIn, getZone } from "@/features/zone";

/** reminders already sent about this invoice, newest first (events of the client's feed linked by meta.invoiceId) */
export const remindersOf = (db: Pick<DB, "activities">, invoiceId: string) =>
  db.activities.filter((a) => a.subjectType === "customer" && a.meta?.reminder === "1" && a.meta?.invoiceId === invoiceId).sort((a, b) => b.at.localeCompare(a.at));

/** #5374: reminded on the company's today — no second one today: «Напомнить всем», the list's row and the Home queue ask here */
export const remindedToday = (db: Pick<DB, "activities">, invoiceId: string, now: number = Date.now(), tz: string = getZone()) =>
  remindersOf(db, invoiceId).some((a) => dayKeyIn(a.at, tz) === dayKeyIn(now, tz));

/** what a reminder of an invoice carries in the feed, the phone's copy and the server's alike. By phone only «Да» to «Дозвонились?»
 *  records it, so the call is an answered one, as every recorded call has its outcome («Звонки» → «Дозвонились») */
export const reminderMeta = (invoiceId: string, channel: "sms" | "email" | "call"): Record<string, string> => ({ invoiceId, reminder: "1", ...(channel === "call" ? { outcome: "answered" } : {}) });
