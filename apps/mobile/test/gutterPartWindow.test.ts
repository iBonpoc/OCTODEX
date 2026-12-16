/**
 * unit:gutterPartWindow — spec 72 §4 (#3300): one window per kind of part; which window opens from which entry and what it holds.
 * Scenarios С1–С5 of spec 72 §6а.
 */
import { describe, expect, it } from "vitest";
import { tFor } from "@/i18n/translate";
import { partTitleText, partWindowFor, type PartEntry, type PartKind } from "@/modules/gutters/draw/partWindow";

const kinds: PartKind[] = ["run", "ds", "corner", "end"];
const entries: PartEntry[] = ["drawn", "part", "tool"];

describe("4 kinds × 3 entries", () => {
  it("every pair has a window, except «Для новых …» of a corner or an end cap (they have no tool)", () => {
    for (const k of kinds)
      for (const e of entries) {
        const w = partWindowFor(k, e);
        if (e === "tool" && (k === "corner" || k === "end")) expect(w).toBeNull();
        else expect(w).not.toBeNull();
      }
  });
  it("one set of buttons: «Закрыть | Сохранить» everywhere but the first length right after drawing a gutter and the end cap's window (no buttons, #3830)", () => {
    for (const k of kinds)
      for (const e of entries) {
        const w = partWindowFor(k, e);
        if (!w) continue;
        expect(w.buttons).toBe(k === "end" ? "none" : k === "run" && e === "drawn" ? "cancelApply" : "closeSave");
      }
  });
});

describe("С1: a double tap on a drawn part — its whole window, the main value on top", () => {
  it("gutter and downspout: main, properties, floor; no «Ещё свойства», no reset", () => {
    for (const k of ["run", "ds"] as const) {
      const w = partWindowFor(k, "part", { n: 1 })!;
      expect([w.main, w.props, w.floor, w.more, w.reset]).toEqual([true, true, true, false, false]);
    }
  });
});

describe("С2: a double tap on the tool — the same window «Для новых …», no length, no floor", () => {
  it("no main value, no floor, the reset to the company's settings", () => {
    for (const k of ["run", "ds"] as const) {
      const w = partWindowFor(k, "tool")!;
      expect([w.main, w.props, w.floor, w.reset]).toEqual([false, true, false, true]);
    }
  });
});

describe("С3: right after drawing — the main value only and «Ещё свойства ›»", () => {
  it("gutter: the length; downspout: the height — properties folded behind «Ещё свойства»", () => {
    for (const k of ["run", "ds"] as const) {
      const w = partWindowFor(k, "drawn", { n: 2 })!;
      expect([w.main, w.props, w.more]).toEqual([true, false, true]);
    }
  });
});

describe("С4, С5: a corner and an end cap — the same make of window", () => {
  it("«drawn» is their own window (they are never drawn by themselves); main + properties; the corner «Закрыть | Сохранить», the end cap none", () => {
    for (const k of ["corner", "end"] as const) {
      const w = partWindowFor(k, "drawn", { n: 3, side: "R" })!;
      expect(w.entry).toBe("part");
      expect([w.main, w.props, w.more, w.floor, w.buttons]).toEqual([true, true, false, false, k === "end" ? "none" : "closeSave"]);
    }
  });
  it("#3830 п.1: the end cap's window has no fields — only actions done at once, so no «Сохранить» below", () => {
    for (const e of ["part", "drawn"] as const) expect(partWindowFor("end", e, { side: "L" })!.buttons).toBe("none");
  });
});

describe("titles — the part's name English on every language (#2979), the rest in words", () => {
  const ru = tFor("ru");
  const es = tFor("es");
  it("RU", () => {
    expect(partTitleText(ru, partWindowFor("run", "part", { n: 1 })!)).toBe("Gutter 1");
    expect(partTitleText(ru, partWindowFor("ds", "part", { n: 2 })!)).toBe("Downspout №\u00a02");
    // #3805: a corner has no number on the canvas — the window names it by its two gutters, as the canvas labels them, the lower first
    expect(partTitleText(ru, partWindowFor("corner", "part", { corner: [1, 2] })!)).toBe("Corner · №\u00a01 и №\u00a02");
    expect(partTitleText(ru, partWindowFor("corner", "part", { n: 3, corner: [4, 2] })!)).toBe("Corner · №\u00a02 и №\u00a04");
    expect(partTitleText(ru, partWindowFor("corner", "part")!)).toBe("Corner"); // kind or angle unknown — the name alone, never «Corner 1»
    expect(partTitleText(ru, partWindowFor("end", "part", { side: "L" })!)).toBe("Gutter end · L"); // #3830 п.3: the window is of the end, cap or not
    expect(partTitleText(ru, partWindowFor("run", "tool")!)).toBe("Для новых gutter");
    expect(partTitleText(ru, partWindowFor("ds", "tool")!)).toBe("Для новых downspout");
  });
  it("EN, and the side a corner's or an end cap's «drawn» entry is given", () => {
    const en = tFor("en");
    expect(partTitleText(en, partWindowFor("run", "part", { n: 4 })!)).toBe("Gutter 4");
    expect(partTitleText(en, partWindowFor("end", "drawn", { n: 3, side: "R" })!)).toBe("Gutter end · R");
    expect(partTitleText(en, partWindowFor("corner", "drawn", { n: 3, side: "R", corner: [3, 1] })!)).toBe("Corner · #1 and #3");
  });
  it("ES keeps the part's English name", () => {
    expect(partTitleText(es, partWindowFor("run", "part", { n: 1 })!)).toBe("Gutter 1");
    expect(partTitleText(es, partWindowFor("run", "tool")!)).toMatch(/gutter$/);
    expect(partTitleText(es, partWindowFor("corner", "part", { corner: [1, 2] })!)).toBe("Corner · n.º\u00a01 y n.º\u00a02");
  });
});
