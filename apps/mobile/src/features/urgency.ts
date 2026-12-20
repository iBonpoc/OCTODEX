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

/** the attention kinds that run on a clock (#4894): a lead waiting for our reply, a late visit, a missed one — the rest of «Требует действия»
 *  (estimates, invoices, tasks…) is never urgent in the sense of «Сейчас» */
export const URGENT_KINDS: readonly string[] = ["lead", "late", "visitMissed"];

/**
 * #4894 (founder 20.12 on #4652, variant «А»; DS §12.12 «Рамка срочности»): what the office's Home «Сейчас» shows instead of the next
 * visit — the first urgent line: red (`bad`) before orange (`warn`), each in the order of «Требует действия»; a line without a step
 * (`verb`) cannot be the card's one button, so it is skipped. Nothing urgent — undefined (the next visit, as before). A tech never asks:
 * the tech's «Сейчас» is their own visit, with its own frame (`visitUrgency`).
 */
export function urgentFirst<T extends { kind: string; status: string; verb?: unknown }>(lines: T[], role: string): { line: T; urgency: Urgency } | undefined {
  if (role === "tech") return undefined;
  const ok = lines.filter((x) => URGENT_KINDS.includes(x.kind) && !!x.verb);
  const bad = ok.find((x) => x.status === "bad");
  if (bad) return { line: bad, urgency: "bad" };
  const warn = ok.find((x) => x.status === "warn");
  return warn ? { line: warn, urgency: "warn" } : undefined;
}
