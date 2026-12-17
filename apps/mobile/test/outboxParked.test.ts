/**
 * #808, #4298 (spec 85): a module's changes refused because the module is not active wait parked on the phone — never
 * erased, never sent until a read shows the module usable, then in their order. Pure: src/data/outboxParked.ts.
 */
import { describe, expect, it } from "vitest";
import { moduleRowSig, parkedCount, parkedModules, parkModuleOps, sendableOf, unparkUsable } from "../src/data/outboxParked";
import { coalesced } from "../src/data/outboxCoalesce";
import { moduleRejected, withModuleCounts, withoutModuleCards } from "../src/data/outboxRejected";
import type { OwnedItem } from "../src/data/outboxOwner";
import type { Op } from "../src/cloud/ops";

const ME = { userId: "u1", companyId: "c1" };
const OTHER = { userId: "u2", companyId: "c1" };
const mop = (k: string, module = "gutters"): Op => ({ k: "module.op", module, kind: "element.save", payload: { k } }) as Op;
const note = { k: "note.add" } as unknown as Op;
const item = (id: string, op: Op, owner: typeof ME | null = ME, extra: Partial<OwnedItem> = {}): OwnedItem =>
  ({ id, op, at: "2026-12-17T12:00:00Z", tries: 0, ...(owner ? { owner } : {}), ...extra }) as OwnedItem;

describe("unit:outboxParked — #808 spec 85", () => {
  it("С1: park — every waiting change of the module of mine, tries and «не отправлено» marks cleared; nothing removed; the core, another module, another person's stay as they are", () => {
    const q = [
      item("a", mop("e1"), ME, { tries: 2, fails: 1, failSince: "x", stuck: true, error: "e" } as Partial<OwnedItem>),
      item("n", note),
      item("b", mop("e2")),
      item("o", mop("e3"), OTHER),
      item("r", mop("r1", "roofing")),
      item("l", mop("e4"), null), // an older version's op without owner — mine (mineOf)
    ];
    const { items, parked } = parkModuleOps(q, "gutters", ME);
    expect(items.map((x) => x.id)).toEqual(["a", "n", "b", "o", "r", "l"]);
    expect(parked.map((x) => x.id)).toEqual(["a", "b", "l"]);
    expect(items[0]).toEqual({ id: "a", op: mop("e1"), at: "2026-12-17T12:00:00Z", tries: 0, owner: ME, parked: true, parkedFor: "" });
    expect(items.filter((x) => x.parked).map((x) => x.id)).toEqual(["a", "b", "l"]);
    expect(parkedModules(items, ME)).toEqual(new Set(["gutters"]));
    expect(parkedCount(items, ME, "gutters")).toBe(3);
    expect(parkModuleOps(q, "gutters", null).parked).toEqual([]);
  });

  it("С1: the sending skips what waits — the parked ones and a later change of the same module; the core and another module go; another person's are not mine to judge", () => {
    const q = [item("a", mop("e1"), ME, { parked: true }), item("n", note), item("later", mop("e9")), item("r", mop("r1", "roofing")), item("o", mop("e3"), OTHER)];
    expect(sendableOf(q, ME).map((x) => x.id)).toEqual(["n", "r", "o"]);
    expect(parkedCount(q, ME, "gutters")).toBe(2);
    // nothing parked: the same array (no copy on every tick)
    const free = [item("n", note), item("b", mop("e2"))];
    expect(sendableOf(free, ME)).toBe(free);
    // another person's parked op does not hold mine
    expect(sendableOf([item("o", mop("e3"), OTHER, { parked: true }), item("b", mop("e2"))], ME).map((x) => x.id)).toEqual(["o", "b"]);
  });

  it("С3: a read with another row that is usable — the marks go, the order is kept; a module still over keeps waiting", () => {
    const q = [item("a", mop("e1"), ME, { parked: true, parkedFor: "old" }), item("n", note), item("r", mop("r1", "roofing"), ME, { parked: true, parkedFor: "old" }), item("b", mop("e2"), ME, { parked: true, parkedFor: "old" })];
    const back = unparkUsable(q, ME, (m) => m === "gutters", () => "paid");
    expect(back.modules).toEqual(["gutters"]);
    expect(back.items.map((x) => [x.id, !!x.parked])).toEqual([["a", false], ["n", false], ["r", true], ["b", false]]);
    expect(back.items[0]).not.toHaveProperty("parkedFor");
    expect(sendableOf(back.items, ME).map((x) => x.id)).toEqual(["a", "n", "b"]);
    // none usable: the same array
    const none = unparkUsable(q, ME, () => false, () => "paid");
    expect(none.modules).toEqual([]);
    expect(none.items).toBe(q);
  });

  it("№1 of the review: the same row they were parked against lets nothing go — a phone whose clock is behind does not send, get refused and read again every tick", () => {
    const row = { enabled: true, trialEndsAt: "2026-12-17T11:00:00Z", settings: {}, rowVersion: 3 };
    const sig = moduleRowSig(row);
    const { items } = parkModuleOps([item("a", mop("e1"))], "gutters", ME, sig);
    // the phone's clock says «usable» (behind the server's): the row is the same — they wait
    expect(unparkUsable(items, ME, () => true, () => sig).modules).toEqual([]);
    // paid: another row — they go
    expect(unparkUsable(items, ME, () => true, () => moduleRowSig({ ...row, paidUntil: "2027-01-17T00:00:00Z" })).modules).toEqual(["gutters"]);
    expect(moduleRowSig(undefined)).toBe("");
    expect(moduleRowSig({ ...row, rowVersion: 4 })).not.toBe(sig);
  });

  it("№2 of the review: a new change folded into a parked one (the same coalesceKey) waits too", () => {
    const older = item("a", mop("e1"), ME, { parked: true, parkedFor: "s" });
    const m = coalesced(older, item("b", mop("e1+")));
    expect(m).toMatchObject({ id: "b", parked: true, parkedFor: "s" });
    expect(coalesced(item("a", mop("e1")), item("b", mop("e1+")))).not.toHaveProperty("parked");
  });

  it("С4: another person signed in on this phone neither sends nor lets go my parked changes", () => {
    const q = [item("a", mop("e1"), ME, { parked: true })];
    expect(parkedModules(q, OTHER).size).toBe(0);
    expect(unparkUsable(q, OTHER, () => true, () => "x").items).toBe(q);
  });

  it("the card: counted once (not added on every refusal), and goes when the module is usable", () => {
    const one = moduleRejected([], "gutters", 3, "x", Date.now(), ME, "mod.gutters.rejected");
    const again = moduleRejected(one, "gutters", 4, "x", Date.now(), ME, "mod.gutters.rejected");
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ what: "module", module: "gutters", count: 4, href: "/company/modules" });
    const other = moduleRejected(again, "gutters", 1, "x", Date.now(), OTHER);
    expect(withoutModuleCards(other, ["gutters"], ME).map((x) => x.owner)).toEqual([OTHER]);
    expect(withoutModuleCards(other, ["roofing"], ME)).toBe(other);
    // №6 of the review: how many wait now — a change made after the refusal counts; nothing new — the same array
    const synced = withModuleCounts(other, () => 5, ME);
    expect(synced.map((x) => x.count)).toEqual([5, 1]);
    expect(withModuleCounts(synced, () => 5, ME)).toBe(synced);
  });
});
