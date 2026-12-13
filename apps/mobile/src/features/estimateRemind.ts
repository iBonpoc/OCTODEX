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

/**
 * #2802 (спека 68 В8, С8/С9): сколько смета ждёт ответа — для «Требует внимания» и знака в списках. Отсчёт — от последнего
 * напоминания по этой смете (activity {reminder:"1", estimateId}, как у счёта), иначе от отправки; пороги — настройка компании:
 * `remindDays` — пора напомнить (warn), `lostOrWaitDays` — «потерян или ждём?» (bad). Ответ клиента закрывает сам статус сметы.
 */
export type EstimateWait = { since?: string; remindDays: number; lostOrWaitDays: number };

export function lastEstimateReminder(db: { activities: { at: string; meta?: Record<string, string> }[] }, estimateId: string): string | undefined {
  let last: string | undefined;
  for (const a of db.activities) if (a.meta?.reminder === "1" && a.meta?.estimateId === estimateId && (!last || a.at > last)) last = a.at;
  return last;
}

export function estimateWaitOf(
  db: { activities: { at: string; meta?: Record<string, string> }[] },
  e: { id: string; sentAt?: string | null },
  st: { remindDays: number; lostOrWaitDays: number },
): EstimateWait {
  const r = lastEstimateReminder(db, e.id);
  const since = r && (!e.sentAt || r > e.sentAt) ? r : e.sentAt ?? undefined;
  const remindDays = Math.max(1, st.remindDays);
  return { since, remindDays, lostOrWaitDays: Math.max(remindDays + 1, st.lostOrWaitDays) };
}
