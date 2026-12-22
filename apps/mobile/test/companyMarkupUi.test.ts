/** #2437 Б: the markup field — empty is «not chosen» (the founder 13.12: no ready 15 %), «12,» is 12, a word is an error */
import { describe, expect, it } from "vitest";
import { markupPct, parseMarkup } from "../src/features/companyMarkupText";
import { finished, formatBps, typedValue } from "../src/ui/numberInput";

describe("unit:companyMarkupUi — the markup typed", () => {
  const typed = (s: string) => typedValue<number | null>(finished(s, parseMarkup), null);
  it("empty → not chosen (null), never 15 %", () => {
    expect(typed("")).toBeNull();
    expect(typed("  ")).toBeNull();
  });
  it("a percent → its basis points; 0 is an answer too", () => {
    expect(typed("18")).toBe(1800);
    expect(typed("17.5")).toBe(1750);
    expect(typed("0")).toBe(0);
  });
  it("«12,» is 12; a word or above 1000 % is an error and changes nothing", () => {
    expect(typed("12,")).toBe(1200);
    expect(typed("abc")).toBeUndefined();
    expect(parseMarkup("abc")).toEqual({ state: "bad" });
    expect(parseMarkup("1001")).toEqual({ state: "bad", over: true });
    expect(typed("17,500")).toBe(1750); // #5051: the comma of a percent is the decimal
  });
  it("#5065: «1,000» is 1 — and the field shows «1» once left (features/fields.tsx)", () => {
    expect(formatBps(typed("1,000")!)).toBe("1");
  });
  it("shown in the US format", () => {
    expect(markupPct(1500)).toBe("15%");
    expect(markupPct(1750)).toBe("17.5%");
  });
});
