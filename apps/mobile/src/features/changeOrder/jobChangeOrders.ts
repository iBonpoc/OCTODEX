/**
 * The «Доп. работы» section of a job's «Обзор» (#3849, decision #3848; spec 82 §14.4 «Обзор работы» and «Мастер»): what it shows.
 * - none and the role may write one (canWriteChangeOrder) — the one button «＋ Доп. работы»; none and may not — no section;
 * - one or more — a row each (its own frame, rule 12), the declined ones last (they are not in the job's sum);
 * - the sum by the title — only of TWO or more approved ones (one approved says its sum on its own row — never one figure twice),
 *   with its sign (a change order can be a minus); the job's sum counts only the approved (§14 «Слова»);
 * - two marks apart (crm review): «не отправлены N» — drafts, the next step is ours; «ждут ответа N» — sent, the client's;
 * - who does not see the money (the tech, §7, §14.5) — never a sum: `sum` is null.
 * The job's whole «Смета + доп. работы $Z» is said once — in «Сейчас»; this section never repeats it. Pure: test/jobChangeOrders.test.ts.
 */
import type { ChangeOrder } from "@/data/types";

export type JobChangeOrdersView =
  | { kind: "none" }
  | { kind: "add" }
  | { kind: "list"; rows: ChangeOrder[]; sum: number | null; notSent: number; /** #5522: the link is made on this phone and not sent yet */ idle: number; waiting: number };

export function jobChangeOrdersView(rows: readonly ChangeOrder[], a: { canWrite: boolean; showMoney: boolean; idle?: readonly string[] }): JobChangeOrdersView {
  if (!rows.length) return a.canWrite ? { kind: "add" } : { kind: "none" };
  const approved = rows.filter((c) => c.status === "approved");
  const sum = a.showMoney && approved.length > 1 && !approved.some((c) => c.amountHidden) ? approved.reduce((s, c) => s + c.amountCents, 0) : null;
  return {
    kind: "list",
    // the order kept (by number), the declined ones moved to the end
    rows: [...rows.filter((c) => c.status !== "declined"), ...rows.filter((c) => c.status === "declined")],
    sum,
    notSent: rows.filter((c) => c.status === "draft").length,
    idle: rows.filter((c) => c.status === "sent" && a.idle?.includes(c.id)).length,
    waiting: rows.filter((c) => c.status === "sent" && !a.idle?.includes(c.id)).length,
  };
}
