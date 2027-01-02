/** #5582: the state of «Подключить Thumbtack» — said by the server's marks, never by a press */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/cloud/intake", () => ({ INTAKE_URL: "https://x.test/functions/v1/lead-intake" }));

import {
  brokenWays, connectionOf, isPageWay, linkFits, spareWay, mayMakeLink, refusalKey, linkSpent, liveWays, needsLink, newLinkAsk, phaseOf, staleDays, THUMBTACK_PAGES, thumbtackSource, WAIT_MS, webhookLink, type Way,
} from "@/features/thumbtack";
import { endpointFromRow, type IntakeSignal } from "@/features/intakeSettings";

const at = (h: number) => new Date(Date.UTC(2027, 0, 10, h)).toISOString();
const sig = (h: number, more: Partial<IntakeSignal> = {}): IntakeSignal => ({ endpointId: "e1", kind: "other", at: at(h), ...more });
const way = (more: Partial<Way> = {}): Way => ({ id: "e1", old: "none", enabled: true, ...more });
const of = (signals: IntakeSignal[], ways: Way[] = [way()], more: { stale?: boolean; led?: boolean } = {}) =>
  connectionOf({ ways, signals, led: more.led, stale: !!more.stale }).health;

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
  it("leads come by the link before — said so", () => {
    expect(of([sig(7, { kind: "lead", byOldLink: true })], [way({ rotatedAt: at(6), old: "works" })])).toBe("viaOld");
  });
  it("the link before ended and nothing by the new one — the worst of all", () => {
    expect(of([sig(5)], [way({ rotatedAt: at(6), old: "expired" })])).toBe("dead");
    // another way in works: not dead
    expect(of([sig(7)], [way(), way({ id: "e2", old: "expired" })])).toBe("working");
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
  });
  it("a link is needed where it is still to be pasted", () => {
    expect(["off", "dead", "viaOld", "renew"].every((h) => needsLink(h as never))).toBe(true);
    expect(["working", "stale", "unreadable"].some((h) => needsLink(h as never))).toBe(false);
  });
});

describe("a link stopped at once", () => {
  it("is to be pasted, even while another profile works", () => {
    const signals = [sig(5), sig(7, { endpointId: "e2" })];
    expect(connectionOf({ ways: [way({ rotatedAt: at(6) }), way({ id: "e2" })], signals, stale: false })).toMatchObject({ health: "off", wayId: "e1" });
  });
});

describe("switched off, messages only", () => {
  it("a switched off way in is not «Работает»", () => {
    expect(of([sig(5)], [way({ enabled: false })])).toBe("disabled");
    expect(of([sig(5)], [way({ enabled: false }), way({ id: "e2" })])).toBe("off");
  });
  it("only messages or reviews — connected, no leads yet", () => {
    expect(of([sig(5, { kind: "message" }), sig(6, { kind: "review" })])).toBe("noLead");
    expect(of([sig(5, { kind: "message" })], [way()], { led: true })).toBe("working");
    expect(of([sig(5, { kind: "message" }), sig(6, { kind: "lead" })])).toBe("working");
  });
});

describe("opening the screen never changes a key", () => {
  const x = { director: true, loaded: true, failed: false, refused: false, online: true, ways: 0 };
  it("makes the first link only; a refusal is not asked again by itself", () => {
    expect(mayMakeLink(x)).toBe(true);
    expect(mayMakeLink({ ...x, ways: 1 })).toBe(false);
    expect(mayMakeLink({ ...x, refused: true })).toBe(false);
    expect(mayMakeLink({ ...x, loaded: false })).toBe(false);
    expect(mayMakeLink({ ...x, director: false })).toBe(false);
  });
  it("names why the server refused", () => {
    expect(refusalKey("too many ways in")).toBe("tt.no.limit");
    expect(refusalKey("forbidden")).toBe("tt.no.forbidden");
    expect(refusalKey("TypeError: Failed to fetch")).toBe("tt.no.offline");
    expect(refusalKey("boom")).toBe("tt.no.server");
  });
  it("a Zapier key with the source «Thumbtack» is not this screen's", () => {
    const row = { id: "e1", kind: "webhook", source_id: "s", sms_consent_enabled: false, made_for: null };
    expect(isPageWay(endpointFromRow(row))).toBe(false);
    expect(isPageWay(endpointFromRow({ ...row, made_for: "thumbtack" }))).toBe(true);
    expect(isPageWay(endpointFromRow({ ...row, made_for: "thumbtack", kind: "form" }))).toBe(false);
    // another service of a newer server; the consent to SMS is no mark
    expect(isPageWay(endpointFromRow({ ...row, made_for: "angi" }))).toBe(false);
    expect(isPageWay(endpointFromRow({ ...row, sms_consent_enabled: true }))).toBe(false);
  });
  it("«one more profile» takes the way in nothing has come by", () => {
    const ep = (id: string, more: object = {}) => endpointFromRow({ id, kind: "webhook", source_id: "s", enabled: true, made_for: "thumbtack", ...more });
    expect(spareWay([ep("e1")], [sig(5)])).toBeUndefined();
    expect(spareWay([ep("e1"), ep("e2"), ep("e3")], [sig(5)])?.id).toBe("e2");
    expect(spareWay([ep("e1"), ep("e2"), ep("e3")], [sig(5)], "e3")?.id).toBe("e3");
    expect(spareWay([ep("e1"), ep("e2", { enabled: false }), ep("e3", { made_for: null })], [sig(5)])).toBeUndefined();
  });
  it("another or an older link kept on the phone is not shown", () => {
    const saved = { endpointId: "e1", token: "invented-abcd" };
    expect(linkFits(saved, { id: "e1", tokenHint: "abcd" })).toBe(true);
    expect(linkFits(saved, { id: "e1", tokenHint: "zzzz" })).toBe(false);
    expect(linkFits(saved, { id: "e2", tokenHint: "abcd" })).toBe(false);
  });
});

describe("a way in beside one that works", () => {
  const two = (more: Partial<Way>) => [way(), way({ id: "e2", ...more })];
  const came = [sig(8), sig(5, { endpointId: "e2" })];
  it("its link over or switched off: seen, though the other one works", () => {
    for (const more of [{ old: "expired" as const, rotatedAt: at(6) }, { enabled: false }]) {
      expect(of(came, two(more))).toBe("working");
      expect(brokenWays(two(more), came, "e1").map((w) => w.id)).toEqual(["e2"]);
    }
  });
  it("the one that is over had the last lead: the state is still about the one that works, and it is in the list", () => {
    const later = [sig(5, { kind: "lead" }), sig(8, { kind: "lead", endpointId: "e2" })];
    for (const more of [{ old: "expired" as const, rotatedAt: at(9) }, { enabled: false }]) {
      const c = connectionOf({ ways: two(more), signals: later, stale: false });
      expect([c.health, c.wayId, c.latest?.endpointId]).toEqual(["working", "e1", "e1"]);
      expect(brokenWays(two(more), later, c.wayId).map((w) => w.id)).toEqual(["e2"]);
      expect(liveWays(two(more)).map((w) => w.id)).toEqual(["e1"]);
    }
    // none works — the one that is over is what the screen is about
    expect(connectionOf({ ways: [way({ old: "expired", rotatedAt: at(9) })], signals: [sig(5)], stale: false })).toMatchObject({ health: "dead", wayId: "e1" });
    expect(liveWays([way({ old: "expired" })]).map((w) => w.id)).toEqual(["e1"]);
  });
  it("one that works, one nothing has ever come by, the one the state is about — not in the list", () => {
    expect(brokenWays(two({}), came, "e1")).toEqual([]);
    expect(brokenWays(two({ old: "works" }), came, "e1")).toEqual([]);
    expect(brokenWays(two({ enabled: false }), [sig(8)], "e1")).toEqual([]);
    expect(brokenWays(two({ enabled: false }), came, "e2")).toEqual([]);
  });
});
it("the question before a new link: with a link before it kept or over, the present one stops at once", () => {
  expect(newLinkAsk("none", true)).toEqual({ text: "tt.lostAskText", danger: false });
  expect(newLinkAsk("works", true)).toEqual({ text: "tt.lastAskText", danger: true });
  expect(newLinkAsk("expired", true)).toEqual({ text: "tt.lastAskText", danger: true });
  expect(newLinkAsk("none", false)).toEqual({ text: "tt.newAskText", danger: true });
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
  it("connecting opens «Create a webhook»; the check and another link — their list, without the number of anybody's profile", () => {
    expect(THUMBTACK_PAGES).toEqual({ create: "https://www.thumbtack.com/pro/webhooks/create", hooks: "https://www.thumbtack.com/pro/webhooks/list" });
  });
  it("the source is found by its name", () => {
    expect(thumbtackSource([{ id: "a", name: "Google" }, { id: "b", name: "Thumbtack" }])?.id).toBe("b");
  });
});
