/**
 * DS §12.18 «Строка объекта» (#4317, founder 13.12.2026: «Я хочу крупно тип и номер работы»): every row of a visit, a job, an
 * estimate, an invoice, a payment, a lead, an order says WHAT it is — its kind's own icon on the left (one icon per kind in the
 * whole app), its kind and number as the title («Работа JOB-0002», «Смета EST-0004», «Выезд · пт, 20 нояб.»), the job's name and
 * the details under it; on the right a status (icon + word) or a sum in whole dollars (rule 31).
 * Pure: the words come from the caller's translator, so the rule is one and is unit-tested (test/objectRow.test.ts).
 */
import type { IconKey } from "@/ui/primitives";
import type { DictKey } from "@/i18n";
import type { Visit } from "@/data/types";

export type ObjectKind = "visit" | "job" | "estimate" | "invoice" | "payment" | "lead" | "order";

/** one icon per kind in the whole app (design/gorix-ds/tokens/icons.json) */
export const OBJECT_ICON = {
  visit: "calendar",
  job: "wrench",
  estimate: "estimate",
  invoice: "invoice",
  payment: "receipt",
  lead: "leads",
  order: "truck",
} as const satisfies Record<ObjectKind, IconKey>;

/** the kind's word — the existing keys of «Линия работы» (line.kind.*), no new words */
export const OBJECT_WORD: Record<ObjectKind, DictKey> = {
  visit: "line.kind.visit",
  job: "cc.kind.job",
  estimate: "line.kind.estimate",
  invoice: "line.kind.invoice",
  payment: "line.kind.payment",
  lead: "sync.kind.lead",
  order: "line.kind.order",
};

/**
 * The row's title: the kind and its number — «Работа JOB-0002»; a visit has no number, its day says which one — «Выезд · пт, 20 нояб.»;
 * nothing to add — the kind alone («Смета» of a draft without a number).
 */
export function objectTitle(kind: ObjectKind, word: string, ref?: string | null): string {
  const r = ref?.trim();
  if (!r) return word;
  return kind === "visit" ? `${word} · ${r}` : `${word} ${r}`;
}

/**
 * #4317 (founder: «прошедшее и несостоявшееся не „впереди“»): the client's open visits in two groups — «Впереди» (today and later,
 * a late one too: its day is not over) and «Требует шага» (nobody started and its day is over — `missed`, the same rule as the
 * status «Не состоялся», visitStatus.ts). The order: the nearest first ahead, the oldest first among the missed.
 */
export function splitOpenVisits(open: Visit[], missed: (v: Visit) => boolean): { ahead: Visit[]; needStep: Visit[] } {
  const ahead: Visit[] = [];
  const needStep: Visit[] = [];
  for (const v of open) (missed(v) ? needStep : ahead).push(v);
  const byStart = (a: Visit, b: Visit) => a.start.localeCompare(b.start);
  return { ahead: ahead.sort(byStart), needStep: needStep.sort(byStart) };
}
