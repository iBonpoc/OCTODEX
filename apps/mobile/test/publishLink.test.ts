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
  it("the estimate's ops get a past time; the other op keeps its own", () => {
    const out = releaseOpsOf(q, OWNER, EST);
    expect(out.find((o) => o.id === "a")!.at).toBe(new Date(0).toISOString());
    expect(out.find((o) => o.id === "c")!.at).toBe(new Date(0).toISOString());
    expect(out.find((o) => o.id === "b")!.at).toBe(q[1]!.at);
  });
  it("another person's op about the same estimate is not touched", () => {
    const foreign = item("z", { k: "estimate.save", id: EST }, { owner: { userId: "u2", companyId: "c1" } });
    expect(releaseOpsOf([foreign], OWNER, EST)[0]!.at).toBe(foreign.at);
  });
  it("opsAbout: what is still waiting about the estimate (the call waits until it is empty)", () => {
    expect(opsAbout(q, OWNER, EST).map((o) => o.id)).toEqual(["a", "c"]);
    expect(opsAbout(q, OWNER, "33333333-3333-4333-8333-333333333333")).toEqual([]);
  });
  it("nothing waiting — nothing to wait for", () => {
    expect(opsAbout([], OWNER, EST)).toEqual([]);
  });
});
