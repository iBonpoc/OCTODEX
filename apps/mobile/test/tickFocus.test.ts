/**
 * «Блин, зависло» (founder 01.01): `useTick` re-drew every mounted screen every 30 s — also the ones under the open one (the
 * leads list of 300 rows under a lead: a second or more of a dead phone twice a minute). Only the screen in front ticks; a screen
 * come back to after the tick's time is drawn again at once, so «waiting N min» is never old.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runTick } from "../src/features/tickRule";

describe("the tick of a screen", () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 10, 6, 20, 0) }));
  afterEach(() => vi.useRealTimers());
  it("in front: every 30 s; left — no more; come back to after longer — at once", () => {
    const fire = vi.fn();
    const last = { current: Date.now() };
    const stop = runTick(30_000, last, fire);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(fire).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(45_000);
    expect(fire).toHaveBeenCalledTimes(2);
    const again = runTick(30_000, last, fire);
    expect(fire).toHaveBeenCalledTimes(3);
    again();
    // back within the tick's time: nothing at once
    vi.advanceTimersByTime(5_000);
    runTick(30_000, last, fire)();
    expect(fire).toHaveBeenCalledTimes(3);
  });
  it("come back before the tick's time: the next one is on time, not 30 s from the return", () => {
    const fire = vi.fn();
    const last = { current: Date.now() };
    runTick(30_000, last, fire)();
    vi.advanceTimersByTime(29_000);
    const stop = runTick(30_000, last, fire);
    vi.advanceTimersByTime(1_000);
    expect(fire).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(fire).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(fire).toHaveBeenCalledTimes(2);
  });
  it("useTick follows the screen's focus without re-drawing it at blur, no other interval of its own", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/features/sheets.tsx"), "utf8");
    const hook = src.slice(src.indexOf("export function useTick"));
    expect(hook).toContain("useFocusEffect(");
    expect(hook).not.toContain("useIsFocused()");
    expect(hook).toContain("runTick(");
    expect(hook).not.toContain("setInterval");
  });
});
