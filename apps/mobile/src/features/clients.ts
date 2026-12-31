/**
 * Client card logic (docs/specs/04-clients-and-properties.md §4, §7): status label, tags, money, search, history,
 * who sees what. Pure — tested in test/clients.test.ts.
 */
import { leadWordsShort } from "@/features/lead/leadWords";
import { estimateCents } from "./estimate/sumText";
import { isClientSigned } from "@/features/estimateStatus";
import { joinAddress } from "@/features/addressLine";
import type { StatusName } from "@octo/design-tokens";
import { clientMoney } from "@octo/estimating-engine";
import { peopleOf } from "@/data/people";
import { daysOverdue, isOverdue, visitPropertyId } from "@/data/selectors";
import type { Customer, CustomerStatus, DB, ID, Role, Tag, Visit } from "@/data/types";
import type { DictKey } from "@/i18n";
import type { IconKey } from "@/ui/primitives";
import { isAssigned, isOpenVisit } from "@/features/schedule";
import { getZone, minuteIn } from "@/features/zone";

/** Status label: colour + icon + word (CLAUDE.md rule 2). */
export const clientStatusChip: Record<CustomerStatus, { s: StatusName; l: DictKey }> = {
  prospect: { s: "info", l: "client.st.prospect" },
  active: { s: "ok", l: "client.st.active" },
  archived: { s: "neutral", l: "client.st.archived" },
  do_not_service: { s: "bad", l: "client.st.doNotService" },
};
/**
 * #4841: a «prospect» that has a lead is only that lead — not a client: no row in the lists, the search or the client pick; its address
 * /client/<id> opens the lead. (A prospect with no lead — an old record — stays a client.)
 */
export const leadOfProspect = (db: Pick<DB, "leads">, c: Customer) => {
  if (c.status !== "prospect") return undefined;
  const mine = db.leads.filter((l) => l.customerId === c.id);
  // the open lead first, else the latest
  return [...mine].reverse().find((l) => l.status !== "won" && l.status !== "lost" && l.status !== "declined") ?? mine[mine.length - 1];
};

export const statusOf = (c: Customer): CustomerStatus => c.status ?? "active";

/** #5243: the client a person saw is still this one — the same card, or one it was merged into since */
export function sameClient(db: Pick<DB, "customers">, seen: ID | undefined, now: ID | undefined): boolean {
  let id = seen;
  for (let i = 0; id && i < 10; i++) {
    if (id === now) return true;
    id = db.customers.find((c) => c.id === id)?.mergedIntoId;
  }
  return false;
}

/**
 * «Do not service» (docs/specs/04 §12): nothing new for the client — no job, estimate, visit, no sending of an old draft.
 * The server refuses the same (trigger t44_no_service_guard, db T44); the open stays. No client (a new lead) = can serve.
 * Used by the client and property screens, the estimate client picker and the job form («Работы и выезды»).
 */
export function canServe(db: Pick<DB, "customers">, customerId: ID | undefined | null): boolean {
  if (!customerId) return true;
  const c = db.customers.find((x) => x.id === customerId);
  return !c || statusOf(c) !== "do_not_service";
}
/** Only the director and the office set or lift «do not service» (server: t45_customer_dns_who, db T58); sales do not. */
export const canMarkNoService = (role: Role) => role === "director" || role === "dispatcher";
/**
 * The statuses the client's status menu offers this role: prospect → archive / do not service; otherwise active ⇄
 * archive ⇄ do not service. Without the right to the mark it is not offered, and a marked client cannot be moved at all.
 */
export function statusChoices(cur: CustomerStatus, role: Role): CustomerStatus[] {
  const all: CustomerStatus[] = cur === "prospect" ? ["prospect", "archived", "do_not_service"] : ["active", "archived", "do_not_service"];
  if (canMarkNoService(role)) return all;
  return cur === "do_not_service" ? [] : all.filter((s) => s !== "do_not_service");
}
/** Clients among these that are marked «do not service» (a new lead with their phone gets the red mark, 04 §4). */
export const notServed = (cs: readonly Customer[]): Customer[] => cs.filter((c) => statusOf(c) === "do_not_service");

/** System tags are shown in the user's language; the company's own tags as typed. */
const SYSTEM_TAG: Record<string, DictKey> = {
  vip: "tag.vip",
  regular: "tag.regular",
  favorite: "tag.favorite",
  "no calls after 6 pm": "tag.noLateCalls",
};
export function tagLabel(tag: Tag, t: (k: DictKey) => string): string {
  const k = tag.system ? SYSTEM_TAG[tag.name.toLowerCase()] : undefined;
  return k ? t(k) : tag.name;
}
/** Tags of the client in the company's order (hidden tags still show on clients that have them). */
export function tagsOf(db: DB, c: Customer): Tag[] {
  const ids = new Set(c.tagIds ?? []);
  return db.tags.filter((x) => ids.has(x.id)).sort((a, b) => a.position - b.position);
}

/** Money on the card: what the client owes now and what they paid over all time (engine, integer cents). */
export function clientMoneyOf(db: DB, customerId: ID) {
  return clientMoney(
    db.invoices.filter((i) => i.customerId === customerId),
    db.payments.filter((p) => p.customerId === customerId).map((p) => p.amountCents),
  );
}

/**
 * #3044 (spec 04 §4 «нельзя при открытом балансе»): a client who owes is not made inactive (`archived`) — the owed cents, 0 when free.
 * Every manual way goes through it (the store's setCustomerStatus); the merge S3d and the import do not (their own server rules).
 */
export const archiveOwes = (db: Pick<DB, "invoices" | "payments">, customerId: ID): number => clientMoneyOf(db as DB, customerId).owesCents;
export const canArchive = (db: Pick<DB, "invoices" | "payments">, customerId: ID): boolean => archiveOwes(db, customerId) <= 0;

/**
 * Overdue money of a client for the list card sign (founder 07.11): the unpaid rest of every overdue invoice
 * and the oldest overdue in calendar days of the company (not the phone's) — «Просрочено $1,400 · 12 дн».
 */
export function clientOverdueOf(db: Pick<DB, "invoices">, customerId: ID, now = Date.now(), tz: string = getZone()): { cents: number; days: number } | null {
  const late = db.invoices.filter((i) => i.customerId === customerId && i.paidCents < i.totalCents && !!i.dueDate && isOverdue(i.dueDate, now, tz));
  // money only through the engine (rule 8): the owed rest of the overdue invoices, whole cents
  const cents = clientMoney(late, []).owesCents;
  if (cents <= 0) return null;
  return { cents, days: Math.max(...late.map((i) => daysOverdue(i.dueDate, now, tz))) };
}

/**
 * The client's next visit (the list card's one line, К6 п.3, 20.11.2026): open, not over yet, at one of the client's
 * properties; the earliest. None → the card shows the address instead.
 */
export function clientNextVisit(db: Pick<DB, "visits" | "jobs" | "properties">, customerId: ID, now = Date.now()): Visit | undefined {
  const props = new Set(db.properties.filter((p) => p.customerId === customerId).map((p) => p.id));
  return db.visits
    .filter((v) => isOpenVisit(v) && Date.parse(v.start) + (v.durationMin || 0) * 60_000 >= now && props.has(visitPropertyId(db, v) ?? ""))
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}

/** Money on the card: director and office see it, the tech does not (docs/specs/04 §8). */
export const canSeeClientMoney = (role: Role) => role !== "tech";
/** Tech sees only clients of their own visits; office sees everyone. */
export function visibleClients(db: DB, role: Role): Customer[] {
  // a card merged into another (step 17 C3, docs/specs/04 §13) is no longer a client: its old link shows «Слито с …»
  if (role !== "tech") return db.customers.filter((c) => !c.mergedIntoId);
  const mine = new Set(
    db.visits
      .filter((v) => isAssigned(v, db.me))
      .map((v) => db.properties.find((p) => p.id === db.jobs.find((j) => j.id === v.jobId)?.propertyId)?.customerId)
      .filter(Boolean),
  );
  // #4503: a client the tech added himself is his too (the server: app.tech_additions — created_by = the tech)
  return db.customers.filter((c) => (mine.has(c.id) || (!!db.me && c.createdBy === db.me)) && !c.mergedIntoId);
}

/** Search: name, number, any phone or email of any person, address of any property, number of any document. */
export function matchClient(db: DB, c: Customer, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const digits = needle.replace(/\D/g, "");
  const people = peopleOf(c);
  if (c.name.toLowerCase().includes(needle) || (c.number ?? "").toLowerCase().includes(needle)) return true;
  if (people.some((p) => p.name.toLowerCase().includes(needle) || p.emails.some((e) => e.address.toLowerCase().includes(needle)))) return true;
  if (digits.length >= 3 && people.some((p) => p.phones.some((x) => x.number.replace(/\D/g, "").includes(digits)))) return true;
  if (db.properties.some((p) => p.customerId === c.id && `${p.address} ${p.city}`.toLowerCase().includes(needle))) return true;
  const docNumbers = [
    ...db.estimates.filter((e) => e.customerId === c.id).map((e) => e.number),
    ...db.invoices.filter((i) => i.customerId === c.id).map((i) => i.number),
    ...db.payments.filter((p) => p.customerId === c.id).map((p) => p.receiptNumber),
    ...db.leads.filter((l) => l.customerId === c.id).map((l) => l.number),
  ];
  return docNumbers.some((n) => !!n && n.toLowerCase().includes(needle));
}

export type HistoryKind = "talk" | "docs" | "money";
export interface HistoryItem {
  id: string;
  at: string;
  kind: HistoryKind;
  icon: IconKey;
  title: DictKey;
  detail?: string;
  href?: string;
  /** amount shown on the right (money events, office only) */
  cents?: number;
  /** #4503: who did it (a member id) — the screen adds the name («Клиент добавлен · <кто>») */
  by?: ID;
}

/** #4503: «добавлен» lines are history, not news — the list's «what happened last» skips them */
export const isAddedItem = (h: Pick<HistoryItem, "id">) => h.id.startsWith("added-");
/** the address made with the client (same author, the nearest one within a minute — add_customer is one go, the older way
 *  four requests) is part of «Клиент добавлен», not a line of its own; any other address is its own line */
const ADDED_TOGETHER_MS = 60_000;

/**
 * One history of the client: their leads, estimates (sent / signed), jobs and visits, invoices, payments, notes,
 * tasks done, calls and messages — newest first. Money lines are left out for roles that don't see money.
 */
export function clientHistory(db: DB, customerId: ID, role: Role): HistoryItem[] {
  const out: HistoryItem[] = [];
  const money = canSeeClientMoney(role);
  const leadIds = new Set(db.leads.filter((l) => l.customerId === customerId).map((l) => l.id));
  for (const l of db.leads.filter((x) => x.customerId === customerId)) {
    out.push({ id: `lead-${l.id}`, at: l.receivedAt, kind: "talk", icon: "inbox", title: "client.h.lead", detail: leadWordsShort(l, db.catalog) || l.number, href: `/lead/${l.id}` });
  }
  for (const e of db.estimates.filter((x) => x.customerId === customerId)) {
    if (e.sentAt) out.push({ id: `est-sent-${e.id}`, at: e.sentAt, kind: "docs", icon: "send", title: "client.h.estimateSent", detail: e.title, href: `/estimate/${e.id}`, cents: money && !e.moneyHidden && !e.pricesHidden ? estimateCents(e) : undefined });
    if (e.approvedAt) out.push({ id: `est-ok-${e.id}`, at: e.approvedAt, kind: "docs", icon: "signature", title: isClientSigned(e) ? "client.h.estimateSigned" : "c5332.hApproved", detail: e.title, href: `/estimate/${e.id}`, cents: money && !e.moneyHidden && !e.pricesHidden ? estimateCents(e) : undefined });
  }
  const propIds = new Set(db.properties.filter((p) => p.customerId === customerId).map((p) => p.id));
  for (const v of db.visits.filter((x) => propIds.has(visitPropertyId(db, x) ?? ""))) {
    const job = v.jobId ? db.jobs.find((j) => j.id === v.jobId) : undefined;
    out.push({ id: `visit-${v.id}`, at: v.start, kind: "docs", icon: "route", title: "client.h.visit", detail: job?.title, href: `/visit/${v.id}` });
  }
  if (money) {
    for (const i of db.invoices.filter((x) => x.customerId === customerId && x.sentAt)) {
      out.push({ id: `inv-${i.id}`, at: i.sentAt!, kind: "money", icon: "invoice", title: "client.h.invoice", detail: [i.number, i.title].filter(Boolean).join(" · "), href: `/invoice/${i.id}`, cents: i.totalCents });
    }
    for (const p of db.payments.filter((x) => x.customerId === customerId)) {
      out.push({ id: `pay-${p.id}`, at: p.at, kind: "money", icon: "dollar", title: "client.h.payment", detail: p.receiptNumber, href: `/receipt/${p.id}`, cents: p.amountCents });
    }
  }
  for (const n of db.notes.filter((x) => (x.subjectType === "customer" && x.subjectId === customerId) || (x.subjectType === "lead" && leadIds.has(x.subjectId)))) {
    if (n.visibility === "private" && n.authorId !== db.me) continue;
    out.push({ id: `note-${n.id}`, at: n.at, kind: "talk", icon: "note", title: "client.h.note", detail: n.body });
  }
  for (const a of db.activities.filter((x) => (x.subjectType === "customer" && x.subjectId === customerId) || (x.subjectType === "lead" && leadIds.has(x.subjectId)))) {
    if (!["call", "sms", "email"].includes(a.kind)) continue;
    const icon: IconKey = a.kind === "call" ? "phone" : a.kind === "sms" ? "sms" : "mail";
    out.push({ id: `act-${a.id}`, at: a.at, kind: "talk", icon, title: `client.h.${a.kind}` as DictKey, detail: a.body });
  }
  for (const t of db.tasks.filter((x) => x.subjectType === "customer" && x.subjectId === customerId && x.doneAt)) {
    out.push({ id: `task-${t.id}`, at: t.doneAt!, kind: "talk", icon: "check", title: "client.h.taskDone", detail: t.title });
  }
  // #4503 (founder 16.12, #4440: «в истории видно кто это сделал»): the client and each address added — and by whom
  const cust = db.customers.find((x) => x.id === customerId);
  if (cust?.createdAt) out.push({ id: `added-c-${cust.id}`, at: cust.createdAt, kind: "docs", icon: "user", title: "client.h.added", by: cust.createdBy });
  const added = db.properties.filter((x) => x.customerId === customerId && x.createdAt);
  // the one address made with the client (addCustomer makes exactly one): same author, the nearest to it, within a minute
  const gap = (p: { createdAt?: string }) => Math.abs(Date.parse(p.createdAt!) - Date.parse(cust?.createdAt ?? ""));
  const together = cust?.createdAt
    ? added.filter((p) => p.createdBy === cust.createdBy && gap(p) <= ADDED_TOGETHER_MS).sort((a, b) => gap(a) - gap(b))[0]
    : undefined;
  for (const p of added) {
    if (p === together) continue;
    out.push({ id: `added-p-${p.id}`, at: p.createdAt!, kind: "docs", icon: "home2", title: "client.h.placeAdded", detail: joinAddress(p.address, p.city) ?? "", href: `/property/${p.id}`, by: p.createdBy });
  }
  return out.filter((x) => !!x.at).sort((a, b) => b.at.localeCompare(a.at));
}

/** "No calls after 6 pm" tag is on the client and it is 6 pm or later now on the company's clock (П4b; the client is
 *  local to the company, not to the phone) */
export function noLateCallsNow(db: DB, c: Customer, now = new Date(), tz: string = getZone()): boolean {
  if (minuteIn(now.getTime(), tz) < 18 * 60) return false;
  return tagsOf(db, c).some((x) => x.system && x.name.toLowerCase() === "no calls after 6 pm");
}
