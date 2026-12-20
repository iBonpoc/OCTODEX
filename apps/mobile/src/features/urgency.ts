/**
 * #4591 (founder 17.12.2026, #4588 п.3 вариант А; DS §12.12 «Рамка срочности»): when the «Сейчас» card wears the urgent frame.
 * Time runs and something waits on us — warn; the time is out (a lead past `replyBadMin` 15 min, an overdue step, a missed or late
 * visit in the bad tone) — bad. At rest — none (no yellow frame). One per screen: only the screen's one NowCard asks; list rows never.
 */
import type { StatusName } from "@octo/design-tokens";
import type { LeadTurn } from "./leads";
import type { LeadSettings } from "./leadSettings";

export type Urgency = "warn" | "bad";

/** a lead's card: waiting for our reply — warn, past the company's «bad» minutes — bad; an overdue step — bad */
export function leadUrgency(turn: LeadTurn, st: Pick<LeadSettings, "replyBadMin">): Urgency | undefined {
  if (turn.kind === "reply") return turn.minutes >= st.replyBadMin ? "bad" : "warn";
  if (turn.kind === "step" && turn.status === "bad") return "bad";
  return undefined;
}

/** a visit's card (Главная, «Выезды»): late (nobody left / on the way past the start) — warn, missed — bad; anything else — none
 *  (unassigned, waiting for payment are warn words, not a running clock) */
export function visitUrgency(st: { status: StatusName; label: string }): Urgency | undefined {
  if (st.label === "st.missed") return "bad";
  if (st.label === "late.enRoute" || st.label === "late.notLeft") return "warn";
  return undefined;
}

/**
 * #4894 (founder 20.12 on #4652, variant «А»; DS §12.12 «Рамка срочности»; the lead's threshold 20.12): what the office's Home «Сейчас»
 * shows instead of the next visit — the first urgent line: a lead waiting past the company's «bad» minutes (15+, red) or a late visit
 * of a crew (`late`: «не выехал» / «в пути, опаздывает» — orange; attention gives `late` as warn only); red before orange, each in the
 * order of «Требует действия». A lead waiting less than that stays in the list (not urgent). Checklists left undone, estimates,
 * invoices, tasks are never urgent here. A line without a step (`verb`) cannot be the card's one button, so it is skipped. My OWN late
 * visit (`own`: ids of visits assigned to me — the owner-operator) is not taken: the card stays that visit with «В пути» and its own
 * frame (`visitUrgency`), never «Позвонить клиенту» over my own step. Nothing urgent — undefined (the next visit, as before). A tech
 * never asks: the tech's «Сейчас» is their own visit.
 */
export function urgentFirst<T extends { kind: string; status: string; verb?: unknown; refId?: string }>(
  lines: T[],
  role: string,
  own?: ReadonlySet<string>,
): { line: T; urgency: Urgency } | undefined {
  if (role === "tech") return undefined;
  const lateOk = (x: T) => x.kind === "late" && (x.status === "bad" || x.status === "warn") && !(x.refId && own?.has(x.refId));
  const ok = lines.filter((x) => !!x.verb && ((x.kind === "lead" && x.status === "bad") || lateOk(x)));
  const bad = ok.find((x) => x.status === "bad");
  if (bad) return { line: bad, urgency: "bad" };
  const warn = ok.find((x) => x.status === "warn");
  return warn ? { line: warn, urgency: "warn" } : undefined;
}
