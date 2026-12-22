/** #2437 Б: the markup field — empty is «not chosen» (the founder 13.12: no ready 15 %), «12,» waits, a word is an error */
import { describe, expect, it } from "vitest";
import { markupPct, readMarkup } from "../src/features/companyMarkupText";

describe("unit:companyMarkupUi — the markup typed", () => {
  it("empty → not chosen (null), never 15 %", () => {
    expect(readMarkup("")).toEqual({ bps: null, bad: false });
    expect(readMarkup("  ")).toEqual({ bps: null, bad: false });
  });
  it("a percent → its basis points; 0 is an answer too", () => {
    expect(readMarkup("18")).toEqual({ bps: 1800, bad: false });
    expect(readMarkup("17.5")).toEqual({ bps: 1750, bad: false });
    expect(readMarkup("0")).toEqual({ bps: 0, bad: false });
  });
  it("unfinished waits; a word or above 1000 % is an error", () => {
    expect(readMarkup("12,").unfinished).toBe(true);
    expect(readMarkup("abc").bad).toBe(true);
    expect(readMarkup("1001")).toMatchObject({ bad: true, over: true });
    expect(readMarkup("abc").over).toBeUndefined();
    expect(readMarkup("17,500")).toEqual({ bps: 1750, bad: false }); // #5051: the comma of a percent is the decimal
  });
  it("shown in the US format", () => {
    expect(markupPct(1500)).toBe("15%");
    expect(markupPct(1750)).toBe("17.5%");
  });
});
