import { describe, expect, it } from "vitest";
import { component, motion } from "@octo/design-tokens";
import { NO_TOAST, toastLeave, toastLeft, toastLife, toastReplace, toastShow, toastSwipeOut, toastTimeUp, type ToastSlot } from "../src/ui/toastStack";

type T = { id: number; at: number; until: number; text: string; undo?: true };
const t = (id: number, undo?: true): T => ({ id, at: id, until: id + 5000, text: `t${id}`, ...(undo ? { undo } : {}) });
const show = (s: ToastSlot<T>, next: T, o: { grow?: number; now?: number; held?: boolean; reader?: boolean } = {}) =>
  toastShow(s, next, { now: next.at, ...o });
const seen = (s: ToastSlot<T>) => [s.cur?.text ?? null, s.waiting?.text ?? null];

describe("one toast at a time (DS Б8, §15.2; #5478, #5377)", () => {
  it("a new plain message takes the place of the old plain one", () => {
    expect(seen(show(show(NO_TOAST, t(1)), t(2)))).toEqual(["t2", null]);
  });
  it("a new toast with «Вернуть» takes the place of the old one, with or without «Вернуть»", () => {
    expect(seen(show(show(NO_TOAST, t(1, true)), t(2, true)))).toEqual(["t2", null]);
    expect(seen(show(show(NO_TOAST, t(1)), t(2, true)))).toEqual(["t2", null]);
  });
  it("a plain message does not push out «Вернуть» before its 5 s: it waits, the last one only", () => {
    let s = show(NO_TOAST, t(1, true));
    s = show(show(s, t(2)), t(3));
    expect(seen(s)).toEqual(["t1", "t3"]);
  });
  it("after the 5 s of «Вернуть» a plain message takes its place at once", () => {
    expect(seen(show(show(NO_TOAST, t(1, true)), t(9000)))).toEqual(["t9000", null]);
  });
  it("a held finger keeps «Вернуть» past its time", () => {
    expect(seen(show(show(NO_TOAST, t(1, true)), t(9000), { held: true }))).toEqual(["t1", "t9000"]);
  });
  it("a new «Вернуть» drops the waiting message: it spoke of what came before", () => {
    expect(seen(show(show(show(NO_TOAST, t(1, true)), t(2)), t(3, true)))).toEqual(["t3", null]);
  });
  it("with a screen reader the undo toast stays, a plain message is not kept (it is only spoken)", () => {
    const s = show(NO_TOAST, t(1, true));
    expect(show(s, t(90000), { reader: true })).toBe(s);
  });
  it("grow: the toast on screen takes the new text in place and keeps its id; a waiting one too", () => {
    const s = show(show(NO_TOAST, t(1, true)), t(5, true), { grow: 1 });
    expect([s.cur?.id, s.cur?.text]).toEqual([1, "t5"]);
    const w = show(show(show(NO_TOAST, t(1, true)), t(2)), t(3), { grow: 2 });
    expect(seen(w)).toEqual(["t1", "t3"]);
    expect(w.waiting?.id).toBe(2);
    expect(seen(show(NO_TOAST, t(6), { grow: 1 }))).toEqual(["t6", null]);
  });
  it("time up: the waiting message comes with a clock of its own, else nothing is left", () => {
    const s = show(show(NO_TOAST, t(1, true)), t(2));
    const next = toastTimeUp(s, 1, { now: 6000 });
    expect(seen(next)).toEqual(["t2", null]);
    expect([next.cur?.at, next.cur?.until]).toEqual([6000, 6000 + motion.toastUndoMs]);
    expect(seen(toastTimeUp(next, 2, { now: 11000 }))).toEqual([null, null]);
    expect(toastTimeUp(s, 7, { now: 6000 })).toBe(s);
  });
  it("swiped away: the waiting message is shown; «Вернуть» pressed: it is dropped", () => {
    const s = show(show(NO_TOAST, t(1, true)), t(2));
    expect(seen(toastLeave(s, 1, { now: 100 }))).toEqual(["t2", null]);
    expect(seen(toastLeave(s, 1, { now: 100, undone: true }))).toEqual([null, null]);
    expect(toastLeave(s, 9, { now: 100 })).toBe(s);
  });
  it("«Уже не вернуть» stands in the same toast, the waiting one still waits", () => {
    const s = toastReplace(show(show(NO_TOAST, t(1, true)), t(2)), 1, { id: 1, at: 50, until: 5050, text: "late" });
    expect(seen(s)).toEqual(["late", "t2"]);
  });
});

describe("the toast's clock (#5478)", () => {
  it("5 s; with a screen reader «Вернуть» has no clock, a plain one the longer time", () => {
    expect(toastLife(true, false)).toBe(5000);
    expect(toastLife(false, false)).toBe(5000);
    expect(toastLife(true, true)).toBeNull();
    expect(toastLife(false, true)).toBe(motion.toastUndoA11yMs);
  });
  it("counted by the wall clock: back from the background a toast whose time passed has nothing left", () => {
    expect(toastLeft(6000, 2000)).toBe(4000);
    expect(toastLeft(6000, 90000)).toBe(0);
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
});
