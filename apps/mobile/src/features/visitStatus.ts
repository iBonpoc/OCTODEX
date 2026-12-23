import type { StatusName } from "@octo/design-tokens";
import type { Visit, VisitStep } from "@/data/types";
import type { DictKey } from "@/i18n";
import { assigneesOf, dayDiffIn, lateKind, liveAssignees, type People } from "@/features/schedule";
import { DEFAULT_ZONE as LA } from "@/features/zone";

/** «Запланирован» says nothing more than a row's hour: the day's lists draw no pill for it (#4639: its tone is `info` now — grey
 *  «круг с чертой» reads as «отменён», DS §3.3) */
export const plainScheduled = (st: { label: DictKey }) => st.label === "st.scheduled";

/** the coloured edge of a visit's card on the Plan's board: a visit that only waits for its hour has none (as before #4639) — an edge
 *  on every card would say nothing, and «в пути» / «на объекте» would be lost among them */
export const visitEdge = (st: { status: StatusName; label: DictKey }): StatusName => (plainScheduled(st) ? "neutral" : st.status);

/** Visit status → DS status color (4+1) and word. */
export function visitStatus(
  v: Visit, members: People, now: number = Date.now(), lateAfterMin?: number, dueCents?: number, tz: string = LA,
): { status: StatusName; label: DictKey } {
  // nobody who can come — nobody, or only someone switched off or deleted (S22): one rule everywhere (schedule.ts)
  if (!liveAssignees(v, members).length) return { status: "warn", label: "st.unassigned" };
  // one rule for the chip, the list sign, «Требует внимания» and the office notice (docs/specs/03 П3c)
  // #2799 (founder #2768 В5 (б)): nobody started and the company's day of the window is over — «Не состоялся»; the same day it
  // stays «Опаздывает» (lateKind), not «Опаздывает» for ever (prototype audit 12 §2.3)
  if (visitMissed(v, members, now, tz)) return { status: "bad", label: "st.missed" };
  const late = lateKind(v, members, now, lateAfterMin);
  if (late) return { status: "warn", label: late === "en_route" ? "late.enRoute" : "late.notLeft" };
  const map: Record<VisitStep, { status: StatusName; label: DictKey }> = {
    scheduled: { status: "info", label: "st.scheduled" },
    en_route: { status: "info", label: "st.en_route" },
    on_site: { status: "info", label: "st.on_site" },
    working: { status: "info", label: "st.working" },
    signed: { status: "warn", label: "st.awaiting" },
    paid: { status: "ok", label: "st.paid" },
    // an inspection ends with "done" (no signature, no payment)
    done: { status: "ok", label: "st.done" },
  };
  // #2055: «Подпись» with nothing to pay waits for «Закрыть выезд», not for a payment; a visit closed so took no money
  if (v.step === "signed" && dueCents !== undefined && !(dueCents > 0)) return { status: "info", label: "st.signedToClose" };
  if (v.step === "paid" && v.payment && !(v.payment.amountCents > 0)) return { status: "ok", label: "st.done" };
  return map[v.step];
}

/**
 * «Не состоялся» (#2799, founder #2768 В5 (б); was «Пропущен» from the minute the window ended): a visit nobody started — the same
 * «not started» as lateKind (not on the way, nothing done on the checklist, people at work) — whose planned window (start + length)
 * ended on an EARLIER day of the company (its time zone, П4a). The whole day of the window it is «Опаздывает · N мин» (lateKind).
 * On the way stays «Опаздывает · в пути»: the tech is coming. A whole-day visit has no window to miss.
 */
export function visitMissed(v: Visit, members: People, now: number = Date.now(), tz: string = LA): boolean {
  if (v.closed || v.step !== "scheduled" || v.allDay) return false;
  if (!liveAssignees(v, members).length || v.checklist?.some((c) => c.done || !!c.na || (c.photoIds?.length ?? 0) > 0)) return false;
  const end = new Date(v.start).getTime() + (v.durationMin || 0) * 60_000;
  if (Number.isNaN(end) || now < end) return false;
  // the last minute of the window (an end at 12:00 AM belongs to the day before) is on a day before the company's today
  return dayDiffIn(Math.max(end - 1, new Date(v.start).getTime()), now, tz) < 0;
}

/** #2799 how long a visit is late: whole minutes from its planned start («Опаздывает · 40 мин»), 0 before it */
export const lateMinutes = (v: Pick<Visit, "start">, now: number = Date.now()): number => {
  const t = new Date(v.start).getTime();
  return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((now - t) / 60_000));
};

/** what is wrong with a visit's time: «Опаздывает» (the day of the window) or «Не состоялся» (from the next day), else nothing */
export type VisitProblem = "late" | "missed" | null;
export function visitProblem(v: Visit, members: People, now: number = Date.now(), lateAfterMin?: number, tz: string = LA): VisitProblem {
  if (visitMissed(v, members, now, tz)) return "missed";
  return lateKind(v, members, now, lateAfterMin) ? "late" : null;
}

/**
 * #2799 the main step of a visit nobody started (the matrix of a late visit, spec 68 В5 / С3): the people on it go («В пути»), late
 * or not; the office not on the visit reschedules it («Перенести») once it is late; «Не состоялся» — the office reschedules even its
 * own visit (the day is gone), a tech still may go. Rescheduling is the office's right (canPlan, like reschedule in the Plan).
 */
export type StartStep = "en_route" | "reschedule";
export function startStepOf(problem: VisitProblem, who: { office: boolean; onVisit: boolean }): StartStep {
  if (!who.office || !problem) return "en_route";
  if (problem === "missed") return "reschedule";
  return who.onVisit ? "en_route" : "reschedule";
}
/** the person looking is on the visit (one of its people) */
export const onVisit = (v: Visit, me: string | null | undefined) => !!me && assigneesOf(v).includes(me);
