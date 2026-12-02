import { describe, expect, it } from "vitest";
import { listEmptyKind } from "../src/ui/templates/listEmpty";

// DS §13 12.3: a search that found nothing says so — not the list's own «nothing yet» (#3388, «Встраивание компонентов»)
describe("listEmptyKind", () => {
  it("no search — the screen's own empty", () => {
    expect(listEmptyKind("")).toBe("own");
    expect(listEmptyKind("   ")).toBe("own");
  });
  it("a search typed — «Ничего не нашлось»", () => {
    expect(listEmptyKind("Smith")).toBe("search");
    expect(listEmptyKind(" s ")).toBe("search");
  });
});
