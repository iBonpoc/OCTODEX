/** #5674: the browser's «назад» is the sheet's question; the app's own way out goes on once, whoever else holds the screen. */
import { describe, expect, it, vi } from "vitest";
import { isBrowserBack, onHeld, type BackHold } from "@/ui/sheetBackRule";

const hold = (): BackHold & { armed: boolean } => {
  const h = { armed: true, disarm: vi.fn(() => (h.armed = false)), rearm: vi.fn(() => (h.armed = true)), ask: vi.fn() };
  return h;
};

describe("#5674: what a sheet with typed input holds", () => {
  it("the browser's back is a reset; a button's ways out are not", () => {
    expect(isBrowserBack({ type: "RESET" })).toBe(true);
    for (const type of ["GO_BACK", "REPLACE", "POP_TO", "POP"]) expect(isBrowserBack({ type })).toBe(false);
  });
  it("the browser's back: only the top sheet asks, nothing is sent on", () => {
    const a = hold(), b = hold(), repeat = vi.fn();
    onHeld([a, b], a, { type: "RESET" }, repeat);
    onHeld([a, b], b, { type: "RESET" }, repeat);
    expect([vi.mocked(a.ask).mock.calls.length, vi.mocked(b.ask).mock.calls.length, repeat.mock.calls.length]).toEqual([0, 1, 0]);
  });
  it("the app's way out: every hold steps aside, sent once, all hold again", () => {
    const a = hold(), b = hold(), action = { type: "GO_BACK" };
    const repeat = vi.fn(() => expect([a.armed, b.armed]).toEqual([false, false]));
    onHeld([a, b], a, action, repeat);
    onHeld([a, b], b, action, repeat);
    expect(repeat).toHaveBeenCalledTimes(1);
    expect([a.armed, b.armed]).toEqual([true, true]);
    expect(b.ask).not.toHaveBeenCalled();
  });
  it("held again by the form under the sheet: not sent a second time (no loop)", () => {
    const a = hold(), action = { type: "REPLACE" };
    let sends = 0;
    const repeat = () => {
      sends++;
      onHeld([a], a, action, repeat);
    };
    onHeld([a], a, action, repeat);
    expect(sends).toBe(1);
    expect(a.armed).toBe(true);
  });
});
