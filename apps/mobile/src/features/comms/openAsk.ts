/**
 * #5646 (docs/specs/98): «открыл окно» — не «отправил». An opening (`lead_opens`) is only a fact that a window was opened; whether
 * «Отправили?» still hangs is worked out from what else the lead has — no status of its own, so it works offline and never differs
 * between two phones.
 */
import type { Activity, DB, ID, Lead, LeadOpen } from "@/data/types";
import { isOpenLead } from "@/features/leads";

const OURS: readonly string[] = ["call", "sms", "email", "marketplace", "reply"];
const ENDED: readonly string[] = ["lost", "declined", "won"];

type Db = Pick<DB, "activities" | "leadOpens" | "estimates" | "jobs" | "attentionSnoozes">;

/** the events of the lead, of its client and that client's jobs */
function eventsOf(db: Db, l: Lead): Activity[] {
  const jobs = l.customerId ? new Set(db.jobs.filter((j) => j.customerId === l.customerId).map((j) => j.id)) : undefined;
  return db.activities.filter((a) => (a.subjectType === "lead" ? a.subjectId === l.id : a.subjectType === "customer" ? a.subjectId === l.customerId : a.subjectType === "job" && !!jobs?.has(a.subjectId)));
}

/** is the question of this opening still open */
function hangs(db: Db, l: Lead, o: LeadOpen, events: Activity[]): boolean {
  if (!isOpenLead(l) || l.archivedAt) return false;
  const after = (t: string | undefined) => !!t && t > o.openedAt;
  if (after(l.lastInboundAt)) return false;
  for (const a of events) {
    if (a.id === o.id) return false; // confirmed
    // a confirmation carries the opening's time; what counts for another person's question is when it was said
    if (!after(a.meta?.confirmed_at ?? a.at)) continue;
    if (a.direction === "in" || a.kind === "intake" || OURS.includes(a.kind)) return false; // the client came in, or we talked
    if (a.subjectType !== "lead") continue;
    if (a.kind === "assigned" && a.meta?.to !== o.memberId) return false;
    if (a.kind === "status" && (ENDED.includes(a.meta?.to ?? "") || ENDED.includes(a.meta?.from ?? ""))) return false;
  }
  if (db.estimates.some((e) => e.leadId === l.id && after(e.sentAt))) return false;
  return !db.attentionSnoozes?.some((s) => s.itemId === `lead-${l.id}` && after(s.at));
}

/** each person's latest opening for the lead (only the latest asks) */
function latest(db: Db, leadId: ID): LeadOpen[] {
  const by = new Map<ID, LeadOpen>();
  for (const o of db.leadOpens ?? []) if (o.leadId === leadId && (!by.has(o.memberId) || by.get(o.memberId)!.openedAt <= o.openedAt)) by.set(o.memberId, o);
  return [...by.values()];
}

/** the question this person is asked about the lead */
export function pendingOpen(db: Db, l: Lead, memberId: ID): LeadOpen | undefined {
  const mine = latest(db, l.id).find((o) => o.memberId === memberId);
  return mine && hangs(db, l, mine, eventsOf(db, l)) ? mine : undefined;
}

/** «Alex открыл SMS»: a colleague's open question, when this person has none of their own */
export function colleagueOpen(db: Db, l: Lead, memberId: ID): LeadOpen | undefined {
  if (pendingOpen(db, l, memberId)) return undefined;
  const events = eventsOf(db, l);
  return latest(db, l.id)
    .filter((o) => o.memberId !== memberId && hangs(db, l, o, events))
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt))[0];
}

/** «История»: «Открывали SMS · не подтверждено» — an opening nothing of the same way followed */
export function unconfirmedOpens(db: Pick<DB, "activities" | "leadOpens">, leadId: ID): LeadOpen[] {
  const events = db.activities.filter((a) => a.subjectType === "lead" && a.subjectId === leadId);
  return (db.leadOpens ?? [])
    .filter((o) => o.leadId === leadId && !events.some((a) => a.id === o.id || (a.kind === o.channel && a.direction !== "in" && a.at >= o.openedAt)))
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}
