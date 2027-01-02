/**
 * «История» of a card (#5639, spec 96 §6.2): what the server's feed (`public.card_history`) says, in words. Pure: an event in, a line out —
 * what happened, who and when, «was → is». One table of words for every card; an event this build does not know is a quiet «Изменение»,
 * never a code. The same lines are made of the phone's own histories (no network, the demo, a server before the feed).
 */
import { joinAddress } from "@/features/addressLine";
import { canSeeEstimate, canSeeInvoice } from "@/features/access";
import type { HistoryItem } from "@/features/clients";
import type { JobHistoryItem } from "@/features/jobHistory";
import { canSeeLead, leadStatusView, sourceOf } from "@/features/leads";
import { memberName } from "@/features/team";
import type { Mode } from "@/data/store";
import type { DB, LeadStatus, Note, Role } from "@/data/types";
import type { DictKey, I18nCtx } from "@/i18n";
import type { IconKey } from "@/ui/primitives";
import { formatPhoneUS } from "@/ui/inputFormat";

export type CardKind = "customer" | "lead" | "estimate" | "job" | "visit" | "invoice" | "property" | "purchase_order";
type Change = { o?: unknown; n?: unknown };
export interface CardEvent {
  id: string;
  at: string;
  event: string;
  /** the record it happened to: its type, id and number */
  et: string;
  eid: string;
  number?: string | null;
  actor_type?: string | null;
  actor_id?: string | null;
  cents?: number | null;
  data?: Record<string, unknown> | null;
}
/** an answer of the server: 50 events, the pinned notes, how many there are in all */
export interface CardPage { items: CardEvent[]; pinned: CardEvent[]; more: boolean; total: number | null   /** when the phone asked for it */
  askedAt?: string;
}
export interface FeedLine {
  id: string;
  at: string;
  /** the change went on from here to `at` */
  from?: string;
  icon: IconKey;
  title: string;
  who?: string;
  /** a note: its kind under its words */
  kind?: string;
  lines: string[];
  cents?: number;
  href?: string;
  noteId?: string;
  pinned?: boolean;
  /** only on this phone yet */
  waiting?: boolean;
}
export interface FeedCtx extends Pick<I18nCtx, "t" | "tn" | "money" | "day" | "monthDay" | "dayOf" | "time"> {
  db: DB;
  role: Role;
  mode: Mode;
  /** the card that is open: its own events are said by its word, the others' — by the number */
  type: CardKind;
  id: string;
}

const NB = "\u00a0";
const nb = (s: string) => s.replace(/ /g, NB);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** what a record is called when it has no number, or is the card itself: the name, and «opened what» */
const WORD: Record<string, [DictKey, DictKey]> = {
  estimate: ["h5639.w.estimate", "h5639.w.estimateAcc"],
  invoice: ["h5639.w.invoice", "h5639.w.invoice2"],
  job: ["h5639.w.job", "h5639.w.job2"],
  change_order: ["h5639.w.co", "h5639.w.co2"],
  purchase_order: ["h5639.w.po", "h5639.w.po2"],
  lead: ["h5639.w.lead", "h5639.w.lead2"],
  customer: ["h5639.w.customer", "h5639.w.customer2"],
  property: ["h5639.w.property", "h5639.w.property2"],
  visit: ["h5639.w.visit", "h5639.w.visit2"],
};

/** «record.event» → its icon and words; «*.event» — the same for every record */
const SAY: Record<string, [IconKey, DictKey]> = {
  "estimate.created": ["invoice", "h5639.est.created"],
  "estimate.sent": ["send", "h5639.est.sent"],
  "estimate.resent": ["send", "h5639.est.resent"],
  "estimate.viewed": ["eye", "h5639.viewed"],
  "estimate.changed": ["pencil", "h5639.est.changed"],
  "estimate.approved": ["signature", "h5639.est.approved"],
  "estimate.countersigned": ["signature", "h5639.est.countersigned"],
  "estimate.declined": ["close", "h5639.est.declined"],
  "estimate.expired": ["clock", "h5639.est.expired"],
  "estimate.cancelled_by_customer": ["close", "h5639.est.cancelled"],
  "estimate.declined_by_company": ["close", "h5639.est.declinedByUs"],
  "estimate.reopened": ["undo", "h5639.est.reopened"],
  "estimate.link_revoked": ["lock", "h5639.linkOff"],
  "estimate.link_reissued": ["link", "h5639.linkNew"],
  "estimate.signed_copy_link": ["link", "h5639.linkCopy"],
  "estimate.deleted": ["trash", "h5639.est.deleted"],
  "estimate.restored": ["undo", "h5639.est.restored"],
  "invoice.created": ["invoice", "h5639.inv.created"],
  "invoice.sent": ["send", "h5639.inv.sent"],
  "invoice.changed": ["pencil", "h5639.inv.changed"],
  "invoice.void": ["close", "h5639.inv.void"],
  "change_order.created": ["pencil", "h5639.co.created"],
  "change_order.sent": ["send", "h5639.co.sent"],
  "change_order.approved": ["signature", "h5639.co.approved"],
  "change_order.signed": ["signature", "h5639.co.signed"],
  "change_order.declined": ["close", "h5639.co.declined"],
  "purchase_order.created": ["box", "h5639.po.created"],
  "purchase_order.sent": ["send", "h5639.po.sent"],
  "purchase_order.partially_received": ["box", "h5639.po.part"],
  "purchase_order.received": ["check", "h5639.po.received"],
  "purchase_order.cancelled": ["close", "h5639.po.cancelled"],
  "payment.paid": ["dollar", "h5639.pay.paid"],
  "payment.voided": ["close", "h5639.pay.voided"],
  "payment.returned": ["undo", "h5639.pay.returned"],
  "payment.failed": ["alert", "h5639.pay.failed"],
  "payment.refunded": ["undo", "h5639.pay.refunded"],
  "job.created": ["wrench", "h5639.job.created"],
  "job.completed": ["check", "h5639.job.completed"],
  "job.closed": ["check", "h5639.job.closed"],
  "job.cancelled": ["close", "h5639.job.cancelled"],
  "job.on_hold": ["clock", "h5639.job.onHold"],
  "job.reopened": ["undo", "h5639.job.reopened"],
  "job.changed": ["pencil", "h5639.job.changed"],
  "job.edited": ["pencil", "h5639.job.changed"],
  "visit.created": ["calendar", "h5639.visit.created"],
  "visit.en_route": ["route", "h5639.visit.enRoute"],
  "visit.on_site": ["pin", "h5639.visit.onSite"],
  "visit.started": ["wrench", "h5639.visit.started"],
  "visit.completed": ["check", "h5639.visit.completed"],
  "visit.cancelled": ["close", "h5639.visit.cancelled"],
  "visit.no_show": ["close", "h5639.visit.noShow"],
  "visit.assigned": ["userCheck", "h5639.visit.assigned"],
  "visit.unassigned": ["user", "h5639.visit.unassigned"],
  "visit.changed": ["pencil", "h5639.visit.changed"],
  "lead.created": ["inbox", "h5639.lead.created"],
  "lead.changed": ["pencil", "h5639.lead.changed"],
  "lead.edited": ["pencil", "h5639.lead.changed"],
  "lead.moved": ["user", "h5639.lead.moved"],
  "lead.intake": ["inbox", "tl.intake"],
  "lead.deleted": ["trash", "h5639.lead.deleted"],
  "lead.restored": ["undo", "h5639.lead.restored"],
  "customer.created": ["user", "client.h.added"],
  "customer.changed": ["pencil", "h5639.cust.changed"],
  "customer.merged": ["users", "h5639.cust.merged"],
  "customer.do_not_service_set": ["close", "h5639.cust.dns"],
  "customer.do_not_service_lifted": ["check", "h5639.cust.dnsOff"],
  "customer.deleted": ["trash", "h5639.cust.deleted"],
  "customer.restored": ["undo", "h5639.cust.restored"],
  "property.created": ["home2", "client.h.placeAdded"],
  "property.changed": ["pencil", "h5639.prop.changed"],
  "*.assigned": ["userCheck", "h5639.assigned"],
  "*.sms": ["sms", "h5639.sms"],
  "*.email": ["mail", "h5639.email"],
  "*.marketplace": ["send", "h5639.marketplace"],
  "*.reply": ["check", "tl.reply"],
  "*.task_done": ["check", "h5639.taskDone"],
};

/** one field of a client changed: said in the title itself, «was → is» stands under it without its name */
const ONE: Record<string, DictKey> = {
  display_name: "h5639.one.name", address: "h5639.one.address", phones: "h5639.one.phone", emails: "h5639.one.email", lead_source_id: "h5639.one.source",
};
const FIELD: Record<string, DictKey> = {
  display_name: "h5639.f.name", contact_name: "h5639.f.contact", company_name: "h5639.f.company", address: "h5639.f.address", address_text: "h5639.f.address",
  lead_source_id: "h5639.f.source", source_id: "h5639.f.source", people: "h5639.f.people", phones: "h5639.f.phone", phone: "h5639.f.phone", phone2: "h5639.f.phone2",
  emails: "h5639.f.email", email: "h5639.f.email", service_category_id: "h5639.f.service", label: "h5639.f.label", access: "h5639.f.access", title: "h5639.f.title",
  description: "h5639.f.description", property_id: "h5639.f.address", customer_id: "h5639.f.client", starts_at: "h5639.f.starts", ends_at: "h5639.f.ends", all_day: "h5639.f.allDay",
  due_date: "h5639.f.due", total_cents: "h5639.f.total", items: "h5639.f.items", content: "h5639.f.content", status: "h5639.f.status",
};
/** the order of the lines: the name first, the figures last */
const ORDER = Object.keys(FIELD);

function valueWord(field: string, v: unknown, x: FeedCtx): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  switch (field) {
    case "total_cents": return x.money(Number(v));
    case "starts_at": case "ends_at": return `${nb(x.monthDay(String(v)))}, ${nb(x.time(String(v)))}`;
    case "due_date": return nb(x.dayOf(String(v)));
    case "phone": case "phone2": case "phones": return nb(formatPhoneUS(String(v)));
    case "all_day": return x.t(v === true ? "h5639.yes" : "h5639.no");
    case "status": return x.t(v === "archived" ? "h5639.archived" : "h5639.active");
    case "source_id": case "lead_source_id": return sourceOf(x.db, String(v))?.name;
    case "service_category_id": return x.db.serviceCategories.find((c) => c.id === v)?.name;
    case "customer_id": return x.db.customers.find((c) => c.id === v)?.name;
    case "property_id": {
      const p = x.db.properties.find((q) => q.id === v);
      return p ? joinAddress(p.address, p.city) : undefined;
    }
    default: return String(v);
  }
}

/** «was → is» of one field; a list — only what came and what went */
function changeText(field: string, c: Change, x: FeedCtx): string | undefined {
  // the words of a description and the insides of a document are not told over again
  if (field === "description" || field === "content" || field === "access") return undefined;
  const gone = x.t("h5639.gone");
  if (Array.isArray(c.o) || Array.isArray(c.n)) {
    const was = Array.isArray(c.o) ? c.o : [], is = Array.isArray(c.n) ? c.n : [];
    const out = was.filter((v) => !is.includes(v)).map((v) => valueWord(field, v, x) ?? ""), come = is.filter((v) => !was.includes(v)).map((v) => valueWord(field, v, x) ?? "");
    const pair = out.length === 1 && come.length === 1;
    return pair ? `${out[0]} → ${come[0]}` : [...out.map((v) => `${v} → ${gone}`), ...come].join(", ") || undefined;
  }
  const was = valueWord(field, c.o, x), is = valueWord(field, c.n, x);
  const empty = (v: unknown) => v === null || v === undefined || v === "";
  if (was && is) return `${was} → ${is}`;
  // a name the phone does not know (an address deleted since) is not said as «removed»
  return is ?? (was && empty(c.n) ? `${was} → ${gone}` : undefined);
}

function changeLines(changes: Record<string, Change>, x: FeedCtx, bare: boolean): string[] {
  const keys = Object.keys(changes).filter((k) => FIELD[k]).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return keys.flatMap((k) => {
    // what changed inside the document is said by its total or its lines when they moved
    if (k === "content" && keys.length > 1) return [];
    // the end goes with the start
    if (k === "ends_at" && changes.starts_at) return [];
    const text = changeText(k, changes[k] ?? {}, x);
    return text ? [bare ? text : `${x.t(FIELD[k]!)}: ${text}`] : bare ? [] : [x.t(FIELD[k]!)];
  });
}

/** a reason is a code of ours (said in words) or somebody's own words; a code without words is not shown */
function reasonWord(et: string, v: unknown, x: FeedCtx): string | undefined {
  const r = str(v);
  if (!r) return undefined;
  const key = `${et === "visit" ? "vc.r" : "lead.reason"}.${r}`;
  const said = x.t(key as DictKey);
  if (said !== key) return said;
  return /^[a-z0-9_:.-]+$/.test(r) ? undefined : r;
}

/** where the line leads: only to what this phone has and this person may open; the open card leads nowhere */
function hrefOf(e: Pick<CardEvent, "et" | "eid">, x: FeedCtx): string | undefined {
  const { db, role, mode } = x;
  if (e.et === x.type && e.eid === x.id) return undefined;
  const who = { role, mode, me: db.me };
  const has = (l: readonly { id: string }[] | undefined) => !!l?.some((r) => r.id === e.eid);
  switch (e.et) {
    case "estimate": return has(db.estimates) && canSeeEstimate(db, who, e.eid) ? `/estimate/${e.eid}` : undefined;
    case "invoice": return (has(db.invoices) || has(db.voidInvoices)) && canSeeInvoice(db, who, e.eid) ? `/invoice/${e.eid}` : undefined;
    case "job": return has(db.jobs) ? `/job/${e.eid}` : undefined;
    case "visit": return has(db.visits) ? `/visit/${e.eid}` : undefined;
    case "payment": return has(db.payments) ? `/receipt/${e.eid}` : undefined;
    case "property": return has(db.properties) ? `/property/${e.eid}` : undefined;
    case "change_order": return has(db.changeOrders) ? `/change-order/${e.eid}` : undefined;
    case "purchase_order": return has(db.purchaseOrders) ? `/purchase-order/${e.eid}` : undefined;
    case "lead": {
      const l = db.leads.find((r) => r.id === e.eid);
      return l && canSeeLead(role, db.me, l) ? `/lead/${e.eid}` : undefined;
    }
    default: return undefined;
  }
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** whose `body` is somebody's words; of the others it is a service word of our own rows («link revoked») and is not shown */
const SPOKEN = new Set(["call", "sms", "email", "marketplace", "reply", "intake", "declined_by_company", "reopened"]);

/** null — nothing to tell: an event this build has no words for and no details of */
export function eventLine(e: CardEvent, x: FeedCtx): FeedLine | null {
  const { t, db } = x;
  const d = e.data ?? {};
  const own = e.et === x.type && e.eid === x.id;
  const word = WORD[e.et];
  const number = str(e.number);
  const doc = !own && number ? number : word ? t(word[0]) : "";
  // the owner looking as a technician: the server answers the person, the sums are hidden here, as everywhere in that view
  const money = x.role !== "tech";
  const say = SAY[`${e.et}.${e.event}`] ?? SAY[`*.${e.event}`];
  const person = (id: unknown) => memberName(db, str(id), t);
  const params: Record<string, string> = { doc, obj: !own && number ? number : word ? t(word[1]) : "", num: number ?? "" };
  const lines: string[] = [];
  let icon: IconKey = say?.[0] ?? "history";
  let title: string | undefined;
  let who = e.actor_type === "customer" ? (e.event === "viewed" ? undefined : (str(d.name) ?? t("h5639.client"))) : person(e.actor_id);

  const starts = str(d.starts_at);
  if (e.event === "note") {
    return { id: e.id, at: e.at, icon: "note", title: str(d.body) ?? "", kind: t(d.private === true ? "tl.notePrivate" : "tl.note"), who, lines: [], noteId: e.id.replace(/^note:/, "") };
  } else if (e.event === "files") {
    const photos = Number(d.photos ?? 0), docs = Number(d.documents ?? 0);
    icon = photos ? "image" : "doc";
    const said = x.tn(docs === 0 ? "h5639.photos" : photos === 0 ? "h5639.docs" : "h5639.files", photos + docs);
    title = own || !doc ? said : `${doc}: ${lowerFirst(said)}`;
    if (photos && docs) lines.push(`${x.tn("h5639.nPhotos", photos)}, ${x.tn("h5639.nDocs", docs)}`);
  } else if (e.event === "call") {
    icon = "phone";
    title = t(d.direction === "in" ? "h5639.callIn" : "h5639.callOut");
    if (d.outcome === "no_answer") lines.push(t(d.direction === "in" ? "h5639.missed" : "h5639.noAnswer"));
    if (d.outcome === "voicemail") lines.push(t("h5639.voicemail"));
  } else if (e.event === "marketplace" && d.direction === "in") {
    // a service's message (#5594): the client wrote, not we
    icon = "sms";
    title = t("h5639.marketplaceIn");
  } else if (e.event === "stage") {
    const to = str(d.to) as LeadStatus | undefined;
    const closed = to === "lost" || to === "declined";
    icon = closed ? "close" : to === "won" ? "check" : "refresh";
    const view = to ? leadStatusView[to] : undefined;
    title = !view ? t("h5639.lead.changed", params) : to === "won" ? t("h5639.lead.won", params) : t(closed ? "h5639.lead.closed" : "h5639.lead.stage", { ...params, status: t(view.label) });
  } else if (e.event === "changed") {
    const { total_cents: sum, ...rest } = (d.changes ?? {}) as Record<string, Change>;
    const ch: Record<string, Change> = money && sum ? { ...rest, total_cents: sum } : rest;
    const keys = Object.keys(ch);
    // only the sum moved, and it is not for this view
    if (!keys.length) return null;
    const one = e.et === "customer" && keys.length === 1 ? ONE[keys[0]!] : undefined;
    if (one) title = t(one);
    else if (e.et === "customer" && keys.length === 1 && ch.status) title = t(ch.status.n === "archived" ? "h5639.cust.archived" : "h5639.cust.back");
    else if (e.et === "visit" && ch.starts_at && str(ch.starts_at.n)) title = t("h5639.visit.moved", { when: valueWord("starts_at", ch.starts_at.n, x) ?? "" });
    else if (e.et === "estimate" && d.auto === true) title = t("h5639.est.recount", params);
    else if (e.et === "property" && keys.length === 1 && (ch.access || ch.label)) title = t(ch.access ? "h5639.prop.access" : "h5639.prop.label");
    // a client with two addresses: which one
    const place = e.et === "property" && !own && !ch.address ? db.properties.find((p) => p.id === e.eid) : undefined;
    const at = place && joinAddress(place.address, place.city);
    if (at) lines.push(at);
    if (!(ch.status && keys.length === 1) && !(e.et === "property" && keys.length === 1 && ch.access)) lines.push(...changeLines(ch, x, !!one || (e.et === "property" && keys.length === 1 && !!ch.label)));
  } else if (e.et === "visit" && e.event === "created") {
    title = starts ? t(d.kind === "inspection" ? "h5639.visit.inspectionAt" : "h5639.visit.createdAt", { when: valueWord("starts_at", starts, x) ?? "" }) : undefined;
    const people = Array.isArray(d.people) ? d.people.map(person).filter((n): n is string => !!n) : [];
    if (people.length) lines.push(t(people.length > 1 ? "h5639.visit.people" : "h5639.visit.tech", { names: people.join(", ") }));
  } else if (e.event === "assigned" || e.event === "unassigned") {
    params.name = person(d.to) ?? t("h5639.nobody");
    if (e.et === "lead") title = t("h5639.lead.assigned", params);
  } else if (e.et === "lead" && e.event === "created") {
    const source = sourceOf(db, str(d.source_id))?.name;
    if (source) title = t("h5639.lead.from", { ...params, source });
  } else if (e.et === "lead" && e.event === "intake" && d.other_address === "1") title = t("tl.intakeOther");
  else if (e.et === "customer" && e.event === "merged") params.name = str(d.name) ?? number ?? "";

  else if (e.et === "job" && e.event === "edited" && d.body === "change_order_copy_link") title = t("h5639.co.copy");

  title ??= say ? t(say[1], params) : undefined;
  // a client may have two jobs: which one the visit is of
  if (e.et === "visit" && x.type !== "job") {
    const jobId = db.visits.find((v) => v.id === e.eid)?.jobId;
    const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
    const name = [job?.number, job?.title].filter(Boolean).join(" · ");
    if (name) lines.unshift(name);
  }
  if (e.event === "task_done") { const k = str(d.title); if (k) lines.push(k); }
  if (e.et === "property" && e.event === "created") { const a = str(d.address); if (a) lines.push(a); }
  const reason = reasonWord(e.et, d.reason, x);
  if (reason && !(e.event === "no_show")) lines.push(t("h5639.reason", { reason }));
  const text = str(d.text);
  if (text && text !== reason) lines.push(text);
  const body = SPOKEN.has(e.event) || (e.et === "lead" && e.event === "created") ? str(d.body) : undefined;
  if (body) lines.push(...body.split("\n").filter((s) => s.trim()));
  // the same client asked again: for what and where this time (features/leads repeatRequestText)
  if (e.event === "intake") lines.push(...[str(d.service), joinAddress(str(d.address), str(d.city), [str(d.state), str(d.zip)].filter(Boolean).join(" "))].filter((v): v is string => !!v));
  // the same name is not said twice
  if (who && title?.includes(who)) who = undefined;
  if (!title && !lines.length) return null;
  title ??= t("h5639.other");
  return { id: e.id, at: e.at, from: str(d.from), icon, title: title.trim(), who, lines, cents: money ? (e.cents ?? undefined) : undefined, href: hrefOf(e, x) };
}

/* ---------------------------------- the phone's own ---------------------------------- */

/** the notes of this card the phone has (a client's — with his leads' and jobs'), the private ones only mine */
export function cardNotes(db: DB, type: CardKind, id: string): Note[] {
  const ids = new Set([`${type}:${id}`]);
  if (type === "customer") {
    for (const l of db.leads) if (l.customerId === id) ids.add(`lead:${l.id}`);
    for (const j of db.jobs) if (j.customerId === id) ids.add(`job:${j.id}`);
  }
  return db.notes.filter((n) => ids.has(`${n.subjectType}:${n.subjectId}`) && (n.visibility === "team" || n.authorId === db.me));
}
export const noteLine = (n: Note, x: Pick<FeedCtx, "db" | "t">): FeedLine => ({
  id: `note:${n.id}`, at: n.at, icon: "note", title: n.body, kind: x.t(n.visibility === "private" ? "tl.notePrivate" : "tl.note"),
  who: memberName(x.db, n.authorId, x.t), lines: [], noteId: n.id, pinned: n.pinned,
});

/** the phone's own history of a client or a job (features/clients, features/jobHistory) in the same look */
export function localLines(items: readonly (HistoryItem | JobHistoryItem)[], x: Pick<FeedCtx, "db" | "t">): FeedLine[] {
  return items.filter((h) => h.icon !== "note").map((h) => ({
    id: h.id, at: h.at, icon: h.icon, title: x.t(h.title), who: memberName(x.db, "by" in h ? h.by : undefined, x.t),
    lines: [h.detail, "reason" in h && h.reason ? x.t(h.reason) : undefined].filter((s): s is string => !!s), cents: h.cents, href: h.href,
  }));
}

/**
 * The server's lines with the phone's notes laid over: a note written here stands at once (and waits to be sent), a pin moves it, a note
 * deleted here (`gone`) is not shown. `floor` — the oldest line read when there is more below: an older note is not pulled up over the gap.
 */
export function withNotes(lines: readonly FeedLine[], notes: readonly Note[], gone: ReadonlySet<string>, x: Pick<FeedCtx, "db" | "t">, o: { floor?: string; waiting?: ReadonlySet<string>; total?: FeedLine[] }): { pinned: FeedLine[]; items: FeedLine[] } {
  const mine = new Map(notes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const all: FeedLine[] = [];
  for (const l of [...(o.total ?? []), ...lines]) {
    if (l.noteId) {
      if (seen.has(l.noteId) || gone.has(l.noteId)) continue;
      seen.add(l.noteId);
      const n = mine.get(l.noteId);
      all.push(n ? noteLine(n, x) : l);
    } else all.push(l);
  }
  for (const n of notes) {
    if (seen.has(n.id) || gone.has(n.id)) continue;
    if (o.floor && Date.parse(n.at) < Date.parse(o.floor) && !n.pinned) continue;
    all.push(noteLine(n, x));
  }
  for (const l of all) if (l.noteId && o.waiting?.has(l.noteId)) l.waiting = true;
  const by = (a: FeedLine, b: FeedLine) => older(b, a);
  return { pinned: all.filter((l) => l.pinned).sort(by), items: all.filter((l) => !l.pinned).sort(by) };
}

/** by the moment; inside one millisecond — by the server's own microseconds, then the id */
function older(a: { at: string; id: string }, b: { at: string; id: string }): number {
  const cmp = (p: string, q: string) => (p < q ? -1 : p > q ? 1 : 0);
  return Date.parse(a.at) - Date.parse(b.at) || (a.at.length === b.at.length ? cmp(a.at, b.at) : 0) || cmp(a.id, b.id);
}

/** how many lines «История» has, for the number on its tab: the server's word when it was read; not read yet — no number (the phone's own history is
 *  shorter, and a number that is not the feed's is wrong); the phone's own — only where the tab shows it: the demo, an old server, no network, a record the server does not have yet (an empty answer) */
export const feedCount = (o: { cloud: boolean; online: boolean; total: number | undefined; own: number }): number | undefined =>
  !o.cloud || o.total === 0 ? o.own : (o.total ?? (o.online ? undefined : o.own));

/** what this phone did after the last answer and the server has not told yet: no network, or it did not answer (rule 6) */
export const sinceAnswer = (own: readonly FeedLine[], askedAt: string | undefined): FeedLine[] =>
  askedAt ? own.filter((l) => Date.parse(l.at) > Date.parse(askedAt)) : [];

/** the first page read again: what was read below it stays under it — when the two meet (else there is a gap: read on from the new page) and
 *  without the notes deleted since (`noteLives` — the phone still has it) */
export function joinPages(first: CardPage, had: CardPage | undefined, noteLives: (id: string) => boolean): CardPage {
  const last = first.items[first.items.length - 1];
  if (!had || !first.more || !last) return first;
  const now = new Set(first.items.map((e) => e.id));
  if (!had.items.some((e) => now.has(e.id))) return first;
  const below = had.items.filter((e) => !now.has(e.id) && older(e, last) < 0 && (e.event !== "note" || noteLives(e.id.replace(/^note:/, ""))));
  return below.length ? { ...first, items: [...first.items, ...below], more: had.more } : first;
}

/** «Maria Lopez · 4:31–4:44 PM»; a note says its kind first, a pinned one — its day. Never begins or ends with a dot */
export function underLine(l: FeedLine, x: Pick<FeedCtx, "t" | "time" | "day">): string {
  const end = nb(x.time(l.at)), begin = l.from ? nb(x.time(l.from)) : end;
  // «4:31–4:44 PM»: the half of the day once when it is the same
  const half = (s: string) => s.match(/\u00a0([AP]M)$/)?.[1];
  const sameDay = !l.from || x.day(l.from) === x.day(l.at);
  const time = begin === end || !sameDay ? end : `${half(begin) === half(end) && half(end) ? begin.replace(/\u00a0[AP]M$/, "") : begin}–${end}`;
  // under «Закреплено» a team's note needs no «Заметка»; the day and the time are one piece — the line does not end with a dot
  return [l.pinned && l.kind === x.t("tl.note") ? undefined : l.kind, l.who, l.pinned ? `${nb(x.day(l.at))}, ${time}` : time, l.waiting ? x.t("h5639.waiting") : undefined].filter(Boolean).join(" · ");
}
