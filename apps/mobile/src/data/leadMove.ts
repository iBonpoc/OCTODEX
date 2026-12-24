/**
 * #4841 «Не тот клиент?»: a lead goes from the wrong client to another one, to a new one or back to no client — what the phone writes at once
 * (`leadMoveNext`) and why it may not (`leadMoveBlock`). The same rules as public.move_lead_client (docs/specs/04 §16); the server also sees
 * what the phone does not hold (the Trash, another phone's records) and answers with the same words (REJECT_REASONS). Pure.
 * The measurements follow the lead on the server; the people of an existing client come with the next read, as after `lead.link`.
 */
import { canServe } from "@/features/clients";
import { sentOnceAt } from "@/features/estimateStatus";
import { fullPhoneKey, leadPeopleOf, peopleOf, requestLanguage, withRequestLanguage } from "./people";
import type { Customer, DB, ID, Lead, Person, Property } from "./types";

export type LeadMoveBlock =
  | "lead_client_changed" | "lead_client_made_here" | "lead_is_won" | "lead_estimate_sent" | "lead_has_job" | "lead_visit_started" | "lead_visit_office"
  | "lead_estimate_other_client" | "lead_estimate_not_yours" | "lead_unlink_has_work" | "lead_client_no_service";
/** where the lead goes: an existing client, a new one made from the lead, or no client */
export type LeadMoveTo = { customerId: ID } | "new" | null;

const keysOf = (people: readonly Person[]) => [
  ...people.flatMap((p) => p.phones.map((x) => fullPhoneKey(x.number))),
  ...people.flatMap((p) => p.emails.map((x) => x.address.trim().toLowerCase())),
].filter(Boolean);

/** the client was made from this very lead: nothing else at him, nobody but the lead's people — he is merged with the right one, not left empty */
export function madeFromLead(db: DB, l: Lead): boolean {
  const c = db.customers.find((x) => x.id === l.customerId);
  // an older client the lead was linked to is never «made here»; without his date the server decides
  if (!c?.createdAt || Date.parse(c.createdAt) < Date.parse(l.receivedAt)) return false;
  const other = (x: { customerId?: ID | null }) => x.customerId === c.id;
  if (db.leads.some((x) => other(x) && x.id !== l.id) || db.jobs.some(other) || db.invoices.some(other) || db.estimates.some((e) => other(e) && e.leadId !== l.id)) return false;
  const mine = new Set(keysOf(leadPeopleOf(l)));
  const his = peopleOf(c).map((p) => keysOf([p]));
  return his.length > 0 && his.every((k) => k.some((x) => mine.has(x)));
}

/** why the lead cannot go there (what the phone knows); null — it can */
export function leadMoveBlock(db: DB, l: Lead, to: LeadMoveTo): LeadMoveBlock | null {
  const estimates = db.estimates.filter((e) => e.leadId === l.id);
  const visits = db.visits.filter((v) => v.leadId === l.id);
  const toId = to && to !== "new" ? to.customerId : undefined;
  if (estimates.some((e) => e.moneyHidden)) return "lead_estimate_not_yours";
  if (madeFromLead(db, l)) return "lead_client_made_here";
  if (l.status === "won") return "lead_is_won";
  if (visits.some((v) => v.jobId) || db.jobs.some((j) => estimates.some((e) => e.id === j.estimateId))) return "lead_has_job";
  if (estimates.some((e) => e.status !== "draft" || sentOnceAt(e))) return "lead_estimate_sent";
  if (estimates.some((e) => e.customerId !== l.customerId && e.customerId !== toId)) return "lead_estimate_other_client";
  if (visits.some((v) => v.step !== "scheduled")) return "lead_visit_started";
  if (to === null) return estimates.length || visits.length ? "lead_unlink_has_work" : null;
  if (toId && !canServe(db, toId) && (estimates.length || visits.some((v) => !v.closed))) return "lead_client_no_service";
  return null;
}

/** the request's language leaves the first client with the request (the server knows the link by its time; here — the same language, still marked as a request's) */
function withoutRequestLanguage(c: Customer, l: Lead): Customer {
  const [main, ...others] = peopleOf(c);
  if (!main || main.languageSource !== "request" || !main.language || main.language !== requestLanguage(l)) return c;
  const { language: _l, languageSource: _s, languageSourceAt: _a, ...rest } = main;
  return { ...c, people: [rest, ...others] };
}

export interface LeadMovePlan {
  customerId?: ID;
  propertyId?: ID;
  /** a client / a place this move makes */
  customer?: Customer;
  property?: Property;
}

/** the data after the move: the lead, its drafts and its visits at the new client's place */
export function leadMoveNext(d: DB, leadId: ID, plan: LeadMovePlan, ids: { activityId: ID; at: string }): DB {
  const l = d.leads.find((x) => x.id === leadId);
  if (!l) return d;
  const { customerId, propertyId } = plan;
  const from = l.customerId;
  const othersLanguage = d.leads.some((x) => x.id !== l.id && x.customerId === from && requestLanguage(x) === requestLanguage(l));
  const customers = (plan.customer ? [...d.customers, plan.customer] : d.customers).map((c) => {
    if (c.id === from) return othersLanguage ? c : withoutRequestLanguage(c, l);
    if (c.id !== customerId || c === plan.customer) return c;
    // chosen by the person: a client from the Archive is a client again (as «Тот же клиент»)
    return { ...withRequestLanguage(c, requestLanguage(l), ids.at), ...(c.status === "archived" ? { status: "active" as const, statusReason: undefined } : {}) };
  });
  return {
    ...d,
    customers,
    properties: plan.property ? [...d.properties, plan.property] : d.properties,
    leads: d.leads.map((x) => (x.id === l.id ? { ...x, customerId, propertyId, lastActivityAt: ids.at } : x)),
    estimates: customerId && propertyId && d.estimates.some((e) => e.leadId === l.id) ? d.estimates.map((e) => (e.leadId === l.id ? { ...e, customerId, propertyId, token: undefined } : e)) : d.estimates,
    // «the client is told» was about the first one
    visits: propertyId && d.visits.some((v) => v.leadId === l.id && !v.jobId)
      ? d.visits.map((v) => (v.leadId === l.id && !v.jobId ? { ...v, propertyId, ...(v.closed ? {} : { customerNotifiedAt: undefined }) } : v)) : d.visits,
    activities: [...d.activities, {
      id: ids.activityId, subjectType: "lead", subjectId: l.id, kind: "edited", at: ids.at, actorId: d.me,
      meta: { what: "client", ...(from ? { from } : {}), ...(customerId ? { to: customerId } : {}) },
    }],
  };
}
