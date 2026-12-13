/**
 * Computed signs on list cards (docs/15-story-map.md §5 «вычисляемые»): NOT statuses.
 * Shown as a second chip next to the status, never stored, set and removed only by these rules.
 * Thresholds are the same as «Требует внимания» (features/attention.ts) so a card and the attention list agree.
 * Unit-tested in test/listSigns.test.ts: when each sign appears and when it goes away.
 */
import { dayKeyIn, daysBetween, dueDayKey, getZone } from "./zone";
import type { EstimateWait } from "./estimateRemind";
import { LEAD_SETTINGS_DEFAULT } from "./leadSettings";
import type { DictKey } from "@/i18n";
import type { DB, Estimate, Invoice, Lead, Visit } from "@/data/types";
import { assigneesOf, isOpenVisit, lateKind, overlaps, type People } from "./schedule";

export interface Sign {
  key: DictKey;
  params?: Record<string, number>;
  tone: "warn" | "bad";
}

const DAY = 86_400_000;
const days = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));

/**
 * Estimate sent and not answered (#2802): from the company's `remindDays` (warn — time to remind), from `lostOrWaitDays` (bad); counted
 * from the last reminder of this estimate, else from the send (`estimateWaitOf`). Without `w` — the defaults (3 / 14) from the send.
 * Goes away when it is approved or declined. The same rule as «Требует внимания» (attention.ts) — a card and the list agree.
 */
export function estimateSigns(e: Pick<Estimate, "status" | "sentAt">, now = Date.now(), w?: EstimateWait, tz = getZone()): Sign[] {
  if (e.status !== "sent" || !e.sentAt) return [];
  const ww = w ?? { since: e.sentAt, remindDays: LEAD_SETTINGS_DEFAULT.remindDays, lostOrWaitDays: LEAD_SETTINGS_DEFAULT.lostOrWaitDays };
  // #4312 (руководитель): days are the company's calendar days (not 24-hour periods, not UTC); the thresholds count from the last
  // reminder (a reminder gives the client time again), the number «Без ответа N дн» from the send (how long the client has been silent)
  const today = dayKeyIn(new Date(now).toISOString(), tz);
  const since = (iso: string) => Math.max(0, daysBetween(dayKeyIn(iso, tz), today));
  const waited = since(ww.since ?? e.sentAt);
  if (waited < ww.remindDays) return [];
  return [{ key: "att.noReplyDays", params: { d: since(e.sentAt) }, tone: waited >= ww.lostOrWaitDays ? "bad" : "warn" }];
}

/** Invoice with a balance: overdue N days (bad) after the due day; due today / tomorrow (warn). Goes away when fully paid. */
export function invoiceSigns(i: Pick<Invoice, "totalCents" | "paidCents" | "dueDate">, now = Date.now(), tz: string = getZone()): Sign[] {
  if (i.paidCents >= i.totalCents || !i.dueDate) return [];
  // calendar days of the company (the same rule as selectors.isOverdue and the server), not hours from the phone's midnight
  const left = daysBetween(dayKeyIn(now, tz), dueDayKey(i.dueDate, tz));
  if (left < 0) return [{ key: "card.sign.overdueDays", params: { d: -left }, tone: "bad" }];
  if (left === 0) return [{ key: "card.sign.dueToday", tone: "warn" }];
  if (left === 1) return [{ key: "card.sign.dueTomorrow", tone: "warn" }];
  return [];
}

/** Open lead we could not reach 2+ times in a row. Goes away on the first answered call (store resets callAttempts) or when the lead moves on. */
export const MISSED_CALLS_MIN = 2;
export function leadSigns(l: Pick<Lead, "status" | "callAttempts">): Sign[] {
  const n = l.callAttempts ?? 0;
  if ((l.status !== "new" && l.status !== "replied") || n < MISSED_CALLS_MIN) return [];
  return [{ key: "card.sign.missedCalls", params: { n }, tone: "warn" }];
}

/** Visit late: start + the company's «late» minutes (15 by default) passed, nobody on site (docs/specs/03 П3c). «On the way» does not clear it; on site, a closed
 *  visit or a ticked checklist item do. The one rule of features/schedule.ts lateKind (same as visits.tsx and attention.ts). */
export function visitSigns(v: Parameters<typeof lateKind>[0], members: People, now: number = Date.now(), lateAfterMin?: number): Sign[] {
  const late = lateKind(v, members, now, lateAfterMin);
  return late ? [{ key: late === "en_route" ? "late.enRoute" : "late.notLeft", tone: "warn" }] : [];
}

/**
 * Visit «Накладка» (docs/specs/03 П3c п. 8, map §5): an open visit overlaps another open visit of one of its people by
 * [start, end); touching ends is not an overlap; cancelled (not loaded) and closed visits do not count. A warning, not a ban.
 * The one rule of features/schedule.ts overlaps (the same as the booking form). Shown on both cards; no «Требует внимания» item.
 */
export function overlapSigns(db: Pick<DB, "visits">, v: Visit): Sign[] {
  if (!isOpenVisit(v)) return [];
  return overlaps(db, assigneesOf(v), v.start, v.durationMin, v.id, !!v.allDay).length ? [{ key: "card.sign.overlap", tone: "warn" }] : [];
}
