import { describe, expect, it } from "vitest";
import { actionGroups, actionOrder, actionPress, actionSubtitle } from "../src/ui/actionListRule";
import { choiceAccessory } from "../src/ui/choiceRowRule";

/** DS §9в, §10 Б1 «Шторка действий» (#3388, #3402, founder «да» 02.12.2026 — #3429) */
describe("ActionList: groups and the dangerous ones", () => {
  const items = [
    { key: "decline", danger: true },
    { key: "sent" },
    { key: "copy", group: 1 },
    { key: "approved", next: true },
    { key: "revoke", danger: true, group: 1 },
  ];
  it("danger is always the last group, of its own, in the given order", () => {
    const g = actionGroups(items).map((x) => x.map((i) => i.key));
    expect(g).toEqual([["sent", "approved"], ["copy"], ["decline", "revoke"]]);
    expect(actionOrder(items).map((i) => i.key).slice(-2)).toEqual(["decline", "revoke"]);
  });
  it("a danger given first still goes last", () => {
    const order = actionOrder([{ key: "del", danger: true }, { key: "a" }, { key: "b" }]).map((i) => i.key);
    expect(order).toEqual(["a", "b", "del"]);
  });
  it("no dangerous rows — no empty last group", () => {
    expect(actionGroups([{ key: "a" }, { key: "b", group: 2 }])).toHaveLength(2);
    expect(actionGroups([])).toEqual([]);
  });
  it("groups stand in the order of their first row", () => {
    expect(actionGroups([{ key: "x", group: 3 }, { key: "y" }, { key: "z", group: 3 }]).map((g) => g.map((i) => i.key))).toEqual([["x", "z"], ["y"]]);
  });
});

describe("ActionList: review of PR #3492", () => {
  it("a step to a separate screen closes the sheet first, no toast", () => {
    expect(actionPress({ key: "sign", next: true, screen: true })).toEqual({ run: true, close: true, toast: false });
  });
  it("a pale row shows its reason as the subtitle, up front", () => {
    expect(actionSubtitle({ dim: "Нужна сеть" })).toBe("Нужна сеть");
    expect(actionSubtitle({ dim: "Нужна сеть", subtitle: "Ссылка клиента" })).toBe("Нужна сеть");
    expect(actionSubtitle({ subtitle: "Ушла не через приложение" })).toBe("Ушла не через приложение");
    expect(actionSubtitle({})).toBeUndefined();
  });
});

describe("ActionList: a press", () => {
  it("an action done at once runs, closes the sheet and gives the toast «Вернуть»", () => {
    expect(actionPress({ key: "sent" })).toEqual({ run: true, close: true, toast: true });
  });
  it("a step opens its page: no close, no toast", () => {
    expect(actionPress({ key: "approved", next: true })).toEqual({ run: true, close: false, toast: false });
  });
  it("a pale row does nothing but say why", () => {
    expect(actionPress({ key: "copy", dim: "Нужна сеть", next: true })).toEqual({ run: false, close: false, toast: true, why: "Нужна сеть" });
  });
  it("a chevron only on a step: every non-step action of a list has none", () => {
    const list = [{ key: "sent" }, { key: "approved", next: true }, { key: "del", danger: true }, { key: "why", danger: true, next: true }];
    for (const it of list) {
      const acc = choiceAccessory({ kind: "action", next: it.next });
      if (it.next) expect(acc, it.key).toBe("next");
      else expect(acc, `${it.key}: a non-step action must not get «›»`).not.toBe("next");
    }
  });
});
