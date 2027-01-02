/**
 * #2097 (founder 18.11, audit #2004 КЛ-09): «Позже» in «Разбор дел» puts a reason off until a day the office chooses, for
 * the whole company (public.attention_snoozes). The reason comes back by itself at 00:00 of that day in the company's
 * time zone. Pure: test/attentionSnooze.test.ts.
 */
import type { DB } from "@/data/types";
import { dayKeyIn, dayNumber, getZone, keyOfNumber, wallToInstant, type DayKey } from "@/features/zone";

/** the quick days of the «Позже» sheet (a day of one's own — after #2057's DateField) */
export const SNOOZE_DAYS = [
  { key: "tomorrow", days: 1 },
  { key: "days3", days: 3 },
  { key: "week", days: 7 },
] as const;
export type SnoozeKey = (typeof SNOOZE_DAYS)[number]["key"];

/** the company's day `days` after today */
export const snoozeDay = (days: number, now: number = Date.now(), tz: string = getZone()): DayKey => keyOfNumber(dayNumber(dayKeyIn(now, tz)) + days);

/** #2123: the first day «Выбрать дату…» lets one pick — the company's tomorrow (today and the past are not a «later») */
export const pickMin = (now: number = Date.now(), tz: string = getZone()): DayKey => snoozeDay(1, now, tz);

/** #2123 С2: a day of one's own puts off only to a day after the company's today */
export const canSnoozeTo = (day: DayKey, now: number = Date.now(), tz: string = getZone()): boolean => dayNumber(day) > dayNumber(dayKeyIn(now, tz));

/** when a reason put off to `day` comes back: 00:00 of that day in the company's zone */
export const snoozeUntil = (day: DayKey, tz: string = getZone()): string => wallToInstant(day, 0, tz);

/** #5505 «Понятно»: put off for good — the same record of the company, a day that never comes */
export const ACKED_UNTIL = "2100-01-01T00:00:00.000Z";

/** is the reason still put off now */
export function isSnoozed(db: Pick<DB, "attentionSnoozes">, itemId: string, now: number = Date.now()): boolean {
  const s = db.attentionSnoozes?.find((x) => x.itemId === itemId);
  return !!s && Date.parse(s.until) > now;
}

/** the list after putting `itemId` off until `until` (null — back now): one entry per reason */
export function withSnooze<T extends Pick<DB, "attentionSnoozes">>(d: T, itemId: string, until: string | null, at?: string): T {
  const rest = (d.attentionSnoozes ?? []).filter((x) => x.itemId !== itemId);
  return { ...d, attentionSnoozes: until ? [...rest, { itemId, until, ...(at ? { at } : {}) }] : rest };
}
