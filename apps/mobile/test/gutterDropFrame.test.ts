/**
 * #4794 (founder 19.12: the frame of the carried toolbar «врёт — показывает сильно большое место, хотя панель в два раза меньше»): the frame is the
 * plate's own rectangle where it will stand — the numbers are what the plate measures on the phone (e2e 4794 compares them with the real plate).
 */
import { describe, expect, it } from "vitest";
import { space } from "@octo/design-tokens";
import { dropFrame, plateBox, STORY_CELL_FALLBACK } from "../src/modules/gutters/draw/dropFrame";

const G = space[3]; // the bottom column's side gap
const box = plateBox(STORY_CELL_FALLBACK);
const phone = { w: 390, h: 844, l: 0, r: 0, b: 34, panelSide: 0, headerBottom: 60, flat: false, stretch: true };
const tablet = { w: 820, h: 1180, l: 0, r: 0, b: 20, panelSide: 0, headerBottom: 70, flat: false, stretch: false };

describe("unit:gutterDropFrame — the frame of the carried toolbar", () => {
  it("the plate's two shapes: a row 331×62 and a column 62×307 (as measured)", () => {
    expect(box.row).toEqual({ w: 331, h: 62 });
    expect(box.col).toEqual({ w: 62, h: 307 });
  });
  it("a side: a column of the plate's own size at the bottom corner — not the whole edge (red before: the full height)", () => {
    for (const a of [phone, tablet]) {
      const l = dropFrame("left", box, a);
      const r = dropFrame("right", box, a);
      expect([l.width, l.height]).toEqual([62, 307]);
      expect([r.width, r.height]).toEqual([62, 307]);
      expect(l.left).toBe(a.l + G);
      expect(r.left + r.width).toBe(a.w - a.r - G - a.panelSide);
      expect(l.top + l.height).toBe(a.h - a.b - G);
    }
  });
  it("the bottom: the row — the whole width at 390 (the cells share it), its own width centred on wider screens", () => {
    const p = dropFrame("bottom", box, phone);
    expect([p.left, p.width, p.height]).toEqual([G, 390 - 2 * G, 62]);
    const t = dropFrame("bottom", box, tablet);
    expect(t.width).toBe(331);
    expect(t.left * 2 + t.width).toBe(820);
  });
  it("lying: a row at the bottom corner — left, or right when put there", () => {
    const f = { ...phone, flat: true, w: 844, h: 390, stretch: false };
    expect(dropFrame("left", box, f).left).toBe(G);
    expect(dropFrame("right", box, f).left + 331).toBe(844 - G);
    expect(dropFrame("left", box, f).height).toBe(62);
  });
  it("a right-hand panel on wide screens: the side frame stands left of it", () => {
    const a = { ...tablet, w: 1280, panelSide: 320 };
    const r = dropFrame("right", box, a);
    expect(r.left + r.width).toBe(1280 - 320 - G);
  });
  it("the plate carried over the top edge: under the header's bottom (the header WITHOUT the plate that stood there)", () => {
    const t = dropFrame("top", box, { ...tablet, headerBottom: 80 });
    expect([t.top, t.height]).toEqual([80 + space[2], 62]);
    expect(dropFrame("top", box, phone).width).toBe(390 - 2 * G);
  });
  it("the storey cell's width (language) is counted: a narrower word — a narrower column and a shorter row, never below the cell's zone", () => {
    expect(plateBox(52).col.w).toBe(70);
    expect(plateBox(52).row.w).toBe(339);
    expect(plateBox(30).col.w).toBe(62); // 44 + frame
  });
  it("a phone shows no grip (#5523): the row is as high as its cells, the column one place shorter", () => {
    const phone = plateBox(STORY_CELL_FALLBACK, undefined, false);
    expect(phone.row.h).toBe(58);
    expect(box.col.h - phone.col.h).toBe(box.row.w - phone.row.w);
    expect(phone.col.w).toBe(box.col.w);
  });
});
