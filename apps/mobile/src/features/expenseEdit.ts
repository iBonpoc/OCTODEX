/**
 * An expense opened to correct it (#2009). Who may — the server's own rule (expenses_update, 20261117567000): the office any
 * expense, a technician and sales only the one they entered; a subcontractor never (the server does not even show him his). Which
 * jobs it may be moved to — t12_expense_job_guard: the office and sales any job, a technician one he has a visit on. Pure;
 * tested in test/expenseEdit.test.ts.
 */
import { realJob } from "@/cloud/inspectionBridge";
import { findJob } from "@/data/jobs";
import type { DB, Expense, ExpenseEdit, ID, Role } from "@/data/types";
import { isAssigned } from "@/features/schedule";
import type { DictKey } from "@/i18n";
import { canOpen, canSeeProfit } from "@/nav/roles";
import { meIsSub } from "@/nav/sections";

export const canEditExpense = (role: Role, db: Pick<DB, "me" | "members">, x: Pick<Expense, "memberId">): boolean =>
  canSeeProfit(role) || (x.memberId === db.me && !meIsSub(db));

export interface ExpenseJob {
  key: ID;
  /** its number and title */
  label: string;
  /** its client */
  subtitle?: string;
}

/**
 * The jobs the expense may be on, the newest number first; the one it is on now always stays (closed, cancelled, or not his any
 * more — `hidden` names a job this phone does not have). Another person's deal of a salesman is not offered (#4986).
 */
export function expenseEditJobs(db: Pick<DB, "jobs" | "cancelledJobs" | "visits" | "properties" | "customers" | "me">, role: Role, now: ID | null, hidden: string): ExpenseJob[] {
  const mine = role === "tech" ? new Set(db.visits.filter((v) => isAssigned(v, db.me)).map((v) => v.jobId)) : null;
  const current = now ? findJob(db, now) : undefined;
  const list = db.jobs.filter((j) => j.id !== now && !!realJob(j.id) && !j.moneyHidden && (!mine || mine.has(j.id)));
  const named = [...(current ? [current] : []), ...list]
    .sort((a, b) => (b.number ?? "").localeCompare(a.number ?? "", undefined, { numeric: true }))
    .map((j) => {
      const client = db.customers.find((c) => c.id === db.properties.find((p) => p.id === j.propertyId)?.customerId)?.name;
      return { key: j.id, label: [j.number, j.title].filter(Boolean).join(" · ") || (client ?? hidden), ...(client ? { subtitle: client } : {}) };
    });
  return now && !current ? [{ key: now, label: hidden }, ...named] : named;
}

/** where «Расход не найден» leads: «Расходы» for who may open them, else the job it was opened from, else «Главная» (rule 33) */
export function expenseExit(role: Role, db: Pick<DB, "jobs" | "cancelledJobs">, jobId: ID | null | undefined): { href: string; label: DictKey } {
  if (canOpen(role, "/money")) return { href: "/money", label: "exp.toList" };
  return jobId && findJob(db, jobId) ? { href: `/job/${jobId}`, label: "exp.toJob" } : { href: "/", label: "empty.home" };
}

type Say = (k: DictKey, p?: Record<string, string | number>) => string;
/**
 * The card «Правка расхода не сохранена»: every field the person changed and the value they gave it. What the expense already
 * holds (they entered it again, or another phone put the same) is not named — there is nothing left to do about it.
 */
export function expenseRejectedLines(db: Pick<DB, "expenses" | "jobs" | "cancelledJobs">, id: ID, edit: ExpenseEdit, t: Say, money: (cents: number) => string): string[] {
  const x = db.expenses.find((e) => e.id === id);
  const job = edit.jobId ? findJob(db, edit.jobId) : undefined;
  const words: Record<keyof ExpenseEdit, () => string> = {
    amountCents: () => t("exp.rej.amount", { v: money(edit.amountCents!) }),
    vendor: () => t("exp.rej.vendor", { v: edit.vendor || "—" }),
    category: () => t("exp.rej.category", { v: t(`exp.cat.${edit.category!}`) }),
    jobId: () => t("exp.rej.job", { v: edit.jobId ? (job && [job.number, job.title].filter(Boolean).join(" · ")) || t("exp.jobHidden") : t("exp.noJob") }),
  };
  return (["amountCents", "vendor", "category", "jobId"] as const).filter((k) => edit[k] !== undefined && !(x && x[k] === edit[k])).map((k) => words[k]());
}

/** the expense is so already (another phone put the same): the store wrote nothing, and nothing is lost (#5079) */
export const expenseHolds = (x: Required<ExpenseEdit>, edit: ExpenseEdit): boolean =>
  (Object.keys(edit) as (keyof ExpenseEdit)[]).every((k) => x[k] === edit[k]);

/** what the person changed: only the fields that differ from what the screen opened with, and what those held */
export function expenseChanges(opened: Required<ExpenseEdit>, now: Required<ExpenseEdit>): { edit: ExpenseEdit; was: ExpenseEdit } {
  const edit: Record<string, unknown> = {};
  const was: Record<string, unknown> = {};
  for (const k of ["amountCents", "vendor", "category", "jobId"] as const) {
    if (opened[k] === now[k]) continue;
    edit[k] = now[k];
    was[k] = opened[k];
  }
  return { edit: edit as ExpenseEdit, was: was as ExpenseEdit };
}
