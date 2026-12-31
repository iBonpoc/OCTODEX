import { describe, expect, it } from "vitest";
import { component, motion } from "@octo/design-tokens";
import { SEND_AFTER_MS } from "../src/cloud/outboxTiming";
import { NO_TOAST, toastHold, toastLeave, toastLeft, toastLetGo, toastLife, toastNext, toastReplace, toastShow, toastSwipeOut, toastTick, type ShowState, type ToastSlot } from "../src/ui/toastStack";

type T = { id: number; at: number; until: number; text: string; undo?: true; act?: string; bad?: boolean };
const t = (id: number, extra: Partial<T> = {}): T => ({ id, at: id, until: id + 5000, text: `t${id}`, ...extra });
const u = (id: number): T => t(id, { undo: true });
const no = (id: number): T => t(id, { bad: true });
const show = (s: ToastSlot<T>, next: T, o: Partial<ShowState> = {}) => toastShow(s, next, { now: next.at, ...o });
const seen = (s: ToastSlot<T>) => [s.refusal?.text ?? null, s.cur?.text ?? null, s.waiting.map((w) => w.text).join("+") || null];

describe("one plate at a time (DS Б8, §15.2; #5478, #5377)", () => {
  it("a new message takes the place of the old one; a new «Вернуть» — of the old «Вернуть»", () => {
    expect(seen(show(show(NO_TOAST, t(1)), t(2)))).toEqual([null, "t2", null]);
    expect(seen(show(show(NO_TOAST, u(1)), u(2)))).toEqual([null, "t2", null]);
    expect(seen(show(show(NO_TOAST, t(1)), u(2000)))).toEqual([null, "t2000", null]);
  });
  it("a plain message does not push out «Вернуть»: they wait in order", () => {
    expect(seen(show(show(show(NO_TOAST, u(1)), t(2)), t(3)))).toEqual([null, "t1", "t2+t3"]);
  });
  it("the queue: three at most (the oldest goes), the same text once, shown one after another, a swipe brings the next", () => {
    let s = [t(2), t(3), t(4, { text: "t3" })].reduce((x, n) => show(x, n), show(NO_TOAST, u(1)));
    expect(seen(s)).toEqual([null, "t1", "t2+t3"]);
    s = show(show(s, t(5)), t(6));
    expect(seen(s)).toEqual([null, "t1", "t3+t5+t6"]);
    s = toastTick(s, { now: 6000 });
    expect(seen(s)).toEqual([null, "t3", "t5+t6"]);
    expect(s.cur?.until).toBe(11000);
    s = toastLeave(s, { id: 3, now: 7000 });
    expect(seen(s)).toEqual([null, "t5", "t6"]);
    // a new one takes the place of the one on screen, the queue goes on
    expect(seen(show(s, t(7500)))).toEqual([null, "t7500", "t6"]);
  });
  it("«Позиция снова видна клиенту» said just before «Позиция заменена · Вернуть» waits; an old plain one does not come back", () => {
    expect(seen(show(show(NO_TOAST, t(1000)), u(1001)))).toEqual([null, "t1001", "t1000"]);
    expect(seen(show(show(NO_TOAST, t(1000)), u(3000)))).toEqual([null, "t3000", null]);
  });
  it("after the time of «Вернуть» a plain message takes its place at once", () => {
    expect(seen(show(show(NO_TOAST, u(1)), t(9000)))).toEqual([null, "t9000", null]);
  });
  it("what waits is never wiped by «Вернуть» — not by a new one, not by a press (#5485 «Смета пересчитана»)", () => {
    const s = show(show(NO_TOAST, u(1)), t(2));
    expect(seen(show(s, u(3)))).toEqual([null, "t3", "t2"]);
    expect(seen(toastLeave(s, { id: 1, now: 100, undone: true }))).toEqual([null, "t2", null]);
  });
  it("said from inside «Вернуть»: shown at once, and the press that follows does not take it", () => {
    for (const said of [t(2), no(2)]) {
      for (const reader of [false, true]) {
        const s = show(show(NO_TOAST, u(1)), said, { acting: true, reader });
        expect(seen(s)).toEqual([null, "t2", null]);
        expect(toastLeave(s, { id: 1, now: 100, undone: true })).toBe(s);
      }
    }
  });
  it("with a screen reader the undo toast stays, a plain message is not kept (it is only spoken)", () => {
    const s = show(NO_TOAST, u(1));
    expect(show(s, t(90000), { reader: true })).toBe(s);
    expect(seen(show(s, no(90000), { reader: true }))).toEqual(["t90000", "t1", null]);
  });
  it("grow: the toast on screen takes the new text in place and keeps its id; a waiting one too", () => {
    const s = show(show(NO_TOAST, u(1)), u(5), { grow: 1 });
    expect([s.cur?.id, s.cur?.text]).toEqual([1, "t5"]);
    const w = show(show(show(NO_TOAST, u(1)), t(2)), t(3), { grow: 2 });
    expect(seen(w)).toEqual([null, "t1", "t3"]);
    expect(w.waiting.map((x) => x.id)).toEqual([2]);
    // a batch's «1 из 5» replaces only itself, whatever else waits
    const many = show(show(show(show(NO_TOAST, u(1)), t(2)), t(3)), t(4), { grow: 2 });
    expect(seen(many)).toEqual([null, "t1", "t4+t3"]);
    expect(seen(show(NO_TOAST, t(6), { grow: 1 }))).toEqual([null, "t6", null]);
  });
  it("a waiting message that grows into a «Вернуть» does not show again (#5473: «Добавляем 2 из 5» → «Добавлено 5 · Вернуть»)", () => {
    const w = show(show(NO_TOAST, u(1)), t(2));
    expect(seen(show(w, u(3), { grow: 2 }))).toEqual([null, "t3", null]);
  });
  it("«Уже не вернуть» stands in the same toast as a refusal, the waiting one still waits", () => {
    const s = toastReplace(show(show(NO_TOAST, u(1)), t(2)), 1, t(50, { text: "late", bad: true }));
    expect(seen(s)).toEqual([null, "late", "t2"]);
    expect([s.cur?.id, s.cur?.bad]).toEqual([1, true]);
  });
});

describe("a refusal (#5478): seen at once, «Вернуть» stays", () => {
  const both = () => show(show(NO_TOAST, u(1000)), no(3000));
  it("without «Вернуть» it takes the toast's place", () => {
    expect(seen(show(show(NO_TOAST, t(1)), no(2)))).toEqual([null, "t2", null]);
  });
  it("over «Вернуть»: two lines, «Вернуть» keeps its own time", () => {
    expect(seen(both())).toEqual(["t3000", "t1000", null]);
    expect(both().cur?.until).toBe(6000);
  });
  it("a second refusal takes the place of the first", () => {
    expect(seen(show(both(), no(4000)))).toEqual(["t4000", "t1000", null]);
  });
  it("the time of «Вернуть» is over: the refusal stays its own 5 s", () => {
    const s = toastTick(both(), { now: 6000 });
    expect(seen(s)).toEqual([null, "t3000", null]);
    expect(s.cur?.until).toBe(8000);
    expect(seen(toastTick(s, { now: 8000 }))).toEqual([null, null, null]);
  });
  it("«Вернуть» pressed: the refusal stays; swiped: both go", () => {
    expect(seen(toastLeave(both(), { id: 1000, now: 3500, undone: true }))).toEqual([null, "t3000", null]);
    expect(seen(toastLeave(both(), { id: 1000, now: 3500 }))).toEqual([null, null, null]);
  });
  it("held by the keyboard on «Вернуть», the refusal left alone still has its 5 s", () => {
    const held = toastHold(both());
    for (const s of [toastLeave(held, { id: 1000, now: 3500, undone: true }), toastTick(held, { now: 1000 + SEND_AFTER_MS })]) {
      expect(toastNext(s)).toBeGreaterThan(3500);
      expect(toastNext(s)).toBeLessThanOrEqual(1000 + SEND_AFTER_MS + motion.toastUndoMs);
    }
  });
  it("a new «Вернуть» does not eat a refusal still standing", () => {
    expect(seen(show(both(), u(4000)))).toEqual(["t3000", "t4000", null]);
    expect(seen(show(show(NO_TOAST, no(1)), u(2)))).toEqual(["t1", "t2", null]);
  });
});

describe("a button that is a step forward — «Открыть», «Показать» (#5432)", () => {
  const go = (id: number): T => t(id, { undo: true, act: "Открыть" });
  it("С3: takes the place of the refusal before it — also of one over «Вернуть»", () => {
    expect(seen(show(show(NO_TOAST, no(1)), go(2)))).toEqual([null, "t2", null]);
    expect(seen(show(show(show(NO_TOAST, u(1)), no(2)), go(3)))).toEqual([null, "t3", null]);
  });
  it("С3: is not kept as «Вернуть» is: a refusal, a plain message take its place at once", () => {
    expect(seen(show(show(NO_TOAST, go(1)), no(2)))).toEqual([null, "t2", null]);
    expect(seen(show(show(NO_TOAST, go(1)), t(2)))).toEqual([null, "t2", null]);
    expect(seen(show(show(NO_TOAST, go(1)), u(2)))).toEqual([null, "t2", null]);
  });
});

describe("the toast's clock (#5478)", () => {
  it("5 s; with a screen reader «Вернуть» has no clock, a plain one the longer time", () => {
    expect(toastLife(true, false)).toBe(5000);
    expect(toastLife(false, false)).toBe(5000);
    expect(toastLife(true, true)).toBeNull();
    expect(toastLife(false, true)).toBe(motion.toastUndoA11yMs);
    expect(toastNext(show(NO_TOAST, u(1)), true)).toBeNull();
    expect(toastNext(show(NO_TOAST, u(1)))).toBe(5001);
  });
  it("counted by the wall clock: back from the background a toast whose time passed has nothing left", () => {
    expect(toastLeft(6000, 2000)).toBe(4000);
    expect(toastLeft(6000, 90000)).toBe(0);
    expect(seen(toastTick(show(NO_TOAST, u(1000)), { now: 90000 }))).toEqual([null, null, null]);
  });
  it("a hold stops the clocks, but «Вернуть» is never kept past the moment its change leaves the phone", () => {
    const s = toastHold(show(show(NO_TOAST, u(1000)), no(2000)));
    expect(toastNext(s)).toBe(1000 + SEND_AFTER_MS);
    expect(toastLetGo(s, 4000, false).cur?.until).toBe(1000 + SEND_AFTER_MS);
    expect(toastLetGo(s, 4000, false).refusal?.until).toBe(9000);
    expect(toastNext(toastHold(show(NO_TOAST, t(1))))).toBeNull();
    // held past that moment: it leaves, the refusal stays
    expect(seen(toastTick(s, { now: 1000 + SEND_AFTER_MS }))).toEqual([null, "t2000", null]);
  });
});

describe("swipe aside (#5478)", () => {
  const w = 358;
  it("a short slow drag comes back; past the share of the width it leaves, either way", () => {
    expect(toastSwipeOut(40, 0, w)).toBe(0);
    expect(toastSwipeOut(w * component.toastSwipeRatio + 1, 0, w)).toBe(1);
    expect(toastSwipeOut(-(w * component.toastSwipeRatio + 1), 0, w)).toBe(-1);
  });
  it("a flick takes it away from a short way; a finger going back keeps it", () => {
    expect(toastSwipeOut(30, 800, w)).toBe(1);
    expect(toastSwipeOut(-30, -800, w)).toBe(-1);
    expect(toastSwipeOut(150, -900, w)).toBe(0);
    expect(toastSwipeOut(0, 900, w)).toBe(0);
    expect(toastSwipeOut(100, 900, 0)).toBe(0);
  });
  it("a plate that changed while it was leaving (grew, got a refusal) stays", () => {
    const s = show(NO_TOAST, u(1));
    const grown = show(s, u(5), { grow: 1 });
    expect(toastLeave(grown, { id: 1, now: 9, at: 1, refusal: null })).toBe(grown);
    const refused = show(s, no(2));
    expect(toastLeave(refused, { id: 1, now: 9, at: 1, refusal: null })).toBe(refused);
    expect(seen(toastLeave(grown, { id: 1, now: 9, at: 5, refusal: null }))).toEqual([null, null, null]);
  });
});
