import { describe, expect, it } from "vitest";
import { BIG_TEXT_SCALE, statusMenuRows, statusMenuWay } from "../src/ui/statusMenuRule";

/** DS §9 А10, Б0 rows 9–10 (#3441, #3388; founder «да» 02.12.2026 — #3429) */
describe("StatusMenu: how the badge opens", () => {
  it("no transitions — the badge does not press", () => {
    expect(statusMenuWay({ items: 0 })).toBe("none");
  });
  it("up to 6 — a menu at the badge; 7 — the same items in a sheet", () => {
    expect(statusMenuWay({ items: 1 })).toBe("menu");
    expect(statusMenuWay({ items: 6 })).toBe("menu");
    expect(statusMenuWay({ items: 7 })).toBe("sheet");
  });
  it("the big system text (≥ 1,35) — the sheet", () => {
    expect(BIG_TEXT_SCALE).toBe(1.35);
    expect(statusMenuWay({ items: 3, fontScale: 1.3 })).toBe("menu");
    expect(statusMenuWay({ items: 3, fontScale: 1.35 })).toBe("sheet");
    expect(statusMenuWay({ items: 0, fontScale: 2 })).toBe("none");
  });
});

describe("StatusMenu: the rows of the lead's menu (DS А10, «Лид new»)", () => {
  const items = [
    { key: "close", title: "Закрыть лид", danger: true, next: true },
    { key: "replied", title: "Отметить: на связи" },
    { key: "client", title: "Сделать клиентом", next: true },
    { key: "snooze", title: "Отложить до", next: true },
  ];
  const rows = statusMenuRows(items);
  it("verbs in the given order, the dangerous one last", () => {
    expect(rows.map((r) => r.key)).toEqual(["replied", "client", "snooze", "close"]);
    expect(rows[3]!.destructive).toBe(true);
  });
  it("no checks ever — the items are commands", () => {
    expect(rows.every((r) => r.selected === false)).toBe(true);
  });
  it("«›» only on an item that opens the next step; the status that changes at once has nothing", () => {
    expect(rows.filter((r) => r.next).map((r) => r.key)).toEqual(["client", "snooze", "close"]);
    expect(rows.find((r) => r.key === "replied")!.next).toBe(false);
  });
  it("the screen reader hears what happens: the step, the danger; nothing on a change done at once", () => {
    expect(rows.find((r) => r.key === "replied")!.hints).toEqual([]);
    expect(rows.find((r) => r.key === "client")!.hints).toEqual(["next"]);
    expect(rows.find((r) => r.key === "close")!.hints).toEqual(["next", "danger"]);
  });
  it("a line between given groups; the dangerous group's line is the menu's own", () => {
    const g = statusMenuRows([
      { key: "a", title: "A" },
      { key: "b", title: "B", group: 1 },
      { key: "c", title: "C", group: 1 },
      { key: "d", title: "D", danger: true },
    ]);
    expect(g.map((r) => r.group)).toEqual([false, true, false, false]);
  });
  it("a pale item stays (it says why when pressed)", () => {
    expect(statusMenuRows([{ key: "x", title: "X", dim: "Нужна сеть" }])[0]!.dim).toBe(true);
  });
});
