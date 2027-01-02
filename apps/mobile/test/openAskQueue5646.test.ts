/** #5646 (docs/specs/98): the queue around an opening — one card, «Позже» against the client coming back; the words and the dates. */
import { describe, expect, it } from "vitest";
import { makeSeed } from "../src/data/seed";
import type { Activity, DB, Lead, LeadOpen } from "../src/data/types";
import { attentionTier, buildAttention } from "../src/features/attention";
import { moveToTrash } from "../src/features/trash";
import { openWords, type OpenFormat } from "../src/features/comms/openWords";
import { leadTouchNext } from "../src/features/comms/contactEvents";

const NOW = Date.parse("2026-11-04T20:00:00Z");
const at = (m: number) => new Date(NOW - m * 60_000).toISOString();
const me = makeSeed().me;
const lead: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: at(95), message: "", status: "new" };
const open = (o: Partial<LeadOpen> = {}): LeadOpen => ({ id: "o1", leadId: "L", memberId: me, channel: "sms", openedAt: at(30), ...o });
const act = (a: Partial<Activity>): Activity => ({ id: "a1", subjectType: "lead", subjectId: "L", kind: "sms", at: at(10), actorId: me, direction: "out", ...a });
const db = (p: Partial<DB> = {}): DB => ({ ...makeSeed(), leads: [lead], estimates: [], activities: [], jobs: [], visits: [], tasks: [], notices: [], leadOpens: [open()], attentionSnoozes: [], ...p });

const ofLead = (d: DB) => buildAttention(d, "director", NOW).filter((x) => x.refId === "L");

describe("the queue around an opening", () => {
  it("С1: one card for the lead — the question, whatever else would stand there", () => {
    expect(ofLead(db()).map((x) => [x.id, x.kind, x.chip])).toEqual([["lead-L", "leadAsk", "inbox.waiting"]]);
    const answered: Lead = { ...lead, status: "replied", firstResponseAt: at(60), lastOutboundAt: at(60) };
    expect(ofLead(db({ leads: [answered], activities: [act({ at: at(60) })] })).map((x) => [x.kind, x.chip])).toEqual([["leadAsk", "c5646.chip"]]);
  });
  it("С7/С8: «Позже» hides it and the old question never returns; the client coming back cancels «Позже»", () => {
    const snoozed = { attentionSnoozes: [{ itemId: "lead-L", until: new Date(NOW + 86_400_000).toISOString(), at: at(20) }] };
    expect(ofLead(db(snoozed))).toEqual([]);
    const over = { attentionSnoozes: [{ itemId: "lead-L", until: at(1), at: at(20) }] };
    expect(ofLead(db(over)).map((x) => x.kind)).toEqual(["lead"]);
    const called = db({ ...snoozed, leads: [{ ...lead, status: "replied", lastInboundAt: at(5) }], activities: [act({ kind: "call", direction: "in", at: at(5) })] });
    expect(ofLead(called).map((x) => x.kind)).toEqual(["lead"]);
  });
  it("С11: a missed call after the opening — «Ответить» with the calls, not the question", () => {
    const d = db({ leads: [{ ...lead, lastInboundAt: at(5) }], activities: [act({ kind: "call", direction: "in", at: at(5) })] });
    expect(ofLead(d).map((x) => x.kind)).toEqual(["lead"]);
  });
});

describe("what the review found", () => {
  it("С1: the asking lead keeps the place and the count of one waiting for a reply", () => {
    const other: Lead = { ...lead, id: "M", name: "Other", receivedAt: at(5) };
    const [ask] = ofLead(db({ leads: [lead, other] }));
    expect(attentionTier(ask!)).toBe(1);
    expect(attentionTier({ ...ask!, chip: "c5646.chip" })).toBe(5);
  });
  it("С8: the client came back after «Позже», then another SMS was opened — the lead is not hidden", () => {
    const d = db({ leads: [{ ...lead, lastInboundAt: at(15) }], attentionSnoozes: [{ itemId: "lead-L", until: new Date(NOW + 86_400_000).toISOString(), at: at(20) }], leadOpens: [open({ openedAt: at(10) })] });
    expect(ofLead(d).map((x) => x.kind)).toEqual(["leadAsk"]);
  });
  it("§3: a reminder about an estimate — one card, not the estimate's beside it", () => {
    const seed = makeSeed();
    const est = { ...seed.estimates[0]!, id: "E", leadId: "L", status: "sent" as const, sentAt: at(60 * 24 * 10) };
    const d = db({ leads: [{ ...lead, status: "estimate_sent", firstResponseAt: at(60 * 24 * 10) }], estimates: [est], leadOpens: [open({ remind: true })] });
    const all = buildAttention(d, "director", NOW);
    expect(all.filter((x) => x.refId === "L" || x.refId === "E").map((x) => x.kind)).toEqual(["leadAsk"]);
  });
  it("С16: Alex confirms an opening older than Maria's — Maria's question goes too", () => {
    const opens = [open({ id: "o-alex", memberId: "alex", openedAt: at(30) }), open({ id: "o1", openedAt: at(25) })];
    const said = act({ id: "o-alex", actorId: "alex", at: at(30), meta: { confirmed_at: at(2) } });
    expect(ofLead(db({ leadOpens: opens, activities: [said] })).filter((x) => x.kind === "leadAsk")).toEqual([]);
  });
  it("С14: a colleague's opening is said with their name, never «Отправили?»", () => {
    const [card] = ofLead(db({ leadOpens: [open({ memberId: "other" })] }));
    expect(card!.label).toBe("c5646.peer.sms");
  });
  it("С17 (демо): a lead in «Корзина» keeps no openings", () => {
    expect(moveToTrash(db(), "lead", ["L"], at(1), "director").leadOpens).toEqual([]);
  });
});

describe("the words and the dates", () => {
  const f: OpenFormat = { t: (k, p) => `${k} ${Object.values(p ?? {}).join(" ")}`.trim(), time: () => "2:14 PM", day: () => "3 нояб.", today: (x) => x > at(600) };
  it("С20: a day later the line says the day", () => {
    expect(openWords(f, db(), open({ openedAt: at(2000) }), me, "Thumbtack").line).toContain("c5646.atDay 3 нояб. 2:14 PM");
    expect(openWords(f, db(), open(), me, "Thumbtack").line).toContain("c5646.at 2:14 PM");
  });
  it("С4: a confirmation with a past time never moves the lead's dates back", () => {
    const d = db({ leads: [{ ...lead, lastOutboundAt: at(5), lastActivityAt: at(5) }] });
    const next = leadTouchNext(d, "L", { kind: "sms" }, { activityId: "o1", statusId: "s1", at: at(30) });
    expect([next.leads[0]!.lastOutboundAt, next.leads[0]!.lastActivityAt, next.leads[0]!.firstResponseAt]).toEqual([at(5), at(5), at(30)]);
  });
});

describe("§7: a reminder whose window was only opened", () => {
  const seed = makeSeed();
  const inv = { ...seed.invoices[0]!, id: "I", sentAt: at(60), totalCents: 10000, paidCents: 0 };
  const base = (p: Partial<DB> = {}) => db({ leads: [], leadOpens: [], invoices: [inv], docOpens: [{ id: "d1", docType: "invoice", docId: "I", memberId: me, channel: "sms", openedAt: at(10) }], ...p });
  const of = (d: DB) => buildAttention(d, "director", NOW).filter((x) => x.refId === "I");
  it("С26: one card asks, also when the invoice is not overdue yet", () => {
    expect(of(base()).map((x) => [x.id, x.kind, x.label])).toEqual([["inv-I", "docAsk", "c5646.ask.sms"]]);
  });
  it("С28/С30: paid or answered elsewhere — gone; «Позже» hides it", () => {
    expect(of(base({ invoices: [{ ...inv, paidCents: 10000 }] })).filter((x) => x.kind === "docAsk")).toEqual([]);
    expect(of(base({ docOpens: [{ id: "d1", docType: "invoice", docId: "I", memberId: me, channel: "sms", openedAt: at(10), outcome: "sent" }] })).filter((x) => x.kind === "docAsk")).toEqual([]);
    expect(of(base({ attentionSnoozes: [{ itemId: "inv-I", until: new Date(NOW + 86_400_000).toISOString(), at: at(5) }] }))).toEqual([]);
  });
});
