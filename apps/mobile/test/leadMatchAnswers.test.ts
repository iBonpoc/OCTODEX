/** unit:leadMatchAnswers — #4841, DS §7.3: one client found — one pair under his card; several — «Тот же клиент» at each. */
import { describe, expect, it } from "vitest";
import { space } from "@octo/design-tokens";
import { matchAnswers } from "../src/features/lead/matchAnswers";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { ru } from "../src/i18n/ru";
import { buttonPairLayout } from "../src/ui/pairLayout";

describe("the answers of «Is this the same person?»", () => {
  it("one client — a pair; several — a button at each", () => {
    expect(matchAnswers(1)).toBe("pair");
    expect(matchAnswers(2)).toBe("rows");
    expect(matchAnswers(3)).toBe("rows");
  });
  it("the pair stands in one row on 390 in RU, EN and ES", () => {
    for (const d of [ru, en, es]) expect(buttonPairLayout([{ label: d["lead.thisIsHim"] }, { label: d["leadMatch.new"] }], 390 - 2 * space[4])).toBe("row");
  });
});
