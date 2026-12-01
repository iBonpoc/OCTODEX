import { describe, expect, it } from "vitest";
import { plural, translate } from "../src/i18n/translate";

describe("unit:i18nTilePlural — #3232 (outside UX audits: «1 vencidas», «checklist» in Spanish)", () => {
  it("the «Должны» tile counts its overdue invoices in the language's own number", () => {
    expect(plural("es", "px1.tile.overdueN", 1)).toBe("1 vencida");
    expect(plural("es", "px1.tile.overdueN", 2)).toBe("2 vencidas");
    expect(plural("es", "px1.tile.overdueN", 21)).toBe("21 vencidas");
    expect(plural("en", "px1.tile.overdueN", 1)).toBe("1 overdue");
    expect(plural("ru", "px1.tile.overdueN", 1)).toBe("1 просроч.");
    expect(plural("ru", "px1.tile.overdueN", 5)).toBe("5 просроч.");
  });
  it("the checklist tile is said in Spanish, not left in English", () => {
    expect(translate("es", "w2a.checklist")).toBe("lista de control");
    expect(translate("es", "w2a.checklist")).not.toBe(translate("en", "w2a.checklist"));
  });
});
