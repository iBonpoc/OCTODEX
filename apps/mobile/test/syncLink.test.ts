/** The sync badge: «no network» vs «server unavailable» (docs/specs/23 §3, review #244 №3). */
import { describe, expect, it } from "vitest";
import { badgeState as say, leavingSummary, MONEY_KINDS, overdueAt, queueOverdue, QUIET_SEND_MS, showsSyncLine, stuckKindKey, type BadgeState } from "../src/data/syncLink";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

/** a queue that has waited too long, as before #5509 */
const badgeState = (online: boolean, link: "ok" | "offline" | "server", queued: number, stuck = 0) => say(online, link, queued, stuck, true);

describe("unit:syncLink — the usual sending is not said (#5509)", () => {
  it("the network is there, the server answers, the change is fresh: nothing", () => {
    expect(say(true, "ok", 1, 0, false)).toBeNull();
    expect(say(true, "ok", 40, 0, false)).toBeNull();
  });
  it("what the person has to know is said at once, fresh or not", () => {
    expect(say(false, "offline", 1, 0, false)).toBe("offline");
    expect(say(false, "server", 1, 0, false)).toBe("server");
    expect(say(true, "ok", 1, 1, false)).toBe("stuck");
  });
  it("waits too long: said; an empty queue never", () => {
    expect(say(true, "ok", 1, 0, true)).toBe("sending");
    expect(say(true, "ok", 0, 0, true)).toBeNull();
  });
  it("too long: 30 s from the oldest change; one that waits for its module or the plan — at once; a clock moved back — at once", () => {
    const t = Date.parse("2026-12-26T20:00:00.000Z");
    const at = (ago: number, more: object = {}) => ({ at: new Date(t - ago).toISOString(), ...more });
    expect(QUIET_SEND_MS).toBe(30_000);
    expect(overdueAt([], t)).toBeNull();
    expect(queueOverdue([], t)).toBe(false);
    expect(queueOverdue([at(29_999), at(0)], t)).toBe(false);
    expect(overdueAt([at(10_000), at(0)], t)).toBe(t + 20_000);
    expect(queueOverdue([at(0), at(30_000)], t)).toBe(true);
    expect(queueOverdue([at(0), at(1000, { parked: true })], t)).toBe(true);
    expect(queueOverdue([at(-3_600_000)], t)).toBe(true);
  });
  it("counted from the later of: the change, the moment the queue could go or last went (the link is back, a change sent) — an old change is not «too long» at once", () => {
    const t = Date.parse("2026-12-26T20:00:00.000Z");
    const old = [{ at: new Date(t - 3_600_000).toISOString() }];
    expect(overdueAt(old, t, t - 1000)).toBe(t + 29_000);
    expect(queueOverdue(old, t, t - 30_000)).toBe(true);
    expect(overdueAt([{ at: new Date(t).toISOString() }], t, t - 20_000)).toBe(t + 30_000);
    expect(queueOverdue([{ ...old[0]!, parked: true }], t, t)).toBe(true); // waits for the module: nothing to wait for
    expect(queueOverdue(old, t, t + 60_000)).toBe(true); // a moment ahead of the clock says nothing
  });
});

describe("unit:syncLink — what the badge says", () => {
  it("all is well: nothing; the queue going out: sending", () => {
    expect(badgeState(true, "ok", 0)).toBeNull();
    expect(badgeState(true, "ok", 2)).toBe("sending");
  });
  it("no answer at all: offline, with or without a queue", () => {
    expect(badgeState(false, "offline", 0)).toBe("offline");
    expect(badgeState(false, "offline", 3)).toBe("offline");
  });
  it("the server answers «not now»: server unavailable, not «no network»", () => {
    expect(badgeState(false, "server", 0)).toBe("server");
    expect(badgeState(false, "server", 3)).toBe("server");
  });
  it("changes the server keeps refusing «for now»: «not sent: n» — but no network / server unavailable come first", () => {
    expect(badgeState(true, "ok", 3, 1)).toBe("stuck");
    expect(badgeState(true, "ok", 1, 1)).toBe("stuck");
    expect(badgeState(false, "offline", 3, 1)).toBe("offline");
    expect(badgeState(false, "server", 3, 1)).toBe("server");
    expect(badgeState(true, "ok", 2, 0)).toBe("sending");
  });
  it("the words differ in every language and keep the count", () => {
    for (const d of [ru, en, es] as Record<string, string>[]) {
      expect(d["sync.server.badge"]).toContain("{n}");
      expect(d["sync.server.badge"]).not.toBe(d["offline.badge"]);
      expect(d["sync.stuck.badge"]).toContain("{n}");
      expect(d["sync.stuck.sureWaiting"]).toContain("{what}"); // the kinds and counts that leave (review #259)
      expect(d["sync.stuck.leaving"]).toContain("{n}");
    }
  });

  it("what kind of change a stuck op is: by the op's kind; an unknown kind is «a change»", () => {
    expect(stuckKindKey("customer.update")).toBe("sync.kind.customer");
    expect(stuckKindKey("estimate.save")).toBe("sync.kind.estimate");
    expect(stuckKindKey("estimate.deposit")).toBe("sync.kind.money"); // money, not «estimate» (review #259)
    expect(stuckKindKey("visit.pay")).toBe("sync.kind.money");
    expect(stuckKindKey("contact.save")).toBe("sync.kind.company"); // the company's contacts, not a client's
    expect(stuckKindKey("invoice.pay")).toBe("sync.kind.money");
    expect(stuckKindKey("visit.step")).toBe("sync.kind.visit");
    expect(stuckKindKey("whatever.x")).toBe("sync.kind.other");
    for (const d of [ru, en, es] as Record<string, string>[]) for (const k of ["customer", "company", "lead", "estimate", "money", "job", "visit", "task", "other"]) expect(d[`sync.kind.${k}`]).toBeTruthy();
  });
});

describe("unit:syncLink — what leaves with a discarded change (review #259)", () => {
  it("by kind, in order, with the count", () => {
    expect(leavingSummary(["job.create", "invoice.issue", "payment.record", "payment.record"])).toEqual({
      kinds: [{ key: "sync.kind.job", n: 1 }, { key: "sync.kind.money", n: 3 }],
      money: true,
    });
  });
  it("money: payment.record, visit.pay, estimate.deposit, invoice.issue, invoice.pay, expense.add — each alone says so", () => {
    for (const k of ["payment.record", "visit.pay", "estimate.deposit", "invoice.issue", "invoice.pay", "expense.add", "expense.update"]) {
      expect(MONEY_KINDS.has(k)).toBe(true);
      expect(leavingSummary([k]).money).toBe(true);
    }
  });
  it("no money: a job line, a note, a lead change", () => {
    expect(leavingSummary(["jobLine.save", "note.add", "lead.update"]).money).toBe(false);
    expect(leavingSummary([])).toEqual({ kinds: [], money: false });
  });
});

describe("unit:syncLink — «Ещё»: the sync line or «всё сохранено» (A-02, #756)", () => {
  it("the device refused a write: never «всё сохранено», also online with nothing to send", () => {
    const line = (s: BadgeState, notSaved: boolean) => showsSyncLine(s, notSaved);
    expect(line(null, false)).toBe(false);
    expect(line(null, true)).toBe(true);
    expect(line("offline", false)).toBe(true);
    expect(line("sending", false)).toBe(true);
  });
});
