/** #5582: the state of «Подключить Thumbtack» — said by the server's marks, never by a press */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/intake", () => ({ INTAKE_URL: "https://x.test/functions/v1/lead-intake" }));

import {
  connectionOf, linkSpent, needsLink, phaseOf, staleDays, thumbtackSource, WAIT_MS, webhookLink, type Way,
} from "@/features/thumbtack";
import type { IntakeSignal } from "@/features/intakeSettings";

const at = (h: number) => new Date(Date.UTC(2027, 0, 10, h)).toISOString();
const sig = (h: number, more: Partial<IntakeSignal> = {}): IntakeSignal => ({ endpointId: "e1", kind: "other", at: at(h), ...more });
const way = (more: Partial<Way> = {}): Way => ({ id: "e1", old: "none", ...more });
const of = (signals: IntakeSignal[], ways: Way[] = [way()], more: { all?: boolean; stale?: boolean } = {}) =>
  connectionOf({ ways, signals, all: more.all, stale: !!more.stale }).health;

describe("the state of the connection", () => {
  it("nothing has come — not connected, however often it was opened", () => {
    expect(of([])).toBe("off");
  });
  it("a signal by the present link — working; a long time without a lead — stale", () => {
    expect(of([sig(5)])).toBe("working");
    expect(of([sig(5)], [way()], { stale: true })).toBe("stale");
  });
  it("a signal from before the link was made anew is not «Работает»", () => {
    expect(of([sig(5)], [way({ rotatedAt: at(6) })])).toBe("off");
    expect(of([sig(7)], [way({ rotatedAt: at(6) })])).toBe("working");
  });
  it("a new link, the one before still works — paste the new one", () => {
    expect(of([sig(5)], [way({ rotatedAt: at(6), old: "works" })])).toBe("renew");
    // a way in never used has nothing to keep working
    expect(of([], [way({ rotatedAt: at(6), old: "works" })])).toBe("off");
  });
  it("leads come by the link before — said so, for the office too", () => {
    expect(of([sig(7, { kind: "lead", byOldLink: true })], [way({ rotatedAt: at(6), old: "works" })])).toBe("viaOld");
    expect(of([sig(7, { byOldLink: true })], [], { all: true })).toBe("viaOld");
  });
  it("the link before ended and nothing by the new one — the worst of all", () => {
    expect(of([sig(5)], [way({ rotatedAt: at(6), old: "expired" })])).toBe("dead");
    expect(of([sig(7)], [way(), way({ id: "e2", old: "expired" })])).toBe("dead");
  });
  it("something not understood — never «Работает»", () => {
    expect(of([sig(5), sig(7, { kind: "unknown" })])).toBe("unreadable");
    expect(of([sig(7, { kind: "unknown" })])).toBe("unreadable");
    // understood after it: working again
    expect(of([sig(5, { kind: "unknown" }), sig(7, { kind: "lead" })])).toBe("working");
    // of the link before this one: nothing to say
    expect(of([sig(5, { kind: "unknown" })], [way({ rotatedAt: at(6) })])).toBe("off");
  });
  it("the Zapier webhook's signals are not Thumbtack's", () => {
    expect(of([sig(5, { endpointId: "zapier" })])).toBe("off");
    expect(of([sig(5, { endpointId: "zapier" })], [], { all: true })).toBe("working");
  });
  it("a link is needed where it is still to be pasted", () => {
    expect(["off", "dead", "viaOld", "renew"].every((h) => needsLink(h as never))).toBe(true);
    expect(["working", "stale", "unreadable"].some((h) => needsLink(h as never))).toBe(false);
  });
});

describe("the link kept on the phone", () => {
  const saved = { endpointId: "e1", token: "invented", baseline: at(5) };
  it("leaves at the first request by it — not by the link before, not by an older one", () => {
    expect(linkSpent(saved, [sig(5)], [way()])).toBe(false);
    expect(linkSpent(saved, [sig(7, { byOldLink: true })], [way()])).toBe(false);
    expect(linkSpent(saved, [sig(7)], [way({ rotatedAt: at(8) })])).toBe(false);
    expect(linkSpent(saved, [sig(7)], [way({ rotatedAt: at(6) })])).toBe(true);
  });
  it("is the server's function address with the key", () => {
    expect(webhookLink("abc")).toBe("https://x.test/functions/v1/lead-intake/abc");
  });
});

describe("the rest", () => {
  it("waiting becomes «no lead yet» after two minutes", () => {
    expect(phaseOf(undefined, 10)).toBe("start");
    expect(phaseOf(1_000, 1_000 + WAIT_MS - 1)).toBe("wait");
    expect(phaseOf(1_000, 1_000 + WAIT_MS)).toBe("fail");
  });
  it("two weeks without a lead are said with the number of days", () => {
    const now = Date.parse(at(0));
    expect(staleDays(undefined, now)).toBeNull();
    expect(staleDays(new Date(now - 13 * 86_400_000).toISOString(), now)).toBeNull();
    expect(staleDays(new Date(now - 23 * 86_400_000).toISOString(), now)).toBe(23);
  });
  it("the source is found by its name", () => {
    expect(thumbtackSource([{ id: "a", name: "Google" }, { id: "b", name: "Thumbtack" }])?.id).toBe("b");
  });
});
