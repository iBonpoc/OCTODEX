/** #795: this phone's own ops move the estimate's version — its saves still waiting take the new one (pure). */
import { describe, expect, it } from "vitest";
import type { Op } from "../src/cloud/ops";
import type { OwnedItem } from "../src/data/outboxOwner";
import { movesEstimateVersion, rebaseEstimateSaves, savesWaiting, withEstimateBase } from "../src/data/estimateBase";
import { makeSeed } from "../src/data/seed";

const me = { userId: "u1", companyId: "c1" };
const save = (id: string, est: string, extra: Partial<OwnedItem> = {}, base?: object): OwnedItem =>
  ({ id, op: { k: "estimate.save", id: est, versionId: "vx", ...(base ? { base } : {}) } as unknown as Op, at: "2026-12-17T10:00:00Z", tries: 0, owner: me, ...extra });

describe("unit:estimateBase — #795", () => {
  it("save → send → save without the network: my waiting saves of that estimate take the new version", () => {
    const items = [save("a", "e1", {}, { versionId: "v1", rowVersion: 3 }), save("b", "e2", {}, { versionId: "v9", rowVersion: 1 }), save("c", "e1")];
    const next = rebaseEstimateSaves(items, me, "e1", { versionId: "v2", rowVersion: 5 }, { versionId: "v1", rowVersion: 3 });
    expect(next.map((o) => (o.op as { base?: unknown }).base)).toEqual([{ versionId: "v2", rowVersion: 5 }, { versionId: "v9", rowVersion: 1 }, { versionId: "v2", rowVersion: 5 }]);
  });
  it("after a send: only saves made from the version the send began from follow; one made from another keeps it (code-reviewer №2)", () => {
    const items = [save("a", "e1", {}, { versionId: "v1", rowVersion: 3 }), save("b", "e1", {}, { versionId: "v1", rowVersion: 2 })];
    const next = rebaseEstimateSaves(items, me, "e1", { versionId: "v1", rowVersion: 5 }, { versionId: "v1", rowVersion: 3 });
    expect(next.map((o) => (o.op as { base?: unknown }).base)).toEqual([{ versionId: "v1", rowVersion: 5 }, { versionId: "v1", rowVersion: 2 }]);
    // none known before (the version could not be read): nothing follows
    expect(rebaseEstimateSaves(items, me, "e1", { versionId: "v1", rowVersion: 5 }, undefined)).toBe(items);
  });
  it("another person's save on this phone keeps its own base; nothing to change — the same array", () => {
    const other = save("a", "e1", { owner: { userId: "u2", companyId: "c1" } }, { versionId: "v1", rowVersion: 3 });
    const items = [other];
    expect(rebaseEstimateSaves(items, me, "e1", { versionId: "v2", rowVersion: 5 })).toBe(items);
    expect(savesWaiting(items, me, "e1")).toBe(false);
    expect(savesWaiting([save("x", "e1")], me, "e1")).toBe(true);
  });
  it("the estimate on the phone knows the version; unknown estimate — the same db", () => {
    const d = makeSeed();
    const e = d.estimates[0]!;
    expect(withEstimateBase(d, e.id, { versionId: "v2", rowVersion: 5 }).estimates.find((x) => x.id === e.id)?.serverVersion).toEqual({ versionId: "v2", rowVersion: 5 });
    expect(withEstimateBase(d, "nope", { versionId: "v2", rowVersion: 5 })).toBe(d);
  });
  it("which ops may move the version: a send, a signature… — not the save (its answer says it), not a reminder", () => {
    expect(movesEstimateVersion({ k: "estimate.send", id: "e1" } as Op)).toBe("e1");
    expect(movesEstimateVersion({ k: "estimate.reopen", id: "e1", reason: "x" } as Op)).toBe("e1");
    expect(movesEstimateVersion({ k: "estimate.save", id: "e1" } as unknown as Op)).toBeNull();
    expect(movesEstimateVersion({ k: "estimate.remind", activityId: "a", customerId: "c", estimateId: "e1", channel: "sms", at: "x" } as Op)).toBeNull();
  });
});

describe("unit:estimateBase — the edit's draft keeps the version it began from (#795, code-reviewer №1)", () => {
  it("a reload keeps baseServer; a broken one is dropped (an older draft has none)", async () => {
    const { cleanDrafts } = await import("../src/features/estimateDraft");
    const d = { ctx: "edit:e1", at: "2026-12-17T10:00:00Z", estimateId: "e1", title: "T", doc: { options: [{ id: "o1", name: "A", lines: [] }], settings: {} }, checkPrice: [] };
    expect(cleanDrafts([{ ...d, baseServer: { versionId: "v1", rowVersion: 3 } }])[0]?.baseServer).toEqual({ versionId: "v1", rowVersion: 3 });
    expect(cleanDrafts([{ ...d, baseServer: { versionId: "v1", rowVersion: "3" } }])[0]).not.toHaveProperty("baseServer");
    expect(cleanDrafts([d])[0]).not.toHaveProperty("baseServer");
    // #5245: the client the edit began from is kept with it; a broken one is dropped
    const at = { customerId: "c1", propertyId: "p1" };
    expect(cleanDrafts([{ ...d, clientFrom: at }])[0]?.clientFrom).toEqual(at);
    expect(cleanDrafts([{ ...d, clientFrom: { ...at, unsent: at } }])[0]?.clientFrom).toEqual({ ...at, unsent: at });
    expect(cleanDrafts([{ ...d, clientFrom: { customerId: "c1" } }])[0]).not.toHaveProperty("clientFrom");
  });
});
