/**
 * unit:leadMissedCall — #4530: «Клиент звонил — не взяли» is an incoming event of the lead: «Ответить» first again with the
 * number of missed calls; our unanswered call does not take it away (director 17.12), a talk or a message does; a snoozed
 * lead comes back; a closed one only gets the line. The server does the same with last_inbound_at (db T740–T748).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/client", () => ({ supabase: { from: () => ({}), rpc: () => Promise.resolve({ data: null, error: null }) } }));
import { makeSeed } from "../src/data/seed";
import type { Activity, DB, Lead } from "../src/data/types";
import { leadTurn } from "../src/features/leads";
import { leadTouchNext, leadTouchOp, callOp } from "../src/features/comms/contactEvents";
import { callCols } from "../src/cloud/ops";

const NOW = Date.parse("2026-11-04T18:00:00Z");
const iso = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const base: Lead = { id: "L", name: "Test Lead", phone: "(818) 555-0000", city: "LA", sourceId: "src-thumbtack", receivedAt: iso(600), message: "", status: "replied", firstResponseAt: iso(590), lastOutboundAt: iso(300) };
const talk: Activity = { id: "t", subjectType: "lead", subjectId: "L", kind: "call", at: iso(300), actorId: "u", direction: "out", meta: { outcome: "answered" } };
function dbWith(l: Partial<Lead> = {}, acts: Activity[] = [talk]): DB {
  return { ...makeSeed(), leads: [{ ...base, ...l }], tasks: [], estimates: [], activities: acts, visits: [] };
}
const lead = (d: DB) => d.leads.find((x) => x.id === "L")!;
const missed = (minAgo: number, id = `in${minAgo}`) => ({ activityId: `a-${id}`, statusId: `s-${id}`, at: iso(minAgo) });
const mark = (d: DB, minAgo: number) => leadTouchNext(d, "L", { kind: "call", call: { outcome: "no_answer", direction: "in" } }, missed(minAgo));
const ourCall = (d: DB, minAgo: number, outcome: "answered" | "no_answer") => leadTouchNext(d, "L", { kind: "call", call: { outcome } }, missed(minAgo, `out${minAgo}`));

describe("the mark on the phone", () => {
  it("an incoming event: lastInboundAt moves, no status, no attempts, no first reply", () => {
    const d = mark(dbWith({ status: "new", firstResponseAt: undefined, lastOutboundAt: undefined }, []), 5);
    expect(lead(d)).toMatchObject({ status: "new", lastInboundAt: iso(5) });
    expect(lead(d).firstResponseAt).toBeUndefined();
    expect(lead(d).callAttempts ?? 0).toBe(0);
    expect(d.activities).toEqual([{ id: "a-in5", subjectType: "lead", subjectId: "L", kind: "call", at: iso(5), actorId: d.me, direction: "in", meta: { outcome: "no_answer" } }]);
  });
  it("an older mark does not move lastInboundAt back", () => {
    expect(lead(mark(mark(dbWith(), 5), 50)).lastInboundAt).toBe(iso(5));
  });
  it("the queue sends it «in» (lead.touch, activity.call) and the server's row says so", () => {
    const d = dbWith();
    const op = leadTouchOp(d, "L", { kind: "call", call: { outcome: "no_answer", direction: "in" } }, missed(5));
    expect(op).toMatchObject({ k: "lead.touch", kind: "call", outcome: "no_answer", direction: "in" });
    expect(callCols(op as never)).toMatchObject({ direction: "in", meta: { outcome: "no_answer" } });
    expect(callCols({ at: iso(1), outcome: "answered" })).toMatchObject({ direction: "out" });
    expect(callOp(d, { subjectType: "customer", subjectId: "c1", outcome: "no_answer", direction: "in" }, missed(3))).toMatchObject({ k: "activity.call", direction: "in" });
  });
});

describe("whose turn after a missed call", () => {
  it("«replied», nothing planned, then the client called: «Ответить» first, 1 missed", () => {
    const d = mark(dbWith(), 20);
    const t = leadTurn(d, lead(d), undefined, NOW);
    expect(t).toMatchObject({ kind: "reply", minutes: 20, missedIn: 1 });
  });
  it("two marks — 2; one before our last talk does not count", () => {
    const d = mark(mark(mark(dbWith(), 400), 30), 10);
    expect(leadTurn(d, lead(d), undefined, NOW)).toMatchObject({ kind: "reply", missedIn: 2 });
  });
  it("our unanswered call after it does not take «Ответить» away (director 17.12)", () => {
    const d = ourCall(mark(dbWith(), 20), 5, "no_answer");
    expect(leadTurn(d, lead(d), undefined, NOW)).toMatchObject({ kind: "reply", missedIn: 1 });
  });
  it("our call that went through does; so does a message", () => {
    const d = ourCall(mark(dbWith(), 20), 5, "answered");
    expect(leadTurn(d, lead(d), undefined, NOW).kind).not.toBe("reply");
    const m = leadTouchNext(mark(dbWith(), 20), "L", { kind: "sms" }, missed(5, "sms"));
    expect(leadTurn(m, lead(m), undefined, NOW).kind).not.toBe("reply");
  });
  it("a snoozed lead comes back with the client's call (director 17.12)", () => {
    const snoozed = dbWith({ snoozedUntil: new Date(NOW + 30 * 86_400_000).toISOString() });
    expect(leadTurn(snoozed, lead(snoozed), undefined, NOW).kind).toBe("snoozed");
    const d = mark(snoozed, 10);
    expect(leadTurn(d, lead(d), undefined, NOW)).toMatchObject({ kind: "reply", missedIn: 1 });
  });
  it("a closed lead only gets the line: no «Ответить»", () => {
    const d = mark(dbWith({ status: "lost", lostReason: "no_response" }), 10);
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("done");
    expect(d.activities[0]).toMatchObject({ kind: "call", direction: "in" });
  });
  it("a new lead (nobody answered yet): still «Ответить» from its receipt, with the missed calls", () => {
    const d = mark(dbWith({ status: "new", firstResponseAt: undefined, lastOutboundAt: undefined }, []), 10);
    expect(leadTurn(d, lead(d), undefined, NOW)).toMatchObject({ kind: "reply", minutes: 600, missedIn: 1 });
  });
  it("old data with no events: the fallback is lastOutboundAt, as before", () => {
    const d = dbWith({ lastInboundAt: iso(10), lastOutboundAt: iso(60) }, []);
    expect(leadTurn(d, lead(d), undefined, NOW).kind).toBe("reply");
    const d2 = dbWith({ lastInboundAt: iso(60), lastOutboundAt: iso(10) }, []);
    expect(leadTurn(d2, lead(d2), undefined, NOW).kind).not.toBe("reply");
  });
});

describe("the lists see a snoozed lead come back (review #4530 №1)", () => {
  it("snoozed — in «Отложенные»; after the client's missed call — in «Открытые», not in «Отложенные»", async () => {
    const { filterLeads } = await import("../src/features/leads");
    const until = new Date(NOW + 30 * 86_400_000).toISOString();
    const d0 = dbWith({ snoozedUntil: until });
    const ids = (d: DB, filter: "open" | "snoozed") => filterLeads(d, "director", { filter }, NOW).map((l) => l.id);
    expect(ids(d0, "open")).toEqual([]);
    expect(ids(d0, "snoozed")).toEqual(["L"]);
    const d = mark(d0, 10);
    expect(ids(d, "open")).toEqual(["L"]);
    expect(ids(d, "snoozed")).toEqual([]);
  });
});
