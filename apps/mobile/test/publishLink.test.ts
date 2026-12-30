/** unit:publishLink — #4828: the estimate's own waiting ops leave their «Отменить» window when «Send» opens; the rest of the queue stays. */
import { describe, expect, it } from "vitest";
import { opsAbout, releaseOpsOf } from "../src/data/outboxDeps";
import type { OwnedItem } from "../src/data/outboxOwner";

const OWNER = { userId: "u1", companyId: "c1" };
const item = (id: string, op: Record<string, unknown>, over: Partial<OwnedItem> = {}): OwnedItem =>
  ({ id, op, at: new Date().toISOString(), tries: 0, owner: OWNER, ...over }) as unknown as OwnedItem;
const EST = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("unit:releaseOpsOf — only the estimate's own ops go now", () => {
  const q = [
    item("a", { k: "estimate.save", id: EST, title: "x" }),
    item("b", { k: "customer.update", id: OTHER, name: "y" }),
    item("c", { k: "estimate.send", id: EST }),
  ];
  it("the estimate's ops go now, their time stays (#5509: how long a change waits is counted from it); the other op waits", () => {
    const out = releaseOpsOf(q, OWNER, EST);
    expect(out.find((o) => o.id === "a")!).toEqual({ ...q[0]!, now: true });
    expect(out.find((o) => o.id === "c")!.now).toBe(true);
    expect(out.find((o) => o.id === "b")!).toBe(q[1]!);
  });
  it("another person's op about the same estimate is not touched", () => {
    const foreign = item("z", { k: "estimate.save", id: EST }, { owner: { userId: "u2", companyId: "c1" } });
    expect(releaseOpsOf([foreign], OWNER, EST)[0]!).toBe(foreign);
  });
  it("opsAbout: what is still waiting about the estimate (the call waits until it is empty)", () => {
    expect(opsAbout(q, OWNER, EST).map((o) => o.id)).toEqual(["a", "c"]);
    expect(opsAbout(q, OWNER, "33333333-3333-4333-8333-333333333333")).toEqual([]);
  });
  it("nothing waiting — nothing to wait for", () => {
    expect(opsAbout([], OWNER, EST)).toEqual([]);
  });
});

describe("unit:releaseOpsOf — only the estimate's own changes", () => {
  it("a note or a task that mentions the estimate is not released and not waited for", () => {
    const q = [item("n", { k: "note.add", subjectType: "estimate", subjectId: EST, body: "x" }), item("e", { k: "estimate.save", id: EST })];
    const out = releaseOpsOf(q, OWNER, EST);
    expect(out.find((o) => o.id === "n")!.now).toBeUndefined();
    expect(out.find((o) => o.id === "e")!.now).toBe(true);
    expect(opsAbout(q, OWNER, EST).map((o) => o.id)).toEqual(["e"]);
  });
});

import { publishFlow, type PublishDeps } from "../src/features/publishLink";

describe("unit:publishFlow — the order of making the link live (offline / stuck / timeout / success)", () => {
  const deps = (over: Partial<PublishDeps> = {}, log: string[] = []): PublishDeps => {
    let t = 0;
    return {
      cloud: true,
      online: () => true,
      localToken: () => "local-token",
      release: () => void log.push("release"),
      waiting: () => ({ count: 0, stuck: false }),
      nudge: () => void log.push("nudge"),
      rpc: async () => (log.push("rpc"), { ok: true, token: "server-token" }),
      now: () => t,
      sleep: async (ms) => void (t += ms),
      waitMs: 1000,
      ...over,
    };
  };
  it("success: release → rpc, the server's token", async () => {
    const log: string[] = [];
    expect(await publishFlow(deps({}, log))).toEqual({ ok: true, token: "server-token" });
    expect(log).toEqual(["release", "rpc"]);
  });
  it("offline: nothing asked, not even in the demo", async () => {
    const log: string[] = [];
    expect(await publishFlow(deps({ online: () => false }, log))).toEqual({ ok: false, reason: "offline" });
    expect(await publishFlow(deps({ online: () => false, cloud: false }, log))).toEqual({ ok: false, reason: "offline" });
    expect(log).toEqual([]);
  });
  it("demo: a local token at once, no server", async () => {
    const log: string[] = [];
    expect(await publishFlow(deps({ cloud: false }, log))).toEqual({ ok: true, token: "local-token" });
    expect(log).toEqual([]);
  });
  it("a stuck change of the estimate: at once, no waiting, no server call", async () => {
    const log: string[] = [];
    expect(await publishFlow(deps({ waiting: () => ({ count: 1, stuck: true }) }, log))).toEqual({ ok: false, reason: "stuck" });
    expect(log).toEqual([]);
  });
  it("the estimate's own changes go first: waits until they are on the server, then asks", async () => {
    const log: string[] = [];
    let left = 2;
    const r = await publishFlow(deps({ waiting: () => ({ count: left > 0 ? left-- : 0, stuck: false }) }, log));
    expect(r).toEqual({ ok: true, token: "server-token" });
    expect(log[0]).toBe("release");
    expect(log.at(-1)).toBe("rpc");
    expect(log.includes("nudge")).toBe(true);
  });
  it("#5505: the save is refused while the link waits for it — «changed», no link to the other version (red before)", async () => {
    const log: string[] = [];
    let n = 0;
    expect(await publishFlow(deps({ waiting: () => ({ count: n++ ? 0 : 1, stuck: false }), hold: () => (n > 1 ? "card" : null) }, log))).toEqual({ ok: false, reason: "changed" });
    expect(log.includes("rpc")).toBe(false);
    expect(await publishFlow(deps({ hold: () => "card" }, log))).toEqual({ ok: false, reason: "changed" });
  });
  it("#5505: the server's version is not read yet — waited for, then the link", async () => {
    const log: string[] = [];
    let n = 0;
    expect(await publishFlow(deps({ hold: () => (n++ < 2 ? "unread" : null) }, log))).toEqual({ ok: true, token: "server-token" });
    expect(log.filter((x) => x === "nudge").length).toBeGreaterThan(0);
  });
  it("they do not reach the server in time: «slow», the server is not asked", async () => {
    const log: string[] = [];
    expect(await publishFlow(deps({ waiting: () => ({ count: 1, stuck: false }) }, log))).toEqual({ ok: false, reason: "slow" });
    expect(log.includes("rpc")).toBe(false);
  });
  it("the server's own refusal / timeout comes through", async () => {
    expect(await publishFlow(deps({ rpc: async () => ({ ok: false, reason: "slow" }) }))).toEqual({ ok: false, reason: "slow" });
    expect(await publishFlow(deps({ rpc: async () => ({ ok: false, reason: "no_service" }) }))).toEqual({ ok: false, reason: "no_service" });
  });
});
