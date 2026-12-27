/** The lead's words in the DS §12.11 list and object (features/lead/leadRows.ts, #2350 волна 3 Э7). */
import { describe, expect, it } from "vitest";
import type { Lead } from "../src/data/types";
import type { LeadTurn } from "../src/features/leads";
import { fmtWait, leadRowLine, leadStepOf, leadWaitLabel, leadWaitPlace, leadWhat } from "../src/features/lead/leadRows";

const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}(${Object.values(p).join(",")})` : k);
const day = (iso: string) => iso.slice(0, 10);
const lead = (x: Partial<Lead> = {}): Lead => ({ id: "l1", name: "Kevin Brooks", phone: "8185550100", city: "Encino", sourceId: "s1", receivedAt: "2026-11-20T08:00:00Z", message: "", status: "new", ...x }) as Lead;

describe("fmtWait", () => {
  it("minutes, hours and days", () => {
    expect(fmtWait(4, t)).toBe("time.min(4)");
    expect(fmtWait(65, t)).toBe("time.h(1)");
    expect(fmtWait(1217, t)).toBe("time.h(20)");
    expect(fmtWait(3000, t)).toBe("time.days(2)");
  });
});

describe("the row of the list", () => {
  it("the client waits: the pill says how long, the line only «что · город»", () => {
    const turn: LeadTurn = { kind: "reply", minutes: 4, attempts: 0, status: "info" };
    expect(leadWaitLabel(turn, t)).toBe("time.min(4)");
    expect(leadRowLine(lead({ service: "Water heater" }), turn, { t, day })).toBe("Water heater · Encino");
  });
  it("no wait pill when it is not our reply", () => {
    expect(leadWaitLabel({ kind: "wait", days: 3, action: "none", status: "neutral", about: "estimate" }, t)).toBeNull();
  });
  it("in work: where it stands first", () => {
    const turn: LeadTurn = { kind: "noStep", status: "warn" };
    expect(leadRowLine(lead({ status: "replied", service: "Interior painting", city: "Arcadia" }), turn, { t, day })).toBe("st.replied · Interior painting · Arcadia");
  });
  it("closed: the reason, not the status word", () => {
    const turn: LeadTurn = { kind: "done", status: "neutral" };
    expect(leadRowLine(lead({ status: "lost", lostReason: "price_too_high", service: "Deck" }), turn, { t, day })).toBe("lead.reason.price_too_high · Deck · Encino");
  });
  it("no service: the first words of the message, cut; nothing at all — the source", () => {
    expect(leadWhat({ message: "Need shelves, a door and a light fixed in the garage please" })).toMatch(/…$/);
    expect(leadRowLine(lead({ city: "" }), { kind: "reply", minutes: 1, attempts: 0, status: "info" }, { t, day, source: "Yelp" })).toBe("Yelp");
  });
});

describe("the one main step (object-cards «Порядок главной»)", () => {
  const o = { servable: true, tech: false };
  it("reply first, even with a client that is not served", () => {
    expect(leadStepOf(lead({ customerId: "c1" }), { kind: "reply", minutes: 2, attempts: 0, status: "info" }, { ...o, servable: false })).toBe("reply");
  });
  it("a client we do not serve → open the client", () => {
    expect(leadStepOf(lead({ status: "replied", customerId: "c1" }), { kind: "noStep", status: "warn" }, { ...o, servable: false })).toBe("client");
  });
  it("no step → «Что дальше?»; waiting → remind, then «Потерян или подождать?»", () => {
    expect(leadStepOf(lead({ status: "replied" }), { kind: "noStep", status: "warn" }, o)).toBe("next");
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 3, action: "remind", status: "warn", about: "estimate" }, o)).toBe("remind");
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 20, action: "lostOrWait", status: "warn", about: "estimate" }, o)).toBe("lowOrWait");
  });
  it("#2760: waiting after only our message (no estimate) → «Что дальше?», never «Напомнить про смету»", () => {
    for (const action of ["none", "remind"] as const)
      expect(leadStepOf(lead({ status: "replied" }), { kind: "wait", days: 0, action, status: "neutral", about: "message" }, o)).toBe("next");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "wait", days: 20, action: "lostOrWait", status: "warn", about: "message" }, o)).toBe("lowOrWait");
  });
  it("booked: the office makes the estimate, the tech goes to the tasks", () => {
    const turn: LeadTurn = { kind: "step", status: "warn" };
    expect(leadStepOf(lead({ status: "booked" }), turn, o)).toBe("estimate");
    expect(leadStepOf(lead({ status: "booked" }), turn, { ...o, tech: true })).toBe("tasks");
  });
  it("snoozed → back now; closed → back to work; won → the client", () => {
    expect(leadStepOf(lead({ status: "replied" }), { kind: "snoozed", until: "2026-12-01", status: "neutral" }, o)).toBe("unsnooze");
    expect(leadStepOf(lead({ status: "lost" }), { kind: "done", status: "neutral" }, o)).toBe("reopen");
    expect(leadStepOf(lead({ status: "won", customerId: "c1" }), { kind: "done", status: "ok" }, o)).toBe("client");
    expect(leadStepOf(lead({ status: "won" }), { kind: "done", status: "ok" }, o)).toBeNull();
  });
});

describe("the wait in the row (design/gorix-ds/GORIX-DS.md §12.11 №16, audit 2.3)", () => {
  it("in time — the first word of the line; late — the pill; not our reply — nowhere", () => {
    expect(leadWaitPlace({ kind: "reply", minutes: 4, attempts: 0, status: "info" })).toBe("line");
    expect(leadWaitPlace({ kind: "reply", minutes: 22, attempts: 0, status: "bad" })).toBe("pill");
    expect(leadWaitPlace({ kind: "wait", days: 3, action: "none", status: "neutral", about: "estimate" })).toBeNull();
  });
});

describe("#4473: the estimate's own steps in «Сейчас» (module «Сделать / Обновить смету», then «Отправить смету»)", () => {
  const o = { servable: true, tech: false };
  const visit: LeadTurn = { kind: "step", status: "warn" };
  it("С1: with the module's step — it, before «Составить смету», «Что дальше?» and the wait; make and update alike", () => {
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...o, module: "make" })).toBe("module");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "noStep", status: "warn" }, { ...o, module: "make" })).toBe("module");
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 3, action: "remind", status: "warn", about: "estimate" }, { ...o, module: "update" })).toBe("module");
    // the module's step comes before the draft: the draft is behind its drawing
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...o, module: "update", draft: true })).toBe("module");
  });
  it("С2: no module step (none, or the module off) — the lead's draft → «Отправить смету»; no draft — the old steps", () => {
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...o, draft: true })).toBe("send");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "noStep", status: "warn" }, { ...o, draft: true })).toBe("send");
    // waiting on a sent estimate: a forgotten second draft does not hide «Напомнить»; «Потерян или подождать?» is never hidden
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 3, action: "remind", status: "warn", about: "estimate" }, { ...o, draft: true })).toBe("remind");
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 20, action: "lostOrWait", status: "warn", about: "estimate" }, { ...o, draft: true, module: "update" })).toBe("lowOrWait");
    // #5509: …but a draft of another measurement than the one sent is a house that waits for its estimate
    for (const action of ["none", "remind"] as const)
      expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 3, action, status: "warn", about: "estimate" }, { ...o, draft: true, draftOther: true })).toBe("send");
    expect(leadStepOf(lead({ status: "estimate_sent" }), { kind: "wait", days: 20, action: "lostOrWait", status: "warn", about: "estimate" }, { ...o, draft: true, draftOther: true })).toBe("lowOrWait");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "wait", days: 1, action: "none", status: "neutral", about: "message" }, { ...o, draft: true })).toBe("send");
    expect(leadStepOf(lead({ status: "booked" }), visit, o)).toBe("estimate");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "noStep", status: "warn" }, o)).toBe("next");
  });
  it("С3: more urgent first — the client's message, a client we do not serve, a planned task, snoozed, closed", () => {
    const x = { ...o, module: "make" as const, draft: true };
    expect(leadStepOf(lead({ status: "booked" }), { kind: "reply", minutes: 2, attempts: 0, status: "info" }, x)).toBe("reply");
    expect(leadStepOf(lead({ status: "booked", customerId: "c1" }), visit, { ...x, servable: false })).toBe("client");
    // booked with a task: the estimate stays the step (as before) — its own one, not a second new estimate
    expect(leadStepOf(lead({ status: "booked" }), { kind: "step", title: "Call back", status: "info" }, x)).toBe("module");
    expect(leadStepOf(lead({ status: "booked" }), { kind: "step", title: "Call back", status: "info" }, { ...o, draft: true })).toBe("send");
    expect(leadStepOf(lead({ status: "booked" }), { kind: "step", title: "Call back", status: "info" }, o)).toBe("estimate");
    // #4493: an OVERDUE task the office planned is more urgent than the estimate — it is the step; a past visit (no title) is not a task
    const late: LeadTurn = { kind: "step", title: "Call back", dueAt: "2026-11-19T17:00:00Z", status: "bad" };
    expect(leadStepOf(lead({ status: "booked" }), late, x)).toBe("tasks");
    expect(leadStepOf(lead({ status: "booked" }), late, o)).toBe("tasks");
    expect(leadStepOf(lead({ status: "booked" }), { kind: "step", dueAt: "2026-11-19T17:00:00Z", status: "bad" }, o)).toBe("estimate");
    // #4493 (manager 16.12): booked + an empty draft ($0) is never «Отправить смету» — the module's step if there is one, else «Что дальше?»
    const empty = { ...o, draft: true, draftEmpty: true };
    const task: LeadTurn = { kind: "step", title: "Call back", status: "info" };
    expect(leadStepOf(lead({ status: "booked" }), visit, empty)).toBe("next");
    expect(leadStepOf(lead({ status: "booked" }), task, empty)).toBe("next");
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...empty, module: "update" })).toBe("module");
    expect(leadStepOf(lead({ status: "booked" }), task, { ...empty, module: "update" })).toBe("module");
    expect(leadStepOf(lead({ status: "booked" }), late, empty)).toBe("tasks");
    expect(leadStepOf(lead({ status: "booked" }), task, { ...empty, tech: true })).toBe("tasks");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "step", title: "Call back", status: "info" }, x)).toBe("tasks");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "snoozed", until: "2026-12-01", status: "neutral" }, x)).toBe("unsnooze");
    expect(leadStepOf(lead({ status: "lost" }), { kind: "done", status: "neutral" }, x)).toBe("reopen");
  });
});

describe("#4473: the whole order, one step taken away at a time", () => {
  const o = { servable: true, tech: false };
  it("reply → client (not served) → task → module → send → the old steps", () => {
    const all = { ...o, module: "make" as const, draft: true };
    const reply: LeadTurn = { kind: "reply", minutes: 2, attempts: 0, status: "info" };
    const task: LeadTurn = { kind: "step", title: "Call back", status: "info" };
    const none: LeadTurn = { kind: "noStep", status: "warn" };
    expect(leadStepOf(lead({ status: "replied", customerId: "c1" }), reply, { ...all, servable: false })).toBe("reply");
    expect(leadStepOf(lead({ status: "replied", customerId: "c1" }), none, { ...all, servable: false })).toBe("client");
    expect(leadStepOf(lead({ status: "replied" }), task, all)).toBe("tasks");
    expect(leadStepOf(lead({ status: "replied" }), none, all)).toBe("module");
    expect(leadStepOf(lead({ status: "replied" }), none, { ...o, draft: true })).toBe("send");
    expect(leadStepOf(lead({ status: "replied" }), none, o)).toBe("next");
  });
  it("a tech without the right: the card passes neither step (mayMakeEstimate / canSeeClientLink) — his own as before", () => {
    const visit: LeadTurn = { kind: "step", status: "warn" };
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...o, tech: true })).toBe("tasks");
    expect(leadStepOf(lead({ status: "replied" }), { kind: "noStep", status: "warn" }, { ...o, tech: true })).toBe("next");
    // a tech who may make the estimate here gets the module's step («Сделать смету» after his measurement)
    expect(leadStepOf(lead({ status: "booked" }), visit, { ...o, tech: true, module: "make" })).toBe("module");
  });
});

describe("#4498: a new lead already measured — the estimate's step, not «Ответить» (founder 16.12)", () => {
  const o = { servable: true, tech: false };
  const reply: LeadTurn = { kind: "reply", minutes: 4, attempts: 0, status: "info" };
  const first = { receivedAt: "2026-11-20T08:00:00Z", lastInboundAt: "2026-11-20T08:00:00Z" };
  it("new, measured or with a draft, the client wrote nothing more — the module's step, else «Отправить смету»", () => {
    expect(leadStepOf(lead(), reply, { ...o, module: "make" })).toBe("module");
    expect(leadStepOf(lead(first), reply, { ...o, module: "update", draft: true })).toBe("module");
    expect(leadStepOf(lead(first), reply, { ...o, draft: true })).toBe("send");
  });
  it("«Ответить» stays first: the client wrote again, the lead is past «new», nothing made", () => {
    expect(leadStepOf(lead({ lastInboundAt: "2026-11-20T09:30:00Z" }), reply, { ...o, module: "make", draft: true })).toBe("reply");
    expect(leadStepOf(lead({ status: "replied", lastInboundAt: "2026-11-21T09:00:00Z" }), reply, { ...o, module: "update", draft: true })).toBe("reply");
    expect(leadStepOf(lead({ status: "booked" }), reply, { ...o, draft: true })).toBe("reply");
    expect(leadStepOf(lead(first), reply, o)).toBe("reply");
  });
  it("an empty draft ($0 / no lines) never leads to «Отправить смету» first: the module's step, else «Ответить» (manager 16.12)", () => {
    expect(leadStepOf(lead(), reply, { ...o, draft: true, draftEmpty: true })).toBe("reply");
    expect(leadStepOf(lead(), reply, { ...o, module: "update", draft: true, draftEmpty: true })).toBe("module");
  });
  it("a tech without the right: the card passes neither step — «Ответить» as before", () => {
    expect(leadStepOf(lead(), reply, { ...o, tech: true })).toBe("reply");
  });
});
