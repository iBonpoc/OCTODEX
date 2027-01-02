/** #5646: the words of an opening — the question, «Вы открыли SMS в 2:14 PM», a colleague's, and «История»'s line. */
import type { DB, LeadOpen } from "@/data/types";
import type { DictKey } from "@/i18n/ru";

type T = (k: DictKey, p?: Record<string, string | number>) => string;
export interface OpenFormat {
  t: T;
  time: (iso: string) => string;
  day: (iso: string) => string;
  /** «сегодня» of the company: the day is not said */
  today: (iso: string) => boolean;
}

/** «в 2:14 PM», «14 дек. в 2:14 PM» */
export const openedWhen = (f: OpenFormat, at: string): string => (f.today(at) ? f.t("c5646.at", { time: f.time(at) }) : f.t("c5646.atDay", { day: f.day(at), time: f.time(at) }));

export function openWords(f: OpenFormat, db: Pick<DB, "members">, o: LeadOpen, me: string, source: string): { ask?: string; line: string } {
  const when = openedWhen(f, o.openedAt);
  if (o.memberId !== me) {
    const name = db.members.find((m) => m.id === o.memberId)?.name.split(" ")[0] ?? "—";
    return { line: f.t(`c5646.other.${o.channel}`, { name, source, when }) };
  }
  return { ask: f.t(`c5646.ask.${o.channel}`, { source }), line: f.t(`c5646.opened.${o.channel}`, { source, when }) };
}
