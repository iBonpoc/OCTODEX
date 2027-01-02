/**
 * Lead logic (founder decisions 04.11, docs/03-prd/02-leads.md). Pure functions — unit-tested in test/leads.test.ts.
 *   Funnel: new → in touch → estimate visit → estimate sent → client.
 *   Closed: lost (the client decided) or declined (we decided), always with a reason; both can be reopened.
 *   Reply timer runs around the clock until the first answered call / SMS / email / "I replied".
 *   "Whose turn" (leadTurn) — the one question the card answers: reply / do the step / wait for the client / snoozed.
 */
import { leadWords } from "@/features/lead/leadWords";
import { joinAddress } from "@/features/addressLine";
import { isInspectionOf, isOpenVisit, sameDayIn, visitPropertyId, workDaysAfter } from "@/features/schedule";
import { businessHoursOf, companyTz } from "@/features/scheduleSettings";
import type { StatusName } from "@octo/design-tokens";
import { LEAD_SETTINGS_DEFAULT, type LeadSettings } from "./leadSettings";
import { DECLINE_REASONS, LOST_REASONS, type Activity, type Customer, type DB, type Estimate, type Lead, type LeadStatus, type Person, type Property, type LostReason, type Role, type Source, type SourceKind, type Task } from "@/data/types";
import { CROWD, sameAddress } from "./clientDuplicates";
import { memberName } from "./team";
import type { DictKey } from "@/i18n";
import { cleanPhone, mailtoHref } from "@/features/contactLinks";
import { docLanguageFor, leadPeopleOf, peopleForLead, peopleOf, phonesOfPeople } from "@/data/people";
import { tFor } from "@/i18n/translate";
import { isClientSigned, sentOnceAt } from "@/features/estimateStatus";
import { estimateThingsOf, moduleLeadStep } from "@/modules/registry";

export const leadStatusView: Record<LeadStatus, { status: StatusName; label: DictKey }> = {
  new: { status: "info", label: "st.new" },
  replied: { status: "neutral", label: "st.replied" },
  booked: { status: "info", label: "st.booked" },
  estimate_sent: { status: "info", label: "lead.st.estimate" },
  won: { status: "ok", label: "lead.st.won" },
  lost: { status: "neutral", label: "st.lost" },
  declined: { status: "neutral", label: "lead.st.declined" },
};

export { DECLINE_REASONS, LOST_REASONS };
export const reasonsFor = (close: "lost" | "declined"): readonly LostReason[] => (close === "lost" ? LOST_REASONS : DECLINE_REASONS);
export const MANUAL_WIN_REASONS = ["paper", "verbal", "paid", "other"] as const;
export type ManualWinReason = (typeof MANUAL_WIN_REASONS)[number];

export const isOpenLead = (l: Lead) => l.status !== "won" && l.status !== "lost" && l.status !== "declined";
export const isClosedLead = (l: Lead) => l.status === "lost" || l.status === "declined";

const DAY = 86_400_000;
const daysBetween = (from: string, now: number) => Math.floor((now - new Date(from).getTime()) / DAY);
/** Snoozed right now ("call me in 3 months"): out of the open lists until the date. */
export const isSnoozed = (l: Lead, now = Date.now()) => isOpenLead(l) && !!l.snoozedUntil && new Date(l.snoozedUntil).getTime() > now;
/** The snooze date has come and nobody has touched the lead since: it is back on the list. */
export const isBackFromSnooze = (l: Lead, now = Date.now()) =>
  isOpenLead(l) && !!l.snoozedUntil && new Date(l.snoozedUntil).getTime() <= now && (l.lastActivityAt ?? "") < l.snoozedUntil;

/* ---------- sources ---------- */
export const sourceOf = (db: DB, id: string | undefined): Source | undefined => db.sources.find((s) => s.id === id);
export const sourceName = (db: DB, id: string | undefined): string => sourceOf(db, id)?.name ?? "—";
/** the source a new lead starts with: Thumbtack if the company has it, else the first active one; "" while none is loaded */
export const defaultSourceId = (db: DB): string =>
  db.sources.find((s) => s.active && s.name === "Thumbtack")?.id ?? db.sources.find((s) => s.active)?.id ?? "";
/** Picker list: active sources grouped by kind (marketplace, ads, person, own); the current one stays even if hidden. */
export function sourceGroups(db: DB, keepId?: string): { kind: SourceKind; items: Source[] }[] {
  const order: SourceKind[] = ["marketplace", "ads", "person", "own"];
  const list = db.sources.filter((s) => s.active || s.id === keepId);
  return order
    .map((kind) => ({ kind, items: list.filter((s) => s.kind === kind).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name)) }))
    .filter((g) => g.items.length > 0);
}
/** A source can be deleted only while nothing refers to it; otherwise it is hidden. */
export const sourceInUse = (db: DB, id: string) => db.leads.some((l) => l.sourceId === id) || db.customers.some((c) => c.sourceId === id);

/* ---------- reply timer ---------- */
/** Minutes the lead has been waiting for the first reply (null once replied or closed). Around the clock (founder 04.11). */
export function waitingMinutes(l: Lead, now = Date.now()): number | null {
  if (l.firstResponseAt || l.status !== "new") return null;
  return Math.max(0, Math.floor((now - new Date(l.receivedAt).getTime()) / 60_000));
}
export function waitStatus(m: number, st: LeadSettings = LEAD_SETTINGS_DEFAULT): StatusName {
  return m >= st.replyBadMin ? "bad" : m >= st.replyWarnMin ? "warn" : "info";
}
/** How fast we replied (minutes) — for the card and the source report. */
export function responseMinutes(l: Lead): number | null {
  return l.firstResponseAt ? Math.max(0, Math.round((new Date(l.firstResponseAt).getTime() - new Date(l.receivedAt).getTime()) / 60_000)) : null;
}

/* ---------- duplicates ---------- */
/** Last 10 digits of a US number: "(818) 555-0170", "+1 818 555 0170" and "8185550170" match. */
export const phoneKey = (p: string | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
export const emailKey = (e: string | undefined) => (e ?? "").trim().toLowerCase();
export interface Duplicates {
  customers: Customer[];
  leads: Lead[];
}
/** Same phone (either of the lead's numbers) or email: an existing client, or another lead from the last 30 days / still open. */
export function findDuplicates(db: DB, q: { phone?: string; phones?: string[]; email?: string; emails?: string[] }, exceptLeadId?: string, now = Date.now()): Duplicates {
  const phones = [q.phone, ...(q.phones ?? [])].map(phoneKey).filter((p) => p.length === 10);
  const emails = [q.email, ...(q.emails ?? [])].map(emailKey).filter(Boolean);
  // every phone and email of every person counts (L2 part 2), not only the main one
  const hit = (people: Person[]) =>
    people.some((p) => p.phones.some((x) => phones.includes(phoneKey(x.number))) || p.emails.some((x) => emails.includes(emailKey(x.address))));
  // a merged card (step 17 C3) is not a client any more: its kept card is found by the same phone
  const customers = db.customers.filter((c) => !c.mergedIntoId && hit(peopleOf(c)));
  const recent = now - 30 * 86_400_000;
  const leads = db.leads.filter((l) => l.id !== exceptLeadId && hit(leadPeopleOf(l)) && (isOpenLead(l) || new Date(l.receivedAt).getTime() >= recent));
  return { customers, leads };
}

/**
 * #4841 (spec 04 S3: «повторная заявка существующего клиента привязывается к нему, нового не создаётся»): who of the clients a lead
 * without a client may be. ONE rule for every way a lead gets its client (the estimate, the inspection, «Сделать клиентом», a module):
 *   link — one live client, the same email, or the same phone and the same name: the lead goes to it by itself, with «Вернуть»;
 *   ask  — before the action: a phone under another name (a household, a landlord, an office line), several clients, an archived or a
 *          «do not service» one, the address and the name together;
 *   none — nothing, or only `hints`: the address alone (a neighbour) or the name alone (a namesake). They never stop the action.
 * `not` — the clients the person has already said «no» to («Новый клиент»): they do not count, only another one is asked about.
 */
/** `nameLike` — only a part of the name in common («David Mitchell» and «Sarah Mitchell»: a couple, not one person) */
export type MatchSign = "email" | "phone" | "address" | "name" | "nameLike";
export interface FoundClient {
  customer: Customer;
  signs: MatchSign[];
}
export interface LeadClientMatch {
  act: "none" | "link" | "ask";
  /** link: the client */
  customer?: Customer;
  /** every client with a phone or an email of the lead, and why */
  found: FoundClient[];
  /** ask: the clients to choose from */
  ask: FoundClient[];
  /** «Похоже на клиента …» — never stops the action */
  hints: FoundClient[];
}
/** what the person answered: this client, or a new one (none of these) */
export type LeadClientAnswer = { link: string } | { not: string[] };

/** who is looked for among the clients: a lead, or a person typed by hand (#5119) */
export interface MatchWho {
  /** the names this person may go by; the lead's one name */
  names: readonly (string | undefined)[];
  phones: readonly string[];
  emails: readonly string[];
  address?: string;
  city?: string;
  zip?: string;
}
/**
 * The signs, for anyone (#4841, #5119): `strong` — a phone or an email in common; `both` — the address and the name together; `hints` —
 * one of the two alone. What to do with them is the caller's: a lead (`leadClientMatch`) is linked or asked about, a client made by hand
 * is always asked about (`newClientMatch`).
 */
export function clientMatch(db: Pick<DB, "customers" | "properties">, who: MatchWho, not: readonly string[] = []): { strong: FoundClient[]; both: FoundClient[]; hints: FoundClient[] } {
  const phones = new Set(who.phones.map(phoneKey).filter((p) => p.length === 10));
  const emails = new Set(who.emails.map(emailKey).filter(Boolean));
  const place = { address: who.address, city: who.city, zip: who.zip };
  const live = db.customers.filter((c) => !c.mergedIntoId && !not.includes(c.id));
  const at = new Set((who.address ?? "").trim() ? db.properties.filter((p) => sameAddress(place, p)).map((p) => p.customerId) : []);
  const names = (c: Customer) => [c.name, ...peopleOf(c).map((p) => p.name)];
  const called = (rule: (a: string | undefined, others: (string | undefined)[]) => boolean, c: Customer) => who.names.some((n) => rule(n, names(c)));
  let found = live
    .map((customer) => {
      const people = peopleOf(customer);
      const signs: MatchSign[] = [];
      if (people.some((p) => p.emails.some((e) => emails.has(emailKey(e.address))))) signs.push("email");
      if (people.some((p) => p.phones.some((x) => phones.has(phoneKey(x.number))))) signs.push("phone");
      if (at.has(customer.id)) signs.push("address");
      // alone — the whole name only; beside another sign a short one too («Maria», «M. Lopez»), and a part in common is said as such
      if (called(signs.length ? agreesName : sameName, customer)) signs.push("name");
      else if (signs.length && called(sharesName, customer)) signs.push("nameLike");
      return { customer, signs };
    })
    .filter((x) => x.signs.length);
  // a phone, an email or an address of more cards than CROWD is an office's or a building's: not a sign by itself (spec 04 §13)
  for (const k of ["email", "phone", "address"] as const)
    if (found.filter((x) => x.signs.includes(k)).length > CROWD) found = found.map((x) => (x.signs.includes("name") || x.signs.includes("nameLike") ? x : { ...x, signs: x.signs.filter((s) => s !== k) })).filter((x) => x.signs.length);
  const by = (x: FoundClient, k: MatchSign) => x.signs.includes(k);
  const strong = found.filter((x) => by(x, "email") || by(x, "phone"));
  const both = found.filter((x) => !strong.includes(x) && by(x, "address") && (by(x, "name") || by(x, "nameLike")));
  const weak = found.filter((x) => !strong.includes(x) && !both.includes(x));
  const crowd = (k: MatchSign) => weak.filter((x) => by(x, k)).length > CROWD;
  return { strong, both, hints: weak.filter((x) => x.signs.some((k) => !crowd(k))) };
}

export function leadClientMatch(db: Pick<DB, "customers" | "properties">, l: Lead, not: readonly string[] = []): LeadClientMatch {
  if (l.customerId) return { act: "none", found: [], ask: [], hints: [] };
  const mine = leadPeopleOf(l);
  const { strong, both, hints } = clientMatch(db, { names: [l.name], phones: phonesOfPeople(mine), emails: mine.flatMap((p) => p.emails.map((e) => e.address)), address: l.address, city: l.city, zip: l.zip }, not);
  const [one] = strong;
  if (one && strong.length === 1 && isServable(one.customer) && (one.signs.includes("email") || one.signs.includes("name"))) return { act: "link", customer: one.customer, found: strong, ask: [], hints: [...both, ...hints] };
  const ask = [...strong, ...both];
  return { act: ask.length ? "ask" : "none", found: strong, ask, hints };
}
/** the existing client an action with this answer takes the lead to; none — a new one */
export const clientOfAnswer = (db: Pick<DB, "customers" | "properties">, l: Lead, answer?: LeadClientAnswer): Customer | undefined =>
  answer && "link" in answer ? db.customers.find((c) => c.id === answer.link) : leadClientMatch(db, l, answer?.not).customer;
const isServable = (c: Customer) => c.status !== "archived" && c.status !== "do_not_service";

/** words that are no one's name: «Smith LLC» and «Jones LLC» have nothing in common */
const NOT_A_NAME = new Set([
  ...["llc", "inc", "co", "corp", "ltd", "lp", "llp", "company", "group", "and", "the", "of", "mr", "mrs", "ms", "dr", "jr", "sr"],
  // the small words of a surname («de la Cruz» and «de la Rosa»), and what a business does («Stone Roofing» and «Lopez Roofing»)
  ...["de", "la", "el", "del", "las", "los", "van", "von", "der", "da", "di", "du", "st", "san"],
  ...["service", "services", "construction", "contractors", "contracting", "builders", "roofing", "plumbing", "electric", "electrical", "painting", "landscaping", "cleaning", "remodeling", "hvac"],
  ...["property", "properties", "management", "realty", "rental", "rentals", "home", "homes", "apartments", "church", "hoa"],
]);
const nameTokens = (n: string | undefined) => (n ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length >= 2 && !NOT_A_NAME.has(x));
/** a first or a last name in common (case and punctuation aside) */
export function sharesName(a: string | undefined, others: (string | undefined)[]): boolean {
  const mine = new Set(nameTokens(a));
  return others.some((o) => nameTokens(o).some((t) => mine.has(t)));
}
/**
 * The names can be one person's: every word of the shorter one is in the other («Maria» — «Maria Lopez»), an initial stands for its word
 * («M. Lopez»). «David Mitchell» and «Sarah Mitchell», «D. Mitchell» and «Sarah Mitchell» cannot (director, 23.12: then we ask).
 */
export function agreesName(a: string | undefined, others: (string | undefined)[]): boolean {
  const words = (n: string | undefined) => (n ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x && !NOT_A_NAME.has(x));
  const fits = (x: string, y: string) => x === y || (x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y));
  const mine = words(a);
  return others.some((o) => {
    const [short, long] = [mine, words(o)].sort((p, q) => p.length - q.length) as [string[], string[]];
    // a whole word in common at least: two initials name no one
    if (!short.some((x) => x.length > 1 && long.includes(x))) return false;
    const left = [...long];
    // whole words first: an initial takes only what is left
    return [...short].sort((p, q) => Number(long.includes(q)) - Number(long.includes(p))).every((x) => {
      const i = left.includes(x) ? left.indexOf(x) : left.findIndex((y) => fits(x, y));
      if (i < 0) return false;
      left.splice(i, 1);
      return true;
    });
  });
}
/** the same name whole: the same words in any order, two at least («Mike» is not a sign); no guess at a typo (director, 23.12) */
export function sameName(a: string | undefined, others: (string | undefined)[]): boolean {
  const key = (n: string | undefined) => [...new Set(nameTokens(n))].sort();
  const mine = key(a);
  return mine.length >= 2 && others.some((o) => key(o).join(" ") === mine.join(" "));
}

/** the property of an existing client a lead's work goes to: the one with the lead's street (the client's first when the lead has no street); none — the caller makes one */
export function clientPropertyFor(db: Pick<DB, "properties">, customerId: string, l: Pick<Lead, "address" | "city" | "zip">): Property | undefined {
  const mine = db.properties.filter((p) => p.customerId === customerId);
  const street = (x: string | undefined) => (x ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  // the lead's street: that property or none (a new one is made — a visit never goes to another address); no street at all: the client's first
  if (!street(l.address)) return mine[0];
  // «12 Oak Street» is «12 Oak St»; the same words as typed also when one of the two has no city or ZIP to compare
  return mine.find((p) => sameAddress(l, p)) ?? mine.find((p) => street(p.address) === street(l.address) && !(l.zip?.trim() && p.place?.zip?.trim() && l.zip.trim().slice(0, 5) !== p.place.zip.trim().slice(0, 5)));
}

/**
 * The duplicates the lead card shows to this person: a tech sees only the leads he may see (canSeeLead) — another lead
 * with the same phone is not a way into the office's leads (review #442).
 */
export function leadDuplicatesFor(db: DB, role: Role, l: Lead, now = Date.now()): Duplicates {
  const mine = peopleForLead(db, l);
  const found = findDuplicates(db, { phones: phonesOfPeople(mine), emails: mine.flatMap((p) => p.emails.map((e) => e.address)) }, l.id, now);
  return { ...found, leads: found.leads.filter((d) => canSeeLead(role, db.me, d)) };
}

/* ---------- next step ---------- */
export type NextStep = "reply" | "book" | "estimate" | "remind" | null;
/** The one main action on the card. */
export function nextStep(l: Lead): NextStep {
  if (!isOpenLead(l)) return null;
  if (l.status === "new") return "reply";
  if (l.status === "replied") return "book";
  if (l.status === "booked") return "estimate";
  if (l.status === "estimate_sent") return "remind";
  return null;
}
export const openTasks = (db: DB, subjectId: string) =>
  db.tasks.filter((t) => t.subjectId === subjectId && !t.doneAt).sort((a, b) => (a.dueAt ?? "~").localeCompare(b.dueAt ?? "~"));
/** An open lead must have a next step: an open task or a booked estimate visit. */
export function needsNextStep(db: DB, l: Lead, now = Date.now()): boolean {
  if (!isOpenLead(l) || l.status === "new") return false;
  // an open inspection of the lead, or any open visit at its property
  const hasVisit = l.status === "booked" || db.visits.some((v) => isOpenVisit(v) && (isInspectionOf(db, v, l) || (!!l.propertyId && visitPropertyId(db, v) === l.propertyId)));
  return openTasks(db, l.id).length === 0 && !hasVisit && !hasEstimateWork(db, l, now);
}
/** the number of an estimate («EST-0012» → 12) — the order they were made in */
const madeNo = (e: Pick<Estimate, "number">): number | undefined => {
  const n = /(\d+)\D*$/.exec(e.number ?? "")?.[1];
  return n ? Number(n) : undefined;
};
/**
 * The draft the lead's card offers to send. `other` — it goes before «Remind» about what went out. A new one (never sent, priced) that:
 * #5632: was made after every estimate that went out (by the number; none yet — made on this phone just now), or
 * #5509 (`thing`): is of ANOTHER thing of a module (a second measurement) — none of what it is made of is in what went out.
 * Else the waiting estimate itself when it was changed after the send. Else the newest saved one: an older or an empty draft is a forgotten one, it hides no reminder. `may` — which drafts the person may send.
 */
export function leadDraftOf(db: Pick<DB, "estimates">, l: Pick<Lead, "id">, may: (e: Estimate) => boolean = () => true): { draft?: Estimate; other: boolean; thing?: boolean } {
  const own = db.estimates.filter((e) => e.leadId === l.id);
  const drafts = own.filter((e) => e.status === "draft" && may(e)).sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? ""));
  const out = own.filter((e) => e.status !== "draft" || !!e.lastSentAt);
  if (!drafts.length || !out.length) return { draft: drafts[0], other: false };
  const fresh = drafts.filter((e) => !e.lastSentAt && e.totalCents > 0);
  const gone = new Set(out.flatMap(estimateThingsOf));
  const thing = fresh.find((e) => {
    const of = estimateThingsOf(e);
    return of.length > 0 && !of.some((x) => gone.has(x));
  });
  if (thing) return { draft: thing, other: true, thing: true };
  const newer = fresh.find((e) => {
    const n = madeNo(e);
    return out.every((x) => (madeNo(x) ?? Infinity) < (n ?? Infinity));
  });
  if (newer) return { draft: newer, other: true };
  // #5632 (manager 02.01): the sent one was changed and not sent — the client cannot sign it, so its send goes before «Remind»
  const sent = leadSentEstimate(db, l.id);
  if (sent && sent.status === "draft" && sent.totalCents > 0 && may(sent)) return { draft: sent, other: true };
  return { draft: drafts[0], other: false };
}
/** the estimate the lead waits an answer on: the last that went out and is not answered (#3059: also one edited after — a draft again) */
export function leadSentEstimate(db: Pick<DB, "estimates">, leadId: string): Estimate | undefined {
  return db.estimates
    .filter((e) => e.leadId === leadId && (e.status === "sent" || (e.status === "draft" && !!e.lastSentAt)) && !!sentOnceAt(e))
    .sort((a, b) => sentOnceAt(b)!.localeCompare(sentOnceAt(a)!))[0];
}
/**
 * #4529: the estimate is the lead's step — a draft of its own (to finish and send), or a module's step from its thing
 * («Сделать смету» from its thing; the core never knows what the thing is). A lead measured or estimated is
 * «На связи» now (the server moves it), so «⚠ Нет шага» must not stand on it: the card's step is «Сделать / Отправить смету».
 * An empty draft ($0) is not a step: until it has a price the lead is «Что дальше?» / «Нет шага».
 */
export function hasEstimateWork(db: DB, l: Pick<Lead, "id">, now = Date.now()): boolean {
  // a draft worth sending ($0 is not: «Отправить смету» never stands on an empty one — manager 16.12, А)
  const { draft } = leadDraftOf(db, l);
  return (!!draft && draft.totalCents > 0) || !!moduleLeadStep(db, l.id, now);
}
export const isOverdueTask = (t: Task, now = Date.now()) => !t.doneAt && !!t.dueAt && new Date(t.dueAt).getTime() < now;

/* ---------- our last talk, the client's missed calls (#4530) ---------- */
const TALK_KINDS = ["call", "sms", "email", "marketplace", "reply"];
/** #5594: a reply the service may have sent by itself (within two minutes of the request, the server's mark): in the history, not our talk */
const isAutoReply = (a: Pick<Activity, "kind" | "meta">) => a.kind === "marketplace" && a.meta?.auto === "1";
const isMissedOutcome = (o: string | undefined) => o === "no_answer" || o === "voicemail";
/**
 * When we last talked to the lead's client: our call that went through, an SMS / email / marketplace message, «Я ответил».
 * Our unanswered call is not a talk (director 17.12). Events with no direction are ours (old rows). With no such event on the
 * phone (old data, a long feed cut by the read) — `lastOutboundAt` (which also counts our missed calls: a rare fallback).
 */
export function lastTalkAt(db: Pick<DB, "activities">, l: Pick<Lead, "id" | "lastOutboundAt">): string | undefined {
  let at: string | undefined;
  for (const a of leadEvents(db, l.id)) {
    if (a.direction === "in" || !TALK_KINDS.includes(a.kind) || isAutoReply(a)) continue;
    if (a.kind === "call" && isMissedOutcome(a.meta?.outcome)) continue;
    if (!at || a.at > at) at = a.at;
  }
  return at ?? l.lastOutboundAt;
}
/** the client's calls we missed after our last talk — the number on «Ответить» */
export function missedInCalls(db: Pick<DB, "activities">, l: Pick<Lead, "id">, talk: string | undefined): number {
  return leadEvents(db, l.id).filter((a) => a.kind === "call" && a.direction === "in" && (!talk || a.at > talk)).length;
}
/** the lead events, grouped once per activities list (leadTurn runs for every lead of a list: one pass, not one per lead) */
const byLead = new WeakMap<readonly Activity[], Map<string, Activity[]>>();
function leadEvents(db: Pick<DB, "activities">, leadId: string): Activity[] {
  let m = byLead.get(db.activities);
  if (!m) {
    m = new Map();
    for (const a of db.activities) if (a.subjectType === "lead") (m.get(a.subjectId) ?? m.set(a.subjectId, []).get(a.subjectId)!).push(a);
    byLead.set(db.activities, m);
  }
  return m.get(leadId) ?? [];
}
/** #4530: snoozed and the client has not come back since our last talk (a missed call brings it back to the lists) */
export function isHeld(db: Pick<DB, "activities">, l: Lead, now = Date.now()): boolean {
  if (!isSnoozed(l, now)) return false;
  const talk = lastTalkAt(db, l);
  return !(l.lastInboundAt && (!talk || l.lastInboundAt > talk));
}

/* ---------- whose turn ---------- */
export type LeadTurn =
  | { kind: "reply"; minutes: number; attempts: number; status: StatusName; missedIn?: number }
  | { kind: "step"; dueAt?: string; title?: string; status: StatusName }
  | { kind: "wait"; days: number; action: "none" | "remind" | "lostOrWait"; status: StatusName; about: "estimate" | "message" }
  | { kind: "noStep"; status: StatusName }
  | { kind: "snoozed"; until: string; status: StatusName }
  | { kind: "done"; status: StatusName };
/**
 * What to do with the lead now (docs/14-leads-spec.md §3.2). Computed, never stored.
 *   reply   — new lead (later: the client wrote last); colour by minutes, unanswered calls don't stop it
 *   step    — an open task or a booked estimate visit; overdue = red
 *   wait    — the estimate went out (or we wrote last) and there is no step: remind after N days, then "lost or wait?"
 *   noStep  — open, not new, nothing planned
 *   snoozed — hidden until the date
 */
export function leadTurn(db: DB, l: Lead, st: LeadSettings = LEAD_SETTINGS_DEFAULT, now = Date.now()): LeadTurn {
  if (!isOpenLead(l)) return { kind: "done", status: leadStatusView[l.status].status };
  // #4530: the client came in (a missed call, later a message) after our last talk — «Ответить» first, also on a snoozed lead
  // (the client came back by himself; director 17.12); our unanswered call does not take it away (only a talk or a message)
  const talk = lastTalkAt(db, l);
  const clientWroteLast = !!l.lastInboundAt && (!talk || l.lastInboundAt > talk);
  if (isSnoozed(l, now) && !clientWroteLast) return { kind: "snoozed", until: l.snoozedUntil!, status: "neutral" };
  // silence is not counted while the lead was snoozed: clocks start again from the return date
  const after = (t: string | undefined) => (t && l.snoozedUntil && l.snoozedUntil > t ? l.snoozedUntil : t);
  if (l.status === "new" || clientWroteLast) {
    const since = l.status === "new" ? l.receivedAt : l.lastInboundAt!;
    const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
    const missedIn = missedInCalls(db, l, talk);
    return { kind: "reply", minutes, attempts: l.callAttempts ?? 0, status: waitStatus(minutes, st), ...(missedIn ? { missedIn } : {}) };
  }
  // «today» and «overdue» are the company's (its zone and working hours), not the phone's (#603)
  const tz = companyTz(db.company);
  const task = openTasks(db, l.id)[0];
  if (task) {
    const due = task.dueAt ? new Date(task.dueAt).getTime() : null;
    const today = due !== null && sameDayIn(due, now, tz);
    return { kind: "step", dueAt: task.dueAt, title: task.title, status: due === null ? "neutral" : due < now ? "bad" : today ? "info" : "neutral" };
  }
  // the estimate visit is the step: a planned one for any open lead (also a second visit after the estimate went out);
  // once it has passed with no estimate yet ("booked"), it is overdue by the same rule as «Осмотр прошёл — сметы нет»
  // (schedule.inspectionsNoEstimate): from the start of business on the N-th working day after it ended (#603)
  const visit = db.visits.filter((v) => isInspectionOf(db, v, l)).sort((a, b) => b.start.localeCompare(a.start))[0];
  const vStart = visit ? new Date(visit.start).getTime() : null;
  if (visit && vStart! > now) return { kind: "step", dueAt: visit.start, status: sameDayIn(vStart!, now, tz) ? "info" : "neutral" };
  if (l.status === "booked") {
    if (!visit) return { kind: "step", status: "info" };
    const ended = new Date(vStart! + visit.durationMin * 60_000).toISOString();
    const overdue = workDaysAfter(ended, st.inspectionNoEstimateDays, businessHoursOf(db.company), tz) <= now;
    return { kind: "step", dueAt: visit.start, status: overdue ? "bad" : "warn" };
  }
  // #3059: an estimate edited after it went out (a draft again) — the client still has the sent one: the lead waits on it
  const sent = leadSentEstimate(db, l.id);
  const sentAt = sent ? sentOnceAt(sent) : undefined;
  // we wrote last: the last thing we did was a message (SMS / email / marketplace / "I replied"), not a conversation
  const lastOut = db.activities
    .filter((a) => a.subjectType === "lead" && a.subjectId === l.id && ["call", "sms", "email", "marketplace", "reply"].includes(a.kind) && !isAutoReply(a))
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const wroteLast = !!lastOut && lastOut.kind !== "call" && (!l.lastInboundAt || lastOut.at > l.lastInboundAt);
  if (l.status === "estimate_sent" || sentAt || wroteLast) {
    const from = after([sentAt, wroteLast ? lastOut!.at : undefined].filter((x): x is string => !!x).sort().pop() ?? l.lastOutboundAt ?? l.lastActivityAt ?? l.receivedAt)!;
    const days = Math.max(0, daysBetween(from, now));
    // what we wait an answer to: an estimate that went out, or only our message (#2760: «Ответил» is not an estimate)
    const about = l.status === "estimate_sent" || sentAt ? "estimate" : "message";
    // a reminder counts only for what is waiting now: a newer estimate or message starts over
    const reminded = l.remindedAt && (!sentAt || l.remindedAt >= sentAt) ? after(l.remindedAt)! : undefined;
    if (reminded && l.askAgainAt) {
      return new Date(l.askAgainAt).getTime() > now ? { kind: "wait", days, action: "none", status: "neutral", about } : { kind: "wait", days, action: "lostOrWait", status: "warn", about };
    }
    if (reminded) return daysBetween(reminded, now) >= st.lostOrWaitDays ? { kind: "wait", days, action: "lostOrWait", status: "warn", about } : { kind: "wait", days, action: "none", status: "neutral", about };
    if (days >= st.remindDays) return { kind: "wait", days, action: "remind", status: "warn", about };
    return { kind: "wait", days, action: "none", status: "neutral", about };
  }
  // #4529: a draft or a module's step is the step (no title, no date — leadStepOf shows it as «Сделать / Отправить смету»)
  if (hasEstimateWork(db, l, now)) return { kind: "step", status: "info" };
  return { kind: "noStep", status: "warn" };
}

/** What the lead still needs before an estimate (docs/14 Р8): each item has an "Add" button on the card. */
export type MissingItem = "phone" | "address" | "zip";
export function missingForEstimate(l: Lead): MissingItem[] {
  const out: MissingItem[] = [];
  if (phoneKey(l.phone).length !== 10) out.push("phone");
  // #5091: one line for the address — «＋ Адрес работ», and «＋ ZIP» only when the street is there (ZIP+4 counts, #4369). The
  // email and «что нужно» are not missing: an estimate is made without them
  if (!l.address?.trim()) out.push("address");
  else if (zipBad(l.zip) || !l.zip?.trim()) out.push("zip");
  return out;
}

/* ---------- who sees what ---------- */
/** Office sees every lead; a tech sees leads assigned to him or created by him (a neighbor on site). Same rule as the server (RLS). */
export function canSeeLead(role: Role, me: string, l: Lead): boolean {
  return role !== "tech" || l.assigneeId === me || l.createdBy === me;
}
/** Lead cost and person-sources are office information. */
export const canSeeLeadCost = (role: Role) => role !== "tech";

/* ---------- list ---------- */
export type LeadFilter = "open" | "mine" | "waiting" | "snoozed" | "won" | "closed";
export function filterLeads(db: DB, role: Role, f: { filter: LeadFilter; sourceId?: string; q?: string }, now = Date.now()): Lead[] {
  const needle = (f.q ?? "").trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  return db.leads
    .filter((l) => canSeeLead(role, db.me, l))
    .filter((l) =>
      // #4530: a snoozed lead whose client came back (a missed call) is open again
      f.filter === "open" ? isOpenLead(l) && !isHeld(db, l, now)
      : f.filter === "mine" ? isOpenLead(l) && !isHeld(db, l, now) && l.assigneeId === db.me
      : f.filter === "waiting" ? waitingMinutes(l, now) !== null && !isHeld(db, l, now)
      : f.filter === "snoozed" ? isHeld(db, l, now)
      : f.filter === "won" ? l.status === "won"
      : isClosedLead(l),
    )
    .filter((l) => !f.sourceId || l.sourceId === f.sourceId)
    .filter((l) => {
      if (!needle) return true;
      return (
        l.name.toLowerCase().includes(needle) ||
        (digits.length >= 3 && phonesOfPeople(leadPeopleOf(l)).some((x) => phoneKey(x).includes(digits))) ||
        `${l.address ?? ""} ${l.city} ${l.zip ?? ""}`.toLowerCase().includes(needle) ||
        // #5091: by the client's words too
        leadWords(l, db.catalog).toLowerCase().includes(needle)
      );
    })
    .sort((a, b) => {
      // waiting first (longest wait on top), then the newest
      const wa = waitingMinutes(a, now), wb = waitingMinutes(b, now);
      if (wa !== null || wb !== null) return (wb ?? -1) - (wa ?? -1);
      return b.receivedAt.localeCompare(a.receivedAt);
    });
}

/* ---------- history (timeline) ---------- */
export interface TimelineEntry {
  id: string;
  at: string;
  icon: "inbox" | "phone" | "sms" | "mail" | "send" | "check" | "refresh" | "user" | "note" | "invoice" | "calendar" | "close" | "pencil";
  key: DictKey;
  params?: Record<string, string>;
  body?: string;
  actorId?: string;
  pinned?: boolean;
  /** #5381: the document of the event — its number for the line under the name, its screen for «›» */
  doc?: { number?: string; href: string };
}
/**
 * Everything about the lead in time order (newest first): received, calls / SMS / emails, status changes,
 * assignment, notes, estimate visits, estimates sent / opened / signed.
 */
/** `deletedWord` — «Удалённый пользователь» in the viewer's language (a person who deleted their account, S22) */
/**
 * The words of one timeline entry in the viewer's language — for both lists of the lead's history (the card's compact
 * cards and the history tab). A status and a reason come as dictionary keys: they are translated here, the reason goes
 * after a colon (#1104: the card showed the raw key «st.replied»).
 */
export function timelineText(e: Pick<TimelineEntry, "key" | "params">, t: (k: DictKey, p?: Record<string, string>) => string): string {
  const p: Record<string, string> = { ...(e.params ?? {}) };
  if (p.status) p.status = t(p.status as DictKey);
  if ("reason" in p) p.reason = p.reason ? `: ${t(p.reason as DictKey)}` : "";
  return t(e.key, p);
}

/** a repeat request in the feed (#5290): the person's words, then the service and the address they typed — each on its line, only what is there */
export function repeatRequestText(a: Pick<Activity, "body" | "meta">): string | undefined {
  const m = a.meta ?? {};
  const place = joinAddress(m.address, m.city, [m.state, m.zip].filter(Boolean).join(" "));
  return [a.body, m.service, place].filter(Boolean).join("\n") || undefined;
}

export function leadTimeline(db: DB, l: Lead, viewer?: string, deletedWord = ""): TimelineEntry[] {
  const out: TimelineEntry[] = [{ id: `rcv-${l.id}`, at: l.receivedAt, icon: "inbox", key: "tl.received", params: { source: sourceName(db, l.sourceId) }, body: l.message || undefined }];
  for (const a of db.activities.filter((x) => x.subjectType === "lead" && x.subjectId === l.id)) {
    const base = { id: a.id, at: a.at, actorId: a.actorId, body: a.body };
    if (a.kind === "call") out.push({ ...base, icon: "phone", key: a.direction === "in" ? "tl.callIn" : "tl.call" });
    else if (a.kind === "sms") out.push({ ...base, icon: "sms", key: "tl.sms" });
    else if (a.kind === "email") out.push({ ...base, icon: "mail", key: "tl.email" });
    else if (a.kind === "marketplace") out.push({ ...base, icon: "send", key: a.direction === "in" ? "tl.marketplaceIn" : "tl.marketplace", params: { source: sourceName(db, l.sourceId) } });
    else if (a.kind === "reply") out.push({ ...base, icon: "check", key: "tl.reply" });
    else if (a.kind === "assigned") out.push({ ...base, icon: "user", key: "tl.assigned", params: { name: memberName(db, a.meta?.to as string | undefined, deletedWord) || "—" } });
    else if (a.kind === "edited") out.push({ ...base, icon: "pencil", key: "tl.edited" });
    // the same person asked again from the form / a webhook (spec 34): their words, marked unconfirmed — anyone may type a phone
    // #5290: with where and what they ask this time; another address than the lead's is said in the title
    else if (a.kind === "intake") out.push({ ...base, icon: "inbox", key: a.meta?.other_address === "1" ? "tl.intakeOther" : "tl.intake", body: repeatRequestText(a) });
    else if (a.kind === "status") {
      const to = (a.meta?.to ?? "") as LeadStatus;
      const reason = a.meta?.reason;
      out.push({
        ...base,
        icon: to === "lost" || to === "declined" ? "close" : to === "won" ? "check" : "refresh",
        key: to === "lost" || to === "declined" ? "tl.closed" : "tl.status",
        params: { status: leadStatusView[to]?.label ?? "st.new", reason: reason ? `lead.reason.${reason}` : "" },
      });
    }
  }
  for (const n of db.notes.filter((x) => x.subjectType === "lead" && x.subjectId === l.id && (x.visibility === "team" || x.authorId === viewer))) {
    out.push({ id: n.id, at: n.at, icon: "note", key: n.visibility === "private" ? "tl.notePrivate" : "tl.note", body: n.body, actorId: n.authorId, pinned: n.pinned });
  }
  for (const e of db.estimates.filter((x) => x.leadId === l.id)) {
    // #5381: the name of the event without the estimate's title (it holds the address): the number stands under it
    const doc = { number: e.number, href: `/estimate/${e.id}` };
    if (e.sentAt) out.push({ id: `es-${e.id}`, at: e.sentAt, icon: "invoice", key: "tl.estSent", doc });
    if (e.viewedAt) out.push({ id: `ev-${e.id}`, at: e.viewedAt, icon: "invoice", key: "tl.estViewed", doc });
    if (e.approvedAt) out.push({ id: `ea-${e.id}`, at: e.approvedAt, icon: "check", key: isClientSigned(e) ? "tl.estApproved" : "c5332.tlApproved", doc });
  }
  for (const v of db.visits.filter((x) => isInspectionOf(db, x, l))) {
    out.push({ id: `v-${v.id}`, at: v.start, icon: "calendar", key: "tl.visit", doc: { href: `/visit/${v.id}` } });
  }
  // a cancelled inspection stays in the feed with its reason (docs/specs/03 §5.2)
  for (const v of (db.cancelledVisits ?? []).filter((x) => isInspectionOf(db, x, l))) {
    out.push({ id: `vc-${v.id}`, at: v.cancelledAt, icon: "close", key: `tl.visitCancelled.${v.cancelReason}` as DictKey, params: v.cancelText ? { text: v.cancelText } : undefined });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The first words of «Ответить» to a lead (#3211, rule 7): what goes to the client is in the client's language — the lead's person,
 * then the client, the lead, the company (`docLanguageFor`) — never the app's. The person writing may edit it before sending.
 */
export function leadReplyDraft(db: DB, leadId: string): string {
  return tFor(docLanguageFor(db, { leadId }))("inbox.autoReply");
}

/** «Напомнить про смету» — in the client's language too (rule 7) */
export function leadRemindDraft(db: DB, leadId: string, title: string): string {
  const name = db.leads.find((l) => l.id === leadId)?.name ?? "";
  return tFor(docLanguageFor(db, { leadId }))("lead.remindText", { name: name.split(" ")[0] ?? name, title });
}

/** #5331: how a lead is reached — the phone, else the email */
export const leadContact = (l: Pick<Lead, "phone" | "email">): "phone" | "mail" | null => (cleanPhone(l.phone) ? "phone" : mailtoHref(l.email) ? "mail" : null);
/** the subject of the letter to a lead — in the client's language (rule 7) */
export const leadLetterSubject = (db: DB, leadId: string): string => tFor(docLanguageFor(db, { leadId }))("w5331.replySubject");
/** the source's name, or nothing: a line of words never says a bare «—» */
export const leadSourceWord = (db: DB, id: string | undefined): string | undefined => sourceOf(db, id)?.name;

/** #4369: a ZIP is optional; typed — 5 digits (ZIP+4 «91103-1234» too) */
export const zipBad = (v: string | undefined) => !!v?.trim() && !/^\d{5}(-\d{4})?$/.test(v.trim());
