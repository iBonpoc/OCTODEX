/**
 * #5132: is there nothing to show because the company is not read yet? No React here. The demo and a phone with the company's
 * copy (also offline) — never; a record made before the first read — never (it is on the phone, it is shown). Then either the
 * read is on its way (`waiting` — a skeleton) or it gave nothing (`failed` — the error with «Повторить»): it failed, there is no
 * network, or it did not answer for `timeoutMs` (`actionTimeoutMs`) — never a skeleton that turns forever, never a false «пусто».
 */
export type FirstLoad = "none" | "waiting" | "failed";

export function firstLoadState(s: { mode: "demo" | "cloud"; online: boolean; failed: boolean; company: boolean; records: number; waitedMs: number; timeoutMs: number }): FirstLoad {
  if (s.mode !== "cloud" || s.company || s.records > 0) return "none";
  return s.failed || !s.online || s.waitedMs >= s.timeoutMs ? "failed" : "waiting";
}

/** the records the phone can hold before the first read — made by hand, each is shown (a task, a visit too) */
export function firstLoadRecords(db: Record<"customers" | "leads" | "jobs" | "estimates" | "tasks" | "visits", readonly unknown[]>): number {
  return db.customers.length + db.leads.length + db.jobs.length + db.estimates.length + db.tasks.length + db.visits.length;
}
