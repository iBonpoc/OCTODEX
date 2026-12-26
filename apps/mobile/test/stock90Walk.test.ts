/** unit:stock90Walk — #5318, the «as a contractor» walk: what the order's screen and the list of materials say (pure parts) */
import { describe, expect, it, vi } from "vitest";
vi.mock("@/cloud/client", () => ({ supabase: {} }));
import { rowOver, rowReceived, rowSupplier, overWords } from "../src/features/jobMaterialsView";
import { isEmptyDraft, lineLeft, shownNote, packUnknown } from "../src/features/purchaseOrders";

const row = (over: object) => ({ item: { id: "i", unit: "ft" }, need: "8", skipped: false, over: "0", ready: true, draftIds: [], inOrders: [], ...over }) as never;
const db = (orders: object[]) => ({ purchaseOrders: orders }) as never;

describe("unit:stock90Walk", () => {
  it("1: no supplier in the price list — the one of the draft or the order with it", () => {
    const item = { id: "i", unit: "ft" };
    const d = (...orders: object[]) => ({ catalog: [item], purchaseOrders: orders.map((o) => ({ jobId: "j", createdAt: "t", ...o })) }) as never;
    const lines = [{ id: "l", catalogItemId: "i" }];
    expect(rowSupplier(d({ id: "a", status: "draft", supplierId: "s2", lines }), "j", row({}))).toBe("s2");
    expect(rowSupplier(d({ id: "b", status: "sent", supplierId: "s3", lines }, { id: "a", status: "draft", supplierId: "s2", lines }), "j", row({}))).toBe("s2");
    expect(rowSupplier(d({ id: "a", status: "cancelled", supplierId: "s2", lines }), "j", row({}))).toBeUndefined();
    expect(rowSupplier(d({ id: "a", status: "draft", supplierId: "s2", lines }), "j", row({ item: { ...item, supplierId: "s1" } }))).toBe("s1");
    expect(rowSupplier(d(), "j", row({}))).toBeUndefined();
  });
  it("3: more is ordered than the job takes", () => {
    expect(rowOver(row({ over: "10" }))).toBe("10");
    expect(rowOver(row({}))).toBeUndefined();
    expect(rowOver(row({ over: "10", ready: false }))).toBeUndefined();
    // «нужно» is all the job needs; our own is said beside it
    expect(overWords(row({ own: "0", ordered: "10", over: "2" }))).toEqual({ key: "stock90.over", vars: { ordered: "10 ft", need: "8 ft", over: "2 ft" } });
    expect(overWords(row({ own: "3", ordered: "10", over: "5" }))).toEqual({ key: "stock90.overOwn", vars: { ordered: "10 ft", need: "8 ft", over: "5 ft", own: "3 ft" } });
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
