/**
 * #5105 «Работа» по общему шаблону карточек (docs/design/2026-12-23-cards/SPEC.md): five tabs, where an old `?tab=` leads, and the
 * one short line under the name («2 выезда · Alex»). Pure; tested in test/jobSections.test.ts.
 */
export type JobSectionKey = "overview" | "visits" | "money" | "files" | "history";

/** the address of a section of before (8 tabs) opens the one that holds it now */
const OLD: Record<string, JobSectionKey> = { estimates: "money", invoices: "money", expenses: "money", orders: "money", photos: "files", notes: "history" };
const NOW: readonly string[] = ["overview", "visits", "money", "files", "history"];

export function jobSectionOf(tab: string | string[] | undefined): JobSectionKey {
  const t = (Array.isArray(tab) ? tab[0] : tab) ?? "";
  return NOW.includes(t) ? (t as JobSectionKey) : Object.hasOwn(OLD, t) ? OLD[t]! : "overview";
}

/** «Деньги» is not shown to who would find it empty (no sums, no invoices, no supplier orders) */
export function jobSectionKeys(see: { sums: boolean; invoices: boolean; orders: boolean }): JobSectionKey[] {
  return (NOW as JobSectionKey[]).filter((k) => k !== "money" || see.sums || see.invoices || see.orders);
}

/** «2 выезда · Alex, Dmitry» (the first names, each once); with no visit ahead (`ahead` false, or none at all) nothing else on «Обзор»
 *  says the tail of the job's name — it stands here, so it is not lost */
export function jobShortLine(visits: number, visitsWord: string, names: readonly string[], titleRest?: string, ahead = true): string | undefined {
  if (!visits) return titleRest;
  const who = [...new Set(names.map((n) => n.trim().split(/\s+/)[0]).filter(Boolean))].join(", ");
  return [ahead ? undefined : titleRest, visitsWord, who].filter(Boolean).join(" · ");
}
