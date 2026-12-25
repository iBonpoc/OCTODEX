import { describe, expect, it } from "vitest";
import { queueLine, queueLineCardKey, queueLineKey, SLOW_MS, waitingSince, type QueueLineIn } from "../src/ui/queueLineRules";

const base: QueueLineIn = { online: true, link: "ok", queued: 0 };
const say = (x: Partial<QueueLineIn>) => queueLine({ ...base, ...x });

describe("the sync line (#2214, #5362) — only when the person should know", () => {
  it("online with an empty queue: no line", () => {
    expect(say({})).toBeNull();
  });
  it("#5362: a usual sending is silent", () => {
    expect(say({ queued: 3 })).toBeNull();
  });
  it("nothing has gone for half a minute: «Ждёт отправки: N»", () => {
    const s = say({ queued: 3, stalled: true })!;
    expect(s).toMatchObject({ state: "waiting", n: 3, icon: "send" });
    expect(queueLineKey(s)).toBe("ql.waiting");
  });
  it("no network: at once, also with nothing queued («Нет сети»)", () => {
    expect(queueLineKey(say({ online: false, link: "offline" })!)).toBe("ql.offlineEmpty");
    const s = say({ online: false, link: "offline", queued: 2 })!;
    expect(s).toMatchObject({ state: "offline", n: 2, icon: "wifiOff" });
    expect(queueLineKey(s)).toBe("ql.offline");
  });
  it("the server answers «not now»: not «no network»; nothing waiting — nothing to say", () => {
    expect(say({ online: false, link: "server", queued: 4 })).toMatchObject({ state: "server", icon: "alert" });
    expect(say({ online: false, link: "server" })).toBeNull();
  });
  it("the most urgent one: not saved, then refused, then stuck, then no network", () => {
    const all = { online: false, link: "offline" as const, queued: 5, stuck: 1, rejected: 2, notSaved: true };
    expect(say(all)).toMatchObject({ state: "notSaved", tone: "bad" });
    expect(say({ ...all, notSaved: false })).toMatchObject({ state: "rejected", n: 2, tone: "bad" });
    expect(say({ ...all, notSaved: false, rejected: 0 })).toMatchObject({ state: "stuck", n: 1, tone: "bad" });
    expect(say({ ...all, notSaved: false, rejected: 0, stuck: 0 })).toMatchObject({ state: "offline", n: 5 });
  });
  it("counts from the last change that went, or from the oldest one made after it", () => {
    const at = "2026-12-25T12:00:00.000Z";
    const t = Date.parse(at);
    expect(waitingSince([], 0)).toBeNull();
    expect(waitingSince([{ at }], 0)).toBe(t);
    expect(waitingSince([{ at }], t + SLOW_MS)).toBe(t + SLOW_MS);
    expect(waitingSince([{ at: "2026-12-25T12:01:00.000Z" }, { at }], t - 1)).toBe(t);
  });
});

describe("#5362: in a card's bar — never a second «ждёт» beside the hint", () => {
  it("waiting words become «не отправлено»; the rest are the same", () => {
    expect(queueLineCardKey(say({ online: false, link: "offline", queued: 1 })!)).toBe("ql.card.offline");
    expect(queueLineCardKey(say({ online: false, link: "server", queued: 1 })!)).toBe("ql.card.server");
    expect(queueLineCardKey(say({ queued: 1, stalled: true })!)).toBe("ql.card.waiting");
    expect(queueLineCardKey(say({ online: false, link: "offline" })!)).toBe("ql.offlineEmpty");
    expect(queueLineCardKey(say({ rejected: 1 })!)).toBe("ql.rejected");
  });
});
