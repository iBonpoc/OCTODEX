import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { component } from "@octo/design-tokens";
import { MENU_BIG_TEXT, actionMenuWidth, menuListHeight, menuRowsShown, menuScrollTo, selectWay, sheetRowScroll } from "../src/ui/menuLayout";
import { ru } from "../src/i18n/ru";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";

const src = (...p: string[]) => readFileSync(join(__dirname, "..", "src", ...p), "utf8");
const ROW = 44;
const base = { rowH: ROW, maxRows: component.menuMaxRows, pad: 8, titleH: 0 };

/** #1164, DS А2 / А3: a menu is at most 6.5 rows; where it scrolls; #3635: more than 6 is a sheet-list, from 13 with search */
describe("the height of a long menu", () => {
  it("12 rows: 6.5 rows high; 20 rows too", () => {
    expect(menuListHeight({ ...base, count: 12, room: 800 })).toBe(6.5 * ROW);
    expect(menuListHeight({ ...base, count: 20, room: 800 })).toBe(6.5 * ROW);
  });
  it("fewer than 6.5 rows: all of them, no cut", () => {
    expect(menuListHeight({ ...base, count: 5, room: 800 })).toBe(5 * ROW);
    expect(menuListHeight({ ...base, count: 1, room: 800 })).toBe(ROW);
    expect(menuListHeight({ ...base, count: 6, room: 800 })).toBe(6 * ROW);
  });
  it("#2448: the lines between groups take their height — a menu of 5 rows and a line shows all five, no scroll", () => {
    const line = component.hairline + 8;
    expect(menuListHeight({ ...base, count: 5, room: 800, extra: line })).toBe(5 * ROW + line);
    // a long menu keeps its 6.5 rows (and the line)
    expect(menuListHeight({ ...base, count: 12, room: 800, extra: line })).toBe(6.5 * ROW + line);
  });
  it("a low window (a phone on its side) cuts it further, the title takes its row", () => {
    expect(menuListHeight({ ...base, count: 12, room: 300 })).toBe(300 - 16);
    expect(menuListHeight({ ...base, count: 12, room: 300, titleH: ROW })).toBe(300 - 16 - ROW);
    expect(menuListHeight({ ...base, count: 12, room: 10 })).toBe(0);
  });
});

describe("where a long menu scrolls to", () => {
  const view = 6.5 * ROW;
  const content = 12 * ROW;
  it("the first row: the top", () => {
    expect(menuScrollTo({ rowY: 0, rowH: ROW, viewH: view, contentH: content })).toBe(0);
  });
  it("a row in the middle: in the middle of the window", () => {
    expect(menuScrollTo({ rowY: 6 * ROW, rowH: ROW, viewH: view, contentH: content })).toBe(6 * ROW - (view - ROW) / 2);
  });
  it("the last row: the end of the list, not past it", () => {
    expect(menuScrollTo({ rowY: 11 * ROW, rowH: ROW, viewH: view, contentH: content })).toBe(content - view);
  });
  it("a list that fits does not scroll", () => {
    expect(menuScrollTo({ rowY: 4 * ROW, rowH: ROW, viewH: 5 * ROW, contentH: 5 * ROW })).toBe(0);
  });
  it("rows of unequal height (a wrapped label): by the real place and height", () => {
    expect(menuScrollTo({ rowY: 300, rowH: 66, viewH: 286, contentH: 700 })).toBe(300 - (286 - 66) / 2);
  });
});

describe("the wiring", () => {
  it("the token: 6.5 rows", () => {
    expect(component.menuMaxRows).toBe(6.5);
  });
  it("Menu takes its height and its scroll from menuLayout", () => {
    const m = src("ui", "overlays.tsx");
    expect(m).toMatch(/menuListHeight\(/);
    expect(m).toMatch(/menuScrollTo\(/);
  });
  it("SelectField: one rule (`selectWay`) — the menu, the sheet-list `ChoiceList` or the PickerSheet (#3635)", () => {
    const f = src("ui", "selectField.tsx");
    // DS А2, Б0 (#3429, #3635): 6 is the token `select.menuMaxItems` — every row of a menu seen whole (`menuMaxRows` 6,5)
    expect(component.select.menuMaxItems).toBe(6);
    expect(component.select.menuMaxItems).toBe(Math.floor(component.menuMaxRows));
    expect(f).toMatch(/MENU_MAX = component\.select\.menuMaxItems/);
    expect(f).toMatch(/selectWay\(items, \{ fontScale, list, maxItems: MENU_MAX \}\)/);
    expect(f).toMatch(/useFontScale\(\)/);
    expect(f).toMatch(/<Sheet[^>]*height="fit"/);
    expect(f).toMatch(/<ChoiceList<K>[\s\S]*?closeOnPick/);
    expect(f).toMatch(/<PickerSheet/);
  });
  it("the picker's list is the sheet's own scroll: no ScrollView of its own", () => {
    expect(src("ui", "pickerSheet.tsx")).not.toMatch(/<ScrollView|import[^;]*ScrollView/);
  });
});

/** #3635 (DS Б0 «Общие правила», А2, §9б.1 п.6; founder «да» 02.12.2026, #3429): one rule for every value menu — red on the old 12 */
describe("how a value field opens", () => {
  const n = (k: number) => Array.from({ length: k }, (_, i) => ({ label: `a${i + 1}` }));
  it("2–6 short values: the menu at the field", () => {
    expect(selectWay(n(2))).toBe("menu");
    expect(selectWay(n(6))).toBe("menu");
  });
  it("7: the sheet-list, not a menu (the old token let 12 into a menu)", () => expect(selectWay(n(7))).toBe("sheet"));
  it("12: the sheet-list without search; 13: with search (`PickerSheet`)", () => {
    expect(selectWay(n(12))).toBe("sheet");
    expect(selectWay(n(13))).toBe("picker");
    expect(component.select.searchFrom).toBe(13);
  });
  it("the big system text (fontScale ≥ 1,35): even 3 values are a sheet-list; 1,34 — still the menu", () => {
    expect(MENU_BIG_TEXT).toBe(1.35);
    expect(selectWay(n(3), { fontScale: 1.35 })).toBe("sheet");
    expect(selectWay(n(3), { fontScale: 1.34 })).toBe("menu");
    expect(selectWay(n(20), { fontScale: 2 })).toBe("picker");
  });
  it("a picture, a line under the name or the place's `list` — the list that draws them, whatever the count", () => {
    expect(selectWay([{ leading: { icon: "image" } }, {}])).toBe("picker");
    expect(selectWay([{ subtitle: "K 18" }])).toBe("picker");
    expect(selectWay(n(3), { list: true })).toBe("picker");
  });
  it("a group of its own («Ничего» first): the menu keeps it up to 6, past 6 — the list with groups", () => {
    expect(selectWay([{ top: true }, ...n(4)])).toBe("menu");
    expect(selectWay([{ top: true }, ...n(7)])).toBe("picker");
  });
});

describe("the sheet-list opens at the chosen row", () => {
  it("the sixth of twelve rows 48 in a body 300 high: in the middle of the body", () => {
    expect(sheetRowScroll({ index: 5, count: 12, listY: 0, listH: 12 * 48, viewH: 300, contentH: 12 * 48 })).toBe(5 * 48 - (300 - 48) / 2);
  });
  it("the list fits: no scroll; nothing chosen: the top", () => {
    expect(sheetRowScroll({ index: 9, count: 12, listY: 0, listH: 12 * 48, viewH: 700, contentH: 12 * 48 })).toBe(0);
    expect(sheetRowScroll({ index: -1, count: 12, listY: 0, listH: 576, viewH: 300, contentH: 576 })).toBe(0);
  });
  it("the last row: the end of the body, not past it", () => {
    expect(sheetRowScroll({ index: 11, count: 12, listY: 0, listH: 576, viewH: 300, contentH: 576 })).toBe(576 - 300);
  });
});

/** review 27.11 (#2935 п.5): «⋯» is as wide as its longest label between `menuW` and `select.menuMaxW` (red before: always 240, RU «Разложить по типам» wrapped) */
describe("the width of an action menu", () => {
  it("short labels: `menuW`", () => expect(actionMenuWidth(["Изменить", "PDF"])).toBe(component.menuW));
  it("the estimate editor's «⋯» in RU / EN / ES: wider than 240 where a label needs it, never past `menuMaxW`", () => {
    for (const d of [ru, en, es] as Record<string, string>[]) {
      const w = actionMenuWidth([d["est.sec.layout"]!, d["est.var.add"]!, d["proto.est.rowsFull"]!, d["est.client.on"]!, d["k1.cancel"]!]);
      expect(w).toBeGreaterThanOrEqual(component.menuW);
      expect(w).toBeLessThanOrEqual(component.select.menuMaxW);
    }
    expect(actionMenuWidth([(ru as Record<string, string>)["est.sec.layout"]!])).toBeGreaterThan(component.menuW);
  });
  it("a very long label stops at `menuMaxW` (it wraps there)", () => expect(actionMenuWidth(["x".repeat(80)])).toBe(component.select.menuMaxW));
});

/** #5151 (audit of 02.01.2027, path-measurement 38): «⋯» of a measurement — 7 commands on 390 — was cut at 6.5 rows and «Удалить
 *  замер» stood half out of sight. A menu of commands is shown whole while the window has room; only a menu of values keeps 6.5 */
describe("a menu of commands is whole while the window has room", () => {
  // 390×667: 16 above, 16 + the tab bar 56 below
  const small = { ...base, room: 667 - 16 - 72, extra: 9 };
  it("7 commands on 390×667: all seven, no cut", () => {
    expect(menuListHeight({ ...small, count: 7, maxRows: menuRowsShown(7, true) })).toBe(7 * ROW + 9);
    expect(menuRowsShown(12, false)).toBe(component.menuMaxRows);
  });
  it("large text: the rows are taller than 44 — the measured content is shown, up to the window", () => {
    expect(menuListHeight({ ...small, count: 7, maxRows: 7, content: 470 })).toBe(470);
    expect(menuListHeight({ ...small, count: 7, maxRows: 7, content: 900 })).toBe(small.room - 2 * small.pad);
    // a menu of values does not grow past its 6.5 rows
    expect(menuListHeight({ ...small, count: 12, maxRows: component.menuMaxRows, content: 900 })).toBe(6.5 * ROW + 9);
  });
});
