import { describe, expect, it } from "vitest";
import type { Visit } from "../src/data/types";
import { visitTodayOf } from "../src/features/card/barStep";
import { jobMain } from "../src/features/card/mainAction";

// #4810: the card's main button comes from mainAction.ts — the facts are built from the visits (today's, mine, its step)
const TZ = "America/Los_Angeles";
const NOW = new Date("2026-12-19T20:00:00Z").getTime(); // 12:00 in LA
const members = [{ id: "m1", pending: false }, { id: "m2", pending: false }];
const visit = (over: Partial<Visit>): Visit => ({ id: "v", jobId: "j", techId: "m1", assigneeIds: ["m1"], start: "2026-12-19T22:00:00Z", durationMin: 60, step: "scheduled", scope: [], checklist: [], photos: [], amountDueCents: 0, ...over }) as Visit;
const at = (visits: Visit[], me: string | null = "m1") => visitTodayOf(visits, { me, members, now: NOW, tz: TZ, lateAfterMin: 30 });

describe("unit:visitTodayOf — today's open visit as the card sees it", () => {
  it("a visit tomorrow is not a step of the card", () => {
    expect(at([visit({ start: "2026-12-20T22:00:00Z" })])).toBeUndefined();
  });
  it("today, mine, not started → step scheduled, on it", () => {
    expect(at([visit({})])).toMatchObject({ step: "scheduled", onVisit: true });
  });
  it("another's visit today: not on it", () => {
    expect(at([visit({ techId: "m2", assigneeIds: ["m2"] })])).toMatchObject({ onVisit: false });
  });
  it("a paid or done visit is over — nothing today", () => {
    expect(at([visit({ step: "paid" }), visit({ id: "v2", step: "done" })])).toBeUndefined();
  });
  it("two visits today: mine first, else the earliest", () => {
    const mine = visit({ id: "mine", start: "2026-12-19T23:00:00Z" });
    const other = visit({ id: "other", techId: "m2", assigneeIds: ["m2"], start: "2026-12-19T21:00:00Z" });
    expect(at([other, mine])?.onVisit).toBe(true);
    expect(at([other, mine], "m2")?.onVisit).toBe(true);
  });
});

describe("unit:jobMain through the facts — the example of #4810", () => {
  it("scheduled, the visit is TOMORROW → no main button (was «Начать выезд»)", () => {
    const f = { status: "scheduled" as const, role: "tech" as const, visitToday: at([visit({ start: "2026-12-20T22:00:00Z" })]), payableCents: 0, unbilled: false };
    expect(jobMain(f)).toBeNull();
  });
  it("scheduled, MY visit today → On my way", () => {
    const f = { status: "scheduled" as const, role: "tech" as const, visitToday: at([visit({})]), payableCents: 0, unbilled: false };
    expect(jobMain(f)).toEqual({ key: "on_my_way" });
  });
  it("en route → Arrived; on site → Start", () => {
    const base = { status: "in_progress" as const, role: "tech" as const, payableCents: 0, unbilled: false };
    expect(jobMain({ ...base, visitToday: at([visit({ step: "en_route" })]) })).toEqual({ key: "arrived" });
    expect(jobMain({ ...base, visitToday: at([visit({ step: "on_site" })]) })).toEqual({ key: "start" });
  });
});
