/** unit:stock90Walk — #5318, the «as a contractor» walk: what the order's screen and the list of materials say (pure parts) */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { rowOver, rowReceived, rowSupplier, rowWanted } from "../src/features/jobMaterialsView";
import { isEmptyDraft, lineLeft, shownNote, packUnknown } from "../src/features/purchaseOrders";

const row = (over: object) => ({ item: { id: "i", unit: "ft" }, need: "8", skipped: false, over: "0", ready: true, draftIds: [], inOrders: [], ...over }) as never;
const db = (orders: object[]) => ({ purchaseOrders: orders }) as never;

describe("unit:stock90Walk", () => {
  it("1: no supplier in the price list — the one of the draft or the order with it", () => {
    const d = db([{ id: "a", supplierId: "s2", lines: [] }]);
    expect(rowSupplier(d, row({ draftIds: ["a"] }))).toBe("s2");
    expect(rowSupplier(d, row({ inOrders: [{ orderId: "a", lineId: "l", qty: "1" }] }))).toBe("s2");
    expect(rowSupplier(d, row({ item: { id: "i", unit: "ft", supplierId: "s1" }, draftIds: ["a"] }))).toBe("s1");
    expect(rowSupplier(d, row({}))).toBeUndefined();
  });
  it("3: more is ordered than the job takes", () => {
    expect(rowOver(row({ over: "10" }))).toBe("10");
    expect(rowOver(row({}))).toBeUndefined();
    expect(rowOver(row({ over: "10", ready: false }))).toBeUndefined();
    expect(rowWanted(row({}))).toBe("8");
    expect(rowWanted(row({ skipped: true }))).toBe("0");
    expect(rowWanted(row({ decision: { ownQty: "3" } }))).toBe("5");
  });
  it("5: how much of an ordered material came, in the item's unit", () => {
    const d = (received: string) => db([{ id: "a", lines: [{ id: "l", qty: "2", receivedQty: received, packSize: "10", unit: "pc", checkPack: false }] }]);
    const r = row({ inOrders: [{ orderId: "a", lineId: "l", qty: "20" }] });
    expect(rowReceived(d("0"), r)).toBeNull();
    expect(rowReceived(d("1"), r)).toEqual({ got: "10", of: "20", all: false });
    expect(rowReceived(d("2"), r)).toEqual({ got: "20", of: "20", all: true });
  });
  it("2: what is left to come", () => {
    expect(lineLeft({ qty: "27", receivedQty: "20" })).toBe("7");
    expect(lineLeft({ qty: "27", receivedQty: "40" })).toBe("0");
  });
  it("4: an empty draft of a job is not listed; with a note, a date, lines, or not of a job — listed", () => {
    const o = { status: "draft" as const, lines: [], jobId: "j" };
    expect(isEmptyDraft(o)).toBe(true);
    expect(isEmptyDraft({ ...o, note: "x" })).toBe(false);
    expect(isEmptyDraft({ ...o, neededOn: "2026-12-30" })).toBe(false);
    expect(isEmptyDraft({ ...o, jobId: undefined })).toBe(false);
    expect(isEmptyDraft({ ...o, status: "cancelled" })).toBe(false);
    expect(isEmptyDraft({ ...o, lines: [{} as never] })).toBe(false);
  });
  it("6: «… code not set» is not said; the pack is asked about only where the number depends on it", () => {
    expect(shownNote("color code not set")).toBe("");
    expect(shownNote("part of a set, color code not set")).toBe("part of a set");
    expect(shownNote("color code not set, galvanized")).toBe("galvanized");
    expect(shownNote("galvanized")).toBe("galvanized");
    expect(packUnknown({ checkPack: true, unit: "box", itemUnit: "ea" })).toBe(true);
    expect(packUnknown({ checkPack: true, unit: "ea", itemUnit: "ea" })).toBe(false);
    expect(packUnknown({ checkPack: false, unit: "box", itemUnit: "ea" })).toBe(false);
  });
});
