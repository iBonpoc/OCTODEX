/** #5644: a row of tabs that is longer than the screen must show it — a word under the fade, never a clean edge (DS §9 А1п). */
import { describe, expect, it } from "vitest";
import { component, space } from "@octo/design-tokens";
import { peekGap, tabPlaces } from "../src/ui/viewTabsLogic";

const bleed = space[4];
const pad = space[3];
const view = 390;
// the job's tabs at 390, measured: «Файлы» end at 378, «История» starts at 386 — 4 px of its empty side padding on the screen
const job = [80, 100, 82, 76, 96];
const hinted = (widths: number[], gap: number) =>
  tabPlaces(widths, bleed, gap).some((b) => b.x + pad < view - component.tab.fadeW / 2 && b.x + b.w - pad > view - component.tab.fadeW / 2);

describe("peekGap", () => {
  it("places the tabs one after another from the row's inset", () => {
    expect(tabPlaces([50, 60], 16, 8)).toEqual([{ x: 16, w: 50 }, { x: 74, w: 60 }]);
  });
  it("widens the gap when nothing at the edge says there is more", () => {
    expect(hinted(job, space[2])).toBe(false);
    const gap = peekGap(job, view, bleed, pad);
    expect(gap).toBe(space[3]);
    expect(hinted(job, gap)).toBe(true);
  });
  it("keeps the common gap when a word already runs under the fade", () => {
    expect(peekGap([80, 100, 110, 76, 96], view, bleed, pad)).toBe(space[2]);
  });
  it("keeps the common gap when the row fits, and before it is measured", () => {
    expect(peekGap([80, 100, 82], view, bleed, pad)).toBe(space[2]);
    expect(peekGap([], view, bleed, pad)).toBe(space[2]);
    expect(peekGap(job, 0, bleed, pad)).toBe(space[2]);
  });
});
