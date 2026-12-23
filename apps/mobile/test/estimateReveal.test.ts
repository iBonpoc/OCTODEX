import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revealThenFocus } from "@/features/estimate/reveal";

/** #5146 п.9: the banner's jump — on a phone the keyboard comes after the page has moved, never together with it */
describe("revealThenFocus", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const make = (o: { web?: boolean; reduce?: boolean }) => {
    const log: string[] = [];
    let jumped = () => {};
    const stop = revealThenFocus({ web: !!o.web, reduce: !!o.reduce, waitMs: 350, scroll: (done) => ((jumped = () => done?.()), void log.push("scroll")), focus: () => log.push("focus") });
    return { log, jumped: () => jumped(), stop };
  };

  it("a phone: the cursor only when the glide is over", () => {
    const x = make({});
    expect(x.log).toEqual(["scroll"]);
    x.jumped();
    vi.advanceTimersByTime(349);
    expect(x.log).toEqual(["scroll"]);
    vi.advanceTimersByTime(1);
    expect(x.log).toEqual(["scroll", "focus"]);
  });
  it("reduced motion: the cursor right after the jump", () => {
    const x = make({ reduce: true });
    x.jumped();
    expect(x.log).toEqual(["scroll", "focus"]);
  });
  it("the web: the cursor inside the press (the keyboard of a phone's browser), before the glide", () => {
    expect(make({ web: true }).log).toEqual(["focus", "scroll"]);
  });
  it("a row that went away takes no cursor", () => {
    const x = make({});
    x.jumped();
    x.stop();
    vi.advanceTimersByTime(1000);
    expect(x.log).toEqual(["scroll"]);
  });
});
