import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { lateMinutes, onVisit, plainScheduled, startStepOf, visitEdge, visitMissed, visitProblem, visitStatus } from "../src/features/visitStatus";
import type { Visit } from "../src/data/types";

/**
 * #2799 (founder #2768 В5 (б), spec 68 С3). Was: one minute after the window «Пропущен» (prototype audit 12 §2.3), the main button
 * still «В пути». Now: the whole company day of the window — «Опаздывает» (lateKind, threshold lateAfterMin); «Не состоялся» (bad)
 * only from the company's next day. Days are the company's (its time zone, П4a), not the phone's.
 */
const members = [{ id: "m1" }];
const LA = "America/Los_Angeles";
const START = Date.parse("2026-11-20T16:30:00Z"); // 8:30 AM in Los Angeles
const visit = (patch: Partial<Visit> = {}): Visit =>
  ({ id: "v1", jobId: "j1", kind: "work", techId: "m1", assigneeIds: ["m1"], start: new Date(START).toISOString(), durationMin: 240, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0, ...patch }) as Visit;
const at = (min: number) => START + min * 60_000;
// 11:59 PM and 12:00 AM of the company's day (8:30 AM + 15 h 29 min / + 15 h 30 min)
const LAST_MINUTE = at(15 * 60 + 29);
const MIDNIGHT = at(15 * 60 + 30);

describe("unit:visitMissed — #2799 «Опаздывает» the day of the window, «Не состоялся» from the next day", () => {
  it("С3: 8:30 not started, 9:10 the same day — «Опаздывает», 40 min, not «Не состоялся»", () => {
    expect(visitStatus(visit(), members, at(40), 15, undefined, LA).label).toBe("late.notLeft");
    expect(lateMinutes(visit(), at(40))).toBe(40);
    expect(visitProblem(visit(), members, at(40), 15, LA)).toBe("late");
  });
  it("the window is over, still the same day (6:40 PM, 11:59 PM): «Опаздывает», not «Пропущен» (was the bug)", () => {
    for (const now of [at(4 * 60), at(10 * 60 + 10), LAST_MINUTE]) {
      expect(visitMissed(visit(), members, now, LA)).toBe(false);
      expect(visitStatus(visit(), members, now, 15, undefined, LA)).toEqual({ status: "warn", label: "late.notLeft" });
    }
  });
  it("from the company's midnight — «Не состоялся», the bad tone", () => {
    expect(visitMissed(visit(), members, MIDNIGHT, LA)).toBe(true);
    expect(visitStatus(visit(), members, MIDNIGHT, 15, undefined, LA)).toEqual({ status: "bad", label: "st.missed" });
    expect(visitProblem(visit(), members, at(3 * 24 * 60), 15, LA)).toBe("missed");
  });
  it("the company's day, not UTC: at 4:00 PM in LA it is already the next day in UTC — still «Опаздывает»", () => {
    const fourPm = at(7 * 60 + 30); // 00:00 UTC of Nov 21
    expect(new Date(fourPm).toISOString()).toBe("2026-11-21T00:00:00.000Z");
    expect(visitMissed(visit(), members, fourPm, LA)).toBe(false);
    // the same moment in New York is 7:00 PM of the 20th; New York's midnight comes 3 hours before LA's
    expect(visitMissed(visit(), members, at(12 * 60 + 30), "America/New_York")).toBe(true);
    expect(visitMissed(visit(), members, at(12 * 60 + 30), LA)).toBe(false);
    // visitStatus takes the company's zone through to the rule
    expect(visitStatus(visit(), members, at(12 * 60 + 30), 15, undefined, "America/New_York").label).toBe("st.missed");
    expect(visitStatus(visit(), members, at(12 * 60 + 30), 15, undefined, LA).label).toBe("late.notLeft");
  });
  it("the last day of the month: a visit of Nov 30 is «Не состоялся» on Dec 1 (12:00 AM LA), «Опаздывает» at 11:59 PM", () => {
    const v = visit({ start: "2026-11-30T17:00:00.000Z", durationMin: 120 }); // 9:00–11:00 AM Nov 30, LA
    expect(visitMissed(v, members, Date.parse("2026-12-01T07:59:00Z"), LA)).toBe(false);
    expect(visitMissed(v, members, Date.parse("2026-12-01T08:00:00Z"), LA)).toBe(true);
  });
  it("a window that runs past midnight (11:00 PM–1:00 AM) belongs to the day it ends: late at 1:30 AM, not missed", () => {
    const v = visit({ start: "2026-11-21T07:00:00.000Z", durationMin: 120 }); // 11:00 PM Nov 20 LA → 1:00 AM Nov 21
    expect(visitMissed(v, members, Date.parse("2026-11-21T09:30:00Z"), LA)).toBe(false);
    expect(visitMissed(v, members, Date.parse("2026-11-22T08:00:00Z"), LA)).toBe(true);
  });
  it("a window ending exactly at 12:00 AM belongs to the day before: «Не состоялся» from that midnight", () => {
    const v = visit({ start: "2026-11-21T06:00:00.000Z", durationMin: 120 }); // 10:00 PM–12:00 AM, Nov 20 LA
    expect(visitMissed(v, members, Date.parse("2026-11-21T07:59:00Z"), LA)).toBe(false);
    expect(visitMissed(v, members, Date.parse("2026-11-21T08:00:00Z"), LA)).toBe(true);
  });
  it("started (on the way, on site, a ticked item), closed, all day or nobody on it: never «Не состоялся»", () => {
    const next = MIDNIGHT + 60_000;
    expect(visitMissed(visit({ step: "en_route" }), members, next, LA)).toBe(false);
    expect(visitMissed(visit({ step: "on_site" }), members, next, LA)).toBe(false);
    expect(visitMissed(visit({ checklist: [{ id: "c", label: "x", done: true }] as Visit["checklist"] }), members, next, LA)).toBe(false);
    expect(visitMissed(visit({ closed: true } as Partial<Visit>), members, next, LA)).toBe(false);
    expect(visitMissed(visit({ allDay: true } as Partial<Visit>), members, next, LA)).toBe(false);
    expect(visitStatus(visit({ techId: undefined, assigneeIds: [] }), members, next).label).toBe("st.unassigned");
  });
  it("on the way past the window stays «Опаздывает · в пути» (the tech is coming)", () => {
    expect(visitStatus(visit({ step: "en_route" }), members, at(5 * 60), 15, undefined, LA).label).toBe("late.enRoute");
    expect(visitProblem(visit({ step: "en_route" }), members, MIDNIGHT + 60_000, 15, LA)).toBe("late");
  });
  it("before the threshold nothing is wrong; minutes never go below 0", () => {
    expect(visitProblem(visit(), members, at(10), 15, LA)).toBeNull();
    expect(lateMinutes(visit(), at(-30))).toBe(0);
  });
});

describe("unit:visitMain — #2799 the main step of a visit nobody started (matrix, spec 68 С3)", () => {
  const tech = { office: false, onVisit: true };
  const office = { office: true, onVisit: false };
  const officeOnIt = { office: true, onVisit: true };
  it("on time: everyone — «В пути»", () => {
    for (const who of [tech, office, officeOnIt]) expect(startStepOf(null, who)).toBe("en_route");
  });
  it("«Опаздывает»: the tech — «В пути»; the office — «Перенести»; the office on the visit itself still goes", () => {
    expect(startStepOf("late", tech)).toBe("en_route");
    expect(startStepOf("late", office)).toBe("reschedule");
    expect(startStepOf("late", officeOnIt)).toBe("en_route");
  });
  it("«Не состоялся»: the office — «Перенести» (its own visit too); a tech has no right to reschedule and may still go", () => {
    expect(startStepOf("missed", office)).toBe("reschedule");
    expect(startStepOf("missed", officeOnIt)).toBe("reschedule");
    expect(startStepOf("missed", tech)).toBe("en_route");
  });
  it("onVisit: the person is one of the visit's people", () => {
    expect(onVisit(visit(), "m1")).toBe(true);
    expect(onVisit(visit(), "m2")).toBe(false);
    expect(onVisit(visit(), null)).toBe(false);
  });
});

describe("unit:visitStatus «Запланирован» (#4639)", () => {
  it("is `info`, not the grey «нет / отменён», and the day's lists still draw no pill for it", () => {
    const st = visitStatus(visit(), members, at(-60), 15, undefined, LA);
    expect(st).toEqual({ status: "info", label: "st.scheduled" });
    expect(plainScheduled(st)).toBe(true);
    expect(plainScheduled(visitStatus(visit({ step: "en_route" }), members, at(-60), 15, undefined, LA))).toBe(false);
  });
  it("the board's card: no coloured edge while the visit only waits for its hour; it comes with the work and with trouble", () => {
    const edge = (patch: Parameters<typeof visit>[0], min: number) => visitEdge(visitStatus(visit(patch), members, at(min), 15, undefined, LA));
    expect(edge({}, -60)).toBe("neutral");
    expect(edge({ step: "en_route" }, -60)).toBe("info");
    expect(edge({}, 40)).toBe("warn");
  });
});
