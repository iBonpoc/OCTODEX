/** unit:cardFollowups — #4871: one sum rule on the buttons, «Выезжаю» only for today's visit not started, the debt hint's facts. */
import { describe, expect, it, vi } from "vitest";
import { centsIfAny } from "../src/features/card/barStep";
vi.mock("../src/cloud/client", () => ({ supabase: null }));
import { payHintOf, tripGo } from "../src/features/client/nextStep";
import { remindersOf } from "../src/features/invoiceRemind";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const whole = (c: number) => `$${Math.round(c / 100)}`;

describe("centsIfAny — the sum on a main button (client and invoice, one function)", () => {
  it("whole dollars when the cents are zero; cents when there are some", () => {
    expect(centsIfAny(68000, money, whole)).toBe("$680");
    expect(centsIfAny(68050, money, whole)).toBe("$680.50");
    expect(centsIfAny(99, money, whole)).toBe("$0.99");
  });
});

describe("tripGo — «Выезжаю» on the client card", () => {
  it("today and not started → yes", () => expect(tripGo({ step: "scheduled" }, 0)).toBe(true));
  it("today but already on the way (or later) → no: a second press would set «on site» and send the SMS again", () => {
    for (const step of ["en_route", "on_site", "working", "signed"]) expect(tripGo({ step }, 0)).toBe(false);
  });
  it("tomorrow → no", () => expect(tripGo({ step: "scheduled" }, 1)).toBe(false));
});

describe("payHintOf — the debt hint over the bar", () => {
  const sign = { key: "card.sign.overdueDays", params: { d: 9 }, tone: "bad" };
  it("no sign, never reminded → no hint", () => expect(payHintOf(undefined, undefined)).toBeUndefined());
  it("no sign but reminded → the reminder is still said (#2876)", () => expect(payHintOf(undefined, 3)).toEqual({ sign: undefined, reminderDaysAgo: 3, tone: "info" }));
  it("reminded about another invoice → nothing about this one", () => {
    const activities = [{ id: "a", subjectType: "customer", subjectId: "c", kind: "sms", text: "r", at: "2026-12-19T12:00:00Z", meta: { reminder: "1", invoiceId: "other" } }];
    expect(remindersOf({ activities } as never, "mine")).toEqual([]);
    expect(remindersOf({ activities } as never, "other")).toHaveLength(1);
  });
  it("the news in its tone, and the last reminder when there was one", () => {
    expect(payHintOf(sign, 3)).toMatchObject({ tone: "bad", reminderDaysAgo: 3 });
    expect(payHintOf(sign, undefined)).not.toHaveProperty("reminderDaysAgo");
  });
  it("a reminder «from the future» (clock skew) is today, never negative", () => expect(payHintOf(sign, -2)).toMatchObject({ reminderDaysAgo: 0 }));
});
