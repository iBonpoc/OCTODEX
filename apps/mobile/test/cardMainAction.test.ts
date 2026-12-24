import { describe, expect, it } from "vitest";
import { motion } from "@octo/design-tokens";
import { CUSTOMER_STATUSES, ESTIMATE_STATUSES, JOB_STATUSES, LEAD_STATUSES, type Role } from "../src/data/types";
import {
  type LeadFacts,
  UNDO_MS,
  cardHint,
  clientMain,
  estimateMain,
  hasStatusMenu,
  invoiceMain,
  jobMain,
  leadMain,
  moneyView,
  pickMainLabel,
  routeAction,
  statusMenu,
} from "../src/features/card/mainAction";
import { buttonNeed } from "../src/ui/pairLayout";
import { mainLabel } from "../src/features/card/barStep";
import { ru } from "../src/i18n/ru";

// #4692, docs/design/2026-12-18-cards/SPEC.md «Main button by status»; crm- and design-review 19.12
const ROLES: Role[] = ["director", "dispatcher", "sales", "tech"];
const OFFICE: Role[] = ["director", "dispatcher"];
const keyOf = (a: { key: string } | null) => a?.key ?? null;
const onIt = (step: "scheduled" | "en_route" | "on_site" | "working" | "signed" | "paid" | "done") => ({ step, onVisit: true });

// the lead's facts: a status with the turn the card is in (features/leads.leadTurn); the defaults are an ordinary lead of the office
const NOW = "2026-12-19T20:00:00Z";
const lf = (status: (typeof LEAD_STATUSES)[number], role: Role, over: Partial<LeadFacts> = {}): LeadFacts => ({
  status,
  role,
  servable: true,
  lead: { status, customerId: "c1", receivedAt: "2026-12-19T10:00:00Z", lastInboundAt: undefined },
  turn: status === "new" ? { kind: "reply", minutes: 30, attempts: 0, status: "warn" } : status === "estimate_sent" ? { kind: "wait", days: 3, action: "remind", status: "warn", about: "estimate" } : status === "booked" ? { kind: "step", status: "info" } : status === "won" || status === "lost" || status === "declined" ? { kind: "done", status: "neutral" } : { kind: "noStep", status: "neutral" },
  ...over,
});
const step = (f: LeadFacts) => leadMain(f)?.key ?? null;

describe("card template: lead main button — the table (status × role)", () => {
  it("new → Book visit for the office; the others (sales, tech) answer — they do not book", () => {
    for (const role of OFFICE) expect(step(lf("new", role))).toBe("book_visit");
    for (const role of ["sales", "tech"] as Role[]) expect(step(lf("new", role))).toBe("reply");
  });
  it("replied: the client wrote after our answer → Reply for everyone (the client first); nothing planned → What next? (the step is chosen, #2760)", () => {
    for (const role of ROLES) expect(step(lf("replied", role, { turn: { kind: "reply", minutes: 5, attempts: 0, status: "warn" } }))).toBe("reply");
    for (const role of ROLES) expect(step(lf("replied", role))).toBe("next");
  });
  it("booked → Create estimate; a draft worth sending → Send (no second estimate); an empty draft ($0) is never Send", () => {
    expect(step(lf("booked", "director"))).toBe("create_estimate");
    expect(step(lf("booked", "director", { draft: true }))).toBe("send");
    expect(step(lf("booked", "director", { draft: true, draftEmpty: true }))).toBe("next");
  });
  it("visit day, only for the one on it: On my way → Start measurement → Create estimate", () => {
    expect(step(lf("booked", "director", { visitToday: onIt("scheduled") }))).toBe("on_my_way");
    expect(step(lf("booked", "director", { visitToday: onIt("en_route") }))).toBe("start_measurement");
    expect(step(lf("booked", "director", { visitToday: onIt("on_site") }))).toBe("create_estimate");
    // the office opening the salesman's lead does not mark itself on the way
    expect(step(lf("booked", "director", { visitToday: { step: "scheduled", onVisit: false } }))).toBe("create_estimate");
  });
  it("estimate_sent → Remind <name> for who may make estimates here (the office; a salesman of his deal) with a reachable client; else What next?", () => {
    for (const role of OFFICE) expect(leadMain(lf("estimate_sent", role, { firstName: "Maria" }))).toEqual({ key: "remind", name: "Maria" });
    expect(leadMain(lf("estimate_sent", "sales", { canRemind: true, firstName: "Maria" }))).toEqual({ key: "remind", name: "Maria" });
    expect(step(lf("estimate_sent", "director", { reachable: false }))).toBe("next");
    expect(step(lf("estimate_sent", "sales"))).toBe("next");
    expect(step(lf("estimate_sent", "tech", { canRemind: false }))).toBe("next");
  });
  it("won → Schedule job (office) / Open job once scheduled; the salesman and the tech open the job; no job yet — Open client", () => {
    expect(step(lf("won", "dispatcher", { hasJob: true }))).toBe("schedule_job");
    expect(step(lf("won", "sales", { hasJob: true }))).toBe("open_job");
    expect(step(lf("won", "tech", { hasJob: true }))).toBe("open_job");
    expect(step(lf("won", "director", { hasJob: true, jobScheduled: true }))).toBe("open_job");
    for (const role of ROLES) expect(step(lf("won", role))).toBe("open_client");
  });
  it("lost / declined → no main button (SPEC); «Return to work» is in «⋯»", () => {
    for (const role of ROLES) {
      expect(step(lf("lost", role, { lostReason: true }))).toBeNull();
      expect(step(lf("declined", role, { lostReason: true }))).toBeNull();
    }
  });
  it("every real lead status × role has an answer", () => {
    for (const s of LEAD_STATUSES) for (const role of ROLES) expect(() => leadMain(lf(s, role))).not.toThrow();
  });
});

describe("card template: lead main button — the «moves» of 16.12 stand over the status (#4491 / #4498 / #4529 / #4530)", () => {
  const newLead = { status: "new" as const, customerId: "c1", receivedAt: "2026-12-19T10:00:00Z", lastInboundAt: undefined };
  it("a call we missed: Call back first (the call, then its outcome), even with a ready draft or the module's step (#4530)", () => {
    const f = lf("new", "director", { turn: { kind: "reply", minutes: 40, attempts: 1, status: "bad", missedIn: 1 }, draft: true, module: "make", lead: { ...newLead, lastInboundAt: "2026-12-19T11:00:00Z" } });
    expect(step(f)).toBe("call_back");
    expect(step({ ...f, role: "sales" })).toBe("call_back");
  });
  it("the visit day: his own step stands above a message — the one on the visit goes (On my way), the message is in the hint (crm review #4851)", () => {
    const reply = { kind: "reply" as const, minutes: 5, attempts: 0, status: "warn" as const };
    expect(step(lf("booked", "sales", { turn: reply, lead: { ...newLead, status: "booked", lastInboundAt: "2026-12-19T12:00:00Z" } as never, visitToday: onIt("scheduled") }))).toBe("on_my_way");
    // not the one on the visit — the message stays the step
    expect(step(lf("booked", "director", { turn: reply, visitToday: { step: "scheduled", onVisit: false } }))).toBe("reply");
  });
  it("the client wrote again after the first message: Reply, not the draft (#4498)", () => {
    expect(step(lf("new", "director", { draft: true, lead: { ...newLead, lastInboundAt: "2026-12-19T12:00:00Z" } }))).toBe("reply");
  });
  it("a new lead already measured (the module's step) or with a ready draft: the estimate is the step, not Reply (#4498, #4529)", () => {
    expect(step(lf("new", "director", { module: "make" }))).toBe("create_estimate");
    expect(step(lf("new", "director", { draft: true }))).toBe("send");
    // an empty draft ($0) is never Send
    expect(step(lf("new", "director", { draft: true, draftEmpty: true }))).toBe("book_visit");
  });
  it("a client we do not serve: Open client (not a lead to chase)", () => {
    expect(step(lf("replied", "director", { servable: false }))).toBe("open_client");
  });
  it("lost or wait: after the days of waiting for an answer; snoozed → Return now; a planned task — Tasks", () => {
    expect(step(lf("estimate_sent", "director", { turn: { kind: "wait", days: 9, action: "lostOrWait", status: "bad", about: "estimate" } }))).toBe("low_or_wait");
    expect(step(lf("replied", "director", { turn: { kind: "snoozed", until: NOW, status: "neutral" } }))).toBe("unsnooze");
    expect(step(lf("replied", "tech", { turn: { kind: "step", title: "Call back", status: "info" } }))).toBe("tasks");
  });
  it("a tech never gets the estimate step (his is the visit or the task)", () => {
    expect(step(lf("booked", "tech"))).toBe("tasks");
  });
});

describe("card template: estimate main button", () => {
  const can = { canSend: true, canCountersign: true };
  it("draft → Send, declined → Revise — only for who may send here", () => {
    expect(keyOf(estimateMain({ status: "draft", role: "tech", ...can }))).toBe("send");
    expect(keyOf(estimateMain({ status: "declined", role: "sales", ...can }))).toBe("revise");
    expect(estimateMain({ status: "draft", role: "tech", canSend: false, canCountersign: false })).toBeNull();
    expect(estimateMain({ status: "declined", role: "tech", canSend: false, canCountersign: false })).toBeNull();
  });
  it("sent → Remind for the office and for whoever may send (sales); a tech has no main button; sales without the right to send have none", () => {
    expect(estimateMain({ status: "sent", role: "director", firstName: "Tom", ...can })).toEqual({ key: "remind", name: "Tom" });
    expect(estimateMain({ status: "sent", role: "tech", ...can })).toBeNull();
    expect(estimateMain({ status: "sent", role: "sales", firstName: "Tom", ...can })).toEqual({ key: "remind", name: "Tom" });
    expect(estimateMain({ status: "sent", role: "sales", ...can, canSend: false })).toBeNull();
  });
  it("awaiting_countersign → Sign only with the right to sign for the company", () => {
    expect(keyOf(estimateMain({ status: "awaiting_countersign", role: "sales", ...can }))).toBe("sign");
    expect(estimateMain({ status: "awaiting_countersign", role: "director", canSend: true, canCountersign: false })).toBeNull();
  });
  it("approved: the deposit to collect (anyone), else Schedule job (office) / Open job", () => {
    for (const role of ROLES) expect(estimateMain({ status: "approved", role, depositCents: 24_800, ...can })).toEqual({ key: "collect", cents: 24_800 });
    expect(keyOf(estimateMain({ status: "approved", role: "director", depositCents: 24_800, depositPaid: true, ...can }))).toBe("schedule_job");
    expect(keyOf(estimateMain({ status: "approved", role: "director", ...can }))).toBe("schedule_job");
    expect(keyOf(estimateMain({ status: "approved", role: "tech", ...can }))).toBeNull();
    expect(keyOf(estimateMain({ status: "approved", role: "tech", jobScheduled: true, ...can }))).toBe("open_job");
  });
  it("every real estimate status has a main button for the director", () => {
    for (const s of ESTIMATE_STATUSES) expect(estimateMain({ status: s, role: "director", ...can })).not.toBeNull();
  });
});

describe("card template: job main button", () => {
  const none = { payableCents: 0, unbilled: false };
  it("unscheduled → Schedule for the office only", () => {
    for (const role of OFFICE) expect(keyOf(jobMain({ status: "unscheduled", role, ...none }))).toBe("schedule");
    expect(jobMain({ status: "unscheduled", role: "tech", ...none })).toBeNull();
    expect(jobMain({ status: "unscheduled", role: "sales", ...none })).toBeNull();
  });
  it("today's visit, for the one on it: On my way → Arrived → Start → Finish visit", () => {
    const at = (step: Parameters<typeof onIt>[0]) => keyOf(jobMain({ status: "scheduled", role: "tech", visitToday: onIt(step), ...none }));
    expect(at("scheduled")).toBe("on_my_way");
    expect(at("en_route")).toBe("arrived");
    expect(at("on_site")).toBe("start");
    expect(keyOf(jobMain({ status: "in_progress", role: "tech", visitToday: onIt("working"), ...none }))).toBe("finish_visit");
    expect(keyOf(jobMain({ status: "in_progress", role: "tech", visitToday: onIt("paid"), ...none }))).toBe("finish_visit");
  });
  it("after the signature: Collect $X when there is something to take, else Finish visit", () => {
    expect(jobMain({ status: "in_progress", role: "tech", visitToday: onIt("signed"), payableCents: 50_000, unbilled: false })).toEqual({ key: "collect", cents: 50_000 });
    expect(keyOf(jobMain({ status: "in_progress", role: "tech", visitToday: onIt("signed"), ...none }))).toBe("finish_visit");
  });
  it("the office off the visit: no «On my way»; Reschedule when late or missed", () => {
    const off = { step: "scheduled" as const, onVisit: false };
    expect(jobMain({ status: "scheduled", role: "director", visitToday: off, ...none })).toBeNull();
    expect(keyOf(jobMain({ status: "scheduled", role: "director", visitToday: { ...off, problem: "late" }, ...none }))).toBe("reschedule");
    expect(keyOf(jobMain({ status: "scheduled", role: "dispatcher", visitToday: { ...off, problem: "missed" }, ...none }))).toBe("reschedule");
    // the tech who is late still goes
    expect(keyOf(jobMain({ status: "scheduled", role: "tech", visitToday: { step: "scheduled", onVisit: true, problem: "late" }, ...none }))).toBe("on_my_way");
  });
  it("a scheduled job with no visit today has no main button", () => {
    for (const role of ROLES) expect(jobMain({ status: "scheduled", role, ...none })).toBeNull();
  });
  it("in progress with no visit of his today: Mark done for the office, nothing for a tech or sales", () => {
    for (const role of OFFICE) expect(keyOf(jobMain({ status: "in_progress", role, ...none }))).toBe("mark_done");
    expect(jobMain({ status: "in_progress", role: "tech", ...none })).toBeNull();
    expect(jobMain({ status: "in_progress", role: "sales", ...none })).toBeNull();
  });
  it("done: Collect $X (the tech too); else Create invoice while something is unbilled (office: deposit paid, rest not billed)", () => {
    expect(jobMain({ status: "done", role: "tech", payableCents: 50_000, unbilled: false })).toEqual({ key: "collect", cents: 50_000 });
    expect(keyOf(jobMain({ status: "done", role: "director", payableCents: 0, unbilled: true }))).toBe("create_invoice");
    expect(jobMain({ status: "done", role: "tech", payableCents: 0, unbilled: true })).toBeNull();
    expect(jobMain({ status: "done", role: "director", ...none })).toBeNull();
  });
  it("#5305: «Bill the balance» only after an invoice of the contract; before the first one — «Create invoice»", () => {
    const facts = { status: "done", role: "director", payableCents: 0, unbilled: true } as const;
    const word = (invoiced: boolean) => mainLabel((k) => ru[k as keyof typeof ru], jobMain({ ...facts, invoiced })!, String);
    expect(word(false)).toBe("Выставить счёт");
    expect(word(true)).toBe("Выставить остаток");
    const client = (invoiced: boolean) => mainLabel((k) => ru[k as keyof typeof ru], clientMain({ kind: "bill", estimate: {} as never, job: {} as never, toInvoiceCents: 5, invoiced, href: "/job/j1" })!, String);
    expect(client(false)).toBe("Выставить счёт");
    expect(client(true)).toBe("Выставить остаток");
  });
  it("every real job status × role has an answer", () => {
    for (const s of JOB_STATUSES) for (const role of ROLES) expect(() => jobMain({ status: s, role, ...none })).not.toThrow();
  });
});

describe("card template: invoice main button", () => {
  const base = { void: false, payableCents: 31_000, overdue: false, role: "director" as Role };
  it("payable → Collect $X for every role", () => {
    for (const role of ROLES) expect(invoiceMain({ ...base, role })).toEqual({ key: "collect", cents: 31_000 });
  });
  it("overdue → Remind <name> for the office with a reachable client; a tech and sales collect", () => {
    expect(invoiceMain({ ...base, overdue: true, firstName: "Ann" })).toEqual({ key: "remind", name: "Ann" });
    expect(keyOf(invoiceMain({ ...base, overdue: true, reachable: false }))).toBe("collect");
    expect(keyOf(invoiceMain({ ...base, overdue: true, role: "tech" }))).toBe("collect");
    expect(keyOf(invoiceMain({ ...base, overdue: true, role: "sales" }))).toBe("collect");
  });
  it("paid (or all on the way) and void → none", () => {
    expect(invoiceMain({ ...base, payableCents: 0 })).toBeNull();
    expect(invoiceMain({ ...base, void: true })).toBeNull();
  });
});

describe("card template: client main button — the ladder of the client card, one source", () => {
  const inv = { id: "i1", number: "INV-1" } as never;
  const est = { id: "e1", number: "EST-1" } as never;
  it("each step of the ladder is one template action", () => {
    expect(clientMain({ kind: "pay", invoice: inv, owesCents: 10_000, href: "/invoice/i1" })).toEqual({ key: "collect", cents: 10_000 });
    expect(keyOf(clientMain({ kind: "bill", estimate: est, job: {} as never, toInvoiceCents: 5, invoiced: true, href: "/job/j1" }))).toBe("create_invoice");
    expect(keyOf(clientMain({ kind: "send", estimate: est, href: "/estimate/e1" }))).toBe("send");
    expect(keyOf(clientMain({ kind: "estimate", href: "/estimate/new" }))).toBe("new_estimate");
    expect(keyOf(clientMain({ kind: "restore" }))).toBe("restore");
    expect(keyOf(clientMain({ kind: "trip", visitId: "v1", go: true }))).toBe("on_my_way");
    // tomorrow's visit, or one already on the way: not «On my way» again (a second press would set «on site» and send the SMS again)
    expect(keyOf(clientMain({ kind: "trip", visitId: "v1", go: false }))).toBe("arrived");
    expect(keyOf(clientMain({ kind: "remind", estimate: est }))).toBe("remind");
    expect(keyOf(clientMain({ kind: "tellTime", visit: {} as never, job: {} as never }))).toBe("tell_time");
  });
  it("no step (do not service, a tech without a visit, an archived client for a tech) — no main button", () => {
    expect(clientMain(null)).toBeNull();
  });
});

describe("card template: label", () => {
  it("the label with the name when it fits the measured button, else the plain one (no gluing here)", () => {
    const w = buttonNeed("Remind Maria", false);
    expect(pickMainLabel("Remind Maria", "Remind", w)).toBe("Remind Maria");
    expect(pickMainLabel("Remind Maria", "Remind", w - 1)).toBe("Remind");
    expect(pickMainLabel(undefined, "Remind", 500)).toBe("Remind");
    expect(pickMainLabel("Remind Maria", "Remind", 0)).toBe("Remind");
  });
});

describe("card template: hint above the bar (screens-1/2) — never the status line again", () => {
  it("lead: waiting minutes with the setting's decide window; warn, then bad; none once replied", () => {
    expect(cardHint({ kind: "lead", waitingMin: 4, decideMin: 15 })).toEqual({ key: "lead_waiting", minutes: 4, decideMin: 15, tone: "warn" });
    expect(cardHint({ kind: "lead", waitingMin: 15, decideMin: 15 })?.tone).toBe("bad");
    expect(cardHint({ kind: "lead", waitingMin: null, decideMin: 15 })).toBeNull();
  });
  it("estimate: N days no reply · valid until; waiting for the office's signature", () => {
    expect(cardHint({ kind: "estimate", noReplyDays: 3, validUntil: "2027-01-01" })).toEqual({ key: "estimate_no_reply", days: 3, validUntil: "2027-01-01", tone: "warn" });
    expect(cardHint({ kind: "estimate", waitOfficeSign: true })?.key).toBe("estimate_wait_office");
    expect(cardHint({ kind: "estimate" })).toBeNull();
  });
  it("invoice: due date · last reminder", () => {
    expect(cardHint({ kind: "invoice", dueAt: "2026-12-06", lastReminderDays: 5, overdue: true })).toEqual({ key: "invoice_due", dueAt: "2026-12-06", lastReminderDays: 5, tone: "bad" });
    expect(cardHint({ kind: "invoice" })).toBeNull();
  });
  it("job: leave by · drive minutes", () => {
    expect(cardHint({ kind: "job", leaveAt: "2026-12-19T21:25:00Z", driveMin: 24 })).toEqual({ key: "leave_by", at: "2026-12-19T21:25:00Z", driveMin: 24, tone: "info" });
    expect(cardHint({ kind: "job" })).toBeNull();
  });
  it("client: do not service, overdue invoices, else leave by", () => {
    expect(cardHint({ kind: "client", noService: true })?.key).toBe("client_no_service");
    expect(cardHint({ kind: "client", overdueInvoices: 1, overdueDays: 12 })).toEqual({ key: "client_overdue", invoices: 1, days: 12, tone: "bad" });
    expect(cardHint({ kind: "client", leaveAt: "x", driveMin: 10 })?.key).toBe("leave_by");
  });
});

describe("card template: money", () => {
  it("a tech collects payment but never sees profit or the client's totals", () => {
    expect(moneyView("tech", true)).toEqual({ collect: true, profit: false, clientTotals: false });
  });
  it("profit only with seeCosts (sales without view_costs, the server says no)", () => {
    for (const r of ["director", "dispatcher", "sales"] as const) {
      expect(moneyView(r, true)).toEqual({ collect: true, profit: true, clientTotals: true });
      expect(moneyView(r, false).profit).toBe(false);
    }
  });
});

describe("card template: status menu", () => {
  it("the office sees every real status, nothing removed, the current one marked", () => {
    expect(statusMenu("lead", "new", { role: "director" }).map((i) => i.status)).toEqual([...LEAD_STATUSES]);
    expect(statusMenu("estimate", "sent", { role: "director" }).map((i) => i.status)).toEqual([...ESTIMATE_STATUSES]);
    expect(statusMenu("job", "scheduled", { role: "dispatcher" }).map((i) => i.status)).toEqual([...JOB_STATUSES]);
    expect(statusMenu("client", "active", { role: "director" }).map((i) => i.status)).toEqual([...CUSTOMER_STATUSES]);
    expect(statusMenu("lead", "booked", { role: "director" }).filter((i) => i.current).map((i) => i.status)).toEqual(["booked"]);
  });
  it("Lost, Declined and Do not service ask a reason", () => {
    expect(statusMenu("lead", "new", { role: "director" }).filter((i) => i.needsReason).map((i) => i.status)).toEqual(["lost", "declined"]);
    expect(statusMenu("estimate", "sent", { role: "director" }).filter((i) => i.needsReason).map((i) => i.status)).toEqual(["declined"]);
    expect(statusMenu("client", "active", { role: "director" }).filter((i) => i.needsReason).map((i) => i.status)).toEqual(["do_not_service"]);
  });
  it("a role that can never set it does not see it: the job's and the client's status are the office's", () => {
    expect(statusMenu("job", "in_progress", { role: "tech" }).map((i) => i.status)).toEqual(["in_progress"]);
    expect(statusMenu("job", "in_progress", { role: "sales" }).map((i) => i.status)).toEqual(["in_progress"]);
    expect(statusMenu("client", "active", { role: "tech" }).map((i) => i.status)).toEqual(["active"]);
    expect(hasStatusMenu("job", "in_progress", "tech")).toBe(false);
    expect(hasStatusMenu("job", "in_progress", "director")).toBe(true);
    expect(hasStatusMenu("lead", "new", "tech")).toBe(true);
  });
  it("not now — stays with the reason and the fix: a client with a balance cannot go to the archive", () => {
    const owes = statusMenu("client", "active", { role: "director", debtCents: 100 }).find((i) => i.status === "archived");
    expect(owes?.blocked).toEqual({ why: "client_owes", cents: 100, fix: "collect" });
    expect(statusMenu("client", "active", { role: "director", debtCents: 0 }).find((i) => i.status === "archived")?.blocked).toBeUndefined();
  });
  it("a status that is an event opens its action (booked → book, sent → send, scheduled → schedule)", () => {
    const lead = statusMenu("lead", "new", { role: "director" });
    expect(lead.find((i) => i.status === "booked")?.via).toBe("book");
    expect(lead.find((i) => i.status === "estimate_sent")?.via).toBe("send");
    expect(statusMenu("estimate", "draft", { role: "director" }).find((i) => i.status === "sent")?.via).toBe("send");
    expect(statusMenu("job", "unscheduled", { role: "director" }).find((i) => i.status === "scheduled")?.via).toBe("schedule");
    expect(statusMenu("lead", "booked", { role: "director" }).find((i) => i.status === "booked")?.via).toBeUndefined();
  });
  it("the invoice has no status menu (its badge has no «⌄»)", () => {
    expect(hasStatusMenu("invoice", "sent", "director")).toBe(false);
  });
  it("«Вернуть» stays the DS toast time", () => {
    expect(UNDO_MS).toBe(motion.toastUndoMs);
  });
});

describe("card template: Route", () => {
  it("none → Add address; one → go; several → ask which (duplicates once)", () => {
    expect(routeAction([])).toEqual({ kind: "add_address" });
    expect(routeAction(["", "p1"])).toEqual({ kind: "go", addressId: "p1" });
    expect(routeAction(["p1", "p2", "p1"])).toEqual({ kind: "pick", addressIds: ["p1", "p2"] });
  });
});
