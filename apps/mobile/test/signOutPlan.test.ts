/**
 * #1662 (the director\'s review of #1693): the sign-out window\'s two lines. Each case and both at once; nothing unsent — no window;
 * the exit button erases only when there are drafts to erase.
 */
import { describe, expect, it } from "vitest";
import { signOutPlan } from "../src/features/signOutAsk";

describe("unit:signOutPlan — what the sign-out window says", () => {
  it("nothing unsent: no window", () => {
    expect(signOutPlan(0, 0)).toEqual({ ask: false, queue: 0, photos: 0, drafts: 0, refused: 0, exit: "leave" });
  });
  it("only the queue: its line, no drafts line, a plain «Выйти» (the queue stays on the phone)", () => {
    expect(signOutPlan(3, 0)).toEqual({ ask: true, queue: 3, photos: 0, drafts: 0, refused: 0, exit: "leave" });
  });
  it("only drafts: their line, no queue line, «Выйти и стереть»", () => {
    expect(signOutPlan(0, 2)).toEqual({ ask: true, queue: 0, photos: 0, drafts: 2, refused: 0, exit: "wipe" });
  });
  it("both: two lines, «Выйти и стереть» (about the drafts)", () => {
    expect(signOutPlan(3, 2)).toEqual({ ask: true, queue: 3, photos: 0, drafts: 2, refused: 0, exit: "wipe" });
  });
  it("nonsense numbers never make a window or a negative line", () => {
    expect(signOutPlan(-1, -5).ask).toBe(false);
    expect(signOutPlan(1.9, 0).queue).toBe(1);
  });
  it("#786 Ф-1б: of the queue, the photos — never more than the queue, never negative; drafts alone have none", () => {
    expect(signOutPlan(4, 0, 2)).toEqual({ ask: true, queue: 4, photos: 2, drafts: 0, refused: 0, exit: "leave" });
    expect(signOutPlan(1, 0, 3).photos).toBe(1);
    expect(signOutPlan(2, 0, -1).photos).toBe(0);
    expect(signOutPlan(0, 2, 5).photos).toBe(0);
  });
  it("#5152: refused changes — their own line, and the exit erases (alone too)", () => {
    expect(signOutPlan(0, 0, 0, 2)).toEqual({ ask: true, queue: 0, photos: 0, drafts: 0, refused: 2, exit: "wipe" });
    expect(signOutPlan(1, 1, 0, 1)).toMatchObject({ queue: 1, drafts: 1, refused: 1, exit: "wipe" });
    expect(signOutPlan(0, 0, 0, -3).ask).toBe(false);
  });
});

describe("#5362 review: a device that cannot write the queue is not promised to keep it", () => {
  it("the queue's words", async () => {
    const { queueWords } = await import("../src/features/signOutAsk");
    expect(queueWords(signOutPlan(2, 0), false)).toBe("signout.queue");
    expect(queueWords(signOutPlan(2, 0, 1), false)).toBe("signout.queuePhotos");
    expect(queueWords(signOutPlan(2, 0), true)).toBe("signout.queueUnsaved");
    expect(queueWords(signOutPlan(2, 0, 1), true)).toBe("signout.queuePhotosUnsaved");
  });
});
