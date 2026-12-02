import { describe, expect, it } from "vitest";
import { listEmptyKind } from "../src/ui/templates/listEmpty";

// DS §13 12.3 (#3388, «Встраивание компонентов»): what an empty list says
describe("listEmptyKind", () => {
  it("no search — the screen's own empty", () => {
    expect(listEmptyKind("")).toBe("own");
    expect(listEmptyKind("   ")).toBe("own");
  });
  it("a search typed — «Ничего не нашлось»", () => {
    expect(listEmptyKind("Smith")).toBe("search");
    expect(listEmptyKind(" s ", { create: true, filterChip: { value: "all", first: "all" } })).toBe("search");
  });
  it("a search under a chip other than «Все» — «в этом отборе» (no false «nothing», no duplicate)", () => {
    expect(listEmptyKind("Smith", { create: true, filterChip: { value: "owe", first: "all" } })).toBe("searchInFilter");
  });
  it("a screen without «＋» (Search) keeps its own empty — its button is the only next step", () => {
    expect(listEmptyKind("Smith", { create: false })).toBe("own");
  });
});
