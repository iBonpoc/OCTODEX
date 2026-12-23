/**
 * #5132: is there nothing to show because the company is not read yet? No React here. The demo and a phone with the company's
 * copy (also offline) — never; a record made before the first read — never (it is on the phone, it is shown); a failed read
 * or no network — never a skeleton that turns forever.
 */
export function firstLoadWaiting(s: { mode: "demo" | "cloud"; online: boolean; failed: boolean; company: boolean; records: number }): boolean {
  return s.mode === "cloud" && s.online && !s.failed && !s.company && s.records === 0;
}

/** the records the phone can hold before the first read — made by hand, each is shown (a task, a visit too) */
export function firstLoadRecords(db: Record<"customers" | "leads" | "jobs" | "estimates" | "tasks" | "visits", readonly unknown[]>): number {
  return db.customers.length + db.leads.length + db.jobs.length + db.estimates.length + db.tasks.length + db.visits.length;
}
