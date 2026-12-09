import { describe, expect, it } from "vitest";
import { startItems } from "../src/features/visitStartRule";

describe("startItems — «Начало» выезда одним полем (#3780 п.4, DS А8)", () => {
  it("свободные окна — первыми, затем остальные шаги дня по порядку, без повторов", () => {
    const r = startItems([600, 540], 540, 480, 660, 60);
    expect(r).toEqual([
      { minute: 540, free: true },
      { minute: 600, free: true },
      { minute: 480, free: false },
      { minute: 660, free: false },
    ]);
  });
  it("не больше 12 свободных; остальные свободные — в общем списке", () => {
    const slots = Array.from({ length: 14 }, (_, i) => 480 + i * 30);
    const r = startItems(slots, 480, 480, 480 + 13 * 30, 30);
    expect(r.filter((i) => i.free)).toHaveLength(12);
    expect(r.filter((i) => !i.free).map((i) => i.minute)).toEqual([480 + 12 * 30, 480 + 13 * 30]);
  });
  it("выбранная минута вне шага и окон — в списке (её можно оставить)", () => {
    const r = startItems([], 545, 480, 600, 60);
    expect(r.map((i) => i.minute)).toEqual([480, 540, 545, 600]);
    expect(r.every((i) => !i.free)).toBe(true);
  });
  it("нет свободного времени — всё равно можно выбрать любой шаг дня", () => {
    expect(startItems([], 480, 480, 600, 60).map((i) => i.minute)).toEqual([480, 540, 600]);
  });
});
