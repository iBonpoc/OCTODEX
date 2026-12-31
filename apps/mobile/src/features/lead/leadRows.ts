/**
 * The words of a lead in the DS §12.11 list and object (design/gorix-ds/GORIX-DS.md §12.11 №16, object-cards «Лид»): pure, no React.
 * - `fmtWait` — «12 мин», «3 ч», «2 дн» (`waitShort`);
 * - `leadWaitLabel` — how long the client waits for our reply, the StatusPill on the right of the row («12 мин»), null when it is not our reply;
 * - `leadRowLine` — the one line under the name: «где он сейчас · что нужно · город» (a new lead — only «что · город»: the pill says the wait).
 */
import type { CatalogItem, Lead } from "@/data/types";
import type { DictKey } from "@/i18n";
import { isClosedLead, leadStatusView, type LeadTurn } from "@/features/leads";
import { waitShort } from "@/features/shortTime";
import { leadWordsShort } from "@/features/lead/leadWords";

type Tr = (k: DictKey, p?: Record<string, string | number>) => string;

/** "12 min", "3 h", "2 d" — the one short wait of the app (features/shortTime.ts) */
export const fmtWait = (m: number, t: Tr): string => waitShort(m, t);

/** the client waits for us: «12 мин» (the turn's colour goes with it); otherwise null */
export function leadWaitLabel(turn: LeadTurn, t: Tr): string | null {
  return turn.kind === "reply" ? fmtWait(turn.minutes, t) : null;
}

/**
 * Where the wait stands in the row (design/gorix-ds/GORIX-DS.md §12.11 №16 «сколько минут без ответа — первым словом строки»; audit 2.3 «плашка — только
 * где горит»): late (`bad`) — a StatusPill on the right; in time — the first word of the line, no pill (the name keeps its room at 390).
 */
export function leadWaitPlace(turn: LeadTurn): "pill" | "line" | null {
  if (turn.kind !== "reply") return null;
  return turn.status === "bad" ? "pill" : "line";
}

/** what the client asked for, short (#5091: `leadWordsShort` — message → service → the item's name), cut to the row */
export function leadWhat(l: Pick<Lead, "service" | "message" | "serviceItemId">, max = 32, catalog?: readonly Pick<CatalogItem, "id" | "name">[]): string {
  const m = leadWordsShort(l, catalog);
  return m.length > max ? `${m.slice(0, max - 1).trimEnd()}…` : m;
}

/** «Ответили · Interior painting · Arcadia»; the status word is left out for a new lead (the pill tells the wait) */
export function leadRowLine(l: Lead, turn: LeadTurn, o: { t: Tr; day: (iso: string) => string; source?: string; catalog?: readonly Pick<CatalogItem, "id" | "name">[] }): string {
  const { t } = o;
  const where =
    turn.kind === "snoozed"
      ? t("lead.turn.snoozed", { date: o.day(turn.until) })
      : isClosedLead(l) && l.lostReason
        ? l.lostReason === "other" && l.lostReasonText
          ? l.lostReasonText
          : t(`lead.reason.${l.lostReason}` as DictKey)
        : turn.kind === "reply" || l.status === "new" || l.status === "won" || isClosedLead(l)
          ? ""
          : t(leadStatusView[l.status].label);
  return [where, leadWhat(l, 32, o.catalog) || o.source, l.city].filter(Boolean).join(" · ");
}

/** the one main step of the lead (object-cards «Лид», «Порядок главной в коде») */
export type LeadStep = "reply" | "client" | "next" | "lowOrWait" | "remind" | "estimate" | "module" | "send" | "tasks" | "unsnooze" | "reopen";

/**
 * Ответить → Открыть клиента (не обслуживаем) → Что дальше? → Потерян или подождать? → Напомнить про смету → Составить смету
 * (записан на оценку, не мастер) → Задачи → Вернуть сейчас → Вернуть в работу; a won lead — «Открыть клиента». The same order the
 * card had (LeadCardBody before #2350), only one place now: the bar at the bottom.
 * #4473 (#4461, founder 16.12 «после замера непонятно, как сделать смету»; DS §12.2а п.1): the estimate's own steps come before the
 * generic ones once nothing more urgent waits (the client's message, a client we do not serve, a planned task, snoozed): `module` — the
 * step a module gives from its thing («Сделать смету» / «Обновить смету», `moduleLeadStep`; the core never knows what the thing is),
 * then `send` — the lead's draft goes to the client («Отправить смету», as the client's card). «Открыть смету» is never a step. The
 * caller passes them only to whom may do them (make an estimate here / send it).
 */
export function leadStepOf(
  l: Pick<Lead, "status" | "customerId" | "receivedAt" | "lastInboundAt">,
  turn: LeadTurn,
  o: { servable: boolean; tech: boolean; lostReason?: boolean; module?: "make" | "update"; draft?: boolean; draftEmpty?: boolean; /** #5509: it is of another thing than what went out (`leadDraftOf`) */ draftOther?: boolean },
): LeadStep | null {
  if (turn.kind === "reply") {
    // #4498 (founder 16.12 «замер уже сделан, а первым — ответить»): a new lead nobody marked answered, yet measured (the module's
    // step) or with a draft — we have talked to the client; the estimate is the step. «Ответить» stays first when the client wrote
    // again (a message after the first one), when the lead is past «new» (the client wrote last), with nothing made yet, or when the
    // only thing is an empty draft ($0 — never «Отправить смету» first, manager 16.12). No time of the work is compared: a draft's
    // savedAt moves on every edit and would hide a newer message (crm review #4498)
    const clientAfter = l.status !== "new" || (!!l.lastInboundAt && l.lastInboundAt > l.receivedAt);
    if (clientAfter) return "reply";
    if (o.module) return "module";
    return o.draft && !o.draftEmpty ? "send" : "reply";
  }
  if (!o.servable && l.customerId && !isClosedLead(l as Lead)) return "client";
  // a task the office planned stays the step (it has a title); a visit's step (no title), no step — the estimate's own first. Waiting
  // (crm review #4491): «Потерян или подождать?» is never hidden; on a sent estimate «Напомнить» stays — only the module's step (its
  // estimate is behind the thing, e.g. «Обновить смету») goes before it, a forgotten second draft does not. #5509: a draft of another
  // measurement than the one sent is not forgotten — its house still waits for its estimate
  const free = turn.kind === "noStep" || (turn.kind === "step" && !turn.title);
  const waiting = turn.kind === "wait" && turn.action !== "lostOrWait";
  if ((free || waiting) && o.module) return "module";
  // #4529 (manager 16.12, А): an empty draft ($0) is never «Отправить смету» — the lead talked to is «На связи» now, not «Ответить»
  if ((free || (waiting && (turn.about === "message" || !!o.draftOther))) && o.draft && !o.draftEmpty) return "send";
  if (turn.kind === "noStep") return "next";
  // waiting after only our message (no estimate went out): nothing to remind about yet — the next step is chosen (#2760)
  if (turn.kind === "wait") return turn.action === "lostOrWait" ? "lowOrWait" : turn.about === "estimate" ? "remind" : "next";
  // booked: the estimate is the step even beside a task — its own one first (#4473), never a second new estimate over a draft
  // #4493: an overdue task the office planned (a title, past due) is more urgent — it stays the step
  const lateTask = turn.kind === "step" && !!turn.title && turn.status === "bad";
  // #4493 (manager 16.12): an empty draft ($0) is never «Отправить смету» here either — the module's step, else «Что дальше?»
  if (turn.kind === "step")
    return l.status === "booked" && !o.tech && !lateTask ? (o.module ? "module" : o.draft ? (o.draftEmpty ? "next" : "send") : "estimate") : "tasks";
  if (turn.kind === "snoozed") return "unsnooze";
  if (isClosedLead(l as Lead)) return "reopen";
  return l.customerId ? "client" : null;
}
