/** #5646 (docs/specs/98): «открыл окно» — не «отправил». Whether «Отправили?» still hangs is worked out, never stored. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { Activity, DB, Lead, LeadOpen } from "../src/data/types";
import { colleagueOpen, pendingOpen, unconfirmedOpens } from "../src/features/comms/openAsk";

const T = (h: number, m = 0) => `2026-11-04T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;
const lead: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: T(8), message: "", status: "new" };
const open = (o: Partial<LeadOpen> = {}): LeadOpen => ({ id: "o1", leadId: "L", memberId: "me", channel: "sms", openedAt: T(10), ...o });
const act = (a: Partial<Activity>): Activity => ({ id: "a1", subjectType: "lead", subjectId: "L", kind: "sms", at: T(11), actorId: "me", direction: "out", ...a });
const db = (p: Partial<DB> = {}): DB => ({ ...makeSeed(), leads: [lead], estimates: [], activities: [], jobs: [], leadOpens: [open()], attentionSnoozes: [], ...p });
const ask = (p: Partial<DB> = {}, l: Lead = lead) => pendingOpen(db(p), l, "me")?.id;

describe("pendingOpen", () => {
  it("С1/С18/С20: hangs after an opening, also a day later", () => {
    expect(ask()).toBe("o1");
    expect(pendingOpen(db(), lead, "me")?.channel).toBe("sms");
  });
  it("С4/С19: the event with the opening's id answers it, whenever it was pressed", () => {
    expect(ask({ activities: [act({ id: "o1", at: T(10) })] })).toBeUndefined();
  });
  it("С16: our later event by anyone takes it away, a call with any outcome too; an earlier one does not", () => {
    expect(ask({ activities: [act({ actorId: "other", kind: "reply" })] })).toBeUndefined();
    expect(ask({ activities: [act({ kind: "call", meta: { outcome: "no_answer" } })] })).toBeUndefined();
    expect(ask({ activities: [act({ at: T(9) })] })).toBe("o1");
    expect(ask({ activities: [act({ kind: "edited" })] })).toBe("o1");
  });
  it("С11: the client came in after the opening — a call, a request, a message", () => {
    expect(ask({ activities: [act({ kind: "call", direction: "in" })] })).toBeUndefined();
    expect(ask({ activities: [act({ kind: "intake", direction: undefined })] })).toBeUndefined();
    expect(ask({}, { ...lead, lastInboundAt: T(10, 5) })).toBeUndefined();
  });
  it("С25: talked with the lead's client or its job, or the estimate went out", () => {
    const linked = { ...lead, customerId: "c1" };
    expect(ask({ activities: [act({ subjectType: "customer", subjectId: "c1", kind: "call" })] }, linked)).toBeUndefined();
    const job = { ...makeSeed().jobs[0]!, id: "j9", customerId: "c1" };
    expect(ask({ jobs: [job], activities: [act({ subjectType: "job", subjectId: "j9" })] }, linked)).toBeUndefined();
    const est = { ...makeSeed().estimates[0]!, leadId: "L", sentAt: T(12) };
    expect(ask({ estimates: [est] })).toBeUndefined();
    expect(ask({ estimates: [{ ...est, sentAt: T(9) }] })).toBe("o1");
  });
  it("С17: closed, won, archived — no question; reopened after the opening — it stays gone", () => {
    expect(ask({}, { ...lead, status: "lost" })).toBeUndefined();
    expect(ask({}, { ...lead, status: "won" })).toBeUndefined();
    expect(ask({}, { ...lead, archivedAt: T(11) })).toBeUndefined();
    expect(ask({ activities: [act({ kind: "status", direction: undefined, meta: { from: "lost", to: "replied" } })] })).toBeUndefined();
    expect(ask({ activities: [act({ kind: "status", direction: undefined, meta: { from: "new", to: "booked" } })] })).toBe("o1");
  });
  it("С17: handed to another person — gone; taken by the opener — stays", () => {
    expect(ask({ activities: [act({ kind: "assigned", direction: undefined, meta: { to: "other" } })] })).toBeUndefined();
    expect(ask({ activities: [act({ kind: "assigned", direction: undefined, meta: { to: "me" } })] })).toBe("o1");
  });
  it("С7: «Позже» after the opening — no question, also when the day has come; before it — nothing changes", () => {
    const later = (at: string) => ({ attentionSnoozes: [{ itemId: "lead-L", until: T(13), at }] });
    expect(ask(later(T(10, 30)))).toBeUndefined();
    expect(ask(later(T(9)))).toBe("o1");
  });
  it("С12/С15: one question — about my latest opening; a colleague has their own", () => {
    const two = [open(), open({ id: "o2", channel: "call", openedAt: T(10, 10) }), open({ id: "o3", memberId: "other", openedAt: T(10, 20) })];
    expect(ask({ leadOpens: two })).toBe("o2");
    expect(pendingOpen(db({ leadOpens: two }), lead, "other")?.id).toBe("o3");
    // my latest answered: the earlier one does not come back as a question
    expect(ask({ leadOpens: two, activities: [act({ id: "o2", kind: "call", at: T(10, 10) })] })).toBeUndefined();
  });
  it("С14: a colleague's opening shows when I have none of my own", () => {
    const d = db({ leadOpens: [open({ memberId: "other" })] });
    expect(pendingOpen(d, lead, "me")).toBeUndefined();
    expect(colleagueOpen(d, lead, "me")?.memberId).toBe("other");
    expect(colleagueOpen(db({ leadOpens: [open(), open({ id: "o3", memberId: "other" })] }), lead, "me")).toBeUndefined();
  });
});

describe("unconfirmedOpens («История», С12)", () => {
  it("every opening nothing of the same way followed", () => {
    const opens = [open(), open({ id: "o2", channel: "call", openedAt: T(10, 10) })];
    expect(unconfirmedOpens(db({ leadOpens: opens }), "L").map((x) => x.id)).toEqual(["o1", "o2"]);
    expect(unconfirmedOpens(db({ leadOpens: opens, activities: [act({ kind: "call" })] }), "L").map((x) => x.id)).toEqual(["o1"]);
    expect(unconfirmedOpens(db({ leadOpens: opens, activities: [act({ id: "o1", at: T(10) })] }), "L").map((x) => x.id)).toEqual(["o2"]);
  });
});
