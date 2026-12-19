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

import { publishDeliverMark } from "../src/features/sendOrder";

describe("#4828 publish → open → mark: a new link is on the server BEFORE the window opens", () => {
  const base = (steps: string[], over: Partial<Parameters<typeof publishDeliverMark<{ t: string }, () => void>>[0]> = {}) => ({
    ready: () => ({ t: "t1" }),
    needsPublish: () => true,
    online: () => true,
    commit: () => (steps.push("commit"), () => steps.push("undo")),
    confirm: async () => (steps.push("confirm"), "done" as const),
    deliver: async () => (steps.push("window"), true),
    ...over,
  });
  it("the order: queue → server answered → window (never window first)", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps));
    expect(r.status).toBe("sent");
    expect(steps).toEqual(["commit", "confirm", "window"]);
  });
  it("no network — the window stays shut, nothing queued", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { online: () => false }));
    expect(r.status).toBe("offline");
    expect(steps).toEqual([]);
  });
  it("the server did not answer in time — no window, the send is taken back", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { confirm: async () => (steps.push("confirm"), "waiting" as const) }));
    expect(r.status).toBe("slow");
    expect(steps).toEqual(["commit", "confirm", "undo"]);
  });
  it("the server refused — no window, taken back", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { confirm: async () => "refused" as const }));
    expect(r.status).toBe("refused");
    expect(steps).toEqual(["commit", "undo"]);
  });
  it("the window did not open after the server has the link — taken back (#1883 C-03)", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { deliver: async () => (steps.push("window"), false) }));
    expect(r.status).toBe("windowFailed");
    expect(steps).toEqual(["commit", "confirm", "window", "undo"]);
  });
  it("the link is live already (a sent estimate again) — window, then mark, no waiting", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { needsPublish: () => false }));
    expect(r.status).toBe("sent");
    expect(steps).toEqual(["window", "commit"]);
  });
  it("it may not go — nothing at all", async () => {
    const steps: string[] = [];
    const r = await publishDeliverMark(base(steps, { ready: () => null }));
    expect(r.status).toBe("none");
    expect(steps).toEqual([]);
  });
});
