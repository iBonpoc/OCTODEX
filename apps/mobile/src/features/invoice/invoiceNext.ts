import { daysOverdue, isOverdue } from "@/data/selectors";
import type { DictKey } from "@/i18n";
import type { Invoice } from "@/data/types";

/**
 * «What now and what next» of an invoice card (DS §12.3 п.2, #1495): one line under the title, from the invoice's own facts —
 * overdue by N days (with the last reminder, or without), waiting for the due day (sent or not yet), paid in full.
 * Pure: the screen puts `key` through `t` with `params`.
 */
export type InvoiceNext = { key: DictKey; params?: Record<string, string | number> };

export function invoiceNext(
  inv: Pick<Invoice, "totalCents" | "paidCents" | "dueDate" | "sentAt">,
  lastReminderDay: string | undefined,
  dueDay: string,
  now = Date.now(),
  tz?: string,
): InvoiceNext {
  if (inv.paidCents >= inv.totalCents) return { key: "inv.next.paid" };
  if (inv.dueDate && isOverdue(inv.dueDate, now, tz)) {
    const d = daysOverdue(inv.dueDate, now, tz);
    return lastReminderDay ? { key: "inv.next.overdueReminded", params: { d, date: lastReminderDay } } : { key: "inv.next.overdueNoReminder", params: { d } };
  }
  return inv.sentAt ? { key: "inv.next.waiting", params: { date: dueDay } } : { key: "inv.next.notSent", params: { date: dueDay } };
}

/**
 * DS §12.13.0 part 2 (#4015 PR 4): the ONE fact after the status in the invoice's head — what next, never the state again (the
 * status already says «Просрочен 9 дн», «Ждёт оплаты», «Оплачено»): overdue — whether it was reminded; not sent yet — that and the
 * due day; waiting or partly paid — the due day; paid — the day of the last payment alone (none known — no fact). Days come formatted.
 */
export function invoiceHeadFact(
  inv: Pick<Invoice, "totalCents" | "paidCents" | "dueDate" | "sentAt">,
  d: { reminded?: string; due: string; paidOn?: string },
  now = Date.now(),
  tz?: string,
): InvoiceNext | { text: string } | undefined {
  // «✓ Оплачено · 12 нояб»: the day alone — «Оплачен 12 нояб» would say the state twice
  if (inv.paidCents >= inv.totalCents) return d.paidOn ? { text: d.paidOn } : undefined;
  if (inv.dueDate && isOverdue(inv.dueDate, now, tz)) return d.reminded ? { key: "proto.money.reason.reminded", params: { date: d.reminded } } : { key: "proto.money.reason.noReminder" };
  // #4278 (crm-review «не взято»): reminded before the due day — said too («Срок 20 дек · напомнили 12 дек»), as Jobber
  if (inv.sentAt && d.reminded) return { key: "inv.next.dueReminded", params: { date: d.due, reminded: d.reminded } };
  return inv.sentAt ? { key: "money.due", params: { date: d.due } } : { key: "inv.next.notSent", params: { date: d.due } };
}
