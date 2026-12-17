import type { DB, ID } from "./types";

/**
 * #4529: work on a lead is a conversation with the client — the first estimate of a lead, or a module's first drawn thing on
 * it (Gutters: an element of a measurement on the lead), moves it from «new» to «replied» («На связи»). The server does it
 * itself (app.lead_work_started, triggers on estimates and on the module's tables — migrations 20261118100000/110000), for
 * every app version; this is the same rule at once on the phone (rule 6: offline), inside the same mutation, so «Вернуть»
 * takes it back with the work. No queued operation of its own: the server never needs one.
 *   only from «new» (further on, closed — nothing); the first reply is set once (the time of the work, never before the lead
 *   came); one history line «new → replied» with who did it. After the next full read the server's line replaces this one.
 */
export type LeadWorkVia = "estimate" | "measurement";

export function leadWorkNext(d: DB, leadId: ID | null | undefined, ids: { statusId: ID; at: string }, via: LeadWorkVia): DB {
  if (!leadId) return d;
  const l = d.leads.find((x) => x.id === leadId);
  if (!l || l.status !== "new") return d;
  const at = l.receivedAt && ids.at < l.receivedAt ? l.receivedAt : ids.at;
  return {
    ...d,
    leads: d.leads.map((x) => (x.id === leadId ? { ...x, status: "replied", firstResponseAt: x.firstResponseAt ?? at, lastActivityAt: ids.at } : x)),
    activities: [
      { id: ids.statusId, subjectType: "lead", subjectId: leadId, kind: "status", meta: { from: "new", to: "replied", via }, at, actorId: d.me },
      ...d.activities,
    ],
  };
}
