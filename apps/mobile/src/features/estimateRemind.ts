/**
 * «Напомнить» у отправленной сметы (спека 68 В8 (в), предложение согласовано crm/design 26.11; #2997): кнопка видна всегда; срок —
 * настройка компании `leadSettings.remindDays` (по умолчанию 3 дн.), отсчёт от отправки; срок не прошёл — кнопка тихая (`outline`),
 * прошёл — главная залитая и слово «Без ответа · N дн». Дни — календарные дни компании (#3162). Только чистое правило: без react-native.
 */
import { dayKeyIn, daysBetween, getZone } from "@/features/zone";

export type EstimateRemind = { days: number; overdue: boolean };

/** null — не отправленная смета или нет даты отправки */
export function estimateRemind(e: { status: string; sentAt?: string | null }, remindDays: number, now = Date.now(), tz: string = getZone()): EstimateRemind | null {
  if (e.status !== "sent" || !e.sentAt) return null;
  // #3162: calendar days of the company (sent yesterday evening — «1 дн» this morning), not 24-hour blocks
  const days = Math.max(0, daysBetween(dayKeyIn(e.sentAt, tz), dayKeyIn(now, tz)));
  return { days, overdue: days >= Math.max(1, remindDays) };
}
