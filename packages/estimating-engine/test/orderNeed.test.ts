/** engine:orderNeed — what to order for a material of a job: need − our own − ordered already (docs/specs/90 §7, #5318). */
import { describe, expect, it } from "vitest";
import { orderNeed, packsToUnits } from "../src/orderNeed";

describe("orderNeed", () => {
  it("С1: needs 10, our own 7 — order 3", () => {
    expect(orderNeed({ need: "10", own: "7", packSize: "1" })).toEqual({ own: "7", ownFree: "0", ordered: "0", order: "3", packs: "3", checkPack: false, over: "0", dropped: "0" });
  });
  it("С2: needs 14, our own 6 — order 8; no decision — the whole need", () => {
    expect(orderNeed({ need: "14", own: "6" })).toMatchObject({ order: "8", packs: "8", checkPack: true });
    expect(orderNeed({ need: "14" })).toMatchObject({ own: "0", order: "14" });
  });
  it("our own more than needed (10 → 5): takes 5, 2 are free, nothing to order", () => {
    expect(orderNeed({ need: "5", own: "7" })).toMatchObject({ own: "5", ownFree: "2", order: "0", packs: "0", over: "0" });
  });
  it("С4: the need grew 10 → 14 with 7 of our own: our own stays, order 7; 3 sent already — 4 more", () => {
    expect(orderNeed({ need: "14", own: "7" }).order).toBe("7");
    expect(orderNeed({ need: "14", own: "7", ordered: [{ qty: "3", packSize: "1" }] })).toMatchObject({ ordered: "3", order: "4", over: "0" });
  });
  it("packs: only what is left is rounded up (65 brackets, 20 our own, a box of 50 — 1 box)", () => {
    expect(orderNeed({ need: "65", own: "20", packSize: "50" })).toMatchObject({ order: "45", packs: "1", checkPack: false });
  });
  it("ordered is counted by the pack of its own line, not by the item's pack now", () => {
    expect(orderNeed({ need: "200", ordered: [{ qty: "2", packSize: "50" }], packSize: "100" })).toMatchObject({ ordered: "100", order: "100", packs: "1" });
  });
  it("ordered more than needed — whole packs only: the rounding up is not «too much»", () => {
    expect(orderNeed({ need: "37", ordered: [{ qty: "1", packSize: "50" }], packSize: "50" })).toMatchObject({ order: "0", over: "0" });
    expect(orderNeed({ need: "37", ordered: [{ qty: "2", packSize: "50" }], packSize: "50" }).over).toBe("50");
    expect(orderNeed({ need: "12", ordered: [{ qty: "14" }] }).over).toBe("2");
  });
  it("different packs: only what can really be left out in whole packs (37 needed, 1 × 50 and 1 × 1 sent — 1)", () => {
    const over = (need: string, ...ordered: { qty: string; packSize: string }[]) => orderNeed({ need, ordered }).over;
    expect(over("37", { qty: "1", packSize: "50" }, { qty: "1", packSize: "1" })).toBe("1");
    expect(over("55", { qty: "1", packSize: "50" }, { qty: "2", packSize: "25" })).toBe("25");
    // the largest pack first is not always the most: 60 too much of a 50 and three 20s — 60, not 50
    expect(over("50", { qty: "1", packSize: "50" }, { qty: "3", packSize: "20" })).toBe("60");
    expect(over("0", { qty: "1", packSize: "50" }, { qty: "3", packSize: "20" })).toBe("110");
    // the same pack in two lines is one kind of pack
    expect(over("10", { qty: "1", packSize: "10" }, { qty: "2", packSize: "10" })).toBe("20");
  });
  it("many packs of many sizes: an answer at once, never more than what is too much", () => {
    const sizes = ["7.31", "11.17", "13.03", "17.9", "19.7", "23.3", "29.9", "31.1"];
    const at = Date.now();
    const r = orderNeed({ need: "1000000.0001", ordered: sizes.map((packSize) => ({ qty: "999999", packSize })) });
    expect(Date.now() - at).toBeLessThan(2000);
    expect(Number(r.over)).toBeGreaterThan(0);
    expect(Number(r.over)).toBeLessThanOrEqual(Number(r.ordered) - 1000000);
  });
  it("«do not order»: nothing to order, our own is free; what was sent is needed, not too much (#5318)", () => {
    expect(orderNeed({ need: "10", own: "4", skipped: true, ordered: [{ qty: "3" }] })).toMatchObject({ own: "0", ownFree: "4", order: "0", packs: "0", dropped: "7", over: "0" });
    expect(orderNeed({ need: "10", skipped: true, ordered: [{ qty: "12" }] })).toMatchObject({ order: "0", dropped: "0", over: "2" });
  });
  it("«do not order» about a part: only that part — the rest comes back when its order is gone, a new need is new", () => {
    const at = (need: string, ordered: string) => orderNeed({ need, skip: "20", ordered: [{ qty: ordered }] });
    expect(at("78", "58")).toMatchObject({ order: "0", dropped: "20", over: "0" });
    expect(at("78", "0")).toMatchObject({ order: "58", dropped: "20" });
    expect(at("88", "58")).toMatchObject({ order: "10", dropped: "20" });
    expect(at("68", "58")).toMatchObject({ order: "0", dropped: "10", over: "0" });
    expect(at("58", "58")).toMatchObject({ order: "0", dropped: "0", over: "0" });
    expect(() => orderNeed({ need: "1", skip: "-1" })).toThrow();
  });
  it("decimals without float tails; a negative quantity is an error", () => {
    expect(orderNeed({ need: "0.3", own: "0.1", packSize: "0.1" })).toMatchObject({ order: "0.2", packs: "2" });
    expect(() => orderNeed({ need: "-1" })).toThrow();
    expect(() => orderNeed({ need: "1", own: "-1" })).toThrow();
    expect(() => orderNeed({ need: "1", ordered: [{ qty: "-1" }] })).toThrow();
  });
  it("packs back to the item's unit", () => {
    expect(packsToUnits("3", "10")).toBe("30");
    expect(packsToUnits("3", null)).toBe("3");
  });
});
