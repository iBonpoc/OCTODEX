/** #4168 (DS §8 «Сколько строк у имени и подзаголовка»): a list row never holds more than 3 lines of text — 2 + 1 or 1 + 2, never 2 + 2. */
import { describe, expect, it } from "vitest";
import { rowLines } from "../src/ui/groupedListLogic";

describe("rowLines — 3 lines of text at most (#4168)", () => {
  it("`wrap` — the name 2, the subtitle 1 (was 2 + 2)", () => {
    expect(rowLines({ wrap: true })).toEqual({ name: 2, subtitle: 1 });
  });
  it("`subtitleLines={2}` — the name 1, the subtitle 2, whatever else asks the name for 2", () => {
    expect(rowLines({ subtitleLines: 2 })).toEqual({ name: 1, subtitle: 2 });
    expect(rowLines({ subtitleLines: 2, wrap: true, wordCol: true, titleNote: true })).toEqual({ name: 1, subtitle: 2 });
  });
  it("a status-word column or a fact beside the name — the name 2, the subtitle 1", () => {
    expect(rowLines({ wordCol: true })).toEqual({ name: 2, subtitle: 1 });
    expect(rowLines({ titleNote: true })).toEqual({ name: 2, subtitle: 1 });
  });
  it("nothing asked — 1 + 1", () => {
    expect(rowLines({})).toEqual({ name: 1, subtitle: 1 });
    expect(rowLines({ subtitleLines: 1 })).toEqual({ name: 1, subtitle: 1 });
  });
  it("every combination — never more than 3", () => {
    for (const wrap of [false, true]) for (const wordCol of [false, true]) for (const titleNote of [false, true])
      for (const subtitleLines of [undefined, 1, 2] as const) {
        const l = rowLines({ wrap, wordCol, titleNote, subtitleLines });
        expect(l.name + l.subtitle, JSON.stringify({ wrap, wordCol, titleNote, subtitleLines })).toBeLessThanOrEqual(3);
      }
  });
  it("#4639: big system text — the name is never cut to one line beside a 2-line subtitle", () => {
    expect(rowLines({ subtitleLines: 2, nameWhole: true })).toEqual({ name: 2, subtitle: 2 });
    expect(rowLines({ nameWhole: true })).toEqual({ name: 2, subtitle: 1 });
    // #5146: an estimate's line and a variant are read whole — no limit (0), whatever else is asked
    expect(rowLines({ whole: true, subtitleLines: 2, wrap: true })).toEqual({ name: 0, subtitle: 0 });
  });
});
