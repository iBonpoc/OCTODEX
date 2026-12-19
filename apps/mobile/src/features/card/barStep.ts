/**
 * The bridge from a card's data to the template's main button (#4810, DS §8.9б): the facts the pure rules of `mainAction.ts` ask for,
 * built from the store's rows, and the words of an action. No view, no store call — unit-tested in test/cardBarStep.test.ts.
 *
 *   visitTodayOf — today's open visit of a job / lead / client as the card sees it: its step, whether this person is on it, its problem
 *   mainLabel    — the template's words for an action (`card.main.*`), «Collect $X» with the sum
 */
import type { Visit } from "@/data/types";
import { assigneesOf, dayDiffIn, type People } from "@/features/schedule";
import { visitProblem } from "@/features/visitStatus";
import type { MainAction, VisitToday } from "./mainAction";

/** a visit that is not over yet (the job's «next open visit»: not paid, not done) */
const isOpen = (v: Visit) => v.step !== "paid" && v.step !== "done";

/**
 * Today's visit for the main button: of the given visits the earliest one that is open and starts TODAY in the company's zone
 * (tomorrow's visit is not a step of the card: the day's list has it). `onVisit` — this person is one of its people.
 * undefined — nothing today. `id` — the visit the button opens.
 */
export function visitTodayOf(
  visits: readonly Visit[],
  o: { me: string | null | undefined; members: People; now: number; tz: string; lateAfterMin?: number },
): (VisitToday & { id: string }) | undefined {
  const today = visits
    .filter((v) => isOpen(v) && dayDiffIn(v.start, o.now, o.tz) === 0)
    .sort((a, b) => a.start.localeCompare(b.start));
  // the one this person is on first (a day may hold two visits of one job — his is his step), else the earliest
  const v = today.find((x) => !!o.me && assigneesOf(x).includes(o.me)) ?? today[0];
  if (!v) return undefined;
  return { id: v.id, step: v.step, onVisit: !!o.me && assigneesOf(v).includes(o.me), problem: visitProblem(v, o.members, o.now, o.lateAfterMin, o.tz) };
}

/** the template's words for an action: `card.main.<key>`; «Collect $X» carries the sum, «Remind <name>» the name when there is one */
export function mainLabel(t: (key: string, params?: Record<string, string | number>) => string, a: MainAction, money: (cents: number) => string): string {
  if (a.key === "collect") return t("card.main.collect", { amount: money(a.cents) });
  if (a.key === "remind" && a.name) return t("card.main.remindName", { name: a.name });
  return t(`card.main.${a.key}`);
}
