/** unit:sendOrder — #1883 C-03 / C-18: marked «sent» / logged only once the SMS / mail window opened. */
import { describe, expect, it, vi } from "vitest";
import { deliverThenMark, openThen } from "../src/features/sendOrder";

describe("an estimate's send (C-03)", () => {
  it("the window opened — then marked sent, with the same token", async () => {
    const mark = vi.fn((r: { token: string }) => `sent:${r.token}`);
    expect(await deliverThenMark(() => ({ token: "t1" }), async () => true, mark)).toBe("sent:t1");
    expect(mark).toHaveBeenCalledTimes(1);
  });
  it("the window did not open — nothing is marked", async () => {
    const mark = vi.fn();
    expect(await deliverThenMark(() => ({ token: "t1" }), async () => false, mark)).toBeNull();
    expect(mark).not.toHaveBeenCalled();
  });
  it("it may not go (do not service, notes) — no window is opened, nothing marked", async () => {
    const deliver = vi.fn(async () => true);
    const mark = vi.fn();
    expect(await deliverThenMark(() => null, deliver, mark)).toBeNull();
    expect(deliver).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
  });
  it("marked only after the window — never before (the order)", async () => {
    const steps: string[] = [];
    await deliverThenMark(() => 1, async () => (steps.push("window"), true), () => steps.push("sent"));
    expect(steps).toEqual(["window", "sent"]);
  });
});

describe("a reminder (C-18)", () => {
  it("opened — logged; failed — said so, nothing logged", async () => {
    const done = vi.fn();
    const failed = vi.fn();
    await openThen(Promise.resolve(), done, failed);
    expect([done.mock.calls.length, failed.mock.calls.length]).toEqual([1, 0]);
    await openThen(Promise.reject(new Error("no sms")), done, failed);
    expect([done.mock.calls.length, failed.mock.calls.length]).toEqual([1, 1]);
  });
});
