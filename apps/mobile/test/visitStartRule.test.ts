import { describe, expect, it } from "vitest";
import type { DB, Visit } from "../src/data/types";
import { atMinute } from "../src/features/schedule";
import { startItems } from "../src/features/visitStartRule";

const tz = "America/Los_Angeles";
const day = "2030-01-07";
const hours = { dayStartMin: 8 * 60, dayEndMin: 12 * 60, stepMin: 60 };
const visit = (min: number, len: number): Visit => ({ id: "v1", techId: "t1", assigneeIds: ["t1"], start: atMinute(day, min, tz), durationMin: len, step: "scheduled" }) as unknown as Visit;
const db = (visits: Visit[]) => ({ visits }) as unknown as Pick<DB, "visits">;
const run = (visits: Visit[], chosen: number, now = 0, from = 6 * 60, to = 13 * 60) =>
  startItems(db(visits), { techId: "t1", day, durationMin: 60 }, chosen, { hours, from, to, now, tz });

describe("startItems — «Начало» выезда одним полем (#3780 п.4, DS А8)", () => {
  it("один список по времени; у каждой строки — свободно / занято / нерабочее время", () => {
    const r = run([visit(9 * 60, 90)], 8 * 60);
    expect(r.map((i) => `${i.minute / 60}:${i.state}`)).toEqual(["6:off", "7:off", "8:free", "9:busy", "10:busy", "11:free", "12:off", "13:off"]);
    expect(r.find((i) => i.minute === 540)?.busy?.map((v) => v.id)).toEqual(["v1"]);
  });
  it("занято — и вне рабочих часов (пересечение важнее)", () => {
    expect(run([visit(6 * 60, 60)], 8 * 60).find((i) => i.minute === 360)?.state).toBe("busy");
  });
  it("прошедшее время сегодня не предлагается; выбранная минута остаётся", () => {
    const now = Date.parse(atMinute(day, 10 * 60 + 5, tz));
    const r = run([], 7 * 60, now);
    expect(r.map((i) => i.minute)).toEqual([7 * 60, 11 * 60, 12 * 60, 13 * 60]);
  });
  it("выбранная минута вне шага — в списке, на своём месте", () => {
    expect(run([], 545).map((i) => i.minute)).toContain(545);
    const r = run([], 545).map((i) => i.minute);
    expect(r.indexOf(545)).toBe(r.indexOf(540) + 1);
  });
});
