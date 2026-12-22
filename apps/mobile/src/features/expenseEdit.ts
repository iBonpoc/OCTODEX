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
import { canSeeProfit } from "@/nav/roles";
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
