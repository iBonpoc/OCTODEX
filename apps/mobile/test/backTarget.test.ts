/**
 * «‹» goes where you came from (DS §12.13 п.1, #4015 PR 3; #4017): the screen under this one in the app's stack, said by its
 * title — a document by its kind, a long title by its kind or «Назад»; no screen under it — null (the header goes up the hierarchy).
 */
import { describe, expect, it } from "vitest";
import { historyLabel, prevKey, rememberScreen, shownScreen, type StackLike } from "../src/nav/backTarget";

const stack = (routes: { key: string; name: string; state?: StackLike }[], index = routes.length - 1): StackLike => ({ type: "stack", index, routes });

describe("the screen under this one", () => {
  it("the one right under the top; the bottom of the stack has none (a link, a reload)", () => {
    expect(prevKey(stack([{ key: "a", name: "invoice/index" }, { key: "b", name: "invoice/[id]" }]), "b")).toBe("a");
    expect(prevKey(stack([{ key: "b", name: "invoice/[id]" }]), "b")).toBeNull();
    expect(prevKey(stack([]), "b")).toBeNull();
    expect(prevKey(undefined, "b")).toBeNull();
    expect(prevKey(stack([{ key: "a", name: "x" }]), "zz")).toBeNull(); // not in this stack
  });
  it("the tabs under the cards — the tab that was open there", () => {
    const tabs: StackLike = { type: "tab", index: 1, routes: [{ key: "home-1", name: "today" }, { key: "clients-1", name: "clients" }] };
    expect(prevKey(stack([{ key: "t", name: "(tabs)", state: tabs }, { key: "c", name: "client/[id]" }]), "c")).toBe("clients-1");
    // the tabs not shown yet: their own key — nothing was said there, the label is «Назад»
    expect(prevKey(stack([{ key: "t", name: "(tabs)" }, { key: "c", name: "client/[id]" }]), "c")).toBe("t");
  });
  it("a tab navigator is no history of screens: null (the hierarchy)", () => {
    expect(prevKey({ type: "tab", index: 1, routes: [{ key: "a", name: "today" }, { key: "b", name: "clients" }] }, "b")).toBeNull();
  });
  it("counted from the screen itself, not the top: a screen under another names the one under IT, never itself (code review)", () => {
    const s3 = stack([{ key: "a", name: "x" }, { key: "b", name: "y" }, { key: "c", name: "z" }]);
    expect(prevKey(s3, "c")).toBe("b");
    expect(prevKey(s3, "b")).toBe("a"); // was "b" itself when counted from the top
    expect(prevKey(s3, "a")).toBeNull();
  });
});

describe("what the «‹» says", () => {
  it("the previous screen's title", () => {
    expect(historyLabel({ title: "Sarah Mitchell", path: "/client/c1" })).toEqual({ label: "Sarah Mitchell" });
    expect(historyLabel({ title: "Счета", path: "/invoice" })).toEqual({ label: "Счета" });
  });
  it("a document is said by its kind — never its number («‹ Счёт», not «‹ INV-0101»)", () => {
    expect(historyLabel({ title: "INV-0101", path: "/invoice/i1" })).toEqual({ kind: "invoice" });
    expect(historyLabel({ title: "EST-0104", path: "/estimate/e1?x=1" })).toEqual({ kind: "estimate" });
    expect(historyLabel({ title: "R-1", path: "/receipt/r1" })).toEqual({ kind: "receipt" });
    expect(historyLabel({ title: "PO-1", path: "/purchase-order/p1" })).toEqual({ kind: "order" });
    // the lists of documents are not documents
    expect(historyLabel({ title: "Счета", path: "/invoice/index" })).toEqual({ label: "Счета" });
    expect(historyLabel({ title: "Новая смета", path: "/estimate/new" })).toEqual({ label: "Новая смета" });
  });
  it("too long: the kind word, or «Назад» when it has none; empty or unknown — «Назад»", () => {
    expect(historyLabel({ title: "Bathroom remodel: vanity and tiles", path: "/job/j1" })).toEqual({ kind: "job" });
    expect(historyLabel({ title: "A very long settings page title", path: "/settings/x" })).toEqual({ back: true });
    expect(historyLabel({ title: "  ", path: "/settings/x" })).toEqual({ back: true });
    expect(historyLabel(undefined)).toEqual({ back: true });
  });
});

describe("the titles the screens said", () => {
  it("kept while the screen is in the stack, gone with it (only its own entry)", () => {
    const off = rememberScreen("k1", { title: "Клиенты", path: "/clients" });
    expect(shownScreen("k1")?.title).toBe("Клиенты");
    const off2 = rememberScreen("k1", { title: "Клиенты · 3", path: "/clients" });
    off(); // the older entry's cleanup does not remove the newer one
    expect(shownScreen("k1")?.title).toBe("Клиенты · 3");
    off2();
    expect(shownScreen("k1")).toBeUndefined();
    expect(shownScreen(null)).toBeUndefined();
  });
});
