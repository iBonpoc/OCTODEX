import { describe, expect, it } from "vitest";
import { estimateTab, tabAddress, type EstimateTab } from "../src/features/estimate/tabs/estimateTab";

const ALL: EstimateTab[] = ["estimate", "files", "history"];

describe("the tab an estimate opens on (#5639)", () => {
  it("«Смета» by itself; `tab` opens the other two; an unknown one or one not in the app — «Смета»", () => {
    expect(estimateTab({}, ALL)).toBe("estimate");
    expect(estimateTab({ tab: "files" }, ALL)).toBe("files");
    expect(estimateTab({ tab: "history" }, ALL)).toBe("history");
    expect(estimateTab({ tab: "log" }, ALL)).toBe("estimate");
    expect(estimateTab({ tab: "files" }, [])).toBe("estimate");
  });
  it("a line, a variant, the first line with no cost and the send are places of «Смета»", () => {
    for (const p of [{ line: "l" }, { option: "o" }, { noCost: "1" }, { send: "1" }]) expect(estimateTab({ tab: "history", ...p }, ALL), JSON.stringify(p)).toBe("estimate");
  });
  it("a press leaves no such place in the address", () => {
    expect(estimateTab(Object.assign({ line: "l", send: "1" }, tabAddress("history")), ALL)).toBe("history");
    expect(tabAddress("estimate").tab).toBeUndefined();
  });
});
