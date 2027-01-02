/** #5644: a number next to a word is one thing everywhere — a small circle after it, «99+» past 99, none at zero. */
import { describe, expect, it } from "vitest";
import { countText } from "../src/ui/countText";
import { filterLabel } from "../src/ui/filterBarRules";
import { LEAD_SECTIONS } from "../src/features/lead/leadSections";

describe("#5644 the number in a circle", () => {
  it("says the number, «99+» past 99, nothing at zero or without one", () => {
    expect([countText(1), countText(99), countText(100), countText(2.7)]).toEqual(["1", "99", "99+", "2"]);
    expect([countText(0), countText(-1), countText(undefined)]).toEqual([null, null, null]);
  });
  it("a chip's spoken name stays «word number»", () => {
    expect(filterLabel({ key: "a", label: "Все", count: 5 })).toBe("Все 5");
    expect(filterLabel({ key: "a", label: "Все", count: 0 })).toBe("Все");
  });
  it("«История» is the lead's last tab", () => {
    expect([...LEAD_SECTIONS]).toEqual(["overview", "estimates", "files", "history"]);
  });
});
